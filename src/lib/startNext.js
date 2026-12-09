// "Start it now?" after creating work: the create flow names what was just made, navigates to My Tasks, and the
// matching task / ticket row there opens its own Start dialog once (same dialog as clicking its Start button).
//   { kind: 'task', aid, wid }  one task     { kind: 'alloc', aid }  first task of a new allotment
//   { kind: 'ticket', id }      a ticket
let pending = null
export const askToStart = target => { pending = { ...target, at: Date.now() } }
// A row calls this on mount; returns true (and forgets the request) when it is the row asked for.
export function takeStart(match) {
  if (!pending || Date.now() - pending.at > 60 * 1000) { pending = null; return false }
  if (!match(pending)) return false
  pending = null
  return true
}
