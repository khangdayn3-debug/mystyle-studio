// Thư viện preset Mystyle (Phase 3) vẽ bằng Canvas 2D. Mỗi preset là hàm thuần của thời gian cục bộ t (giây),
// nên seek/xuất từng frame cho kết quả xác định, giống bản HyperFrames. Chỉ port các preset không cần tài nguyên nặng;
// map-route, case-board, article-scene chưa có (xem PROJECT_STATE.md).
import { createTypoScene } from '../typography/typoScene'
import { makeGrain, makeWood, gobo, wrap } from '../typography/typoScene'

export const W = 1080, H = 1920
const C = { ink: '#191613', yellow: '#FFE600', red: '#C8102E', paper: '#f4efe4', walnut: '#362a23' }
const F = (px: number) => `900 ${px}px 'Lato Black', sans-serif`

export type Params = Record<string, any>
export interface Photos { get(i: number): ImageBitmap | undefined }
export interface Built { draw(ctx: CanvasRenderingContext2D, t: number): void; dispose(): void }
export interface Preset {
  id: string; purpose: string; trigger: string
  params: Record<string, string> // tên → mô tả + giá trị mặc định (đưa vào lời nhắc cho AI)
  needsPhoto?: boolean
  build(p: Params, duration: number, photos: Photos): Built
}

// ---- tiện ích ----
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const prog = (t: number, at: number, dur: number) => clamp((t - at) / dur)
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3)
const back = (x: number) => { const c = 1.8; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2) }
const stepped = (x: number, fps = 12, dur = 0.35) => { const n = Math.max(1, Math.round(dur * fps)); return Math.floor(x * n) / n } // nhịp 12 fps như bản gốc
const num = (v: any, d: number) => (v == null || v === '' || isNaN(+v) ? d : +v)
const str = (v: any, d = '') => (v == null ? d : String(v))

let _wood: HTMLCanvasElement | null = null, _grain: HTMLCanvasElement | null = null
const wood = () => (_wood ??= makeWood()), grain = () => (_grain ??= makeGrain(256))

function surface(ctx: CanvasRenderingContext2D, kind: 'wood' | 'paper' | 'dark', t: number, dur: number) {
  if (kind === 'wood') ctx.drawImage(wood(), 0, 0)
  else { ctx.fillStyle = kind === 'paper' ? '#d9d0bd' : '#14110f'; ctx.fillRect(0, 0, W, H) }
  if (kind === 'wood') gobo(ctx, clamp(t / dur))
  overlay(ctx, t)
}
function overlay(ctx: CanvasRenderingContext2D, t: number) { // vignette + hạt, vẽ sau cùng
  const v = ctx.createRadialGradient(W / 2, H * 0.42, H * 0.25, W / 2, H * 0.42, H * 0.75)
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H)
  ctx.save(); ctx.globalAlpha = 0.08; ctx.globalCompositeOperation = 'overlay'
  const ox = Math.floor((t * 30 * 37) % 256), oy = Math.floor((t * 30 * 91) % 256)
  for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) ctx.drawImage(grain(), x, y)
  ctx.restore()
}

