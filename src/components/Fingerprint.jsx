import { useEffect, useRef, useState } from 'react'
import { Fingerprint, Trash2 } from 'lucide-react'
import { startRegistration, startAuthentication, browserSupportsWebAuthn } from '@simplewebauthn/browser'
import { api } from '../lib/api.js'
import { Button } from './ui.jsx'

// Fingerprint / face / Windows Hello sign-in (passkeys). The finger is checked by the device itself;
// the server only ever gets a signed one-time challenge.

// True when this device has a built-in sensor (fingerprint, face or Windows Hello) the browser can use.
export function useFingerprintAvailable() {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    if (!browserSupportsWebAuthn()) return
    window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().then(setOk).catch(() => {})
  }, [])
  return ok
}

// The user closed the prompt or it timed out: not worth an error message.
// Remembers which registered passkey belongs to this browser, so the list can say "This device".
const KEY = 'fp.credentialId'
const cancelled = e => e?.name === 'NotAllowedError' || e?.name === 'AbortError'

// Set by Sign out, so the fingerprint prompt does not pop up again the moment someone signs out on purpose.
export const SKIP_AUTO = 'fp.skipAuto'

// Sign-in screen button. onUser receives the signed-in user.
// On a device where fingerprint sign-in is turned on, the prompt opens by itself as soon as the page opens.
export function FingerprintSignIn({ onUser, onError }) {
  const available = useFingerprintAvailable()
  const [busy, setBusy] = useState(false)
  const tried = useRef(false)
  const go = async () => {
    setBusy(true); onError('')
    try {
      // This device's own passkey, so the phone goes straight to the fingerprint sheet (no account picker).
      const credentialId = localStorage.getItem(KEY) || undefined
      const optionsJSON = await api('/auth/fingerprint/login/options', { method: 'POST', body: { credentialId } })
      const response = await startAuthentication({ optionsJSON })
      const { user } = await api('/auth/fingerprint/login/verify', { method: 'POST', body: response })
      localStorage.setItem(KEY, response.id)
      onUser(user)
    } catch (e) {
      if (!cancelled(e)) onError(e.status ? e.message : 'No fingerprint sign-in is set up on this device. Sign in with your PIN, then turn it on in your profile.')
    }
    setBusy(false)
  }
  useEffect(() => {
    if (!available || tried.current || !localStorage.getItem(KEY)) return
    tried.current = true
    if (sessionStorage.getItem(SKIP_AUTO)) { sessionStorage.removeItem(SKIP_AUTO); return }
    go()
  }, [available]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!available) return null
  return (
    <Button variant="secondary" onClick={go} disabled={busy} className="w-full py-3">
      <Fingerprint size={18} strokeWidth={1.5} />{busy ? 'Waiting for fingerprint…' : 'Sign in with fingerprint'}
    </Button>
  )
}

const shortDevice = ua => {
  if (!ua) return 'Device'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : 'Device'
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return br ? `${os} · ${br}` : os
}
const day = s => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

// Profile setting: turn fingerprint sign-in on for this device, see and remove registered devices.
export function FingerprintSetting() {
  const available = useFingerprintAvailable()
  const [devices, setDevices] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', tone: '' })
  const load = () => api('/auth/fingerprint').then(d => setDevices(d.devices)).catch(() => setDevices([]))
  useEffect(() => { load() }, [])

  const add = async () => {
    setBusy(true); setMsg({ text: '', tone: '' })
    try {
      const optionsJSON = await api('/auth/fingerprint/register/options', { method: 'POST' })
      const response = await startRegistration({ optionsJSON })
      await api('/auth/fingerprint/register/verify', { method: 'POST', body: response })
      localStorage.setItem(KEY, response.id)
      setMsg({ text: 'Done. Next time, tap “Sign in with fingerprint”.', tone: 'ok' }); load()
    } catch (e) {
      if (e?.name === 'InvalidStateError') setMsg({ text: 'This device is already set up.', tone: 'ok' })
      else if (!cancelled(e)) setMsg({ text: e.message || 'Could not set it up. Please try again.', tone: 'err' })
    }
    setBusy(false)
  }
  const mine = localStorage.getItem(KEY)
  const here = devices?.some(d => d.credential_id === mine)
  const remove = async d => {
    try { await api(`/auth/fingerprint/${d.id}`, { method: 'DELETE' }); if (d.credential_id === mine) localStorage.removeItem(KEY); load() } catch (e) { setMsg({ text: e.message, tone: 'err' }) }
  }

  return (
    <div>
      <div className="flex items-center gap-3">
        <Fingerprint size={18} className="text-violet shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-fg">Fingerprint sign-in</div>
          <div className="text-xs text-fg-3">Sign in with your fingerprint, face or Windows Hello instead of your PIN. Your fingerprint stays on your device.</div>
        </div>
      </div>
      {devices?.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {devices.map(d => (
            <li key={d.id} className="flex items-center justify-between gap-2 text-sm rounded-lg bg-surface-2 px-3 py-2">
              <span className="min-w-0 truncate text-fg">{shortDevice(d.device)}{d.credential_id === mine && <span className="text-ok"> · This device</span>}<span className="text-fg-3"> · added {day(d.created_at)}</span></span>
              <button type="button" onClick={() => remove(d)} aria-label="Remove this device" className="p-1.5 rounded-md text-fg-3 hover:text-off hover:bg-surface"><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">
        {here
          ? <p className="text-xs text-ok">On for this device. Use “Sign in with fingerprint” on the sign-in page.</p>
          : available
          ? <Button variant="primary" onClick={add} disabled={busy} className="w-full">{busy ? 'Waiting for fingerprint…' : 'Turn on for this device'}</Button>
          : <p className="text-xs text-fg-3">This device or browser has no fingerprint, face or Windows Hello sign-in available.</p>}
      </div>
      {msg.text && <p className={`text-xs mt-2 ${msg.tone === 'err' ? 'text-red-600' : 'text-ok'}`} role="status">{msg.text}</p>}
    </div>
  )
}
