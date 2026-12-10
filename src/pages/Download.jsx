import { useEffect, useState } from 'react'
import { Download as DownloadIcon, RefreshCw, CheckCircle2, CircleAlert, ArrowRight, ArrowUpCircle, ChevronDown, Monitor } from 'lucide-react'
import { PageHeader, Card, Button, Chip, Skeleton } from '../components/ui.jsx'
import { api, toDate } from '../lib/api.js'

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
  mac: { label: 'macOS', ext: '.dmg', icon: AppleIcon, note: 'macOS 10.15 or later · Apple chip and Intel' },
}

// Agent platform values ('windows' | 'mac' | 'linux') → how we show them.
const osIcon = p => (p === 'mac' ? AppleIcon : p === 'linux' ? Monitor : WindowsIcon)
const osLabel = p => (p === 'mac' ? 'macOS' : p === 'linux' ? 'Linux' : 'Windows')

function detectOS() {
  const ua = navigator.userAgent || ''
  const p = navigator.userAgentData?.platform || navigator.platform || ''
  if (/mac/i.test(p) || /Mac OS X/i.test(ua)) return 'mac'
  if (/win/i.test(p) || /Windows/i.test(ua)) return 'windows'
  return 'windows' // sensible default; only win/mac installers are published anyway
}

const fmtSize = b => (b ? `${(b / 1024 / 1024).toFixed(0)} MB` : '')

// Friendly "last seen" for the computers list.
function relTime(iso) {
  if (!iso) return 'never'
  const d = toDate(iso), s = (Date.now() - d.getTime()) / 1000
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 172800) return 'Yesterday'
  const days = Math.floor(s / 86400)
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

// A card with a coloured left accent bar and an icon tile — the update-status card from the design.
function AccentCard({ accent = 'violet', icon: Icon, children }) {
  const color = accent === 'ok' ? 'var(--color-ok)' : accent === 'idle' ? 'var(--color-idle)' : 'var(--color-violet)'
  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-card" style={{ '--ac': color }}>
      <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: 'var(--ac)' }} />
      <div className="flex items-start gap-5 p-6 pl-7">
        <div className="grid place-items-center w-11 h-11 rounded-xl shrink-0"
          style={{ background: 'color-mix(in srgb, var(--ac) 16%, transparent)', color: 'var(--ac)' }}>
          <Icon size={22} strokeWidth={1.5} />
        </div>
        {children}
      </div>
    </div>
  )
}

const AcTag = ({ children }) => (
  <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium"
    style={{ background: 'color-mix(in srgb, var(--ac) 16%, transparent)', color: 'var(--ac)' }}>{children}</span>
)

// Is the signed-in person's installed agent behind the latest release? Drives the status card.
// Purely informational — the actual installer lives in the Download section below (no duplicate button).
function UpdateStatus() {
  const [info, setInfo] = useState(null) // { installed, platform, latest, outdated } | {}
  useEffect(() => {
    let live = true
    api('/attendance/agent-update').then(d => { if (live) setInfo(d) }).catch(() => { if (live) setInfo({}) })
    return () => { live = false }
  }, [])

  if (info === null) return <Skeleton className="h-[128px] rounded-2xl" />
  if (!info.installed) return null // no computer paired yet → nothing to say
  const isMac = info.platform === 'mac'

  if (info.outdated) {
    return (
      <AccentCard accent="violet" icon={ArrowUpCircle}>
        <div className="min-w-0 flex-1">
          <AcTag>Update available</AcTag>
          <h2 className="font-display text-[22px] text-fg mt-2.5">Version {info.latest} is ready</h2>
          <p className="text-sm text-fg-2 mt-1 max-w-[560px]">
            {isMac
              ? 'Macs don’t update on their own — download it below to stay current. Tracking isn’t interrupted.'
              : 'It installs by itself the next time you restart your PC — or download it below to update now. Tracking isn’t interrupted.'}
          </p>
          <div className="flex items-center gap-2.5 mt-3.5 font-mono text-[13px]">
            <span className="rounded-lg bg-surface-2 text-fg-2 px-2.5 py-1">{info.installed}</span>
            <ArrowRight size={15} className="text-fg-3" />
            <span className="rounded-lg bg-violet-tint text-fg px-2.5 py-1">{info.latest}</span>
          </div>
        </div>
      </AccentCard>
    )
  }

  return (
    <AccentCard accent="ok" icon={CheckCircle2}>
      <div className="min-w-0 flex-1">
        <AcTag>Up to date</AcTag>
        <h2 className="font-display text-[22px] text-fg mt-2.5">You’re on the latest version</h2>
        <p className="text-sm text-fg-2 mt-1">Time Tracker {info.installed} is installed on your {isMac ? 'Mac' : 'computer'}.</p>
      </div>
    </AccentCard>
  )
}

