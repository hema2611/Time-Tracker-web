// The Reason box of a leave / permission request, written as a short letter:
//   Dear Sir/Madam,
//   <body the person types>
//   Yours faithfully,
//   <Name>
//   <Role>
// With the AI assistant on (default), the body is corrected into clear, polite English a moment
// after the person stops typing, and again when they leave the box.
import { useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'

const GREETING = 'Dear Sir/Madam,'
const SIGNOFF = /^\s*yours\s+(faithfully|thankfully|sincerely|truly)\s*,?\s*$/i
const PAUSE_MS = 1800

export const letterTemplate = (name, role) => `${GREETING}\n\n\n\nYours faithfully,\n${name || ''}${role ? `\n${role}` : ''}`

// { head, body, tail }: the greeting line, what is between, and the sign-off block.
export function splitLetter(text) {
  const lines = String(text || '').split('\n')
  const gi = lines.findIndex(l => /^\s*dear\b/i.test(l))
  const si = lines.findIndex(l => SIGNOFF.test(l))
  const start = gi >= 0 ? gi + 1 : 0
  const end = si >= 0 && si >= start ? si : lines.length
  return { head: lines.slice(0, start).join('\n'), body: lines.slice(start, end).join('\n').trim(), tail: lines.slice(end).join('\n') }
}
const joinLetter = ({ head, body, tail }) => [head, '', body, '', tail].join('\n').replace(/^\n+/, '')

// The letter's own text, without greeting and sign-off: '' when only the template is there.
export const letterBody = text => splitLetter(text).body

export function LetterReason({ value, onChange, kind = 'leave', error, label = 'Reason', req }) {
  const [ai, setAi] = useState(() => localStorage.getItem('leave.ai') !== 'off')
  const [busy, setBusy] = useState(false)
  const done = useRef('') // the last body the AI returned (or was asked about), so it is not sent twice
  const box = useRef(null)
  const caret = useRef(null) // where to put the cursor after a correction
  const latest = useRef(value)
  latest.current = value
  useEffect(() => { localStorage.setItem('leave.ai', ai ? 'on' : 'off') }, [ai])

  const polish = async () => {
    const parts = splitLetter(latest.current)
    if (!ai || busy || parts.body.length < 4 || parts.body === done.current) return
    done.current = parts.body
    setBusy(true)
    try {
      const { text } = await api('/leaves/polish', { method: 'POST', body: { text: parts.body, kind } })
      // Only apply when the person has not typed more in the meantime.
      if (text && splitLetter(latest.current).body === parts.body) {
        const fixed = text.trim()
        const cur = splitLetter(latest.current)
        const next = joinLetter({ ...cur, body: fixed })
        done.current = fixed
        // Keep typing where you were: right after the corrected text (on a new space), before the sign-off.
        const start = next.indexOf(fixed)
        // Typing in the middle keeps the same distance from the end of the reason; at the end stays at the end.
        const el = box.current
        const oldEnd = latest.current.indexOf(parts.body) + parts.body.length
        const back = el && document.activeElement === el ? Math.max(0, oldEnd - el.selectionStart) : 0
        caret.current = start >= 0 ? Math.max(start, start + fixed.length - back) : null
        onChange(next)
      }
    } catch (x) { toast.error(x.message); setAi(false) } finally { setBusy(false) }
  }

  // Put the cursor back at the end of the corrected reason (only if the box still has focus).
  useEffect(() => {
    const el = box.current, at = caret.current
    if (el == null || at == null) return
    caret.current = null
    if (document.activeElement === el) el.setSelectionRange(at, at)
  }, [value])

  // Correct after a pause in typing.
  useEffect(() => {
    if (!ai) return
    const t = setTimeout(polish, PAUSE_MS)
    return () => clearTimeout(t)
  }, [value, ai])

  return (
    <label className="block">
      <span className="flex items-center justify-between gap-2 mb-1">
        <span className="text-xs font-medium text-slate-600">{label}{req && <span className="text-red-500"> *</span>}</span>
        <span className="inline-flex items-center gap-2 text-xs text-slate-500">
          {busy
            ? <span className="inline-flex items-center gap-1 text-violet"><span className="w-3 h-3 rounded-full border-2 border-violet-300 border-t-violet-600 animate-spin" />Correcting…</span>
            : <span className="inline-flex items-center gap-1"><Sparkles size={13} className="text-violet" />AI Assistant</span>}
          <button type="button" role="switch" aria-checked={ai} aria-label="AI Assistant" onClick={() => setAi(v => !v)}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${ai ? 'bg-violet-600' : 'bg-slate-300'}`}>
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${ai ? 'translate-x-4' : 'translate-x-0.5'}`} />
          </button>
        </span>
      </span>
      <textarea ref={box} rows={9} value={value} maxLength={3000} onChange={e => onChange(e.target.value)} onBlur={polish}
        placeholder={letterTemplate('Your Name', 'Your Role')}
        className={`w-full rounded-xl border bg-surface px-3 py-2.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-100 ${error ? 'border-red-300' : 'border-slate-200'}`} />
      <span className={`block text-xs mt-1 ${error ? 'text-red-600' : 'text-slate-400'}`}>
        {error || (ai ? 'Write your reason between the greeting and the sign-off. The AI Assistant corrects it as you type.' : 'Write your reason between the greeting and the sign-off.')}
      </span>
    </label>
  )
}

// The signed-in person's name and role for the sign-off.
export function useSignature() {
  const [sig, setSig] = useState(null)
  useEffect(() => {
    api('/employees/me').then(d => setSig({ name: d.profile?.name || '', role: d.profile?.role_name || '' })).catch(() => setSig({ name: '', role: '' }))
  }, [])
  return sig
}
