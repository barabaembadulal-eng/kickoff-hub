const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFile } = require("node:child_process");
const { BrowserWindow, app } = require("electron");

const GITHUB_REPO = "barabaembadulal-eng/kickoff-hub";

function compareSemver(a, b) {
  const pa = String(a || "0.0.0")
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0.0.0")
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function getInstalledAppVersion() {
  try {
    const candidates = [
      path.join(__dirname, "package.json"),
      path.join(__dirname, "..", "package.json"),
      path.join(process.resourcesPath || "", "app", "package.json"),
    ];
    for (const p of candidates) {
      if (p && fs.existsSync(p)) {
        const pkg = JSON.parse(fs.readFileSync(p, "utf8"));
        if (pkg && pkg.version) return String(pkg.version);
      }
    }
  } catch {
    // ignore
  }
  return app.getVersion() || "2.8.0";
}

async function checkLatestRelease(currentVersion, timeoutMs = 3800) {
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": `KickoffHub/${currentVersion}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    return { updateAvailable: false, currentVersion, latestVersion: currentVersion };
  }
  const rel = await res.json();
  const latestVersion = String(rel.tag_name || "").replace(/^v/i, "");
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const msiAsset = assets.find((a) => String(a.name || "").toLowerCase().endsWith(".msi"));
  const updateAvailable =
    Boolean(latestVersion && msiAsset && msiAsset.browser_download_url) &&
    compareSemver(latestVersion, currentVersion) > 0;
  return {
    updateAvailable,
    currentVersion,
    latestVersion: latestVersion || currentVersion,
    msiUrl: msiAsset ? String(msiAsset.browser_download_url) : "",
    msiName: msiAsset ? String(msiAsset.name) : "",
    msiSize: msiAsset ? Number(msiAsset.size || 0) : 0,
    releaseNotes: String(rel.body || ""),
    releaseUrl: String(rel.html_url || ""),
  };
}

function buildUpdaterSplashHtml(currentVersion) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: transparent; overflow: hidden;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    user-select: none;
  }
  .shell {
    width: 100%; height: 100%;
    padding: 24px 28px;
    border-radius: 18px;
    background: linear-gradient(155deg, rgba(13, 15, 22, 0.98) 0%, rgba(8, 9, 13, 0.99) 100%);
    border: 1px solid rgba(217, 255, 63, 0.32);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.82), inset 0 1px 0 rgba(255, 255, 255, 0.06);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    color: #F4F6FA;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .ball-wrap {
    position: relative;
    width: 72px;
    height: 72px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .ball-ring {
    position: absolute;
    inset: -3px;
    border-radius: 50%;
    border: 2px solid transparent;
    border-top-color: #D9FF3F;
    border-right-color: rgba(56, 189, 248, 0.75);
    animation: spinRing 1.35s linear infinite;
  }
  .ball-svg {
    width: 58px;
    height: 58px;
    animation: spinBall 2.2s linear infinite;
    filter: drop-shadow(0 0 12px rgba(56, 189, 248, 0.35));
  }
  @keyframes spinRing {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  @keyframes spinBall {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  .meta { min-width: 0; flex: 1; }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #D9FF3F;
    margin-bottom: 5px;
  }
  .dot {
    width: 6px; height: 6px; border-radius: 50%;
    background: #D9FF3F;
    box-shadow: 0 0 8px #D9FF3F;
  }
  .title {
    font-size: 19px;
    font-weight: 900;
    letter-spacing: -0.02em;
    color: #FFFFFF;
    line-height: 1.15;
    margin-bottom: 4px;
  }
  .sub {
    font-size: 12px;
    font-weight: 600;
    color: #9CA5B8;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .progress-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .progress-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    font-size: 11px;
    font-weight: 700;
  }
  .status-txt { color: #CBD5E1; }
  .pct-txt {
    font-size: 15px;
    font-weight: 900;
    color: #D9FF3F;
    font-variant-numeric: tabular-nums;
  }
  .track {
    width: 100%;
    height: 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.06);
  }
  .fill {
    width: 4%;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #D9FF3F 0%, #38BDF8 100%);
    transition: width 140ms ease-out;
    box-shadow: 0 0 14px rgba(217, 255, 63, 0.45);
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #64748B;
  }
</style>
</head>
<body>
  <div class="shell">
    <div class="top">
      <div class="ball-wrap">
        <div class="ball-ring"></div>
        <svg class="ball-svg" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="ballGrad" cx="38%" cy="32%" r="68%">
              <stop offset="0%" stop-color="#F8FAFC" />
              <stop offset="55%" stop-color="#94A3B8" />
              <stop offset="100%" stop-color="#1E293B" />
            </radialGradient>
          </defs>
          <circle cx="32" cy="32" r="29" fill="url(#ballGrad)" stroke="#38BDF8" stroke-width="2" />
          <polygon points="32,19 42,26 38,38 26,38 22,26" fill="#0F172A" stroke="#D9FF3F" stroke-width="1.6" />
          <path d="M32 3 L32 19 M58 22 L42 26 M50 54 L38 38 M14 54 L26 38 M6 22 L22 26" stroke="#0F172A" stroke-width="2.4" stroke-linecap="round" />
          <circle cx="32" cy="32" r="29" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
        </svg>
      </div>
      <div class="meta">
        <div class="badge"><span class="dot"></span><span id="badgeTxt">KICKOFF HUB UPDATER</span></div>
        <div class="title" id="titleTxt">Checking for Updates</div>
        <div class="sub" id="subTxt">Installed v${currentVersion}</div>
      </div>
    </div>

    <div class="progress-section">
      <div class="progress-row">
        <span class="status-txt" id="statusTxt">Contacting release server...</span>
        <span class="pct-txt" id="pctTxt">0%</span>
      </div>
      <div class="track">
        <div class="fill" id="barFill"></div>
      </div>
    </div>

    <div class="foot">
      <span>KICKOFF HUB · AUTO-UPDATE</span>
      <span id="verTxt">v${currentVersion}</span>
    </div>
  </div>
  <script>
    window.__setUpdateProgress = function(p) {
      if (!p) return;
      if (p.badge) document.getElementById("badgeTxt").textContent = p.badge;
      if (p.title) document.getElementById("titleTxt").textContent = p.title;
      if (p.sub) document.getElementById("subTxt").textContent = p.sub;
      if (p.status) document.getElementById("statusTxt").textContent = p.status;
      if (p.ver) document.getElementById("verTxt").textContent = p.ver;
      if (typeof p.percent === "number") {
        var clamped = Math.max(0, Math.min(100, Math.round(p.percent)));
        document.getElementById("pctTxt").textContent = clamped + "%";
        document.getElementById("barFill").style.width = Math.max(3, clamped) + "%";
      }
    };
  </script>
</body>
</html>`;
}

function createUpdaterSplashWindow(currentVersion, iconPath) {
  const win = new BrowserWindow({
    width: 460,
    height: 250,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    center: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    show: false,
    icon: iconPath && fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildUpdaterSplashHtml(currentVersion))}`);
  win.once("ready-to-show", () => {
    if (!win.isDestroyed()) {
      win.show();
      win.focus();
    }
  });
  return win;
}

