import { useEffect, useRef, useState } from 'react'
import {
  cleanUrl, checkServer, runWorkflow, pictureWorkflow, videoWorkflow, uploadImage,
  fileUrl, downloadFile, DEFAULT_NEGATIVE, VIDEO_NEGATIVE,
} from './comfy'
import StoryTab from './StoryTab'
import { PICTURE_PRESETS, VIDEO_PRESETS, PICTURE_SIZES, VIDEO_SIZES, VIDEO_LENGTHS } from './story'

// ---------- small storage helpers ----------
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } }
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ } }

export default function App() {
  const [tab, setTab] = useState(() => (load('momo.server', '') ? 'story' : 'settings'))
  const [server, setServer] = useState(() => load('momo.server', ''))
  const [online, setOnline] = useState(null) // null = unknown
  const [gallery, setGallery] = useState(() => load('momo.gallery', []))
  const [job, setJob] = useState(null) // { kind, status, value, max, started }

  useEffect(() => save('momo.server', server), [server])
  useEffect(() => save('momo.gallery', gallery.slice(0, 200)), [gallery])

  useEffect(() => {
    if (!server) { setOnline(null); return }
    let stop = false
    const ping = () => checkServer(server).then(() => !stop && setOnline(true)).catch(() => !stop && setOnline(false))
    ping()
    const t = setInterval(ping, 20000)
    return () => { stop = true; clearInterval(t) }
  }, [server])

  const addToGallery = (files, meta) => {
    const items = files.map((f) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: f.kind, file: { filename: f.filename, subfolder: f.subfolder, type: f.type },
      server, created: Date.now(), ...meta,
    }))
    setGallery((g) => [...items, ...g])
    return items
  }

  const run = async (kind, workflow, meta) => {
    setJob({ kind, status: 'sending', started: Date.now() })
    try {
      const files = await runWorkflow(server, workflow, (p) => setJob((j) => j && { ...j, ...p, status: p.status || 'running' }))
      if (!files.length) throw new Error('Finished, but no file came back. Check ComfyUI.')
      const items = addToGallery(files, meta)
      setJob(null)
      return items
    } catch (e) {
      setJob({ kind, status: 'error', error: friendlyError(e) })
      return []
    }
  }

  const busy = job && job.status !== 'error'

  return (
    <div className="app">
      <header>
        <div className="brand"><img src="./icon.svg" alt="" /> Momo Studio</div>
        <button className={`dot ${online === true ? 'on' : online === false ? 'off' : ''}`} onClick={() => setTab('settings')}>
          {online === true ? 'Connected' : online === false ? 'Offline' : 'Not set'}
        </button>
      </header>

      {job && <JobBar job={job} onClose={() => setJob(null)} />}

      <main>
        {tab === 'story' && <StoryTab server={server} online={online} gallery={gallery} />}
        {tab === 'picture' && <PictureTab disabled={!online || busy} onRun={run} />}
        {tab === 'video' && <VideoTab disabled={!online || busy} onRun={run} gallery={gallery} server={server} />}
        {tab === 'gallery' && <GalleryTab gallery={gallery} setGallery={setGallery} server={server} />}
        {tab === 'settings' && <SettingsTab server={server} setServer={setServer} online={online} />}
      </main>

      <nav>
        {[['story', '📖', 'Story'], ['picture', '🖼️', 'Picture'], ['video', '🎬', 'Clip'], ['gallery', '📁', 'Gallery'], ['settings', '⚙️', 'Settings']].map(([k, i, l]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            <span>{i}</span>{l}
          </button>
        ))}
      </nav>
    </div>
  )
}

function friendlyError(e) {
  const m = String(e?.message || e)
  if (/Failed to fetch|NetworkError|Load failed/i.test(m))
    return 'Cannot reach ComfyUI. Is Kaggle still running? Did you paste the new link in Settings?'
  return m
}

// ---------- Job progress ----------
function JobBar({ job, onClose }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  if (job.status === 'error') {
    return <div className="job error"><b>⚠️ {job.error}</b><button onClick={onClose}>✕</button></div>
  }
  const pct = job.max ? Math.round((job.value / job.max) * 100) : null
  const secs = Math.round((now - job.started) / 1000)
  const label = job.status === 'queued' ? 'Waiting in queue…' : job.status === 'sending' ? 'Sending…' : 'Working…'
  return (
    <div className="job">
      <div className="jobtext">
        <b>{job.kind === 'video' ? '🎬 Making video' : '🖼️ Making picture'}</b> · {label} {pct !== null && `${pct}%`}
        <span className="muted"> · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
      </div>
      <div className="bar"><div style={{ width: `${pct ?? 5}%` }} className={pct === null ? 'pulse' : ''} /></div>
    </div>
  )
}

