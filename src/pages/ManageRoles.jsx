import { useEffect, useMemo, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Pill, Button, PageHeader, useTableTools } from '../components/ui.jsx'

// Configuration → Manage Roles: pick a role on the left, set what it can view / create / edit on the right.
// (Used to be a pop-up behind the shield icon in the Role Master list.) Admin only.
export default function ManageRoles() {
  const [mode, setMode] = useState('role') // 'role' = role-wise access, 'user' = special access for one person
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [selected, setSelected] = useState(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    setLoading(true); setSelected(null); setRoles([]); setErr('')
    const load = mode === 'role'
      ? api('/roles').then(d => d.roles)
      : api('/permissions/users').then(d => d.users.map(u => ({ ...u, sub: [u.role_name || 'No role', u.department_name].filter(Boolean).join(' · ') })))
    load.then(list => { setRoles(list); if (list.length) setSelected({ ...list[0], _mode: mode }) })
      .catch(e => setErr(e.message)).finally(() => setLoading(false))
  }, [mode])

  const shown = roles.filter(r => `${r.name} ${r.department_name || ''} ${r.role_name || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
  const list = useTableTools(shown, [], 20) // paging; the search box above is its filter
  // If the search hides the selected one, show the first match instead (or nothing).
  useEffect(() => { if (!loading && !shown.some(r => r.id === selected?.id)) setSelected(shown[0] ? { ...shown[0], _mode: mode } : null) }, [search, roles])

  // On desktop the page fits the window; only the two cards scroll inside (main has 3.5rem top+bottom padding).
  return (
    <div className="lg:h-[calc(100dvh-3.5rem)] lg:flex lg:flex-col">
      <PageHeader title="Manage Roles" sub={mode === 'role' ? 'Choose a role, then set which modules it can view, create and edit.' : 'Give one person special access on top of what their role already allows.'}
        actions={<div className="inline-flex rounded-xl border border-slate-200 p-1 bg-surface-2">
          {[['role', 'Role-wise access'], ['user', 'User-wise special access']].map(([k, label]) => (
            <button key={k} onClick={() => setMode(k)} className={`px-3 py-1.5 rounded-lg text-sm ${mode === k ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-indigo-600'}`}>{label}</button>
          ))}
        </div>} />
      {err && <p className="text-red-600 text-sm mb-3">{err}</p>}
      <div className="grid gap-4 lg:grid-cols-[280px_1fr] lg:flex-1 lg:min-h-0">
        <Card className="p-0 overflow-hidden flex flex-col max-h-[60vh] lg:max-h-none lg:min-h-0">
          <div className="p-3 border-b border-slate-200">
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={mode === 'role' ? 'Search roles' : 'Search people'}
              className="w-full rounded-lg border border-slate-200 bg-surface-2 px-3 py-2 text-sm" />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {loading ? <p className="p-6 text-center text-slate-400">Loading…</p>
              : shown.length === 0 ? <p className="p-6 text-center text-slate-400">No roles found.</p>
              : list.rows.map(r => (
                <button key={r.id} onClick={() => setSelected({ ...r, _mode: mode })}
                  className={`w-full text-left px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 ${selected?.id === r.id ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-50'}`}>
                  <span><span className="block font-medium">{r.name}</span><span className="block text-xs text-slate-400">{mode === 'role' ? (r.department_name || '—') : r.sub}</span></span>
                  {mode === 'role' && r.status !== 'active' && <Pill tone="neutral">Inactive</Pill>}
                  {mode === 'user' && r.special_count > 0 && <Pill tone="ok">Special</Pill>}
                </button>
              ))}
          </div>
          {list.pager && <div className="border-t border-slate-200 [&>div]:px-2">{list.pager}</div>}
        </Card>
        {/* Only a pick made in the current tab: right after switching tabs the old pick is a role id
            in the people tab (or the reverse), which would ask the server for the wrong thing. */}
        {selected?._mode === mode
          ? <PermissionsEditor key={`${mode}-${selected.id}`} role={selected} mode={mode} />
          : !loading && <Card className="p-8 text-center text-slate-400">{mode === 'role' ? 'Pick a role to set its access.' : 'Pick a person to give special access.'}</Card>}
      </div>
    </div>
  )
}

