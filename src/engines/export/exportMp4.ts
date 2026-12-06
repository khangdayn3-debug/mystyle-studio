// Export Engine thử nghiệm: vẽ từng frame lên canvas → VideoFrame → VideoEncoder (H.264, ưu tiên phần cứng)
// → mp4-muxer. Mỗi VideoFrame đóng ngay sau encode; hàng đợi encoder giới hạn để không dồn frame vào RAM.
// Không có WebCodecs → MediaRecorder trên canvas.captureStream (thời gian thực).
import { Muxer, ArrayBufferTarget } from 'mp4-muxer'

export interface ExportOpts {
  width: number; height: number; fps: number; duration: number
  draw: (ctx: CanvasRenderingContext2D, t: number, scale: number) => void
  scale: number // tỉ lệ so với khung thiết kế 1080×1920
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
  preferHardware?: boolean
  bitrate?: number // bit/giây; mặc định 6 Mbps (1080p) / 3,5 Mbps
  audio?: { sampleRate: number; channels: Float32Array[] } // PCM gốc → AAC
}

export interface ExportResult { audio?: boolean; blob: Blob; mime: string; seconds: number; frames: number; path: string; codec?: string; hardware?: boolean }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function exportVideo(o: ExportOpts): Promise<ExportResult> {
  if ('VideoEncoder' in globalThis && 'VideoFrame' in globalThis) return exportWebCodecs(o)
  return exportMediaRecorder(o)
}

async function pickConfig(w: number, h: number, fps: number, preferHardware: boolean, custom?: number) {
  const bitrate = custom ?? (h >= 1920 ? 6_000_000 : 3_500_000)
  const codecs = h >= 1920 ? ['avc1.640028', 'avc1.4d0028'] : ['avc1.4d0028', 'avc1.42001f']
  const accels: HardwareAcceleration[] = preferHardware ? ['prefer-hardware', 'no-preference'] : ['no-preference']
  for (const hardwareAcceleration of accels) for (const codec of codecs) {
    const cfg: VideoEncoderConfig = { codec, width: w, height: h, bitrate, framerate: fps, hardwareAcceleration, avc: { format: 'avc' } }
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { cfg, hardware: hardwareAcceleration === 'prefer-hardware' } } catch { /* thử cấu hình kế */ }
  }
  throw new Error(`Thiết bị không hỗ trợ mã hóa H.264 ${w}×${h}`)
}

async function exportWebCodecs(o: ExportOpts): Promise<ExportResult> {
  const t0 = performance.now()
  const { cfg, hardware } = await pickConfig(o.width, o.height, o.fps, o.preferHardware ?? true, o.bitrate)
  const nch = o.audio ? Math.min(2, o.audio.channels.length) : 0
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: o.width, height: o.height, frameRate: o.fps },
    ...(o.audio ? { audio: { codec: 'aac' as const, sampleRate: o.audio.sampleRate, numberOfChannels: nch } } : {}), fastStart: 'in-memory' })
  let failure: Error | null = null
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e as Error } })
  enc.configure(cfg)
  let aenc: AudioEncoder | null = null
  if (o.audio) {
    aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { failure = e as Error } })
    const acfg = { codec: 'mp4a.40.2', sampleRate: o.audio.sampleRate, numberOfChannels: nch, bitrate: 128_000 }
    if (!(await AudioEncoder.isConfigSupported(acfg)).supported) throw new Error('Thiết bị không mã hóa được âm thanh AAC')
    aenc.configure(acfg)
  }

  const canvas = document.createElement('canvas'); canvas.width = o.width; canvas.height = o.height
  const ctx = canvas.getContext('2d', { alpha: false })!
  const total = Math.round(o.duration * o.fps), usPerFrame = 1e6 / o.fps
  try {
    for (let i = 0; i < total; i++) {
      if (o.signal?.aborted) throw new DOMException('Đã hủy xuất video', 'AbortError')
      if (failure) throw failure
      while (enc.encodeQueueSize > 3) await sleep(1) // giữ tối đa vài frame chờ mã hóa
      o.draw(ctx, i / o.fps, o.scale)
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * usPerFrame), duration: Math.round(usPerFrame) })
      enc.encode(frame, { keyFrame: i % (o.fps * 2) === 0 })
      frame.close()
      if (i % 5 === 0) { o.onProgress?.(i, total); await sleep(0) } // nhường luồng chính để UI cập nhật
    }
    if (o.audio && aenc) await encodeAudio(aenc, o.audio, nch, () => o.signal?.aborted ?? false)
    await enc.flush(); if (aenc) await aenc.flush()
    if (failure) throw failure
    muxer.finalize()
  } finally {
    if (enc.state !== 'closed') enc.close()
    if (aenc && aenc.state !== 'closed') aenc.close()
    canvas.width = canvas.height = 0 // giải phóng bộ nhớ canvas sớm (Safari giữ lâu)
  }
  o.onProgress?.(total, total)
  const buf = (muxer.target as ArrayBufferTarget).buffer
  return { blob: new Blob([buf], { type: 'video/mp4' }), mime: 'video/mp4', seconds: (performance.now() - t0) / 1000, frames: total, path: 'webcodecs', codec: cfg.codec, hardware, audio: !!o.audio }
}

