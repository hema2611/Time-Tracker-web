import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './auth.jsx'
import './index.css'

// Crashes in the browser go to the API's log (Vercel Runtime Logs), so they can be seen without the user's console.
const sent = new Set()
const report = (kind, e, message) => {
  const msg = String(message || e?.message || e || 'Unknown error').slice(0, 500)
  if (sent.has(msg) || sent.size >= 20) return // same error once per page load, and never a flood
  sent.add(msg)
  fetch('/api/client-errors', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tracker-ui' },
    body: JSON.stringify({ kind, message: msg, stack: String(e?.stack || '').slice(0, 3000), url: location.href }) }).catch(() => {})
}
window.addEventListener('error', ev => report('error', ev.error, ev.message))
window.addEventListener('unhandledrejection', ev => report('promise', ev.reason))

// A page loaded before a deploy asks for the old CSS/JS files, which no longer exist: reload once to get the new ones.
const reloadOnce = () => { if (sessionStorage.getItem('stale-reload')) return; sessionStorage.setItem('stale-reload', '1'); location.reload() }
window.addEventListener('vite:preloadError', ev => { ev.preventDefault(); reloadOnce() })
// The offline copy opens the old app first after a deploy; when the new version takes over, switch to it.
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
window.addEventListener('load', () => {
  // Our own CSS with no rules = it failed (404, or an HTML page served in its place).
  const broken = [...document.querySelectorAll('link[rel="stylesheet"][href^="/assets/"]')].some(l => { try { return !l.sheet?.cssRules.length } catch { return false } })
  if (broken) reloadOnce()
  else setTimeout(() => sessionStorage.removeItem('stale-reload'), 5000) // loaded fine: allow a reload after the next deploy
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter>,
)