// ---------- Picture ----------
function PictureTab({ disabled, onRun }) {
  const [prompt, setPrompt] = useState(() => load('momo.picPrompt', PICTURE_PRESETS[0].prompt))
  const [negative, setNegative] = useState(DEFAULT_NEGATIVE)
  const [size, setSize] = useState(0)
  const [steps, setSteps] = useState(30)
  const [last, setLast] = useState(null)
  useEffect(() => save('momo.picPrompt', prompt), [prompt])

  const go = async () => {
    const s = PICTURE_SIZES[size]
    const items = await onRun('picture', pictureWorkflow({ prompt, negative, width: s.w, height: s.h, steps }), { prompt })
    if (items[0]) setLast(items[0])
  }

  return (
    <section>
      <h2>Make a picture</h2>
      <Label>Quick story prompts</Label>
      <div className="chips">
        {PICTURE_PRESETS.map((p) => <button key={p.label} onClick={() => setPrompt(p.prompt)}>{p.label}</button>)}
      </div>
      <Label>Prompt</Label>
      <textarea rows={5} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      <details>
        <summary>More settings</summary>
        <Label>Negative prompt</Label>
        <textarea rows={2} value={negative} onChange={(e) => setNegative(e.target.value)} />
        <Label>Size</Label>
        <Seg options={PICTURE_SIZES.map((s) => s.label)} value={size} onChange={setSize} />
        <Label>Quality steps: {steps}</Label>
        <input type="range" min={15} max={40} value={steps} onChange={(e) => setSteps(+e.target.value)} />
      </details>
      <button className="primary" disabled={disabled || !prompt.trim()} onClick={go}>✨ Make picture</button>
      {last && <Preview item={last} />}
    </section>
  )
}

// ---------- Video ----------
function VideoTab({ disabled, onRun, gallery, server }) {
  const [prompt, setPrompt] = useState(() => load('momo.vidPrompt', VIDEO_PRESETS[0].prompt))
  const [voice, setVoice] = useState(VIDEO_PRESETS[0].voice)
  const [negative, setNegative] = useState(VIDEO_NEGATIVE)
  const [size, setSize] = useState(0)
  const [len, setLen] = useState(0)
  const [steps, setSteps] = useState(20)
  const [start, setStart] = useState(null) // { type:'gallery', item } | { type:'file', file, preview }
  const [last, setLast] = useState(null)
  const fileRef = useRef()
  useEffect(() => save('momo.vidPrompt', prompt), [prompt])

  const pictures = gallery.filter((g) => g.kind === 'image' && g.server === server).slice(0, 30)

  const go = async () => {
    let imageName = null
    try {
      if (start?.type === 'gallery') {
        const blob = await fetch(fileUrl(server, start.item.file)).then((r) => r.blob())
        imageName = await uploadImage(server, blob, `start_${Date.now()}.png`)
      } else if (start?.type === 'file') {
        imageName = await uploadImage(server, start.file, `start_${Date.now()}_${start.file.name}`)
      }
    } catch {
      alert('Could not send the start picture. Check the connection and try again.')
      return
    }
    const s = VIDEO_SIZES[size]
    const items = await onRun('video',
      videoWorkflow({ prompt, negative, imageName, width: s.w, height: s.h, frames: VIDEO_LENGTHS[len].frames, steps }),
      { prompt, voice })
    if (items[0]) setLast(items[0])
  }

  return (
    <section>
      <h2>Make a video clip</h2>
      <Label>1 · Start picture</Label>
      <div className="thumbs">
        <button className={`thumb add ${!start ? 'sel' : ''}`} onClick={() => setStart(null)}>No picture<br /><small>text only</small></button>
        <button className={`thumb add ${start?.type === 'file' ? 'sel' : ''}`} onClick={() => fileRef.current.click()}>
          {start?.type === 'file' ? <img src={start.preview} alt="" /> : <>📷<br /><small>From phone</small></>}
        </button>
        {pictures.map((p) => (
          <button key={p.id} className={`thumb ${start?.item?.id === p.id ? 'sel' : ''}`} onClick={() => setStart({ type: 'gallery', item: p })}>
            <img src={fileUrl(server, p.file)} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) setStart({ type: 'file', file: f, preview: URL.createObjectURL(f) })
      }} />

      <Label>2 · Motion (story clips)</Label>
      <div className="chips">
        {VIDEO_PRESETS.map((p) => (
          <button key={p.label} onClick={() => { setPrompt(p.prompt); setVoice(p.voice) }}>{p.label}</button>
        ))}
      </div>
      <textarea rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      {voice && <p className="voice">🎙️ Narration: “{voice}”</p>}

      <Label>3 · Length</Label>
      <Seg options={VIDEO_LENGTHS.map((l) => l.label)} value={len} onChange={setLen} />
      <details>
        <summary>More settings</summary>
        <Label>Size</Label>
        <Seg options={VIDEO_SIZES.map((s) => s.label)} value={size} onChange={setSize} />
        <Label>Negative prompt</Label>
        <textarea rows={2} value={negative} onChange={(e) => setNegative(e.target.value)} />
        <Label>Quality steps: {steps}</Label>
        <input type="range" min={10} max={30} value={steps} onChange={(e) => setSteps(+e.target.value)} />
      </details>
      <p className="hint">⏳ Videos are slow on the free Kaggle GPU. Test with 2 seconds first. You can leave this page open and wait.</p>
      <button className="primary" disabled={disabled || !prompt.trim()} onClick={go}>🎬 Make video</button>
      {last && <Preview item={last} />}
    </section>
  )
}

