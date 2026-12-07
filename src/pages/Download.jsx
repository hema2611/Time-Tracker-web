import { useEffect, useState } from 'react'
import { Download as DownloadIcon, ShieldAlert, RefreshCw, CheckCircle2, CircleAlert } from 'lucide-react'
import { PageHeader, Card, Button, Chip, Skeleton } from '../components/ui.jsx'

// OS brand marks (not lucide): the real Windows flag and Apple logo, drawn with currentColor
// so they inherit the surrounding text colour and work in both light and dark themes.
const WindowsIcon = ({ size = 22, className = '' }) => (
  <svg viewBox="0 0 512 512" width={size} height={size} className={className} fill="currentColor" aria-hidden="true">
    <path d="M10 78 214 50 214 242 10 242Z" />
    <path d="M238 46 502 10 502 242 238 242Z" />
    <path d="M10 270 214 270 214 462 10 434Z" />
    <path d="M238 270 502 270 502 502 238 466Z" />
  </svg>
)
const AppleIcon = ({ size = 22, className = '' }) => (
  <svg viewBox="0 0 384 512" width={size} height={size} className={className} fill="currentColor" aria-hidden="true">
    <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C32.3 141.2 0 184.8 0 255.5c0 29.4 5.1 59.8 15.3 91.1 13.7 41.7 63.2 144.1 114.8 142.5 27-1.4 46.1-19.8 81.3-19.8 34.1 0 51.8 19.8 81.3 19.8 52.1-.8 96.4-93.9 109.9-135.8-70.9-33.4-66.9-98-66.2-104.6zm-56.6-179.7c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
  </svg>
)

// The desktop agent is published as GitHub Releases on this repo. The page reads the latest release
// and offers the right installer for the visitor's computer. Files are hosted on GitHub (not Vercel),
// so this only needs the owner/repo and a public repo.
const GH_OWNER = 'hema2611'
const GH_REPO = 'time-tracker-releases'
const RELEASES_URL = `https://github.com/${GH_OWNER}/${GH_REPO}/releases/latest`

// Which installer is which, by file extension.
const PLATFORMS = {
  windows: { label: 'Windows', ext: '.exe', icon: WindowsIcon, note: 'Windows 10 or 11 · 64-bit' },
  mac: { label: 'macOS', ext: '.dmg', icon: AppleIcon, note: 'macOS 12 or later · Apple chip and Intel' },
}

function detectOS() {
  const ua = navigator.userAgent || ''
  const p = navigator.userAgentData?.platform || navigator.platform || ''
  if (/mac/i.test(p) || /Mac OS X/i.test(ua)) return 'mac'
  if (/win/i.test(p) || /Windows/i.test(ua)) return 'windows'
  return 'windows' // sensible default; the other option is always shown too
}

const fmtSize = b => (b ? `${(b / 1024 / 1024).toFixed(0)} MB` : '')

