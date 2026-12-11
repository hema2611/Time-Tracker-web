// Makes a timer react the moment its button is pressed: Start/Resume begin counting at once and
// Pause/Stop freeze on the clicked second, while the request goes to the server in the background.
// The next server data (new state, seconds or fetch time) replaces this local guess; call undo()
// if the request fails.
import { useEffect, useState } from 'react'

const NEXT = { start: 'running', resume: 'running', pause: 'paused', stop: 'idle' }

export function useInstantTimer(state = 'idle', seconds = 0, fetchedAt) {
  const [o, setO] = useState(null)
  useEffect(() => { setO(null) }, [state, seconds, fetchedAt])
  const s = o ? o.state : state
  // Keep ticking on our own while a locally started clock runs (the page may not be ticking yet).
  const [, tick] = useState(0)
  useEffect(() => { if (!o || o.state !== 'running') return; const i = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(i) }, [o])
  const base = o ? o.base : (fetchedAt || Date.now())
  const live = Math.floor((o ? o.seconds : (seconds || 0)) + (s === 'running' ? (Date.now() - base) / 1000 : 0))
  const mark = action => { if (NEXT[action]) setO({ state: NEXT[action], seconds: live, base: Date.now() }) }
  return { state: s, live, mark, undo: () => setO(null) }
}
