// Phone home screen: one full page to check in / check out, like an office HR app.
// Live clock, shift, where you are, one big button, and today's in / out / hours.
import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MapPin, LogIn, LogOut, Check, Clock3, Monitor, Loader2, Coffee, Smartphone, Pause, Undo2 } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../auth.jsx'
import { useEodPreview, EodMailFrame } from '../components/EodMailPreview.jsx'

const p2 = n => String(n).padStart(2, '0')
const clock = s => s ? new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }) : '--:--'
const hm = m => `${Math.floor(m / 60)}h ${p2(m % 60)}m`
const hourLabel = h => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
const greeting = h => h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'

// Ask the phone for its position once the page opens, so the button sends it straight away.
function usePosition() {
  const [pos, setPos] = useState({ state: 'locating' })
  useEffect(() => {
    if (!navigator.geolocation) { setPos({ state: 'off' }); return }
    const id = navigator.geolocation.watchPosition(
      p => setPos({ state: 'ok', lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy) }),
      () => setPos({ state: 'off' }), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 })
    return () => navigator.geolocation.clearWatch(id)
  }, [])
  return pos
}

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  return now
}

export default function CheckIn() {
  const { user } = useAuth()
  const now = useNow()
  const pos = usePosition()
  const [st, setSt] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmOut, setConfirmOut] = useState(false)
  const [done, setDone] = useState(null) // 'in' | 'out': short success animation
  const [loadedAt, setLoadedAt] = useState(Date.now()) // when today's totals came in: the seconds tick on from here
  const [undo, setUndo] = useState(false) // "Checked out · Undo" bar, for 10 seconds after a check-out
  const undoTimer = useRef()
  const doneTimer = useRef()

  // A good reply clears an old error (e.g. one from a moment the server was restarting).
  const load = () => api('/attendance/checkin').then(d => { setSt(d); setErr(''); setLoadedAt(Date.now()) }).catch(e => setErr(e.message))
  // Reload every minute and whenever the app comes back to the screen (a phone keeps the old page in memory).
  useEffect(() => {
    load(); const t = setInterval(load, 60000)
    const onShow = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onShow); window.addEventListener('focus', onShow)
    return () => { clearInterval(t); clearTimeout(doneTimer.current); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('focus', onShow) }
  }, [])

  const go = async kind => {
    setBusy(true); setErr(''); setConfirmOut(false)
    try {
      const where = pos.state === 'ok' ? { lat: pos.lat, lon: pos.lon, acc: pos.acc } : {}
      const r = await api('/attendance/checkin', { method: 'POST', body: { kind, ...where } })
      navigator.vibrate?.(40)
      // Show the saved time at once; today's totals refresh in the background (they take a few seconds).
      setSt(s => ({ ...s, [kind]: r.at }))
      setDone(kind); doneTimer.current = setTimeout(() => setDone(null), 1800)
      if (kind === 'out') { setUndo(true); clearTimeout(undoTimer.current); undoTimer.current = setTimeout(() => setUndo(false), 10000) }
      else setUndo(false)
      window.dispatchEvent(new Event('tracker:checkin')) // the paused banner on other tabs follows
      load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const undoOut = async () => {
    setUndo(false); setBusy(true); setErr('')
    try { await api('/attendance/checkin/out', { method: 'DELETE' }); window.dispatchEvent(new Event('tracker:checkin')); await load() }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const first = (user.name || '').split(' ')[0]
  if (st && !st.tracked) return (
    <div className="min-h-[80dvh] grid place-items-center text-center text-fg-2 px-8">Check-in is for team members whose hours are tracked. Your login is not tracked.</div>
  )

  // The PC agent is the record of the day; phone check-in / check-out are optional markers.
  const checkedIn = !!st?.in, checkedOut = !!st?.out
  const pcOn = !!st?.day.pcStarted
  const started = checkedIn || pcOn
  const startAt = !st ? null : [st.in, st.day.firstIn].filter(Boolean).sort()[0] || null // earliest of phone / PC
  // Button: check in until the day has started; then check out. A check-out pauses the hours: check in again to resume.
  const kind = checkedOut || !started ? 'in' : 'out'
  const LIVE = { working: 'Working', idle: 'Idle at PC', on_break: 'On a break', offline: 'PC offline' }
  // Hours: from the desktop agent when the PC is on; otherwise time since the phone check-in.
  // Worked = desk time from the PC agent only (same rule as the web). Phone check-in time before the PC starts is "not at desk".
  const worked = st?.day.workMinutes || 0
  const sinceIn = checkedIn ? Math.max(0, Math.round(((checkedOut ? new Date(st.out) : now) - new Date(st.in)) / 60000)) : 0
  const waitingForPc = checkedIn && !checkedOut && !st.day.pcStarted
  const place = st?.here?.place === 'Office' ? `Office${st.here.label ? ` · ${st.here.label}` : ''}` : 'Remote'

  const target = st?.shift.minutes || 480
  const progress = Math.min(1, worked / target)
  const phase = !st ? 'Loading' : checkedOut ? 'Checked out · hours paused' : waitingForPc ? 'Checked in · not at desk' : pcOn ? (LIVE[st.day.status] || 'Working') : 'Not started'
  // What the person must see at a glance: tracking (green, moving), on a break / idle (amber), PC off (grey), paused (grey, still).
  const status = st?.day.status
  const mode = !st || !started ? 'none' : checkedOut ? 'paused' : waitingForPc ? 'waiting' : status === 'working' ? 'tracking'
    : status === 'idle' || status === 'on_break' ? 'away' : 'off'
  const PILL = { tracking: ['bg-ok', 'Tracking'], away: ['bg-brk', status === 'idle' ? 'Idle at PC' : 'On a break'], off: ['bg-white/50', 'PC offline'],
    waiting: ['bg-brk', 'Waiting for PC'], paused: ['bg-white/50', 'Paused'] }
  // Seconds tick on between the minute refreshes while tracking.
  const liveSecs = mode === 'tracking' ? Math.max(0, Math.floor((now - loadedAt) / 1000)) : 0
  // Big number in the dial: hours worked once in; the clock before that.
  const shown = (waitingForPc ? sinceIn : worked) + Math.floor(liveSecs / 60)
  const secs = p2(liveSecs % 60)
  const big = started ? `${p2(Math.floor(shown / 60))}:${p2(shown % 60)}` : `${p2(now.getHours() % 12 || 12)}:${p2(now.getMinutes())}`
  const initial = (user.name || '?').trim()[0]?.toUpperCase()
  const afterShift = st && now.getHours() >= st.shift.end
  const short = h => (h > 12 ? h - 12 : h)

  const tiles = [
    { key: 'place', icon: MapPin, label: st ? (st.here?.place === 'Office' ? 'Office' : 'Remote') : '…', sub: pos.state === 'ok' ? `±${pos.acc} m` : pos.state === 'locating' ? 'Locating' : 'No GPS' },
    { key: 'shift', icon: Clock3, label: st ? `${Math.round(st.shift.minutes / 60)}h` : '…', sub: 'Shift' },
    { key: 'break', icon: Coffee, label: '1h', sub: 'Break' },
    { key: 'pc', icon: Monitor, label: st?.day.pcStarted ? 'PC on' : 'PC off', sub: st?.day.pcStarted ? `since ${clock(st.day.firstIn)}` : 'Agent' },
  ]
  const deskMin = st?.day.pcStarted ? st.day.workMinutes : 0
  const rows = [
    { icon: LogIn, label: 'Started', value: clock(startAt), sub: !startAt ? '' : st.in && st.in === startAt ? 'phone' : 'PC', bar: started ? 1 : 0 },
    { icon: Monitor, label: 'At desk', value: st ? hm(deskMin) : '–', bar: Math.min(1, deskMin / target) },
    { icon: Smartphone, label: 'Not at desk', value: st ? hm(waitingForPc ? sinceIn : (st.day.notAtDeskMinutes || 0)) : '–', bar: Math.min(1, (waitingForPc ? sinceIn : (st?.day.notAtDeskMinutes || 0)) / target), warn: (waitingForPc ? sinceIn : (st?.day.notAtDeskMinutes || 0)) >= 15 },
    { icon: Coffee, label: 'Breaks', value: st ? hm(st.day.breakMinutes || 0) : '–', bar: Math.min(1, (st?.day.breakMinutes || 0) / 90) },
    // End: the later of phone check-out and the PC's last activity (shown once the day has ended).
    { icon: LogOut, label: 'Ended', value: clock(st?.day.official?.end), sub: st?.day.official?.endBy ? (st.day.official.endBy === 'phone' ? 'phone' : 'PC') : '', bar: st?.day.official?.end ? 1 : 0,
      warn: (st?.day.pcAfterCheckoutMinutes || 0) >= 15 },
  ]

  return (
    <div className="pb-4">
      {/* Hero: our violet gradient, header, dial with the one big action */}
      <section className="hero-glow relative overflow-hidden rounded-b-[40px] pb-9 pt-[max(1rem,env(safe-area-inset-top))] transition-[filter] duration-700"
        style={{ filter: mode === 'paused' ? 'saturate(0.25) brightness(0.85)' : undefined }}>
        <div className="relative px-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl glass grid place-items-center text-lg font-display text-white">{initial}</div>
            <div className="leading-tight">
              <div className="text-xs text-white/70">{greeting(now.getHours())},</div>
              <div className="text-base font-medium text-white">{first || 'there'}</div>
            </div>
          </div>
          <div className="w-11 h-11 rounded-2xl glass grid place-items-center"><img src="/brand/imaginet-mark.png" alt="" className="w-6 h-6 object-contain" /></div>
        </div>

        <div className="relative mt-5 grid place-items-center">
          <Dial progress={progress} mode={mode}>
            {mode === 'none' ? <div className="text-[13px] font-medium text-white/75">{phase}</div> : (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-black/20 px-2.5 py-1 text-[12px] font-semibold text-white">
                {mode === 'paused' ? <Pause size={12} fill="currentColor" /> : (
                  <span className="relative flex w-2 h-2">
                    {mode === 'tracking' && <span className="absolute inset-0 rounded-full bg-ok animate-ping opacity-75" />}
                    <span className={`relative w-2 h-2 rounded-full ${PILL[mode][0]}`} />
                  </span>)}
                {PILL[mode][1]}
              </div>)}
            <div className="font-display font-light text-white leading-none text-[52px] tracking-tight mt-1">
              <span className={mode === 'paused' ? 'opacity-50' : ''}>{big}</span>
              {!started && <span className="text-lg text-white/60 ml-1">{now.getHours() < 12 ? 'AM' : 'PM'}</span>}
              {mode === 'tracking' && <span className="text-xl text-white/60 ml-0.5 tabular-nums">:{secs}</span>}
            </div>
            <div className="text-[11px] text-white/60 mt-1">{mode === 'paused' ? `Not tracking since ${clock(st.out)}` : waitingForPc ? 'since check-in · PC not on yet' : started ? 'worked on PC' : now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
            {!st ? <Loader2 size={22} className="mt-4 text-white/70 animate-spin" aria-label="Loading" /> : (
            <motion.button type="button" whileTap={{ scale: 0.9 }} disabled={busy}
              onClick={() => kind === 'out' ? setConfirmOut(true) : go('in')}
              aria-label={kind === 'in' ? 'Check in' : 'Check out'}
              className={`mt-3 rounded-xl inline-flex items-center gap-1.5 font-semibold disabled:opacity-60
                ${mode === 'paused' ? 'h-12 px-5 text-base bg-white text-brand-800 shadow-glow' : kind === 'in' ? 'h-10 px-4 text-sm bg-white text-brand-800 shadow-glow' : 'h-10 px-4 text-sm glass text-white'}`}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={done || (busy ? 'busy' : kind)} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} className="inline-flex items-center gap-2">
                  {done ? <><Check size={16} />Done</> : busy ? <><Loader2 size={16} className="animate-spin" />Saving</>
                    : kind === 'in' ? <><LogIn size={16} />{checkedOut ? 'Check in again' : 'Check in'}</> : <><LogOut size={16} />Check out</>}
                </motion.span>
              </AnimatePresence>
            </motion.button>
            )}
          </Dial>
          <div className="mt-4 min-h-5 text-[13px] text-white/85 text-center px-6">
            {st && !started && (afterShift ? `Shift ended at ${hourLabel(st.shift.end)}` : `Shift starts at ${hourLabel(st.shift.start)}`)}
            {started && !checkedOut && (waitingForPc ? 'Turn on your PC: working hours count from the PC only'
              : checkedIn ? `Phone check-in ${clock(st.in)} · PC started ${clock(st.day.firstIn)}` : `Started on PC at ${clock(st.day.firstIn)} · phone check-in optional`)}
            {checkedOut && `Checked out at ${clock(st.out)} · hours paused until you check in again`}
          </div>
        </div>

        {/* Glass tiles */}
        <div className="relative mt-5 px-5 grid grid-cols-4 gap-2.5">
          {tiles.map(({ key, icon: Icon, label, sub, warn }) => (
            <div key={key} className="glass rounded-2xl py-2.5 flex flex-col items-center gap-1 text-center">
              <Icon size={17} className={warn ? 'text-amber-200' : 'text-white'} />
              <div className={`text-[12px] font-semibold leading-tight ${warn ? 'text-amber-100' : 'text-white'}`}>{label}</div>
              <div className="text-[10px] text-white/70 leading-none">{sub}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Today */}
      <section className="mx-4 -mt-5 relative rounded-[28px] border border-line bg-surface p-5 shadow-card">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg text-fg">Today</h2>
          {pos.state === 'ok' && <a className="text-xs font-medium text-violet" href={`https://www.google.com/maps?q=${pos.lat},${pos.lon}`} target="_blank" rel="noreferrer">View on map</a>}
        </div>
        <ul className="space-y-3.5">
          {rows.map(({ icon: Icon, label, value, sub, bar, warn }) => (
            <li key={label} className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-violet-tint text-violet-strong grid place-items-center shrink-0"><Icon size={18} /></span>
              <span className="w-[84px] text-sm text-fg shrink-0">{label}</span>
              <span className="flex-1 h-1.5 rounded-full bg-surface-2 overflow-hidden">
                <motion.span className={`block h-full rounded-full ${warn ? 'bg-brk' : 'grad-brand'}`}
                  initial={{ width: 0 }} animate={{ width: `${Math.round(bar * 100)}%` }} transition={{ duration: 0.7, ease: 'easeOut' }} />
              </span>
              <span className="w-[70px] text-right leading-tight">
                <span className={`block font-mono text-[13px] ${warn ? 'text-brk' : 'text-fg'}`}>{value}</span>
                {sub && <span className="block text-[10px] text-fg-3">{sub}</span>}
              </span>
            </li>
          ))}
        </ul>
        {err && <p className="mt-3 text-sm text-off text-center" role="alert">{err}</p>}
      </section>

      {/* Undo an accidental check-out (10 seconds) */}
      <AnimatePresence>
        {undo && (
          <motion.div role="status" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            className="fixed inset-x-4 z-40 bottom-[calc(76px+env(safe-area-inset-bottom))] rounded-2xl bg-fg text-bg px-4 py-3 flex items-center justify-between shadow-pop">
            <span className="text-sm inline-flex items-center gap-2"><Pause size={14} fill="currentColor" />Checked out · hours paused</span>
            <button type="button" onClick={undoOut} className="inline-flex items-center gap-1 text-sm font-semibold text-violet"><Undo2 size={15} />Undo</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirm check-out */}
      <AnimatePresence>
        {confirmOut && <>
          <motion.div className="fixed inset-0 z-40 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setConfirmOut(false)} />
          <motion.div role="dialog" aria-label="Check out" className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border-t border-line bg-surface px-6 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 30, stiffness: 320 }}>
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
            <h2 className="text-xl text-fg">Check out now?</h2>
            <p className="text-sm text-fg-2 mt-1">Your hours stop counting until you check in again. It's {clock(now)}. You've worked {hm(worked)} today.</p>
            <CheckoutEod onCancel={() => setConfirmOut(false)} onConfirm={() => go('out')} />
          </motion.div>
        </>}
      </AnimatePresence>
    </div>
  )
}

// Round dial: a soft outer ring, a gradient arc for the 8-hour working day with a knob at the tip, a frosted centre.
function Dial({ progress, mode, children }) {
  const paused = mode === 'paused', active = mode === 'tracking'
  const size = 280, r = 128, c = 2 * Math.PI * r
  const a = progress * 2 * Math.PI - Math.PI / 2
  const kx = size / 2 + r * Math.cos(a), ky = size / 2 + r * Math.sin(a)
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0" aria-hidden="true">
        <defs>
          <linearGradient id="dialArc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#D1ADE9" /><stop offset="1" stopColor="#FFFFFF" /></linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="2" />
        <circle cx={size / 2} cy={size / 2} r={r + 10} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="1" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={paused ? 'rgba(255,255,255,.35)' : 'url(#dialArc)'} strokeWidth="8" strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`} strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - progress) }} transition={{ duration: 1, ease: 'easeOut' }} />
        {progress > 0 && <circle cx={kx} cy={ky} r="7" fill={paused ? '#bbb' : '#fff'} stroke={paused ? '#888' : '#8C5FB1'} strokeWidth="3" />}
        <circle cx={size / 2 - r} cy={size / 2} r="3.5" fill="rgba(255,255,255,.5)" />
        <circle cx={size / 2} cy={size / 2 + r} r="3.5" fill="rgba(255,255,255,.5)" />
      </svg>
      {/* Tracking: a light sweeps round the ring, so the screen is visibly alive. */}
      {active && (
        <motion.svg width={size} height={size} className="absolute inset-0" aria-hidden="true"
          animate={{ rotate: 360 }} transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="3" strokeLinecap="round"
            strokeDasharray={`${c * 0.06} ${c}`} style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,.9))' }} />
        </motion.svg>
      )}
      {active && <motion.span aria-hidden="true" className="absolute inset-[34px] rounded-full bg-white/20"
        initial={{ scale: 0.95, opacity: 0.5 }} animate={{ scale: 1.08, opacity: 0 }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeOut' }} />}
      <div className="absolute inset-[34px] rounded-full glass shadow-pop grid place-items-center text-center">
        <div className="flex flex-col items-center">{children}</div>
      </div>
    </div>
  )
}

// Check-out sheet, EOD part: saved EODs are submitted with the check-out, so show the email the admins
// will get. Nothing written today → a warning with a way to write one first.
function CheckoutEod({ onCancel, onConfirm }) {
  const [today, setToday] = useState(null)
  useEffect(() => { api('/eods/today').then(setToday).catch(() => setToday({ saved: 0, submitted: 0 })) }, [])
  const preview = useEodPreview([], 'Submitted at check-out', !!today?.saved)
  const sending = !!today?.saved
  return (
    <>
      {!today && <div className="mt-4 h-10 skeleton rounded-xl" aria-label="Checking your EOD" />}
      {sending && (
        <div className="mt-4">
          <p className="text-sm text-fg mb-2 font-medium">Your saved EOD will be sent to the admins with this check-out:</p>
          <div className="max-h-[45vh] overflow-auto rounded-xl"><EodMailFrame preview={preview} height={420} /></div>
        </div>
      )}
      {today && !today.saved && !today.submitted && (
        <div className="mt-4 rounded-xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm text-fg">
          You haven't written an EOD today. <a href="/eod" className="font-semibold underline">Write it now</a> or check out without one.
        </div>
      )}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button type="button" onClick={onCancel} className="rounded-xl border border-line py-3.5 text-fg font-medium">Not yet</button>
        <button type="button" disabled={!today || (sending && preview.loading)} onClick={onConfirm} className="rounded-xl py-3.5 text-white font-semibold grad-brand disabled:opacity-60">
          {sending ? 'Check out & send EOD' : 'Check out'}
        </button>
      </div>
    </>
  )
}
