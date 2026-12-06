// Ghép cảnh preset theo thời gian + Manual AI Mode (lời nhắc cho AI bên ngoài → JSON dán lại, có kiểm tra).
import { PRESETS, type Built, type Params } from './library'
import { createCaptionScene, groupWords, type Word } from '../typography/captionScene'
import { drawCaption } from '../typography/typoScene'

export interface SceneSpec { preset: string; start: number; end: number; params: Params }

export function createProject(specs: SceneSpec[], words: Word[], duration: number, photos: ImageBitmap[]) {
  const ph = { get: (i: number) => photos[i - 1] }
  const built: (Built | null)[] = specs.map((s) => PRESETS[s.preset]?.build(s.params, Math.max(0.5, s.end - s.start), ph) ?? null)
  const fallback = createCaptionScene(words, duration) // chỗ trống giữa các cảnh: nền gỗ + caption
  const cw = words.map((w) => ({ w: w.w, s: w.s }))
  function draw(ctx: CanvasRenderingContext2D, t: number, scale: number) {
    const i = specs.findIndex((s) => t >= s.start && t < s.end)
    if (i < 0 || !built[i]) { fallback.draw(ctx, t, scale); return }
    ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0); built[i]!.draw(ctx, t - specs[i].start); ctx.restore()
    drawCaption(ctx, t, cw, scale)
  }
  return { draw, dispose: () => built.forEach((b) => b?.dispose()) }
}

export function buildPrompt(words: Word[], duration: number, photoCount: number) {
  const catalog = Object.values(PRESETS).map((p) => `- ${p.id}${p.needsPhoto ? ' [cần ảnh]' : ''}: ${p.purpose}. Dùng khi: ${p.trigger}. params: ${Object.entries(p.params).map(([k, v]) => `${k} = ${v}`).join('; ')}`).join('\n')
  const lines = groupWords(words).map((g) => `[${g.s.toFixed(1)}–${g.e.toFixed(1)}] ${g.text}`).join('\n')
  return `Bạn là đạo diễn dựng video minh họa dọc 9:16 phong cách editorial documentary. Chia lời thoại dưới đây thành các cảnh liên tiếp (mỗi cảnh 2–6 giây), mỗi cảnh chọn MỘT preset và điền params bằng tiếng Việt có dấu, chữ ngắn gọn.
Quy tắc: không dùng cùng preset ở hai cảnh liền nhau; đan xen cảnh chữ/số liệu với cảnh ảnh; chỉ dùng số liệu, năm, tên có trong lời thoại, không bịa nguồn; có ${photoCount} ảnh (đánh số 1..${photoCount}), chỉ preset [cần ảnh] mới dùng ảnh, nếu ${photoCount} = 0 thì không chọn preset cần ảnh.
Tổng thời lượng: ${duration.toFixed(1)} giây. Các cảnh phủ kín từ 0 đến ${duration.toFixed(1)}, không chồng nhau.

PRESET:
${catalog}

LỜI THOẠI (kèm giây):
${lines}

TRẢ LỜI CHỈ BẰNG JSON, không giải thích:
{"scenes":[{"preset":"statement","start":0,"end":3.5,"params":{"kicker":"CÂU HỎI","lines":["DÒNG 1","DÒNG 2","DÒNG 3"]}}]}`
}

export function parsePlan(text: string, duration: number, photoCount: number): { specs: SceneSpec[]; errors: string[] } {
  const errors: string[] = []
  const a = text.indexOf('{'), b = text.lastIndexOf('}')
  let raw: any
  try { raw = JSON.parse(text.slice(a, b + 1)) } catch { return { specs: [], errors: ['Không đọc được JSON. Hãy dán đúng khối JSON AI trả về.'] } }
  const list: any[] = Array.isArray(raw) ? raw : raw?.scenes
  if (!Array.isArray(list)) return { specs: [], errors: ['JSON thiếu mảng "scenes".'] }
  const specs: SceneSpec[] = []
  for (const [i, s] of list.entries()) {
    const pr = PRESETS[s?.preset]
    if (!pr) { errors.push(`Cảnh ${i + 1}: preset "${s?.preset}" không có, bỏ qua.`); continue }
    if (pr.needsPhoto && photoCount === 0) { errors.push(`Cảnh ${i + 1}: "${pr.id}" cần ảnh nhưng chưa chọn ảnh, bỏ qua.`); continue }
    let start = Math.max(+s.start || 0, specs.length ? specs[specs.length - 1].end : 0), end = Math.min(+s.end || 0, duration)
    if (!(end > start + 0.3)) { errors.push(`Cảnh ${i + 1}: thời gian không hợp lệ, bỏ qua.`); continue }
    start = +start.toFixed(2); end = +end.toFixed(2)
    specs.push({ preset: pr.id, start, end, params: s.params ?? {} })
  }
  return { specs, errors }
}
