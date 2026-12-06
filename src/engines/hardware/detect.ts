// Hardware Capability Detector: đo khả năng thật của trình duyệt/thiết bị rồi chọn đường xử lý.
// Mọi phép thử đều bọc try/catch và có giới hạn thời gian: Safari iOS có thể treo hoặc ném lỗi ở API mới.

export type EncoderPath = 'webcodecs-hw' | 'webcodecs' | 'mediarecorder' | 'none'

export interface Capabilities {
  ua: string
  platform: { ios: boolean; android: boolean; safari: boolean; standalone: boolean; secure: boolean; crossOriginIsolated: boolean }
  cpu: { cores: number | null; deviceMemoryGB: number | null }
  gpu: { webgpu: boolean; webgpuAdapter: string | null; webgl2: boolean; webglRenderer: string | null }
  compute: { wasm: boolean; wasmSimd: boolean; workers: boolean; offscreenCanvas: boolean; offscreenCanvas2d: boolean }
  media: {
    videoEncoder: boolean; videoDecoder: boolean; audioEncoder: boolean; videoFrame: boolean
    h264_720: Support; h264_1080: Support; hevc_1080: Support; aac: boolean; opus: boolean
    mediaRecorderTypes: string[]
  }
  storage: { opfs: boolean; indexedDB: boolean; persisted: boolean | null; quotaMB: number | null; usageMB: number | null }
  recommend: { encoder: EncoderPath; maxResolution: 720 | 1080 | 0; previewScale: number; notes: string[] }
}

export interface Support { supported: boolean; hardware: boolean }

const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T) =>
  Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))])

// Module WASM nhỏ nhất dùng lệnh SIMD (v128): hợp lệ ⇔ trình duyệt hỗ trợ SIMD.
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])

async function encoderSupport(codec: string, width: number, height: number): Promise<Support> {
  const VE = (globalThis as any).VideoEncoder
  if (!VE?.isConfigSupported) return { supported: false, hardware: false }
  const base = { codec, width, height, bitrate: width >= 1080 ? 8_000_000 : 4_000_000, framerate: 30 }
  const hw = await withTimeout(VE.isConfigSupported({ ...base, hardwareAcceleration: 'prefer-hardware' }), 3000, { supported: false })
  const any = hw.supported ? hw : await withTimeout(VE.isConfigSupported(base), 3000, { supported: false })
  return { supported: !!any.supported, hardware: !!hw.supported }
}

async function audioSupport(codec: string): Promise<boolean> {
  const AE = (globalThis as any).AudioEncoder
  if (!AE?.isConfigSupported) return false
  const r = await withTimeout(AE.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }), 3000, { supported: false })
  return !!r.supported
}

