const path = require("node:path");
const fs = require("node:fs");
const { app, BrowserWindow, Menu, ipcMain, shell, screen, globalShortcut } = require("electron");
const {
  getInstalledAppVersion,
  checkLatestRelease,
  performAutoUpdate,
} = require("./updater.cjs");

// Prevent GPU/Vulkan flickering and keep background WebSocket/telemetry live when minimized
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-renderer-backgrounding");

const IS_SELF_CHECK = process.argv.includes("--self-check");
const APP_PORT = IS_SELF_CHECK ? 43129 : Number(process.env.KICKOFF_APP_PORT || 43120);

function resolveAppPaths() {
  const candidates = [
    __dirname,
    path.join(process.resourcesPath || "", "app"),
    process.cwd(),
  ];
  let daemonPath = path.join(__dirname, "daemon.cjs");
  let distDir = path.join(__dirname, "dist");
  let iconPath = path.join(__dirname, "icon.ico");

  for (const base of candidates) {
    if (!base) continue;
    const d = path.join(base, "daemon.cjs");
    if (fs.existsSync(d)) daemonPath = d;
    const dist = path.join(base, "dist");
    if (fs.existsSync(path.join(dist, "index.html"))) distDir = dist;
    const ico = path.join(base, "icon.ico");
    if (fs.existsSync(ico)) iconPath = ico;
  }

  // Dev fallback when running electron . from repo root
  if (!fs.existsSync(iconPath)) {
    const repoIcon = path.join(__dirname, "..", "src-tauri", "icons", "icon.ico");
    if (fs.existsSync(repoIcon)) iconPath = repoIcon;
  }
  if (!fs.existsSync(path.join(distDir, "index.html"))) {
    const repoDist = path.join(__dirname, "..", "dist");
    if (fs.existsSync(path.join(repoDist, "index.html"))) distDir = repoDist;
  }

  return { daemonPath, distDir, iconPath };
}

let mainWindow = null;
let mercyOverlayWindow = null;
let mercyHideTimer = null;
let inGameHudWindow = null;
let inGameHudReady = false;
let inGameSpectatorBarWindow = null;
let inGameSpectatorBarReady = false;
let inGamePauseMenuWindow = null;
let inGamePauseMenuReady = false;
let manualPauseMenuOpen = false;
let latestHudPayload = null;
let inGameHotkeysRegistered = false;
let invokeInGameForfeitFn = null;
let invokeLeaveSpectateFn = null;
let daemonHandle = null;
let isShuttingDown = false;
let wasFullscreenBeforeMinimize = true;

function pushHudStateToWindow() {
  if (!latestHudPayload) return;
  if (inGameHudWindow && !inGameHudWindow.isDestroyed() && inGameHudReady) {
    inGameHudWindow.webContents
      .executeJavaScript(`window.__updateKickoffScorebug && window.__updateKickoffScorebug(${JSON.stringify(latestHudPayload)})`)
      .catch(() => {});
  }
  syncSpectatorBarOverlay();
  syncPauseMenuOverlay();
}

function destroySpectatorBarOverlay() {
  inGameSpectatorBarReady = false;
  if (inGameSpectatorBarWindow && !inGameSpectatorBarWindow.isDestroyed()) {
    try {
      inGameSpectatorBarWindow.destroy();
    } catch {}
  }
  inGameSpectatorBarWindow = null;
}