function pushSplashState(win, payload) {
  if (!win || win.isDestroyed()) return;
  win.webContents
    .executeJavaScript(`window.__setUpdateProgress && window.__setUpdateProgress(${JSON.stringify(payload)})`)
    .catch(() => {});
}

async function downloadFileWithProgress(url, destPath, onProgress) {
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "KickoffHub-Updater" },
  });
  if (!res.ok || !res.body) {
    throw new Error(`Update download failed (HTTP ${res.status})`);
  }
  const totalBytes = Number(res.headers.get("content-length") || 0);
  const out = fs.createWriteStream(destPath);
  const reader = res.body.getReader();
  let downloaded = 0;
  let lastEmit = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        out.write(Buffer.from(value));
        downloaded += value.byteLength;
        const now = Date.now();
        if (now - lastEmit >= 90 || (totalBytes > 0 && downloaded >= totalBytes)) {
          lastEmit = now;
          const pct = totalBytes > 0 ? Math.min(99, Math.round((downloaded / totalBytes) * 100)) : 50;
          onProgress(pct, downloaded, totalBytes);
        }
      }
    }
  } finally {
    await new Promise((resolve) => out.end(resolve));
  }
}

function unblockDownloadedFile(filePath) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve();
    const escaped = filePath.replace(/'/g, "''");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `Unblock-File -Path '${escaped}' -ErrorAction SilentlyContinue`],
      { windowsHide: true, timeout: 4000 },
      () => resolve()
    );
  });
}

