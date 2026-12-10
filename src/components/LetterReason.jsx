// The Reason box of a leave / permission request.
// The person types anything first (a few words, typos are fine). "Write with AI" turns it into the
// Email Subject and a short letter:
//   Dear Sir/Madam,
//   <body>
//   Yours faithfully,
//   <Name>
//   <Role>
// Everything stays editable afterwards. Without AI, the typed text is wrapped in the same letter on submit.
import { useEffect, useState } from 'react'
import { Sparkles, RotateCcw } from 'lucide-react'
import { api } from '../lib/api.js'
import { toast } from '../lib/toast.js'

// After the first write, the person can curate the letter with these.
const STYLES = [['polish', 'Polish'], ['formal', 'More formal'], ['shorter', 'Shorter'], ['simpler', 'Simpler'], ['warmer', 'Warmer'], ['write', 'Rewrite']]

const GREETING = 'Dear Sir/Madam,'
const SIGNOFF = /^\s*yours\s+(faithfully|thankfully|sincerely|truly)\s*,?\s*$/i

export const letterTemplate = (name, role, body = '') => `${GREETING}\n\n${body}\n\nYours faithfully,\n${name || ''}${role ? `\n${role}` : ''}\n${COMPANY}`
export const COMPANY = 'ImagiNET Ventures Pvt. Ltd.'

// { head, body, tail }: the greeting line, what is between, and the sign-off block.
export function splitLetter(text) {
  const lines = String(text || '').split('\n')
  const gi = lines.findIndex(l => /^\s*dear\b/i.test(l))
  const si = lines.findIndex(l => SIGNOFF.test(l))
  const start = gi >= 0 ? gi + 1 : 0
  const end = si >= 0 && si >= start ? si : lines.length
  return { head: lines.slice(0, start).join('\n'), body: lines.slice(start, end).join('\n').trim(), tail: lines.slice(end).join('\n') }
}

// The letter's own text, without greeting and sign-off.
export const letterBody = text => splitLetter(text).body

// What gets sent: already a letter stays as is; plain typed text is wrapped in the letter.
export const asLetter = (text, sig) => /^\s*dear\b/i.test(String(text || '')) ? text : letterTemplate(sig?.name, sig?.role, String(text || '').trim())

export function LetterReason({ value, onChange, onSubject, onFacts, kind = 'leave', details, sig, error, label = 'Reason', req }) {
  const [busy, setBusy] = useState(null) // the style being applied
  const [before, setBefore] = useState(null) // what the person typed, so "Undo" can bring it back
  const enough = letterBody(value).length >= 3

  const written = before != null
  const write = async (style = 'write') => {
    if (!enough || busy) return
    setBusy(style)
    try {
      const out = await api('/leaves/write', { method: 'POST', body: { text: letterBody(value), kind, style, today: (d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date()), ...(details && { details }) } })
      if (!written) setBefore(value) // Undo goes back to what the person typed
      onChange(letterTemplate(sig?.name, sig?.role, out.body))
      if (style === 'write' || !written) onSubject?.(out.subject)
      if (style === 'write') onFacts?.(out)
      if (!written) toast.success(onFacts ? 'Filled in from what you wrote. Check the type, dates and letter.' : 'Subject and letter written. Change anything you like.')
    } catch (x) { toast.error(x.message) } finally { setBusy(null) }
  }

  return (
    <div>
      <span className="flex items-center justify-between gap-2 mb-1">
        <span className="text-xs font-medium text-fg-2">{label}{req && <span className="text-off"> *</span>}</span>
        {before != null && !busy && (
          <button type="button" onClick={() => { onChange(before); setBefore(null) }} className="inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg">
            <RotateCcw size={12} />Undo AI
          </button>)}
      </span>
      <div className={`rounded-xl border bg-surface focus-within:border-violet ${error ? 'border-off' : 'border-line'}`}>
        <textarea rows={8} value={value} maxLength={3000} onChange={e => { onChange(e.target.value); if (before != null && !e.target.value) setBefore(null) }}
          placeholder={kind === 'leave' ? 'Type why, in your own words. e.g. sister marriage in madurai, back on monday' : 'Type why, in your own words. e.g. doctor checkup for my mother'}
          className="block w-full resize-y rounded-t-xl bg-transparent px-3.5 py-3 text-sm leading-relaxed text-fg outline-none placeholder:text-fg-3" />
        {written ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-3 py-2">
            <span className="inline-flex items-center gap-1 text-xs text-fg-3 mr-1"><Sparkles size={13} className="text-violet" />Make it</span>
            {STYLES.map(([k, l]) => (
              <button key={k} type="button" onClick={() => write(k)} disabled={!enough || !!busy}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition disabled:opacity-40 ${busy === k ? 'border-violet bg-violet-tint text-violet-strong' : 'border-line text-fg-2 hover:border-violet hover:text-fg'}`}>
                {busy === k && <span className="w-2.5 h-2.5 rounded-full border-2 border-violet/40 border-t-violet animate-spin" />}{l}
              </button>))}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2">
            <span className="text-xs text-fg-3">{busy ? 'Writing your subject and letter…' : enough ? 'Ready. The AI fills the subject and the letter.' : 'Type a few words first.'}</span>
            <button type="button" onClick={() => write()} disabled={!enough || !!busy}
              className="inline-flex items-center gap-1.5 rounded-lg grad-brand px-3 py-1.5 text-xs font-medium text-white shadow-glow transition hover:-translate-y-px disabled:opacity-40 disabled:hover:translate-y-0 disabled:shadow-none">
              {busy ? <span className="w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin" /> : <Sparkles size={13} />}Write with AI
            </button>
          </div>)}
      </div>
      {error && <span className="block text-xs mt-1 text-off">{error}</span>}
    </div>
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