function syncSpectatorBarOverlay() {
  const isSpec = Boolean(latestHudPayload && latestHudPayload.isSpectator);
  if (!isSpec) {
    destroySpectatorBarOverlay();
    return;
  }
  if (!inGameSpectatorBarWindow || inGameSpectatorBarWindow.isDestroyed()) {
    try {
      const display = screen.getPrimaryDisplay();
      const width = 380;
      const height = 52;
      const x = Math.round(display.bounds.x + (display.bounds.width - width) / 2);
      const y = Math.round(display.bounds.y + display.bounds.height - height - 26);
      const win = new BrowserWindow({
        width,
        height,
        x,
        y,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        focusable: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        hasShadow: false,
        show: false,
        webPreferences: {
          preload: path.join(__dirname, "preload.cjs"),
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      win.setAlwaysOnTop(true, "screen-saver");
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

      const html = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: transparent; overflow: hidden;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    user-select: none;
  }
  .bar {
    width: 100%; height: 100%;
    padding: 0 12px 0 16px;
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    background: rgba(10, 12, 18, 0.94);
    border: 1px solid rgba(56, 189, 248, 0.42);
    border-radius: 999px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.72);
    color: #F4F6FA;
  }
  .left { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #38BDF8; box-shadow: 0 0 10px #38BDF8; flex-shrink: 0; }
  .lbl { font-size: 11px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: #E0F2FE; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .btn {
    height: 32px; padding: 0 14px; border-radius: 999px; border: none; cursor: pointer;
    background: #D9FF3F; color: #090A0D;
    font-size: 11px; font-weight: 900; letter-spacing: 0.08em; text-transform: uppercase;
    flex-shrink: 0; transition: background 120ms ease, transform 100ms ease;
  }
  .btn:hover { background: #E9FF7A; }
  .btn:active { transform: scale(0.97); }
</style></head>
<body>
  <div class="bar">
    <div class="left">
      <span class="dot"></span>
      <span class="lbl" id="specLbl">SPECTATING LIVE</span>
    </div>
    <button type="button" class="btn" id="leaveBtn">LEAVE → HUB</button>
  </div>
  <script>
    var leaveBtn = document.getElementById("leaveBtn");
    if (leaveBtn) {
      leaveBtn.onclick = function() {
        leaveBtn.disabled = true;
        leaveBtn.textContent = "LEAVING...";
        if (window.kickoffNative && window.kickoffNative.leaveSpectate) {
          window.kickoffNative.leaveSpectate();
        }
      };
    }
    window.__updateSpecBar = function(s) {
      var el = document.getElementById("specLbl");
      if (el) el.textContent = "SPECTATING · " + String(s.spectatingFriendName || "LIVE MATCH").toUpperCase();
    };
  </script>
</body>
</html>`;

      win.webContents.once("did-finish-load", () => {
        inGameSpectatorBarReady = true;
        if (latestHudPayload && !win.isDestroyed()) {
          win.webContents
            .executeJavaScript(`window.__updateSpecBar && window.__updateSpecBar(${JSON.stringify(latestHudPayload)})`)
            .catch(() => {});
          win.showInactive();
        }
      });
      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      inGameSpectatorBarWindow = win;
    } catch {
      return;
    }
  } else if (inGameSpectatorBarReady) {
    inGameSpectatorBarWindow.webContents
      .executeJavaScript(`window.__updateSpecBar && window.__updateSpecBar(${JSON.stringify(latestHudPayload)})`)
      .catch(() => {});
    if (!inGameSpectatorBarWindow.isVisible()) {
      inGameSpectatorBarWindow.showInactive();
    }
  }
}

function unregisterInGameHotkeys() {
  if (!inGameHotkeysRegistered) return;
  inGameHotkeysRegistered = false;
  try {
    globalShortcut.unregister("F8");
  } catch {
    // ignore
  }
}

function registerInGameHotkeys() {
  if (inGameHotkeysRegistered) return;
  inGameHotkeysRegistered = true;
  try {
    // F8 fallback opens/closes the Pause Forfeit Menu in LAN matches where the host server doesn't freeze
    globalShortcut.register("F8", () => {
      if (!latestHudPayload) return;
      manualPauseMenuOpen = !manualPauseMenuOpen;
      syncPauseMenuOverlay();
    });
  } catch {
    // ignore shortcut registration conflicts
  }
}

function destroyPauseMenuOverlay() {
  manualPauseMenuOpen = false;
  inGamePauseMenuReady = false;
  if (inGamePauseMenuWindow && !inGamePauseMenuWindow.isDestroyed()) {
    try {
      inGamePauseMenuWindow.destroy();
    } catch {
      // ignore
    }
  }
  inGamePauseMenuWindow = null;
}

function ensurePauseMenuWindow() {
  if (inGamePauseMenuWindow && !inGamePauseMenuWindow.isDestroyed()) return inGamePauseMenuWindow;
  try {
    const display = screen.getPrimaryDisplay();
    const width = 340;
    const height = 276;
    const x = Math.round(display.bounds.x + display.bounds.width - width - 38);
    const y = Math.round(display.bounds.y + (display.bounds.height - height) / 2);

    const win = new BrowserWindow({
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      focusable: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

    const html = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; background: transparent; overflow: hidden;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    user-select: none;
  }
  .card {
    width: 332px;
    margin: 4px;
    background: rgba(11, 13, 19, 0.96);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-top: 3px solid #D9FF3F;
    border-radius: 12px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.78);
    padding: 18px;
    color: #F4F6FA;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .head {
    display: flex; align-items: center; justify-content: space-between;
  }
  .brand { font-size: 11px; font-weight: 900; letter-spacing: 0.18em; color: #D9FF3F; }
  .fmt {
    font-size: 10px; font-weight: 800; letter-spacing: 0.08em;
    padding: 3px 8px; border-radius: 5px; background: rgba(255,255,255,0.08); color: #E2E8F0;
  }
  .fmt.short { background: rgba(217,255,63,0.16); color: #D9FF3F; }
  .scoreRow {
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 14px; border-radius: 8px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-variant-numeric: tabular-nums;
  }
  .sc { font-size: 20px; font-weight: 900; display: flex; align-items: center; gap: 8px; }
  .b { color: #38BDF8; }
  .o { color: #FB923C; }
  .clk { font-size: 15px; font-weight: 800; color: #FFFFFF; }
  .status {
    font-size: 11px; font-weight: 700; letter-spacing: 0.06em;
    text-align: center; padding: 8px 10px; border-radius: 7px;
    background: rgba(255,255,255,0.05); color: #94A3B8;
  }
  .status.ready { background: rgba(244,63,94,0.14); color: #FDA4AF; border: 1px solid rgba(244,63,94,0.35); }
  .btn {
    width: 100%; height: 42px; border-radius: 8px; border: none; cursor: pointer;
    font-size: 12px; font-weight: 900; letter-spacing: 0.1em; text-transform: uppercase;
    transition: transform 100ms ease, background 120ms ease, opacity 120ms ease;
  }
  .btn:active { transform: scale(0.98); }
  .btn-ff {
    background: #E11D48; color: #FFFFFF;
  }
  .btn-ff:hover { background: #F43F5E; }
  .btn-ff:disabled {
    background: #1E2433; color: #64748B; cursor: not-allowed; opacity: 0.75;
  }
  .btn-row { display: flex; gap: 8px; }
  .btn-confirm { flex: 1; background: #F43F5E; color: #FFFFFF; }
  .btn-cancel { flex: 1; background: #1E2433; color: #E2E8F0; border: 1px solid rgba(255,255,255,0.12); }
  .btn-close {
    width: 100%; height: 34px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.12);
    background: rgba(255,255,255,0.05); color: #CBD5E1; font-size: 11px; font-weight: 700;
    letter-spacing: 0.08em; cursor: pointer;
  }
  .btn-close:hover { background: rgba(255,255,255,0.1); color: #FFFFFF; }
</style></head>
<body>
  <div class="card">
    <div class="head">
      <span class="brand">KICKOFF MATCH MENU</span>
      <span class="fmt" id="fmt">LONG 5:00</span>
    </div>
    <div class="scoreRow">
      <div class="sc"><span class="b" id="bs">0</span><span style="opacity:.4">–</span><span class="o" id="os">0</span></div>
      <div class="clk" id="clk">5:00</div>
    </div>
    <div class="status" id="status">FORFEIT UNLOCKS AT HALF-TIME</div>
    <div id="actionArea">
      <button type="button" class="btn btn-ff" id="ffBtn" disabled>FORFEIT MATCH</button>
    </div>
    <button type="button" class="btn-close" id="closeBtn">CLOSE MENU</button>
  </div>
  <script>
    var confirmMode = false;
    var lastState = null;

    function renderActions() {
      var area = document.getElementById("actionArea");
      if (!area || !lastState) return;
      if (lastState.isSpectator) {
        area.innerHTML = '<button type="button" class="btn" style="background:#D9FF3F;color:#090A0D" id="specLeaveBtn">LEAVE SPECTATE → HUB</button>';
        var specBtn = document.getElementById("specLeaveBtn");
        if (specBtn) {
          specBtn.onclick = function() {
            specBtn.disabled = true;
            specBtn.textContent = "RETURNING TO HUB...";
            if (window.kickoffNative && window.kickoffNative.leaveSpectate) {
              window.kickoffNative.leaveSpectate();
            }
          };
        }
        return;
      }
      if (!lastState.forfeitUnlocked) {
        confirmMode = false;
        var u = Math.max(1, Math.ceil(lastState.forfeitUnlockInSec || 0));
        var um = Math.floor(u / 60);
        var us = String(u % 60).padStart(2, "0");
        area.innerHTML = '<button type="button" class="btn btn-ff" disabled>FORFEIT LOCKED (' + um + ':' + us + ')</button>';
        return;
      }
      if (!confirmMode) {
        area.innerHTML = '<button type="button" class="btn btn-ff" id="armBtn">FORFEIT MATCH</button>';
        var armBtn = document.getElementById("armBtn");
        if (armBtn) armBtn.onclick = function() { confirmMode = true; renderActions(); };
      } else {
        area.innerHTML = '<div class="btn-row"><button type="button" class="btn btn-confirm" id="yesBtn">CONFIRM FF</button><button type="button" class="btn btn-cancel" id="noBtn">CANCEL</button></div>';
        var yesBtn = document.getElementById("yesBtn");
        var noBtn = document.getElementById("noBtn");
        if (noBtn) noBtn.onclick = function() { confirmMode = false; renderActions(); };
        if (yesBtn) yesBtn.onclick = function() {
          yesBtn.disabled = true;
          yesBtn.textContent = "FORFEITING...";
          if (window.kickoffNative && window.kickoffNative.triggerInGameForfeit) {
            window.kickoffNative.triggerInGameForfeit();
          }
        };
      }
    }

    var closeBtn = document.getElementById("closeBtn");
    if (closeBtn) {
      closeBtn.onclick = function() {
        confirmMode = false;
        if (window.kickoffNative && window.kickoffNative.closePauseOverlay) {
          window.kickoffNative.closePauseOverlay();
        }
      };
    }

    window.__updatePauseMenu = function(s) {
      lastState = s;
      var fmt = document.getElementById("fmt");
      var bs = document.getElementById("bs");
      var os = document.getElementById("os");
      var clk = document.getElementById("clk");
      var st = document.getElementById("status");
      if (!fmt) return;
      var isShort = s.matchFormat === "short";
      fmt.textContent = isShort ? "SHORT FT5 · 50%" : "LONG 5:00 · 100%";
      fmt.className = isShort ? "fmt short" : "fmt";
      bs.textContent = String(s.blueScore || 0);
      os.textContent = String(s.orangeScore || 0);
      var t = Math.max(0, Math.floor(s.gameTimeRemaining || 0));
      var mm = Math.floor(t / 60);
      var ss = String(t % 60).padStart(2, "0");
      clk.textContent = s.isOvertime ? "+" + mm + ":" + ss : mm + ":" + ss;
      if (s.isSpectator) {
        st.className = "status";
        st.textContent = "SPECTATING " + String(s.spectatingFriendName || "LIVE MATCH").toUpperCase() + " · 0 MMR";
      } else if (s.forfeitUnlocked) {
        st.className = "status ready";
        st.textContent = "FORFEIT AVAILABLE · PRESS TO CONCEDE";
      } else {
        var u = Math.max(1, Math.ceil(s.forfeitUnlockInSec || 0));
        var um = Math.floor(u / 60);
        var us = String(u % 60).padStart(2, "0");
        st.className = "status";
        st.textContent = "FORFEIT UNLOCKS IN " + um + ":" + us;
      }
      renderActions();
    };
  </script>
</body>
</html>`;

    win.webContents.once("did-finish-load", () => {
      inGamePauseMenuReady = true;
      syncPauseMenuOverlay();
    });
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    inGamePauseMenuWindow = win;
    return win;
  } catch {
    return null;
  }
}

function syncPauseMenuOverlay() {
  const shouldShow = Boolean(latestHudPayload && (latestHudPayload.isPaused || manualPauseMenuOpen));
  if (!shouldShow) {
    if (inGamePauseMenuWindow && !inGamePauseMenuWindow.isDestroyed() && inGamePauseMenuWindow.isVisible()) {
      inGamePauseMenuWindow.hide();
    }
    return;
  }
  const win = ensurePauseMenuWindow();
  if (!win || win.isDestroyed() || !inGamePauseMenuReady) return;
  win.webContents
    .executeJavaScript(`window.__updatePauseMenu && window.__updatePauseMenu(${JSON.stringify(latestHudPayload)})`)
    .catch(() => {});
  if (!win.isVisible()) {
    win.showInactive();
  }
}

function hideInGameHud() {
  unregisterInGameHotkeys();
  destroyPauseMenuOverlay();
  destroySpectatorBarOverlay();
  latestHudPayload = null;
  inGameHudReady = false;
  if (inGameHudWindow && !inGameHudWindow.isDestroyed()) {
    try {
      inGameHudWindow.destroy();
    } catch {
      // ignore
    }
  }
  inGameHudWindow = null;
}

function updateInGameHud(payload) {
  // Auto-clear manual fallback toggle if RL itself unpaused
  if (latestHudPayload && latestHudPayload.isPaused && !payload.isPaused) {
    manualPauseMenuOpen = false;
  }
  latestHudPayload = payload;
  registerInGameHotkeys();
  if (inGameHudWindow && !inGameHudWindow.isDestroyed()) {
    pushHudStateToWindow();
    return;
  }
  try {
    const display = screen.getPrimaryDisplay();
    const scale = Math.max(0.85, Math.min(2.0, display.bounds.height / 1080));
    // Generous Broadcast Scorebug flush at y=0 top-center to cleanly replace Rocket League's default scoreboard
    const width = Math.round(620 * scale);
    const height = Math.round(100 * scale);
    const x = Math.round(display.bounds.x + (display.bounds.width - width) / 2);
    const y = Math.round(display.bounds.y);

    const win = new BrowserWindow({
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      focusable: false,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: true,
      },
    });

    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setIgnoreMouseEvents(true);

    const html = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0 6px 8px 6px; width: 100%; height: 100%;
    background: transparent; overflow: hidden;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .bug {
    width: 100%;
    height: 100%;
    display: grid;
    grid-template-columns: 1fr 1.28fr 1fr;
    background: #080A10;
    border-left: 1px solid rgba(255,255,255,0.16);
    border-right: 1px solid rgba(255,255,255,0.16);
    border-bottom: 2px solid #D9FF3F;
    border-bottom-left-radius: 14px;
    border-bottom-right-radius: 14px;
    overflow: hidden;
  }
  .bug.spec {
    border-bottom-color: #38BDF8;
  }
  .team {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 22px;
    position: relative;
  }
  .team.blue {
    background: linear-gradient(135deg, #0E457A 0%, #091E3A 100%);
    border-right: 1px solid rgba(255,255,255,0.12);
  }
  .team.orange {
    background: linear-gradient(225deg, #8F3412 0%, #2E1309 100%);
    border-left: 1px solid rgba(255,255,255,0.12);
    flex-direction: row-reverse;
  }
  .teamLabel {
    font-size: 13px;
    font-weight: 900;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    opacity: 0.9;
  }
  .blue .teamLabel { color: #93D8FF; }
  .orange .teamLabel { color: #FDBA74; }
  .teamScore {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 46px;
    font-weight: 900;
    line-height: 1;
    color: #FFFFFF;
    font-variant-numeric: tabular-nums;
  }
  .center {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    background: linear-gradient(180deg, #0D1018 0%, #080A10 100%);
    padding: 6px 12px;
  }
  .clock {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 36px;
    font-weight: 900;
    line-height: 1;
    color: #FFFFFF;
    letter-spacing: 0.02em;
    font-variant-numeric: tabular-nums;
  }
  .clock.ot { color: #FBBF24; }
  .meta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 10.5px;
    font-weight: 900;
    letter-spacing: 0.13em;
    text-transform: uppercase;
  }
  .brand { color: #D9FF3F; }
  .brand.spec { color: #38BDF8; }
  .fmt {
    padding: 2px 7px;
    border-radius: 4px;
    background: rgba(255,255,255,0.09);
    color: #E2E8F0;
  }
  .fmt.short { background: rgba(217,255,63,0.16); color: #D9FF3F; }
  .fmt.spec { background: rgba(56,189,248,0.18); color: #7DD3FC; }
  .fmt.kickoff {
    background: #D9FF3F;
    color: #080A10;
    font-weight: 900;
    padding: 2px 9px;
  }
  .fmt.kickoff-go {
    background: #22C55E;
    color: #080A10;
    font-weight: 900;
    padding: 2px 10px;
  }
</style></head>
<body>
  <div class="bug" id="bugRoot">
    <div class="team blue">
      <span class="teamLabel">BLUE</span>
      <span class="teamScore" id="bs">0</span>
    </div>
    <div class="center">
      <div class="clock" id="clk">5:00</div>
      <div class="meta">
        <span class="brand" id="brand">KICKOFF</span>
        <span class="fmt" id="fmt">5:00</span>
      </div>
    </div>
    <div class="team orange">
      <span class="teamLabel">ORANGE</span>
      <span class="teamScore" id="os">0</span>
    </div>
  </div>
  <script>
    window.__updateKickoffScorebug = function(s) {
      var bugRoot = document.getElementById("bugRoot");
      var bs = document.getElementById("bs");
      var os = document.getElementById("os");
      var clk = document.getElementById("clk");
      var fmt = document.getElementById("fmt");
      var brand = document.getElementById("brand");
      if (!bs) return;
      bs.textContent = String(s.blueScore || 0);
      os.textContent = String(s.orangeScore || 0);
      var t = Math.max(0, Math.floor(s.gameTimeRemaining || 0));
      var mm = Math.floor(t / 60);
      var ss = String(t % 60).padStart(2, "0");
      clk.textContent = s.isOvertime ? "+" + mm + ":" + ss : mm + ":" + ss;
      clk.className = s.isOvertime ? "clock ot" : "clock";
      var ko = String(s.kickoffLabel || "");
      if (s.isSpectator) {
        if (bugRoot) bugRoot.className = "bug spec";
        if (brand) { brand.textContent = "SPECTATING"; brand.className = "brand spec"; }
        if (ko) {
          fmt.textContent = ko === "GO!" ? "KICKOFF · GO!" : "KICKOFF IN " + ko;
          fmt.className = ko === "GO!" ? "fmt kickoff-go" : "fmt kickoff";
        } else {
          fmt.textContent = String(s.spectatingFriendName || "LIVE").slice(0, 12).toUpperCase();
          fmt.className = "fmt spec";
        }
      } else {
        if (bugRoot) bugRoot.className = "bug";
        if (brand) { brand.textContent = ko ? "KICKOFF" : "KICKOFF"; brand.className = "brand"; }
        if (ko) {
          fmt.textContent = ko === "GO!" ? "GO!" : "IN " + ko + "...";
          fmt.className = ko === "GO!" ? "fmt kickoff-go" : "fmt kickoff";
        } else {
          var isShort = s.matchFormat === "short";
          fmt.textContent = isShort ? "FT5 · 50%" : "5:00";
          fmt.className = isShort ? "fmt short" : "fmt";
        }
      }
    };
  </script>
</body>
</html>`;

    win.webContents.once("did-finish-load", () => {
      inGameHudReady = true;
      pushHudStateToWindow();
      if (!win.isDestroyed()) {
        win.showInactive();
      }
    });
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    inGameHudWindow = win;
  } catch {
    // ignore overlay error
  }
}

function hideMercyOverlay() {
  if (mercyHideTimer) {
    clearTimeout(mercyHideTimer);
    mercyHideTimer = null;
  }
  if (mercyOverlayWindow && !mercyOverlayWindow.isDestroyed()) {
    try {
      mercyOverlayWindow.destroy();
    } catch {
      // ignore
    }
  }
  mercyOverlayWindow = null;
}

function showMercyOverlay(payload) {
  hideMercyOverlay();
  try {
    const display = screen.getPrimaryDisplay();
    const width = 720;
    const height = 108;
    const x = Math.round(display.bounds.x + (display.bounds.width - width) / 2);
    const y = Math.round(display.bounds.y + 28);

    const win = new BrowserWindow({
      width,
      height,
      x,
      y,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      focusable: false,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: true,
      },
    });

    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setIgnoreMouseEvents(true);

    const accent = payload?.humanLeading ? "#D9FF3F" : "#F43F5E";
    const headline = payload?.humanLeading
      ? `MERCY RULE WARNING · ${payload.blueScore} – ${payload.orangeScore} (+20 LEAD)`
      : `MERCY RULE WARNING · ${payload.blueScore} – ${payload.orangeScore} (-20 DEFICIT)`;
    const subtext = payload?.humanLeading
      ? "If 1 more goal is scored, the match server will end automatically and you will WIN MMR."
      : "If 1 more goal is scored, the match server will end automatically and you will LOSE MMR.";

    const html = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>
  html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; font-family: "Segoe UI", system-ui, sans-serif; }
  .banner {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    padding: 14px 22px;
    background: rgba(9, 10, 14, 0.94);
    border: 2px solid ${accent};
    border-radius: 10px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    animation: pop 180ms ease-out;
  }
  @keyframes pop { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
  .tag { font-size: 11px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: ${accent}; }
  .title { font-size: 20px; font-weight: 900; letter-spacing: -0.01em; color: #FFFFFF; line-height: 1.1; }
  .sub { font-size: 13px; font-weight: 600; color: #D7DCE7; }
</style></head>
<body>
  <div class="banner">
    <div class="tag">KICKOFF HUB · 21-GOAL MERCY RULE</div>
    <div class="title">${headline}</div>
    <div class="sub">${subtext}</div>
  </div>
</body>
</html>`;

    win.once("ready-to-show", () => {
      if (!win.isDestroyed()) {
        win.showInactive();
      }
    });
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    mercyOverlayWindow = win;
    mercyHideTimer = setTimeout(() => hideMercyOverlay(), 9000);
  } catch {
    // ignore overlay creation error
  }
}

async function shutdownEverything() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  hideInGameHud();
  hideMercyOverlay();
  try {
    if (daemonHandle && typeof daemonHandle.shutdown === "function") {
      daemonHandle.shutdown();
    }
  } catch {
    // ignore cleanup error
  }
}

async function runSelfCheck(port) {
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const [statusRes, careerRes, rootRes] = await Promise.all([
      fetch(`${baseUrl}/api/status`, { signal: AbortSignal.timeout(5000) }),
      fetch(`${baseUrl}/api/career`, { signal: AbortSignal.timeout(5000) }),
      fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(5000) }),
    ]);
    const ok = statusRes.ok && careerRes.ok && rootRes.ok;
    console.log(
      `[Kickoff Hub Native] Self-check status=${statusRes.status} career=${careerRes.status} ui=${rootRes.status} ok=${ok}`
    );
    await shutdownEverything();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    console.error("[Kickoff Hub Native] Self-check failed:", err);
    await shutdownEverything();
    app.exit(1);
  }
}

function createMainWindow(port, iconPath) {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    title: "Kickoff Hub",
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    fullscreen: true,
    autoHideMenuBar: true,
    backgroundColor: "#090A0D",
    show: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  win.setMenuBarVisibility(false);

  // Native F11 fullscreen toggle
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  // Open external links in default OS browser instead of spawning extra app windows
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")) {
      return { action: "allow" };
    }
    shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });

  win.once("ready-to-show", () => {
    win.show();
    win.focus();
  });

  win.on("closed", () => {
    mainWindow = null;
  });

  win.loadURL(`http://127.0.0.1:${port}`);
  return win;
}

if (!IS_SELF_CHECK) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on("second-instance", () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });
  }
}

app.whenReady().then(async () => {
  const { daemonPath, distDir, iconPath } = resolveAppPaths();
  const installedVersion = getInstalledAppVersion();

  const notifyRendererUpdate = (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send("kickoff:update-status", payload);
      } catch {}
    }
  };

  // Startup auto-updater check (spinning Rocket League ball + 0-100% bar) — skipped during --self-check
  if (!IS_SELF_CHECK && app.isPackaged) {
    try {
      const startupRelease = await checkLatestRelease(installedVersion, 3500);
      if (startupRelease && startupRelease.updateAvailable) {
        const started = await performAutoUpdate({
          releaseInfo: startupRelease,
          iconPath,
          onRendererStatus: notifyRendererUpdate,
          shutdownBeforeExit: shutdownEverything,
          restartingFromOpenApp: false,
        });
        if (started) return;
      }
    } catch {
      // offline or rate-limited — continue launching immediately
    }
  }

  process.env.KICKOFF_APP_PORT = String(APP_PORT);
  process.env.KICKOFF_DIST_DIR = distDir;

  const daemonMod = require(daemonPath);
  const startDesktopDaemon = daemonMod.startDesktopDaemon;
  const registerNativeWindowController = daemonMod.registerNativeWindowController;
  invokeInGameForfeitFn = typeof daemonMod.invokeInGameForfeit === "function" ? daemonMod.invokeInGameForfeit : null;
  invokeLeaveSpectateFn = typeof daemonMod.invokeLeaveSpectate === "function" ? daemonMod.invokeLeaveSpectate : null;

  if (typeof startDesktopDaemon !== "function") {
    throw new Error("Bundled daemon.cjs does not export startDesktopDaemon()");
  }

  daemonHandle = await startDesktopDaemon({
    port: APP_PORT,
    distDir,
    exitOnShutdown: false,
  });

  if (IS_SELF_CHECK) {
    await runSelfCheck(APP_PORT);
    return;
  }

  mainWindow = createMainWindow(daemonHandle.port || APP_PORT, iconPath);

  if (typeof registerNativeWindowController === "function") {
    registerNativeWindowController({
      minimize: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        wasFullscreenBeforeMinimize = mainWindow.isFullScreen();
        if (wasFullscreenBeforeMinimize) {
          mainWindow.setFullScreen(false);
        }
        mainWindow.blur();
        mainWindow.minimize();
      },
      restore: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isMinimized()) {
          mainWindow.restore();
        }
        mainWindow.show();
        // Pulse always-on-top briefly so Kickoff Hub reliably surfaces over borderless/fullscreen Rocket League
        mainWindow.setAlwaysOnTop(true, "screen-saver");
        mainWindow.focus();
        mainWindow.webContents.focus();
        if (wasFullscreenBeforeMinimize && !mainWindow.isFullScreen()) {
          mainWindow.setFullScreen(true);
        }
        setTimeout(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.setAlwaysOnTop(false);
            mainWindow.focus();
          }
        }, 1200);
      },
      toggleFullscreen: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return false;
        const next = !mainWindow.isFullScreen();
        mainWindow.setFullScreen(next);
        return next;
      },
      isFullscreen: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return false;
        return mainWindow.isFullScreen();
      },
      showMercyWarning: (payload) => showMercyOverlay(payload),
      hideMercyWarning: () => hideMercyOverlay(),
      updateInGameHud: (payload) => updateInGameHud(payload),
      hideInGameHud: () => hideInGameHud(),
      close: () => {
        shutdownEverything().finally(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.destroy();
          }
          app.quit();
        });
      },
    });
  }

  ipcMain.handle("kickoff:toggle-fullscreen", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle("kickoff:is-fullscreen", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    return mainWindow.isFullScreen();
  });

  ipcMain.handle("kickoff:minimize", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    wasFullscreenBeforeMinimize = mainWindow.isFullScreen();
    if (wasFullscreenBeforeMinimize) mainWindow.setFullScreen(false);
    mainWindow.minimize();
  });

  ipcMain.handle("kickoff:exit", async () => {
    await shutdownEverything();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.destroy();
    }
    app.quit();
  });

  ipcMain.handle("kickoff:hud-forfeit", async () => {
    if (typeof invokeInGameForfeitFn === "function") {
      return invokeInGameForfeitFn();
    }
    return { ok: false, message: "No active match." };
  });

  ipcMain.handle("kickoff:hud-leave-spectate", async () => {
    if (typeof invokeLeaveSpectateFn === "function") {
      return invokeLeaveSpectateFn();
    }
    return { ok: false, message: "Not currently spectating." };
  });

  ipcMain.handle("kickoff:hud-close-pause", () => {
    manualPauseMenuOpen = false;
    if (inGamePauseMenuWindow && !inGamePauseMenuWindow.isDestroyed()) {
      inGamePauseMenuWindow.hide();
    }
    return { ok: true };
  });

  ipcMain.handle("kickoff:get-app-version", () => installedVersion);

  ipcMain.handle("kickoff:open-windows-security", async (_evt, section = "smartappcontrol") => {
    const target =
      section === "threat"
        ? "windowsdefender://threat"
        : section === "firewall"
          ? "windowsdefender://network"
          : "windowsdefender://smartappcontrol";
    try {
      await shell.openExternal(target);
      return { ok: true };
    } catch {
      await shell.openExternal("ms-settings:windowsdefender").catch(() => {});
      return { ok: true };
    }
  });

  ipcMain.handle("kickoff:check-updates", async (_evt, autoInstall = true) => {
    try {
      const info = await checkLatestRelease(installedVersion, 5000);
      if (info.updateAvailable && autoInstall) {
        performAutoUpdate({
          releaseInfo: info,
          iconPath,
          onRendererStatus: notifyRendererUpdate,
          shutdownBeforeExit: shutdownEverything,
          restartingFromOpenApp: true,
        }).catch(() => {});
      }
      return { ok: true, ...info };
    } catch (err) {
      return {
        ok: false,
        updateAvailable: false,
        currentVersion: installedVersion,
        latestVersion: installedVersion,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  // Live background update watcher: if a new release is pushed while the app is open,
  // notify user ("Restarting — Update Required") and auto-install cleanly!
  if (!IS_SELF_CHECK && app.isPackaged) {
    const bgUpdateTimer = setInterval(async () => {
      try {
        const info = await checkLatestRelease(installedVersion, 4500);
        if (info && info.updateAvailable) {
          clearInterval(bgUpdateTimer);
          notifyRendererUpdate({
            phase: "downloading",
            badge: "RESTARTING · UPDATE REQUIRED",
            title: `Restarting — Update Required (v${info.latestVersion})`,
            status: "Downloading update automatically...",
            percent: 5,
          });
          await performAutoUpdate({
            releaseInfo: info,
            iconPath,
            onRendererStatus: notifyRendererUpdate,
            shutdownBeforeExit: shutdownEverything,
            restartingFromOpenApp: true,
          });
        }
      } catch {
        // ignore transient network failures
      }
    }, 5 * 60_000);
    bgUpdateTimer.unref?.();
  }
});

app.on("before-quit", () => {
  shutdownEverything();
});

app.on("window-all-closed", () => {
  shutdownEverything().finally(() => {
    app.quit();
  });
});
