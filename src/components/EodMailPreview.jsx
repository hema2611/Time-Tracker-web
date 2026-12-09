// The exact EOD email the admins will get, built by the server (POST /eods/preview) from my saved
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

// Header line (subject + recipients) and the rendered email in a sandboxed frame.
export function EodMailFrame({ preview, height = 460 }) {
  if (preview.loading) return <div className="skeleton rounded-xl" style={{ height }} aria-label="Loading preview" />
  if (preview.error) return <p className="text-sm text-red-600">{preview.error}</p>
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 space-y-0.5">
        <div className="flex items-center gap-1.5"><Mail size={12} /><span className="font-semibold text-slate-700">{preview.subject}</span></div>
        <div>To: {preview.recipients ? `${preview.recipients} admin${preview.recipients === 1 ? '' : 's'}` : 'the admins'}</div>
      </div>
      <iframe title="EOD email preview" sandbox="" srcDoc={preview.html} className="w-full bg-[#F3F0F8] block" style={{ height, border: 0 }} />
    </div>
  )
}
