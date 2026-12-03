import { useEffect, useState } from 'react'
import {
  storyWorkflow, queueWorkflow, uploadImage, fileUrl, fileExists, jobStatus, cancelJob, downloadFile,
  storySceneFile, storyPictureFile, storyFullFile,
} from './comfy'
import {
  DEFAULT_CHARACTERS, DEFAULT_STYLE, sceneFromParagraph, momoExampleScenes, STORY_QUALITY, VIDEO_LENGTHS, estimateMinutes,
} from './story'

const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } }
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ } }

const START_OPTIONS = [
  ['auto', '✨ New picture'],
  ['continue', '➡️ Continue'],
  ['gallery', '🖼️ My picture'],
]

export default function StoryTab({ server, online, gallery }) {
  const [view, setView] = useState('write') // write | jobs
  const [jobs, setJobs] = useState(() => load('momo.stories', []))
  useEffect(() => save('momo.stories', jobs.slice(0, 30)), [jobs])

  return (
    <section>
      <h2>Story mode</h2>
      <div className="seg">
        <button className={view === 'write' ? 'on' : ''} onClick={() => setView('write')}>✍️ Write story</button>
        <button className={view === 'jobs' ? 'on' : ''} onClick={() => setView('jobs')}>
          🎞️ My stories {jobs.length ? `(${jobs.length})` : ''}
        </button>
      </div>
      {view === 'write'
        ? <StoryWriter server={server} online={online} gallery={gallery}
            onQueued={(job) => { setJobs((j) => [job, ...j]); setView('jobs') }} />
        : <StoryJobs jobs={jobs} setJobs={setJobs} server={server} online={online} />}
    </section>
  )
}

