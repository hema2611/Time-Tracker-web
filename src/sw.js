// Service worker for the installed app (PWA): keeps the app shell for quick start and offline,
// and shows push reminders (check in / check out) even when the app is closed.
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'

self.skipWaiting()
self.addEventListener('activate', () => self.clients.claim())

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST || [])
// Page loads open the cached app shell; the API is never cached (always live data).
if (import.meta.env.PROD) registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }))

// ---- Push reminders ----
// Payload: { title, body, url, tag }. Same tag replaces an older reminder instead of stacking.
self.addEventListener('push', e => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { body: e.data?.text() } }
  // Open tabs refresh their bell at once (the bell otherwise checks every minute).
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => ws.forEach(w => w.postMessage({ type: 'notification' })))
  e.waitUntil(self.registration.showNotification(d.title || 'ImagiNET Tracker', {
    body: d.body || '',
    icon: '/pwa/icon-192.png',
    badge: '/pwa/icon-192.png',
    tag: d.tag || 'tracker',
    renotify: true,
    data: { url: d.url || '/attendance' },
  }))
})

// Tapping a reminder opens the app (or focuses it) on the right page.
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = e.notification.data?.url || '/attendance'
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const open = wins.find(w => new URL(w.url).origin === self.location.origin)
    if (open) { await open.focus(); return open.navigate(url) }
    return self.clients.openWindow(url)
  })())
})
