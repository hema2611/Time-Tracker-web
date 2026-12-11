import { useEffect, useRef, useState } from 'react'
import { Plus, Pencil, UserPlus, X, Users, KeyRound, Eye, Paperclip, FileText, UserRoundPlus, Phone, Mail, CalendarDays, Building2, FolderKanban, Download } from 'lucide-react'
import { api, apiUpload, fmtDate } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, Input, Table, Modal, Dropdown, MultiSelect, Avatar } from '../components/ui.jsx'
import { PhoneInput, fmtPhone, phoneError } from '../components/PhoneInput.jsx'

const blank = { name: '', ticket_prefix: '', project_type: '', client_name: '', address: '', contact_person: '', contact_dial: '+91', contact_phone: '',
  secondary_contact_person: '', secondary_contact_dial: '+91', secondary_contact_phone: '', status: 'active', client_emails: [], documents: [] }
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MAX_DOC = 2 * 1024 * 1024
const kb = n => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const docUrl = (pid, d) => `/api/project-master/${pid}/documents/${d.id}`
// Ticket abbreviation from the project name: the first letters of its words (TMA for "Travel Management App"),
// or the first three letters of a one-word name.
export const abbreviate = name => {
  const words = String(name || '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
  if (!words.length) return ''
  return (words.length === 1 ? words[0].slice(0, 3) : words.map(w => w[0]).join('')).slice(0, 10)
}

export default function Projects() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [inviting, setInviting] = useState(null)
  const [assigning, setAssigning] = useState(null)

  const load = () => {
    setLoading(true)
    return api('/project-master').then(d => { setRows(d.projects); setViewing(v => (v ? d.projects.find(p => p.id === v.id) || null : v)) })
      .catch(e => setErr(e.message)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])
  // What this role may do: view / create (add) / edit (change).
  const [perms, setPerms] = useState({ view: true, create: false, edit: false })
  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.projects || { view: true })).catch(() => {}) }, [])

  const sendPins = p => setInviting(p)

  const act = 'inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50 transition'
  return (
    <div>
      <PageHeader title="Project Master" sub="Projects, their company, contacts, documents and assigned employees."
        actions={perms.create && <Button variant="primary" onClick={() => setEditing({ ...blank })}><Plus size={16} className="inline -mt-0.5 mr-1" />Add Project</Button>} />

      {err && <p className="text-red-600 text-sm mb-3">{err}</p>}

      <Card className="p-0 overflow-hidden">
        {loading && !rows.length ? <div className="p-8 text-center text-slate-400">Loading…</div>
          : rows.length === 0 ? <div className="p-10 text-center text-slate-400">No projects yet. Add the first one.</div>
          : (
            <Table head={['Project', 'Company', 'Contact Person', 'Team', 'Status', '']} filters={[p => p.name, p => p.client_name, p => p.contact_person, null, { select: true, get: p => p.status === 'active' ? 'Active' : 'Inactive' }, null]} rows={rows} render={p => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td>
                    <div className="font-medium text-slate-800">{p.name}</div>
                    <div className="text-xs text-slate-400">{[p.project_type, p.ticket_prefix].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="text-slate-600">
                    <div>{p.client_name || '—'}</div>
                    {p.client_emails?.length > 0 && <div className="text-xs text-slate-400">{p.client_emails.length} client login{p.client_emails.length === 1 ? '' : 's'}</div>}
                  </td>
                  <td className="text-slate-600">
                    <div>{p.contact_person || '—'}</div>
                    {p.contact_phone && <div className="text-xs text-slate-400">{fmtPhone(p.contact_dial, p.contact_phone)}</div>}
                  </td>
                  <td>
                    {p.members?.length ? (
                      <div className="flex items-center -space-x-1.5" title={p.members.map(m => m.name).join(', ')}>
                        {p.members.slice(0, 4).map(m => <span key={m.id} className="ring-2 ring-surface rounded-full"><Avatar photo={m.photo} name={m.name} size={26} /></span>)}
                        {p.members.length > 4 && <span className="pl-2.5 text-xs text-slate-500">+{p.members.length - 4}</span>}
                      </div>
                    ) : <span className="text-xs text-slate-400">No one yet</span>}
                  </td>
                  <td><Pill tone={p.status === 'active' ? 'ok' : 'neutral'}>{p.status === 'active' ? 'Active' : 'Inactive'}</Pill></td>
                  <td className="text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button onClick={() => setViewing(p)} className={act} title="View project details"><Eye size={14} /><span className="hidden sm:inline">View</span></button>
                      {perms.edit && <>
                        <button onClick={() => sendPins(p)} className={act} title="Email this project's client(s) their sign-in PIN (reissued if already sent)"><Mail size={14} /><span className="hidden sm:inline">Invite client</span></button>
                        <button onClick={() => setAssigning(p)} className={act} title="Assign employees to this project"><UserPlus size={14} /><span className="hidden sm:inline">Assign</span></button>
                        <button onClick={() => setEditing(p)} className={act} title="Edit project"><Pencil size={14} /><span className="hidden sm:inline">Edit</span></button>
                      </>}
                    </div>
                  </td>
                </tr>
              )} />
          )}
      </Card>

      {editing && <ProjectForm project={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {viewing && <ProjectDetails project={viewing} onClose={() => setViewing(null)} />}
      {inviting && <InviteClientsDialog project={inviting} onClose={() => setInviting(null)} onDone={load} />}
      {assigning && <AssignDialog project={assigning} onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); load() }} />}
    </div>
  )
}