async function exportMediaRecorder(o: ExportOpts): Promise<ExportResult> {
  const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))
  if (!mime) throw new Error('Trình duyệt không hỗ trợ ghi video')
  const canvas = document.createElement('canvas'); canvas.width = o.width; canvas.height = o.height
  const ctx = canvas.getContext('2d', { alpha: false })!
  const stream = canvas.captureStream(o.fps)
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: o.height >= 1920 ? 10_000_000 : 5_000_000 })
  const chunks: Blob[] = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const t0 = performance.now(); const total = Math.round(o.duration * o.fps)
  const stopped = new Promise<void>((r) => { rec.onstop = () => r() })
  rec.start(1000)
  // thời gian thực: vẽ theo đồng hồ, frame chậm sẽ bị bỏ (giới hạn của đường dự phòng này)
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (o.signal?.aborted) { rec.stop(); reject(new DOMException('Đã hủy xuất video', 'AbortError')); return }
      const t = (performance.now() - t0) / 1000
      if (t >= o.duration) { resolve(); return }
      o.draw(ctx, t, o.scale); o.onProgress?.(Math.round(t * o.fps), total); requestAnimationFrame(tick)
    }
    tick()
  })
  rec.stop(); await stopped; stream.getTracks().forEach((tr) => tr.stop())
  return { blob: new Blob(chunks, { type: mime }), mime, seconds: (performance.now() - t0) / 1000, frames: total, path: 'mediarecorder' }
}

// Đưa PCM vào AudioEncoder từng khối ~0,5 s (planar f32); AudioData đóng ngay sau encode.
async function encodeAudio(aenc: AudioEncoder, a: { sampleRate: number; channels: Float32Array[] }, nch: number, aborted: () => boolean) {
  const block = Math.round(a.sampleRate / 2), total = a.channels[0].length
  for (let off = 0; off < total; off += block) {
    if (aborted()) throw new DOMException('Đã hủy xuất video', 'AbortError')
    const n = Math.min(block, total - off)
    const data = new Float32Array(n * nch)
    for (let c = 0; c < nch; c++) data.set(a.channels[Math.min(c, a.channels.length - 1)].subarray(off, off + n), c * n)
    const ad = new AudioData({ format: 'f32-planar', sampleRate: a.sampleRate, numberOfFrames: n, numberOfChannels: nch, timestamp: Math.round(off / a.sampleRate * 1e6), data })
    aenc.encode(ad); ad.close()
    while (aenc.encodeQueueSize > 8) await sleep(1)
  }
}
