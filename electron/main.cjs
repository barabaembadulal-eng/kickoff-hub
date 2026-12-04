const path = require("node:path");
const fs = require("node:fs");
const { app, BrowserWindow, Menu, ipcMain, shell } = require("electron");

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
let daemonHandle = null;
let isShuttingDown = false;
let wasFullscreenBeforeMinimize = true;

async function shutdownEverything() {
  if (isShuttingDown) return;
  isShuttingDown = true;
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
        mainWindow.minimize();
      },
      restore: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isMinimized()) {
          mainWindow.restore();
        }
        mainWindow.show();
        mainWindow.focus();
        if (wasFullscreenBeforeMinimize && !mainWindow.isFullScreen()) {
          mainWindow.setFullScreen(true);
        }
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
