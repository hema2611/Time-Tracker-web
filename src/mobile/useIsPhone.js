import { useEffect, useState } from 'react'

// Only real phones get the mobile app: a narrow TOUCH screen, or the home-screen app on a touch device.
// A desktop browser window made smaller keeps the normal pages (they have their own collapsible menu).
const QUERY = '(max-width: 767px) and (pointer: coarse), (display-mode: standalone) and (pointer: coarse)'

export function useIsPhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(QUERY).matches)
  useEffect(() => {
    const m = window.matchMedia(QUERY)
    const on = () => setPhone(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return phone
}
