import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

// Service worker chỉ ở bản build: tránh cache code khi đang phát triển
// Lần đầu SW chưa kiểm soát trang → tải lại một lần để trang có COOP/COEP (đa luồng).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(async () => {
    await navigator.serviceWorker.ready
    if (!crossOriginIsolated && !sessionStorage.getItem('coi-reload')) { sessionStorage.setItem('coi-reload', '1'); location.reload() }
  }).catch(() => {})
}
