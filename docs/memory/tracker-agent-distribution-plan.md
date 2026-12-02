---
name: tracker-agent-distribution-plan
description: Agreed plan to distribute the desktop agent company-only (private R2 + portal login), replacing GitHub Releases
metadata:
  type: project
---

Decided 2026-12-02. Agent must be downloadable ONLY by @imaginetventures.com staff, so GitHub Releases (public, or GitHub-account-gated) is ruled out. Distribution goes through the portal login instead. Supersedes the GitHub-Releases approach in [[tracker-agent-auto-update]] and [[tracker-agent-download-page]] (those files describe the earlier GitHub path; this is the chosen direction).

**Architecture:**
- Portal UI → Vercel (gated by login).
- API (Time-Tracker-api) → Vercel serverless OK, because it only checks auth and REDIRECTS to a signed link; the big file never flows through it.
- Installer files (.exe/.dmg/latest.yml) → **Cloudflare R2 private bucket** (free tier: 10GB storage, free egress). Opened per-user via short-lived signed URLs. Not public.
- Agent source → GitHub private repo (github.com/hema2611/Time-Tracker-agent; user must confirm it's Private). GitHub used for CODE ONLY, not distribution.

**Why R2 over GitHub:** R2 bucket stays private and the API issues 5-min signed URLs only after verifying the user's company login / the agent's device token. GitHub is all-or-nothing (fully public, or GitHub-account-gated) — neither gives "company-email-only". R2 free for this scale. Installers are rebuildable from source, so a cloud file is never the only copy (also kept in dist/).

**Flows:** (1) first install: login → Download → API checks user → signed R2 link. (2) Win auto-update: agent → API with device token → latest + signed link → installs on restart. (3) Mac: can't silently self-update unsigned → agent polls /api/agent/latest, notifies, opens portal to download new .dmg. (4) release: build .exe → upload to R2 → API records latest version.

**Build order (not started):**
- API: R2 helper; `GET /api/agent/latest`; `GET /api/agent/download?platform=` (login-gated → signed link); `GET /api/agent/updates/*` (device-token-gated, for electron-updater); admin upload (script first, page later).
- Web: rewire Download.jsx to /api/agent/download (currently hits GitHub); optional Mac "update available" banner.
- Agent: switch electron-updater github→generic provider at the API URL with device-token header; add Mac reminder.

**User sets up:** Cloudflare R2 account + private bucket + access keys; host API on Vercel with MySQL reachable; confirm repo Private; (later) Apple Developer acct only if Mac auto-update wanted.

**Critical path:** code can be built now but only testable once R2 exists + API is on a public URL.

**UPDATE STRATEGY DECISION (2026-12-02):** go with the FREE plan, NO Apple Developer account, unsigned builds. Updates = users install every new version from the PORTAL, prompted by an "update available" reminder. Windows additionally keeps silent electron-updater auto-update (already live, free); the reminder+portal-download is the universal path and the only path for Mac. So the private-R2/company-gated distribution plan above is NOT being pursued — distribution is via the PUBLIC time-tracker-releases repo (see [[tracker-agent-auto-update]]); the login is the real gate (agent is inert until paired with a company account).

**Mac:** must be built on macOS — can't build on the user's Windows PC. Plan: build via GitHub Actions macOS runner (unsigned), publish to time-tracker-releases. Mac will show a Gatekeeper warning (right-click→Open) and won't silently auto-update → relies on the reminder+portal-download flow. NOT built yet.

**CI (added 2026-12-02):** `.github/workflows/release.yml` in Time-Tracker-agent builds win + mac on GitHub Actions (matrix windows-latest/macos-latest) and publishes to time-tracker-releases via `npx electron-builder --publish always` (CSC_IDENTITY_AUTO_DISCOVERY=false, unsigned). Triggers on tag `v*` or manual workflow_dispatch. REQUIRES repo secret `GH_RELEASE_TOKEN` = PAT with Contents:write on time-tracker-releases (default GITHUB_TOKEN can't reach the separate releases repo). Replaces the manual local electron-builder command. macOS runner is Apple Silicon → builds arm64 dmg by default (revisit if Intel Macs needed — use universal). FIRST CI RUN SUCCEEDED 2026-12-02 (both win + mac jobs green, ~3min): v0.4.0 now has Time-Tracker-Setup-0.4.0.exe + Time-Tracker-0.4.0-arm64.dmg + latest.yml + latest-mac.yml. Mac build (previously untested) works. CAVEAT: dmg is arm64-only → works on Apple Silicon Macs, NOT Intel Macs (switch to universal/x64 if any Intel users). Minor: Node20 deprecation warning in CI (bump setup-node to 24 later).

**Still to build:** `GET /api/agent/latest` (version source) + the agent "update available" reminder (checks latest, notifies, opens portal).

**Status 2026-12-02:** v0.4.0 PUBLISHED to public time-tracker-releases (win installer + latest.yml, verified downloadable). Download page (Download.jsx, custom Windows/Apple SVG icons) committed to Time-Tracker-web main (rebased over a colleague's 2 commits; merged the nav-filter conflict keeping their client=tickets rule + the download item's `always` flag) and pushed — Vercel deploy is the user's side (they'll set env; note the vite /api proxy is dev-only, so the deployed site needs the hosted API URL). Developer Mode ON (fixed winCodeSign symlink error).
