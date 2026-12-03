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

// ---------- Story mode ----------
// One workflow for the whole story. Each scene gets a start picture
// ('auto' = SDXL picture made inside the workflow, 'gallery' = uploaded picture,
// 'continue' = last frame of the previous scene), then a Wan 2.2 clip.
// Clips are saved as story/<id>/scene_XX_of_NN_00001_.mp4 and the Kaggle
// notebook joins them into story/<id>/full_story.mp4.

export function storySceneFile(storyId, i, n) {
  const pad = (x) => String(x).padStart(2, '0')
  return { filename: `scene_${pad(i + 1)}_of_${pad(n)}_00001_.mp4`, subfolder: `story/${storyId}`, type: 'output' }
}
export function storyPictureFile(storyId, i) {
  return { filename: `picture_${String(i + 1).padStart(2, '0')}_00001_.png`, subfolder: `story/${storyId}`, type: 'output' }
}
export function storyFullFile(storyId) {
  return { filename: 'full_story.mp4', subfolder: `story/${storyId}`, type: 'output' }
}

export function storyWorkflow({ storyId, scenes, width, height, frames, steps, seed, negative, picNegative }) {
  const wf = {}
  let n = 0
  const add = (class_type, inputs) => { const id = String(++n); wf[id] = { class_type, inputs }; return id }
  const pad = (x) => String(x).padStart(2, '0')
  const base = seed ?? randomSeed()
  const portrait = height > width
  const pic = portrait ? { w: 768, h: 1344 } : { w: 1344, h: 768 }

  const needsSdxl = scenes.some((s, i) => s.start === 'auto' || (i === 0 && s.start === 'continue'))
  let ckpt, picNeg
  if (needsSdxl) {
    ckpt = add('CheckpointLoaderSimple', { ckpt_name: MODELS.sdxl })
    picNeg = add('CLIPTextEncode', { text: picNegative || DEFAULT_NEGATIVE, clip: [ckpt, 1] })
  }
  const unet = add('UNETLoader', { unet_name: MODELS.wanUnet, weight_dtype: 'default' })
  const clip = add('CLIPLoader', { clip_name: MODELS.wanClip, type: 'wan', device: 'default' })
  const vae = add('VAELoader', { vae_name: MODELS.wanVae })
  const model = add('ModelSamplingSD3', { shift: 8, model: [unet, 0] })
  const neg = add('CLIPTextEncode', { text: negative || VIDEO_NEGATIVE, clip: [clip, 0] })

  let prevFrames = null
  scenes.forEach((s, i) => {
    let start = s.start
    if (start === 'continue' && !prevFrames) start = 'auto'
    if (start === 'gallery' && !s.imageName) start = 'auto'

    let img
    if (start === 'auto') {
      const pos = add('CLIPTextEncode', { text: s.picture, clip: [ckpt, 1] })
      const lat = add('EmptyLatentImage', { width: pic.w, height: pic.h, batch_size: 1 })
      const ks = add('KSampler', {
        seed: base + i, steps: 28, cfg: 7, sampler_name: 'dpmpp_2m', scheduler: 'karras', denoise: 1,
        model: [ckpt, 0], positive: [pos, 0], negative: [picNeg, 0], latent_image: [lat, 0],
      })
      img = add('VAEDecode', { samples: [ks, 0], vae: [ckpt, 2] })
      add('SaveImage', { images: [img, 0], filename_prefix: `story/${storyId}/picture_${pad(i + 1)}` })
    } else if (start === 'gallery') {
      img = add('LoadImage', { image: s.imageName })
    } else {
      img = add('ImageFromBatch', { image: [prevFrames, 0], batch_index: frames - 1, length: 1 })
    }

    const scaled = add('ImageScale', { image: [img, 0], upscale_method: 'lanczos', width, height, crop: 'center' })
    const pos = add('CLIPTextEncode', { text: s.motion, clip: [clip, 0] })
    const vlat = add('Wan22ImageToVideoLatent', {
      vae: [vae, 0], width, height, length: frames, batch_size: 1, start_image: [scaled, 0],
    })
    const ks = add('KSampler', {
      seed: base + 1000 + i, steps, cfg: 5, sampler_name: 'uni_pc', scheduler: 'simple', denoise: 1,
      model: [model, 0], positive: [pos, 0], negative: [neg, 0], latent_image: [vlat, 0],
    })
    const dec = add('VAEDecode', { samples: [ks, 0], vae: [vae, 0] })
    const vid = add('CreateVideo', { images: [dec, 0], fps: 24 })
    add('SaveVideo', {
      video: [vid, 0], filename_prefix: `story/${storyId}/scene_${pad(i + 1)}_of_${pad(scenes.length)}`,
      format: 'auto', codec: 'auto',
    })
    prevFrames = dec
  })
  return wf
}

// Queue a workflow and return its id right away (it then runs on Kaggle by itself)
export async function queueWorkflow(base, workflow) {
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
  return j.prompt_id
}

export async function fileExists(base, f) {
  try {
    const r = await fetch(fileUrl(base, f), { method: 'HEAD', cache: 'no-store' })
    return r.ok
  } catch { return false }
}

// 'running' | 'waiting' (with ahead count) | 'done' | 'error' | 'unknown'
export async function jobStatus(base, promptId) {
  const q = await fetch(`${base}/queue`, { cache: 'no-store' }).then((r) => r.json())
  if (q.queue_running?.some((x) => x[1] === promptId)) return { state: 'running' }
  const pend = (q.queue_pending || []).map((x) => ({ n: x[0], id: x[1] })).sort((a, b) => a.n - b.n)
  const idx = pend.findIndex((x) => x.id === promptId)
  if (idx >= 0) return { state: 'waiting', ahead: idx + (q.queue_running?.length || 0) }
  const h = await fetch(`${base}/history/${promptId}`, { cache: 'no-store' }).then((r) => r.json())
  const item = h?.[promptId]
  if (!item) return { state: 'unknown' }
  if (item.status?.status_str === 'error') {
    const msg = item.status.messages?.find((m) => m[0] === 'execution_error')?.[1]
    return { state: 'error', error: msg ? `${msg.node_type}: ${msg.exception_message}` : 'Generation failed' }
  }
  return { state: 'done' }
}

export async function cancelJob(base, promptId, running) {
  if (running) await fetch(`${base}/interrupt`, { method: 'POST' })
  await fetch(`${base}/queue`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ delete: [promptId] }),
  })
}
