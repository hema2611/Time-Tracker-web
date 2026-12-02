---
name: tracker-agent-download-page
description: Portal page for distributing the desktop agent (download + install), and the Mac manual-update plan
metadata:
  type: project
---

Distribution plan for the agent (decided 2026-12-02): portal shows a download page; the installer BINARIES live on GitHub Releases (github.com/hema2611/Time-Tracker-agent), NOT in Vercel (deploy-size limits). Same release powers Windows auto-update ([[tracker-agent-auto-update]]).

**Built — Time-Tracker-web `src/pages/Download.jsx`** (route `/download`, non-client; nav item "Desktop Agent" in the Work group, flagged `always: true` so it skips the module-permission gate — Layout filter was extended to honour `always`). Detects the visitor's OS, fetches the latest GitHub release client-side, offers the `.exe` (Windows) or `.dmg` (mac) with version + size, plus install steps (SmartScreen / Gatekeeper notes, "sign in once"). States: loading / error / none (no release yet) / ok. Uses DESIGN.md tokens + ui.jsx (Card, Button, Chip, PageHeader, Skeleton). Requires the GitHub repo to be PUBLIC for the API + asset download.

**Still to build (agreed order, after this page):**
1. `GET /api/agent/latest` in Time-Tracker-api → `{ version, url }` — single source of truth for "latest version".
2. Mac update reminder: Mac can't auto-update unless signed+notarized, so the agent checks `/api/agent/latest`, and when behind shows a native notification "update available → open portal" (one click → the /download page → download new .dmg). Optional portal banner too.

**Auto-update reality (confirm when asked):** Windows self-updates after first 0.4.0 install, even unsigned. Mac does NOT auto-update without an Apple Developer account + signing + notarization — hence the reminder approach.

**Verify status:** Download.jsx compiles clean (no Vite errors); live render not screenshotted — portal needs PIN sign-in (don't have it). Page shows "No release published yet" until the 0.4.0 GitHub release exists.
