import { useEffect, useState } from 'react'
import { useAuth } from '../auth.jsx'
import { api } from '../lib/api.js'
import { Card } from '../components/ui.jsx'
import AllotOverview from './AllotOverview.jsx'

// Work Allotment: the allotted-work list (by employee, by date) with the Allot work button.
// Shown to people who can allot work; everyone's own tasks are on My Tasks.
export default function AllotWork() {
  const { user } = useAuth()
  const [perms, setPerms] = useState(null)
  useEffect(() => { api('/permissions/me').then(p => setPerms(p.modules?.work_allotment || {})).catch(() => setPerms({})) }, [])
  if (perms === null) return <Card className="p-8 text-center text-fg-3">Loading…</Card>
  if (!perms.create && !perms.edit) return <Card className="p-10 text-center"><p className="text-fg-3">You do not have access to allot work.</p></Card>
  return <AllotOverview user={user} perms={perms} />
}
