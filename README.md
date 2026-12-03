# Kickoff Hub — Ultra-Lightweight Offline Rocket League & RLBot Multiplayer Hub

A lightweight, native-feeling Windows desktop application for playing **Rocket League offline with RLBot v5 bots solo or multiplayer with friends** — built to stay ultra-light on your PC (~40–55 MB RAM, **0% local bot CPU in Cloud Mode**, automatic Eco Game Mode during matches) while guaranteeing **Easy Anti-Cheat (EAC) and online matchmaking are never launched**.

## Quick Start (One-Click `KickoffHub.exe`)

**`release/KickoffHub.exe`** is a single 34 MB native Windows app. It never opens a console window (PE subsystem = Windows GUI). Double-click it and it:
1. Silently unpacks its built-in runtime to `%LOCALAPPDATA%\KickoffHub\runtime\<build>` (first launch only).
2. Starts the background engine (signed OpenJS `node.exe`, hidden).
3. Opens Kickoff Hub in a chromeless app window, then shuts everything down when you close it.

Rebuild it with `npm run build:exe`.

> **Windows 11 Smart App Control:** If Smart App Control is **On** (Windows Security → App & browser control), Windows blocks any **unsigned** `.exe` with "An Application Control policy has blocked this file". Download the **signed** `KickoffHub.exe` from this repo's GitHub Releases instead (see the code signing policy below). On PCs with Smart App Control off, an unsigned build only shows SmartScreen's "More info → Run anyway" the first time.

### First-Time Setup (~5 Seconds for Friends!)
1. Click **Finish Setup** in the top bar.
2. Install **RLBot v5 Server Core (~6 MB)** — SHA-256 verified directly from `RLBot/core`.
3. Choose your preferred hosting mode:
   - **Cloud Bots (`RocketHost`, Default — Recommended for Low PC Impact):** Runs all Diamond, Champ, GC, and SSL bots (`Necto`, `Nexto`, `RippleV1.1`, `Opti`, `Fury`, `Wisp`, `AstraV5`) remotely on EU/US servers for **0% local bot CPU** and **no 922 MB download required**.
   - **Private P2P Tunnel:** Runs bots locally on the Host PC via `RLBot/botpack` + built-in encrypted ChaCha20-Poly1305 UDP `7777` hole-punch/relay tunneling (no Hamachi, no Radmin, no port forwarding, no admin rights).

## Playing With Friends (1v1, 2v2, 3v3 vs 3 Bots)
1. Click **Friends** (`Tab` key or `Y` / `△` on controller) to copy your Friend Code (e.g., `PILOT#4821`).
2. Create a Squad (`KICK-XXXX`), invite friends who have Kickoff Hub installed, and jump into **Play & Vote**.
3. Vote on **1v1**, **2v2**, or **3v3 Standard (3 Humans vs 3 Bots)** and **Easy (Diamond)** / **Medium (Champion)** / **Hard (GC / SSL)**.
4. Review the **Tactical Pitch** (swap any bot slot with a click, toggle teammate bot fill, pick your Arena) and hit **Launch Offline Match**.

### Playing Across the Internet (Already Live on Cloudflare Free Tier!)
- Kickoff Hub is already connected by default to your live free Cloudflare Workers + SQLite Durable Object signaling hub:
  - Health: `https://kickoff-hub.charlofg.workers.dev/health`
  - WebSocket: `wss://kickoff-hub.charlofg.workers.dev/ws`
- Send **`KickoffHub.exe`** to your teammates (ideally the signed build from the GitHub Release). They don't need to install anything else, and you'll automatically see each other online.

## Strict Zero-EAC & Offline Safety Guarantee
- **Binary Whitelist:** Refuses to execute `RocketLeague_EAC.exe`, `EasyAntiCheat_EOS.exe`, or `Launcher.exe` — only allows `...\Binaries\Win64\RocketLeague.exe`.
- **Pre-Launch Process Gatekeeper:** Blocks launch if online/EAC Rocket League is open and offers a safe close button.
- **Guaranteed Offline Flags:** Always launches with `-noeac -rlbot RLBot_ControllerURL=127.0.0.1:23233 RLBot_PacketSendRate=240 -nomovie`.
- **Optional Non-EAC BakkesMod:** Auto-provisionable in Setup and only launched for offline sessions.

## Development & Tests
- `npm run build` — Type-check & build the production UI (`dist/`).
- `npm test` — Run all backend, No-EAC Guard, RLBot v5 FlatBuffers, Encrypted P2P Tunnel, and Friends/Voting Signaling tests.
- `npm run desktop:start` — Run the desktop controller daemon directly.
- `src-tauri/` — Tauri v2 packaging scaffold ready for CI code-signed `.exe`/`.msi` installer releases.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- **Committers and reviewers:** [barabaembadulal-eng](https://github.com/barabaembadulal-eng)
- **Approvers:** [barabaembadulal-eng](https://github.com/barabaembadulal-eng)

Every signed `KickoffHub.exe` is built from this public repository by GitHub Actions ([`release.yml`](.github/workflows/release.yml)) on GitHub-hosted runners. Each signing request is approved by hand.

## Privacy policy

Kickoff Hub doesn't collect analytics or telemetry. It only connects to these services, and only for the features you use:

- **Friends & squad voting:** your chosen display name, friend code, online status, squad and votes are sent to the Kickoff Hub signaling server (`kickoff-hub.charlofg.workers.dev`, Cloudflare Workers) so your friends can see you.
- **Private P2P play:** game traffic goes directly between you and your friends' PCs over an encrypted tunnel, falling back to the signaling server as a relay.
- **Cloud bots (RocketHost):** when you choose cloud bots, the app asks `serverlist.jetfox.ovh` for a server list and a match.
- **Setup downloads:** RLBot, bots and BakkesMod are downloaded from their official GitHub/project pages when you click Install.

Nothing else is transmitted. Rocket League runs only in offline/LAN mode (`-noeac -rlbot`); the app never starts Easy Anti-Cheat or online matchmaking.

## License

[MIT](LICENSE). Kickoff Hub is an unofficial fan project and is not affiliated with Psyonix, Epic Games or the RLBot project.