// The person's paired computers, with each one's installed version and whether it's current.
function Devices() {
  const [data, setData] = useState(null)
  useEffect(() => {
    let live = true
    api('/attendance/agent-devices').then(d => { if (live) setData(d) }).catch(() => { if (live) setData({ devices: [] }) })
    return () => { live = false }
  }, [])

  if (data === null) return <Skeleton className="h-[96px] rounded-2xl" />
  if (!data.devices?.length) return null

  return (
    <section>
      <h3 className="font-display text-[18px] text-fg mb-3">Your computers</h3>
      <Card className="rounded-2xl p-0 overflow-hidden">
        {data.devices.map((d, i) => {
          const Icon = osIcon(d.platform)
          const dot = d.version == null ? 'var(--color-fg-3)' : d.outdated ? 'var(--color-idle)' : 'var(--color-ok)'
          const label = d.version == null ? 'Not reported' : d.outdated ? 'Update available' : 'Up to date'
          return (
            <div key={i} className={`grid grid-cols-2 md:grid-cols-[1.6fr_1fr_1fr_auto] gap-x-3 gap-y-2 items-center px-5 py-4 ${i ? 'border-t border-line' : ''}`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className="grid place-items-center w-9 h-9 rounded-lg bg-surface-2 text-fg-2 shrink-0"><Icon size={18} /></div>
                <div className="min-w-0">
                  <div className="text-fg font-medium truncate">{d.name}</div>
                  <div className="text-xs text-fg-3">{osLabel(d.platform)}</div>
                </div>
              </div>
              <div className="font-mono text-sm text-fg-2 justify-self-end md:justify-self-start">{d.version || '—'}</div>
              <div className="text-sm text-fg-2"><div className="text-xs text-fg-3">Last seen</div>{relTime(d.lastSeen)}</div>
              <span className="inline-flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1 text-xs text-fg-2 justify-self-end">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: dot }} />{label}
              </span>
            </div>
          )
        })}
      </Card>
    </section>
  )
}

// The installer card for the visitor's own OS. (Only their platform is shown — not both.)
function DownloadCard({ plat, data, isMine }) {
  const { label, icon: Icon, note } = PLATFORMS[plat]
  return (
    <Card id={`dl-${plat}`} className={`scroll-mt-6 rounded-2xl p-5${isMine ? ' ring-1 ring-violet/30' : ''}`}>
      <div className="flex items-center gap-4">
        <div className="grid place-items-center w-14 h-14 rounded-xl bg-violet-tint text-violet-strong shrink-0">
          <Icon size={26} strokeWidth={1.5} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-[20px] font-display font-light text-fg">Time Tracker for {label}</h2>
            {isMine && <Chip tone="neutral">Your device</Chip>}
          </div>
          <p className="text-sm text-fg-3 mt-0.5">{note}{data?.size ? ` · ${fmtSize(data.size)}` : ''}</p>
        </div>
        {data
          ? <a href={data.url}><Button variant="primary"><DownloadIcon size={16} />Download</Button></a>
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
        'Sign in once with your 4-digit PIN — after that it stays signed in.',
      ]
    : [
        'Run the downloaded Time-Tracker-Setup file.',
        'If Windows shows a blue “unknown publisher” screen, click More info → Run anyway.',
        'It installs and starts automatically — look for the icon in the system tray.',
        'Sign in once with your 4-digit PIN — after that it stays signed in.',
      ]
  return (
    <Card className="rounded-2xl px-5">
      <details>
        <summary className="flex items-center justify-between cursor-pointer py-4 list-none">
          <span className="text-sm"><span className="text-fg font-medium">First time installing?</span> <span className="text-fg-3">How to install</span></span>
          <ChevronDown size={18} className="acc-caret text-fg-3" />
        </summary>
        <ol className="space-y-2.5 pb-4 pl-0.5">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-sm text-fg-2">
              <span className="shrink-0 w-5 h-5 grid place-items-center rounded-full bg-surface-2 text-fg-3 text-xs font-mono tabular-nums">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        {mine === 'mac' && (
          <p className="flex items-start gap-2 text-xs text-fg-3 pb-4 pl-0.5">
            <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-ok" />
            Mac doesn’t update on its own — the app will remind you here when a new version is ready.
          </p>
        )}
      </details>
    </Card>
  )
}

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

  // When arriving from the update banner (/download#windows or #mac), bring that
  // installer card into view and flash it once the release has loaded.
  useEffect(() => {
    if (state.status !== 'ok') return
    const key = (typeof window !== 'undefined' ? window.location.hash : '').replace('#', '')
    if (key !== 'windows' && key !== 'mac') return
    const el = document.getElementById(`dl-${key}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('flash-ring')
    const t = setTimeout(() => el.classList.remove('flash-ring'), 1600)
    return () => clearTimeout(t)
  }, [state.status])

  return (
    <div className="w-full">
      <PageHeader
        title="Desktop agent"
        sub="Install Time Tracker on your computer. It runs quietly in the background and records your work time."
        actions={state.status === 'ok' && state.version
          ? <Chip tone="accent" className="font-medium">Version {state.version}</Chip>
          : null}
      />

      <div className="space-y-6">
        <UpdateStatus />
        <Devices />

        <section className="space-y-3">
          <h3 className="font-display text-[18px] text-fg">Download</h3>

          {state.status === 'loading' && <Skeleton className="h-[108px] rounded-2xl" />}

          {state.status === 'error' && (
            <Card className="rounded-2xl p-6 text-center">
              <CircleAlert size={22} className="mx-auto text-off" />
              <p className="text-fg mt-3">Couldn’t load the latest version.</p>
              <p className="text-fg-3 text-sm mt-1">Check your connection and try again.</p>
              <Button variant="default" className="mt-4" onClick={load}><RefreshCw size={15} />Retry</Button>
            </Card>
          )}

          {state.status === 'none' && (
            <Card className="rounded-2xl p-6 text-center">
              <DownloadIcon size={22} className="mx-auto text-fg-3" />
              <p className="text-fg mt-3">No release published yet.</p>
              <p className="text-fg-3 text-sm mt-1">The installer will appear here once the first version is released.</p>
              <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="inline-block mt-4">
                <Button variant="default">View releases</Button>
              </a>
            </Card>
          )}

          {state.status === 'ok' && (
            <div className="space-y-3">
              {[mine, mine === 'mac' ? 'windows' : 'mac'].map(p => (
                <DownloadCard key={p} plat={p} data={state[p]} isMine={p === mine} />
              ))}
            </div>
          )}
        </section>

        {state.status === 'ok' && <InstallHelp mine={mine} />}
      </div>
    </div>
  )
}
