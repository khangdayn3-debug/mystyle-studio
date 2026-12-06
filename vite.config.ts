import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const coi = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
// base './' để chạy được dưới thư mục con (GitHub Pages) lẫn tên miền riêng
export default defineConfig({ plugins: [react()], base: './', build: { target: 'es2022' }, worker: { format: 'es' },
  // COOP/COEP → crossOriginIsolated → WASM đa luồng (SharedArrayBuffer) cho Whisper; Netlify dùng public/_headers
  server: { headers: coi }, preview: { headers: coi } })