export default function Download() {
  const [state, setState] = useState({ status: 'loading' })
  const mine = detectOS()

  const load = () => {
    setState({ status: 'loading' })
    fetch(`https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
      .then(async r => {
        if (r.status === 404) return setState({ status: 'none' })
        if (!r.ok) throw new Error(`GitHub ${r.status}`)
        const d = await r.json()
        const find = ext => d.assets?.find(a => a.name.toLowerCase().endsWith(ext))
        const forPlat = key => { const a = find(PLATFORMS[key].ext); return a ? { url: a.browser_download_url, size: a.size, name: a.name } : null }
        setState({ status: 'ok', version: (d.tag_name || '').replace(/^v/, ''), windows: forPlat('windows'), mac: forPlat('mac') })
      })
      .catch(() => setState({ status: 'error' }))
  }
  useEffect(load, [])

  return (
    <div className="max-w-[760px]">
      <PageHeader
        title="Desktop agent"
        sub="Install Time Tracker on your computer. It runs quietly in the background and records your work time."
        actions={state.status === 'ok' && state.version
          ? <Chip tone="accent" className="font-medium">Version {state.version}</Chip>
          : null}
      />

      {state.status === 'loading' && (
        <div className="space-y-4">
          <Skeleton className="h-[148px]" />
          <Skeleton className="h-[92px]" />
        </div>
      )}

      {state.status === 'error' && (
        <Card className="p-6 text-center">
          <CircleAlert size={22} className="mx-auto text-off" />
          <p className="text-fg mt-3">Couldn’t load the latest version.</p>
          <p className="text-fg-3 text-sm mt-1">Check your connection and try again.</p>
          <Button variant="default" className="mt-4" onClick={load}><RefreshCw size={15} />Retry</Button>
        </Card>
      )}

      {state.status === 'none' && (
        <Card className="p-6 text-center">
          <DownloadIcon size={22} className="mx-auto text-fg-3" />
          <p className="text-fg mt-3">No release published yet.</p>
          <p className="text-fg-3 text-sm mt-1">The installer will appear here once the first version is released.</p>
          <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="inline-block mt-4">
            <Button variant="default">View releases</Button>
          </a>
        </Card>
      )}

      {state.status === 'ok' && (
        <div className="space-y-4">
          <PlatformCard featured plat={mine} data={state[mine]} />
          {Object.keys(PLATFORMS).filter(k => k !== mine).map(k => (
            <PlatformCard key={k} plat={k} data={state[k]} />
          ))}
          <InstallHelp mine={mine} />
        </div>
      )}
    </div>
  )
}

// One installer card. `featured` is the visitor's own OS — larger, gradient button, shown first.
function PlatformCard({ plat, data, featured = false }) {
  const { label, icon: Icon, note } = PLATFORMS[plat]
  return (
    <Card className={`p-5 ${featured ? 'ring-1 ring-violet/30' : ''}`}>
      <div className="flex items-center gap-4">
        <div className={`grid place-items-center rounded-xl shrink-0 ${featured ? 'w-14 h-14 bg-violet-tint text-violet-strong' : 'w-12 h-12 bg-surface-2 text-fg-2'}`}>
          <Icon size={featured ? 26 : 22} strokeWidth={1.5} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className={`${featured ? 'text-[20px]' : 'text-[17px]'} font-display font-light text-fg`}>Time Tracker for {label}</h2>
            {featured && <Chip tone="neutral">Your device</Chip>}
          </div>
          <p className="text-sm text-fg-3 mt-0.5">
            {note}{data?.size ? ` · ${fmtSize(data.size)}` : ''}
          </p>
        </div>
        {data
          ? <a href={data.url}><Button variant={featured ? 'primary' : 'default'}><DownloadIcon size={16} />Download</Button></a>
          : <Chip tone="neutral">Not available yet</Chip>}
      </div>
    </Card>
  )
}

// Short, honest install guidance — the bits people trip on (SmartScreen / Gatekeeper, sign-in once).
function InstallHelp({ mine }) {
  const steps = mine === 'mac'
    ? [
        'Open the downloaded .dmg and drag Time Tracker into Applications.',
        'First open: right-click the app → Open, then confirm (macOS may warn it’s from an unidentified developer).',
        'Grant Accessibility and Screen Recording when asked, so activity can be tracked.',
        'Sign in once with your work email and password — after that it stays signed in.',
      ]
    : [
        'Run the downloaded Time-Tracker-Setup file.',
        'If Windows shows a blue “unknown publisher” screen, click More info → Run anyway.',
        'It installs and starts automatically — look for the icon in the system tray.',
        'Sign in once with your work email and password — after that it stays signed in.',
      ]
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 mb-3">
        <ShieldAlert size={16} className="text-idle" />
        <span className="text-[11px] uppercase tracking-[.18em] text-fg-3 font-medium">How to install</span>
      </div>
      <ol className="space-y-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm text-fg-2">
            <span className="shrink-0 w-5 h-5 grid place-items-center rounded-full bg-surface-2 text-fg-3 text-xs font-mono tabular-nums">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      {mine === 'mac' && (
        <p className="flex items-start gap-2 text-xs text-fg-3 mt-4 pt-3 border-t border-line">
          <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-ok" />
          Mac doesn’t update on its own — the app will remind you here when a new version is ready.
        </p>
      )}
    </Card>
  )
}
