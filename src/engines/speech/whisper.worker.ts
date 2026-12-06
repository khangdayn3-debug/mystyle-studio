// Whisper chạy trong Web Worker (transformers.js + onnxruntime-web). Giao diện không bị đứng khi nhận dạng.
import { pipeline, env } from '@huggingface/transformers'

export type WhisperModel = 'onnx-community/whisper-base_timestamped' | 'onnx-community/whisper-small_timestamped'
export interface InMsg { type: 'run'; audio: Float32Array; model: WhisperModel; device: 'wasm' | 'webgpu'; language: string; ortBase: string }
export type OutMsg =
  | { type: 'status'; text: string }
  | { type: 'download'; file: string; progress: number }
  | { type: 'done'; words: { w: string; s: number; e: number }[]; text: string; seconds: number; loadSeconds: number; device: string }
  | { type: 'error'; message: string }

const ctx = self as unknown as { postMessage(m: OutMsg): void; onmessage: ((e: MessageEvent<InMsg>) => void) | null }
const send = (m: OutMsg) => ctx.postMessage(m)

env.allowLocalModels = false
env.useBrowserCache = true // model lưu trong Cache API của trình duyệt: lần sau không tải lại
const wasm = env.backends.onnx.wasm!
wasm.numThreads = (self as any).crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1

let cached: { key: string; asr: any } | null = null

const ortFiles = (base: string, device: string) => {
  const n = device === 'webgpu' ? 'ort-wasm-simd-threaded.asyncify' : 'ort-wasm-simd-threaded' // WebGPU cần bản asyncify (có webgpuInit)
  return { mjs: base + n + '.mjs', wasm: base + n + '.wasm' }
}

function load(m: InMsg, device: 'wasm' | 'webgpu') {
  wasm.wasmPaths = ortFiles(m.ortBase, device)
  const small = m.model.includes('small')
  const dtype = device === 'webgpu'
    ? { encoder_model: small ? 'fp16' : 'fp32', decoder_model_merged: 'q4' }
    : { encoder_model: 'q8', decoder_model_merged: 'q8' }
  return pipeline('automatic-speech-recognition', m.model, {
    device, dtype: dtype as any,
    progress_callback: (p: any) => { if (p.status === 'progress') send({ type: 'download', file: p.file, progress: p.progress }) },
  })
}

ctx.onmessage = async (e) => {
  const m = e.data; if (m.type !== 'run') return
  try {
    const t0 = performance.now()
    let device = m.device
    if (cached?.key !== m.model + device) {
      if (cached) { await cached.asr.dispose?.(); cached = null }
      send({ type: 'status', text: 'Đang tải model…' })
      let asr
      try { asr = await load(m, device) }
      catch (err) { // WebGPU lỗi → tự chuyển sang CPU
        if (device !== 'webgpu') throw err
        send({ type: 'status', text: 'WebGPU lỗi, chuyển sang CPU…' }); device = 'wasm'; asr = await load(m, device)
      }
      cached = { key: m.model + device, asr }
    }
    const loadSeconds = (performance.now() - t0) / 1000
    send({ type: 'status', text: 'Đang nhận dạng giọng nói…' })
    const t1 = performance.now()
    const out: any = await cached!.asr(m.audio, { language: m.language, task: 'transcribe', return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5 })
    const words = (out.chunks ?? []).map((c: any) => ({ w: String(c.text).trim(), s: c.timestamp[0] ?? 0, e: c.timestamp[1] ?? c.timestamp[0] ?? 0 })).filter((x: any) => x.w)
    send({ type: 'done', words, text: out.text, seconds: (performance.now() - t1) / 1000, loadSeconds, device })
  } catch (err) {
    send({ type: 'error', message: (err as Error)?.message ?? String(err) })
  }
}
