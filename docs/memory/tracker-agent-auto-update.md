---
name: tracker-agent-auto-update
description: Time Tracker desktop agent — auto-update via electron-updater + GitHub Releases (code added, not yet built/installed)
metadata:
  type: project
---

Auto-update was added to the Electron agent (2026-12-02), as a PENDING change — not built or installed ([[tracker-agent-no-reinstall]]). Web portal auto-deploys on Vercel; the agent is a separate binary that needs its own update feed.

**Decision:** host the update feed on **GitHub Releases** (not Vercel — big installer binaries, Vercel deploy-size limits). electron-builder uploads the installer + `latest.yml`; the running agent polls it.

**What was implemented:**
- `package.json`: added `electron-updater` to `dependencies`; added `build.publish` = `[{ provider: "github", owner: "hema2611", repo: "Time-Tracker-agent" }]`.

**Repo consolidation (2026-12-02):** user's GitHub acc is @hema2611. They first made an empty `Desktop-Agent` repo, then instead published the agent code to **github.com/hema2611/Time-Tracker-agent** (now the single repo; folder C:\Users\Hp\Documents\GitHub\Time-Tracker-agent is wired to it, main tracks origin/main). Desktop-Agent repo/folder is redundant — to be deleted. The `initAutoUpdate` code + electron-updater dep are committed & pushed; the publish `repo` field was fixed from Desktop-Agent → Time-Tracker-agent and needs committing/pushing.
- `main.js`: `initAutoUpdate()` (packaged-only, lazy-require so dev `electron .` still runs without the module). autoDownload on, `autoInstallOnAppQuit` on (applies on next quit/restart — no mid-day tray disappearance). Checks at start + every 6h. Emits `agent_update_available` / `agent_update_ready` events; tray tooltip shows "update X ready, installs on restart". Test flag `agent-config.json test.updateEveryStart = true` re-checks 60s after start.

**Still to do before it works:**
1. `npm install` in Time-Tracker-agent (pulls electron-updater).
2. Keep Desktop-Agent repo PUBLIC so agents download updates with no token. If private, electron-updater needs a token baked into the binary (bad for staff distribution) — then use a public releases repo or `generic` provider instead.
3. Windows code-signing must be consistent across releases or NSIS updates won't apply cleanly (build notes mention manual winCodeSign).
4. Release flow: bump `version`, set `GH_TOKEN` (a PAT with repo scope), `electron-builder --win --publish always` → uploads installer + latest.yml to the Desktop-Agent release.
5. First build carrying the updater still must be installed manually once; self-update works from the NEXT release on.

**How to apply:** don't build/install unless the user says. First installed build still has to be placed manually; auto-update only kicks in from the NEXT release onward.

**PUBLISHED (2026-12-02):** v0.4.0 is live on the PUBLIC repo **github.com/hema2611/time-tracker-releases** (separate from the private source repo Time-Tracker-agent, to keep source private — see [[tracker-agent-distribution-plan]]). Assets: Time-Tracker-Setup-0.4.0.exe (110.6MB) + latest.yml + blockmap. Not a draft. Publish config: provider github, owner hema2611, repo time-tracker-releases, releaseType release. Publish command the user runs: `$env:GH_TOKEN="<PAT with Contents:write on time-tracker-releases>"; $env:CSC_IDENTITY_AUTO_DISCOVERY="false"; npx electron-builder --win --publish always`. GOTCHA hit: GitHub rejects release creation on an empty repo ("Repository is empty" 422) — the repo needs at least one commit (added a README) before the first publish. Download page (Download.jsx) now points at time-tracker-releases.
