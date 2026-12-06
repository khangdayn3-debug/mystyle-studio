import { useEffect, useRef, useState } from 'react'
import { detectCapabilities, type Capabilities } from './engines/hardware/detect'
import { createTypoScene, DEFAULT_SCENE, type TypoSceneOpts } from './engines/typography/typoScene'
import { CreateTab } from './CreateTab'
import { exportVideo, type ExportResult } from './engines/export/exportMp4'

type Tab = 'create' | 'device' | 'render'

export default function App() {
  const [tab, setTab] = useState<Tab>('create')
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [lastExport, setLastExport] = useState<ExportResult & { res: number } | null>(null)
  useEffect(() => { detectCapabilities().then(setCaps) }, [])
  return (
    <div className="app">
      <header><b>Mystyle Studio</b><span className="ver">Phase 2 · thử nghiệm</span></header>
      <nav>
        <button className={tab === 'create' ? 'on' : ''} onClick={() => setTab('create')}>Tạo video</button>
        <button className={tab === 'device' ? 'on' : ''} onClick={() => setTab('device')}>Thiết bị</button>
        <button className={tab === 'render' ? 'on' : ''} onClick={() => setTab('render')}>Thử render</button>
      </nav>
      <main>
        {tab === 'create' ? <CreateTab caps={caps} onDone={setLastExport} /> : tab === 'device' ? <DeviceTab caps={caps} lastExport={lastExport} /> : <RenderTab caps={caps} onDone={setLastExport} />}
      </main>
    </div>
  )
}

const yes = (b: boolean | null | undefined) => b == null ? '—' : b ? '✓ Có' : '✗ Không'

function DeviceTab({ caps, lastExport }: { caps: Capabilities | null; lastExport: (ExportResult & { res: number }) | null }) {
  const [copied, setCopied] = useState(false)
  if (!caps) return <p className="muted">Đang kiểm tra thiết bị…</p>
  const r = caps.recommend
  const rows: [string, string][] = [
    ['HTTPS / ngữ cảnh an toàn', yes(caps.platform.secure)],
    ['Chế độ ứng dụng (standalone)', yes(caps.platform.standalone)],
    ['iOS / Safari', `${yes(caps.platform.ios)} / ${yes(caps.platform.safari)}`],
    ['Số luồng CPU', String(caps.cpu.cores ?? '—')],
    ['RAM báo cáo', caps.cpu.deviceMemoryGB ? caps.cpu.deviceMemoryGB + ' GB' : 'Không báo (iOS ẩn)'],
    ['WebGPU', caps.gpu.webgpu ? '✓ ' + caps.gpu.webgpuAdapter : '✗ Không'],
    ['WebGL 2', caps.gpu.webgl2 ? '✓ ' + (caps.gpu.webglRenderer ?? '') : '✗ Không'],
    ['WebAssembly SIMD', yes(caps.compute.wasmSimd)],
    ['Web Workers / OffscreenCanvas 2D', `${yes(caps.compute.workers)} / ${yes(caps.compute.offscreenCanvas2d)}`],
    ['WebCodecs (Encoder/Decoder)', `${yes(caps.media.videoEncoder)} / ${yes(caps.media.videoDecoder)}`],
    ['H.264 720p', enc(caps.media.h264_720)],
    ['H.264 1080p', enc(caps.media.h264_1080)],
    ['HEVC 1080p', enc(caps.media.hevc_1080)],
    ['Âm thanh AAC / Opus', `${yes(caps.media.aac)} / ${yes(caps.media.opus)}`],
    ['MediaRecorder', caps.media.mediaRecorderTypes.join(', ') || '✗ Không'],
    ['OPFS / IndexedDB', `${yes(caps.storage.opfs)} / ${yes(caps.storage.indexedDB)}`],
    ['Dung lượng được cấp', caps.storage.quotaMB ? `${caps.storage.quotaMB} MB (đã dùng ${caps.storage.usageMB} MB)` : '—'],
  ]
  const report = JSON.stringify({ caps, lastExport: lastExport && { ...lastExport, blob: undefined, sizeMB: +(lastExport.blob.size / 1e6).toFixed(2) } }, null, 1)
  return (
    <section>
      <div className="card hl">
        <div>Đường xuất video đề xuất: <b>{({ 'webcodecs-hw': 'WebCodecs + phần cứng', webcodecs: 'WebCodecs (phần mềm)', mediarecorder: 'MediaRecorder', none: 'Không khả dụng' })[r.encoder]}</b></div>
        <div>Độ phân giải tối đa: <b>{r.maxResolution ? r.maxResolution + 'p' : '—'}</b> · Xem trước: <b>{Math.round(r.previewScale * 100)}%</b></div>
        {r.notes.map((n) => <div key={n} className="note">• {n}</div>)}
      </div>
      <table><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
      <button className="big" onClick={async () => { await navigator.clipboard.writeText(report); setCopied(true) }}>{copied ? 'Đã sao chép báo cáo' : 'Sao chép báo cáo gửi cho Claude'}</button>
      <p className="muted small">Báo cáo gồm kết quả kiểm tra và lần thử render gần nhất, không chứa dữ liệu cá nhân ngoài chuỗi User-Agent.</p>
    </section>
  )
}

