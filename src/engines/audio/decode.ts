// Giải mã âm thanh từ file voice hoặc video (mp3/m4a/wav/mp4/mov...) bằng WebAudio.
// Trả về PCM gốc (để ghép vào MP4 xuất) và bản mono 16 kHz (cho Whisper).
// Giới hạn đã biết: đọc cả file vào RAM; clip dài (>~10 phút) cần giải mã theo đoạn (Phase sau).

export interface DecodedAudio {
  duration: number
  sampleRate: number          // tần số của `channels`
  channels: Float32Array[]    // PCM gốc, 1–2 kênh
  mono16k: Float32Array       // cho Whisper
}

const MAX_BYTES = 400 * 1024 * 1024

export async function decodeMedia(file: File, onStatus?: (s: string) => void): Promise<DecodedAudio> {
  if (file.size > MAX_BYTES) throw new Error(`File ${(file.size / 1e6).toFixed(0)} MB quá lớn cho Phase 2 (tối đa ${MAX_BYTES / 1e6} MB). Hãy tách âm thanh trước.`)
  onStatus?.('Đang đọc file…')
  const buf = await file.arrayBuffer()
  onStatus?.('Đang giải mã âm thanh…')
  const AC = (globalThis.AudioContext ?? (globalThis as any).webkitAudioContext) as typeof AudioContext
  const ctx = new AC()
  let audio: AudioBuffer
  try { audio = await ctx.decodeAudioData(buf) }
  catch { throw new Error('Không giải mã được âm thanh của file này. Thử file mp3, m4a, wav hoặc mp4 (H.264 + AAC).') }
  finally { ctx.close().catch(() => {}) }

  const nch = Math.min(2, audio.numberOfChannels)
  const channels = Array.from({ length: nch }, (_, i) => audio.getChannelData(i))
  onStatus?.('Đang chuyển về 16 kHz mono…')
  const off = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000)
  const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start()
  const mono16k = (await off.startRendering()).getChannelData(0).slice() // slice: tách khỏi buffer nội bộ để GC được
  return { duration: audio.duration, sampleRate: audio.sampleRate, channels, mono16k }
}
