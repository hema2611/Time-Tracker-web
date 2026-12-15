// Shared labels and colours for the Ticketing System (theme.css colours only).
import { toDate } from './api.js'
import { Bug, Repeat, Sparkles, TrendingUp, CheckSquare, FilePlus } from 'lucide-react'

export const STATUSES = [
  { v: 'open', label: 'Open', col: 'bg-indigo-50', dot: 'bg-indigo-500', pill: 'bg-indigo-100 text-indigo-700' },
  { v: 'in_progress', label: 'In Progress', col: 'bg-amber-50', dot: 'bg-amber-600', pill: 'bg-amber-100 text-amber-700' },
  { v: 'dev_completed', label: 'Work Completed', col: 'bg-sky-50', dot: 'bg-sky-500', pill: 'bg-sky-100 text-sky-700' },
  { v: 'in_testing', label: 'In Testing', col: 'bg-green-50', dot: 'bg-green-500', pill: 'bg-green-100 text-green-700' },
  { v: 'completed', label: 'Completed', col: 'bg-slate-50', dot: 'bg-slate-500', pill: 'bg-slate-100 text-slate-700' },
  { v: 'closed', label: 'Closed', col: 'bg-slate-100', dot: 'bg-slate-800', pill: 'bg-slate-200 text-slate-800' },
]
// What clients see: the developer's own stages (dev-completed, in-testing) are all shown as In Progress.
export const CLIENT_STATUSES = STATUSES.filter(s => s.v !== 'in_testing' && s.v !== 'dev_completed')
export const clientStatus = v => (v === 'in_testing' || v === 'dev_completed' ? 'in_progress' : v)
export const DONE = ['completed', 'closed']
export const STATUS = Object.fromEntries(STATUSES.map(s => [s.v, s]))

export const TYPES = {
  new_work: { label: 'New work', icon: FilePlus, cls: 'bg-violet-tint text-violet-strong' },
  bug: { label: 'Bug', icon: Bug, cls: 'bg-red-50 text-red-700' },
  change: { label: 'Change', icon: Repeat, cls: 'bg-indigo-50 text-indigo-700' },
  feature: { label: 'Feature', icon: Sparkles, cls: 'bg-indigo-100 text-indigo-700' },
  improvement: { label: 'Improvement', icon: TrendingUp, cls: 'bg-green-50 text-green-700' },
  task: { label: 'Task', icon: CheckSquare, cls: 'bg-slate-100 text-slate-700' },
}
export const PRIORITIES = {
  low: { label: 'Low', cls: 'bg-slate-100 text-slate-600' },
  medium: { label: 'Medium', cls: 'bg-amber-50 text-amber-700' },
  high: { label: 'High', cls: 'bg-red-50 text-red-600' },
  critical: { label: 'Critical', cls: 'bg-red-100 text-red-700' },
}
// What the create / edit forms offer (legacy Feature, Task and Critical stay valid for old tickets).
export const CREATE_TYPE_OPTIONS = ['new_work', 'change', 'improvement', 'bug'].map(v => ({ value: v, label: TYPES[v].label }))
export const CREATE_PRIORITY_OPTIONS = ['low', 'medium', 'high'].map(v => ({ value: v, label: PRIORITIES[v].label }))
// Keep the current value selectable when editing an older ticket (e.g. a Feature or Critical one).
export const typeOptionsWith = v => CREATE_TYPE_OPTIONS.some(o => o.value === v) ? CREATE_TYPE_OPTIONS : [...CREATE_TYPE_OPTIONS, { value: v, label: TYPES[v]?.label || v }]
export const priorityOptionsWith = v => CREATE_PRIORITY_OPTIONS.some(o => o.value === v) ? CREATE_PRIORITY_OPTIONS : [...CREATE_PRIORITY_OPTIONS, { value: v, label: PRIORITIES[v]?.label || v }]
export const REPORTERS = { client: 'Client', internal_testing: 'Internal testing team', internal_team: 'Internal team' }

export const dur = s => {
  s = Math.max(0, Math.round(s || 0))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h ? `${h} h ${m} m` : m ? `${m} m` : `${s % 60} s`
}
export const clock = s => {
  s = Math.max(0, Math.floor(s || 0))
  const p = n => String(n).padStart(2, '0')
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
}
// DB datetimes come as "YYYY-MM-DD HH:MM:SS" in UTC; shown in local time.
export const fmtDT = v => {
  if (!v) return '–'
  const d = toDate(v)
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
}

export const TypeTag = ({ type }) => {
  const t = TYPES[type] || TYPES.task
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${t.cls}`}><t.icon size={12} />{t.label}</span>
}
export const PriorityTag = ({ priority }) => {
  const p = PRIORITIES[priority] || PRIORITIES.medium
  return <span className={`inline-block rounded-md px-1.5 py-0.5 text-xs font-medium ${p.cls}`}>{p.label}</span>
}
export const StatusTag = ({ status }) => {
  const s = STATUS[status] || STATUSES[0]
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${s.pill}`}><span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />{s.label}</span>
}

// Due state for open / in-progress / testing tickets (completed ones never go overdue).
// days < 0: overdue by -days; 0: due today; > 0: due in days. null when no due date or completed.
export const dueInfo = t => {
  if (!t?.due_date || ['completed', 'closed'].includes(t.status)) return null
  const [y, m, d] = String(t.due_date).slice(0, 10).split('-').map(Number)
  const now = new Date()
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)
  return { days, overdue: days < 0 }
}
export const dueText = ({ days }) => days < 0 ? `Overdue by ${-days} day${days === -1 ? '' : 's'}` : days === 0 ? 'Due today' : `Due in ${days} day${days === 1 ? '' : 's'}`
export const DueTag = ({ t }) => {
  const i = dueInfo(t)
  if (!i) return null
  const cls = i.overdue ? 'bg-red-50 text-red-700 border-red-200' : i.days <= 2 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-50 text-slate-600 border-slate-200'
  return <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${cls}`}>{dueText(i)}</span>
}
