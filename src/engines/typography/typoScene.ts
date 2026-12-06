// Thử nghiệm Typography Engine trên Canvas 2D, theo preset `statement` của Mystyle:
// nền gỗ walnut + bóng cửa sổ trôi, nhãn đỏ (kicker), tít Lato Black in hoa 3 dòng,
// dòng 2 quét highlight vàng, dòng 3 khoanh bút đỏ, camera đẩy 5%, caption theo từ ở vùng an toàn.
// Thời gian do một GSAP timeline dừng (paused) điều khiển → seek(t) cho kết quả xác định, giống HyperFrames.
import gsap from 'gsap'

export interface TypoSceneOpts {
  kicker: string
  lines: [string, string, string]
  caption: { w: string; s: number }[]
  duration: number
}

export const DEFAULT_SCENE: TypoSceneOpts = {
  kicker: 'CÂU HỎI',
  lines: ['DỄ DÃI', 'HAY', 'CHÓNG QUÊN?'],
  caption: 'Phải chăng chúng ta quá dễ dãi với lịch sử, hay chóng quên nỗi đau của cha ông?'
    .split(' ').map((w, i) => ({ w, s: 0.25 + i * 0.22 })),
  duration: 4,
}

// Giống helper stepEase trong presets/_common.html: phần tử chạy nhịp 12 fps, camera mượt.
const stepEase = (base: string, dur: number, fps = 12) => {
  const e = gsap.parseEase(base); const n = Math.max(1, Math.round(dur * fps))
  return (p: number) => e(Math.floor(p * n) / n)
}

const W = 1080, H = 1920
const C = { walnut: '#362a23', ink: '#191613', yellow: '#FFE600', red: '#C8102E', paper: '#f4efe4' }

export function createTypoScene(opts: TypoSceneOpts = DEFAULT_SCENE) {
  const st = { cam: 1, gobo: 0, kick: 0, l1: 0, l2: 0, l3: 0, hl: 0, pen: 0 }
  const tl = gsap.timeline({ paused: true })
  tl.to(st, { cam: 1.05, gobo: 1, duration: opts.duration, ease: 'none' }, 0)
  tl.to(st, { kick: 1, duration: 0.3, ease: stepEase('back.out(2)', 0.3) }, 0.15)
  tl.to(st, { l1: 1, duration: 0.35, ease: stepEase('back.out(1.8)', 0.35) }, 0.3)
  tl.to(st, { l2: 1, duration: 0.35, ease: stepEase('back.out(1.8)', 0.35) }, 0.5)
  tl.to(st, { l3: 1, duration: 0.35, ease: stepEase('back.out(1.8)', 0.35) }, 0.7)
  tl.to(st, { hl: 1, duration: 0.33, ease: 'none' }, 1.0)
  tl.to(st, { pen: 1, duration: 0.42, ease: 'power1.inOut' }, 1.5)

  // Hạt nhiễu và vân gỗ dựng sẵn một lần (không tạo lại mỗi frame → không phình bộ nhớ)
  const grain = makeGrain(256)
  const wood = makeWood()

  function draw(ctx: CanvasRenderingContext2D, t: number, scale = 1) {
    tl.seek(t, false)
    ctx.save()
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.drawImage(wood, 0, 0)
    // camera push quanh tâm khung
    ctx.translate(W / 2, H * 0.45); ctx.scale(st.cam, st.cam); ctx.translate(-W / 2, -H * 0.45)

    // kicker
    if (st.kick > 0) {
      ctx.save(); ctx.translate(90, 560); ctx.rotate(-2 * Math.PI / 180); ctx.scale(st.kick, st.kick)
      ctx.font = "900 34px 'Lato Black'"; const kw = ctx.measureText(opts.kicker).width + 52
      ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 8
      ctx.fillStyle = C.red; ctx.fillRect(0, -28, kw, 60)
      ctx.shadowColor = 'transparent'; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'
      spaced(ctx, opts.kicker, 26, 2, 5); ctx.restore()
    }

    // tít 3 dòng
    const fs = fitSize(ctx, opts.lines, 150, 820)
    ctx.font = `900 ${fs}px 'Lato Black'`; ctx.textBaseline = 'alphabetic'
    const y0 = 700 + fs, lh = fs * 1.04
    const pops = [st.l1, st.l2, st.l3]
    opts.lines.forEach((line, i) => {
      const p = pops[i]; if (p <= 0) return
      const y = y0 + i * lh
      ctx.save(); ctx.translate(90, y); ctx.scale(p, p); ctx.globalAlpha = Math.min(1, p)
      if (i === 1 && st.hl > 0) { // highlight quét trái → phải phía sau chữ
        const w = ctx.measureText(line).width
        ctx.fillStyle = C.yellow; ctx.fillRect(-12, -fs * 0.86, (w + 24) * st.hl, fs * 0.98)
      }
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 8
      const dark = i === 1 && st.hl > 0.5
      ctx.fillStyle = dark ? C.ink : '#fff'
      if (dark) ctx.shadowColor = 'transparent'
      ctx.fillText(line, 0, 0)
      if (i === 2 && st.pen > 0) penCircle(ctx, ctx.measureText(line).width, fs, st.pen)
      ctx.restore()
    })
    ctx.restore()

    // lớp ánh sáng: bóng cửa sổ trôi + vignette + hạt (ngoài camera, phủ toàn khung)
    ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0)
    gobo(ctx, st.gobo)
    const v = ctx.createRadialGradient(W / 2, H * 0.42, H * 0.25, W / 2, H * 0.42, H * 0.75)
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)')
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H)
    ctx.globalAlpha = 0.08; ctx.globalCompositeOperation = 'overlay'
    const ox = Math.floor((t * 30 * 37) % 256), oy = Math.floor((t * 30 * 91) % 256)
    for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) ctx.drawImage(grain, x, y)
    ctx.restore()

    // caption theo từ (Mystyle mặc định có caption): cụm ≤ 6 từ, trên y 1510
    drawCaption(ctx, t, opts.caption, scale)
  }

  return { draw, duration: opts.duration, width: W, height: H, dispose: () => tl.kill() }
}