function cover(ctx: CanvasRenderingContext2D, img: ImageBitmap, x: number, y: number, w: number, h: number, fx = 0.5, fy = 0.5, zoom = 1) {
  const s = Math.max(w / img.width, h / img.height) * zoom, sw = w / s, sh = h / s
  const sx = Math.max(0, Math.min(img.width - sw, fx * img.width - sw / 2)), sy = Math.max(0, Math.min(img.height - sh, fy * img.height - sh / 2))
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}
function placeholder(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label = 'ẢNH') {
  const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#4b4540'); g.addColorStop(1, '#2a2622')
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.font = F(48); ctx.textAlign = 'center'; ctx.fillText(label, x + w / 2, y + h / 2); ctx.textAlign = 'left'
}
function drawPhoto(ctx: CanvasRenderingContext2D, ph: Photos, idx: any, x: number, y: number, w: number, h: number, fx = 0.5, fy = 0.5, zoom = 1) {
  const img = ph.get(num(idx, 0)); if (img) cover(ctx, img, x, y, w, h, fx, fy, zoom); else placeholder(ctx, x, y, w, h)
}
function fitFont(ctx: CanvasRenderingContext2D, text: string, max: number, width: number) {
  ctx.font = F(max); const w = ctx.measureText(text).width; return w > width ? Math.floor(max * width / w) : max
}
const shadow = (ctx: CanvasRenderingContext2D, b = 24, y = 8) => { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = b; ctx.shadowOffsetY = y }
const noShadow = (ctx: CanvasRenderingContext2D) => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0 }
function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, color: string, px = 34) {
  ctx.font = F(px); const w = ctx.measureText(text).width + 48
  shadow(ctx, 14, 6); ctx.fillStyle = fill; ctx.fillRect(x, y - px, w, px * 1.7); noShadow(ctx)
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(text, x + 24, y - px * 0.15); ctx.textBaseline = 'alphabetic'
}
function penCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, p: number) {
  if (p <= 0) return
  ctx.save(); ctx.strokeStyle = C.red; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.beginPath()
  const end = -Math.PI * 0.9 + p * Math.PI * 2.25
  for (let a = -Math.PI * 0.9; a <= end; a += 0.05) { const k = 1 + 0.03 * Math.sin(a * 2.3), x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k; a === -Math.PI * 0.9 ? ctx.moveTo(x, y) : ctx.lineTo(x, y) }
  ctx.stroke(); ctx.restore()
}
function camera(ctx: CanvasRenderingContext2D, z: number, cx = W / 2, cy = H * 0.45) { ctx.translate(cx, cy); ctx.scale(z, z); ctx.translate(-cx, -cy) }
const mk = (dur: number, f: (ctx: CanvasRenderingContext2D, t: number) => void): Built => ({ draw: f, dispose() {} })

// ---- các preset ----
const statement: Preset = {
  id: 'statement', purpose: 'Một câu/luận điểm lớn trên nền gỗ, dòng 2 highlight vàng, dòng 3 khoanh bút đỏ',
  trigger: 'câu hỏi then chốt, kết luận, luận điểm, hook',
  params: { kicker: 'nhãn đỏ nhỏ, mặc định "CÂU HỎI"', lines: 'mảng đúng 3 dòng chữ ngắn (in hoa tự động)' },
  build(p, duration) {
    const l = (Array.isArray(p.lines) ? p.lines : []).map((x: any) => str(x).toUpperCase())
    const lines = [l[0] ?? '', l[1] ?? '', l[2] ?? ''] as [string, string, string]
    const s = createTypoScene({ kicker: str(p.kicker, 'CÂU HỎI').toUpperCase(), lines, caption: [], duration })
    return { draw: (ctx, t) => s.draw(ctx, t, ctx.getTransform().a), dispose: s.dispose }
  },
}

const bigNumber: Preset = {
  id: 'big-number', purpose: 'Cho cảm nhận quy mô: số cũ bị ô giấy số mới đập đè', trigger: 'số liệu có nguồn, thay đổi/so sánh một con số',
  params: { label: 'nhãn trên, mặc định "SỐ MINH HỌA"', from: 'số cũ', to: 'số mới', unit: 'đơn vị', source: 'nguồn (bắt buộc nếu là số thật)' },
  build: (p, dur) => mk(dur, (ctx, t) => {
    surface(ctx, 'wood', t, dur); ctx.save(); camera(ctx, 1 + 0.04 * clamp(t / dur))
    pill(ctx, str(p.label, 'SỐ MINH HỌA').toUpperCase(), 90, 600, C.red, '#fff')
    const a = outCubic(prog(t, 0.2, 0.4)); ctx.save(); ctx.globalAlpha = a
    ctx.font = F(fitFont(ctx, str(p.from), 300, 860)); ctx.fillStyle = 'rgba(244,239,228,.55)'; ctx.fillText(str(p.from), 90, 900)
    const w = ctx.measureText(str(p.from)).width, k = prog(t, 0.7, 0.25); ctx.fillStyle = C.red; ctx.fillRect(80, 820, w * k + 20, 14); ctx.restore()
    const s = prog(t, 1.2, 0.35); if (s > 0) {
      const sc = 1 + 0.6 * (1 - back(stepped(s))); ctx.save(); ctx.translate(540, 1240); ctx.rotate(-2 * Math.PI / 180); ctx.scale(sc, sc)
      shadow(ctx, 30, 14); ctx.fillStyle = C.paper; ctx.fillRect(-440, -230, 880, 400); noShadow(ctx)
      ctx.fillStyle = C.red; ctx.textAlign = 'center'; ctx.font = F(fitFont(ctx, str(p.to), 280, 780)); ctx.fillText(str(p.to), 0, 40)
      ctx.fillStyle = C.ink; ctx.font = F(48); ctx.fillText(str(p.unit).toUpperCase(), 0, 120); ctx.restore()
    }
    if (p.source) { ctx.font = F(30); ctx.fillStyle = 'rgba(244,239,228,.7)'; ctx.globalAlpha = prog(t, 1.6, 0.4); ctx.fillText('NGUỒN: ' + str(p.source).toUpperCase(), 90, 1560) }
    ctx.restore(); overlay(ctx, t)
  }),
}