function PermissionsEditor({ role, mode }) {
  const base = mode === 'role' ? `/permissions/roles/${role.id}` : `/permissions/users/${role.id}`
  const [modules, setModules] = useState([])
  const [perms, setPerms] = useState({})
  const [fromRole, setFromRole] = useState({}) // user-wise: what their role already gives (shown ticked, locked)
  const [saved, setSaved] = useState('{}')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    api(base).then(d => { setModules(d.modules); setPerms(d.permissions); setFromRole(d.rolePermissions || {}); setSaved(JSON.stringify(d.permissions)) })
      .catch(e => toast.error(e.message)).finally(() => setLoading(false))
  }, [base])
  const locked = (key, a) => mode === 'user' && !!fromRole[key]?.[a]
  const can = (key, a) => (modules.find(m => m.key === key)?.actions || ['create', 'edit', 'view']).includes(a)
  const allOf = (key, value) => ({ view: value, create: value && can(key, 'create'), edit: value && can(key, 'edit') })
  const toggle = (key, action, value) => setPerms(p => ({ ...p, [key]: { ...p[key], view: action === 'view' ? value : (p[key]?.view || value), [action]: value } }))
  const all = (items, checked) => setPerms(p => ({ ...p, ...Object.fromEntries(items.map(m => [m.key, allOf(m.key, checked)])) }))
  const clean = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { view: !!v.view, create: !!v.create, edit: !!v.edit }]))
  const dirty = JSON.stringify(clean(perms)) !== JSON.stringify(clean(JSON.parse(saved)))
  const save = async () => {
    setBusy(true)
    try { await api(base, { method: 'PUT', body: { permissions: clean(perms) } }); setSaved(JSON.stringify(clean(perms))); setPerms(clean(perms)); toast.success(`Access saved for ${role.name}.`) }
    catch (e) { toast.error(e.message) }
    finally { setBusy(false) }
  }
  const groups = [...new Set(modules.map(m => m.group))]
  const anyAccess = k => ['create', 'edit', 'view'].some(a => !!perms[k]?.[a] || locked(k, a))
  const modFilters = useMemo(() => [
    { select: true, get: m => m.group },
    m => `${m.label} ${m.hint || ''}`,
    { select: true, get: m => (anyAccess(m.key) ? 'Has access' : 'No access') },
  ], [perms, fromRole, mode])
  const t = useTableTools(modules, modFilters, 50)
  return (
    <Card className="p-0 overflow-hidden flex flex-col lg:min-h-0">
      <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <h2 className="font-semibold flex items-center gap-2"><ShieldCheck size={18} className="text-indigo-600" />{role.name}<span className="text-sm font-normal text-slate-400">{mode === 'role' ? role.department_name : role.sub}</span></h2>
        <div className="flex gap-2">
          <Button variant="ghost" disabled={!dirty || busy} onClick={() => setPerms(JSON.parse(saved))}>Reset</Button>
          <Button variant="primary" disabled={!dirty || busy || loading} onClick={save}>{busy ? 'Saving…' : 'Save access'}</Button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
        {loading ? <p className="text-center text-slate-400 py-8">Loading access…</p> : mode === 'user'
          ? <UserExtraAccess person={role} perms={perms} setPerms={setPerms} fromRole={fromRole} />
          : <>
          <div className="flex items-start justify-end gap-2 -mt-2">
            {t.open && <div className="flex-1 grid gap-2 sm:grid-cols-3">
              {[['Group'], ['Module'], ['Access']].map(([h], i) => <label key={h} className="text-xs text-slate-500">{h}{t.field(i, h)}</label>)}
            </div>}
            <div className="[&>div]:p-0">{t.toolbar}</div>
          </div>
          {t.empty}
          {groups.filter(g => t.rows.some(m => m.group === g)).map(group => {
          const items = t.rows.filter(m => m.group === group)
          const has = (k, a) => !!perms[k]?.[a] || locked(k, a)
          const full = k => ['create', 'edit', 'view'].every(a => !can(k, a) || has(k, a))
          const enabled = items.every(m => full(m.key))
          return <section key={group} className="overflow-hidden rounded-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3"><h3 className="font-semibold">{group}</h3><label className="flex items-center gap-2 text-sm text-sky-700"><input type="checkbox" checked={enabled} onChange={e => all(items, e.target.checked)} />Allow All</label></div>
            <table className="w-full text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-sky-700"><tr><th className="px-4 py-2 text-left text-slate-400">Module</th>{['create', 'edit', 'view'].map(a => <th key={a} className="px-4 py-2">{a}</th>)}<th className="px-4 py-2">Allow all</th></tr></thead><tbody>{items.map(m => { const checked = full(m.key); return <tr key={m.key} className="even:bg-slate-50"><td className="px-4 py-2 text-sky-700">{m.label}{m.hint && <span className="block text-xs text-slate-400">{m.hint}</span>}</td>{['create', 'edit', 'view'].map(a => <td key={a} className="text-center">{!can(m.key, a) ? <span className="text-slate-300" title="Not used on this screen">—</span> : <input aria-label={`${m.label} ${a}`} type="checkbox" checked={has(m.key, a)} disabled={locked(m.key, a)} title={locked(m.key, a) ? 'Given by the role' : undefined} className={locked(m.key, a) ? 'opacity-50' : ''} onChange={e => toggle(m.key, a, e.target.checked)} />}</td>)}<td className="text-center"><input aria-label={`${m.label} allow all`} type="checkbox" checked={checked} onChange={e => setPerms(p => ({ ...p, [m.key]: allOf(m.key, e.target.checked) }))} /></td></tr> })}</tbody></table>
          </section>
        })}
          {t.pager && <div className="rounded-xl border border-slate-200">{t.pager}</div>}
          </>}
      </div>
    </Card>
  )
}