function fitSize(ctx: CanvasRenderingContext2D, lines: string[], max: number, width: number) {
  ctx.font = `900 ${max}px 'Lato Black'`
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width))
  return w > width ? Math.floor(max * width / w) : max
}

function spaced(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, gap: number) {
  for (const ch of s) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + gap }
}

function penCircle(ctx: CanvasRenderingContext2D, w: number, fs: number, p: number) {
  // nét khoanh tay: ellipse hơi xoay, vẽ dần theo p, có vòng chồng ở cuối như bút thật
  const cx = w / 2, cy = -fs * 0.36, rx = w * 0.62, ry = fs * 0.78
  ctx.save(); ctx.shadowColor = 'transparent'; ctx.strokeStyle = C.red; ctx.lineWidth = 9; ctx.lineCap = 'round'
  ctx.beginPath()
  const end = -Math.PI * 0.9 + p * Math.PI * 2.25
  for (let a = -Math.PI * 0.9; a <= end; a += 0.04) {
    const k = 1 + 0.06 * Math.sin(a * 3)
    const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k + a * 4
    a === -Math.PI * 0.9 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
  }
  ctx.stroke(); ctx.restore()
}

export function gobo(ctx: CanvasRenderingContext2D, p: number) {
  ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = '#000'
  ctx.translate(-30 + p * 80, -p * 24)
  ctx.shadowColor = '#000'; ctx.shadowBlur = 30
  for (const x of [140, 610]) { ctx.beginPath(); ctx.moveTo(x, -40); ctx.lineTo(x + 75, -40); ctx.lineTo(x + 380, 2120); ctx.lineTo(x + 305, 2120); ctx.fill() }
  for (const y of [520, 1130]) { ctx.beginPath(); ctx.moveTo(-120, y); ctx.lineTo(1400, y - 90); ctx.lineTo(1400, y - 20); ctx.lineTo(-120, y + 70); ctx.fill() }
  ctx.restore()
}

export function drawCaption(ctx: CanvasRenderingContext2D, t: number, words: { w: string; s: number }[], scale: number) {
  const idx = words.findLastIndex((x) => x.s <= t); if (idx < 0) return
  const start = Math.floor(idx / 6) * 6, group = words.slice(start, Math.min(start + 6, words.length))
  ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.font = "900 54px 'Lato Black'"; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,.85)'
  const lines = wrap(ctx, group.map((g) => g.w), 840)
  lines.forEach((l, i) => {
    const y = 1490 - (lines.length - 1 - i) * 66
    ctx.strokeText(l, 500, y); ctx.fillStyle = C.paper; ctx.fillText(l, 500, y)
  })
  ctx.restore()
}

export function wrap(ctx: CanvasRenderingContext2D, ws: string[], max: number) {
  const out: string[] = []; let cur = ''
  for (const w of ws) { const n = cur ? cur + ' ' + w : w; if (ctx.measureText(n).width > max && cur) { out.push(cur); cur = w } else cur = n }
  if (cur) out.push(cur); return out.slice(-2)
}

export function makeGrain(n: number) {
  const c = document.createElement('canvas'); c.width = c.height = n
  const g = c.getContext('2d')!; const im = g.createImageData(n, n)
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) // hạt cố định, render lặp lại giống nhau
  for (let i = 0; i < im.data.length; i += 4) { const v = rnd() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255 }
  g.putImageData(im, 0, 0); return c
}

export function makeWood() {
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, W, H); grad.addColorStop(0, '#4a3529'); grad.addColorStop(1, C.walnut)
  g.fillStyle = grad; g.fillRect(0, 0, W, H)
  let s = 3; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 140; i++) { // vân gỗ ngang
    const y = rnd() * H; g.strokeStyle = `rgba(${rnd() > 0.5 ? '20,12,8' : '110,80,60'},${0.05 + rnd() * 0.08})`; g.lineWidth = 1 + rnd() * 4
    g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= W; x += 60) g.lineTo(x, y + Math.sin(x / 140 + i) * 6); g.stroke()
  }
  return c
}
