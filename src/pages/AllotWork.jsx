import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, ListPlus } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader } from '../components/ui.jsx'
import AllotWorkForm from '../components/AllotWorkForm.jsx'

// Work Allotment: a page of its own for allotting work. The allotted work is seen on Tasks (/work-allotment).
export default function AllotWork() {
  const [perms, setPerms] = useState(null)
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(null) // last saved allotment, for the Undo toast
  const timer = useRef(null)

  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.work_allotment || {})).catch(() => setPerms({})) }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  const saved = r => {
    setOpen(false); setDone(r)
    clearTimeout(timer.current); timer.current = setTimeout(() => setDone(null), 8000)
  }
  const undo = async () => {
    const id = done?.id
    setDone(null); clearTimeout(timer.current)
    try { await api(`/work-allotments/${id}`, { method: 'DELETE' }); toast.success('Allotment undone.') }
    catch (e) { toast.error(e.message) }
  }

  if (perms === null) return <Card className="p-8 text-center text-fg-3">Loading…</Card>
  if (!perms.create) return <Card className="p-10 text-center"><p className="text-fg-3">You do not have access to allot work.</p></Card>

  return (
    <div>
      <PageHeader title="Work Allotment" sub="Give projects their people for today. Tasks are optional."
        actions={<Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} className="inline -mt-0.5 mr-1" />Allot work</Button>} />

      <Card className="p-10 text-center">
        <ListPlus size={28} className="mx-auto text-fg-3 mb-2" />
        <p className="text-fg-2">Use <b>Allot work</b> above. It starts from the last working day, so you change only what's different.</p>
        <p className="text-sm text-fg-3 mt-1">Allotted work shows on <Link to="/work-allotment" className="font-semibold text-violet hover:underline">Tasks</Link>.</p>
      </Card>

      {open && <AllotWorkForm item={null} onClose={() => setOpen(false)} onSaved={saved} />}

      {done && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-24 md:bottom-7 z-50 flex items-center gap-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-xl">
          <span className="w-2 h-2 rounded-full bg-ok" />
          <span className="text-fg">Allotted {done.projects} project{done.projects === 1 ? '' : 's'} to {done.people} {done.people === 1 ? 'person' : 'people'}{done.works ? ` with ${done.works} task${done.works === 1 ? '' : 's'}` : ''}.</span>
          <Link to="/work-allotment" className="font-medium text-violet hover:underline">View</Link>
          <button onClick={undo} className="font-medium text-violet hover:underline">Undo</button>
        </div>
      )}
    </div>
  )
}
