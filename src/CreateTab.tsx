import { useEffect, useRef, useState } from 'react'
import { buildPrompt, createProject, parsePlan, type SceneSpec } from './engines/presets/project'
import { decodeMedia, type DecodedAudio } from './engines/audio/decode'
import type { InMsg, OutMsg, WhisperModel } from './engines/speech/whisper.worker'
import { createCaptionScene, toSrt, type Word } from './engines/typography/captionScene'
import { exportVideo, type ExportResult } from './engines/export/exportMp4'
import type { Capabilities } from './engines/hardware/detect'

const MODELS: { id: WhisperModel; label: string }[] = [
  { id: 'onnx-community/whisper-base_timestamped', label: 'Nhanh · base (~80 MB)' },
  { id: 'onnx-community/whisper-small_timestamped', label: 'Chính xác hơn · small (~250 MB)' },
]

export function CreateTab({ caps, onDone }: { caps: Capabilities | null; onDone: (r: ExportResult & { res: number }) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [audio, setAudio] = useState<DecodedAudio | null>(null)
  const [model, setModel] = useState<WhisperModel>(MODELS[0].id)
  const [gpu, setGpu] = useState(false)
  const [status, setStatus] = useState('')
  const [dl, setDl] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [words, setWords] = useState<Word[]>([])
  const [stats, setStats] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [out, setOut] = useState<(ExportResult & { url: string }) | null>(null)
  const [photos, setPhotos] = useState<ImageBitmap[]>([])
  const [plan, setPlan] = useState<SceneSpec[]>([])
  const [planText, setPlanText] = useState('')
  const [planMsg, setPlanMsg] = useState<string[]>([])
  const [copied, setCopied] = useState(false)
  const [small, setSmall] = useState(false)
  const [pt, setPt] = useState(0)
  const pv = useRef<HTMLCanvasElement>(null)
  const worker = useRef<Worker | null>(null)
  const abort = useRef<AbortController | null>(null)

  async function pick(f: File | null) {
    setFile(f); setAudio(null); setWords([]); setOut(null); setError(null); setStats('')
    if (!f) return
    try { setBusy(true); const a = await decodeMedia(f, setStatus); setAudio(a); setStatus(`Đã đọc ${a.duration.toFixed(1)} giây âm thanh`) }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  function transcribe() {
    if (!audio) return
    setError(null); setBusy(true); setWords([]); setDl(null)
    worker.current?.terminate()
    const w = new Worker(new URL('./engines/speech/whisper.worker.ts', import.meta.url), { type: 'module' }); worker.current = w
    const t0 = performance.now()
    w.onmessage = (e: MessageEvent<OutMsg>) => {
      const m = e.data
      if (m.type === 'status') { setStatus(m.text); setDl(null) }
      else if (m.type === 'download') setDl(m.progress / 100)
      else if (m.type === 'done') {
        setWords(m.words); setBusy(false); setDl(null); setStatus(`Nhận dạng xong ${m.words.length} từ`)
        setStats(`${m.device} · tải model ${m.loadSeconds.toFixed(1)} s · nhận dạng ${m.seconds.toFixed(1)} s cho ${audio.duration.toFixed(1)} s âm thanh (${(audio.duration / m.seconds).toFixed(2)}× thời gian thực)`)
      } else if (m.type === 'error') { setError(m.message); setBusy(false); setDl(null) }
    }
    w.onerror = (e) => { setError('Worker lỗi: ' + (e.message || 'không rõ')); setBusy(false) }
    const copy = audio.mono16k.slice() // worker nhận bản sao; giữ bản gốc cho lần chạy lại
    const msg: InMsg = { type: 'run', audio: copy, model, device: gpu ? 'webgpu' : 'wasm', language: 'vi', ortBase: new URL('ort/', document.baseURI).href }
    w.postMessage(msg, [copy.buffer]); void t0
  }

  const edit = (i: number) => {
    const v = prompt('Sửa từ (để trống = xóa)', words[i].w); if (v === null) return
    setWords((ws) => v.trim() ? ws.map((x, j) => j === i ? { ...x, w: v.trim() } : x) : ws.filter((_, j) => j !== i))
  }

  async function addPhotos(fl: FileList | null) {
    if (!fl) return
    try { const bs = await Promise.all([...fl].map((f) => createImageBitmap(f, { resizeWidth: 1600, resizeQuality: 'medium' }))); setPhotos((p) => { p.forEach((b) => b.close()); return bs }) }
    catch { setError('Không đọc được ảnh (thử JPG/PNG).') }
  }
  function applyPlan() {
    if (!audio) return
    const r = parsePlan(planText, audio.duration, photos.length); setPlan(r.specs)
    setPlanMsg([`Đã nhận ${r.specs.length} cảnh.`, ...r.errors])
  }
  // xem trước cảnh tại thời điểm pt (kéo thanh trượt)
  useEffect(() => {
    if (!audio || !plan.length || !pv.current) return
    let dead = false; const proj = createProject(plan, words, audio.duration, photos)
    document.fonts.load("900 40px 'Lato Black'").then(() => { if (dead) return; const c = pv.current!; c.width = 360; c.height = 640
      proj.draw(c.getContext('2d', { alpha: false })!, pt, 360 / 1080); proj.dispose() })
    return () => { dead = true }
  }, [plan, pt, photos, words, audio])

  async function run() {
    if (!audio || !words.length) return
    setError(null); setOut((o) => { if (o) URL.revokeObjectURL(o.url); return null }); setProgress(0)
    abort.current = new AbortController()
    const scene = plan.length ? createProject(plan, words, audio.duration, photos) : createCaptionScene(words, audio.duration)
    try {
      await document.fonts.load("900 40px 'Lato Black'")
      const res = small || caps?.recommend.maxResolution === 720 ? 720 : 1080; const w = res === 1080 ? 1080 : 720, h = res === 1080 ? 1920 : 1280
      const r = await exportVideo({ width: w, height: h, fps: 30, duration: audio.duration, scale: w / 1080, draw: scene.draw, bitrate: small ? 2_500_000 : undefined, signal: abort.current.signal,
        onProgress: (d, t) => setProgress(d / t), audio: { sampleRate: audio.sampleRate, channels: audio.channels } })
      setOut({ ...r, url: URL.createObjectURL(r.blob) }); onDone({ ...r, res })
    } catch (e) { setError((e as Error).message) } finally { setProgress(null) }
  }

  async function save(blob: Blob, name: string, type: string, url?: string) {
    const f = new File([blob], name, { type })
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return } catch { /* đóng bảng chia sẻ */ } }
    const a = document.createElement('a'); a.href = url ?? URL.createObjectURL(blob); a.download = name; a.click()
  }

  return (
    <section>
      <label className="file">Chọn file voice hoặc video
        <input type="file" accept="audio/*,video/*,.mp3,.m4a,.wav,.mp4,.mov" onChange={(e) => pick(e.target.files?.[0] ?? null)} disabled={busy} />
      </label>
      {file && <p className="muted small">{file.name} · {(file.size / 1e6).toFixed(1)} MB</p>}
      <div className="seg col">
        {MODELS.map((m) => <button key={m.id} className={model === m.id ? 'on' : ''} onClick={() => setModel(m.id)} disabled={busy}>{m.label}</button>)}
      </div>
      <label className="check"><input type="checkbox" checked={gpu} onChange={(e) => setGpu(e.target.checked)} disabled={busy || !caps?.gpu.webgpu || !!caps?.platform.ios} /> Dùng GPU (WebGPU, thử nghiệm{caps?.platform.ios ? ' — tắt trên iPhone, lỗi' : ''})</label>
      <p className="muted small">Model chỉ tải lần đầu, sau đó lưu trong máy. Trang {caps?.platform.crossOriginIsolated ? 'có' : 'KHÔNG có'} chế độ đa luồng.</p>
      <button className="big" onClick={transcribe} disabled={!audio || busy}>{busy ? 'Đang xử lý…' : 'Nhận dạng giọng nói (Whisper)'}</button>
      {status && <p className="muted small">{status}</p>}
      {dl != null && <div className="bar"><i style={{ width: `${Math.round(dl * 100)}%` }} /></div>}
      {error && <div className="card err">{error}</div>}
      {stats && <div className="card small">{stats}</div>}
      {words.length > 0 && <>
        <p className="muted small">Chạm vào từ để sửa. Thời gian từng từ được giữ nguyên.</p>
        <div className="chips">{words.map((x, i) => <button key={i} onClick={() => edit(i)}>{x.w}</button>)}</div>
        <div className="seg">
          <button onClick={() => save(new Blob([toSrt(words)], { type: 'text/plain' }), 'mystyle.srt', 'text/plain')}>Lưu SRT</button>
        </div>
        <h3>Cảnh minh họa (Manual AI Mode)</h3>
        <p className="muted small">1) Chọn ảnh (nếu có). 2) Sao chép lời nhắc, dán vào ChatGPT/Claude/Gemini bất kỳ. 3) Dán JSON trả về vào ô dưới. Không chọn gì thì video dùng nền gỗ + caption.</p>
        <label className="file">Ảnh minh họa (nhiều ảnh, tùy chọn){photos.length ? ` · đã chọn ${photos.length}` : ''}
          <input type="file" accept="image/*" multiple onChange={(e) => addPhotos(e.target.files)} /></label>
        <button className="big ghost" onClick={async () => { await navigator.clipboard.writeText(buildPrompt(words, audio?.duration ?? 0, photos.length)); setCopied(true) }}>{copied ? 'Đã sao chép lời nhắc' : 'Sao chép lời nhắc cho AI'}</button>
        <textarea className="plan" rows={5} placeholder="Dán JSON AI trả về…" value={planText} onChange={(e) => setPlanText(e.target.value)} />
        <button className="big ghost" onClick={applyPlan} disabled={!planText.trim()}>Áp dụng cảnh</button>
        {planMsg.map((m, i) => <p key={i} className="muted small">{m}</p>)}
        {plan.length > 0 && audio && <div className="center">
          <canvas ref={pv} style={{ width: 180, borderRadius: 8 }} />
          <input type="range" min={0} max={audio.duration} step={0.1} value={pt} onChange={(e) => setPt(+e.target.value)} style={{ width: '100%' }} />
          <p className="muted small">{pt.toFixed(1)} s · {plan.find((x) => pt >= x.start && pt < x.end)?.preset ?? 'nền caption'}</p>
        </div>}
        <label className="check"><input type="checkbox" checked={small} onChange={(e) => setSmall(e.target.checked)} /> Bản nhỏ gọn (720p, ~20 MB/phút) để gửi nhanh</label>
        {progress == null
          ? <button className="big" onClick={run}>Xuất MP4 có âm thanh gốc</button>
          : <><div className="bar"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div><button className="big ghost" onClick={() => abort.current?.abort()}>Hủy ({Math.round(progress * 100)}%)</button></>}
      </>}
      {out && <div className="card">
        <div>Xong trong <b>{out.seconds.toFixed(1)} giây</b> cho {audio?.duration.toFixed(1)} s video · {(out.blob.size / 1e6).toFixed(2)} MB · âm thanh {out.audio ? 'AAC có' : 'không'}</div>
        <video src={out.url} controls playsInline />
        <button className="big" onClick={() => save(out.blob, 'mystyle.mp4', 'video/mp4', out.url)}>Lưu / Chia sẻ video</button>
      </div>}
    </section>
  )
}