// Everything entered for a project, its documents and the employees assigned to it.
function ProjectDetails({ project: p, onClose }) {
  const active = p.status === 'active'
  const docs = p.documents || []
  const members = p.members || []
  const emails = p.client_emails || []
  const Section = ({ icon: I, title, count, children }) => (
    <section className="rounded-2xl border border-slate-200 bg-surface">
      <header className="flex items-center gap-2 px-4 py-3 border-b border-slate-100">
        <span className="h-7 w-7 rounded-lg bg-indigo-50 text-indigo-600 grid place-items-center"><I size={15} /></span>
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {count != null && <span className="ml-auto text-xs font-medium text-slate-500 bg-slate-100 rounded-full px-2 py-0.5">{count}</span>}
      </header>
      <div className="p-4">{children}</div>
    </section>
  )
  const Field = ({ label, children }) => (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-slate-400 mb-0.5">{label}</div>
      <div className="text-sm font-medium text-slate-800 break-words">{children || '—'}</div>
    </div>
  )
  const Contact = ({ tag, name, dial, phone }) => (
    <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 flex items-start gap-3 min-w-0">
      <Avatar name={name || '?'} size={36} />
      <div className="min-w-0">
        <div className="text-[11px] uppercase tracking-wide text-slate-400">{tag}</div>
        <div className="text-sm font-semibold text-slate-800 truncate">{name || '—'}</div>
        {phone && <a href={`tel:${dial || ''}${phone}`} className="mt-0.5 inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"><Phone size={12} />{fmtPhone(dial, phone)}</a>}
      </div>
    </div>
  )
  return (
    <Modal title="Project Details" onClose={onClose} size="max-w-3xl">
      <div className="max-h-[78vh] overflow-y-auto">
        <div className="px-6 py-5 bg-gradient-to-r from-indigo-600 to-indigo-500 text-white">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 shrink-0 rounded-2xl bg-white/20 grid place-items-center text-lg font-bold tracking-wide">{p.ticket_prefix || abbreviate(p.name)}</div>
            <div className="min-w-0">
              <h2 className="text-xl font-semibold truncate">{p.name}</h2>
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                {p.project_type && <span className="rounded-full bg-white/20 px-2.5 py-0.5">{p.project_type}</span>}
                <span className={`rounded-full px-2.5 py-0.5 font-medium ${active ? 'bg-emerald-400/90 text-emerald-950' : 'bg-white/30'}`}>{active ? 'Active' : 'Inactive'}</span>
              </div>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[[Users, 'Employees', members.length], [Paperclip, 'Documents', docs.length], [Mail, 'Client Logins', emails.length], [CalendarDays, 'Added On', fmtDate(p.created_at)]].map(([I, l, v]) => (
              <div key={l} className="rounded-xl bg-white/15 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-white/75"><I size={12} />{l}</div>
                <div className="text-base font-semibold mt-0.5">{v}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 grid gap-4">
          <div className="grid md:grid-cols-2 gap-4">
            <Section icon={FolderKanban} title="Project Information">
              <div className="grid grid-cols-2 gap-4">
                <Field label="Project Name">{p.name}</Field>
                <Field label="Type of Project">{p.project_type}</Field>
                <Field label="Ticket Abbreviation">{p.ticket_prefix && <span className="font-mono">{p.ticket_prefix}</span>}</Field>
                <Field label="Ticket Format">{p.ticket_prefix && <span className="font-mono text-slate-500">{p.ticket_prefix}-1, {p.ticket_prefix}-2 …</span>}</Field>
              </div>
            </Section>
            <Section icon={Building2} title="Company">
              <Field label="Company Name">{p.client_name}</Field>
              <div className="mt-4">
                <div className="text-[11px] uppercase tracking-wide text-slate-400 mb-1.5">Client Emails</div>
                {emails.length ? <div className="flex flex-wrap gap-1.5">{emails.map(e => (
                  <a key={e} href={`mailto:${e}`} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-600"><Mail size={12} />{e}</a>
                ))}</div> : <span className="text-sm text-slate-400">—</span>}
              </div>
            </Section>
          </div>

          <Section icon={Phone} title="Contacts">
            <div className="grid sm:grid-cols-2 gap-3">
              <Contact tag="Single Point of Contact" name={p.contact_person} dial={p.contact_dial} phone={p.contact_phone} />
              {(p.secondary_contact_person || p.secondary_contact_phone)
                ? <Contact tag="Secondary Contact" name={p.secondary_contact_person} dial={p.secondary_contact_dial} phone={p.secondary_contact_phone} />
                : <div className="rounded-xl border border-dashed border-slate-200 p-3 grid place-items-center text-xs text-slate-400">No secondary contact</div>}
            </div>
          </Section>

          <Section icon={Paperclip} title="Documents" count={docs.length}>
            {docs.length ? (
              <div className="grid sm:grid-cols-2 gap-2">
                {docs.map(d => (
                  <a key={d.id} href={docUrl(p.id, d)} target="_blank" rel="noreferrer"
                    className="group flex items-center gap-3 rounded-xl border border-slate-200 p-3 hover:border-indigo-300 hover:bg-indigo-50/40">
                    <span className="h-9 w-9 shrink-0 rounded-lg bg-indigo-50 text-indigo-600 grid place-items-center text-[10px] font-bold uppercase">{(d.name.split('.').pop() || 'file').slice(0, 4)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-800 truncate group-hover:text-indigo-600">{d.name}</span>
                      <span className="block text-xs text-slate-400">{kb(d.size)}</span>
                    </span>
                    <Download size={15} className="text-slate-400 group-hover:text-indigo-600" />
                  </a>
                ))}
              </div>
            ) : <p className="text-sm text-slate-400 text-center py-3">No documents attached.</p>}
          </Section>

          <Section icon={Users} title="Assigned Employees" count={members.length}>
            {members.length ? (
              <div className="grid sm:grid-cols-2 gap-2">
                {members.map(m => (
                  <div key={m.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                    <Avatar photo={m.photo} name={m.name} size={38} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-800 truncate">{m.name}</div>
                      <div className="text-xs text-slate-500 truncate">{[m.role_name, m.emp_no].filter(Boolean).join(' · ')}</div>
                      {m.email && <div className="text-xs text-slate-400 truncate">{m.email}</div>}
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-slate-400 text-center py-3">No employees assigned yet.</p>}
          </Section>
        </div>
      </div>
    </Modal>
  )
}

// Pick the employees who work on this project. Newly added ones get an email with the project details and documents.
// Send login PINs: lists the project's current clients and lets you add more before sending.
// New emails are saved to the project first; then only they get their PIN (with none added, every client
// gets theirs again). Existing PINs are kept, so a signed-in client is never locked out.
function InviteClientsDialog({ project, onClose, onDone }) {
  const existing = project.client_emails || []
  const [added, setAdded] = useState([])
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const all = [...existing, ...added]

  const addDraft = () => {
    const parts = draft.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean)
    if (!parts.length) return
    const bad = parts.find(x => !EMAIL.test(x))
    if (bad) { setErr(`“${bad}” is not a valid email.`); return }
    setAdded(a => [...new Set([...a, ...parts.filter(x => !all.includes(x))])])
    setDraft(''); setErr('')
  }

  const send = async () => {
    setBusy(true); setErr('')
    try {
      if (added.length) {
        const cols = ['name', 'ticket_prefix', 'project_type', 'client_name', 'address', 'contact_person', 'contact_dial', 'contact_phone',
          'secondary_contact_person', 'secondary_contact_dial', 'secondary_contact_phone', 'status']
        const body = Object.fromEntries(cols.map(c => [c, project[c]]))
        // skip_pin_mail: the call below emails the added clients their PIN (one email each).
        await api(`/project-master/${project.id}`, { method: 'PUT', body: { ...body, client_emails: all, skip_pin_mail: true } })
      }
      const d = await api(`/project-master/${project.id}/resend-client-pins`, { method: 'POST', body: { emails: added } })
      if (d.sent === d.clients) toast.success(`Login PIN sent to ${d.sent} client${d.sent === 1 ? '' : 's'}.`)
      else toast.error(`Login PIN sent to ${d.sent} of ${d.clients} clients. Some emails could not be sent.`)
      onDone(); onClose()
    } catch (e) { setErr(e.message); setBusy(false) }
  }

  return (
    <Modal title="Send login PIN to clients" sub={project.name} size="max-w-md" onClose={onClose}>
      <div className="p-5 space-y-4">
        <div>
          <span className="block text-xs font-medium text-slate-600 mb-1.5">Clients ({all.length})</span>
          {all.length === 0 ? <p className="text-sm text-slate-400">No clients yet. Add one below.</p> : (
            <ul className="space-y-1.5 max-h-56 overflow-y-auto">
              {all.map(e => (
                <li key={e} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
                  <span className="inline-flex items-center gap-2 truncate"><Mail size={14} className="text-slate-400 shrink-0" />{e}</span>
                  {added.includes(e)
                    ? <button type="button" onClick={() => setAdded(a => a.filter(x => x !== e))} className="text-slate-400 hover:text-red-600 shrink-0" aria-label={`Remove ${e}`}><X size={14} /></button>
                    : <span className="text-[11px] uppercase tracking-wide text-slate-400 shrink-0">client</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <span className="block text-xs font-medium text-slate-600 mb-1">Add more clients</span>
          <div className="flex gap-2">
            <input value={draft} type="email" autoComplete="off" placeholder="client@company.com"
              onChange={e => { setDraft(e.target.value); if (err) setErr('') }}
              onKeyDown={e => { if (['Enter', ',', ';'].includes(e.key)) { e.preventDefault(); addDraft() } }}
              className="flex-1 rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />
            <Button variant="ghost" onClick={addDraft} disabled={!draft.trim()}>Add</Button>
          </div>
          {err && <span className="block text-xs text-red-600 mt-1">{err}</span>}
        </div>
        <p className="text-xs text-slate-500">{added.length ? 'Only the clients you added get' : 'Every client gets'} their 4-digit login PIN by email. Clients who already have a PIN keep the same one.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={send} disabled={busy || !all.length}>{busy ? 'Sending…' : 'Send login PIN'}</Button>
        </div>
      </div>
    </Modal>
  )
}

function AssignDialog({ project, onClose, onSaved }) {
  const [emps, setEmps] = useState([])
  // QA / testers are on every project automatically, so they're not listed or stored here.
  const [ids, setIds] = useState(project.members?.filter(m => !m.is_qa).map(m => m.id) || [])
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/employees/directory').then(d => setEmps(d.employees.filter(e => !e.is_qa && !['resigned', 'terminated', 'inactive'].includes(e.status)))).catch(e => toast.error(e.message)) }, [])
  const save = async () => {
    setBusy(true)
    try {
      const r = await api(`/project-master/${project.id}/members`, { method: 'PUT', body: { employee_ids: ids.map(Number) } })
      if (r.added && r.mailed < r.added) toast.error(`Team saved, but the project email reached only ${r.mailed} of ${r.added} new employee${r.added === 1 ? '' : 's'}.`)
      else toast.success(`Team for “${project.name}” saved.${r.added ? ` Project details emailed to ${r.mailed} new employee${r.mailed === 1 ? '' : 's'}.` : ''}`)
      onSaved()
    } catch (x) { setBusy(false); toast.error(x.message) }
  }
  return (
    <Modal title="Assign Employees" sub={project.name} onClose={onClose} size="max-w-lg">
      <div className="p-5 space-y-4">
        <MultiSelect inline label="Employees" value={ids} onChange={setIds} placeholder="Select employees"
          options={emps.map(e => ({ value: e.id, label: e.emp_no ? `${e.name} (${e.emp_no})` : e.name }))} />
        <p className="text-xs text-slate-500 flex items-center gap-1.5"><Users size={13} />{ids.length} selected. Newly assigned employees get an email with the project details{project.documents?.length ? ' and documents' : ''}.</p>
        <p className="text-xs text-slate-400">QA / testers are on every project automatically — no need to add them here.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </div>
    </Modal>
  )
}

// Type an email and press Enter (or comma) to add it.
function EmailsField({ value, onChange, error, onError }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const parts = draft.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean)
    if (!parts.length) return
    const bad = parts.find(x => !EMAIL.test(x))
    if (bad) { onError(`“${bad}” is not a valid email.`); return }
    onChange([...new Set([...value, ...parts])]); setDraft(''); onError(undefined)
  }
  return (
    <div>
      <span className="block text-xs font-medium text-slate-600 mb-1">Client Emails<span className="text-red-500"> *</span></span>
      <div className={`flex flex-wrap items-center gap-1.5 rounded-xl border px-2 py-1.5 bg-surface ${error ? 'border-red-300' : 'border-slate-200'}`}>
        {value.map(e => (
          <span key={e} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 text-xs font-medium">
            {e}<button type="button" onClick={() => onChange(value.filter(x => x !== e))} className="hover:text-red-600" aria-label={`Remove ${e}`}><X size={12} /></button>
          </span>
        ))}
        <input value={draft} onChange={e => { setDraft(e.target.value); if (error) onError(undefined) }} onBlur={add} type="email" autoComplete="off"
          onKeyDown={e => { if (['Enter', ',', ';'].includes(e.key)) { e.preventDefault(); add() } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1)) }}
          placeholder={value.length ? 'Add another email' : 'client@company.com'} className="flex-1 min-w-[160px] bg-transparent px-1 py-1 text-sm focus:outline-none" />
      </div>
      {error ? <span className="block text-xs text-red-600 mt-1">{error}</span>
        : <span className="block text-xs text-slate-400 mt-1">Press Enter after each email. Send each client their login PIN with the key button in the list.</span>}
    </div>
  )
}

export function ProjectForm({ project, onClose, onSaved }) {
  const [f, setF] = useState(() => {
    const init = { ...blank, ...project }
    for (const k of Object.keys(blank)) if (init[k] == null) init[k] = blank[k]
    return init
  })
  // The abbreviation follows the project name until someone types their own.
  const [prefixTouched, setPrefixTouched] = useState(!!project.ticket_prefix)
  const [showSecondary, setShowSecondary] = useState(!!(project.secondary_contact_person || project.secondary_contact_phone))
  const [types, setTypes] = useState([])
  const [newType, setNewType] = useState(null) // null = hidden, '' = typing
  const [files, setFiles] = useState([]) // new documents, uploaded after the project is saved
  const [docs, setDocs] = useState(project.documents || [])
  const fileRef = useRef(null)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k, v) => { setF(s => ({ ...s, [k]: v })); setErrors(e => (e[k] ? { ...e, [k]: undefined } : e)) }
  useEffect(() => { api('/project-master/types').then(d => setTypes(d.types)).catch(() => {}) }, [])

  const setName = v => { set('name', v); if (!prefixTouched) set('ticket_prefix', abbreviate(v)) }
  const addType = async () => {
    const name = (newType || '').trim()
    if (!name) return
    try { await api('/project-master/types', { method: 'POST', body: { name } }); setTypes(t => (t.includes(name) ? t : [...t, name])); set('project_type', name); setNewType(null) }
    catch (x) { toast.error(x.message) }
  }
  const pickFiles = e => {
    const list = [...(e.target.files || [])]
    e.target.value = ''
    const big = list.filter(x => x.size > MAX_DOC)
    if (big.length) toast.error(`${big.map(x => x.name).join(', ')} ${big.length === 1 ? 'is' : 'are'} larger than 2 MB.`)
    setFiles(fs => [...fs, ...list.filter(x => x.size <= MAX_DOC)])
  }
  const removeDoc = async d => {
    try { await api(`/project-master/${project.id}/documents/${d.id}`, { method: 'DELETE' }); setDocs(x => x.filter(y => y.id !== d.id)) }
    catch (x) { toast.error(x.message) }
  }

  const submit = async e => {
    e.preventDefault()
    const errs = {}
    if (!f.name.trim()) errs.name = 'Project Name is required.'
    if (!f.ticket_prefix) errs.ticket_prefix = 'Ticket Abbreviation is required.'
    if (!f.project_type) errs.project_type = 'Select the type of project.'
    if (!f.client_name.trim()) errs.client_name = 'Company Name is required.'
    if (!f.contact_person.trim()) errs.contact_person = 'Contact Person is required.'
    const pe = phoneError(f.contact_dial, f.contact_phone)
    if (pe) errs.contact_phone = pe
    const se = showSecondary ? phoneError(f.secondary_contact_dial, f.secondary_contact_phone) : ''
    if (se) errs.secondary_contact_phone = se
    if (showSecondary && f.secondary_contact_phone && !f.secondary_contact_person.trim()) errs.secondary_contact_person = 'Enter the secondary contact person.'
    if (!f.client_emails.length) errs.client_emails = 'Add at least one client email.'
    if (errors.client_emails) errs.client_emails = errors.client_emails
    if (Object.keys(errs).length) { setErrors(errs); return }
    setBusy(true)
    try {
      const body = {
        name: f.name, ticket_prefix: f.ticket_prefix, project_type: f.project_type, client_name: f.client_name, address: f.address,
        contact_person: f.contact_person, contact_dial: f.contact_phone ? f.contact_dial : '', contact_phone: f.contact_phone,
        secondary_contact_person: showSecondary ? f.secondary_contact_person : '', secondary_contact_dial: showSecondary && f.secondary_contact_phone ? f.secondary_contact_dial : '',
        secondary_contact_phone: showSecondary ? f.secondary_contact_phone : '', status: f.status, client_emails: f.client_emails,
      }
      const r = project.id ? await api(`/project-master/${project.id}`, { method: 'PUT', body }) : await api('/project-master', { method: 'POST', body })
      const id = project.id || r.id
      let failed = 0
      for (const file of files) { try { await apiUpload(`/project-master/${id}/documents`, file) } catch (x) { failed++; toast.error(`${file.name}: ${x.message}`) } }
      toast.success(`Project “${f.name}” ${project.id ? 'updated' : 'added'}.${files.length - failed ? ` ${files.length - failed} document${files.length - failed === 1 ? '' : 's'} uploaded.` : ''}`)
      onSaved(id)
    } catch (x) {
      setBusy(false)
      if (/abbreviation/i.test(x.message)) setErrors(e => ({ ...e, ticket_prefix: x.message }))
      else toast.error(x.message)
    }
  }

  return (
    <Modal title={project.id ? 'Edit Project' : 'Add Project'} onClose={onClose} size="max-w-2xl">
      <form onSubmit={submit} noValidate className="flex flex-col max-h-[85vh]">
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="grid sm:grid-cols-3 gap-4">
            <Input label="Project Name" req value={f.name} error={errors.name} onChange={e => setName(e.target.value)} placeholder="Enter project name" className="sm:col-span-2" />
            <Input label="Ticket Abbreviation" req value={f.ticket_prefix} error={errors.ticket_prefix} maxLength={10} placeholder="Enter abbreviation"
              onChange={e => { setPrefixTouched(true); set('ticket_prefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')) }} />
          </div>
          <div>
            <Dropdown label="Type of Project" required value={f.project_type} error={errors.project_type} onChange={v => set('project_type', v)} placeholder="Select type of project"
              options={types.map(t => ({ value: t, label: t }))} />
            {newType === null
              ? <button type="button" onClick={() => setNewType('')} className="mt-1.5 text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"><Plus size={12} />Add new type</button>
              : <div className="mt-2 flex gap-2">
                  <Input value={newType} onChange={e => setNewType(e.target.value)} maxLength={80} placeholder="Enter type of project" className="flex-1" autoFocus
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addType() } }} />
                  <Button type="button" variant="primary" onClick={addType}>Add</Button>
                  <Button type="button" variant="ghost" onClick={() => setNewType(null)}>Cancel</Button>
                </div>}
          </div>
          <Input label="Company Name" req value={f.client_name} error={errors.client_name} onChange={e => set('client_name', e.target.value)} placeholder="Enter company name" />
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Contact Person (Single Point of Contact)" req value={f.contact_person} error={errors.contact_person} onChange={e => set('contact_person', e.target.value)} placeholder="Enter contact person name" />
            <PhoneInput label="Contact Person No" dial={f.contact_dial} number={f.contact_phone} error={errors.contact_phone}
              onDial={v => set('contact_dial', v)} onNumber={v => set('contact_phone', v)} placeholder="Enter contact person no" />
          </div>
          {showSecondary ? (
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-600">Secondary Contact Person (optional)</span>
                <button type="button" onClick={() => { setShowSecondary(false); set('secondary_contact_person', ''); set('secondary_contact_phone', '') }}
                  className="text-slate-400 hover:text-red-600 p-1" aria-label="Remove secondary contact"><X size={14} /></button>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <Input label="Secondary Contact Person" value={f.secondary_contact_person} error={errors.secondary_contact_person} onChange={e => set('secondary_contact_person', e.target.value)} placeholder="Enter secondary contact person name" />
                <PhoneInput label="Secondary Contact No" dial={f.secondary_contact_dial} number={f.secondary_contact_phone} error={errors.secondary_contact_phone}
                  onDial={v => set('secondary_contact_dial', v)} onNumber={v => set('secondary_contact_phone', v)} placeholder="Enter secondary contact no" />
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setShowSecondary(true)} className="text-sm font-medium text-indigo-600 hover:underline inline-flex items-center gap-1.5">
              <UserRoundPlus size={15} />Add Secondary Contact Person
            </button>
          )}
          <EmailsField value={f.client_emails} onChange={v => set('client_emails', v)} error={errors.client_emails} onError={m => setErrors(e => ({ ...e, client_emails: m }))} />
          <div>
            <span className="block text-xs font-medium text-slate-600 mb-1">Documents <span className="font-normal text-slate-400">(optional · up to 2 MB each)</span></span>
            <input ref={fileRef} type="file" multiple hidden onChange={pickFiles} accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.zip" />
            <ul className="space-y-1.5 mb-2">
              {docs.map(d => (
                <li key={`d${d.id}`} className="flex items-center gap-2 text-sm">
                  <FileText size={14} className="text-slate-400" />
                  <a href={docUrl(project.id, d)} target="_blank" rel="noreferrer" className="flex-1 truncate text-indigo-600 hover:underline">{d.name}</a>
                  <span className="text-xs text-slate-400">{kb(d.size)}</span>
                  <button type="button" onClick={() => removeDoc(d)} className="text-slate-400 hover:text-red-600 p-0.5" aria-label={`Remove ${d.name}`}><X size={14} /></button>
                </li>
              ))}
              {files.map((x, i) => (
                <li key={`f${i}`} className="flex items-center gap-2 text-sm">
                  <FileText size={14} className="text-slate-400" />
                  <span className="flex-1 truncate text-slate-700">{x.name}</span>
                  <span className="text-xs text-slate-400">{kb(x.size)} · uploads on save</span>
                  <button type="button" onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600 p-0.5" aria-label={`Remove ${x.name}`}><X size={14} /></button>
                </li>
              ))}
            </ul>
            <Button type="button" onClick={() => fileRef.current?.click()}><Paperclip size={14} className="inline -mt-0.5 mr-1" />Upload Document</Button>
          </div>
          <Dropdown label="Status" value={f.status} onChange={v => set('status', v)}
            options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-200">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
    </Modal>
  )
}
