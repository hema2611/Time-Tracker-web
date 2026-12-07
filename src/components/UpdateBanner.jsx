// Portal nudge: when the signed-in person's desktop agent is behind the latest release, show a calm,
// dismissible banner. Windows updates itself on the next restart (so this is a heads-up); Mac must
// re-download (no auto-update). Driven by GET /attendance/agent-update. Dismissal is remembered per
// target version, so a newer release brings the banner back.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpCircle, X } from 'lucide-react'
import { api } from '../lib/api.js'

const KEY = 'agentUpdateDismissed'

export default function UpdateBanner() {
  const [info, setInfo] = useState(null) // { installed, platform, latest, outdated }
  useEffect(() => {
    let live = true
    api('/attendance/agent-update').then(d => { if (live) setInfo(d) }).catch(() => {})
    return () => { live = false }
  }, [])

  if (!info?.outdated) return null
  if (localStorage.getItem(KEY) === info.latest) return null // already dismissed this version

  const isMac = info.platform === 'darwin'
  const dismiss = () => { localStorage.setItem(KEY, info.latest); setInfo(null) }

  return (
    <div role="status" className="mb-5 flex items-start gap-3 rounded-lg border border-line bg-surface shadow-card px-4 py-3">
      <ArrowUpCircle size={18} strokeWidth={1.5} className="mt-0.5 shrink-0" style={{ color: 'var(--t-idle)' }} />
      <div className="min-w-0 flex-1 text-sm text-fg-2">
        <span className="text-fg font-medium">A newer tracker is available</span>
        {' '}(version {info.latest}; you have {info.installed}).{' '}
        {isMac
          ? 'Macs don’t update on their own — download it now to stay current.'
          : 'It installs automatically the next time you restart your PC — or get it now.'}
        {' '}
        <Link to="/download" className="font-medium text-violet hover:underline whitespace-nowrap">
          {isMac ? 'Download' : 'Open Desktop Agent'} →
        </Link>
      </div>
      <button type="button" onClick={dismiss} aria-label="Dismiss"
        className="shrink-0 -mr-1 -mt-0.5 p-1 rounded-md text-fg-3 hover:text-fg hover:bg-surface-2 transition">
        <X size={16} />
      </button>
    </div>
  )
}