export async function detectCapabilities(): Promise<Capabilities> {
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const android = /Android/.test(ua)
  const safari = /Safari/.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS|Android/.test(ua)
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true

  // GPU
  let webgpuAdapter: string | null = null
  const gpu = (navigator as any).gpu
  if (gpu) {
    const ad = await withTimeout<any>(gpu.requestAdapter(), 3000, null)
    if (ad) webgpuAdapter = ad.info?.vendor ? `${ad.info.vendor} ${ad.info.architecture ?? ''}`.trim() : 'có adapter'
  }
  let webgl2 = false, webglRenderer: string | null = null
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (gl) {
      webgl2 = true
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      webglRenderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  } catch { /* không có WebGL2 */ }

  // Tính toán
  const wasm = typeof WebAssembly === 'object'
  let wasmSimd = false
  try { wasmSimd = wasm && WebAssembly.validate(SIMD_PROBE) } catch { /* bỏ qua */ }
  const offscreenCanvas = typeof OffscreenCanvas !== 'undefined'
  let offscreenCanvas2d = false
  try { offscreenCanvas2d = offscreenCanvas && !!new OffscreenCanvas(4, 4).getContext('2d') } catch { /* bỏ qua */ }

  // Media
  const g = globalThis as any
  const [h264_720, h264_1080, hevc_1080, aac, opus] = await Promise.all([
    encoderSupport('avc1.4d0028', 720, 1280),   // H.264 Main L4.0
    encoderSupport('avc1.640028', 1080, 1920),  // H.264 High L4.0
    encoderSupport('hvc1.1.6.L120.B0', 1080, 1920),
    audioSupport('mp4a.40.2'),
    audioSupport('opus'),
  ])
  const mediaRecorderTypes = typeof MediaRecorder === 'undefined' ? [] :
    ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].filter((t) => { try { return MediaRecorder.isTypeSupported(t) } catch { return false } })

  // Lưu trữ
  let opfs = false
  try { opfs = !!(await withTimeout<any>(navigator.storage?.getDirectory?.(), 2000, null)) } catch { /* bỏ qua */ }
  const est = await withTimeout<StorageEstimate | null>(navigator.storage?.estimate?.() ?? Promise.resolve(null), 2000, null)
  const persisted = navigator.storage?.persisted ? await withTimeout<boolean | null>(navigator.storage.persisted(), 2000, null) : null

  const caps: Capabilities = {
    ua,
    platform: { ios, android, safari, standalone, secure: isSecureContext, crossOriginIsolated: !!g.crossOriginIsolated },
    cpu: { cores: navigator.hardwareConcurrency ?? null, deviceMemoryGB: (navigator as any).deviceMemory ?? null },
    gpu: { webgpu: !!webgpuAdapter, webgpuAdapter, webgl2, webglRenderer },
    compute: { wasm, wasmSimd, workers: typeof Worker !== 'undefined', offscreenCanvas, offscreenCanvas2d },
    media: {
      videoEncoder: !!g.VideoEncoder, videoDecoder: !!g.VideoDecoder, audioEncoder: !!g.AudioEncoder, videoFrame: !!g.VideoFrame,
      h264_720, h264_1080, hevc_1080, aac, opus, mediaRecorderTypes,
    },
    storage: {
      opfs, indexedDB: typeof indexedDB !== 'undefined', persisted,
      quotaMB: est?.quota ? Math.round(est.quota / 1e6) : null, usageMB: est?.usage != null ? Math.round(est.usage / 1e6) : null,
    },
    recommend: { encoder: 'none', maxResolution: 0, previewScale: 0.5, notes: [] },
  }
  caps.recommend = recommend(caps)
  return caps
}

export function recommend(c: Capabilities): Capabilities['recommend'] {
  const notes: string[] = []
  let encoder: EncoderPath = 'none', maxResolution: 720 | 1080 | 0 = 0
  if (!c.platform.secure) notes.push('Trang không chạy HTTPS: WebCodecs, OPFS và cài PWA sẽ bị tắt. Hãy mở bản triển khai HTTPS.')
  if (c.media.h264_1080.supported) { encoder = c.media.h264_1080.hardware ? 'webcodecs-hw' : 'webcodecs'; maxResolution = 1080 }
  else if (c.media.h264_720.supported) { encoder = c.media.h264_720.hardware ? 'webcodecs-hw' : 'webcodecs'; maxResolution = 720 }
  else if (c.media.mediaRecorderTypes.length) { encoder = 'mediarecorder'; maxResolution = 720; notes.push('Không có WebCodecs: xuất bằng MediaRecorder (thời gian thực, chất lượng thấp hơn).') }
  else notes.push('Thiết bị không xuất được video trong trình duyệt.')
  if (encoder === 'webcodecs') notes.push('Bộ mã hóa không báo tăng tốc phần cứng: xuất 1080p có thể chậm.')
  if (!c.media.aac) notes.push('Không mã hóa được AAC: video xuất sẽ cần âm thanh gốc qua cách khác (giai đoạn sau).')
  if (!c.storage.opfs) notes.push('Không có OPFS: dự án lớn chỉ lưu được trong IndexedDB.')
  const mem = c.cpu.deviceMemoryGB
  // iOS không báo deviceMemory; xem trước nửa độ phân giải là mức an toàn cho Safari (giới hạn bộ nhớ canvas)
  const previewScale = c.platform.ios ? 0.5 : mem != null && mem <= 4 ? 0.5 : 0.75
  return { encoder, maxResolution, previewScale, notes }
}