const ratioBar: Preset = {
  id: 'ratio-bar', purpose: 'Tỉ lệ phần trăm lớn/nhỏ (vd 95% – 5%) thành dải giấy, phần nhỏ bị khoanh đỏ', trigger: 'tỉ lệ, cơ cấu, "chỉ còn X%"',
  params: { big: 'số phần lớn (0-100)', small: 'số phần nhỏ', big_label: 'nhãn phần lớn', small_label: 'nhãn phần nhỏ', note: 'ghi chú nguồn' },
  build: (p, dur) => mk(dur, (ctx, t) => {
    surface(ctx, 'dark', t, dur); const big = num(p.big, 95), small = num(p.small, 5), tot = big + small || 1
    const x = 90, y = 820, w = 900, h = 180, bw = w * (big / tot) * outCubic(prog(t, 0.3, 0.7))
    ctx.fillStyle = C.paper; ctx.fillRect(x, y, bw, h)
    ctx.fillStyle = C.ink; ctx.font = F(110); ctx.fillText(`${big}%`, x + 24, y + 135)
    ctx.font = F(40); ctx.fillStyle = C.paper; ctx.fillText(str(p.big_label).toUpperCase(), x, y - 30)
    const s = prog(t, num(p.slam_at, 1.4), 0.35)
    if (s > 0) {
      const sw = w * (small / tot), sc = 1 + 0.5 * (1 - back(stepped(s)))
      ctx.save(); ctx.translate(x + w - sw / 2, y + h / 2); ctx.scale(sc, sc); ctx.fillStyle = C.red; ctx.fillRect(-sw / 2, -h / 2, sw, h); ctx.restore()
      ctx.fillStyle = C.yellow; ctx.font = F(110); ctx.textAlign = 'right'; ctx.fillText(`${small}%`, x + w, y + h + 150)
      ctx.font = F(40); ctx.fillStyle = C.paper; ctx.fillText(str(p.small_label).toUpperCase(), x + w, y + h + 215); ctx.textAlign = 'left'
      penCircle(ctx, x + w - sw / 2, y + h / 2, sw / 2 + 50, h * 0.8, prog(t, 1.9, 0.5))
    }
    if (p.note) { ctx.font = F(30); ctx.fillStyle = 'rgba(244,239,228,.6)'; ctx.fillText(str(p.note).toUpperCase(), x, 1500) }
    overlay(ctx, t)
  }),
}

const yearRange: Preset = {
  id: 'year-range', purpose: 'Khoảng thời gian từ năm A tới năm B: hai năm lớn, thanh đỏ nối, nhãn', trigger: '"trong 10 năm", "từ 2012 đến 2022"',
  params: { y1: 'năm bắt đầu', y2: 'năm kết thúc', label: 'nhãn ngắn, vd "10 NĂM"' },
  build: (p, dur) => mk(dur, (ctx, t) => {
    surface(ctx, 'wood', t, dur); ctx.save(); camera(ctx, 1 + 0.04 * clamp(t / dur))
    ctx.font = F(250); ctx.fillStyle = C.paper; shadow(ctx, 26, 8)
    const a = outCubic(prog(t, 0.3, 0.35)), b = outCubic(prog(t, 0.9, 0.35))
    ctx.globalAlpha = a; ctx.fillText(str(p.y1), 90, 760); ctx.globalAlpha = b; ctx.fillText(str(p.y2), 90, 1180); noShadow(ctx); ctx.globalAlpha = 1
    const k = prog(t, 0.6, 0.5); ctx.fillStyle = C.red; ctx.fillRect(120, 800, 18, 340 * outCubic(k))
    const l = prog(t, 1.5, 0.35); if (l > 0) { ctx.save(); ctx.translate(250, 970); ctx.rotate(-3 * Math.PI / 180); ctx.scale(back(stepped(l)), back(stepped(l))); pill(ctx, str(p.label).toUpperCase(), 0, 0, C.yellow, C.ink, 64); ctx.restore() }
    ctx.restore(); overlay(ctx, t)
  }),
}

