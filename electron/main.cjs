const path = require("node:path");
const fs = require("node:fs");
const { app, BrowserWindow, Menu, ipcMain, shell, screen, globalShortcut } = require("electron");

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
let inGameHudVisible = true;
let latestHudPayload = null;
let forfeitConfirmArmed = false;
let forfeitConfirmTimer = null;
let forfeitBannerMsg = "";
let forfeitBannerTimer = null;
let inGameHotkeysRegistered = false;
let invokeInGameForfeitFn = null;
let daemonHandle = null;
let isShuttingDown = false;
let wasFullscreenBeforeMinimize = true;

function pushHudStateToWindow() {
  if (!inGameHudWindow || inGameHudWindow.isDestroyed() || !inGameHudReady || !latestHudPayload) return;
  const state = {
    ...latestHudPayload,
    hidden: !inGameHudVisible,
    confirmArmed: forfeitConfirmArmed,
    bannerMsg: forfeitBannerMsg,
  };
  inGameHudWindow.webContents
    .executeJavaScript(`window.__updateKickoffHud && window.__updateKickoffHud(${JSON.stringify(state)})`)
    .catch(() => {});
}

function clearForfeitConfirm() {
  forfeitConfirmArmed = false;
  if (forfeitConfirmTimer) {
    clearTimeout(forfeitConfirmTimer);
    forfeitConfirmTimer = null;
  }
}

function flashHudBanner(msg, ms = 3200) {
  forfeitBannerMsg = msg;
  if (forfeitBannerTimer) clearTimeout(forfeitBannerTimer);
  forfeitBannerTimer = setTimeout(() => {
    forfeitBannerMsg = "";
    forfeitBannerTimer = null;
    pushHudStateToWindow();
  }, ms);
  pushHudStateToWindow();
}

function unregisterInGameHotkeys() {
  if (!inGameHotkeysRegistered) return;
  inGameHotkeysRegistered = false;
  try {
    globalShortcut.unregister("F8");
    globalShortcut.unregister("F9");
    globalShortcut.unregister("F10");
  } catch {
    // ignore
  }
}

function registerInGameHotkeys() {
  if (inGameHotkeysRegistered) return;
  inGameHotkeysRegistered = true;
  try {
    globalShortcut.register("F8", () => {
      inGameHudVisible = !inGameHudVisible;
      if (inGameHudWindow && !inGameHudWindow.isDestroyed()) {
        if (inGameHudVisible) inGameHudWindow.showInactive();
        else inGameHudWindow.hide();
      }
      pushHudStateToWindow();
    });

    globalShortcut.register("F9", () => {
      if (!latestHudPayload) return;
      if (!inGameHudVisible && inGameHudWindow && !inGameHudWindow.isDestroyed()) {
        inGameHudVisible = true;
        inGameHudWindow.showInactive();
      }
      if (!latestHudPayload.forfeitUnlocked) {
        const sec = Math.max(1, Number(latestHudPayload.forfeitUnlockInSec) || 0);
        const m = Math.floor(sec / 60);
        const s = String(sec % 60).padStart(2, "0");
        const label = latestHudPayload.matchFormat === "short" ? "HALF-TIME" : "2:30 HALF-TIME";
        flashHudBanner(`FORFEIT LOCKED · UNLOCKS AT ${label} (${m}:${s})`, 3200);
        return;
      }
      if (!forfeitConfirmArmed) {
        forfeitConfirmArmed = true;
        forfeitBannerMsg = "";
        if (forfeitConfirmTimer) clearTimeout(forfeitConfirmTimer);
        forfeitConfirmTimer = setTimeout(() => {
          clearForfeitConfirm();
          pushHudStateToWindow();
        }, 6500);
        pushHudStateToWindow();
        return;
      }
      // Confirmed on 2nd F9 press!
      clearForfeitConfirm();
      flashHudBanner("FORFEITING MATCH · RETURNING TO HUB...", 2500);
      if (typeof invokeInGameForfeitFn === "function") {
        invokeInGameForfeitFn().catch(() => {});
      }
    });

    globalShortcut.register("F10", () => {
      if (!forfeitConfirmArmed) return;
      clearForfeitConfirm();
      flashHudBanner("FORFEIT CANCELLED", 1800);
    });
  } catch {
    // ignore shortcut registration conflicts
  }
}