const enc = (s: { supported: boolean; hardware: boolean }) => s.supported ? (s.hardware ? '✓ Có (phần cứng)' : '✓ Có (phần mềm)') : '✗ Không'

function RenderTab({ caps, onDone }: { caps: Capabilities | null; onDone: (r: ExportResult & { res: number }) => void }) {
  const [opts, setOpts] = useState<TypoSceneOpts>(DEFAULT_SCENE)
  const [res, setRes] = useState<720 | 1080>(720)
  const [playing, setPlaying] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<(ExportResult & { url: string }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const abort = useRef<AbortController | null>(null)
  const previewScale = caps?.recommend.previewScale ?? 0.5

  // xem trước: vẽ theo đồng hồ, canvas ở tỉ lệ giảm để nhẹ máy
  useEffect(() => {
    const scene = createTypoScene(opts); const c = cv.current!; let raf = 0, fontsOk = false
    c.width = Math.round(1080 * previewScale); c.height = Math.round(1920 * previewScale)
    const ctx = c.getContext('2d', { alpha: false })!
    document.fonts.load("900 40px 'Lato Black'").then(() => { fontsOk = true })
    const t0 = performance.now()
    const loop = () => {
      if (fontsOk) scene.draw(ctx, playing ? ((performance.now() - t0) / 1000) % scene.duration : 1.8, previewScale)
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => { cancelAnimationFrame(raf); scene.dispose() }
  }, [opts, playing, previewScale])

  async function run() {
    setError(null); setResult(r => { if (r) URL.revokeObjectURL(r.url); return null }); setProgress(0)
    abort.current = new AbortController()
    const scene = createTypoScene(opts)
    try {
      await document.fonts.load("900 40px 'Lato Black'")
      const w = res === 1080 ? 1080 : 720, h = res === 1080 ? 1920 : 1280
      const r = await exportVideo({ width: w, height: h, fps: 30, duration: scene.duration, scale: w / 1080, draw: scene.draw,
        signal: abort.current.signal, onProgress: (d, t) => setProgress(d / t) })
      setResult({ ...r, url: URL.createObjectURL(r.blob) }); onDone({ ...r, res })
    } catch (e) { setError((e as Error).message) } finally { scene.dispose(); setProgress(null) }
  }

  async function save() {
    if (!result) return
    const file = new File([result.blob], `mystyle-test-${res}p.${result.mime.includes('mp4') ? 'mp4' : 'webm'}`, { type: result.mime })
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return } catch { /* người dùng đóng bảng chia sẻ */ } }
    const a = document.createElement('a'); a.href = result.url; a.download = file.name; a.click()
  }

  const set = (i: number, v: string) => setOpts((o) => ({ ...o, lines: o.lines.map((l, j) => j === i ? v : l) as TypoSceneOpts['lines'] }))
  return (
    <section>
      <div className="stage"><canvas ref={cv} onClick={() => setPlaying((p) => !p)} /></div>
      <p className="muted small center">Chạm vào khung để {playing ? 'dừng' : 'chạy'} xem trước</p>
      <div className="fields">
        {opts.lines.map((l, i) => <label key={i}>Dòng {i + 1}{i === 1 ? ' (highlight)' : i === 2 ? ' (khoanh đỏ)' : ''}<input value={l} onChange={(e) => set(i, e.target.value.toUpperCase())} /></label>)}
      </div>
      <div className="seg">
        {([720, 1080] as const).map((r) => <button key={r} className={res === r ? 'on' : ''} disabled={r === 1080 && caps?.recommend.maxResolution === 720} onClick={() => setRes(r)}>{r}p</button>)}
      </div>
      {progress == null
        ? <button className="big" onClick={run}>Xuất MP4 thử (4 giây, 30fps)</button>
        : <><div className="bar"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
            <button className="big ghost" onClick={() => abort.current?.abort()}>Hủy ({Math.round(progress * 100)}%)</button></>}
      {error && <div className="card err">{error}</div>}
      {result && <div className="card">
        <div>Xong trong <b>{result.seconds.toFixed(1)} giây</b> · {(result.frames / result.seconds).toFixed(1)} frame/giây ({(4 / result.seconds).toFixed(2)}× thời gian thực)</div>
        <div>Đường xuất: <b>{result.path}</b>{result.codec ? ` · ${result.codec}` : ''}{result.hardware != null ? (result.hardware ? ' · phần cứng' : ' · phần mềm') : ''} · {(result.blob.size / 1e6).toFixed(2)} MB</div>
        <video src={result.url} controls playsInline muted />
        <button className="big" onClick={save}>Lưu / Chia sẻ video</button>
      </div>}
    </section>
  )
}
