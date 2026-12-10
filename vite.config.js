import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import http from 'node:http'
// WEB_PORT / TRACKER_API let a second copy run beside the usual one (defaults: 5180 -> API on 4000).
// 127.0.0.1 (not localhost): Node resolves localhost to IPv6 ::1 first on Windows, so an API bound to
// IPv4 only gives a 502. keepAlive:false means a restarted API never strands the proxy on a dead socket.
const API = process.env.TRACKER_API || 'http://127.0.0.1:4000'
const apiProxy = {
  '/api': {
    target: API,
    changeOrigin: true,
    ...(API.startsWith('http://') ? { agent: new http.Agent({ keepAlive: false }) } : {}),
  },
}
export default defineConfig({
  plugins: [
    // Dev only: a phone that once installed the BUILT app keeps its old /sw.js serving the old copy.
    // Answer that worker's update check with a worker that removes itself and reloads the page.
    {
      name: 'retire-built-sw-in-dev',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use('/sw.js', (req, res) => {
          res.setHeader('Content-Type', 'text/javascript')
          res.setHeader('Cache-Control', 'no-store')
          res.end(`self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k)
  await self.registration.unregister()
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url)
})()))`)
        })
      },
    },
    react(),
    tailwindcss(),
    // Installable app (phone + laptop): manifest, icons, and our own service worker (src/sw.js, also handles push).
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      devOptions: { enabled: true, type: 'module' }, // so it can be tried on localhost / USB-forwarded phone
      injectManifest: { globPatterns: ['**/*.{js,css,html,png,ico,svg,woff2}'] },
      manifest: {
        name: 'ImagiNET Tracker',
        short_name: 'Tracker',
        description: 'Check in, attendance, leave and work for ImagiNET Ventures.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#07060B',
        theme_color: '#07060B',
        icons: [
          { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // 127.0.0.1 (not only IPv6 ::1): Chrome's USB port forwarding to a phone connects over IPv4.
  // WEB_HOST=0.0.0.0 opens it to the local Wi-Fi (testing on a phone); default stays on this computer only.
  server: { host: process.env.WEB_HOST || '127.0.0.1', port: +(process.env.WEB_PORT || 5180), strictPort: true, allowedHosts: ['.trycloudflare.com'], proxy: apiProxy },
  // `vite preview` (the built app, real service worker): same address rules, for testing the install on a phone.
  preview: { host: process.env.WEB_HOST || '127.0.0.1', port: +(process.env.WEB_PORT || 5180), strictPort: true, proxy: apiProxy },
})
