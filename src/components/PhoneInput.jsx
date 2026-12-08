// Phone number with a searchable country-code list (country data from libphonenumber-js).
//   <PhoneInput label="Contact Person No" dial={f.contact_dial} number={f.contact_phone}
//     onDial={v => set('contact_dial', v)} onNumber={v => set('contact_phone', v)} />
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { getCountries, getCountryCallingCode, validatePhoneNumberLength, isValidPhoneNumber, getExampleNumber } from 'libphonenumber-js'
import mobileExamples from 'libphonenumber-js/mobile/examples'

const flag = iso => iso.toUpperCase().replace(/./g, c => String.fromCodePoint(127397 + c.charCodeAt(0)))
const names = typeof Intl !== 'undefined' && Intl.DisplayNames ? new Intl.DisplayNames(['en'], { type: 'region' }) : null
// Every country once: { iso, name, dial: '+91', flag }, India first, then by name.
export const COUNTRIES = getCountries()
  .map(iso => ({ iso, name: names?.of(iso) || iso, dial: `+${getCountryCallingCode(iso)}`, flag: flag(iso) }))
  .sort((a, b) => (a.iso === 'IN' ? -1 : b.iso === 'IN' ? 1 : a.name.localeCompare(b.name)))

function CodePicker({ dial, onDial, error }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = e => { if (!box.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const current = COUNTRIES.find(c => c.dial === dial)
  const list = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^\+/, '')
    if (!t) return COUNTRIES
    return COUNTRIES.filter(c => c.name.toLowerCase().includes(t) || c.dial.slice(1).startsWith(t) || c.iso.toLowerCase() === t)
  }, [q])
  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setOpen(o => !o)} aria-label="Country code"
        className={`h-10 px-2.5 rounded-xl border bg-surface flex items-center gap-1.5 text-sm text-slate-800 ${error ? 'border-red-300' : 'border-slate-200'}`}>
        {current ? <><span>{current.flag}</span><span className="tabular-nums">{current.dial}</span></> : <span className="text-slate-400">Code</span>}
        <ChevronDown size={14} className="text-slate-400" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-72 rounded-xl border border-slate-200 bg-surface shadow-lg">
          <div className="p-2 border-b border-slate-100 flex items-center gap-2">
            <Search size={14} className="text-slate-400" />
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search country or code"
              className="flex-1 bg-transparent text-sm focus:outline-none" />
          </div>
          <ul className="max-h-60 overflow-y-auto py-1">
            {list.map(c => (
              <li key={c.iso}>
                <button type="button" onClick={() => { onDial(c.dial); setOpen(false); setQ('') }}
                  className={`w-full px-3 py-1.5 flex items-center gap-2 text-left text-sm hover:bg-slate-50 ${c.dial === dial ? 'text-indigo-600 font-medium' : 'text-slate-700'}`}>
                  <span>{c.flag}</span><span className="flex-1 truncate">{c.name}</span><span className="tabular-nums text-slate-400">{c.dial}</span>
                </button>
              </li>
            ))}
            {!list.length && <li className="px-3 py-2 text-sm text-slate-400">No country found</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

export function PhoneInput({ label, req, dial, number, onDial, onNumber, error, placeholder = 'Enter contact no', className = '' }) {
  return (
    <div className={className}>
      {label && <span className="block text-xs font-medium text-slate-600 mb-1">{label}{req && <span className="text-red-500"> *</span>}</span>}
      <div className="flex gap-2">
        <CodePicker dial={dial} onDial={onDial} error={error} />
        <input value={number || ''} inputMode="tel" maxLength={15} onChange={e => onNumber(e.target.value.replace(/\D/g, ''))} placeholder={placeholder}
          className={`h-10 flex-1 min-w-0 rounded-xl border bg-surface px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-100 ${error ? 'border-red-300' : 'border-slate-200'}`} />
      </div>
      {error ? <span className="block text-xs text-red-600 mt-1">{error}</span>
        : phoneDigits(dial) && <span className="block text-xs text-slate-400 mt-1">{phoneDigits(dial)} digits allowed for {dial}{number ? ` · ${number.length} entered` : ''}</span>}
    </div>
  )
}

// '' when the number fits the country's length rules, else a message.
// Digits in a mobile number for a dial code, e.g. '+91' -> 10 (null if unknown).
export function phoneDigits(dial) {
  const c = COUNTRIES.find(x => x.dial === dial)
  try { return c ? getExampleNumber(c.iso, mobileExamples)?.nationalNumber.length || null : null } catch { return null }
}

// '' when the number fits the country's rules, else a message naming the allowed digits.
export function phoneError(dial, no) {
  if (!no) return ''
  const c = COUNTRIES.find(x => x.dial === dial)
  if (!c) return 'Select a country code.'
  const n = phoneDigits(dial)
  const need = n ? `${c.name} (${c.dial}) contact no must be ${n} digits.` : `Enter a valid ${c.name} contact no.`
  if (n) {
    if (no.length < n) return `Too short: ${need}`
    if (no.length > n) return `Too long: ${need}`
    return ''
  }
  const r = validatePhoneNumberLength(no, c.iso)
  if (r === 'TOO_SHORT' || r === 'NOT_A_NUMBER') return `Too short: ${need}`
  if (r === 'TOO_LONG') return `Too long: ${need}`
  if (r === 'INVALID_LENGTH' || !isValidPhoneNumber(no, c.iso)) return need
  return ''
}

export const fmtPhone =(dial, no) => (no ? `${dial ? `${dial} ` : ''}${no}` : '')
