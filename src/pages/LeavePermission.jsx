import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, Clock, House, X, Check, ChevronLeft, ChevronRight, CalendarOff, Hourglass, CircleCheck, CircleAlert, Ban, Settings2, Pencil, Trash2, Plus } from 'lucide-react'
import { api, fmtDate } from '../lib/api.js'
import { useAuth } from '../auth.jsx'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, ViewTabs, Input, Textarea, Table, Modal, ConfirmDialog, Dropdown, DatePicker, TimeSelect, Avatar, fmtTime, Skeleton, Drawer } from '../components/ui.jsx'
import { LetterReason, letterBody, asLetter, useSignature } from '../components/LetterReason.jsx'

const STATUS = {
  pending: { label: 'Pending', tone: 'risk', icon: Hourglass },
  approved: { label: 'Approved', tone: 'ok', icon: CircleCheck },
  rejected: { label: 'Declined', tone: 'late', icon: CircleAlert },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: Ban },
}
const pad = n => String(n).padStart(2, '0')
const fmtMinutes = m => { const h = Math.floor(m / 60), r = m % 60; return h && r ? `${h} h ${r} m` : h ? `${h} h` : `${r} m` }
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
// Today and the current time on this computer (the server checks again in office time).
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }

export default function LeavePermission() {
  const { user } = useAuth()
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  const [scope, setScope] = useState('mine')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  const [summary, setSummary] = useState(null)
  const [rows, setRows] = useState([])
  const [teamPending, setTeamPending] = useState(0)
  const [loading, setLoading] = useState(true)
  const [applying, setApplying] = useState(null) // 'leave' | 'permission'
  const [confirming, setConfirming] = useState(null)
  const [deciding, setDeciding] = useState(null)
  const [configuring, setConfiguring] = useState(false)

  const [teamKey, setTeamKey] = useState(0)
  const [canTypes, setCanTypes] = useState(false) // Leave Types edit: separate from approving requests
  useEffect(() => { api('/permissions/me').then(p => { setPerms(p.modules?.leave || {}); setCanTypes(!!p.modules?.leave_types?.edit) }).catch(() => {}) }, [])

  const loadSummary = () => api(`/leaves/summary?year=${year}`).then(setSummary).catch(e => toast.error(e.message))
  const loadRows = () => {
    setLoading(true)
    const q = new URLSearchParams({ scope, year, ...(type && { type }), ...(status && { status }) })
    return api(`/leaves?${q}`).then(d => setRows(d.requests)).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }
  const admin = user?.role === 'admin' // admins manage the team's requests, they don't apply themselves
  // Leave managers: anyone given Leave "edit" on Manage Roles. They apply for their own leave AND manage the team's.
  const manager = admin || !!perms.edit
  const loadTeamPending = () => manager && api(`/leaves?scope=team&status=pending&year=${year}`).then(d => setTeamPending(d.requests.length)).catch(() => {})
  const reload = () => { loadSummary(); loadRows(); loadTeamPending() }

  useEffect(() => { if (admin) setScope('team') }, [admin]) // admins only ever see team requests
  useEffect(() => { loadSummary() }, [year])
  useEffect(() => { loadRows() }, [scope, year, type, status])
  useEffect(() => { loadTeamPending() }, [manager, year])

  const cancel = x => setConfirming({
    title: `Cancel this ${x.type}?`,
    message: `“${x.subject}” will be withdrawn.${x.type === 'leave' ? ` ${plural(x.days, 'day')} will go back to your balance.` : ''}`,
    confirmLabel: 'Yes, cancel it',
    onConfirm: async () => {
      try { await api(`/leaves/${x.id}/cancel`, { method: 'POST' }); toast.success(x.type === 'leave' ? `Leave cancelled. ${plural(x.days, 'day')} returned to your balance.` : `${typeOf(x)} cancelled.`); reload() }
      catch (e) { toast.error(e.message) }
    },
  })

  // Everyone looking at their OWN requests gets the personal page. Leave managers switch to Team requests for the team table.
  // The My/Team switch is rendered ONCE here, above the swapped body, so switching tabs never moves or remounts it.
  const scopeTabs = manager && !admin ? (
    <ViewTabs value={scope} onChange={setScope}
      items={[{ key: 'mine', label: 'My requests' }, { key: 'team', label: 'Team requests', badge: teamPending || undefined }]} />
  ) : null
  if (!admin) return (
    <>
      {scopeTabs}
      {scope === 'mine'
        ? <MyLeave year={year} setYear={setYear} summary={summary} rows={rows} loading={loading} canApply={!!perms.create}
            onApply={setApplying} onWithdraw={cancel} />
        : <TeamLeave user={user} year={year} setYear={setYear} reloadKey={teamKey} onDecide={(x, status) => setDeciding({ x, status })}
            extra={canTypes && <Button variant="ghost" onClick={() => setConfiguring(true)}><Settings2 size={15} className="inline -mt-0.5 mr-1.5" />Leave types</Button>} />}
      {applying && <ApplyDialog tab={applying} onTab={setApplying} summary={summary} onClose={() => setApplying(null)} onSaved={() => { setApplying(null); reload() }} />}
      {deciding && <DecisionDialog {...deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); setTeamKey(k => k + 1); reload() }} />}
      {confirming && <ConfirmDialog {...confirming} tone="warn" onClose={() => setConfirming(null)} />}
      {configuring && <LeaveTypes onClose={() => setConfiguring(false)} onChanged={loadSummary} />}
    </>
  )

  const team = scope === 'team'
  const used = summary ? summary.used : 0
  const quota = summary ? summary.quota : 15
  const pct = Math.min(100, Math.round((used / quota) * 100))
  const low = summary && summary.remaining <= 3

  return (
    <div>
      <PageHeader title={admin ? 'Leave & Permission' : 'Team leave & permission'} sub="Review and act on your team's leave and permission requests."
        actions={admin ? (perms.edit && <Button variant="primary" onClick={() => setConfiguring(true)}><Settings2 size={16} className="inline -mt-0.5 mr-1.5" />Manage Leave Types</Button>) : scopeSwitch} />

      {/* Balance — personal, so admins (who manage, not apply) don't see it */}
      {false && <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">
        <Card className="p-4 sm:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">Leave balance · {year}</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className={`text-3xl font-semibold tabular-nums ${low ? 'text-amber-700' : 'text-slate-900'}`}>{summary ? summary.remaining : '–'}</span>
                <span className="text-slate-500">of {quota} days left</span>
              </div>
            </div>
            <span className={`w-10 h-10 rounded-xl grid place-items-center ${low ? 'bg-amber-100 text-amber-700' : 'bg-indigo-50 text-indigo-600'}`}><CalendarOff size={19} /></span>
          </div>
          <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={quota} aria-valuenow={used} aria-label="Leave days used">
            <div className={`h-full rounded-full transition-all ${low ? 'bg-amber-600' : 'bg-indigo-600'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-slate-500 mt-2">
            {summary ? <>You have taken <b className="text-slate-700">{plural(used, 'day')}</b> this year{summary.pending ? <> ({summary.pending} still awaiting approval)</> : null}.</> : 'Loading…'}
          </p>
          {summary?.types?.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(summary?.types || []).map(t => (
                <span key={t.id} className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium ${t.remaining <= 0 ? 'bg-red-50 text-red-700' : 'bg-indigo-50 text-indigo-700'}`}>
                  {t.name} <b className="tabular-nums">{t.remaining}/{t.quota}</b>
                </span>
              ))}
            </div>
          )}
        </Card>
        <div className="sm:col-span-2 grid grid-cols-2 gap-3">
          {[
            { label: 'Pending', value: summary?.requests?.pending, icon: Hourglass, cls: 'from-amber-50 to-amber-100/60 border-amber-200 text-amber-700', ic: 'bg-amber-500' },
            { label: 'Approved', value: summary?.requests?.approved, icon: CircleCheck, cls: 'from-emerald-50 to-emerald-100/60 border-emerald-200 text-emerald-700', ic: 'bg-emerald-500' },
            { label: 'Declined', value: summary?.requests?.declined, icon: Ban, cls: 'from-rose-50 to-rose-100/60 border-rose-200 text-rose-700', ic: 'bg-rose-500' },
            { label: 'Permissions This Month', value: summary?.permissionsThisMonth, sub: summary?.permissionMinutesThisMonth ? fmtMinutes(summary.permissionMinutesThisMonth) : '', icon: Clock, cls: 'from-sky-50 to-sky-100/60 border-sky-200 text-sky-700', ic: 'bg-sky-500' },
          ].map(k => (
            <div key={k.label} className={`rounded-2xl border bg-gradient-to-br px-4 py-3 flex items-center gap-3 ${k.cls}`}>
              <span className={`w-9 h-9 rounded-xl grid place-items-center text-white shrink-0 shadow-sm ${k.ic}`}><k.icon size={17} /></span>
              <div className="min-w-0">
                <div className="text-xl font-semibold tabular-nums leading-tight">{summary ? k.value ?? 0 : '–'}</div>
                <div className="text-xs font-medium opacity-80 truncate">{k.label}{k.sub ? ` · ${k.sub}` : ''}</div>
              </div>
            </div>
          ))}
        </div>
      </div>}

      {/* Scope tabs + filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        {false && (
          <div className="inline-flex bg-surface border border-slate-200 rounded-xl p-1 shadow-sm">
            {[{ v: 'mine', label: 'My requests' }, { v: 'team', label: 'Team requests' }].map(t => (
              <button key={t.v} onClick={() => setScope(t.v)} aria-pressed={scope === t.v}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${scope === t.v ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>{t.label}</button>
            ))}
          </div>
        )}
        {false && manager && teamPending > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 px-3 py-1.5 text-sm font-medium">
            {teamPending} awaiting your action
          </span>
        )}
        <div className="inline-flex bg-surface border border-slate-200 rounded-xl p-1 shadow-sm">
          {[{ v: '', label: 'All' }, { v: 'leave', label: 'Leave' }, { v: 'permission', label: 'Permission' }, { v: 'wfh', label: 'Work from home' }].map(t => (
            <button key={t.v} onClick={() => setType(t.v)} aria-pressed={type === t.v}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${type === t.v ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>{t.label}</button>
          ))}
        </div>
        <Dropdown className="w-44" value={status} onChange={setStatus} placeholder="All statuses"
          options={[{ value: '', label: 'All statuses' }, ...Object.entries(STATUS).map(([v, s]) => ({ value: v, label: s.label }))]} />
        {canTypes && <Button className="ml-auto" onClick={() => setConfiguring(true)}><Settings2 size={15} className="inline -mt-0.5 mr-1.5" />Manage leave types</Button>}
        <div className={`${canTypes ? '' : 'ml-auto '}inline-flex items-center gap-1 bg-surface border border-slate-200 rounded-xl p-1 shadow-sm`}>
          <button onClick={() => setYear(y => y - 1)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Previous year"><ChevronLeft size={16} /></button>
          <span className="px-2 font-semibold text-slate-800 tabular-nums">{year}</span>
          <button onClick={() => setYear(y => y + 1)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Next year"><ChevronRight size={16} /></button>
        </div>
      </div>

      <Card className="p-0 overflow-hidden">
        {loading ? <div className="p-8 text-center text-slate-400">Loading…</div>
          : rows.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-slate-500">{team ? 'No team requests match these filters.' : 'No requests yet.'}</p>
              {!team && perms.create && <p className="text-sm text-slate-400 mt-1">Use <b>Apply leave</b> or <b>Apply permission</b> above.</p>}
            </div>
          ) : (
            <Table head={['Request', ...(team ? ['Employee'] : []), 'When', 'Duration', 'Balance after', 'Status', '']} filters={[x => `${x.type} ${x.subject || ''} ${x.leave_type_name || ''} ${x.reason || ''}`, ...(team ? [x => `${x.user_name} ${x.emp_no || ''}`] : []), x => fmtDate(x.from_date), null, null, { select: true, get: x => STATUS[x.status]?.label }, null]} rows={rows} render={x => {
                const s = STATUS[x.status]
                const others = team && (!x.mine || user?.role === 'admin')
                const canDecide = others && x.status === 'pending'
                const canTeamCancel = others && ['pending', 'approved'].includes(x.status)
                return (
                  <tr key={x.id} className="hover:bg-slate-50 align-top">
                    <td className="max-w-[320px]">
                      <div className="flex items-center gap-2">
                        <span className={`text-[11px] font-semibold uppercase tracking-wide rounded px-1.5 py-0.5 ${x.type === 'leave' ? 'bg-indigo-50 text-indigo-700' : 'bg-amber-100 text-amber-700'}`}>{typeOf(x)}</span>
                        <span className="font-medium text-slate-800 truncate">{x.subject}</span>
                        {x.leave_type_name && <span className="text-[11px] font-medium rounded px-1.5 py-0.5 bg-slate-100 text-slate-600 whitespace-nowrap">{x.leave_type_name}</span>}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 line-clamp-2" title={x.reason}>{letterBody(x.reason) || x.reason}</div>
                    </td>
                    {team && (
                      <td>
                        <div className="flex items-center gap-2.5">
                          <Avatar photo={x.photo} name={x.user_name} size={30} />
                          <div className="min-w-0"><div className="font-medium text-slate-800 truncate">{x.user_name}</div><div className="text-xs text-slate-500 truncate">{x.emp_no || x.user_email}</div></div>
                        </div>
                      </td>
                    )}
                    <td className="whitespace-nowrap text-slate-700">
                      {x.type !== 'permission'
                        ? (x.from_date === x.to_date ? fmtDate(x.from_date) : <>{fmtDate(x.from_date)} <span className="text-slate-400">→</span> {fmtDate(x.to_date)}</>)
                        : <>{fmtDate(x.from_date)}<div className="text-xs text-slate-500">{fmtTime(x.start_time)} – {fmtTime(x.end_time)}</div></>}
                    </td>
                    <td className="whitespace-nowrap text-slate-700">{x.type === 'leave' ? plural(x.days, 'day') : fmtMinutes(x.minutes)}</td>
                    <td className="whitespace-nowrap">
                      {x.balance_after == null ? <span className="text-slate-400">—</span>
                        : <span className={`font-medium tabular-nums ${x.balance_after <= 3 ? 'text-amber-700' : 'text-slate-700'}`}>{x.balance_after} of {x.balance_of ?? quota} left</span>}
                    </td>
                    <td>
                      <Pill tone={s.tone}><s.icon size={12} className="inline -mt-0.5 mr-1" />{s.label}</Pill>
                      {x.decided_by_name && x.status !== 'pending' && <div className="text-xs text-slate-500 mt-1" title={x.decision_note || undefined}>{s.label} by {x.decided_by_name}{x.decision_note ? ` · “${x.decision_note}”` : ''}</div>}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {canDecide && (<>
                        <button onClick={() => setDeciding({ x, status: 'approved' })} className="text-slate-400 hover:text-green-600 p-1.5" title="Approve"><Check size={17} /></button>
                        <button onClick={() => setDeciding({ x, status: 'rejected' })} className="text-slate-400 hover:text-red-600 p-1.5" title="Decline"><X size={17} /></button>
                      </>)}
                      {canTeamCancel && (
                        <button onClick={() => setDeciding({ x, status: 'cancelled' })} className="text-slate-400 hover:text-red-600 p-1.5" title="Cancel request"><Ban size={16} /></button>
                      )}
                      {!team && x.status === 'pending' && (
                        <button onClick={() => cancel(x)} className="text-slate-400 hover:text-red-600 p-1.5" title="Cancel request"><X size={17} /></button>
                      )}
                    </td>
                  </tr>
                )
              }} />
          )}
      </Card>

      {applying && <ApplyDialog tab={applying} onTab={setApplying} summary={summary} onClose={() => setApplying(null)} onSaved={() => { setApplying(null); reload() }} />}
      {deciding && <DecisionDialog {...deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); reload() }} />}
      {confirming && <ConfirmDialog {...confirming} tone="warn" onClose={() => setConfirming(null)} />}
      {configuring && <LeaveTypes onClose={() => setConfiguring(false)} onChanged={loadSummary} />}
    </div>
  )
}

/* ---------- Staff: my own leave & permission ---------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day10 = v => String(v || '').slice(0, 10)
// Leave and work from home are whole days; permission is a few hours on one day.
const typeOf = x => x.type === 'leave' ? (x.leave_type_name || 'Leave') : x.type === 'wfh' ? 'Work from home' : 'Permission'
const whenOf = x => x.type !== 'permission'
  ? (day10(x.from_date) === day10(x.to_date) ? fmtDate(x.from_date) : `${fmtDate(x.from_date)} → ${fmtDate(x.to_date)}`)
  : `${fmtDate(x.from_date)} · ${fmtTime(x.start_time)} – ${fmtTime(x.end_time)}`
const durOf = x => x.type !== 'permission' ? plural(Number(x.days) || 0, 'day') : fmtMinutes(Number(x.minutes) || 0)
const ST_CLS = { pending: 'bg-idle/15 text-idle', approved: 'bg-ok/15 text-ok', rejected: 'bg-off/15 text-off', cancelled: 'bg-surface-2 text-fg-3' }
const StatusTag = ({ s }) => <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${ST_CLS[s] || ST_CLS.cancelled}`}>{STATUS[s]?.label || s}</span>

function MyLeave({ year, setYear, summary, rows, loading, canApply, onApply, onWithdraw }) {
  const [fType, setFType] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [open, setOpen] = useState(null)
  const today = todayISO()
  const quota = summary?.quota || 0
  const left = summary ? summary.remaining : 0
  const R = 2 * Math.PI * 66
  const upcoming = rows.filter(x => ['pending', 'approved'].includes(x.status) && day10(x.to_date || x.from_date) >= today)
    .sort((a, b) => day10(a.from_date).localeCompare(day10(b.from_date)))
  const shown = rows.filter(x => (!fType || x.type === fType) && (!fStatus || x.status === fStatus))
    .sort((a, b) => day10(b.from_date).localeCompare(day10(a.from_date)))
  const pick = (opts, v, set) => (
    <div className="flex rounded-md border border-line bg-surface p-1 gap-0.5">
      {opts.map(([k, l]) => <button key={k} onClick={() => set(k)} aria-pressed={v === k}
        className={`px-3 py-1 rounded text-xs transition ${v === k ? 'bg-violet-tint text-violet-strong font-medium' : 'text-fg-2 hover:text-fg'}`}>{l}</button>)}
    </div>
  )
  const x = open && rows.find(r => r.id === open)

  return (
    <div>
      <PageHeader title="My leave & permission" sub="Your balance, your requests, and what’s coming up."
        actions={<>
          {canApply && <Button variant="primary" onClick={() => onApply('leave')}><CalendarPlus size={15} className="inline -mt-0.5 mr-1.5" />New request</Button>}
          <div className="flex items-center rounded-md border border-line bg-surface p-1">
            <button onClick={() => setYear(y => y - 1)} className="p-1.5 rounded text-fg-2 hover:bg-violet-tint" aria-label="Previous year"><ChevronLeft size={16} /></button>
            <span className="px-2 font-mono text-sm text-fg">{year}</span>
            <button onClick={() => setYear(y => y + 1)} className="p-1.5 rounded text-fg-2 hover:bg-violet-tint" aria-label="Next year"><ChevronRight size={16} /></button>
          </div>
        </>} />

      {!summary ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading your leave"><Skeleton className="h-[188px] rounded-lg" /><Skeleton className="h-56 rounded-lg" /></div>
      ) : (
        <div className="space-y-6">
          <Card className="p-7 grid gap-8 items-center lg:grid-cols-[auto_1fr_auto]">
            <div className="relative w-[148px] h-[148px]">
              <svg width="148" height="148" viewBox="0 0 148 148" className="-rotate-90" aria-hidden="true">
                <circle cx="74" cy="74" r="66" fill="none" stroke="var(--color-surface-2)" strokeWidth="8" />
                <circle cx="74" cy="74" r="66" fill="none" stroke="var(--color-violet)" strokeWidth="8" strokeLinecap="round"
                  strokeDasharray={R} strokeDashoffset={R * (1 - (quota ? Math.max(0, left) / quota : 0))} className="transition-all duration-1000" />
              </svg>
              <div className="absolute inset-0 grid place-content-center text-center">
                <b className="font-mono font-extralight text-[36px] text-fg leading-none">{left}</b><span className="micro mt-1.5">Days left</span>
              </div>
            </div>
            <div>
              <h2 className="font-display font-light text-[26px] text-fg">{left} of {quota} leave days left in {year}</h2>
              <p className="text-fg-2 mt-1.5 mb-4">You’ve taken <b className="text-fg font-medium">{plural(summary.approved, 'day')}</b>{summary.pending ? <> · <b className="text-fg font-medium">{summary.pending}</b> more waiting for approval</> : null}.</p>
              <div className="grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
                {summary.types.map(t => { const lo = t.remaining <= 1; return (
                  <div key={t.id} className="rounded-xl bg-surface-2 px-3.5 py-3">
                    <span className="text-xs text-fg-2">{t.name}</span>
                    <b className={`block font-mono font-light text-xl mt-0.5 ${lo ? 'text-idle' : 'text-fg'}`}>{t.remaining}<small className="font-sans text-xs text-fg-3"> of {t.quota} left</small></b>
                    <div className="h-1 rounded bg-fg-3/20 mt-2 overflow-hidden"><i className={`block h-full rounded ${lo ? 'bg-idle' : 'bg-violet'}`} style={{ width: `${t.quota ? Math.max(0, t.remaining) / t.quota * 100 : 0}%` }} /></div>
                  </div>) })}
              </div>
            </div>
            <div className="flex lg:flex-col flex-wrap gap-x-8 gap-y-3.5 min-w-[200px]">
              {[['Pending', summary.requests.pending, 'bg-idle'], ['Approved', summary.requests.approved, 'bg-ok'], ['Declined', summary.requests.declined, 'bg-off'],
                ['Permission this month', summary.permissionMinutesThisMonth ? fmtMinutes(summary.permissionMinutesThisMonth) : '0 h', 'bg-brk']].map(([l, v, c]) => (
                <div key={l} className="flex justify-between items-baseline gap-4 text-sm text-fg-2">
                  <span className="inline-flex items-center gap-2"><i className={`w-[7px] h-[7px] rounded-full ${c}`} />{l}</span>
                  <b className="font-mono font-light text-xl text-fg">{v}</b>
                </div>))}
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[1fr_1.35fr]">
            <Card className="p-7">
              <div className="flex justify-between items-center mb-3"><h3 className="font-display font-light text-[18px] text-fg">Coming up</h3>{upcoming.length > 0 && <span className="text-xs text-fg-3">{upcoming.length} planned</span>}</div>
              {upcoming.length ? upcoming.map((u, i) => { const d = new Date(`${day10(u.from_date)}T00:00:00`); return (
                <button key={u.id} onClick={() => setOpen(u.id)} className={`w-full text-left flex items-center gap-3.5 py-3 ${i ? 'border-t border-line' : ''}`}>
                  <span className="w-[52px] h-14 rounded-xl bg-violet-tint grid place-content-center text-center shrink-0">
                    <small className="micro text-violet-strong">{MONTHS[d.getMonth()]}</small><b className="font-display font-light text-[22px] text-fg leading-none">{d.getDate()}</b>
                  </span>
                  <span className="flex-1 min-w-0"><span className="block text-sm text-fg">{typeOf(u)} · {durOf(u)}</span>
                    <span className="block text-xs text-fg-3 truncate">{whenOf(u)}</span></span>
                  <StatusTag s={u.status} />
                </button>) })
                : <p className="text-sm text-fg-3 py-3">Nothing planned. When you apply, it shows here.</p>}
            </Card>
            <Card className="p-7">
              <div className="flex justify-between items-center"><h3 className="font-display font-light text-[18px] text-fg">Your year at a glance</h3><span className="text-xs text-fg-3">Leave days and permissions by month</span></div>
              <div className="grid grid-cols-12 gap-2 h-[150px] mt-3">
                {MONTHS.map((m, i) => {
                  const inM = rows.filter(r => Number(day10(r.from_date).slice(5, 7)) === i + 1 && ['pending', 'approved'].includes(r.status))
                  const now = Number(today.slice(0, 4)) === year && Number(today.slice(5, 7)) === i + 1
                  return (
                    <div key={m} className="flex flex-col items-center gap-1.5 h-full">
                      <div className="w-full max-w-[26px] flex-1 flex flex-col-reverse gap-0.5 overflow-hidden">
                        {inM.filter(r => r.type !== 'wfh').flatMap(r => r.type === 'leave'
                          ? Array.from({ length: Math.min(Number(r.days) || 1, 10) }, (_, k) => <i key={`${r.id}-${k}`} title={`${r.leave_type_name || 'Leave'} · ${whenOf(r)}`}
                              className={`block h-3 rounded ${r.status === 'pending' ? 'border border-violet bg-violet/25' : 'bg-violet'}`} />)
                          : [<i key={r.id} title={`Permission · ${whenOf(r)}`} className={`block h-1.5 rounded ${r.status === 'pending' ? 'border border-brk bg-brk/25' : 'bg-brk'}`} />])}
                      </div>
                      <span className={`text-[10px] ${now ? 'text-violet-strong font-semibold' : 'text-fg-3'}`}>{m}</span>
                    </div>)
                })}
              </div>
              <div className="flex flex-wrap gap-4 mt-3 text-[11px] text-fg-3">
                <span className="inline-flex items-center gap-2"><i className="w-2.5 h-2.5 rounded bg-violet" />Leave day</span>
                <span className="inline-flex items-center gap-2"><i className="w-2.5 h-2.5 rounded border border-violet bg-violet/25" />Waiting for approval</span>
                <span className="inline-flex items-center gap-2"><i className="w-2.5 h-2.5 rounded bg-brk" />Permission</span>
              </div>
            </Card>
          </div>

          <Card className="p-0 overflow-hidden">
            <div className="flex flex-wrap justify-between items-center gap-3 px-7 py-4">
              <h3 className="font-display font-light text-[18px] text-fg">My requests</h3>
              <div className="flex flex-wrap gap-2">
                {pick([['', 'All'], ['leave', 'Leave'], ['permission', 'Permission'], ['wfh', 'Work from home']], fType, setFType)}
                {pick([['', 'Any status'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Declined']], fStatus, setFStatus)}
              </div>
            </div>
            {loading ? <div className="px-7 pb-6 space-y-2"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
              : !shown.length ? <p className="px-7 py-8 border-t border-line text-center text-sm text-fg-3">No requests{fType || fStatus ? ' match these filters' : ` in ${year}`}.{!fType && !fStatus && canApply ? ' Use Apply leave or Ask for permission above.' : ''}</p>
              : <>
                <div className="hidden lg:grid grid-cols-[110px_1.5fr_1.2fr_.8fr_110px] gap-4 px-7 py-2.5 border-t border-line micro"><span>Type</span><span>When</span><span>Reason</span><span>Duration</span><span>Status</span></div>
                {shown.map(q => (
                  <button key={q.id} onClick={() => setOpen(q.id)} className="w-full text-left grid grid-cols-2 lg:grid-cols-[110px_1.5fr_1.2fr_.8fr_110px] gap-x-4 gap-y-1 items-center px-7 py-3 border-t border-line text-sm hover:bg-surface-2">
                    <span className="inline-flex items-center gap-2 text-xs text-fg-2"><i className={`w-2 h-2 rounded-full ${q.type === 'leave' ? 'bg-violet' : q.type === 'wfh' ? 'bg-ok' : 'bg-brk'}`} />{q.type === 'leave' ? 'Leave' : typeOf(q)}</span>
                    <span className="min-w-0"><b className="block font-medium text-fg">{whenOf(q)}</b><small className="block text-xs text-fg-3">{q.type === 'permission' ? 'A few hours away' : typeOf(q)}</small></span>
                    <span className="hidden lg:block text-xs text-fg-2 truncate">{q.subject}</span>
                    <span className="font-mono text-fg">{durOf(q)}</span>
                    <span><StatusTag s={q.status} /></span>
                  </button>))}
              </>}
          </Card>
        </div>
      )}

      <Drawer open={!!x} onClose={() => setOpen(null)} title={x ? typeOf(x) : ''} sub={x ? whenOf(x) : ''}>
        {x && <div>
          <StatusTag s={x.status} />
          <dl className="grid grid-cols-[120px_1fr] gap-x-4 gap-y-2.5 text-sm my-5">
            <dt className="text-fg-3">Duration</dt><dd className="text-fg font-medium">{durOf(x)}</dd>
            <dt className="text-fg-3">Subject</dt><dd className="text-fg">{x.subject}</dd>
            {x.type === 'leave' && x.balance_after != null && <><dt className="text-fg-3">Balance after</dt><dd className="text-fg">{x.balance_after} of {x.balance_of ?? '—'} left</dd></>}
          </dl>
          {x.reason && <div className="rounded-lg bg-surface-2 px-4 py-3 text-sm text-fg-2 whitespace-pre-line mb-5">{x.reason}</div>}
          {x.status === 'rejected' && x.decision_note && <div className="rounded-lg bg-off/10 px-4 py-3 text-sm text-fg-2 mb-5"><b className="block text-off font-medium">Why it was declined</b>{x.decision_note}</div>}
          <div className="micro mb-2.5">History</div>
          <ol className="border-l-2 border-line ml-1.5 pl-5 space-y-4 text-sm">
            <li className="relative"><i className="absolute -left-[27px] top-1 w-2.5 h-2.5 rounded-full bg-violet" />You applied<small className="block text-xs text-fg-3">{fmtDate(x.created_at)}</small></li>
            {x.status === 'pending'
              ? <li className="relative"><i className="absolute -left-[27px] top-1 w-2.5 h-2.5 rounded-full bg-idle" />Waiting for approval</li>
              : <li className="relative"><i className={`absolute -left-[27px] top-1 w-2.5 h-2.5 rounded-full ${x.status === 'approved' ? 'bg-ok' : x.status === 'rejected' ? 'bg-off' : 'bg-fg-3'}`} />
                  {STATUS[x.status]?.label}{x.decided_by_name ? ` by ${x.decided_by_name}` : ''}{x.decided_at && <small className="block text-xs text-fg-3">{fmtDate(x.decided_at)}</small>}</li>}
          </ol>
          {x.status === 'pending' && (
            <div className="mt-6">
              <Button variant="danger" onClick={() => { setOpen(null); onWithdraw(x) }}>Withdraw request</Button>
              {x.type === 'leave' && <p className="text-xs text-fg-3 mt-2">Nothing has been taken from your balance yet.</p>}
            </div>)}
        </div>}
      </Drawer>
    </div>
  )
}

/* ---------- Apply: one dialog, two tabs (Leave / Permission) ---------- */

// The tab switcher shared by both apply forms. Switching flips the parent's `applying`
// state, so the two forms read as one dialog with two tabs.
function ApplyTabs({ active, onTab }) {
  return (
    <div className="flex rounded-md border border-line bg-surface-2 p-1 gap-0.5" role="tablist">
      {[['leave', 'Apply leave', CalendarPlus], ['permission', 'Ask for permission', Clock], ['wfh', 'Work from home', House]].map(([v, l, Ic]) => (
        <button key={v} type="button" role="tab" aria-selected={active === v} onClick={() => active !== v && onTab(v)}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-sm transition ${active === v ? 'bg-surface text-violet-strong font-medium shadow-sm' : 'text-fg-2 hover:text-fg'}`}>
          <Ic size={15} />{l}
        </button>))}
    </div>
  )
}

// One dialog, two tabs. The Modal (and its backdrop + open animation) stays mounted
// across tab switches; only the form body inside is swapped, so there is no blink.
function ApplyDialog({ tab, onTab, summary, onClose, onSaved }) {
  const sub = tab === 'leave' ? 'Weekends and holidays inside the dates are not counted.' : tab === 'wfh' ? 'Whole working days from home. Nothing is taken from your leave.' : 'A few hours away on a working day.'
  return (
    <Modal title="New request" sub={sub} onClose={onClose} size="max-w-xl">
      <div className="px-5 pt-4"><ApplyTabs active={tab} onTab={onTab} /></div>
      {tab === 'leave'
        ? <ApplyLeave summary={summary} onClose={onClose} onSaved={onSaved} />
        : tab === 'wfh' ? <ApplyWfh onClose={onClose} onSaved={onSaved} />
        : <ApplyPermission onClose={onClose} onSaved={onSaved} />}
    </Modal>
  )
}

// Name and role for the letter's sign-off. The Reason box starts empty: the person types first, AI writes after.
const useLetterTemplate = () => useSignature()

function ApplyLeave({ summary, onClose, onSaved }) {
  const types = (summary?.types || []).filter(t => t.quota > 0 || t.used > 0)
  const [f, setF] = useState({ leave_type_id: types.length === 1 ? String(types[0].id) : '', from_date: '', to_date: '', subject: '', reason: '' })
  const picked = types.find(t => String(t.id) === String(f.leave_type_id))
  const [errors, setErrors] = useState({})
  const [preview, setPreview] = useState(null) // { days, weekends, holidays, used, quota, remaining, remainingAfter } | { error }
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }
  const sig = useLetterTemplate()
  const year = new Date().getFullYear()

  // Ask the server how many working days the range uses and what balance remains.
  useEffect(() => {
    if (!f.leave_type_id || !f.from_date || !f.to_date) { setPreview(null); return }
    const id = ++seq.current
    setChecking(true)
    const t = setTimeout(() => {
      api('/leaves/preview', { method: 'POST', body: { from_date: f.from_date, to_date: f.to_date, leave_type_id: Number(f.leave_type_id) } })
        .then(p => { if (id === seq.current) setPreview(p) })
        .catch(e => { if (id === seq.current) setPreview({ error: e.message }) })
        .finally(() => { if (id === seq.current) setChecking(false) })
    }, 200)
    return () => clearTimeout(t)
  }, [f.leave_type_id, f.from_date, f.to_date])

  const over = preview && !preview.error && preview.remainingAfter < 0

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.leave_type_id) errs.leave_type_id = 'Pick a leave type.'
    if (!f.from_date) errs.from_date = 'Pick the first day of leave.'
    else if (f.from_date < todayISO()) errs.from_date = 'Leave cannot start in the past. Pick today or later.'
    if (!f.to_date) errs.to_date = 'Pick the last day of leave.'
    else if (f.from_date && f.to_date < f.from_date) errs.to_date = 'Must be the same as or after the "from" date.'
    if (!letterBody(f.reason)) errs.reason = 'Type your reason.'
    if (Object.keys(errs).length) { setErrors(errs); return }
    if (preview?.error || over) { toast.error(preview?.error || 'Not enough leave balance.'); return }
    setBusy(true)
    try {
      const out = await api('/leaves', { method: 'POST', body: { type: 'leave', ...f, subject: f.subject.trim() || `${picked?.name || 'Leave'} request for ${f.from_date === f.to_date ? fmtDate(f.from_date) : `${fmtDate(f.from_date)} to ${fmtDate(f.to_date)}`}`, reason: asLetter(f.reason, sig), leave_type_id: Number(f.leave_type_id) } })
      toast.success(`${picked?.name || 'Leave'} applied for ${plural(out.days, 'day')}. ${out.remaining} of ${out.quota} days left this year.${out.adminsMailed ? ' Sent to the admin for approval.' : ''}`)
      onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
      <form onSubmit={submit} noValidate className="flex flex-col max-h-[72vh]">
        <div className="px-5 pt-3 pb-5 space-y-4 overflow-y-auto">
          <LetterReason label="Reason" req kind="leave" sig={sig} value={f.reason} error={errors.reason} onChange={v => set('reason', v)} onSubject={v => set('subject', v)}
            onFacts={o => { if (o.leave_type_id && types.some(t => t.id === o.leave_type_id)) set('leave_type_id', String(o.leave_type_id)); if (o.from_date) { set('from_date', o.from_date); set('to_date', o.to_date || o.from_date) } else toast.info('No valid dates in your note. Pick the dates below.') }}
            details={[picked?.name, f.from_date && `from ${fmtDate(f.from_date)}`, f.to_date && `to ${fmtDate(f.to_date)}`, preview?.days && `${plural(preview.days, 'working day')}`].filter(Boolean).join(', ')} />
          {summary && (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
              <CalendarOff size={17} className="text-indigo-600 shrink-0" />
              <span className="text-slate-600">You have taken <b className="text-slate-800">{plural(summary.used, 'day')}</b> this year. <b className="text-slate-800">{summary.remaining} of {summary.quota}</b> left.</span>
            </div>
          )}
          <Dropdown label="Leave Type" required value={f.leave_type_id} error={errors.leave_type_id} placeholder={types.length ? 'Select a leave type' : 'No leave types set up yet'}
            onChange={v => { set('leave_type_id', v) }}
            options={types.map(t => ({ value: String(t.id), label: `${t.name} · ${t.remaining} of ${t.quota} left` }))} />
          {picked && (
            <div className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${picked.remaining <= 0 ? 'border-red-200 bg-red-50' : 'border-indigo-200 bg-indigo-50'}`}>
              <span className={`text-2xl font-semibold tabular-nums ${picked.remaining <= 0 ? 'text-red-700' : 'text-indigo-700'}`}>{picked.remaining}</span>
              <span className="text-slate-600">of <b className="text-slate-800">{picked.quota}</b> {picked.name} days left this year{picked.pending ? <> ({picked.pending} awaiting approval)</> : null}.</span>
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <DatePicker label="From Date" req value={f.from_date} error={errors.from_date} min={todayISO()} maxYear={year + 1}
              onChange={v => { set('from_date', v); if (!f.to_date || f.to_date < v) set('to_date', v) }} />
            <DatePicker label="To Date" req value={f.to_date} error={errors.to_date} min={f.from_date || todayISO()} maxYear={year + 1}
              hint={f.from_date ? 'Same day as "from" for a one-day leave' : undefined} onChange={v => set('to_date', v)} />
          </div>

          {/* Live count + balance */}
          {(checking || preview) && (
            preview?.error ? (
              <div className="flex gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"><CircleAlert size={17} className="shrink-0 mt-0.5" />{preview.error}</div>
            ) : preview ? (
              <div className={`rounded-xl border px-3.5 py-3 text-sm ${over ? 'border-red-200 bg-red-50' : 'border-indigo-200 bg-indigo-50'}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className={`font-semibold ${over ? 'text-red-700' : 'text-indigo-700'}`}>{plural(preview.days, 'working day')}</span>
                  <span className="text-xs text-slate-500">
                    {[preview.weekends && plural(preview.weekends, 'weekend day'), ...preview.holidays.map(h => h.name)].filter(Boolean).join(', ') || 'No weekends or holidays in between'}
                    {(preview.weekends || preview.holidays.length) ? ' not counted' : ''}
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-white/70 overflow-hidden">
                  <div className={`h-full ${over ? 'bg-red-500' : 'bg-indigo-600'}`} style={{ width: `${Math.min(100, ((preview.used + preview.days) / preview.quota) * 100)}%` }} />
                </div>
                <p className={`mt-2 ${over ? 'text-red-700 font-medium' : 'text-slate-600'}`}>
                  {over
                    ? `Not enough ${preview.leave_type} balance: you have ${preview.remaining} of ${preview.quota} days left in ${preview.year}, and this leave needs ${preview.days}.`
                    : `After this leave you will have ${preview.remainingAfter} of ${preview.quota} ${preview.leave_type} days left in ${preview.year}.`}
                </p>
              </div>
            ) : <div className="text-sm text-slate-400 px-1">Counting working days…</div>
          )}

          <Input label="Email Subject" value={f.subject} error={errors.subject} onChange={e => set('subject', e.target.value)} placeholder="Optional. Write with AI fills it, or we add one from the dates." maxLength={160} />
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-200">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || checking || over || !!preview?.error}>{busy ? 'Applying…' : 'Apply leave'}</Button>
        </div>
      </form>
  )
}

/* ---------- Apply work from home ---------- */
// Whole working days, approved like leave; no balance and no limit.
function ApplyWfh({ onClose, onSaved }) {
  const [f, setF] = useState({ from_date: '', to_date: '', subject: '', reason: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }
  const sig = useLetterTemplate()
  const year = new Date().getFullYear()
  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.from_date) errs.from_date = 'Pick the first day.'
    else if (f.from_date < todayISO()) errs.from_date = 'Cannot start in the past. Pick today or later.'
    if (!f.to_date) errs.to_date = 'Pick the last day.'
    else if (f.from_date && f.to_date < f.from_date) errs.to_date = 'Must be the same as or after the "from" date.'
    if (!letterBody(f.reason)) errs.reason = 'Type your reason.'
    if (Object.keys(errs).length) { setErrors(errs); return }
    setBusy(true)
    try {
      const out = await api('/leaves', { method: 'POST', body: { type: 'wfh', ...f, subject: f.subject.trim() || `Work from home request for ${f.from_date === f.to_date ? fmtDate(f.from_date) : `${fmtDate(f.from_date)} to ${fmtDate(f.to_date)}`}`, reason: asLetter(f.reason, sig) } })
      toast.success(`Work from home requested for ${plural(out.days, 'working day')}.${out.adminsMailed ? ' Sent to the admin for approval.' : ''}`)
      onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col max-h-[72vh]">
      <div className="px-5 pt-3 pb-5 space-y-4 overflow-y-auto">
        <LetterReason label="Reason" req kind="wfh" sig={sig} value={f.reason} error={errors.reason} onChange={v => set('reason', v)} onSubject={v => set('subject', v)}
          onFacts={o => { if (o.from_date) { set('from_date', o.from_date); set('to_date', o.to_date || o.from_date) } else toast.info('No valid dates in your note. Pick the dates below.') }}
          details={[f.from_date && `from ${fmtDate(f.from_date)}`, f.to_date && `to ${fmtDate(f.to_date)}`].filter(Boolean).join(', ')} />
        <div className="grid sm:grid-cols-2 gap-4">
          <DatePicker label="From Date" req value={f.from_date} error={errors.from_date} min={todayISO()} maxYear={year + 1}
            onChange={v => { set('from_date', v); if (!f.to_date || f.to_date < v) set('to_date', v) }} />
          <DatePicker label="To Date" req value={f.to_date} error={errors.to_date} min={f.from_date || todayISO()} maxYear={year + 1}
            hint={f.from_date ? 'Same day as "from" for one day' : undefined} onChange={v => set('to_date', v)} />
        </div>
        <Input label="Email Subject" value={f.subject} onChange={e => set('subject', e.target.value)} placeholder="Optional. Write with AI fills it, or we add one from the dates." maxLength={160} />
      </div>
      <div className="flex justify-end gap-2 px-5 py-4 border-t border-line">
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Sending…' : 'Request work from home'}</Button>
      </div>
    </form>
  )
}

/* ---------- Apply permission ---------- */

function ApplyPermission({ onClose, onSaved }) {
  const [f, setF] = useState({ date: '', start_time: '', end_time: '', subject: '', reason: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }
  const sig = useLetterTemplate()
  const year = new Date().getFullYear()
  const minutes = f.start_time && f.end_time ? toMin(f.end_time) - toMin(f.start_time) : null
  const isToday = f.date === todayISO()
  // For today, nothing before the current time; for later dates, any time.
  const startMin = isToday ? nowHM() : undefined

  const pickDate = v => {
    set('date', v)
    // Moving the date to today makes an already-chosen earlier time invalid; clear it so it is picked again.
    if (v === todayISO() && f.start_time && f.start_time < nowHM()) { set('start_time', ''); set('end_time', '') }
  }

  const pickStart = v => {
    set('start_time', v)
    // Suggest one hour when the end is empty or no longer after the start.
    if (v && (!f.end_time || f.end_time <= v)) {
      const m = Math.min(toMin(v) + 60, 23 * 60 + 55)
      set('end_time', `${pad(Math.floor(m / 60))}:${pad(m % 60)}`)
    }
  }

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.date) errs.date = 'Pick the date.'
    else if (f.date < todayISO()) errs.date = 'Permission cannot be for a past date.'
    if (!f.start_time) errs.start_time = 'Pick the start time.'
    else if (isToday && f.start_time < nowHM()) errs.start_time = `That time has passed. Pick ${fmtTime(nowHM())} or later.`
    if (!f.end_time) errs.end_time = 'Pick the end time.'
    else if (f.start_time && minutes <= 0) errs.end_time = 'Must be after the "from" time.'
    if (!letterBody(f.reason)) errs.reason = 'Type your reason.'
    if (Object.keys(errs).length) { setErrors(errs); return }
    setBusy(true)
    try {
      const out = await api('/leaves', { method: 'POST', body: { type: 'permission', ...f, subject: f.subject.trim() || `Permission request for ${fmtDate(f.date)}, ${fmtTime(f.start_time)} to ${fmtTime(f.end_time)}`, reason: asLetter(f.reason, sig) } })
      toast.success(`Permission applied for ${fmtMinutes(minutes)} on ${fmtDate(f.date)}.${out.adminsMailed ? ' Sent to the admin for approval.' : ''}`)
      onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }

  return (
      <form onSubmit={submit} noValidate className="flex flex-col max-h-[72vh]">
        <div className="px-5 pt-3 pb-5 space-y-4 overflow-y-auto">
          <LetterReason label="Reason" req kind="permission" sig={sig} value={f.reason} error={errors.reason} onChange={v => set('reason', v)} onSubject={v => set('subject', v)}
            onFacts={o => { if (o.date) set('date', o.date); if (o.start_time) set('start_time', o.start_time); if (o.end_time) set('end_time', o.end_time); if (!o.date) toast.info('No valid date in your note. Pick the date and time below.') }}
            details={[f.date && `on ${fmtDate(f.date)}`, f.start_time && `from ${fmtTime(f.start_time)}`, f.end_time && `to ${fmtTime(f.end_time)}`].filter(Boolean).join(' ')} />
          <DatePicker label="Date" req value={f.date} error={errors.date} min={todayISO()} maxYear={year + 1} onChange={pickDate} />
          <div className="grid sm:grid-cols-2 gap-4">
            <TimeSelect label="From Time" req value={f.start_time} error={errors.start_time} onChange={pickStart} min={startMin}
              hint={isToday ? `Today: from ${fmtTime(nowHM())} onwards` : undefined} />
            <TimeSelect label="To Time" req value={f.end_time} error={errors.end_time} onChange={v => set('end_time', v)} min={f.start_time || startMin} />
          </div>
          {minutes > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
              <Clock size={16} className="shrink-0" />Away for <b>{fmtMinutes(minutes)}</b>{f.date && <> on {fmtDate(f.date)}</>}
            </div>
          )}
          <Input label="Email Subject" value={f.subject} error={errors.subject} onChange={e => set('subject', e.target.value)} placeholder="Optional. Write with AI fills it, or we add one from the dates." maxLength={160} />
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-200">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Applying…' : 'Apply permission'}</Button>
        </div>
      </form>
  )
}

/* ---------- Approve / reject ---------- */

function DecisionDialog({ x, status, onClose, onDone }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const approve = status === 'approved'
  const cancelling = status === 'cancelled'
  const verb = approve ? 'Approve' : cancelling ? 'Cancel' : 'Decline'
  const go = async () => {
    setBusy(true)
    try {
      const body = { note: note.trim() || undefined }
      if (cancelling) await api(`/leaves/${x.id}/cancel`, { method: 'POST', body })
      else await api(`/leaves/${x.id}/decision`, { method: 'POST', body: { status, ...body } })
      toast.success(`${x.user_name}'s ${x.type} ${approve ? 'approved' : cancelling ? 'cancelled' : 'rejected'}.`)
      onDone()
    } catch (e) { setBusy(false); toast.error(e.message) }
  }
  return (
    <Modal title={`${verb} ${x.type}?`} sub={`${x.user_name} · ${x.subject} · now ${STATUS[x.status].label.toLowerCase()}`} onClose={onClose} size="max-w-md">
      <div className="p-5 space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600">
          {x.type === 'leave'
            ? <>{fmtDate(x.from_date)}{x.to_date !== x.from_date && <> → {fmtDate(x.to_date)}</>} · <b className="text-slate-800">{plural(x.days, 'day')}</b></>
            : <>{fmtDate(x.from_date)} · {fmtTime(x.start_time)} – {fmtTime(x.end_time)} · <b className="text-slate-800">{fmtMinutes(x.minutes)}</b></>}
          <p className="mt-1 text-slate-500 whitespace-pre-line">{x.reason}</p>
        </div>
        <Textarea label={`Note to ${x.user_name.split(' ')[0]} (optional)`} rows={2} value={note} onChange={e => setNote(e.target.value)} maxLength={255}
          placeholder={approve ? 'e.g. Enjoy your time off' : cancelling ? 'e.g. Plans changed, cancelled on request' : 'e.g. Release week, please pick other dates'} />
        {cancelling && x.type === 'leave' && <p className="text-sm text-slate-500">{plural(x.days, 'day')} will go back to {x.user_name.split(' ')[0]}'s balance.</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Keep as is</Button>
          <Button type="button" variant={approve ? 'success' : 'danger'} onClick={go} disabled={busy}>{busy ? 'Saving…' : cancelling ? `Cancel ${x.type}` : verb}</Button>
        </div>
      </div>
    </Modal>
  )
}

/* ---------- Leave types (configuration, edit access) ---------- */

function LeaveTypes({ onClose, onChanged }) {
  const [rows, setRows] = useState(null)
  const [f, setF] = useState({ id: null, name: '', days_per_year: '', status: 'active' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const load = () => api('/leaves/types?all=1').then(d => setRows(d.types)).catch(e => toast.error(e.message))
  useEffect(() => { load() }, [])
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }
  const total = (rows || []).filter(t => t.status === 'active').reduce((n, t) => n + Number(t.days_per_year), 0)
  const reset = () => { setF({ id: null, name: '', days_per_year: '', status: 'active' }); setErrors({}) }

  const save = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.name.trim()) errs.name = 'Name is required.'
    if (String(f.days_per_year).trim() === '') errs.days_per_year = 'Enter the days per year.'
    else if (!/^\d+$/.test(String(f.days_per_year)) || Number(f.days_per_year) > 366) errs.days_per_year = 'Use a whole number from 0 to 366.'
    if (Object.keys(errs).length) { setErrors(errs); return }
    setBusy(true)
    const body = { name: f.name.trim(), days_per_year: Number(f.days_per_year), status: f.status }
    try {
      if (f.id) await api(`/leaves/types/${f.id}`, { method: 'PUT', body })
      else await api('/leaves/types', { method: 'POST', body })
      toast.success(`${body.name} saved.`); reset(); load(); onChanged()
    } catch (x) { toast.error(x.message) } finally { setBusy(false) }
  }
  const remove = async t => {
    try { await api(`/leaves/types/${t.id}`, { method: 'DELETE' }); toast.success(`${t.name} removed.`); load(); onChanged() }
    catch (x) { toast.error(x.message) }
  }

  return (
    <Modal title="Leave types" sub={`Days each person gets per year. Total: ${total} days.`} onClose={onClose} size="max-w-lg">
      <div className="p-5 space-y-4">
        <div className="rounded-xl border border-slate-200 divide-y divide-slate-200">
          {rows === null ? <div className="p-4 text-center text-slate-400 text-sm">Loading…</div>
            : !rows.length ? <div className="p-4 text-center text-slate-400 text-sm">No leave types yet. Add the first one below.</div>
            : rows.map(t => (
              <div key={t.id} className={`flex items-center gap-3 px-3.5 py-2.5 ${t.status !== 'active' ? 'opacity-60' : ''}`}>
                <span className="font-medium text-slate-800 flex-1 truncate">{t.name}</span>
                {t.status !== 'active' && <Pill tone="neutral">Inactive</Pill>}
                <span className="text-sm tabular-nums text-slate-700"><b>{t.days_per_year}</b> days</span>
                <button type="button" onClick={() => { setF({ id: t.id, name: t.name, days_per_year: String(t.days_per_year), status: t.status }); setErrors({}) }} className="text-slate-400 hover:text-indigo-600 p-1" title="Edit"><Pencil size={15} /></button>
                <button type="button" onClick={() => remove(t)} className="text-slate-400 hover:text-red-600 p-1" title="Delete"><Trash2 size={15} /></button>
              </div>
            ))}
        </div>

        <form onSubmit={save} noValidate className="rounded-xl border border-slate-200 p-3.5 space-y-3">
          <div className="text-sm font-semibold text-slate-800">{f.id ? 'Edit leave type' : 'Add leave type'}</div>
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <Input label="Name" req value={f.name} error={errors.name} onChange={e => set('name', e.target.value)} maxLength={80} placeholder="e.g. Casual Leave" />
            <Input label="Days / Year" req inputMode="numeric" value={f.days_per_year} error={errors.days_per_year} onChange={e => set('days_per_year', e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="12" />
          </div>
          {f.id && <Dropdown label="Status" value={f.status} onChange={v => set('status', v)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive (hidden when applying)' }]} />}
          <div className="flex justify-end gap-2">
            {f.id && <Button type="button" variant="ghost" onClick={reset}>Cancel edit</Button>}
            <Button type="submit" variant="primary" disabled={busy}><Plus size={15} className="inline -mt-0.5 mr-1" />{busy ? 'Saving…' : f.id ? 'Save' : 'Add'}</Button>
          </div>
        </form>
      </div>
    </Modal>
  )
}

/* ---------- Leave managers / admin: the team view ----------
   Order of the page = order of the job: decide what's waiting, see who's on leave, look anything up. */
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return isoOf(d) }
const WDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const dShort = s => { const d = new Date(s + 'T00:00:00'); return `${d.getDate()} ${MONTHS[d.getMonth()]}` }
const PERIODS = [['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']]
const PER_LABEL = { today: 'today', week: 'this week', month: 'this month', year: 'this year' }
const startOf = x => day10(x.from_date)
const endOf = x => day10(x.to_date || x.from_date)
const live = x => x.status === 'pending' || x.status === 'approved'

function TeamLeave({ user, year, setYear, reloadKey, onDecide, extra }) {
  const [rows, setRows] = useState(null)
  const [hol, setHol] = useState({})
  const [per, setPer] = useState('week')
  const [open, setOpen] = useState(null)
  const [q, setQ] = useState(''), [fType, setFType] = useState(''), [fStatus, setFStatus] = useState(''), [fMonth, setFMonth] = useState(''), [page, setPage] = useState(0)
  const today = todayISO()
  const shownYear = useRef(year)
  useEffect(() => {
    if (shownYear.current !== year) { shownYear.current = year; setRows(null) } // new year: loader. Same year after a decision: keep the page, swap quietly.
    api(`/leaves?scope=team&year=${year}`).then(d => setRows(d.requests)).catch(e => { toast.error(e.message); setRows([]) })
    api(`/holidays?year=${year}`).then(d => setHol(Object.fromEntries(d.holidays.filter(h => h.status === 'active').map(h => [day10(h.holiday_date), h.name])))).catch(() => {})
  }, [year, reloadKey])

  const R = rows || []
  const pending = R.filter(x => x.status === 'pending' && !x.mine).sort((a, b) => startOf(a).localeCompare(startOf(b)))
  // Period the cards and calendar look at. "Today" etc. are about the real today, inside the chosen year.
  const anchor = String(year) === today.slice(0, 4) ? today : `${year}-01-01`
  const days = (() => {
    if (per === 'today') return [anchor]
    if (per === 'week') { const s = addDays(anchor, -((new Date(anchor + 'T00:00:00').getDay() + 6) % 7)); return [...Array(7)].map((_, i) => addDays(s, i)) }
    if (per === 'month') { const s = anchor.slice(0, 8) + '01', n = new Date(+anchor.slice(0, 4), +anchor.slice(5, 7), 0).getDate(); return [...Array(n)].map((_, i) => addDays(s, i)) }
    return [`${year}-01-01`, `${year}-12-31`]
  })()
  const d0 = days[0], d1 = days[days.length - 1]
  const inRange = (x, a, b) => startOf(x) <= b && endOf(x) >= a
  const onToday = R.filter(x => x.status === 'approved' && inRange(x, today, today))
  const onPer = [...new Set(R.filter(x => x.status === 'approved' && inRange(x, d0, d1)).map(x => x.user_id))]
  const apPer = R.filter(x => x.status === 'approved' && inRange(x, d0, d1))
  const overlaps = x => R.filter(o => o.id !== x.id && o.user_id !== x.user_id && live(o) && inRange(o, startOf(x), endOf(x)))
  const first = n => String(n || '').split(' ')[0]
  const hr = new Date().getHours()
  const kpis = [
    ['Waiting for you', pending.length, pending.length ? `oldest applied ${dShort(day10(pending.map(x => day10(x.created_at)).sort()[0]))}` : 'All clear', 'idle', 'pending'],
    ['On leave today', onToday.length, onToday.map(x => x.user_name).join(', ') || 'Everyone is working today', 'violet', null],
    [`On leave ${PER_LABEL[per]}`, onPer.length, per === 'today' ? dShort(d0) : `${dShort(d0)} – ${dShort(d1)}`, 'brk', null],
    [`Approved ${PER_LABEL[per]}`, apPer.length, `${plural(apPer.filter(x => x.type === 'leave').reduce((a, x) => a + Number(x.days || 0), 0), 'leave day')} · ${fmtMinutes(apPer.filter(x => x.type === 'permission').reduce((a, x) => a + Number(x.minutes || 0), 0))} permission`, 'ok', 'approved'],
  ]
  const DOT = { idle: 'bg-idle', violet: 'bg-violet', brk: 'bg-brk', ok: 'bg-ok' }
  const BAR = { idle: 'after:bg-idle', violet: 'after:bg-violet', brk: 'after:bg-brk', ok: 'after:bg-ok' }

  // list
  const months = [...new Set(R.map(x => startOf(x).slice(0, 7)))].sort().reverse()
  const listed = R.filter(x => (!fType || x.type === fType) && (!fStatus || x.status === fStatus) && (!fMonth || startOf(x).slice(0, 7) === fMonth) && (!q || String(x.user_name).toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (b.status === 'pending') - (a.status === 'pending') || startOf(b).localeCompare(startOf(a)))
  const PER_PAGE = 10, pages = Math.max(1, Math.ceil(listed.length / PER_PAGE)), pg = Math.min(page, pages - 1)
  const setF = fn => v => { fn(v); setPage(0) }

  const x = open && R.find(r => r.id === open)
  const people = [...new Map(R.filter(r => live(r) && inRange(r, d0, d1)).map(r => [r.user_id, r.user_name])).entries()]
  const cellOf = (u, s) => R.find(r => r.user_id === u && r.type !== 'wfh' && live(r) && inRange(r, s, s))
  const isWe = s => [0, 6].includes(new Date(s + 'T00:00:00').getDay())
  const dense = per === 'month'

  const Seg = ({ value, set, opts, small }) => (
    <div className="flex rounded-md border border-line bg-surface p-1 gap-0.5">
      {opts.map(([v, l]) => <button key={v} onClick={() => set(v)} aria-pressed={value === v}
        className={`${small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'} rounded transition ${value === v ? 'bg-violet-tint text-violet-strong font-medium' : 'text-fg-2 hover:text-fg'}`}>{l}</button>)}
    </div>)

  return (
    <div>
      <PageHeader title="Team leave & permission" sub="Decide what’s waiting, see who’s on leave, look up any request."
        actions={<>
          <Seg value={per} set={setPer} opts={PERIODS} />
          <div className="flex items-center rounded-md border border-line bg-surface p-1">
            <button onClick={() => setYear(year - 1)} className="p-1 text-fg-3 hover:text-fg" aria-label="Previous year"><ChevronLeft size={16} /></button>
            <span className="px-2 font-mono text-sm">{year}</span>
            <button onClick={() => setYear(year + 1)} disabled={year >= new Date().getFullYear() + 1} className="p-1 text-fg-3 hover:text-fg disabled:opacity-30" aria-label="Next year"><ChevronRight size={16} /></button>
          </div>
          {extra}
        </>} />

      {/* Greeting banner */}
      <div className="relative overflow-hidden rounded-xl border border-line bg-surface mb-5 px-7 py-6 flex flex-wrap items-center justify-between gap-5"
        style={{ backgroundImage: 'radial-gradient(600px 220px at 100% 0%, color-mix(in srgb, var(--color-violet) 22%, transparent), transparent)' }}>
        <div>
          <h2 className="font-display font-light text-2xl">{hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'}, {first(user?.name)}</h2>
          <p className="text-fg-2 mt-1">{rows === null ? 'Loading requests…' : pending.length ? `${plural(pending.length, 'request')} waiting for your decision.` : 'You’re all caught up.'}</p>
          <div className="flex flex-wrap gap-2 mt-3 text-xs">
            {[`${onToday.length} on leave today`, `${onPer.length} on leave ${PER_LABEL[per]}`, fmtDate(today)].map(t => <span key={t} className="rounded-full border border-line bg-surface-2 px-3 py-1 text-fg-2">{t}</span>)}
          </div>
        </div>
        {pending.length > 0 && <Button variant="primary" onClick={() => document.getElementById('team-inbox')?.scrollIntoView({ behavior: 'smooth' })}>Review requests</Button>}
      </div>

      {/* Numbers */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map(([l, v, s, c, f]) => (
          <button key={l} type="button" disabled={!f} onClick={() => { setFStatus(f); setPage(0); document.getElementById('team-list')?.scrollIntoView({ behavior: 'smooth' }) }}
            className={`text-left relative overflow-hidden rounded-xl border border-line bg-surface shadow-card px-5 py-4 transition after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:opacity-80 ${BAR[c]} ${f ? 'hover:border-violet hover:-translate-y-0.5' : 'cursor-default'}`}>
            <span className="micro flex items-center gap-2"><span className={`w-2 h-2 rounded-full ${DOT[c]}`} />{l}</span>
            <b className="block font-mono font-extralight text-[34px] leading-none mt-3 mb-2">{rows === null ? '–' : v}</b>
            <small className="block text-xs text-fg-3 truncate">{rows === null ? ' ' : s}</small>
          </button>))}
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mt-5 items-start">
        {/* Waiting for you */}
        <Card id="team-inbox" className="p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4"><h3 className="font-display text-lg">Waiting for you</h3><span className="text-xs text-fg-3">{pending.length ? `${pending.length} to decide` : ''}</span></div>
          {rows === null ? <Skeleton className="h-40" /> : !pending.length
            ? <div className="flex-1 grid place-items-center text-center text-fg-3 py-8"><div><b className="block font-display font-light text-xl text-fg mb-1">All clear</b>Nothing is waiting for your decision.</div></div>
            : <div className="-mx-3">{pending.map(p => {
              const ov = overlaps(p), after = p.balance_after, of = p.balance_of, now = after != null ? after + Number(p.days) : null
              return (
                <div key={p.id} className="grid grid-cols-[36px_1fr_auto] gap-3.5 items-start rounded-lg px-3 py-4 hover:bg-surface-2 border-t border-line first:border-t-0">
                  <Avatar photo={p.photo} name={p.user_name} size={36} />
                  <div className="min-w-0">
                    <div className="font-medium">{p.user_name} <span className="font-normal text-fg-3">· {typeOf(p)}</span></div>
                    <div className="text-xs text-fg-3 mt-0.5">{whenOf(p)} · {durOf(p)} · applied {fmtDate(p.created_at)}</div>
                    {p.type === 'leave' && of > 0 && (
                      <div className="flex h-1.5 max-w-[260px] rounded-full bg-surface-2 overflow-hidden mt-2.5" title="Used, then this request">
                        <i style={{ width: `${Math.max(0, (of - now) / of * 100)}%` }} className="bg-violet" />
                        <i style={{ width: `${Math.min(100, Number(p.days) / of * 100)}%` }} className="bg-idle/70" />
                      </div>)}
                    <button onClick={() => setOpen(p.id)} className="text-sm text-fg-2 hover:text-fg mt-2 text-left">“{p.subject}” <span className="text-violet text-xs font-medium">Read letter →</span></button>
                    <div className="flex flex-wrap gap-1.5 mt-2 text-[11px] font-medium">
                      {p.type === 'leave' && now != null
                        ? <span className={`rounded-full px-2 py-0.5 ${after < 0 ? 'bg-idle/15 text-idle' : 'bg-violet-tint text-violet-strong'}`}>{now} {first(p.leave_type_name)} left → {after} after</span>
                        : <span className="rounded-full px-2 py-0.5 bg-brk/15 text-brk">Permission</span>}
                      {ov.length ? <span className="rounded-full px-2 py-0.5 bg-idle/15 text-idle">Also on leave: {[...new Set(ov.map(o => o.user_name))].join(', ')}</span>
                        : <span className="rounded-full px-2 py-0.5 bg-surface-2 text-fg-2">No one else on leave</span>}
                    </div>
                  </div>
                  <div className="flex gap-2 items-center">
                    <Button variant="ghost" onClick={() => onDecide(p, 'rejected')} className="!text-off">Decline</Button>
                    <Button variant="primary" onClick={() => onDecide(p, 'approved')}>Approve</Button>
                  </div>
                </div>)
            })}</div>}
        </Card>

        {/* Leave calendar */}
        <Card className="p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4"><h3 className="font-display text-lg">Leave calendar</h3>
            <span className="text-xs text-fg-3">{per === 'year' ? year : per === 'month' ? `${MONTHS[+d0.slice(5, 7) - 1]} ${year}` : per === 'today' ? fmtDate(d0) : `${dShort(d0)} – ${dShort(d1)}`}</span></div>
          {rows === null ? <Skeleton className="h-40" /> : per === 'year' ? (() => {
            const ps = [...new Map(R.filter(r => r.type === 'leave' && live(r)).map(r => [r.user_id, r.user_name])).entries()]
            if (!ps.length) return <p className="text-fg-3 py-6">No leave booked in {year}.</p>
            return <div className="grid gap-1 items-center text-[11px]" style={{ gridTemplateColumns: '118px repeat(12,minmax(0,1fr))' }}>
              <div />{MONTHS.map((m, i) => <div key={m} className={`text-center pb-1 ${String(year) === today.slice(0, 4) && i === +today.slice(5, 7) - 1 ? 'text-violet-strong font-medium' : 'text-fg-3'}`}>{m}</div>)}
              {ps.map(([u, n]) => [<div key={u} className="truncate text-xs text-fg-2 pr-2">{n}</div>, ...MONTHS.map((m, i) => {
                const k = `${year}-${pad(i + 1)}`, d = R.filter(r => r.user_id === u && r.type === 'leave' && live(r) && startOf(r).slice(0, 7) === k).reduce((a, r) => a + Number(r.days || 0), 0)
                return <div key={u + m} title={d ? `${n}, ${m}: ${plural(d, 'day')}` : undefined} className="h-[30px] rounded-md grid place-items-center text-xs font-medium"
                  style={{ background: d ? `color-mix(in srgb, var(--color-violet) ${Math.min(25 + d * 20, 100)}%, transparent)` : 'var(--color-surface-2)' }}>{d || ''}</div>
              })])}
              <div className="micro col-span-full pt-2">Leave days per month</div>
            </div>
          })() : !people.length ? <p className="text-fg-3 py-6">No one is on leave {PER_LABEL[per]}.</p> : (
            <div className={`grid ${dense ? 'gap-0.5' : 'gap-1'} items-center text-[11px]`} style={{ gridTemplateColumns: `118px repeat(${days.length},minmax(0,1fr))` }}>
              <div />{days.map(s => { const d = new Date(s + 'T00:00:00'); return (
                <div key={s} className={`text-center pb-1 leading-tight ${isWe(s) ? 'opacity-50' : ''}`}>{!dense && <span className="text-fg-3">{WDAY[d.getDay()][0]}</span>}
                  <b className={`block font-medium ${dense ? 'text-[9px]' : 'text-xs'} ${s === today ? 'rounded bg-violet text-white' : 'text-fg-2'}`}>{d.getDate()}</b></div>) })}
              {people.map(([u, n]) => [<div key={u} className="truncate text-xs text-fg-2 pr-2">{n}</div>, ...days.map(s => {
                if (hol[s]) return <div key={u + s} title={hol[s]} className="h-[30px] rounded-md bg-ok/20" />
                if (isWe(s)) return <div key={u + s} className="h-[30px]" />
                const r = cellOf(u, s)
                if (!r) return <div key={u + s} className="h-[30px] rounded-md bg-surface-2" />
                const lv = r.type === 'leave', pend = r.status === 'pending'
                const style = lv ? (pend ? { background: 'repeating-linear-gradient(45deg,var(--color-violet),var(--color-violet) 3px,transparent 3px,transparent 6px)', boxShadow: 'inset 0 0 0 1px var(--color-violet)' } : { background: 'var(--color-violet)' })
                  : { background: `linear-gradient(to top, ${pend ? 'color-mix(in srgb,var(--color-brk) 35%,transparent)' : 'var(--color-brk)'} 45%, var(--color-surface-2) 45%)`, ...(pend && { boxShadow: 'inset 0 0 0 1px var(--color-brk)' }) }
                return <button key={u + s} onClick={() => setOpen(r.id)} title={`${n} · ${lv ? (r.leave_type_name || 'Leave') : 'Permission'} · ${STATUS[r.status].label}`} className="h-[30px] rounded-md hover:scale-y-110 transition" style={style} />
              })])}
              <div className="micro pt-2">On leave</div>
              {days.map(s => { const c = people.filter(([u]) => { const r = cellOf(u, s); return r && r.type === 'leave' }).length
                return <span key={s} className={`text-center pt-2 ${c >= 2 ? 'text-idle font-semibold' : 'text-fg-3'}`}>{isWe(s) || hol[s] || !c ? '' : c}</span> })}
            </div>)}
          {/* What's next: fills the card with something useful instead of empty space */}
          {rows !== null && (() => {
            const next = R.filter(r => live(r) && endOf(r) >= today && startOf(r) <= addDays(today, 30)).sort((a, b) => startOf(a).localeCompare(startOf(b))).slice(0, 5)
            return <div className="mt-5 pt-4 border-t border-line">
              <div className="flex items-center justify-between mb-2"><span className="micro">Coming up · next 30 days</span>{next.length > 0 && <span className="text-xs text-fg-3">{next.length}</span>}</div>
              {!next.length ? <p className="text-sm text-fg-3 py-2">No leave or permission coming up.</p> : next.map(n => (
                <button key={n.id} onClick={() => setOpen(n.id)} className="w-full flex items-center gap-3 rounded-md px-2 py-2 -mx-2 text-left hover:bg-surface-2">
                  <span className={`w-1 self-stretch rounded-full ${n.type === 'leave' ? 'bg-violet' : n.type === 'wfh' ? 'bg-ok' : 'bg-brk'}`} />
                  <span className="min-w-0 flex-1"><b className="block text-sm font-medium truncate">{n.user_name}</b>
                    <small className="block text-xs text-fg-3 truncate">{typeOf(n)} · {whenOf(n)}</small></span>
                  <span className="text-xs font-mono text-fg-2 shrink-0">{durOf(n)}</span>
                  <StatusTag s={n.status} />
                </button>))}
            </div>
          })()}
          <div className="flex flex-wrap gap-4 pt-4 mt-4 border-t border-line text-[11px] text-fg-3">
            {per === 'year' ? <span>Darker = more leave days that month</span> : <>
              <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded bg-violet" />On leave</span>
              <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded" style={{ background: 'repeating-linear-gradient(45deg,var(--color-violet),var(--color-violet) 3px,transparent 3px,transparent 6px)', boxShadow: 'inset 0 0 0 1px var(--color-violet)' }} />Waiting</span>
              <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded" style={{ background: 'linear-gradient(to top,var(--color-brk) 45%,var(--color-surface-2) 45%)' }} />Permission</span>
              <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded bg-ok/20" />Holiday</span></>}
          </div>
        </Card>
      </div>

      {/* All requests */}
      <Card id="team-list" className="mt-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <h3 className="font-display text-lg">All requests</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input value={q} onChange={e => setF(setQ)(e.target.value)} placeholder="Search a name…" aria-label="Search a name"
              className="w-44 rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-fg outline-none focus:border-violet" />
            <Seg small value={fType} set={setF(setFType)} opts={[['', 'All'], ['leave', 'Leave'], ['permission', 'Permission'], ['wfh', 'Work from home']]} />
            <select value={fStatus} onChange={e => setF(setFStatus)(e.target.value)} aria-label="Status" className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-fg-2">
              <option value="">Any status</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
            <select value={fMonth} onChange={e => setF(setFMonth)(e.target.value)} aria-label="Month" className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-fg-2">
              <option value="">Any month</option>{months.map(m => <option key={m} value={m}>{MONTHS[+m.slice(5) - 1]} {m.slice(0, 4)}</option>)}</select>
          </div>
        </div>
        <div className="hidden md:grid grid-cols-[1.5fr_110px_1.7fr_90px_110px_100px] gap-4 px-6 py-2.5 bg-surface-2 micro whitespace-nowrap">
          <span>Employee</span><span>Type</span><span>When</span><span>Duration</span><span>Balance left</span><span>Status</span></div>
        {rows === null ? <div className="p-6"><Skeleton className="h-32" /></div> : !listed.length
          ? <div className="px-6 py-10 text-center text-fg-3 border-t border-line">No requests match these filters.</div>
          : listed.slice(pg * PER_PAGE, pg * PER_PAGE + PER_PAGE).map(r => (
            <button key={r.id} onClick={() => setOpen(r.id)} className="w-full text-left grid grid-cols-[1fr_auto] md:grid-cols-[1.5fr_110px_1.7fr_90px_110px_100px] gap-4 items-center px-6 py-3 border-t border-line text-sm hover:bg-surface-2 hover:shadow-[inset_3px_0_0_var(--color-violet)]">
              <span className="flex items-center gap-2.5 min-w-0"><Avatar photo={r.photo} name={r.user_name} size={30} />
                <span className="min-w-0"><b className="block font-medium truncate">{r.user_name}{r.mine && <span className="text-fg-3 font-normal"> (you)</span>}</b><small className="block text-xs text-fg-3">{r.emp_no || ''}</small></span></span>
              <span className="hidden md:inline-flex items-center gap-2 text-xs text-fg-2"><i className={`w-2 h-2 rounded-full ${r.type === 'leave' ? 'bg-violet' : r.type === 'wfh' ? 'bg-ok' : 'bg-brk'}`} />{r.type === 'leave' ? 'Leave' : typeOf(r)}</span>
              <span className="hidden md:block min-w-0"><b className="block font-medium">{whenOf(r)}</b><small className="block text-xs text-fg-3 truncate">{r.type === 'leave' ? `${r.leave_type_name || 'Leave'} · ` : ''}{r.subject}</small></span>
              <span className="hidden md:block font-mono">{durOf(r)}</span>
              <span className="hidden md:block text-fg-2">{r.balance_after != null ? `${r.balance_after} of ${r.balance_of}` : '—'}</span>
              <span><StatusTag s={r.status} /></span>
            </button>))}
        <div className="flex items-center justify-between px-6 py-3 border-t border-line text-xs text-fg-3">
          <span>{listed.length ? `${pg * PER_PAGE + 1}–${Math.min(listed.length, (pg + 1) * PER_PAGE)} of ${listed.length}` : '0 of 0'}</span>
          <span className="flex items-center gap-3">
            <button disabled={!pg} onClick={() => setPage(pg - 1)} className="rounded-md border border-line p-1 disabled:opacity-30" aria-label="Previous page"><ChevronLeft size={14} /></button>
            Page {pg + 1} of {pages}
            <button disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)} className="rounded-md border border-line p-1 disabled:opacity-30" aria-label="Next page"><ChevronRight size={14} /></button>
          </span>
        </div>
      </Card>

      {/* One request */}
      <Drawer open={!!x} onClose={() => setOpen(null)} title={x ? typeOf(x) : ''} sub={x ? whenOf(x) : ''}>
        {x && (() => {
          const ov = overlaps(x), others = !x.mine
          return <div className="space-y-5 pb-4">
            <div className="flex items-center gap-3 rounded-lg bg-surface-2 px-4 py-3">
              <Avatar photo={x.photo} name={x.user_name} size={38} />
              <div className="min-w-0"><b className="font-medium">{x.user_name}</b><small className="block text-xs text-fg-3">{x.emp_no || ''}</small></div>
              <span className="ml-auto"><StatusTag s={x.status} /></span>
            </div>
            {x.status === 'pending' && ov.length > 0 && (
              <div className="rounded-lg bg-idle/10 px-4 py-3 text-sm text-fg-2"><b className="block text-idle font-medium mb-0.5">Others on leave on these dates</b>
                {ov.map(o => <div key={o.id}>{o.user_name} · {whenOf(o)} ({STATUS[o.status].label.toLowerCase()})</div>)}</div>)}
            <dl className="grid grid-cols-[130px_1fr] gap-x-4 gap-y-2.5 text-sm">
              <dt className="text-fg-3">Duration</dt><dd>{durOf(x)}</dd>
              <dt className="text-fg-3">Subject</dt><dd>{x.subject}</dd>
              {x.balance_after != null && <><dt className="text-fg-3">{x.leave_type_name}</dt><dd>{x.status === 'pending' ? <>{x.balance_after + Number(x.days)} of {x.balance_of} left → <b className={x.balance_after < 0 ? 'text-idle' : ''}>{x.balance_after} after</b></> : `${x.balance_after} of ${x.balance_of} left after this`}</dd></>}
            </dl>
            {x.reason && <div><div className="micro mb-2">Letter</div><div className="rounded-lg bg-surface-2 px-4 py-3 text-sm text-fg-2 whitespace-pre-line">{x.reason}</div></div>}
            {x.decision_note && <div className={`rounded-lg px-4 py-3 text-sm text-fg-2 ${x.status === 'rejected' ? 'bg-off/10' : 'bg-surface-2'}`}><b className={`block font-medium mb-0.5 ${x.status === 'rejected' ? 'text-off' : 'text-fg'}`}>Note</b>{x.decision_note}</div>}
            <div><div className="micro mb-2.5">History</div>
              <ol className="border-l-2 border-line ml-1.5 pl-5 space-y-3 text-sm">
                <li className="relative"><span className="absolute -left-[27px] top-1 w-2.5 h-2.5 rounded-full bg-violet" />{x.user_name} applied<small className="block text-xs text-fg-3">{fmtDate(x.created_at)}</small></li>
                {x.status === 'pending' ? <li className="relative"><span className="absolute -left-[27px] top-1 w-2.5 h-2.5 rounded-full bg-idle" />Waiting for a decision</li>
                  : <li className="relative"><span className={`absolute -left-[27px] top-1 w-2.5 h-2.5 rounded-full ${x.status === 'approved' ? 'bg-ok' : x.status === 'rejected' ? 'bg-off' : 'bg-fg-3'}`} />{STATUS[x.status].label}{x.decided_by_name ? ` by ${x.decided_by_name}` : ''}{x.decided_at && <small className="block text-xs text-fg-3">{fmtDate(x.decided_at)}</small>}</li>}
              </ol></div>
            {others && x.status === 'pending' && <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button variant="ghost" className="!text-off" onClick={() => { setOpen(null); onDecide(x, 'rejected') }}>Decline</Button>
              <Button variant="primary" onClick={() => { setOpen(null); onDecide(x, 'approved') }}>Approve</Button></div>}
            {others && x.status === 'approved' && endOf(x) >= today && <div className="pt-2 border-t border-line">
              <Button variant="ghost" className="!text-off" onClick={() => { setOpen(null); onDecide(x, 'cancelled') }}>Cancel this approved {x.type}</Button></div>}
          </div>
        })()}
      </Drawer>
    </div>
  )
}