// ---------- Gallery ----------
function GalleryTab({ gallery, setGallery, server }) {
  const [filter, setFilter] = useState(0)
  const list = gallery.filter((g) => filter === 0 || (filter === 1 ? g.kind === 'image' : g.kind === 'video'))
  return (
    <section>
      <h2>Gallery</h2>
      <Seg options={['All', 'Pictures', 'Videos']} value={filter} onChange={setFilter} />
      <p className="hint">Files live on Kaggle. When the Kaggle session ends, old ones disappear here — download the ones you want to keep.</p>
      {!list.length && <p className="empty">Nothing yet. Make a picture or video!</p>}
      <div className="grid">
        {list.map((item) => (
          <Preview key={item.id} item={item} small stale={item.server !== server}
            onDelete={() => setGallery((g) => g.filter((x) => x.id !== item.id))} />
        ))}
      </div>
    </section>
  )
}

function Preview({ item, small, stale, onDelete }) {
  const url = fileUrl(item.server, item.file)
  const [broken, setBroken] = useState(false)
  const name = item.file.filename
  return (
    <div className={`card ${small ? 'small' : ''}`}>
      {broken || stale ? (
        <div className="gone">Old session<br /><small>file no longer available</small></div>
      ) : item.kind === 'video' ? (
        <video src={url} controls playsInline loop onError={() => setBroken(true)} />
      ) : (
        <img src={url} alt={item.prompt || ''} loading="lazy" onError={() => setBroken(true)} />
      )}
      {item.voice && !small && <p className="voice">🎙️ “{item.voice}”</p>}
      <div className="cardbtns">
        {!(broken || stale) && <button onClick={() => downloadFile(url, name)}>⬇ Save</button>}
        {onDelete && <button onClick={onDelete}>🗑</button>}
      </div>
    </div>
  )
}

// ---------- Settings ----------
function SettingsTab({ server, setServer, online }) {
  const [value, setValue] = useState(server)
  const [msg, setMsg] = useState('')
  const test = async () => {
    const u = cleanUrl(value)
    setMsg('Checking…')
    try {
      const s = await checkServer(u)
      setServer(u)
      const gpu = s.devices?.[0]?.name || 'GPU'
      setMsg(`✅ Connected to ComfyUI (${gpu})`)
    } catch {
      setServer(u)
      setMsg('❌ Could not connect. Check the link and that the Kaggle notebook is running.')
    }
  }
  return (
    <section>
      <h2>Connect to ComfyUI</h2>
      <ol className="steps">
        <li>Start the <b>Momo Studio</b> notebook on Kaggle (Run All).</li>
        <li>Copy the <b>https://….trycloudflare.com</b> link it prints.</li>
        <li>Paste it here and tap <b>Connect</b>. The link changes every session.</li>
      </ol>
      <Label>ComfyUI link</Label>
      <input type="url" inputMode="url" placeholder="https://xxxx.trycloudflare.com" value={value}
        onChange={(e) => setValue(e.target.value)} />
      <button className="primary" onClick={test} disabled={!value.trim()}>🔗 Connect</button>
      {msg && <p className="msg">{msg}</p>}
      {online === true && !msg && <p className="msg">✅ Connected</p>}
      <p className="hint">Tip: in your phone browser menu choose <b>Add to Home screen</b> to use Momo Studio like an app.</p>
    </section>
  )
}

// ---------- tiny UI bits ----------
const Label = ({ children }) => <label className="lbl">{children}</label>
function Seg({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map((o, i) => <button key={o} className={i === value ? 'on' : ''} onClick={() => onChange(i)}>{o}</button>)}
    </div>
  )
}
