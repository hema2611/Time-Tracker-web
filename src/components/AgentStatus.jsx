// Desktop tracker (agent) health for one day: whether it stopped, was killed, uninstalled or reinstalled.
// Shown plainly to the person on their own day and to leads on anyone's day, so "the tracker wasn't running"
// is never a silent surprise. Derived from the day the API already returns (flags) — no extra request.
// Calm by design: problems use the `off` token, heads-up uses `idle` (DESIGN.md §6, §11). No new colours.
import { WifiOff, Trash2, PowerOff, RotateCcw, AlertTriangle } from 'lucide-react'

// Only the agent-running flags belong here. The anti-fraud hints (too_perfect, two_pcs, no_output, …) stay
// in the lead-only "things to look at" list; they are not about whether the tracker was running.
export const AGENT_CODES = ['silent', 'uninstalled', 'untracked', 'reinstalled']
const TONE = { silent: 'off', uninstalled: 'off', untracked: 'idle', reinstalled: 'idle' }
const ICON = { silent: WifiOff, uninstalled: Trash2, untracked: PowerOff, reinstalled: RotateCcw }

// The server phrases flags for a manager ("The agent …"). For a person's own day, say "your tracker".
const mineText = t => (t || '')
  .replace(/^No word from the agent/, 'No word from your tracker')
  .replace(/^The agent/, 'Your tracker')
  .replace(/\bthe agent\b/g, 'your tracker')

export function agentStatusItems(day, { mine = false } = {}) {
  if (!day?.firstIn) return [] // the day never started: handled elsewhere as "Not started"
  return (day.flags || [])
    .filter(f => AGENT_CODES.includes(f.code))
    .map(f => ({ code: f.code, tone: TONE[f.code] || 'idle', Icon: ICON[f.code] || AlertTriangle,
      text: mine ? mineText(f.text) : f.text }))
}

// `mine` picks second-person copy and adds the "it restarts itself" reassurance.
// `className` can override the card radius/margins (e.g. `!rounded-[28px]` on the phone).
export default function AgentStatus({ day, mine = false, className = '' }) {
  const items = agentStatusItems(day, { mine })
  if (!items.length) return null
  return (
    <div role="status" aria-live="polite"
      className={`rounded-lg border border-line bg-surface shadow-card overflow-hidden ${className}`}>
      <div className="px-4 pt-3 text-[11px] uppercase tracking-[0.18em] text-fg-3 font-medium">
        {mine ? 'Your tracker' : 'Tracker status'}
      </div>
      <ul className="mt-1 divide-y divide-line">
        {items.map((it, i) => (
          <li key={i} className="flex items-start gap-3 px-4 py-3">
            <it.Icon size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" style={{ color: `var(--t-${it.tone})` }} />
            <span className="text-sm text-fg-2">{it.text}</span>
          </li>
        ))}
      </ul>
      {mine && (
        <p className="px-4 pb-3 pt-1 text-xs text-fg-3">
          The tracker restarts on its own. If this keeps happening, reinstall it from the portal.
        </p>
      )}
    </div>
  )
}
