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

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter>,
)