// User-wise: only a few special powers can be given to one person, on top of their role.
// Each one is stored as normal module permissions (leave edit, work allotment create + edit).
const SPECIALS = [
  { id: 'manage_leaves', module: 'leave', acts: ['edit'], label: 'Approve leaves',
    desc: "See the team's leave and permission requests and approve or decline them." },
  { id: 'leave_types', module: 'leave_types', acts: ['edit'], label: 'Manage leave types',
    desc: 'Add or change leave types and how many days each person gets per year.' },
  { id: 'work_allotment', module: 'work_allotment', acts: ['create', 'edit'], label: 'Work allotment',
    desc: "Allot work to others and see or change everyone's allotted work." },
  { id: 'tickets_for_others', module: 'tickets_for_others', acts: ['create'], label: 'Raise tickets for others',
    desc: 'Assign a new ticket to someone else. Without it, a ticket they raise is assigned to themselves.' },
]

function UserExtraAccess({ person, perms, setPerms, fromRole }) {
  const on = (sp, src) => sp.acts.every(a => !!src[sp.module]?.[a])
  const flip = (sp, v) => setPerms(p => {
    const cur = { ...(p[sp.module] || {}) }
    for (const a of sp.acts) cur[a] = v
    cur.view = v || !!cur.create || !!cur.edit
    return { ...p, [sp.module]: cur }
  })
  return <div className="space-y-3">
    <p className="text-sm text-slate-500">{person.name} gets everything their role <b>{person.role_name || '—'}</b> allows. Turn on a special access below to give them more.</p>
    {SPECIALS.map(sp => {
      const byRole = on(sp, fromRole)
      const checked = byRole || on(sp, perms)
      return <label key={sp.id} className={`flex items-center justify-between gap-4 rounded-xl border px-5 py-4 ${checked ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-200'} ${byRole ? 'opacity-70' : 'cursor-pointer'}`}>
        <span><span className="block font-semibold">{sp.label}</span><span className="block text-sm text-slate-500">{sp.desc}</span>
          {byRole && <span className="block text-xs text-slate-400 mt-1">Already given by the role.</span>}</span>
        <input type="checkbox" role="switch" className="h-5 w-5 accent-indigo-600 shrink-0" checked={checked} disabled={byRole} onChange={e => flip(sp, e.target.checked)} aria-label={sp.label} />
      </label>
    })}
  </div>
}
