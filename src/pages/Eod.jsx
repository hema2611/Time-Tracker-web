// EOD reports. Employees: their own (today by default), write / edit / save / submit.
// Admins: everyone's submitted reports, filtered by employee and date range.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, Pencil, Trash2, Send, ClipboardList, CalendarDays, CheckCircle2, FileClock, FolderKanban, Users, ChevronDown, ChevronUp } from 'lucide-react'
import { api, fmtDate } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { useAuth } from '../auth.jsx'
import { Card, Button, PageHeader, Dropdown, DatePicker, ConfirmDialog, Avatar } from '../components/ui.jsx'
import { EodForm, SubmitPreview } from '../components/EodForm.jsx'

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const todayISO = () => iso(new Date())
const hm = t => (t ? new Date(String(t).replace(' ', 'T') + 'Z').toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '')
const RANGES = [
  { v: 'today', label: 'Today' },
  { v: 'yesterday', label: 'Yesterday' },
  { v: 'week', label: 'This Week' },
  { v: 'month', label: 'This Month' },
  { v: 'custom', label: 'Custom Range' },
]
function rangeOf(v) {
  const d = new Date(), t = iso(d)
  if (v === 'yesterday') { d.setDate(d.getDate() - 1); return { from: iso(d), to: iso(d) } }
  if (v === 'week') { const s = new Date(d); s.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return { from: iso(s), to: t } }
  if (v === 'month') return { from: iso(new Date(d.getFullYear(), d.getMonth(), 1)), to: t }
  return { from: t, to: t }
}

