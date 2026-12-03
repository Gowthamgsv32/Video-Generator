// Talks to ComfyUI running on Kaggle (through the trycloudflare link)

export const MODELS = {
  sdxl: 'sd_xl_base_1.0.safetensors',
  wanUnet: 'wan2.2_ti2v_5B_fp16.safetensors',
  wanClip: 'umt5_xxl_fp8_e4m3fn_scaled.safetensors',
  wanVae: 'wan2.2_vae.safetensors',
}

export const DEFAULT_NEGATIVE =
  'scary, dark, realistic, blurry, extra legs, extra trunk, deformed, ugly, text, watermark'

export const VIDEO_NEGATIVE =
  'blurry, distorted, deformed, extra limbs, flicker, low quality, static, text, watermark, scary'

const randomSeed = () => Math.floor(Math.random() * 1_000_000_000_000)

export function cleanUrl(url) {
  let u = (url || '').trim().replace(/\/+$/, '')
  if (u && !/^https?:\/\//.test(u)) u = 'https://' + u
  return u
}

// ---------- Workflows (ComfyUI API format) ----------

export function pictureWorkflow({ prompt, negative, width, height, steps, seed }) {
  return {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: MODELS.sdxl } },
    '2': { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['1', 1] } },
    '3': { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['1', 1] } },
    '4': { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
    '5': {
      class_type: 'KSampler',
      inputs: {
        seed: seed ?? randomSeed(), steps, cfg: 7, sampler_name: 'dpmpp_2m', scheduler: 'karras',
        denoise: 1, model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0],
      },
    },
    '6': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
    '7': { class_type: 'SaveImage', inputs: { filename_prefix: 'momo/picture', images: ['6', 0] } },
  }
}

// Wan 2.2 TI2V 5B — same nodes as ComfyUI's built-in "Wan 2.2 5B" template
export function videoWorkflow({ prompt, negative, imageName, width, height, frames, steps, seed }) {
  const wf = {
    '1': { class_type: 'UNETLoader', inputs: { unet_name: MODELS.wanUnet, weight_dtype: 'default' } },
    '2': { class_type: 'CLIPLoader', inputs: { clip_name: MODELS.wanClip, type: 'wan', device: 'default' } },
    '3': { class_type: 'VAELoader', inputs: { vae_name: MODELS.wanVae } },
    '4': { class_type: 'ModelSamplingSD3', inputs: { shift: 8, model: ['1', 0] } },
    '5': { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['2', 0] } },
    '6': { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['2', 0] } },
    '8': {
      class_type: 'Wan22ImageToVideoLatent',
      inputs: { vae: ['3', 0], width, height, length: frames, batch_size: 1 },
    },
    '9': {
      class_type: 'KSampler',
      inputs: {
        seed: seed ?? randomSeed(), steps, cfg: 5, sampler_name: 'uni_pc', scheduler: 'simple',
        denoise: 1, model: ['4', 0], positive: ['5', 0], negative: ['6', 0], latent_image: ['8', 0],
      },
    },
    '10': { class_type: 'VAEDecode', inputs: { samples: ['9', 0], vae: ['3', 0] } },
    '11': { class_type: 'CreateVideo', inputs: { images: ['10', 0], fps: 24 } },
    '12': {
      class_type: 'SaveVideo',
      inputs: { video: ['11', 0], filename_prefix: 'momo/video', format: 'auto', codec: 'auto' },
    },
  }
  if (imageName) {
    wf['7'] = { class_type: 'LoadImage', inputs: { image: imageName } }
    wf['8'].inputs.start_image = ['7', 0]
  }
  return wf
}

// ---------- API calls ----------

export async function checkServer(base) {
  const r = await fetch(`${base}/system_stats`)
  if (!r.ok) throw new Error(`Server answered ${r.status}`)
  return r.json()
}

export async function uploadImage(base, blob, name) {
  const fd = new FormData()
  fd.append('image', blob, name)
  fd.append('overwrite', 'true')
  const r = await fetch(`${base}/upload/image`, { method: 'POST', body: fd })
  if (!r.ok) throw new Error('Image upload failed')
  const j = await r.json()
  return j.subfolder ? `${j.subfolder}/${j.name}` : j.name
}

export function fileUrl(base, f) {
  const q = new URLSearchParams({ filename: f.filename, subfolder: f.subfolder || '', type: f.type || 'output' })
  return `${base}/view?${q}`
}

const clientId = (() => {
  try {
    let id = localStorage.getItem('momo.clientId')
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('momo.clientId', id) }
    return id
  } catch { return Math.random().toString(36).slice(2) }
})()

function collectFiles(outputs) {
  const files = []
  for (const node of Object.values(outputs || {})) {
    for (const [key, val] of Object.entries(node)) {
      if (!Array.isArray(val)) continue
      for (const f of val) {
        if (f && typeof f === 'object' && f.filename) {
          const isVideo = /\.(mp4|webm|mov|mkv|gif)$/i.test(f.filename) || key === 'videos' || key === 'gifs'
          files.push({ ...f, kind: isVideo ? 'video' : 'image' })
        }
      }
    }
  }
  return files
}

// Sends a workflow, reports progress, resolves with the output files
export async function runWorkflow(base, workflow, onProgress) {
  let ws
  try {
    ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?clientId=${clientId}`)
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return
      try {
        const m = JSON.parse(ev.data)
        if (m.type === 'progress') onProgress?.({ value: m.data.value, max: m.data.max })
        if (m.type === 'execution_cached' || m.type === 'executing') onProgress?.({ status: 'running' })
      } catch { /* ignore */ }
    }
  } catch { /* progress is optional */ }

  try {
    const r = await fetch(`${base}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow, client_id: clientId }),
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) {
      const nodeErr = j.node_errors && Object.values(j.node_errors)[0]?.errors?.[0]
      throw new Error(nodeErr ? `${nodeErr.message}: ${nodeErr.details}` : j.error?.message || `Error ${r.status}`)
    }
    const id = j.prompt_id
    onProgress?.({ status: 'queued' })

    // Poll history until finished
    for (;;) {
      await new Promise((res) => setTimeout(res, 3000))
      const h = await fetch(`${base}/history/${id}`).then((x) => x.json()).catch(() => null)
      const item = h?.[id]
      if (!item) continue
      if (item.status?.status_str === 'error') {
        const msg = item.status.messages?.find((m) => m[0] === 'execution_error')?.[1]
        throw new Error(msg ? `${msg.node_type}: ${msg.exception_message}` : 'Generation failed')
      }
      if (item.status?.completed || Object.keys(item.outputs || {}).length) {
        return collectFiles(item.outputs)
      }
    }
  } finally {
    try { ws?.close() } catch { /* ignore */ }
  }
}

export async function downloadFile(url, name) {
  try {
    const blob = await fetch(url).then((r) => r.blob())
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  } catch {
    window.open(url, '_blank')
  }
}
