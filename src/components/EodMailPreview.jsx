// The EOD the admins will get, built by the server (POST /eods/preview) from my saved
// EODs plus any points not saved yet (items). Shown before Submit and before checking out.
import { useEffect, useState } from 'react'
import { Mail } from 'lucide-react'
import { api } from '../lib/api.js'

export function useEodPreview(items, note, enabled = true) {
  const [state, setState] = useState({ loading: true })
  const key = JSON.stringify(items || [])
  useEffect(() => {
    if (!enabled) return
    let live = true
    setState({ loading: true })
    api('/eods/preview', { method: 'POST', body: { items: items || [], ...(note ? { note } : {}) } })
      .then(r => live && setState({ loading: false, ...r }))
      .catch(e => live && setState({ loading: false, error: e.message }))
    return () => { live = false }
  }, [key, note, enabled]) // eslint-disable-line react-hooks/exhaustive-deps
  return state
}

// Just the EOD content (projects and points), not the email layout. Points sent earlier today are dimmed.
export function EodMailFrame({ preview, height = 460 }) {
  if (preview.loading) return <div className="skeleton rounded-xl" style={{ height: Math.min(height, 200) }} aria-label="Loading preview" />
  if (preview.error) return <p className="text-sm text-red-600">{preview.error}</p>
  const reports = preview.reports || []
  return (
    <div className="rounded-xl border border-line overflow-auto" style={{ maxHeight: height }}>
      <div className="px-4 py-2.5 border-b border-line text-xs text-fg-3 flex items-center gap-1.5">
        <Mail size={12} />Goes to {preview.recipients ? `${preview.recipients} admin${preview.recipients === 1 ? '' : 's'}` : 'the admins'}
      </div>
      {!reports.length ? <p className="p-4 text-sm text-fg-3">Nothing to send yet.</p> : (
        <div className="divide-y divide-line">
          {reports.map(r => (
            <section key={r.project_name} className="px-4 py-3">
              <h4 className="text-sm font-semibold text-fg mb-1.5">{r.project_name}</h4>
              <ul className="list-disc pl-5 space-y-1 text-sm text-fg-2">
                {r.points.map((pt, i) => <li key={i} className={i < (r.from || 0) ? 'opacity-50' : ''}>{pt}{i < (r.from || 0) && <span className="text-xs text-fg-3"> (sent earlier)</span>}</li>)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
