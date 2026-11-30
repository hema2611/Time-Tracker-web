import { useEffect, useState } from 'react'

// Phones (narrow screens), and the app opened from the home-screen icon on a touch device, get the mobile app.
const QUERY = '(max-width: 767px), (display-mode: standalone) and (pointer: coarse)'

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
