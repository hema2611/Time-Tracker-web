import { useEffect, useMemo, useState } from 'react'
import { Eye, Megaphone, Plus, RotateCw, Bold, Italic, Underline, List, ListOrdered, Link as LinkIcon, Search, Paperclip, X } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Button, Card, Input, Modal, MultiSelect, PageHeader, Pill, Table } from '../components/ui.jsx'

const empty = { subject: '', body: '', recipient_ids: [] }
const plain = html => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
const date = value => value ? new Date(`${String(value).replace(' ', 'T')}Z`).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not sent'

// Recipients in a table cell: up to two names, then '+N more' (all names on hover).
const Names = ({ list = [] }) => <div className="max-w-60 text-sm" title={list.join(', ')}>{list.slice(0, 2).join(', ') || '—'}{list.length > 2 && <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">+{list.length - 2} more</span>}</div>
// Opens a stored attachment (base64) in a new tab.
const openFile = f => { const b = Uint8Array.from(atob(f.data), c => c.charCodeAt(0)); window.open(URL.createObjectURL(new Blob([b], { type: f.type })), '_blank') }

export default function Announcements() {
  const [rows, setRows] = useState([]), [employees, setEmployees] = useState([]), [loading, setLoading] = useState(true)
  const [permissions, setPermissions] = useState(null), [editing, setEditing] = useState(null), [viewing, setViewing] = useState(null), [search, setSearch] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState('')
  const load = () => Promise.all([api('/announcements'), api('/announcements/recipients')]).then(([a, e]) => { setRows(a.announcements); setEmployees(e.employees) }).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  useEffect(() => { load(); api('/permissions/me').then(p => setPermissions(p.modules?.announcements || {})).catch(() => {}) }, [])
  const options = useMemo(() => employees.map(e => ({ value: e.id, label: e.name, sub: [e.role_name, e.department_name].filter(Boolean).join(' · ') })), [employees])
  const day = v => String(v || '').slice(0, 10) // created_at is UTC; close enough for a day filter
  const shown = rows.filter(a => `${a.subject} ${a.created_by_name} ${plain(a.body)}`.toLowerCase().includes(search.toLowerCase())
    && (!from || day(a.created_at) >= from) && (!to || day(a.created_at) <= to))
  // View only (no create / edit): just the announcements sent to me, nothing about other recipients.
  const viewer = !!permissions && !permissions.create && !permissions.edit
  return <div className="space-y-4">
    <PageHeader title={viewer ? 'My Announcements' : 'Announcements'} sub={viewer ? 'Announcements sent to you.' : 'Write a company announcement and email selected employees.'}
      actions={permissions?.create && <Button variant="primary" onClick={() => setEditing({ ...empty })}><Plus size={16}/> New announcement</Button>} />
    <div className="flex flex-wrap items-end gap-2">
      <label className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search announcements" className="w-56 rounded-xl border border-slate-200 bg-surface py-2 pl-9 pr-3 text-sm"/></label>
      <label className="text-xs text-slate-500">From<input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} className="ml-2 rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-fg"/></label>
      <label className="text-xs text-slate-500">To<input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} className="ml-2 rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm text-fg"/></label>
      {(from || to) && <button onClick={() => { setFrom(''); setTo('') }} className="px-2 py-2 text-xs font-medium text-slate-500 hover:text-red-600">Clear dates</button>}
    </div>
    <Card className="p-0 overflow-hidden">{loading ? <div className="p-8 text-center text-slate-400">Loading announcements…</div> : viewer
      ? <Table head={['Date', 'Subject', 'From', '']} filters={[a => date(a.created_at), a => a.subject, a => a.created_by_name, null]} rows={shown} render={a => <tr key={a.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => setViewing(a)}><td className="whitespace-nowrap">{date(a.sent_at || a.created_at)}</td><td className="font-medium">{a.subject}</td><td>{a.created_by_name}</td><td className="text-right"><button title="View" className="p-1.5 text-slate-400 hover:text-indigo-600"><Eye size={16}/></button></td></tr>} />
      : <Table head={['Date', 'Subject', 'Recipients', 'Created by', 'Last sent', 'Emails sent', '']} filters={[a => date(a.created_at), a => a.subject, a => (a.recipient_names || []).join(' '), a => a.created_by_name, a => date(a.sent_at), { select: true, get: a => a.sent_count ? 'Sent' : 'Not sent' }, null]} rows={shown} render={a => <tr key={a.id} className="hover:bg-slate-50"><td className="whitespace-nowrap">{date(a.created_at)}</td><td className="font-medium">{a.subject}</td><td><Names list={a.recipient_names} /></td><td>{a.created_by_name}</td><td className="whitespace-nowrap">{date(a.sent_at)}</td><td><Pill tone={a.sent_count ? 'ok' : 'neutral'}>{a.sent_count || 0} sent</Pill></td><td className="text-right whitespace-nowrap"><button title="View" onClick={() => setViewing(a)} className="p-1.5 text-slate-400 hover:text-indigo-600"><Eye size={16}/></button>{permissions?.edit && <button title="Edit and resend" onClick={() => setEditing({ ...a, recipient_ids: a.recipient_ids.map(Number) })} className="p-1.5 text-slate-400 hover:text-indigo-600"><RotateCw size={16}/></button>}</td></tr>} />}</Card>
    {editing && <AnnouncementForm announcement={editing} options={options} onClose={() => setEditing(null)} onSaved={async result => { setEditing(null); toast.success(`Announcement sent to ${result.sent} of ${result.recipients} recipients${result.failed ? ` (${result.failed} failed)` : ''}.`); await load() }} />}
    {viewing && <Modal title="Announcement Preview" onClose={() => setViewing(null)} size="max-w-3xl"><div className="p-5 space-y-4">
      <div><h3 className="text-lg font-semibold text-fg">{viewing.subject}</h3><p className="text-xs text-slate-500 mt-0.5">{viewer ? date(viewing.sent_at || viewing.created_at) : <>By {viewing.created_by_name} · {date(viewing.created_at)} · Sent {date(viewing.sent_at)} · {viewing.sent_count} email(s)</>}</p></div>
      <div className="rounded-xl border border-slate-200 p-4 text-sm" dangerouslySetInnerHTML={{ __html: viewing.body }}/>
      {!!viewing.attachments?.length && <div><div className="mb-1.5 text-xs font-medium text-slate-600">Attachments ({viewing.attachments.length})</div><div className="flex flex-wrap gap-2">{viewing.attachments.map((f, i) => <button key={i} type="button" onClick={() => openFile(f)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-violet-strong hover:bg-slate-50"><Paperclip size={14}/>{f.name}</button>)}</div></div>}
      {!viewer && <div><div className="mb-1.5 text-xs font-medium text-slate-600">Recipients ({viewing.recipient_names?.length || 0})</div><div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">{(viewing.recipient_names || []).map((n, i) => <span key={i} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{n}</span>)}</div></div>}
    </div></Modal>}
  </div>
}

function AnnouncementForm({ announcement, options, onClose, onSaved }) {
  const [f, setF] = useState({ subject: announcement.subject || '', body: announcement.body || '', recipient_ids: announcement.recipient_ids || [], attachments: announcement.attachments || [] }), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const format = (command, value) => { document.execCommand(command, false, value); document.getElementById('announcement-body')?.focus() }
  const addFiles = async files => {
    const allowed = /\.(pdf|doc|docx|jpg|jpeg|png)$/i
    if (files.some(file => !allowed.test(file.name))) return setError('Attach PDF, Word, JPG, or PNG files only.')
    if (f.attachments.length + files.length > 5) return setError('Attach up to 5 files.')
    try {
      const added = await Promise.all(files.map(file => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve({ name: file.name, type: file.type || 'application/octet-stream', data: String(reader.result).split(',')[1] }); reader.onerror = reject; reader.readAsDataURL(file) })))
      const next = [...f.attachments, ...added]
      if (JSON.stringify(next).length > 700000) return setError('Attachments must total less than 500 KB.')
      setF(x => ({ ...x, attachments: next })); setError('')
    } catch { setError('Could not read the selected files.') }
  }
  const submit = async e => { e.preventDefault(); setError(''); if (!f.subject.trim()) return setError('Email subject is required.'); if (!plain(f.body)) return setError('Email body is required.'); if (!f.recipient_ids.length) return setError('Select at least one recipient.'); setBusy(true); try { const result = await api(announcement.id ? `/announcements/${announcement.id}` : '/announcements', { method: announcement.id ? 'PUT' : 'POST', body: f }); onSaved(result) } catch (x) { setError(x.message) } finally { setBusy(false) } }
  return <Modal title={announcement.id ? 'Edit announcement' : 'New announcement'} sub="The selected recipients will receive an email and an in-app notification." onClose={onClose} size="max-w-4xl"><form onSubmit={submit} className="p-5 space-y-4">
    <MultiSelect label="Select Recipients" req value={f.recipient_ids} onChange={v => setF(x => ({ ...x, recipient_ids: v }))} options={options} placeholder="Select recipients" hint="Only active employees with an email address are listed." />
    <Input label="Email Subject" req value={f.subject} maxLength={200} onChange={e => setF(x => ({ ...x, subject: e.target.value }))}/>
    <div><label className="block text-xs font-medium text-slate-600 mb-1">Email Body <span className="text-red-500">*</span></label><div className="overflow-hidden rounded-xl border border-slate-200 focus-within:ring-2 focus-within:ring-indigo-100"><div className="flex gap-1 border-b border-slate-200 p-2">{[[Bold,'bold'],[Italic,'italic'],[Underline,'underline'],[List,'insertUnorderedList'],[ListOrdered,'insertOrderedList'],[LinkIcon,'createLink']].map(([Icon, cmd]) => <button key={cmd} type="button" title={cmd} onClick={() => format(cmd, cmd === 'createLink' ? prompt('Enter link URL') : undefined)} className="rounded p-2 text-slate-600 hover:bg-slate-100"><Icon size={16}/></button>)}</div><div id="announcement-body" contentEditable suppressContentEditableWarning ref={el => { if (el && !el.dataset.ready) { el.innerHTML = f.body; el.dataset.ready = 1 } }} onInput={e => { const body = e.currentTarget.innerHTML; setF(x => ({ ...x, body })) }} style={{ minHeight: 180 }} className="max-h-[40vh] overflow-auto p-4 text-sm outline-none" data-placeholder="Write your message here…"/></div></div>
    <div><div className="mb-1 flex items-center justify-between text-xs text-slate-500"><span className="font-medium text-slate-600">Attachments (optional)</span><span>{f.attachments.length} file(s) attached</span></div><label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addFiles([...e.dataTransfer.files]) }} className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 px-4 py-4 text-sm text-slate-500 hover:bg-slate-50"><Paperclip size={17}/><span>Click to attach or drag files here</span><span className="text-xs">PDF, Word, JPG, PNG · 500 KB total · up to 5 files</span><input type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" className="hidden" onChange={e => { addFiles([...e.target.files]); e.target.value = '' }}/></label>{!!f.attachments.length && <div className="mt-2 flex flex-wrap gap-2">{f.attachments.map((file, i) => <span key={`${file.name}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs">{file.name}<button type="button" aria-label={`Remove ${file.name}`} onClick={() => setF(x => ({ ...x, attachments: x.attachments.filter((_, n) => n !== i) }))}><X size={13}/></button></span>)}</div>}</div>
    {error && <p className="text-sm text-red-600">{error}</p>}<div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Sending…' : <><Megaphone size={15}/> {announcement.id ? 'Save and resend' : 'Broadcast'}</>}</Button></div>
  </form></Modal>
}
