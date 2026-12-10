import { useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, MapPin, Clock, Search, CalendarDays, Users, PartyPopper, CircleCheck, Gamepad2, Link2, Timer, Trophy } from 'lucide-react'
import { api, fmtDate } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, Input, Textarea, Table, Modal, ConfirmDialog, Dropdown, DatePicker, TimeSelect, MultiSelect, Avatar, fmtTime } from '../components/ui.jsx'
import { useQuickAdd } from '../components/QuickAdd.jsx'
import { useAuth } from '../auth.jsx'

const STATUS = [
  { v: 'upcoming', label: 'Upcoming', tone: 'info' },
  { v: 'ongoing', label: 'Ongoing', tone: 'risk' },
  { v: 'completed', label: 'Completed', tone: 'ok' },
]
const statusMeta = v => STATUS.find(s => s.v === v) || STATUS[0]
const LEFT = ['resigned', 'terminated']
const pad = n => String(n).padStart(2, '0')

// Suggest a status from the date and times, compared with now.
function suggestStatus(date, start, end) {
  if (!date) return null
  const now = new Date()
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  if (date > today) return 'upcoming'
  if (date < today) return 'completed'
  const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  if (start && hm < start) return 'upcoming'
  if (end && hm >= end) return 'completed'
  return 'ongoing'
}

const blank = { title: '', event_type_id: '', event_date: '', start_time: '', end_time: '', location: '', description: '', game_link: '', status: 'upcoming', employee_ids: [] }

const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