function hideInGameHud() {
  unregisterInGameHotkeys();
  clearForfeitConfirm();
  if (forfeitBannerTimer) {
    clearTimeout(forfeitBannerTimer);
    forfeitBannerTimer = null;
  }
  forfeitBannerMsg = "";
  latestHudPayload = null;
  inGameHudReady = false;
  inGameHudVisible = true;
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
  latestHudPayload = payload;
  registerInGameHotkeys();
  if (inGameHudWindow && !inGameHudWindow.isDestroyed()) {
    pushHudStateToWindow();
    return;
  }
  try {
    const display = screen.getPrimaryDisplay();
    const width = 520;
    const height = 98;
    const x = Math.round(display.bounds.x + (display.bounds.width - width) / 2);
    const y = Math.round(display.bounds.y + 10);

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
      },
    });

    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setIgnoreMouseEvents(true);

    const html = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>
  html, body {
    margin: 0; padding: 0; background: transparent; overflow: hidden;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    user-select: none;
  }
  .wrap {
    display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 2px 6px;
  }
  .bar {
    display: flex; align-items: center; gap: 10px;
    padding: 6px 14px;
    background: rgba(9, 10, 14, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-top: 2px solid #D9FF3F;
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
    color: #F4F6FA;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    white-space: nowrap;
  }
  .brand { color: #D9FF3F; font-weight: 900; letter-spacing: 0.14em; }
  .sep { width: 1px; height: 14px; background: rgba(255,255,255,0.14); }
  .pill {
    padding: 2px 7px; border-radius: 4px; font-size: 10px; font-weight: 800; letter-spacing: 0.08em;
    background: rgba(255,255,255,0.08); color: #E2E8F0;
  }
  .pill.short { background: rgba(217,255,63,0.14); color: #D9FF3F; }
  .score {
    display: inline-flex; align-items: center; gap: 5px;
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 13px; font-weight: 900; font-variant-numeric: tabular-nums;
  }
  .b { color: #38BDF8; }
  .o { color: #FB923C; }
  .clock {
    font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 12px; font-weight: 800; color: #FFFFFF; font-variant-numeric: tabular-nums;
  }
  .ff {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 2px 8px; border-radius: 4px; font-size: 10px; font-weight: 800;
    letter-spacing: 0.07em;
  }
  .ff.locked { background: rgba(255,255,255,0.06); color: #94A3B8; }
  .ff.ready { background: rgba(244,63,94,0.18); color: #FDA4AF; border: 1px solid rgba(244,63,94,0.45); }
  .kbd {
    display: inline-block; padding: 1px 4px; border-radius: 3px;
    background: rgba(255,255,255,0.12); color: #FFFFFF; font-size: 9px; font-weight: 900;
  }
  .sub {
    display: none; align-items: center; gap: 8px;
    padding: 6px 14px; border-radius: 7px;
    background: rgba(18, 12, 16, 0.95);
    border: 1px solid rgba(244, 63, 94, 0.7);
    color: #FFE4E6; font-size: 11px; font-weight: 800; letter-spacing: 0.08em;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.6);
  }
  .sub.show { display: inline-flex; }
  .sub.info { border-color: rgba(217, 255, 63, 0.55); background: rgba(10, 12, 16, 0.94); color: #E2E8F0; }
</style></head>
<body>
  <div class="wrap">
    <div class="bar">
      <span class="brand">KICKOFF</span>
      <span class="pill" id="fmt">LONG 5:00</span>
      <span class="sep"></span>
      <span class="score"><span class="b" id="bs">0</span><span style="opacity:.45">–</span><span class="o" id="os">0</span></span>
      <span class="clock" id="clk">5:00</span>
      <span class="sep"></span>
      <span class="ff locked" id="ff">FF 2:30</span>
      <span class="kbd" title="Toggle HUD">F8</span>
    </div>
    <div class="sub" id="sub"></div>
  </div>
  <script>
    window.__updateKickoffHud = function(s) {
      var fmt = document.getElementById("fmt");
      var bs = document.getElementById("bs");
      var os = document.getElementById("os");
      var clk = document.getElementById("clk");
      var ff = document.getElementById("ff");
      var sub = document.getElementById("sub");
      if (!fmt) return;
      var isShort = s.matchFormat === "short";
      fmt.textContent = isShort ? "SHORT FT5 · 50%" : "LONG 5:00";
      fmt.className = isShort ? "pill short" : "pill";
      bs.textContent = String(s.blueScore || 0);
      os.textContent = String(s.orangeScore || 0);
      var t = Math.max(0, Math.floor(s.gameTimeRemaining || 0));
      var mm = Math.floor(t / 60);
      var ss = String(t % 60).padStart(2, "0");
      clk.textContent = s.isOvertime ? "+" + mm + ":" + ss : mm + ":" + ss;
      if (s.forfeitUnlocked) {
        ff.className = "ff ready";
        ff.innerHTML = 'FORFEIT <span class="kbd">F9</span>';
      } else {
        var u = Math.max(1, Math.ceil(s.forfeitUnlockInSec || 0));
        var um = Math.floor(u / 60);
        var us = String(u % 60).padStart(2, "0");
        ff.className = "ff locked";
        ff.textContent = "FF " + um + ":" + us;
      }
      if (s.confirmArmed) {
        sub.className = "sub show";
        sub.innerHTML = 'CONFIRM FORFEIT? <span class="kbd">F9</span> YES &nbsp;·&nbsp; <span class="kbd">F10</span> CANCEL';
      } else if (s.bannerMsg) {
        sub.className = "sub show info";
        sub.textContent = s.bannerMsg;
      } else {
        sub.className = "sub";
        sub.textContent = "";
      }
    };
  </script>
</body>
</html>`;

    win.webContents.once("did-finish-load", () => {
      inGameHudReady = true;
      pushHudStateToWindow();
      if (inGameHudVisible && !win.isDestroyed()) {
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

  process.env.KICKOFF_APP_PORT = String(APP_PORT);
  process.env.KICKOFF_DIST_DIR = distDir;

  const daemonMod = require(daemonPath);
  const startDesktopDaemon = daemonMod.startDesktopDaemon;
  const registerNativeWindowController = daemonMod.registerNativeWindowController;
  invokeInGameForfeitFn = typeof daemonMod.invokeInGameForfeit === "function" ? daemonMod.invokeInGameForfeit : null;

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
});

app.on("before-quit", () => {
  shutdownEverything();
});

app.on("window-all-closed", () => {
  shutdownEverything().finally(() => {
    app.quit();
  });
});
