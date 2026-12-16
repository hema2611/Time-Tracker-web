import { useEffect, useMemo, useState } from 'react'
import { Megaphone, Plus, RotateCw, Bold, Italic, Underline, List, ListOrdered, Link as LinkIcon, Search, Paperclip, X, ArrowRight, Check, Sparkles, RotateCcw } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Button, Input, Modal, MultiSelect, PageHeader, Drawer, Skeleton } from '../components/ui.jsx'

const empty = { subject: '', body: '', recipient_ids: [] }
const plain = html => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
const date = value => value ? new Date(`${String(value).replace(' ', 'T')}Z`).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not sent'

// Opens a stored attachment (base64) in a new tab.
const openFile = f => { const b = Uint8Array.from(atob(f.data), c => c.charCodeAt(0)); window.open(URL.createObjectURL(new Blob([b], { type: f.type })), '_blank') }
const when = a => a.sent_at || a.created_at
const local = v => v ? new Date(`${String(v).replace(' ', 'T')}Z`) : null
const ymd = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''
// Today / Yesterday / This week / Earlier, like the inbox in the prototype.
const group = v => { const d = local(v); if (!d) return 'Not sent yet'; const t = new Date(); t.setHours(0, 0, 0, 0); const n = Math.round((t - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n <= 7 ? 'This week' : 'Earlier' }
const initial = n => String(n || '?').trim()[0]?.toUpperCase() || '?'

// One page for everyone. Readers see what was sent to them; managers (create / edit) see every
// announcement, who it went to and who has read it, and can write, edit and resend.
export default function Announcements() {
  const [rows, setRows] = useState([]), [employees, setEmployees] = useState([]), [loading, setLoading] = useState(true)
  const [permissions, setPermissions] = useState(null), [editing, setEditing] = useState(null), [openId, setOpenId] = useState(null)
  const [search, setSearch] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [only, setOnly] = useState('all')
  const load = () => Promise.all([api('/announcements'), api('/announcements/recipients').catch(() => ({ employees: [] }))]).then(([a, e]) => { setRows(a.announcements); setEmployees(e.employees) }).catch(e => toast.error(e.message)).finally(() => setLoading(false))
  useEffect(() => { load(); api('/permissions/me').then(p => setPermissions(p.modules?.announcements || {})).catch(() => {}) }, [])
  const options = useMemo(() => employees.map(e => ({ value: e.id, label: e.name, sub: [e.role_name, e.department_name].filter(Boolean).join(' · ') })), [employees])
  const manager = !!permissions && (permissions.create || permissions.edit)
  const sorted = [...rows].sort((a, b) => String(when(b)).localeCompare(String(when(a))))
  const shown = sorted.filter(a => `${a.subject} ${a.created_by_name} ${plain(a.body)}`.toLowerCase().includes(search.toLowerCase())
    && (!from || ymd(local(when(a))) >= from) && (!to || ymd(local(when(a))) <= to)
    && (only === 'all' || (only === 'unread' ? !a.read : !a.sent_count)))
  const unread = rows.filter(a => !a.read).length
  const latest = sorted[0], open = rows.find(a => a.id === openId)

  const setRead = async (id, read) => {
    setRows(rs => rs.map(a => (id === 'all' || a.id === id ? { ...a, read } : a)))
    try { await api('/announcements/read', { method: 'POST', body: { id, read } }) } catch (e) { toast.error(e.message) }
  }
  const view = a => { setOpenId(a.id); if (!a.read) setRead(a.id, true) }
  const chips = [['all', 'All'], ['unread', `Unread${unread ? ` · ${unread}` : ''}`], ...(manager ? [['unsent', 'Not sent']] : [])]
  const groups = shown.reduce((g, a) => { const k = group(when(a)); (g[k] = g[k] || []).push(a); return g }, {})

  return <div>
    <PageHeader title={manager ? 'Announcements' : 'My Announcements'}
      sub={manager ? `Every announcement, who it went to and who has read it${unread ? ` · ${unread} unread for you` : ''}.` : `Announcements sent to you${unread ? ` · ${unread} unread` : ''}.`}
      actions={permissions?.create && <Button variant="primary" onClick={() => setEditing({ ...empty })}><Plus size={16}/> New announcement</Button>} />

    {loading ? <Skeleton className="h-48 rounded-[22px]" /> : latest && (
      <button type="button" onClick={() => view(latest)} className="group relative block w-full overflow-hidden rounded-[22px] grad-brand p-7 text-left text-white shadow-glow mb-6">
        <span className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" /><span className="pointer-events-none absolute right-24 -bottom-24 h-48 w-48 rounded-full bg-white/[.07]" />
        <span className="relative inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-semibold tracking-wider">{latest.read ? 'LATEST' : 'NEW'}<Megaphone size={12} /></span>
        <h2 className="relative mt-3.5 mb-2 max-w-2xl font-display text-[28px] font-light leading-tight">{latest.subject}</h2>
        <p className="relative mb-5 max-w-xl text-[15px] leading-relaxed text-white/90 line-clamp-2">{plain(latest.body)}</p>
        <span className="relative flex flex-wrap items-center gap-3 text-[13px]">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-white/25 text-xs font-semibold">{initial(latest.created_by_name)}</span>{latest.created_by_name} · {date(when(latest))}
          {manager && <span className="text-white/80">· Read by {latest.read_names?.length || 0} of {latest.recipient_ids?.length || 0}</span>}
          <span className="ml-auto inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 font-semibold text-violet-strong transition group-hover:-translate-y-px">Read now <ArrowRight size={15} /></span>
        </span>
      </button>)}

    <div className="mb-3 flex flex-wrap items-center gap-2.5">
      <label className="flex h-11 min-w-[240px] flex-1 items-center gap-2.5 rounded-full border border-line bg-surface px-4 text-fg-3 focus-within:border-violet"><Search size={17} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search announcements" aria-label="Search announcements" className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3" /></label>
      <label className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm text-fg-3">From<input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} aria-label="From date" className="bg-transparent text-fg outline-none" /></label>
      <label className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm text-fg-3">To<input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} aria-label="To date" className="bg-transparent text-fg outline-none" /></label>
      {(from || to) && <button type="button" onClick={() => { setFrom(''); setTo('') }} className="px-2 text-xs font-medium text-fg-3 hover:text-fg">Clear dates</button>}
    </div>
    <div className="mb-2 flex flex-wrap items-center gap-2">
      {chips.map(([k, l]) => <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)}
        className={`h-9 rounded-full border px-4 text-[13px] font-medium transition ${only === k ? 'border-violet bg-violet text-white' : 'border-line bg-surface text-fg-2 hover:border-violet hover:text-fg'}`}>{l}</button>)}
      {unread > 0 && <button type="button" onClick={() => setRead('all', true)} className="ml-auto h-9 rounded-full px-4 text-[13px] font-medium text-fg-2 hover:text-fg">Mark all as read</button>}
    </div>

    {!loading && (shown.length ? Object.entries(groups).map(([g, list]) => <section key={g}>
      <div className="mx-1 mt-6 mb-2.5 text-xs font-semibold uppercase tracking-wider text-fg-3">{g}</div>
      <div className="flex flex-col gap-2.5">{list.map(a => <button key={a.id} type="button" onClick={() => view(a)}
        className="flex w-full items-center gap-4 rounded-2xl border border-line bg-surface px-[18px] py-4 text-left transition hover:-translate-y-0.5 hover:border-violet hover:shadow-card">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-violet-tint text-violet-strong"><Megaphone size={20} /></span>
        <span className="min-w-0 flex-1">
          <span className={`flex items-center gap-2 text-[15px] ${a.read ? 'font-medium text-fg' : 'font-semibold text-fg'}`}>{!a.read && <span className="h-2 w-2 shrink-0 rounded-full bg-off" aria-label="Unread" />}<span className="truncate">{a.subject}</span></span>
          <span className="mt-1 block truncate text-[13px] text-fg-3">{plain(a.body)}</span>
        </span>
        <span className="hidden shrink-0 text-right text-xs text-fg-3 sm:block">
          <b className="mb-0.5 block text-[13px] font-medium text-fg">{a.created_by_name}</b>{date(when(a))}
          {manager && <span className="mt-1 block">{a.sent_count ? `Read by ${a.read_names?.length || 0} of ${a.recipient_ids?.length || 0}` : <span className="text-away">Not sent</span>}</span>}
        </span>
      </button>)}</div>
    </section>) : <div className="mt-4 rounded-2xl border-2 border-dashed border-line px-4 py-14 text-center text-sm text-fg-3">{rows.length ? 'No announcements match your filters.' : manager ? 'No announcements yet. Write the first one.' : 'No announcements for you yet.'}</div>)}
    {!loading && shown.length > 0 && <p className="mt-5 text-[13px] text-fg-3">Showing {shown.length} of {rows.length}</p>}

    <Drawer open={!!open} onClose={() => setOpenId(null)} title={open?.subject || ''} sub={open && `${open.created_by_name} · ${date(when(open))}`}>
      {open && <div className="mt-5 flex flex-col gap-5">
        <div className="border-t border-line pt-4 text-[15px] leading-relaxed text-fg [&_a]:text-violet-strong [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5" dangerouslySetInnerHTML={{ __html: open.body }} />
        {!!open.attachments?.length && <div><div className="mb-1.5 text-xs font-medium text-fg-2">Attachments ({open.attachments.length})</div><div className="flex flex-wrap gap-2">{open.attachments.map((f, i) => <button key={i} type="button" onClick={() => openFile(f)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm text-violet-strong hover:bg-violet-tint"><Paperclip size={14}/>{f.name}</button>)}</div></div>}
        {manager && <div>
          <div className="mb-1.5 text-xs font-medium text-fg-2">Recipients · read by {open.read_names?.length || 0} of {open.recipient_names?.length || 0} · {open.sent_count || 0} email(s) sent</div>
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">{(open.recipient_names || []).map((n, i) => { const r = open.read_names?.includes(n); return <span key={i} title={r ? 'Read' : 'Not read yet'} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${r ? 'bg-violet-tint text-violet-strong' : 'bg-surface-2 text-fg-3'}`}>{r && <Check size={12} />}{n}</span> })}</div>
        </div>}
        <div className="flex flex-wrap gap-2.5 pt-2">
          <Button variant="primary" onClick={() => setOpenId(null)}>Got it</Button>
          {open.mine && <Button onClick={() => { setRead(open.id, false); setOpenId(null) }}>Mark as unread</Button>}
          {permissions?.edit && <Button className="ml-auto" onClick={() => { setOpenId(null); setEditing({ ...open, recipient_ids: open.recipient_ids.map(Number) }) }}><RotateCw size={15}/> Edit &amp; resend</Button>}
        </div>
      </div>}
    </Drawer>
    {editing && <AnnouncementForm announcement={editing} options={options} onClose={() => setEditing(null)} onSaved={async result => { setEditing(null); toast.success(`Announcement sent to ${result.sent} of ${result.recipients} recipients${result.failed ? ` (${result.failed} failed)` : ''}.`); await load() }} />}
  </div>
}

function AnnouncementForm({ announcement, options, onClose, onSaved }) {
  const [f, setF] = useState({ subject: announcement.subject || '', body: announcement.body || '', recipient_ids: announcement.recipient_ids || [], attachments: announcement.attachments || [] }), [busy, setBusy] = useState(false), [error, setError] = useState('')
  // AI: rough notes in the body -> subject + a clear announcement; then style chips and Undo (like Leave).
  const [ai, setAi] = useState(null), [before, setBefore] = useState(null)
  const setBody = body => { const el = document.getElementById('announcement-body'); if (el) el.innerHTML = body; setF(x => ({ ...x, body })) }
  const write = async (style = 'write') => {
    if (plain(f.body).length < 3 || ai) return
    setAi(style)
    try {
      const out = await api('/announcements/write', { method: 'POST', body: { text: plain(f.body), style } })
      if (before == null) setBefore({ body: f.body, subject: f.subject })
      setBody(out.body)
      if (out.subject && (style === 'write' || !f.subject.trim())) setF(x => ({ ...x, subject: out.subject }))
    } catch (x) { toast.error(x.message) } finally { setAi(null) }
  }
  const undoAi = () => { setBody(before.body); setF(x => ({ ...x, subject: before.subject })); setBefore(null) }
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
    <div><label className="block text-xs font-medium text-slate-600 mb-1">Email Body <span className="text-red-500">*</span></label><div className="overflow-hidden rounded-xl border border-slate-200 focus-within:ring-2 focus-within:ring-indigo-100"><div className="flex gap-1 border-b border-slate-200 p-2">{[[Bold,'bold'],[Italic,'italic'],[Underline,'underline'],[List,'insertUnorderedList'],[ListOrdered,'insertOrderedList'],[LinkIcon,'createLink']].map(([Icon, cmd]) => <button key={cmd} type="button" title={cmd} onClick={() => format(cmd, cmd === 'createLink' ? prompt('Enter link URL') : undefined)} className="rounded p-2 text-slate-600 hover:bg-slate-100"><Icon size={16}/></button>)}</div><div id="announcement-body" contentEditable suppressContentEditableWarning ref={el => { if (el && !el.dataset.ready) { el.innerHTML = f.body; el.dataset.ready = 1 } }} onInput={e => { const body = e.currentTarget.innerHTML; setF(x => ({ ...x, body })) }} style={{ minHeight: 180 }} className="max-h-[40vh] overflow-auto p-4 text-sm outline-none" data-placeholder="Write your message here, or a few rough notes and use Write with AI…"/>
      <AiBar written={before != null} busy={ai} enough={plain(f.body).length >= 3} onWrite={write} onUndo={undoAi} /></div></div>
    <div><div className="mb-1 flex items-center justify-between text-xs text-slate-500"><span className="font-medium text-slate-600">Attachments (optional)</span><span>{f.attachments.length} file(s) attached</span></div><label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addFiles([...e.dataTransfer.files]) }} className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 px-4 py-4 text-sm text-slate-500 hover:bg-slate-50"><Paperclip size={17}/><span>Click to attach or drag files here</span><span className="text-xs">PDF, Word, JPG, PNG · 500 KB total · up to 5 files</span><input type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" className="hidden" onChange={e => { addFiles([...e.target.files]); e.target.value = '' }}/></label>{!!f.attachments.length && <div className="mt-2 flex flex-wrap gap-2">{f.attachments.map((file, i) => <span key={`${file.name}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs">{file.name}<button type="button" aria-label={`Remove ${file.name}`} onClick={() => setF(x => ({ ...x, attachments: x.attachments.filter((_, n) => n !== i) }))}><X size={13}/></button></span>)}</div>}</div>
    {error && <p className="text-sm text-red-600">{error}</p>}<div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Sending…' : <><Megaphone size={15}/> {announcement.id ? 'Save and resend' : 'Broadcast'}</>}</Button></div>
  </form></Modal>
}

// Under the body: "Write with AI", then the same style chips as the Leave letter, plus Undo.
const STYLES = [['polish', 'Polish'], ['formal', 'More formal'], ['shorter', 'Shorter'], ['simpler', 'Simpler'], ['warmer', 'Warmer'], ['write', 'Rewrite']]
function AiBar({ written, busy, enough, onWrite, onUndo }) {
  const spin = c => <span className={`w-3 h-3 rounded-full border-2 animate-spin ${c}`} />
  return written ? (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-3 py-2">
      <span className="mr-1 inline-flex items-center gap-1 text-xs text-fg-3"><Sparkles size={13} className="text-violet" />Make it</span>
      {STYLES.map(([k, l]) => <button key={k} type="button" onClick={() => onWrite(k)} disabled={!enough || !!busy}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition disabled:opacity-40 ${busy === k ? 'border-violet bg-violet-tint text-violet-strong' : 'border-line text-fg-2 hover:border-violet hover:text-fg'}`}>{busy === k && spin('border-violet/40 border-t-violet')}{l}</button>)}
      {!busy && <button type="button" onClick={onUndo} className="ml-auto inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg"><RotateCcw size={12} />Undo AI</button>}
    </div>
  ) : (
    <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2">
      <span className="text-xs text-fg-3">{busy ? 'Writing your subject and announcement…' : enough ? 'Ready. The AI writes the subject and a clear message.' : 'Type a few rough notes first.'}</span>
      <button type="button" onClick={() => onWrite('write')} disabled={!enough || !!busy}
        className="inline-flex items-center gap-1.5 rounded-lg grad-brand px-3 py-1.5 text-xs font-medium text-white shadow-glow transition hover:-translate-y-px disabled:opacity-40 disabled:hover:translate-y-0 disabled:shadow-none">
        {busy ? spin('border-white/40 border-t-white') : <Sparkles size={13} />}Write with AI
      </button>
    </div>
  )
}