const timeline: Preset = {
  id: 'timeline-spotlight', purpose: 'Neo một mốc năm: đèn rọi bật, năm lớn, nhãn sự kiện', trigger: 'mốc thời gian, "năm 1975", ngày sự kiện',
  params: { year: 'năm/mốc', label: 'nhãn sự kiện ngắn' },
  build: (p, dur) => mk(dur, (ctx, t) => {
    ctx.fillStyle = '#0c0a09'; ctx.fillRect(0, 0, W, H)
    const on = outCubic(prog(t, 0.2, 0.5)), g = ctx.createRadialGradient(W / 2, 900, 40, W / 2, 900, 700)
    g.addColorStop(0, `rgba(255,236,190,${0.55 * on})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    ctx.save(); camera(ctx, 1 + 0.05 * clamp(t / dur), W / 2, 900); ctx.textAlign = 'center'
    const s = prog(t, 0.5, 0.4); ctx.globalAlpha = clamp(s * 2); ctx.fillStyle = C.paper; ctx.font = F(fitFont(ctx, str(p.year), 330, 900)); ctx.fillText(str(p.year), W / 2, 960)
    const l = prog(t, 1.1, 0.35); if (l > 0) { ctx.globalAlpha = 1; ctx.save(); ctx.translate(W / 2, 1090); ctx.scale(back(stepped(l)), back(stepped(l)))
      ctx.font = F(52); const w = ctx.measureText(str(p.label).toUpperCase()).width + 60; ctx.fillStyle = C.red; ctx.fillRect(-w / 2, -50, w, 90); ctx.fillStyle = '#fff'; ctx.fillText(str(p.label).toUpperCase(), 0, 16); ctx.restore() }
    ctx.restore(); overlay(ctx, t)
  }),
}

const folder: Preset = {
  id: 'folder-pullout', purpose: 'Liệt kê 2–3 ý như thẻ hồ sơ rút ra từ bìa kẹp; ý chính bị khoanh đỏ', trigger: 'danh sách 2–3 ý/đặc điểm/lý do',
  params: { title: 'tiêu đề bìa', items: 'mảng 2–3 ý ngắn', circle_item: 'số thứ tự ý cần khoanh (1-3), 0 = không' },
  build: (p, dur) => mk(dur, (ctx, t) => {
    surface(ctx, 'wood', t, dur); const items: string[] = (Array.isArray(p.items) ? p.items : []).slice(0, 3).map((x: any) => str(x))
    ctx.save(); camera(ctx, 1 + 0.03 * clamp(t / dur))
    ctx.fillStyle = '#b08a52'; shadow(ctx, 30, 14); ctx.fillRect(70, 520, 940, 1000); noShadow(ctx)
    ctx.fillStyle = C.ink; ctx.font = F(fitFont(ctx, str(p.title).toUpperCase(), 84, 820)); ctx.fillText(str(p.title).toUpperCase(), 110, 640)
    items.forEach((it, i) => {
      const k = outCubic(prog(t, 0.6 + i * 0.45, 0.4)), y = 740 + i * 230
      ctx.save(); ctx.translate((1 - k) * 700, 0); ctx.rotate((i % 2 ? 1 : -1) * 0.012); shadow(ctx, 16, 8); ctx.fillStyle = C.paper; ctx.fillRect(120, y, 840, 180); noShadow(ctx)
      ctx.fillStyle = C.ink; ctx.font = F(fitFont(ctx, it.toUpperCase(), 70, 740)); ctx.fillText(it.toUpperCase(), 160, y + 115)
      if (i + 1 === num(p.circle_item, 0)) penCircle(ctx, 540, y + 90, 440, 100, prog(t, 0.6 + items.length * 0.45 + 0.3, 0.45)); ctx.restore()
    })
    ctx.restore(); overlay(ctx, t)
  }),
}

const photoScene: Preset = {
  id: 'photo-scene', purpose: 'Ảnh thật toàn khung có camera đẩy vào điểm nhấn, thẻ tên, nhãn', trigger: 'nhắc tới một người, nơi chốn hoặc sự kiện có ảnh thật',
  params: { photo: 'số thứ tự ảnh (1,2,…)', fx: '0-1 điểm nhấn ngang', fy: '0-1 điểm nhấn dọc', kicker: 'nhãn nhỏ phía trên', tag: 'thẻ tên lớn', credit: 'ghi nguồn ảnh' },
  needsPhoto: true,
  build: (p, dur, ph) => mk(dur, (ctx, t) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); const z = 1 + 0.12 * clamp(t / dur)
    drawPhoto(ctx, ph, p.photo, 0, 0, W, H, num(p.fx, 0.5), num(p.fy, 0.4), z)
    const g = ctx.createLinearGradient(0, H * 0.55, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.75)'); ctx.fillStyle = g; ctx.fillRect(0, H * 0.55, W, H * 0.45)
    if (p.kicker) { const k = prog(t, 0.3, 0.3); ctx.save(); ctx.globalAlpha = k; pill(ctx, str(p.kicker).toUpperCase(), 70, 300, C.red, '#fff', 32); ctx.restore() }
    const s = prog(t, 0.5, 0.35); if (p.tag && s > 0) { ctx.save(); ctx.translate(70, 1330); ctx.scale(back(stepped(s)), back(stepped(s))); ctx.font = F(fitFont(ctx, str(p.tag).toUpperCase(), 100, 900)); ctx.fillStyle = '#fff'; shadow(ctx, 20, 6); ctx.fillText(str(p.tag).toUpperCase(), 0, 0); ctx.restore() }
    if (p.credit) { ctx.font = F(26); ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fillText('ẢNH: ' + str(p.credit).toUpperCase(), 70, 1400) }
    overlay(ctx, t)
  }),
}

const inkPanel: Preset = {
  id: 'ink-panel', purpose: 'Ảnh tư liệu lớn tan vào nền mực + khối chữ biên tập (năm, ngày, câu ngắn, tiêu đề)', trigger: 'mốc lịch sử có năm/ngày, tiểu sử, sự kiện cần ngữ cảnh',
  params: { photo: 'số thứ tự ảnh', year: 'năm', date: 'ngày/sự kiện', body: 'một câu ngắn', title: 'tiêu đề giãn chữ' },
  needsPhoto: true,
  build: (p, dur, ph) => mk(dur, (ctx, t) => {
    ctx.fillStyle = '#100d0b'; ctx.fillRect(0, 0, W, H)
    const reveal = outCubic(prog(t, 0, 0.9)), ph_h = 1150 * reveal
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, ph_h); ctx.clip(); drawPhoto(ctx, ph, p.photo, 0, 0, W, 1150, 0.5, 0.35, 1 + 0.06 * clamp(t / dur)); ctx.restore()
    const g = ctx.createLinearGradient(0, 750, 0, 1180); g.addColorStop(0, 'rgba(16,13,11,0)'); g.addColorStop(1, '#100d0b'); ctx.fillStyle = g; ctx.fillRect(0, 750, W, 430)
    ctx.textAlign = 'center'; const a = stepped(prog(t, 0.9, 0.4))
    ctx.globalAlpha = a; ctx.fillStyle = C.yellow; ctx.font = F(130); ctx.fillText(p.year ? `– ${p.year} –` : '', W / 2, 1290)
    ctx.fillStyle = C.paper; ctx.font = F(48); ctx.fillText(str(p.date).toUpperCase(), W / 2, 1360)
    ctx.globalAlpha = prog(t, 1.2, 0.3); ctx.fillStyle = C.red; ctx.fillRect(W / 2 - 160 * prog(t, 1.2, 0.3), 1395, 320 * prog(t, 1.2, 0.3), 5)
    ctx.globalAlpha = prog(t, 1.4, 0.4); ctx.fillStyle = 'rgba(244,239,228,.85)'; ctx.font = F(40)
    wrap(ctx, str(p.body).split(' '), 860).forEach((l, i) => ctx.fillText(l, W / 2, 1460 + i * 52))
    ctx.globalAlpha = prog(t, 1.6, 0.6); ctx.fillStyle = '#fff'; ctx.font = F(60); const ttl = str(p.title).toUpperCase().split('').join(' '); ctx.fillText(ttl, W / 2, 1620)
    ctx.textAlign = 'left'; ctx.globalAlpha = 1; overlay(ctx, t)
  }),
}

const layerStack: Preset = {
  id: 'layer-stack', purpose: 'Nhiều lớp parallax: nền ảnh mờ tối, chữ lớn phía sau, ảnh in có viền giấy ở trước', trigger: 'mặc định cho cảnh có người/sự kiện thật',
  params: { bg: 'số thứ tự ảnh nền', card: 'số thứ tự ảnh in (tùy chọn)', word: 'chữ lớn phía sau (tùy chọn)', side: '1 hoặc -1: hướng trôi' },
  needsPhoto: true,
  build: (p, dur, ph) => mk(dur, (ctx, t) => {
    const k = clamp(t / dur), side = num(p.side, 1) >= 0 ? 1 : -1
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H)
    ctx.save(); ctx.filter = 'blur(14px) brightness(.45)'; drawPhoto(ctx, ph, p.bg, -60 - side * 30 * k, -40, W + 120, H + 80, 0.5, 0.5, 1.05); ctx.restore()
    if (p.word) { ctx.save(); ctx.font = F(fitFont(ctx, str(p.word).toUpperCase(), 320, 1000)); ctx.fillStyle = 'rgba(244,239,228,.9)'; ctx.globalAlpha = outCubic(prog(t, 0.2, 0.5)); ctx.textAlign = 'center'; ctx.fillText(str(p.word).toUpperCase(), W / 2 + side * 60 * k, 560); ctx.restore() }
    if (p.card != null && p.card !== '') {
      const d = outCubic(prog(t, 0.15, 0.45)); ctx.save(); ctx.translate(W / 2 + side * 40 * (k - 0.5) + 40, 1000 - (1 - d) * 500 + 30 * k); ctx.rotate(side * (-0.04 + 0.02 * k))
      shadow(ctx, 36, 18); ctx.fillStyle = C.paper; ctx.fillRect(-380, -480, 760, 920); noShadow(ctx); drawPhoto(ctx, ph, p.card, -350, -450, 700, 800, 0.5, 0.4, 1 + 0.05 * k); ctx.restore()
    }
    overlay(ctx, t)
  }),
}

const tornHeader: Preset = {
  id: 'torn-header', purpose: 'Mở chương: giấy xé chéo + tít 2 dòng (dòng 2 gạch đỏ) + ảnh hero viền in', trigger: 'bắt đầu chủ đề mới, câu hỏi lớn, tiêu đề cảm xúc',
  params: { photo: 'số thứ tự ảnh hero', line1: 'tít dòng 1', line2: 'tít dòng 2 (gạch đỏ)', label: 'nhãn khoanh đỏ trên ảnh' },
  needsPhoto: true,
  build: (p, dur, ph) => mk(dur, (ctx, t) => {
    surface(ctx, 'wood', t, dur); ctx.save(); camera(ctx, 1 + 0.04 * clamp(t / dur))
    const s = outCubic(prog(t, 0, 0.45)); ctx.save(); ctx.translate((1 - s) * -1200, 0)
    shadow(ctx, 30, 14); ctx.fillStyle = C.paper; ctx.beginPath(); ctx.moveTo(-40, 380); ctx.lineTo(1120, 300)
    for (let x = 1120, i = 0; x > -40; x -= 40, i++) ctx.lineTo(x, 1000 + (i % 2 ? 26 : -10) + (x / 1120) * -60); ctx.closePath(); ctx.fill(); noShadow(ctx); ctx.restore()
    ctx.fillStyle = C.ink; ctx.font = F(fitFont(ctx, str(p.line1).toUpperCase(), 110, 880)); ctx.globalAlpha = stepped(prog(t, 0.4, 0.35)); ctx.fillText(str(p.line1).toUpperCase(), 90, 560)
    ctx.font = F(fitFont(ctx, str(p.line2).toUpperCase(), 110, 880)); ctx.globalAlpha = stepped(prog(t, 0.6, 0.35)); ctx.fillText(str(p.line2).toUpperCase(), 90, 700); ctx.globalAlpha = 1
    ctx.fillStyle = C.red; ctx.fillRect(90, 725, 700 * outCubic(prog(t, 0.9, 0.4)), 12)
    const h = outCubic(prog(t, 1.1, 0.4)); ctx.save(); ctx.translate(540, 1280 - (1 - h) * 300); ctx.rotate(0.03); ctx.globalAlpha = h
    shadow(ctx, 28, 14); ctx.fillStyle = C.paper; ctx.fillRect(-400, -340, 800, 700); noShadow(ctx); drawPhoto(ctx, ph, p.photo, -370, -310, 740, 580, 0.5, 0.4, 1)
    if (p.label) { ctx.fillStyle = C.ink; ctx.font = F(36); ctx.fillText(str(p.label).toUpperCase(), -370, 330); penCircle(ctx, -370 + ctx.measureText(str(p.label).toUpperCase()).width / 2, 318, ctx.measureText(str(p.label).toUpperCase()).width / 2 + 30, 40, prog(t, 1.7, 0.45)) }
    ctx.restore(); ctx.restore(); overlay(ctx, t)
  }),
}

const newspaper: Preset = {
  id: 'newspaper-highlight', purpose: 'Chứng minh sự kiện bằng trang báo trên bàn gỗ: tít lớn, highlight vàng, khoanh đỏ', trigger: 'sự kiện/điểm then chốt cần "bằng chứng" dạng báo',
  params: { masthead: 'tên báo (nên ghi rõ nếu minh họa)', headline: 'tít 2-3 dòng, dùng mảng', flag: 'ghi chú, vd "BÁO TÁI TẠO · MINH HỌA"' },
  build: (p, dur) => mk(dur, (ctx, t) => {
    surface(ctx, 'wood', t, dur); ctx.save(); camera(ctx, 1 + 0.05 * clamp(t / dur))
    const s = outCubic(prog(t, 0, 0.45)); ctx.translate(0, (1 - s) * 900); ctx.rotate(-0.012)
    shadow(ctx, 36, 18); ctx.fillStyle = '#e9e1cd'; ctx.fillRect(90, 380, 900, 1150); noShadow(ctx)
    ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.font = F(fitFont(ctx, str(p.masthead, 'TỜ BÁO').toUpperCase(), 80, 820)); ctx.fillText(str(p.masthead, 'TỜ BÁO').toUpperCase(), W / 2, 500)
    ctx.fillRect(130, 530, 820, 5); ctx.textAlign = 'left'
    const hl: string[] = (Array.isArray(p.headline) ? p.headline : [str(p.headline)]).slice(0, 3).map((x: any) => str(x).toUpperCase())
    const fs = Math.min(...hl.map((l) => fitFont(ctx, l, 110, 820)), 110)
    hl.forEach((l, i) => { const y = 660 + i * fs * 1.05; ctx.font = F(fs)
      if (i === 1) { ctx.fillStyle = C.yellow; ctx.fillRect(126, y - fs * 0.85, (ctx.measureText(l).width + 14) * prog(t, 1.0, 0.4), fs * 0.98) }
      ctx.fillStyle = C.ink; ctx.fillText(l, 130, y) })
    ctx.fillStyle = 'rgba(25,22,19,.25)'; for (let i = 0; i < 9; i++) ctx.fillRect(130, 960 + i * 52, i % 3 === 2 ? 520 : 820, 14)
    if (hl[hl.length - 1]) penCircle(ctx, 130 + 380, 660 + (hl.length - 1) * fs * 1.05 - fs * 0.3, 430, fs * 0.7, prog(t, 1.7, 0.45))
    if (p.flag) { ctx.font = F(26); ctx.fillStyle = C.red; ctx.fillText(str(p.flag).toUpperCase(), 130, 1490) }
    ctx.restore(); overlay(ctx, t)
  }),
}

export const PRESETS: Record<string, Preset> = Object.fromEntries([statement, bigNumber, ratioBar, yearRange, timeline, folder, photoScene, inkPanel, layerStack, tornHeader, newspaper].map((p) => [p.id, p]))