// ---------------- Write ----------------
function StoryWriter({ server, online, gallery, onQueued }) {
  const [draft, setDraft] = useState(() => load('momo.storyDraft', {
    title: 'Momo Shares the Water', characters: DEFAULT_CHARACTERS, style: DEFAULT_STYLE, text: '', scenes: momoExampleScenes(),
  }))
  const [quality, setQuality] = useState(0)
  const [len, setLen] = useState(1)
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => save('momo.storyDraft', draft), [draft])

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const setScene = (i, patch) => set({ scenes: draft.scenes.map((s, k) => (k === i ? { ...s, ...patch } : s)) })
  const pictures = gallery.filter((g) => g.kind === 'image' && g.server === server).slice(0, 30)

  const split = () => {
    const paras = draft.text.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean)
    if (!paras.length) return
    set({ scenes: paras.map((p, i) => ({ ...sceneFromParagraph(p, draft.characters, draft.style), start: i === 0 ? 'auto' : 'auto' })) })
    setOpen(null)
  }

  const q = STORY_QUALITY[quality]
  const frames = VIDEO_LENGTHS[len].frames
  const nPics = draft.scenes.filter((s, i) => s.start === 'auto' || (i === 0 && s.start !== 'gallery')).length
  const mins = estimateMinutes(q, frames, draft.scenes.length, nPics)

  const start = async () => {
    setErr(''); setBusy(true)
    try {
      const storyId = `${Date.now().toString(36)}`
      const scenes = []
      for (const [i, s] of draft.scenes.entries()) {
        let imageName
        if (s.start === 'gallery' && s.image) {
          const blob = await fetch(fileUrl(server, s.image.file)).then((r) => r.blob())
          imageName = await uploadImage(server, blob, `story_${storyId}_${i + 1}.png`)
        }
        scenes.push({ ...s, imageName })
      }
      const wf = storyWorkflow({ storyId, scenes, width: q.w, height: q.h, frames, steps: q.steps })
      const promptId = await queueWorkflow(server, wf)
      onQueued({
        storyId, promptId, server, title: draft.title || 'My story', created: Date.now(), estimate: mins,
        scenes: draft.scenes.map((s, i) => ({ narration: s.narration, picture: s.start === 'auto' || (i === 0 && s.start === 'continue') })),
      })
    } catch (e) {
      setErr(/fetch|network|load failed/i.test(String(e.message)) ? 'Cannot reach ComfyUI. Is Kaggle running? Check Settings.' : e.message)
    }
    setBusy(false)
  }

  return (
    <>
      <label className="lbl">Story title</label>
      <input className="inp" value={draft.title} onChange={(e) => set({ title: e.target.value })} />

      <details>
        <summary>Characters &amp; style (used in every scene)</summary>
        <label className="lbl">Characters</label>
        <textarea rows={3} value={draft.characters} onChange={(e) => set({ characters: e.target.value })} />
        <label className="lbl">Art style</label>
        <textarea rows={2} value={draft.style} onChange={(e) => set({ style: e.target.value })} />
      </details>

      <details>
        <summary>✍️ Paste a new story</summary>
        <p className="hint">Write one paragraph (or line) per scene. Each one becomes a clip.</p>
        <textarea rows={7} value={draft.text} placeholder={'Momo was thirsty on a hot day.\n\nHe found a little pond and splashed happily.\n\n…'}
          onChange={(e) => set({ text: e.target.value })} />
        <button className="secondary" onClick={split} disabled={!draft.text.trim()}>Make scenes from my story</button>
      </details>
      <button className="link" onClick={() => { set({ title: 'Momo Shares the Water', characters: DEFAULT_CHARACTERS, style: DEFAULT_STYLE, scenes: momoExampleScenes() }); setOpen(null) }}>
        ↺ Load the Momo example
      </button>

      <label className="lbl">Scenes ({draft.scenes.length})</label>
      <div className="scenes">
        {draft.scenes.map((s, i) => (
          <div key={i} className={`scene ${open === i ? 'open' : ''}`}>
            <button className="scenehead" onClick={() => setOpen(open === i ? null : i)}>
              <span className="num">{i + 1}</span>
              <span className="nar">{s.narration || '(no narration)'}</span>
              <span className="tag">{START_OPTIONS.find((o) => o[0] === s.start)?.[1].split(' ')[0]}</span>
            </button>
            {open === i && (
              <div className="scenebody">
                <label className="lbl">Start picture</label>
                <div className="seg">
                  {START_OPTIONS.map(([k, l]) => (
                    <button key={k} className={s.start === k ? 'on' : ''} disabled={k === 'continue' && i === 0}
                      onClick={() => setScene(i, { start: k })}>{l}</button>
                  ))}
                </div>
                {s.start === 'continue' && <p className="hint">Starts from the last frame of scene {i}, so the action flows on smoothly.</p>}
                {s.start === 'auto' && (<>
                  <label className="lbl">Picture prompt</label>
                  <textarea rows={3} value={s.picture} onChange={(e) => setScene(i, { picture: e.target.value })} />
                </>)}
                {s.start === 'gallery' && (
                  <div className="thumbs">
                    {!pictures.length && <p className="hint">No pictures from this session yet. Make some in the Picture tab.</p>}
                    {pictures.map((p) => (
                      <button key={p.id} className={`thumb ${s.image?.id === p.id ? 'sel' : ''}`} onClick={() => setScene(i, { image: p })}>
                        <img src={fileUrl(server, p.file)} alt="" loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
                <label className="lbl">Motion</label>
                <textarea rows={3} value={s.motion} onChange={(e) => setScene(i, { motion: e.target.value })} />
                <label className="lbl">Narration (for your voice-over)</label>
                <textarea rows={2} value={s.narration} onChange={(e) => setScene(i, { narration: e.target.value })} />
                <div className="row">
                  <button className="mini" disabled={i === 0} onClick={() => {
                    const sc = [...draft.scenes]; [sc[i - 1], sc[i]] = [sc[i], sc[i - 1]]; set({ scenes: sc }); setOpen(i - 1)
                  }}>↑ Up</button>
                  <button className="mini" onClick={() => {
                    const sc = [...draft.scenes]; sc.splice(i + 1, 0, { ...s, start: 'continue' }); set({ scenes: sc }); setOpen(i + 1)
                  }}>＋ Add after</button>
                  <button className="mini danger" disabled={draft.scenes.length < 2} onClick={() => {
                    set({ scenes: draft.scenes.filter((_, k) => k !== i) }); setOpen(null)
                  }}>🗑 Delete</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <label className="lbl">Quality</label>
      <div className="seg">{STORY_QUALITY.map((x, i) => <button key={x.label} className={i === quality ? 'on' : ''} onClick={() => setQuality(i)}>{x.label}</button>)}</div>
      <label className="lbl">Length of each scene</label>
      <div className="seg">{VIDEO_LENGTHS.map((x, i) => <button key={x.label} className={i === len ? 'on' : ''} onClick={() => setLen(i)}>{x.label}</button>)}</div>

      <div className="estimate">
        ⏱️ About <b>{mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`}</b> on Kaggle for {draft.scenes.length} scenes
        <br /><small>Rough guess. It all runs on Kaggle — you can close this app and come back later.</small>
      </div>
      {err && <p className="errmsg">⚠️ {err}</p>}
      <button className="primary" disabled={!online || busy || !draft.scenes.length} onClick={start}>
        {busy ? 'Sending…' : '🎬 Make the whole story'}
      </button>
      {!online && <p className="hint">Connect to Kaggle in Settings first.</p>}
    </>
  )
}

// ---------------- Jobs ----------------
function StoryJobs({ jobs, setJobs, server, online }) {
  if (!jobs.length) return <p className="empty">No stories yet. Write one and tap “Make the whole story”.</p>
  return (
    <>
      <p className="hint">Stories keep running on Kaggle even when this app is closed. Keep the Kaggle session on until they finish.</p>
      {jobs.map((job) => (
        <StoryJob key={job.storyId} job={job} current={job.server === server} online={online}
          onRemove={() => setJobs((j) => j.filter((x) => x.storyId !== job.storyId))} />
      ))}
    </>
  )
}

function StoryJob({ job, current, online, onRemove }) {
  const n = job.scenes.length
  const [st, setSt] = useState({ state: 'checking', done: [], pics: [], full: false })
  const [showScenes, setShowScenes] = useState(false)

  useEffect(() => {
    if (!current || !online) return
    let stop = false
    const check = async () => {
      try {
        const s = await jobStatus(job.server, job.promptId)
        const done = await Promise.all(job.scenes.map((_, i) => fileExists(job.server, storySceneFile(job.storyId, i, n))))
        const pics = await Promise.all(job.scenes.map((sc, i) => (sc.picture ? fileExists(job.server, storyPictureFile(job.storyId, i)) : false)))
        const full = done.every(Boolean) ? await fileExists(job.server, storyFullFile(job.storyId)) : false
        if (!stop) setSt({ ...s, done, pics, full })
        return full || s.state === 'error'
      } catch {
        if (!stop) setSt((x) => ({ ...x, state: 'offline' }))
        return false
      }
    }
    let timer
    const loop = async () => { const fin = await check(); if (!stop && !fin) timer = setTimeout(loop, 15000) }
    loop()
    return () => { stop = true; clearTimeout(timer) }
  }, [job, current, online, n])

  const doneCount = st.done.filter(Boolean).length
  const pct = Math.round((doneCount / n) * 100)
  const mins = Math.round((Date.now() - job.created) / 60000)

  let label
  if (!current) label = '💤 From an old Kaggle session — files are gone'
  else if (!online) label = '📴 Kaggle is not connected'
  else if (st.full) label = '✅ Finished!'
  else if (st.state === 'error') label = `⚠️ ${st.error}`
  else if (st.state === 'waiting') label = `⏳ Waiting in queue (${st.ahead} ahead)`
  else if (st.state === 'running') label = `🎬 Making scene ${Math.min(doneCount + 1, n)} of ${n}`
  else if (st.state === 'done' && doneCount === n) label = '🧩 Joining scenes into one video…'
  else if (st.state === 'done') label = '⚠️ Stopped before all scenes were made'
  else if (st.state === 'unknown') label = '❓ Kaggle has no record of this story (session restarted?)'
  else label = 'Checking…'

  const fullUrl = fileUrl(job.server, storyFullFile(job.storyId))
  const safeTitle = (job.title || 'story').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'story'

  return (
    <div className="card storycard">
      <div className="storyhead">
        <b>{job.title}</b>
        <small className="muted">{n} scenes · {mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`}</small>
      </div>
      <div className="storystatus">{label}</div>
      {current && !st.full && st.state !== 'error' && (
        <div className="bar"><div style={{ width: `${Math.max(pct, 3)}%` }} /></div>
      )}
      {current && !st.full && st.state !== 'error' && <small className="muted">{doneCount}/{n} scenes ready · estimate ≈ {job.estimate} min</small>}

      {st.full && current && (<>
        <video src={fullUrl} controls playsInline />
        <button className="primary" onClick={() => downloadFile(fullUrl, `${safeTitle}.mp4`)}>⬇ Save full story video</button>
      </>)}

      {current && doneCount > 0 && (
        <button className="link" onClick={() => setShowScenes(!showScenes)}>{showScenes ? 'Hide scenes' : `Show scenes (${doneCount})`}</button>
      )}
      {showScenes && (
        <div className="grid">
          {job.scenes.map((sc, i) => st.done[i] && (
            <div key={i} className="card small">
              <video src={fileUrl(job.server, storySceneFile(job.storyId, i, n))} controls playsInline preload="metadata" />
              <p className="voice">{i + 1}. {sc.narration}</p>
              <div className="cardbtns">
                <button onClick={() => downloadFile(fileUrl(job.server, storySceneFile(job.storyId, i, n)), `${safeTitle} scene ${i + 1}.mp4`)}>⬇ Clip</button>
                {st.pics[i] && <button onClick={() => downloadFile(fileUrl(job.server, storyPictureFile(job.storyId, i)), `${safeTitle} picture ${i + 1}.png`)}>⬇ Pic</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="cardbtns">
        {current && online && ['running', 'waiting'].includes(st.state) && (
          <button onClick={async () => { if (confirm('Stop this story?')) { await cancelJob(job.server, job.promptId, st.state === 'running').catch(() => {}); } }}>■ Stop</button>
        )}
        <button onClick={() => { if (confirm('Remove from this list?')) onRemove() }}>🗑 Remove</button>
      </div>
    </div>
  )
}