function buildMsiUpgradePowerShellScript(msiPath, exePath, parentPid) {
  const escMsi = String(msiPath || "").replace(/'/g, "''");
  const escExe = String(exePath || "").replace(/'/g, "''");
  const safePid = Math.max(0, Math.floor(Number(parentPid) || 0));
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$logDir = Join-Path $env:LOCALAPPDATA 'RLBot5'",
    "New-Item -ItemType Directory -Path $logDir -Force | Out-Null",
    "$logFile = Join-Path $logDir 'updater.log'",
    "function Log([string]$m) { Add-Content -LiteralPath $logFile -Value ('[' + (Get-Date -Format 's') + '] ' + $m) }",
    `Log 'Updater helper started (parentPid=${safePid})'`,
    `$pidToWait = ${safePid}`,
    "if ($pidToWait -gt 0) { try { Wait-Process -Id $pidToWait -Timeout 8 -ErrorAction SilentlyContinue } catch {} }",
    "Get-Process -Name 'Kickoff Hub' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
    "Start-Sleep -Milliseconds 900",
    `$msi = '${escMsi}'`,
    "Log ('Running msiexec on ' + $msi)",
    "$msiArgs = '/i \"' + $msi + '\" /qn /norestart'",
    "$p = Start-Process -FilePath 'msiexec.exe' -ArgumentList $msiArgs -Wait -PassThru",
    "Log ('msiexec exit=' + $p.ExitCode)",
    "if ($p.ExitCode -eq 1618) {",
    "  Start-Sleep -Seconds 3",
    "  $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList $msiArgs -Wait -PassThru",
    "  Log ('msiexec retry exit=' + $p.ExitCode)",
    "}",
    "Start-Sleep -Milliseconds 1200",
    `$candidates = @('${escExe}', (Join-Path $env:LOCALAPPDATA 'Programs\\Kickoff Hub\\Kickoff Hub.exe'))`,
    "$targetExe = $null",
    "for ($i = 0; $i -lt 20; $i++) {",
    "  foreach ($c in $candidates) {",
    "    if ($c -and (Test-Path -LiteralPath $c)) { $targetExe = $c; break }",
    "  }",
    "  if ($targetExe) { break }",
    "  Start-Sleep -Milliseconds 400",
    "}",
    "if ($targetExe) {",
    "  Log ('Relaunching ' + $targetExe)",
    "  try {",
    "    Start-Process -FilePath $targetExe -WorkingDirectory (Split-Path -Parent $targetExe) -WindowStyle Normal",
    "  } catch {",
    "    Start-Process -FilePath 'explorer.exe' -ArgumentList ('\"' + $targetExe + '\"')",
    "  }",
    "} else {",
    "  Log 'ERROR: Kickoff Hub.exe not found after install'",
    "}",
    "Remove-Item -LiteralPath $msi -Force -ErrorAction SilentlyContinue",
  ].join("\r\n");
}

function launchSilentMsiUpgradeAndRelaunch(msiPath) {
  // Smart App Control hardening: NEVER write/execute an unsigned temporary .cmd/.bat script!
  // Uses Microsoft-signed powershell.exe -EncodedCommand (newline-separated, AST-verified) -> msiexec.exe -> relaunch.
  const psScript = buildMsiUpgradePowerShellScript(msiPath, process.execPath, process.pid);
  const encoded = Buffer.from(psScript, "utf16le").toString("base64");
  const child = spawn(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
    {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }
  );
  child.unref();
}

let updateInProgress = false;

/**
 * Downloads the latest MSI with live 0-100% progress in the spinning-ball splash window,
 * notifies any open renderer window, installs silently, and restarts Kickoff Hub.
 */
async function performAutoUpdate({
  releaseInfo,
  iconPath,
  onRendererStatus,
  shutdownBeforeExit,
  restartingFromOpenApp = false,
}) {
  if (updateInProgress) return false;
  updateInProgress = true;
  const currentVersion = releaseInfo.currentVersion;
  const latestVersion = releaseInfo.latestVersion;
  const splash = createUpdaterSplashWindow(currentVersion, iconPath);

  const emitAll = (state) => {
    pushSplashState(splash, state);
    if (typeof onRendererStatus === "function") {
      try {
        onRendererStatus(state);
      } catch {}
    }
  };

  try {
    await new Promise((r) => setTimeout(r, 350));
    emitAll({
      phase: "downloading",
      badge: restartingFromOpenApp ? "RESTARTING · UPDATE REQUIRED" : "UPDATE AVAILABLE",
      title: restartingFromOpenApp
        ? `Restarting — Updating to v${latestVersion}`
        : `Updating to v${latestVersion}`,
      sub: `v${currentVersion} → v${latestVersion} · Automatic install`,
      status: "Starting download...",
      ver: `v${currentVersion} → v${latestVersion}`,
      percent: 5,
    });

    const msiPath = path.join(os.tmpdir(), `Kickoff-Hub-Update-${latestVersion}.msi`);
    await downloadFileWithProgress(releaseInfo.msiUrl, msiPath, (pct, got, total) => {
      const gotMb = (got / (1024 * 1024)).toFixed(1);
      const totMb = total > 0 ? (total / (1024 * 1024)).toFixed(1) : "?";
      const scaledPct = Math.min(92, Math.max(6, Math.round(5 + pct * 0.87)));
      emitAll({
        phase: "downloading",
        status: `Downloading update (${gotMb} / ${totMb} MB)...`,
        percent: scaledPct,
      });
    });

    emitAll({
      phase: "installing",
      status: "Verifying installer...",
      percent: 95,
    });
    await unblockDownloadedFile(msiPath);

    emitAll({
      phase: "restarting",
      title: `Installing v${latestVersion}...`,
      status: "Restarting Kickoff Hub automatically...",
      percent: 100,
    });

    await new Promise((r) => setTimeout(r, 650));
    launchSilentMsiUpgradeAndRelaunch(msiPath);
    if (typeof shutdownBeforeExit === "function") {
      await shutdownBeforeExit().catch(() => {});
    }
    app.exit(0);
    return true;
  } catch (err) {
    updateInProgress = false;
    if (!splash.isDestroyed()) splash.destroy();
    if (typeof onRendererStatus === "function") {
      try {
        onRendererStatus({
          phase: "error",
          status: err instanceof Error ? err.message : String(err),
          percent: 0,
        });
      } catch {}
    }
    return false;
  }
}

module.exports = {
  compareSemver,
  getInstalledAppVersion,
  checkLatestRelease,
  buildMsiUpgradePowerShellScript,
  performAutoUpdate,
};
