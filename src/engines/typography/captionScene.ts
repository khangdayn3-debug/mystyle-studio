// Cảnh caption theo lời nói (Phase 2): nền gỗ + bóng cửa sổ + vignette + hạt, caption theo cụm từ.
// Đây là cảnh chờ để kiểm chứng đường ống voice → transcript → MP4; preset Mystyle đầy đủ vào ở Phase 3.
import { makeWood, makeGrain, gobo, wrap } from './typoScene'

export interface Word { w: string; s: number; e: number }
const W = 1080, H = 1920

// Gom từ thành cụm: kết ở dấu câu, hoặc tối đa 6 từ, hoặc khi nghỉ > 0,6 s
export function groupWords(words: Word[]) {
  const groups: { text: string; s: number; e: number }[] = []; let cur: Word[] = []
  const flush = () => { if (cur.length) { groups.push({ text: cur.map((x) => x.w).join(' '), s: cur[0].s, e: cur[cur.length - 1].e }); cur = [] } }
  words.forEach((w, i) => {
    cur.push(w)
    const gap = i + 1 < words.length ? words[i + 1].s - w.e : 9
    if (cur.length >= 6 || /[.!?…,;:]$/.test(w.w) || gap > 0.6) flush()
  })
  flush(); return groups
}

export function createCaptionScene(words: Word[], duration: number) {
  const groups = groupWords(words), wood = makeWood(), grain = makeGrain(256)
  function draw(ctx: CanvasRenderingContext2D, t: number, scale: number) {
    ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.drawImage(wood, 0, 0)
    gobo(ctx, Math.min(1, t / Math.max(duration, 1)))
    const v = ctx.createRadialGradient(W / 2, H * 0.42, H * 0.25, W / 2, H * 0.42, H * 0.75)
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H)
    ctx.globalAlpha = 0.08; ctx.globalCompositeOperation = 'overlay'
    const ox = Math.floor((t * 30 * 37) % 256), oy = Math.floor((t * 30 * 91) % 256)
    for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) ctx.drawImage(grain, x, y)
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'
    const g = groups.findLast((x) => x.s <= t && t < x.e + 0.35)
    if (g) { // cụm hiện hiệu ứng pop 0,2 s, nằm giữa khung (vùng an toàn: dưới y 1540)
      const p = Math.min(1, (t - g.s) / 0.2), k = 0.92 + 0.08 * (1 - Math.pow(1 - p, 3))
      ctx.font = "900 92px 'Lato Black'"; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'
      const lines = wrap(ctx, g.text.toUpperCase().split(' '), 860).slice(-3)
      ctx.translate(500, 900); ctx.scale(k, k); ctx.globalAlpha = Math.min(1, p * 1.5)
      lines.forEach((l, i) => {
        const y = (i - (lines.length - 1) / 2) * 112
        ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.strokeText(l, 0, y)
        ctx.fillStyle = '#f4efe4'; ctx.fillText(l, 0, y)
      })
    }
    ctx.restore()
  }
  return { draw, duration, width: W, height: H, dispose: () => {} }
}

export function toSrt(words: Word[]) {
  const t = (x: number) => { const ms = Math.round(x * 1000), p = (n: number, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}` }
  return groupWords(words).map((g, i) => `${i + 1}\n${t(g.s)} --> ${t(g.e)}\n${g.text}\n`).join('\n')
}
