// The bell: unread count, the latest notifications, and turning on browser push for this device.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellRing, Settings, Paperclip, X } from 'lucide-react'
import { useAuth } from '../auth.jsx'
import { api } from '../lib/api.js'
import { fmtDT } from '../lib/tickets.jsx'
import { toast } from '../lib/toast.js'
import { pushState, turnOnPush } from '../lib/push.js'
import { Modal, Button, Input } from './ui.jsx'

// row = a full-width menu row (phone "More" sheet); otherwise an icon button.
export default function NotificationBell({ row = false }) {
  const nav = useNavigate()
  const [data, setData] = useState({ items: [], unread: 0 })
  const [open, setOpen] = useState(false)
  const [push, setPush] = useState('on')
  const [settings, setSettings] = useState(false)
  const [announcement, setAnnouncement] = useState(null) // query string for AnnouncementPreview
  const isAdmin = useAuth().user?.role === 'admin'

  const load = () => api('/notifications').then(setData).catch(() => {})
  useEffect(() => {
    load()
    const id = setInterval(load, 60000) // shortcut: tabs on a device without push turned on wait up to a minute; add Pusher if that must be instant too
    const onFocus = () => load()
    const onSw = e => { if (e.data?.type === 'notification') load() } // a push just arrived on this device
    window.addEventListener('focus', onFocus)
    navigator.serviceWorker?.addEventListener('message', onSw)
    return () => { clearInterval(id); window.removeEventListener('focus', onFocus); navigator.serviceWorker?.removeEventListener('message', onSw) }
  }, [])
  useEffect(() => { if (open) pushState().then(setPush) }, [open])

  const openItem = async n => {
    if (!n.read_at) await api('/notifications/read', { method: 'POST', body: { id: n.id } }).catch(() => {})
    setOpen(false); load()
    // Announcements open in a dialog: most roles cannot open the Announcements page.
    const m = String(n.url).match(/^\/announcements(?:\/(\d+))?$/)
    if (m) setAnnouncement(m[1] ? `id=${m[1]}` : `subject=${encodeURIComponent(n.title)}`)
    else nav(n.url)
  }
  const clear = async n => { setData(d => ({ ...d, items: d.items.filter(x => x !== n) })); await api('/notifications/clear', { method: 'POST', body: n ? { id: n.id } : {} }).catch(() => {}); load() }
  const readAll = async () => { await api('/notifications/read', { method: 'POST', body: {} }).catch(() => {}); load() }
  const enablePush = async () => {
    try { await turnOnPush(); setPush('on'); toast.success('Notifications are on for this device.') }
    catch (e) { toast.error(e.message); pushState().then(setPush) }
  }

  const count = data.unread > 99 ? '99+' : data.unread
  return (
    <>
      {row ? (
        <button type="button" onClick={() => setOpen(true)} className="w-full flex items-center gap-3 px-4 py-3.5 text-fg">
          <Bell size={18} />Notifications
          {data.unread > 0 && <span className="ml-auto min-w-[20px] rounded-full bg-off px-1.5 py-0.5 text-center text-[11px] font-semibold text-white">{count}</span>}
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ''}`} title="Notifications"
          className="relative p-1.5 rounded-md text-fg-2 hover:bg-violet-tint hover:text-fg transition">
          <Bell size={16} strokeWidth={1.5} />
          {data.unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 rounded-full bg-off px-1 text-[10px] leading-4 font-semibold text-white text-center">{count}</span>}
        </button>
      )}

      {open && (
        <Modal title="Notifications" sub={data.unread ? `${data.unread} unread` : 'All caught up'} onClose={() => setOpen(false)}>
          {push === 'off' && (
            <div className="mx-5 mt-4 flex items-center gap-3 rounded-xl bg-violet-tint px-3 py-2.5 text-sm text-fg">
              <BellRing size={16} className="shrink-0 text-violet-strong" />
              <span className="flex-1">Get these on this device even when the app is closed.</span>
              <Button size="sm" variant="primary" onClick={enablePush}>Turn on</Button>
            </div>
          )}
          {push === 'blocked' && <p className="mx-5 mt-4 text-xs text-fg-3">Notifications are blocked for this site. Allow them in the browser settings to get them on this device.</p>}
          <div className="max-h-[60vh] overflow-y-auto py-2">
            {!data.items.length && <p className="px-5 py-8 text-center text-sm text-fg-3">No notifications yet.</p>}
            {data.items.map(n => <NotificationRow key={n.id} n={n} onOpen={openItem} onClear={clear} />)}
          </div>
          {(data.items.length > 0 || isAdmin) && <div className="border-t border-line px-5 py-3 flex justify-between gap-2">
            {isAdmin ? <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setSettings(true) }}><Settings size={13} className="mr-1" />Reminder settings</Button> : <span />}
            <div className="flex gap-2">
              {data.items.length > 0 && <Button size="sm" variant="ghost" onClick={() => { setData(d => ({ ...d, items: [] })); api('/notifications/clear', { method: 'POST', body: {} }).catch(() => {}).then(load) }}>Clear all</Button>}
              {data.unread > 0 && <Button size="sm" onClick={readAll}>Mark all as read</Button>}
            </div>
          </div>}
        </Modal>
      )}
      {settings && <ReminderSettings onClose={() => setSettings(false)} />}
      {announcement && <AnnouncementPreview query={announcement} onClose={() => setAnnouncement(null)} />}
    </>
  )
}

// Admin: when the timed reminders go out (office time) and whether each is on.
function ReminderSettings({ onClose }) {
  const [s, setS] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/notifications/reminders').then(setS).catch(e => { toast.error(e.message); onClose() }) }, [])
  const set = (k, v) => setS(p => ({ ...p, [k]: v }))
  const save = async () => {
    setBusy(true)
    try {
      await api('/notifications/reminders', { method: 'PUT', body: {
        checkin_on: !!s.checkin_on, checkin_at: s.checkin_at, eod_on: !!s.eod_on, eod_at: s.eod_at,
        approvals_on: !!s.approvals_on, approval_hours: Number(s.approval_hours), escalate_hours: Number(s.escalate_hours) } })
      toast.success('Reminder settings saved.'); onClose()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Reminder settings" sub="Sent to the bell and as a push. Not on weekends, holidays or approved leave days." onClose={busy ? () => {} : onClose}>
      {!s ? <p className="p-6 text-center text-fg-3">Loading…</p> : (
        <div className="p-5 space-y-3">
          <ReminderRow on={!!s.checkin_on} onToggle={v => set('checkin_on', v)} title="Not checked in" sub="To tracked staff who haven't started their day on the PC or phone.">
            <Input label="Send at" type="time" value={s.checkin_at} onChange={e => set('checkin_at', e.target.value)} />
          </ReminderRow>
          <ReminderRow on={!!s.eod_on} onToggle={v => set('eod_on', v)} title="EOD pending" sub="To tracked staff who worked today but haven't submitted an EOD.">
            <Input label="Send at" type="time" value={s.eod_at} onChange={e => set('eod_at', e.target.value)} />
          </ReminderRow>
          <ReminderRow on={!!s.approvals_on} onToggle={v => set('approvals_on', v)} title="Waiting approvals" sub="To admins, for leave / permission / WFH requests with no decision.">
            <Input label="First reminder after (hours)" type="number" min="1" value={s.approval_hours} onChange={e => set('approval_hours', e.target.value)} />
            <Input label="Escalate after (hours)" type="number" min="2" value={s.escalate_hours} onChange={e => set('escalate_hours', e.target.value)} />
          </ReminderRow>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

// Outside ReminderSettings so the inputs keep focus while typing.
function ReminderRow({ on, onToggle, title, sub, children }) {
  return (
    <div className="rounded-xl border border-line p-3.5">
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" className="mt-1 accent-[var(--t-violet)]" checked={on} onChange={e => onToggle(e.target.checked)} />
        <span className="flex-1"><span className="block text-sm font-medium text-fg">{title}</span><span className="block text-xs text-fg-3">{sub}</span></span>
      </label>
      {on && <div className="mt-3 pl-7 grid gap-3 sm:grid-cols-2">{children}</div>}
    </div>
  )
}

// An announcement from the bell: subject, date, body and attachments, for any role that received it.
function AnnouncementPreview({ query, onClose }) {
  const [a, setA] = useState(null)
  useEffect(() => { api(`/announcements/view?${query}`).then(d => setA(d.announcement)).catch(e => { toast.error(e.message); onClose() }) }, [query])
  const open = f => { const b = Uint8Array.from(atob(f.data), c => c.charCodeAt(0)); window.open(URL.createObjectURL(new Blob([b], { type: f.type })), '_blank') }
  return (
    <Modal title="Announcement" onClose={onClose} size="max-w-2xl">
      {!a ? <p className="p-8 text-center text-slate-400">Loading…</p> : <div className="p-5 space-y-4">
        <div><h3 className="text-lg font-semibold text-fg">{a.subject}</h3><p className="text-xs text-slate-500 mt-0.5">{fmtDT(a.sent_at || a.created_at)}</p></div>
        <div className="rounded-xl border border-slate-200 p-4 text-sm max-h-[55vh] overflow-y-auto" dangerouslySetInnerHTML={{ __html: a.body }} />
        {!!a.attachments.length && <div className="flex flex-wrap gap-2">{a.attachments.map((f, i) => <button key={i} type="button" onClick={() => open(f)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-violet-strong hover:bg-slate-50"><Paperclip size={14} />{f.name}</button>)}</div>}
      </div>}
    </Modal>
  )
}

// One notification: tap to open, ✕ or a swipe to the right (touch or mouse) to clear it.
function NotificationRow({ n, onOpen, onClear }) {
  const [dx, setDx] = useState(0)
  const start = useRef(null), moved = useRef(false)
  const down = e => { start.current = e.clientX; moved.current = false }
  const move = e => { if (start.current == null) return; const d = Math.max(0, e.clientX - start.current); if (d > 8) moved.current = true; setDx(d) }
  const up = () => { const swiped = dx > 90; start.current = null; if (swiped) onClear(n); else setDx(0) }
  return (
    <div className="relative overflow-hidden">
      <div className="absolute inset-0 flex items-center pl-5 text-xs font-medium text-white bg-red-500">Clear</div>
      <div style={{ transform: `translateX(${dx}px)`, transition: start.current == null ? 'transform .2s' : 'none', touchAction: 'pan-y' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => start.current != null && up()} onPointerCancel={() => { start.current = null; setDx(0) }}
        className="relative flex gap-3 px-5 py-3 bg-surface">
        <button type="button" onClick={() => { if (!moved.current) onOpen(n) }} className="min-w-0 flex-1 flex gap-3 text-left">
          <span className={`mt-1.5 w-2 h-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-violet'}`} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-fg">{n.title}</span>
            {n.body && <span className="block text-sm text-fg-2 break-words">{n.body}</span>}
            <span className="block text-[11px] text-fg-3 mt-0.5">{fmtDT(n.created_at)}</span>
          </span>
        </button>
        <button type="button" onClick={() => onClear(n)} aria-label="Clear notification" title="Clear" className="self-start p-1 text-fg-3 hover:text-red-600"><X size={15} /></button>
      </div>
    </div>
  )
}