export default function Eod() {
  const { user } = useAuth()
  const admin = user?.role === 'admin'
  const [range, setRange] = useState('today')
  const [from, setFrom] = useState(todayISO())
  const [to, setTo] = useState(todayISO())
  const [emp, setEmp] = useState('')
  const [dept, setDept] = useState('')
  const [openCard, setOpenCard] = useState({})
  const [status, setStatus] = useState('')
  const [data, setData] = useState({ reports: [], employees: [], departments: [] })
  const [loading, setLoading] = useState(true)
  const [writing, setWriting] = useState(null) // {} new, or a saved report to edit
  const [confirm, setConfirm] = useState(null)
  // /eod?write=1 (the agent's EOD reminder): open the form straight away. The form itself picks up
  // today's saved drafts, or today's projects with their tasks; the param is dropped so a refresh doesn't reopen it.
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('write') !== '1') return
    setParams(p => { p.delete('write'); return p }, { replace: true })
    if (!admin) setWriting({})
  }, [])

  const load = () => {
    setLoading(true)
    const q = new URLSearchParams({ from, to, ...(emp && { user_id: emp }), ...(dept && { department_id: dept }), ...(status && { status }) })
    return api(`/eods?${q}`).then(setData).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [from, to, emp, dept, status])
  const pickRange = v => { setRange(v); if (v !== 'custom') { const r = rangeOf(v); setFrom(r.from); setTo(r.to) } }

  const reports = data.reports
  const mySaved = reports.filter(r => r.status === 'saved' && r.user_id === user?.id && r.eod_date === todayISO())
  // Submit All shows the admin email first (SubmitPreview), then submits.
  const [previewing, setPreviewing] = useState(false)
  const [sending, setSending] = useState(false)
  const submitAll = () => setPreviewing(true)
  const doSubmitAll = async () => {
    setSending(true)
    try { const r = await api('/eods/submit', { method: 'POST' }); toast.success(`Your EOD has been submitted for ${r.submitted} project${r.submitted === 1 ? '' : 's'}. Thank you!`); setPreviewing(false); load() }
    catch (e) { toast.error(e.message) } finally { setSending(false) }
  }
  const remove = r => setConfirm({
    title: 'Remove saved EOD?', confirmLabel: 'Remove', message: `Your saved EOD for ${r.project_name} will be removed. This cannot be undone.`,
    onConfirm: async () => { try { await api(`/eods/${r.id}`, { method: 'DELETE' }); toast.success('Saved EOD removed.'); load() } catch (e) { toast.error(e.message) } },
  })

  // Group: by day, then by person.
  const days = []
  for (const r of reports) {
    let d = days.find(x => x.date === r.eod_date)
    if (!d) days.push(d = { date: r.eod_date, people: [] })
    let p = d.people.find(x => x.user_id === r.user_id)
    if (!p) d.people.push(p = { user_id: r.user_id, name: r.user_name, photo: r.photo, role: r.role_name, emp_no: r.emp_no, dept: r.department_name, items: [] })
    p.items.push(r)
  }
  const stats = [
    { label: 'Submitted', value: reports.filter(r => r.status === 'submitted').length, icon: CheckCircle2, tone: 'bg-emerald-100 text-emerald-600', bar: 'bg-emerald-500' },
    ...(admin
      ? [{ label: 'Employees Reported', value: new Set(reports.filter(r => r.status === 'submitted').map(r => r.user_id)).size, icon: Users, tone: 'bg-sky-100 text-sky-600', bar: 'bg-sky-500' }]
      : [{ label: 'Saved (Not Submitted)', value: reports.filter(r => r.status === 'saved').length, icon: FileClock, tone: 'bg-amber-100 text-amber-600', bar: 'bg-amber-500' }]),
    { label: 'Projects', value: new Set(reports.map(r => r.project_id)).size, icon: FolderKanban, tone: 'bg-violet-100 text-violet-600', bar: 'bg-violet-500' },
    { label: 'Work Points', value: reports.reduce((n, r) => n + r.points.length, 0), icon: ClipboardList, tone: 'bg-indigo-100 text-indigo-600', bar: 'bg-indigo-500' },
  ]

  return (
    <div>
      <PageHeader title="EOD Reports" sub={admin ? "Your team's end-of-day reports." : 'Write, save and submit your end-of-day reports.'}
        actions={!admin && <Button variant="primary" onClick={() => setWriting({})}><Send size={16} className="inline -mt-0.5 mr-1.5" />Submit EOD</Button>} />

      {!admin && mySaved.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <FileClock size={18} className="text-amber-600 shrink-0" />
          <p className="flex-1 min-w-[240px] text-sm text-amber-900">
            <b>{mySaved.length} EOD{mySaved.length > 1 ? 's are' : ' is'} saved</b> ({mySaved.map(r => r.project_name).join(', ')}). {mySaved.length > 1 ? 'You can review them and submit them whenever you are ready.' : 'You can review it and submit it whenever you are ready.'} Anything still saved is submitted automatically when you check out.
          </p>
          <Button variant="primary" onClick={submitAll}><Send size={14} className="inline -mt-0.5 mr-1.5" />Submit All</Button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {stats.map(s => (
          <div key={s.label} className="relative overflow-hidden rounded-2xl border border-slate-200 bg-surface p-4 shadow-sm">
            <span className={`absolute inset-x-0 top-0 h-1 ${s.bar}`} />
            <div className="flex items-center gap-3">
              <span className={`w-10 h-10 rounded-xl grid place-items-center ${s.tone}`}><s.icon size={19} /></span>
              <div><div className="text-2xl font-semibold tabular-nums text-slate-900 leading-none">{s.value}</div><div className="text-xs text-slate-500 mt-1">{s.label}</div></div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <div className="inline-flex p-1 rounded-xl bg-slate-100">
          {RANGES.map(r => (
            <button key={r.v} type="button" onClick={() => pickRange(r.v)} aria-pressed={range === r.v}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${range === r.v ? 'bg-surface text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>{r.label}</button>
          ))}
        </div>
        {range === 'custom' && (
          <div className="flex items-center gap-1.5">
            <DatePicker className="w-40" value={from} max={todayISO()} onChange={v => { setFrom(v || todayISO()); if (to < v) setTo(v) }} placeholder="From" />
            <span className="text-slate-400 text-sm">–</span>
            <DatePicker className="w-40" value={to} min={from} max={todayISO()} onChange={v => setTo(v || from)} placeholder="To" />
          </div>
        )}
        {admin && <Dropdown className="w-52" value={dept} onChange={v => { setDept(v); setEmp('') }} placeholder="All departments"
          options={[{ value: '', label: 'All departments' }, ...(data.departments || []).map(d => ({ value: d.id, label: d.name }))]} />}
        {admin && <Dropdown className="w-56" value={emp} onChange={setEmp} placeholder="All employees"
          options={[{ value: '', label: 'All employees' }, ...data.employees.filter(e => !dept || String(e.department_id) === String(dept)).map(e => ({ value: e.user_id, label: e.name }))]} />}
        {!admin && <Dropdown className="w-44" value={status} onChange={setStatus} placeholder="All statuses"
          options={[{ value: '', label: 'All statuses' }, { value: 'saved', label: 'Saved' }, { value: 'submitted', label: 'Submitted' }]} />}
        <span className="ml-auto text-sm text-slate-500 inline-flex items-center gap-1.5"><CalendarDays size={14} />{from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`}</span>
      </div>

      {loading && !reports.length ? <Card className="p-10 text-center text-slate-400">Loading…</Card>
        : !reports.length ? (
          <Card className="p-12 text-center">
            <ClipboardList size={32} className="mx-auto text-slate-300 mb-2" />
            <p className="text-slate-600 font-medium">No EOD reports for this period.</p>
            {!admin && <p className="text-sm text-slate-400 mt-1">Use <b>Submit EOD</b> to report what you worked on today.</p>}
          </Card>
        ) : (
          <div className="space-y-6">
            {days.map(d => (
              <section key={d.date}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{d.date === todayISO() ? 'Today' : fmtDate(d.date)}</h3>
                <div className="space-y-3">
                  {d.people.map(p => {
                    const id = `${d.date}-${p.user_id}`
                    const isOpen = openCard[id] ?? (p.items.length === 1)
                    const saved = p.items.filter(r => r.status === 'saved')
                    const mineToday = p.user_id === user?.id && d.date === todayISO()
                    const pts = p.items.reduce((n, r) => n + r.points.length, 0)
                    return (
                      <Card key={p.user_id} className="p-0 overflow-hidden">
                        <button type="button" onClick={() => setOpenCard(o => ({ ...o, [id]: !isOpen }))} aria-expanded={isOpen}
                          className="w-full flex flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-slate-50/70 transition">
                          {admin ? <Avatar photo={p.photo} name={p.name} size={36} /> : <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 grid place-items-center"><ClipboardList size={18} /></span>}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-800">{admin ? p.name : 'My EOD'}</div>
                            <div className="text-xs text-slate-500">{admin ? [p.role, p.dept, p.emp_no].filter(Boolean).join(' · ') : `${pts} work point${pts === 1 ? '' : 's'}`}</div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 ml-2">
                            {p.items.map(r => (
                              <span key={r.id} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${r.status === 'saved' ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' : 'bg-indigo-50 text-indigo-700'}`}>{r.project_name}</span>
                            ))}
                          </div>
                          <span className="ml-auto inline-flex items-center gap-2">
                            {saved.length > 0
                              ? <span className="rounded-full bg-amber-100 text-amber-700 px-2.5 py-0.5 text-[11px] font-semibold">{saved.length} Saved</span>
                              : <span className="rounded-full bg-emerald-100 text-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold">Submitted</span>}
                            <span className="text-xs text-slate-500">{p.items.length} project{p.items.length === 1 ? '' : 's'}</span>
                            {isOpen ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                          </span>
                        </button>
                        {isOpen && (
                          <>
                            <div className={`border-t border-slate-100 grid divide-y divide-slate-100 ${p.items.length > 1 ? 'md:grid-cols-2 md:divide-y-0 md:[&>*:nth-child(odd)]:border-r md:[&>*:nth-child(odd)]:border-slate-100 md:[&>*:nth-child(n+3)]:border-t md:[&>*:nth-child(n+3)]:border-slate-100' : ''}`}>
                              {p.items.map(r => (
                                <div key={r.id} className="bg-surface px-5 py-4">
                                  <div className="flex items-center gap-2 mb-2">
                                    <FolderKanban size={15} className="text-indigo-600 shrink-0" />
                                    <span className="font-semibold text-slate-800 truncate">{r.project_name}</span>
                                    {r.status === 'saved'
                                      ? <span className="ml-auto rounded-full bg-amber-100 text-amber-700 px-2 py-0.5 text-[11px] font-semibold">Saved</span>
                                      : <span className="ml-auto rounded-full bg-emerald-100 text-emerald-700 px-2 py-0.5 text-[11px] font-semibold">Submitted{r.submitted_at ? ` · ${hm(r.submitted_at)}` : ''}{r.auto_submitted ? ` · ${r.auto_reason ? 'auto' : 'at check-out'}` : ''}</span>}
                                  </div>
                                  <ol className="space-y-1.5 text-sm text-slate-700">
                                    {r.points.map((pt, k) => (
                                      <li key={k} className="flex gap-2"><span className="mt-0.5 w-5 h-5 shrink-0 rounded-full bg-slate-100 text-slate-500 text-[11px] font-semibold grid place-items-center">{k + 1}</span><span className="whitespace-pre-line">{pt}</span></li>
                                    ))}
                                  </ol>
                                  {r.status === 'saved' && mineToday && (
                                    <button type="button" onClick={() => remove(r)} className="mt-3 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-600"><Trash2 size={13} />Remove this project</button>
                                  )}
                                </div>
                              ))}
                            </div>
                            {saved.length > 0 && mineToday && (
                              <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-slate-100 bg-surface">
                                <span className="text-xs text-slate-500">Saved drafts are submitted automatically when you check out.</span>
                                <span className="flex items-center gap-2">
                                <Button size="sm" onClick={() => setWriting({ reports: saved })}><Pencil size={13} className="inline -mt-0.5 mr-1" />Edit</Button>
                                <Button size="sm" variant="primary" onClick={submitAll}><Send size={13} className="inline -mt-0.5 mr-1" />Submit {saved.length > 1 ? `All ${saved.length}` : ''}</Button>
                                </span>
                              </div>
                            )}
                          </>
                        )}
                      </Card>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

      {writing && <EodForm reports={writing.reports} onClose={() => setWriting(null)} onDone={() => { setWriting(null); load() }} />}
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
      {previewing && <SubmitPreview busy={sending} onConfirm={doSubmitAll} onClose={() => setPreviewing(false)} />}
    </div>
  )
}
