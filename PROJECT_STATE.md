# Mystyle Studio PWA — PROJECT_STATE

Cập nhật: 2026-12-07 · Giai đoạn: **Phase 2 (bản đầu) xong: voice/video → Whisper → MP4 có âm thanh; chờ người dùng thử trên iPhone**

Skill gốc: `~/.codex/skills/mystyle/` (không sửa). Dự án này đọc lại kiến thức của skill, không chép đè.

## 1. Phân tích skill Mystyle

Mystyle là skill dựng **B-roll / motion graphics 9:16 editorial documentary** bằng HyperFrames (HTML + CSS + GSAP, render bằng Chrome headless), kèm caption theo lời thoại (mặc định bật từ 07/12/2026).

| Thành phần | Nội dung | Định dạng |
|---|---|---|
| Quy tắc | `knowledge/cinematic-rules.md`, `references/composition-engine.md` (13 archetype, luật chuỗi), `references/captions.md`, `portraits.md`, `creative-director.md`, `knowledge/visual-style.md`, `motion-spec.md`, `styles/*/design.md` | Markdown |
| Dữ liệu sẵn | `knowledge/index.json` (15 kỹ thuật), `style-dna.json`, `presets.plan.json`, `asset-sources.json`, `schemas/*.schema.json`, `presets/*/preset.json` (tham số, timing, easing) | JSON |
| Preset | 18 preset: `presets/<id>/template.html` (##CSS/##BODY/##JS) + `_common.html` (stepEase 12 fps, typeOn, drawPen, gobo, vignette) | HTML/GSAP |
| Script | `footage_prep.py` (faster-whisper), `captions.py`, `asset_finder.py`, `cutout.py`, `map_geo.py`, `plan_check.py`, `run_job.py`, `build_preset.py`, `preset_hooks.py`, `qa_frames.py` | Python |
| Tài nguyên | `LatoBlack.ttf`, `gsap.min.js`, `paper.png`, surfaces (walnut/mat/wall), `maps/world_sat.jpg` + `countries.geojson` (8.8 MB), thư viện ảnh 24 MB, refs 32 MB | file |

**Phạm vi (chốt 2026-12-07):** chỉ làm tạo video B-roll từ voice/video. Phần talking head (face tracking, zoom hook, chữ dẫn/nhấn) đã bỏ khỏi dự án.

## 2. Tái sử dụng được trong trình duyệt

| Thành phần skill | Cách dùng trong app |
|---|---|
| Tham số + timing + easing của 18 preset (`preset.json`) | Nạp thẳng làm Preset Library (JSON) |
| Luật `plan_check.py` | Port sang TypeScript (~60 dòng) → kiểm tra Scene JSON không tốn token |
| `captions.py` (nhóm từ theo dấu câu, khoảng nghỉ, độ dài) | Port sang TS cho Typography Engine |
| `stepEase`, `drawPen`, `typeOn`, gobo, vignette, grain | Đã port bản đầu sang Canvas 2D (`src/engines/typography/typoScene.ts`) |
| GSAP | Dùng nguyên (npm `gsap`), điều khiển timeline paused + `seek(t)` y như HyperFrames |
| Composition engine, cinematic rules, creative director | Đưa vào prompt của Manual AI Mode (phần cần AI suy luận) |
| Font, texture, surfaces, map vệ tinh, geojson | Copy vào `public/` theo nhu cầu (map nặng 8.8 MB → tải khi cần) |
| `scene.schema.json` | Nền cho Scene JSON nhập/xuất |

## 3. Không chạy được trong trình duyệt

| Phụ thuộc | Thay thế đề xuất |
|---|---|
| HyperFrames CLI (Chrome headless chụp DOM) | Vẽ lại preset trên Canvas 2D / WebGL; Safari không chụp được DOM thành frame |
| FFmpeg (ghép, xfade, mux âm thanh, ASS) | WebCodecs + `mp4-muxer` (đã chạy); xfade vẽ trên canvas; âm thanh qua AudioEncoder AAC |
| faster-whisper (Python) | Manual AI Mode / nhập SRT; tùy chọn Whisper WASM/WebGPU ở phase sau (model 40–150 MB) |
| `cutout.py` (onnxruntime-node, u2net) | MediaPipe Selfie Segmentation hoặc onnxruntime-web (phase sau) |
| `asset_finder.py` (gọi Commons/Openverse) | Người dùng tự thêm ảnh; tìm ảnh qua AI ngoài; CORS chặn gọi trực tiếp nhiều nguồn |
| `map_geo.py` (PIL) | Port sang TS + canvas (geojson đã có) |
| Pillow/numpy QA | Đo trên canvas ImageData |

## 4. Đã làm trong Phase 1

- Dự án `mystyle-studio/`: React 18 + TypeScript + Vite 5, PWA tự viết (`public/manifest.webmanifest`, `public/sw.js`, icon 192/512/180), giao diện tiếng Việt, nút ≥ 48 px, tôn trọng safe-area iPhone.
- **Hardware Capability Detector** (`src/engines/hardware/detect.ts`): WebGPU, WebGL2 (tên GPU), WASM SIMD, Workers, OffscreenCanvas, WebCodecs (H.264 720p/1080p, HEVC, phần cứng hay phần mềm), AAC/Opus, MediaRecorder, OPFS, IndexedDB, dung lượng; tự đề xuất đường xuất, độ phân giải tối đa, tỉ lệ xem trước. Nút sao chép báo cáo JSON.
- **Thử typography** (`typoScene.ts`): cảnh kiểu preset `statement` (nền gỗ, bóng cửa sổ, nhãn đỏ, tít 3 dòng, highlight quét, khoanh bút đỏ, camera push, hạt phim, caption theo từ), xem trước thời gian thực, sửa chữ trực tiếp.
- **Export thử** (`exportMp4.ts`): canvas → VideoFrame → VideoEncoder (ưu tiên phần cứng) → mp4-muxer; đóng VideoFrame ngay, giới hạn hàng đợi encoder, hủy giữa chừng, dự phòng MediaRecorder. Lưu bằng Share Sheet (iOS) hoặc tải xuống.

### Kết quả đo (máy Windows dev, Chrome, GPU MX110) — CHƯA đo trên iPhone

| Thử | Kết quả |
|---|---|
| 720p, 4 s, 30 fps | 1.3 s, 89.6 frame/s (3× thời gian thực), H.264 phần cứng, 2.37 MB, phát lại 720×1280 đúng 4 s |
| 1080p, 4 s, 30 fps | 69.7 frame/s (2.3×), `avc1.640028` phần cứng, 5.07 MB |
| Service worker | Đăng ký, cache lõi ứng dụng (index, manifest, font, icon) |

### Kết quả iPhone 15 Pro Max (Safari 27.2, 2026-12-07) — báo cáo detector
- HTTPS ✓, chưa chạy standalone. CPU báo 4 luồng (Safari giới hạn), RAM không báo.
- WebGPU ✓ (Apple), WebGL2 ✓, WASM SIMD ✓, Workers ✓, OffscreenCanvas 2D ✓.
- WebCodecs Encoder/Decoder ✓; H.264 720p/1080p và HEVC 1080p **mã hóa phần cứng** ✓; AAC ✓, Opus ✓; MediaRecorder mp4/webm ✓.
- OPFS ✓, IndexedDB ✓, quota ~41 GB, chưa persisted.
- Đề xuất tự động: `webcodecs-hw`, tối đa 1080p, xem trước 50%.
- **Xuất thử 1080p, 4 s, 30 fps: 2,6 s (≈ 46 frame/s, 1,5× thời gian thực)**, H.264 `avc1.640028` phần cứng, 4,05 MB. Chưa có số đo 720p và chưa xác nhận lưu vào Ảnh / cài standalone.

**Việc cần người dùng làm:** mở bản HTTPS trên iPhone 15 Pro Max → tab "Thiết bị" → "Sao chép báo cáo" → tab "Thử render" xuất 720p và 1080p → gửi báo cáo + thời gian. WebCodecs và PWA đều cần HTTPS (http qua mạng LAN sẽ không chạy).

## 5. Triển khai HTTPS miễn phí

**2026-12-07:** triển khai ẩn danh Netlify (`npx netlify-cli deploy --allow-anonymous --dir dist --no-build --prod`) → https://visionary-selkie-094bb4.netlify.app (mật khẩu `My-Drop-Site`). Site ẩn danh bị xóa nếu không claim trong 60 phút; claim bằng tài khoản Netlify miễn phí để giữ lâu dài và bỏ mật khẩu. Link claim chỉ ghi trong hội thoại, không lưu ở đây.
Cập nhật bản mới sau khi claim: `npx netlify-cli deploy --dir dist --prod` (đăng nhập một lần).


`npm run build` → thư mục `dist/` tĩnh. Lựa chọn: Cloudflare Pages, Netlify (kéo thả `dist/`), hoặc GitHub Pages (`base: './'` đã sẵn). Không cần Xcode hay Apple Developer. Trên iPhone: Safari → Chia sẻ → "Thêm vào MH chính".

## 6. Lộ trình (điều chỉnh 2026-12-07: bỏ talking head, chỉ làm "tạo video B-roll từ file voice hoặc video")

Phạm vi mới: người dùng đưa **file voice (mp3/wav/m4a) hoặc video** → app tạo video minh họa 9:16 theo phong cách Mystyle (giống skill: transcript → cảnh → preset → MP4 có âm thanh gốc, caption mặc định bật). **Bỏ:** face tracking, zoom hook, masking người, glow/bloom talking head, chữ dẫn/chữ nhấn trên người nói.

| Phase | Nội dung | Điều kiện vào |
|---|---|---|
| 2 | Nhập voice/video (AudioDecoder / mp4 demux, xử lý theo đoạn), nhập transcript/SRT/Scene JSON, xuất MP4 **có âm thanh gốc** (AudioEncoder AAC), ghi ra OPFS thay vì RAM, Web Worker | Số đo iPhone 1080p 1,5× thời gian thực — đạt |
| 3 | Preset Library + Knowledge Engine: nạp `preset.json`, port `plan_check` + `captions` sang TS, 4–6 preset ưu tiên vẽ bằng Canvas (statement, big-number, torn-header, ink-panel, photo-scene, layer-stack), chuyển cảnh xfade; Manual AI Mode (xuất prompt + dữ liệu, nhập Scene JSON) | Phase 2 ổn định |
| 4 | Scene Controller + chỉnh tay (font, màu, cỡ, vị trí, hiệu ứng), thêm/thay ảnh B-roll, Project Manager (OPFS + IndexedDB), import/export preset | |
| 5 | Preset còn lại (bản đồ, báo highlight, timeline, hồ sơ), tách nền ảnh (tùy chọn, onnxruntime-web), WebGL cho blur/glow | Đo FPS thật |
| 6 | Hoàn thiện PWA offline, tối ưu bộ nhớ clip dài, AI Connector tùy chọn | |

## 7. Rủi ro đã biết

- Safari iOS: giới hạn bộ nhớ canvas (~ vài trăm MB tổng), `ctx.filter` hạn chế → blur/glow nên làm bằng WebGL; phải kiểm thử thật.
- Export hiện giữ MP4 trong RAM (`ArrayBufferTarget`) — đủ cho clip ngắn; video dài cần `StreamTarget` ghi ra OPFS (Phase 2).
- Chưa có âm thanh trong file xuất (chỉ hình).
- `navigator.deviceMemory` không có trên iOS → app không biết RAM thật, dùng mức an toàn.

## 8. Lệnh

```
npm install
npm run dev      # phát triển (http://localhost:5173)
npm run build    # bản triển khai → dist/
npm run preview  # chạy thử bản build (có service worker)
```

## 9. Phase 2 (2026-12-07) — voice/video → Whisper → MP4 có âm thanh

Đã làm: tab "Tạo video": chọn file voice/video → giải mã WebAudio (PCM gốc + mono 16 kHz) → Whisper trong Web Worker (transformers.js 4.3.2, model `onnx-community/whisper-{base,small}_timestamped`, tiếng Việt, timestamp từng từ, WASM đa luồng hoặc WebGPU thử nghiệm) → sửa từ bằng cách chạm → lưu SRT → xuất MP4 H.264 + AAC (âm thanh gốc) bằng WebCodecs. Cảnh xuất là cảnh chờ (nền gỗ + caption theo cụm); preset Mystyle thật vào ở Phase 3.
- Trang bật COOP/COEP (`public/_headers`, vite headers) → `crossOriginIsolated` ✓ → WASM đa luồng. ORT wasm lưu cục bộ `public/ort/` (28 MB).
- Đo trên máy Windows dev (Chrome, base, WASM): tải model 33 s (lần đầu), nhận dạng 30 s âm thanh trong 15,4 s (1,9× thời gian thực), xuất MP4 30 s 1080p có âm thanh 11 s; âm thanh AAC giải mã lại đúng (30,0 s, peak 0,75), caption khớp lời.
- Chất lượng tiếng Việt model base trung bình (vd. "85" thay "80", "thù hợp" thay "thù hận") → cần sửa tay hoặc dùng small. Chưa so sánh small.

Giới hạn đã biết: file đọc cả vào RAM (giới hạn 400 MB, clip dài cần giải mã theo đoạn); MP4 giữ trong RAM trước khi lưu; model small ~250 MB có thể nặng trên iPhone; WebGPU Whisper chưa kiểm chứng; chưa đo trên iPhone.

## 10. Kết quả iPhone Phase 2 (cập nhật)
- Whisper CPU (WASM) + xuất MP4 có âm thanh gốc: **chạy được trên iPhone 15 Pro Max**.
- WebGPU trên iPhone: lỗi (đã đổi sang bản ORT asyncify nhưng vẫn lỗi) → ô GPU bị tắt trên iOS trong code (chưa deploy: Netlify ẩn danh hết hạn mức ngày).
- ORT: CPU dùng `ort-wasm-simd-threaded.*`, WebGPU dùng `.asyncify.*` (jsep không có webgpuInit). Worker tự fallback WASM nếu WebGPU lỗi.
- sw.js v3 chèn COOP/COEP để bật đa luồng; chưa xác nhận trên iPhone.
- Việc kế: deploy lại, đo tốc độ base/small, Phase 3 (Preset Library + Manual AI Mode).
- iPhone 15 Pro Max, model **small**, WASM, **đa luồng bật** (crossOriginIsolated qua SW): tải model 48,1 s (lần đầu), nhận dạng 63,8 s cho 69,9 s âm thanh = 1,10× thời gian thực, 324 từ.

## 11. Phase 3 — Preset Library + Manual AI Mode (desktop-verified, chưa thử iPhone)
- `src/engines/presets/library.ts`: 11 preset vẽ Canvas 2D, hàm thuần của thời gian cục bộ: statement, big-number, ratio-bar, year-range, timeline-spotlight, folder-pullout, photo-scene, ink-panel, layer-stack, torn-header, newspaper-highlight. Nguồn: preset.json của skill vox-broll/mystyle (purpose, trigger, params).
- Chưa port: map-route (cần ảnh vệ tinh/bản đồ), case-board, article-scene (+ cutout, WebGL → Phase 5).
- `src/engines/presets/project.ts`: `createProject(specs, words, duration, photos)` ghép cảnh theo thời gian (chỗ trống = nền gỗ + caption), caption chồng lên; `buildPrompt` (lời nhắc cho AI ngoài: danh mục preset + lời thoại có giây) và `parsePlan` (kiểm tra JSON, bỏ preset lạ/cảnh cần ảnh mà chưa có ảnh, cắt chồng lấn).
- UI tab "Tạo video": chọn nhiều ảnh (ImageBitmap 1600 px) → Sao chép lời nhắc → dán JSON → Áp dụng → xem trước kéo thanh trượt → xuất MP4. Không có kế hoạch = cảnh nền gỗ + caption như Phase 2.
- Kiểm tra desktop: 11 preset vẽ không lỗi (contact sheet), xuất 6 s 540×960 WebCodecs 1,5 s. Cần thử trên iPhone: ảnh lớn, preview, tốc độ xuất nhiều preset.
- Giới hạn: chuyển cảnh là cắt thẳng; ảnh chỉ qua số thứ tự; chưa lưu/mở dự án (Phase 4).