const DAY = 86400000
// Next upcoming event and how soon it is.
function nextEventKpi(events) {
  const today = todayISO()
  const next = events.filter(e => String(e.event_date).slice(0, 10) >= today && e.status !== 'completed')
    .sort((a, b) => `${a.event_date}${a.start_time}`.localeCompare(`${b.event_date}${b.start_time}`))[0]
  if (!next) return { label: 'Next event', value: '—', icon: Timer }
  const days = Math.round((Date.parse(String(next.event_date).slice(0, 10)) - Date.parse(today)) / DAY)
  return { label: `Next: ${next.title}`, title: next.title, value: days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`, icon: Timer }
}
// The event type held most often.
function topTypeKpi(events) {
  const n = {}
  for (const e of events) if (e.event_type) n[e.event_type] = (n[e.event_type] || 0) + 1
  const [type, count] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] || []
  return { label: type ? `Most held · ${count} time${count === 1 ? '' : 's'}` : 'Most held type', title: type, value: type || '—', icon: Trophy }
}

export default function Events() {
  const [events, setEvents] = useState([])
  const [types, setTypes] = useState([])
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null)
  const [confirming, setConfirming] = useState(null)
  // What this role may do: view / create (add) / edit (change, delete).
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  const admin = useAuth().user?.role === 'admin' // events are view only for everyone else
  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.events || { view: true })).catch(() => {}) }, [])

  const load = () => api('/events').then(d => setEvents(d.events)).catch(e => toast.error(e.message))
  useEffect(() => {
    setLoading(true)
    Promise.all([api('/events'), api('/config?category=event_type'), api('/employees/directory')])
      .then(([ev, t, emp]) => { setEvents(ev.events); setTypes(t.options); setEmployees(emp.employees) })
      .catch(e => toast.error(e.message))
      .finally(() => setLoading(false))
  }, [])

  const empById = useMemo(() => Object.fromEntries(employees.map(e => [e.id, e])), [employees])
  const now = new Date()
  const thisMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  const kpis = [
    { label: 'Upcoming', value: events.filter(e => e.status === 'upcoming').length, icon: CalendarDays },
    { label: 'This month', value: events.filter(e => e.event_date?.startsWith(thisMonth)).length, icon: Clock },
    nextEventKpi(events),
    topTypeKpi(events),
  ]

  const shown = events.filter(e =>
    (filter === 'all' || e.status === filter) &&
    (!typeFilter || String(e.event_type_id) === String(typeFilter)) &&
    (!q.trim() || `${e.title} ${e.event_type || ''} ${e.location || ''}`.toLowerCase().includes(q.trim().toLowerCase())))

  const remove = ev => setConfirming({
    title: 'Delete event?',
    message: `“${ev.title}” and its participant list will be permanently removed.`,
    confirmLabel: 'Delete event',
    onConfirm: async () => {
      try { await api(`/events/${ev.id}`, { method: 'DELETE' }); toast.success(`Event “${ev.title}” deleted.`); load() }
      catch (e) { toast.error(e.message) }
    },
  })

  return (
    <div>
      <PageHeader title="Events" sub="Plan and record team events and who took part."
        actions={admin && perms.create && <Button variant="primary" onClick={() => setEditing({ ...blank })}><Plus size={16} className="inline -mt-0.5 mr-1" />Add event</Button>} />

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {kpis.map(k => {
          const Icon = k.icon
          return (
            <Card key={k.label} className="p-4 flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 grid place-items-center shrink-0"><Icon size={19} /></div>
              <div className="min-w-0">
                <div className="text-2xl font-semibold text-slate-900 leading-none truncate" title={k.title}>{k.value}</div>
                <div className="text-xs text-slate-500 mt-1 truncate" title={k.title}>{k.label}</div>
              </div>
            </Card>
          )
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="inline-flex bg-surface border border-slate-200 rounded-xl p-1 shadow-sm">
          {[{ v: 'all', label: 'All' }, ...STATUS].map(s => {
            const count = s.v === 'all' ? events.length : events.filter(e => e.status === s.v).length
            const active = filter === s.v
            return (
              <button key={s.v} onClick={() => setFilter(s.v)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${active ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>
                {s.label} <span className={`ml-1 text-xs ${active ? 'text-white/80' : 'text-slate-400'}`}>{count}</span>
              </button>
            )
          })}
        </div>
        <Dropdown className="w-52" value={typeFilter} onChange={setTypeFilter} placeholder="All event types"
          options={[{ value: '', label: 'All event types' }, ...types.map(t => ({ value: t.id, label: t.label }))]} />
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search events…"
            className="w-full border border-slate-200 rounded-xl pl-9 pr-3 py-2 bg-surface focus:outline-none focus:ring-2 focus:ring-indigo-200" />
        </div>
      </div>

      <Card className="p-0 overflow-hidden">
        {loading ? <div className="p-8 text-center text-slate-400">Loading…</div>
          : shown.length === 0 ? <div className="p-10 text-center text-slate-400">{events.length ? 'No events match these filters.' : 'No events yet. Add the first one.'}</div>
          : (
            <Table head={['Event', 'Date & time', 'Venue', 'Participants', 'Status', '']} filters={[ev => `${ev.title} ${ev.event_type || ''}`, ev => fmtDate(ev.event_date), ev => ev.location, ev => ev.employee_ids.map(id => empById[id]?.name).join(' '), { select: true, get: ev => statusMeta(ev.status).label }, null]} rows={shown} render={ev => {
                const people = ev.employee_ids.map(id => empById[id]).filter(Boolean)
                return (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td>
                      <div className="font-medium text-slate-800">{ev.title}</div>
                      <div className="text-xs text-indigo-600 font-medium mt-0.5 flex items-center gap-2">{ev.event_type || '—'}
                        {ev.game_link && <a href={ev.game_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 hover:underline"><Gamepad2 size={12} />Game link</a>}</div>
                    </td>
                    <td className="whitespace-nowrap">
                      <div className="text-slate-700">{fmtDate(ev.event_date)}</div>
                      <div className="text-xs text-slate-400">{ev.start_time ? `${fmtTime(ev.start_time)} – ${fmtTime(ev.end_time)}` : '—'}</div>
                    </td>
                    <td className="text-slate-600">{ev.location ? <span className="inline-flex items-center gap-1"><MapPin size={13} className="text-slate-400" />{ev.location}</span> : '—'}</td>
                    <td>
                      {people.length === 0 ? <span className="text-slate-400">—</span> : (
                        <div className="flex items-center gap-2" title={people.map(p => p.name).join(', ')}>
                          <div className="flex -space-x-2">
                            {people.slice(0, 4).map(p => <span key={p.id} className="ring-2 ring-white rounded-full"><Avatar photo={p.photo} name={p.name} size={28} /></span>)}
                          </div>
                          <span className="text-xs text-slate-500">{people.length > 4 ? `+${people.length - 4} · ` : ''}{people.length} {people.length === 1 ? 'person' : 'people'}</span>
                        </div>
                      )}
                    </td>
                    <td><Pill tone={statusMeta(ev.status).tone}>{statusMeta(ev.status).label}</Pill></td>
                    <td className="text-right whitespace-nowrap">
                      {String(ev.event_date).slice(0, 10) >= todayISO() ? admin && perms.edit && <>
                      <button onClick={() => setEditing(ev)} className="text-slate-400 hover:text-indigo-600 p-1.5" title="Edit"><Pencil size={16} /></button>
                      <button onClick={() => remove(ev)} className="text-slate-400 hover:text-red-600 p-1.5" title="Delete"><Trash2 size={16} /></button>
                      </> : <span className="text-xs text-slate-400" title="Past events can be viewed but not changed">Past</span>}
                    </td>
                  </tr>
                )
              }} />
          )}
      </Card>

      {editing && <EventForm ev={editing} types={types} employees={employees} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {confirming && <ConfirmDialog {...confirming} onClose={() => setConfirming(null)} />}
    </div>
  )
}

function EventForm({ ev, types: initialTypes, employees: initialEmployees, onClose, onSaved }) {
  const [types, setTypes] = useState(initialTypes)
  const [newType, setNewType] = useState(null) // null = hidden, '' = typing
  const [employees, setEmployees] = useState(initialEmployees)
  const qa = useQuickAdd() // "+ Add new employee" inside Participants
  const [f, setF] = useState(() => {
    const init = { ...blank, ...ev, employee_ids: ev.employee_ids || [] }
    for (const k of Object.keys(blank)) if (init[k] == null) init[k] = k === 'employee_ids' ? [] : ''
    return init
  })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  // Status follows the date/time automatically until the user picks one themselves.
  const [statusTouched, setStatusTouched] = useState(!!ev.id)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }

  useEffect(() => {
    if (statusTouched) return
    const s = suggestStatus(f.event_date, f.start_time, f.end_time)
    if (s && s !== f.status) setF(x => ({ ...x, status: s }))
  }, [f.event_date, f.start_time, f.end_time])

  // Pre-fill the title from the event type when it is still empty.
  const pickType = v => {
    const t = types.find(x => String(x.id) === String(v))
    setF(s => ({ ...s, event_type_id: v, title: s.title.trim() ? s.title : (t?.label || '') }))
    setErrors(e => ({ ...e, event_type_id: undefined, title: undefined }))
  }

  const typeLabel = types.find(t => String(t.id) === String(f.event_type_id))?.label
  const isFunFriday = typeLabel === 'Fun Friday'
  const addType = async () => {
    const label = (newType || '').trim()
    if (!label) return
    try {
      const { option } = await api('/config', { method: 'POST', body: { category: 'event_type', label } })
      setTypes(t => (t.some(x => x.id === option.id) ? t : [...t, option]))
      pickType(option.id); setNewType(null); toast.success(`Event type “${option.label}” added.`)
    } catch (x) { toast.error(x.message) }
  }

  const people = employees.filter(e => !LEFT.includes(e.status) || f.employee_ids.some(id => String(id) === String(e.id)))
  const suggested = suggestStatus(f.event_date, f.start_time, f.end_time)

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.title.trim()) errs.title = 'Event title is required.'
    if (!f.event_type_id) errs.event_type_id = 'Select an event type.'
    if (!f.event_date) errs.event_date = 'Pick the event date.'
    if (!f.start_time) errs.start_time = 'Pick a start time.'
    if (!f.end_time) errs.end_time = 'Pick an end time.'
    else if (f.start_time && f.end_time <= f.start_time) errs.end_time = 'End time must be after start time.'
    if (isFunFriday && f.game_link.trim() && !/^https?:\/\/\S+\.\S+/i.test(f.game_link.trim())) errs.game_link = 'Enter a full link starting with https://'
    if (!f.employee_ids.length) errs.employee_ids = 'Select at least one participant.'
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Please fix the highlighted fields.'); return }
    setBusy(true)
    try {
      const body = { ...f, game_link: isFunFriday ? f.game_link.trim() : '' }
      const r = ev.id ? await api(`/events/${ev.id}`, { method: 'PUT', body }) : await api('/events', { method: 'POST', body })
      const parts = [`Event “${f.title}” ${ev.id ? 'updated' : 'added'}.`]
      if (r.invited) parts.push(r.mailed === r.invited ? `Invitation emailed to ${r.mailed} participant${r.mailed === 1 ? '' : 's'}.` : `Invitation emailed to ${r.mailed} of ${r.invited} participants.`)
      if (r.chat) parts.push('Posted in Google Chat.')
      if (r.invited && r.mailed < r.invited) toast.error(parts.join(' ')); else toast.success(parts.join(' '))
      onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
    <Modal title={ev.id ? 'Edit event' : 'Add event'} sub="Event details, timing and who took part." onClose={onClose} size="max-w-3xl">
      <form onSubmit={submit} noValidate className="flex flex-col max-h-[80vh]">
        <div className="p-6 space-y-5 overflow-y-auto">
          <div className="grid sm:grid-cols-2 gap-x-4 gap-y-4">
            <div>
              <Dropdown label="Event Type" req value={f.event_type_id} error={errors.event_type_id} onChange={pickType} placeholder="Select event type"
                options={types.map(t => ({ value: t.id, label: t.label }))} />
              {newType === null
                ? <button type="button" onClick={() => setNewType('')} className="mt-1.5 text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={12} />Add new type</button>
                : <div className="mt-2 flex gap-2">
                    <Input value={newType} onChange={e => setNewType(e.target.value)} maxLength={120} placeholder="Enter event type" className="flex-1" autoFocus
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addType() } }} />
                    <Button type="button" variant="primary" onClick={addType}>Add</Button>
                    <Button type="button" variant="ghost" onClick={() => setNewType(null)}>Cancel</Button>
                  </div>}
            </div>
            <Input label="Event Title" req value={f.title} error={errors.title} onChange={e => set('title', e.target.value)} placeholder="e.g. December Fun Friday" />
            <DatePicker label="Event Date" req value={f.event_date} error={errors.event_date} onChange={v => set('event_date', v)} min={todayISO()} />
            <Input label="Venue / Location" value={f.location} onChange={e => set('location', e.target.value)} placeholder="e.g. Cafeteria, 3rd floor" />
            <TimeSelect label="Start Time" req value={f.start_time} error={errors.start_time} onChange={v => {
              set('start_time', v)
              // Suggest a one-hour slot when the end time is empty or no longer after the start.
              if (v && (!f.end_time || f.end_time <= v)) {
                const [h, m] = v.split(':').map(Number)
                const mins = Math.min(h * 60 + m + 60, 23 * 60 + 55)
                set('end_time', `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`)
              }
            }} />
            <TimeSelect label="End Time" req value={f.end_time} error={errors.end_time} onChange={v => set('end_time', v)} />
            <Dropdown label="Status" req value={f.status} onChange={v => { setStatusTouched(true); set('status', v) }}
              hint={!statusTouched && suggested ? 'Set automatically from the date and time' : (suggested && suggested !== f.status ? `Suggested: ${statusMeta(suggested).label}` : undefined)}
              options={STATUS.map(s => ({ value: s.v, label: s.label }))} />
          </div>

          <MultiSelect label="Participants" req value={f.employee_ids} error={errors.employee_ids} onChange={v => set('employee_ids', v)}
            placeholder="Select employees" hint="Employees who attended (or are invited to) this event."
            options={people.map(e => ({ value: e.id, label: e.name, sub: e.role_name || e.emp_no }))}
            {...qa.props('employee', async id => { const d = await api('/employees'); setEmployees(d.employees); setF(s => ({ ...s, employee_ids: [...s.employee_ids, id] })) })} />

          {isFunFriday && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
              <Input label="Fun Friday Game Link" value={f.game_link} error={errors.game_link} onChange={e => set('game_link', e.target.value)}
                placeholder="e.g. https://skribbl.io/?abc123" hint="Optional. Emailed to participants with the invitation." />
            </div>
          )}

          <Textarea label="Description / Notes" value={f.description} onChange={e => set('description', e.target.value)} placeholder="Agenda, highlights, games played, food ordered…" />

          {f.status === 'completed' && f.employee_ids.length > 0 && (
            <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-100 rounded-xl px-3 py-2">
              <CircleCheck size={16} />{f.employee_ids.length} {f.employee_ids.length === 1 ? 'person' : 'people'} will be recorded as having attended.
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-surface rounded-b-2xl">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save event'}</Button>
        </div>
      </form>
      {qa.node}
    </Modal>
  )
}
