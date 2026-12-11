// Admins: every email the system tried to send, and why it failed if it did.
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api } from '../lib/api.js'
import { fmtDT } from '../lib/tickets.jsx'
import { toast } from '../lib/toast.js'
import { Card, Button, PageHeader, Table } from '../components/ui.jsx'

const STATUS = {
  sent: { label: 'Sent', color: 'var(--t-ok)' },
  failed: { label: 'Failed', color: 'var(--t-off)' },
  not_sent: { label: 'Not sent', color: 'var(--t-fg-3)' },
}
const FILTERS = [r => r.to_addr, r => r.subject, { select: true, get: r => STATUS[r.status]?.label }, null, null]

export default function EmailLogs() {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = () => { setBusy(true); return api('/email-logs').then(setData).catch(e => toast.error(e.message)).finally(() => setBusy(false)) }
  useEffect(() => { load() }, [])

  return (
    <div className="max-w-6xl">
      <PageHeader title="Email logs" sub={data ? `The latest 500 emails. ${data.failed_7d} failed in the last 7 days.` : 'Every email the tracker tried to send.'}
        actions={<Button onClick={load} disabled={busy}><RefreshCw size={14} className={`mr-1 ${busy ? 'animate-spin' : ''}`} />Refresh</Button>} />
      {!data ? <Card className="p-8 text-center text-fg-3">Loading…</Card> : !data.logs.length ? (
        <Card className="p-10 text-center text-fg-3">No emails logged yet.</Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          <Table head={['To', 'Subject', 'Status', 'Error', 'When']} rows={data.logs} filters={FILTERS} pageSize={25}
            render={r => (
              <tr key={r.id} className={r.status === 'failed' ? 'bg-off/5' : ''}>
                <td className="max-w-[260px]"><div className="truncate text-fg" title={r.to_addr}>{r.to_addr}</div>{r.cc_addr && <div className="truncate text-xs text-fg-3" title={r.cc_addr}>cc {r.cc_addr}</div>}</td>
                <td className="max-w-[320px]"><div className="truncate text-fg-2" title={r.subject}>{r.subject}</div></td>
                <td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: STATUS[r.status]?.color }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: STATUS[r.status]?.color }} />{STATUS[r.status]?.label}
                  </span>
                </td>
                <td className="max-w-[360px] text-xs text-fg-2 break-words">{r.error || '—'}</td>
                <td className="whitespace-nowrap text-xs text-fg-3">{fmtDT(r.created_at)}</td>
              </tr>
            )} />
        </Card>
      )}
    </div>
  )
}
