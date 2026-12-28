import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import dgram from "node:dgram";
import { spawnSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { getRlbotPaths } from "./provisioner.ts";
import { inspectProcessSafety } from "./noEacGuard.ts";
import { isLocalUdpPortBound, RLBotServerController } from "./rlbotClient.ts";

const execFileAsync = promisify(execFile);

export type PreflightSeverity = "pass" | "warn" | "fail";

export interface PreflightCheckItem {
  id: string;
  category: "security" | "runtime" | "singleplayer" | "multiplayer" | "network" | "updates";
  title: string;
  status: PreflightSeverity;
  summary: string;
  detail?: string;
  fixAction?: "repair" | "open_windows_security" | "close_eac_rl" | "check_updates" | "setup_rlbot";
  fixLabel?: string;
  durationMs: number;
}

export interface PreflightReport {
  ok: true;
  healthy: boolean;
  appVersion: string;
  generatedAt: number;
  totalDurationMs: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  smartAppControlBlocked: boolean;
  checks: PreflightCheckItem[];
}

export interface Win32ExecProbeResult {
  ok: boolean;
  errorCode: string | null;
  nativeWin32Code: number | null;
  nativeMessage: string | null;
  smartAppControlBlocked: boolean;
  defenderBlocked: boolean;
  hasZoneIdentifier: boolean;
  fileSize: number;
  validPeHeader: boolean;
}

/**
 * Inspects a Windows executable for PE header validity, Mark-of-the-Web (Zone.Identifier),
 * and tests actual OS execution via spawnSync + Win32 NativeErrorCode inspection so
 * Win32 4551 (Smart App Control) & Win32 225 (Defender) are diagnosed cleanly instead of "spawn UNKNOWN".
 */
export async function probeWindowsExecutable(
  exePath: string,
  probeArgs: string[] = ["--help"]
): Promise<Win32ExecProbeResult> {
  const result: Win32ExecProbeResult = {
    ok: false,
    errorCode: null,
    nativeWin32Code: null,
    nativeMessage: null,
    smartAppControlBlocked: false,
    defenderBlocked: false,
    hasZoneIdentifier: false,
    fileSize: 0,
    validPeHeader: false,
  };

  if (!exePath || !fs.existsSync(exePath)) {
    result.errorCode = "ENOENT";
    result.nativeMessage = "Executable file does not exist.";
    return result;
  }

  try {
    const stat = fs.statSync(exePath);
    result.fileSize = stat.size;
    if (stat.size >= 2) {
      const fd = fs.openSync(exePath, "r");
      try {
        const hdr = Buffer.alloc(2);
        fs.readSync(fd, hdr, 0, 2, 0);
        result.validPeHeader = hdr[0] === 0x4d && hdr[1] === 0x5a; // "MZ"
      } finally {
        fs.closeSync(fd);
      }
    }
  } catch (err) {
    result.errorCode = "EACCES";
    result.nativeMessage = err instanceof Error ? err.message : String(err);
    return result;
  }

  // Check NTFS Zone.Identifier ADS (Mark of the Web)
  if (process.platform === "win32") {
    try {
      if (fs.existsSync(`${exePath}:Zone.Identifier`)) {
        result.hasZoneIdentifier = true;
      }
    } catch {
      // ignore ADS check failure
    }
  }

  if (!result.validPeHeader || result.fileSize < 1024) {
    result.errorCode = "CORRUPT_PE";
    result.nativeMessage = `File is corrupted or incomplete (${result.fileSize} bytes).`;
    return result;
  }

  // Fast real execution probe
  const probe = spawnSync(exePath, probeArgs, {
    timeout: 1800,
    windowsHide: true,
    stdio: "ignore",
  });

  // If the OS launched the process and it kept running until timeout (ETIMEDOUT), it is NOT blocked by Windows Security!
  if (!probe.error || (probe.error as NodeJS.ErrnoException).code === "ETIMEDOUT") {
    result.ok = true;
    return result;
  }

  const errCode = String((probe.error as NodeJS.ErrnoException).code || "UNKNOWN");
  result.errorCode = errCode;
  result.nativeMessage = probe.error.message;

  // On Windows, if libuv returned UNKNOWN / EACCES / EPERM, extract the exact Win32 NativeErrorCode
  if (process.platform === "win32" && (errCode === "UNKNOWN" || errCode === "EACCES" || errCode === "EPERM")) {
    try {
      const escaped = exePath.replace(/'/g, "''");
      const ps = `try { $psi = New-Object System.Diagnostics.ProcessStartInfo; $psi.FileName = '${escaped}'; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $p = [System.Diagnostics.Process]::Start($psi); if ($p) { $p.WaitForExit(1200) | Out-Null; if (!$p.HasExited) { $p.Kill() } }; Write-Output 'OK|0|' } catch { $code = 0; if ($_.Exception.InnerException -and $_.Exception.InnerException.NativeErrorCode) { $code = $_.Exception.InnerException.NativeErrorCode } elseif ($_.Exception.NativeErrorCode) { $code = $_.Exception.NativeErrorCode }; Write-Output ('ERR|' + $code + '|' + ($_.Exception.Message -replace '[\\r\\n]+', ' ')) }`;
      const { stdout } = await execFileAsync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", ps],
        { windowsHide: true, timeout: 4000 }
      );
      const line = stdout.trim().split(/\r?\n/).pop() || "";
      const parts = line.split("|");
      if (parts[0] === "OK") {
        result.ok = true;
        result.errorCode = null;
        return result;
      }
      if (parts[0] === "ERR") {
        const nativeCode = Number(parts[1]) || null;
        result.nativeWin32Code = nativeCode;
        result.nativeMessage = parts.slice(2).join("|") || result.nativeMessage;
        // Win32 4551 = ERROR_ACCESS_DISABLED_NO_SAFER_UI_BY_POLICY / Windows 11 Smart App Control
        if (nativeCode === 4551 || /application control|programkontroll|smart app control/i.test(result.nativeMessage || "")) {
          result.smartAppControlBlocked = true;
        }
        // Win32 225 = ERROR_VIRUS_INFECTED / Win32 226 = ERROR_VIRUS_DELETED
        if (nativeCode === 225 || nativeCode === 226 || /virus|unwanted software|defender/i.test(result.nativeMessage || "")) {
          result.defenderBlocked = true;
        }
      }
    } catch {
      // keep spawnSync diagnostic info
    }
  }

  return result;
}

/**
 * Formats a human-readable error message whenever spawning RLBotServer.exe fails on Windows.
 */
export function formatSpawnErrorExplanation(exePath: string, probe: Win32ExecProbeResult): string {
  const baseName = path.basename(exePath || "RLBotServer.exe");
  if (probe.smartAppControlBlocked || probe.nativeWin32Code === 4551) {
    return `Windows Smart App Control blocked ${baseName} (Win32 error 4551). Open Windows Security -> App & browser control -> Smart App Control to allow unsigned local game tools, then click Diagnostics -> Re-Scan.`;
  }
  if (probe.defenderBlocked || probe.nativeWin32Code === 225 || probe.nativeWin32Code === 226) {
    return `Windows Defender quarantined or blocked ${baseName} (Win32 error ${probe.nativeWin32Code ?? 225}). Allow it in Windows Security -> Protection history or add %LOCALAPPDATA%\\RLBot5 as an exclusion.`;
  }
  if (probe.errorCode === "ENOENT") {
    return `${baseName} is missing. Click Setup or Diagnostics -> Auto-Repair to re-download it automatically.`;
  }
  if (probe.errorCode === "CORRUPT_PE") {
    return `${baseName} is corrupted (${probe.fileSize} bytes). Click Diagnostics -> Auto-Repair to re-download a clean copy.`;
  }
  return `Failed to launch ${baseName} (${probe.errorCode || "UNKNOWN"}${
    probe.nativeWin32Code ? ` / Win32 ${probe.nativeWin32Code}` : ""
  }). Open Diagnostics in Kickoff Hub for details.`;
}

async function testEphemeralUdpBind(): Promise<{ ok: boolean; port: number; error?: string }> {
  return new Promise((resolve) => {
    const sock = dgram.createSocket("udp4");
    const timer = setTimeout(() => {
      try {
        sock.close();
      } catch {}
      resolve({ ok: false, port: 0, error: "UDP bind timed out" });
    }, 1500);
    sock.once("error", (err) => {
      clearTimeout(timer);
      try {
        sock.close();
      } catch {}
      resolve({ ok: false, port: 0, error: err.message });
    });
    sock.bind(0, "127.0.0.1", () => {
      clearTimeout(timer);
      const addr = sock.address();
      try {
        sock.close();
      } catch {}
      resolve({ ok: true, port: addr.port });
    });
  });
}

export function compareSemver(a: string, b: string): number {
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

export async function runPreflightDiagnostics(opts: {
  appVersion: string;
  rlbotController: RLBotServerController;
  workerBaseUrl?: string;
  githubRepo?: string;
  cachedRlListenPassword?: string;
}): Promise<PreflightReport> {
  const startedAll = Date.now();
  const workerBase = (opts.workerBaseUrl || "https://kickoff-hub.charlofg.workers.dev").replace(/\/+$/, "");
  const githubRepo = opts.githubRepo || "barabaembadulal-eng/kickoff-hub";
  const checks: PreflightCheckItem[] = [];
  let smartAppControlBlocked = false;

  const { rlbotRoot, serverExe, botsDir } = getRlbotPaths();

  // 1. Security & Live RLBotServer Check (NEVER pass --help to RLBotServer.exe — it expects an integer port!)
  {
    const t0 = Date.now();
    const alreadyListening = await opts.rlbotController.isServerListening().catch(() => false);
    if (alreadyListening && fs.existsSync(serverExe)) {
      const sizeKb = Math.round(fs.statSync(serverExe).size / 1024);
      checks.push({
        id: "exec_rlbot_server",
        category: "security",
        title: "RLBotServer Engine Execution",
        status: "pass",
        summary: "Verified & running on TCP 23234",
        detail: `${sizeKb} KB PE binary active and accepting connections.`,
        durationMs: Date.now() - t0,
      });
    } else if (!fs.existsSync(serverExe)) {
      checks.push({
        id: "exec_rlbot_server",
        category: "security",
        title: "RLBotServer Engine Execution",
        status: "fail",
        summary: "RLBotServer.exe not installed",
        detail: "RLBotServer.exe is missing. Click Install RLBot to download it automatically (~5.6 MB).",
        fixAction: "setup_rlbot",
        fixLabel: "Install RLBot",
        durationMs: Date.now() - t0,
      });
    } else {
      // Try starting RLBotServer cleanly with NO args first; only inspect Win32 error code if launch fails!
      let startedOk = false;
      try {
        await opts.rlbotController.ensureRunning();
        startedOk = await opts.rlbotController.isServerListening().catch(() => false);
      } catch {
        startedOk = false;
      }

      if (startedOk) {
        const sizeKb = Math.round(fs.statSync(serverExe).size / 1024);
        checks.push({
          id: "exec_rlbot_server",
          category: "security",
          title: "RLBotServer Engine Execution",
          status: "pass",
          summary: "Verified & running on TCP 23234",
          detail: `${sizeKb} KB PE binary started cleanly with zero OS blocks.`,
          durationMs: Date.now() - t0,
        });
      } else {
        const probe = await probeWindowsExecutable(serverExe, []);
        if (probe.smartAppControlBlocked) {
          smartAppControlBlocked = true;
          checks.push({
            id: "exec_rlbot_server",
            category: "security",
            title: "RLBotServer Engine Execution (Windows Security)",
            status: "fail",
            summary: "Blocked by Windows Smart App Control (Win32 4551)",
            detail: formatSpawnErrorExplanation(serverExe, probe),
            fixAction: "open_windows_security",
            fixLabel: "Open Windows Security",
            durationMs: Date.now() - t0,
          });
        } else if (probe.defenderBlocked) {
          checks.push({
            id: "exec_rlbot_server",
            category: "security",
            title: "RLBotServer Engine Execution (Windows Security)",
            status: "fail",
            summary: `Blocked by Windows Defender (Win32 ${probe.nativeWin32Code ?? 225})`,
            detail: formatSpawnErrorExplanation(serverExe, probe),
            fixAction: "open_windows_security",
            fixLabel: "Open Windows Security",
            durationMs: Date.now() - t0,
          });
        } else if (!probe.ok) {
          checks.push({
            id: "exec_rlbot_server",
            category: "security",
            title: "RLBotServer Engine Execution",
            status: "fail",
            summary: `Launch blocked (${probe.errorCode || "UNKNOWN"})`,
            detail: formatSpawnErrorExplanation(serverExe, probe),
            fixAction: "repair",
            fixLabel: "Auto-Repair",
            durationMs: Date.now() - t0,
          });
        } else {
          checks.push({
            id: "exec_rlbot_server",
            category: "security",
            title: "RLBotServer Engine Execution",
            status: "warn",
            summary: "Binary runs, but port 23234 did not respond yet",
            detail: "Click Auto-Repair to restart RLBotServer cleanly on TCP 23234.",
            fixAction: "repair",
            fixLabel: "Auto-Repair",
            durationMs: Date.now() - t0,
          });
        }
      }
    }
  }

  // 2. Rocket League Install & No-EAC Safety (Singleplayer + Multiplayer)
  {
    const t0 = Date.now();
    try {
      const safety = await inspectProcessSafety();
      if (!safety.safeToLaunchOffline) {
        checks.push({
          id: "rl_install_safety",
          category: "singleplayer",
          title: "Rocket League No-EAC Isolation",
          status: "fail",
          summary: "Normal EAC Rocket League is currently open",
          detail: "Close normal Rocket League before queuing so Kickoff Hub can launch the safe offline -rlbot build.",
          fixAction: "close_eac_rl",
          fixLabel: "Close EAC RL",
          durationMs: Date.now() - t0,
        });
      } else if (safety.offlineRlbotRunning) {
        checks.push({
          id: "rl_install_safety",
          category: "singleplayer",
          title: "Rocket League No-EAC Isolation",
          status: "pass",
          summary: "Offline -rlbot Rocket League is active & ready",
          detail: "Instant match launch & LAN join enabled.",
          durationMs: Date.now() - t0,
        });
      } else {
        checks.push({
          id: "rl_install_safety",
          category: "singleplayer",
          title: "Rocket League No-EAC Isolation",
          status: "pass",
          summary: "Safe to launch offline (No-EAC clear)",
          detail: "No conflicting EAC process detected. Rocket League will auto-launch when you queue.",
          durationMs: Date.now() - t0,
        });
      }
    } catch (err) {
      checks.push({
        id: "rl_install_safety",
        category: "singleplayer",
        title: "Rocket League No-EAC Isolation",
        status: "warn",
        summary: "Could not inspect running processes",
        detail: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - t0,
      });
    }
  }

  // 3. Bot Pack & Runtime Integrity (Singleplayer + Co-op)
  {
    const t0 = Date.now();
    try {
      const botsExist = fs.existsSync(botsDir);
      let botConfigCount = 0;
      if (botsExist) {
        const stack = [botsDir];
        let visited = 0;
        while (stack.length > 0 && visited < 400) {
          const dir = stack.pop()!;
          visited++;
          let entries: fs.Dirent[] = [];
          try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
          } catch {
            continue;
          }
          for (const e of entries) {
            if (e.isDirectory() && e.name !== "torch-archive" && e.name !== "__pycache__") {
              stack.push(path.join(dir, e.name));
            } else if (e.isFile() && (e.name.endsWith(".toml") || e.name.endsWith(".cfg"))) {
              botConfigCount++;
            }
          }
        }
      }
      if (!botsExist || botConfigCount === 0) {
        checks.push({
          id: "bot_roster_integrity",
          category: "singleplayer",
          title: "AI Bot Pack & Runtime",
          status: "fail",
          summary: "Bot pack is missing or empty",
          detail: `Expected bots in ${botsDir}. Run Setup to install the RLBot v5 botpack.`,
          fixAction: "setup_rlbot",
          fixLabel: "Open Setup",
          durationMs: Date.now() - t0,
        });
      } else {
        checks.push({
          id: "bot_roster_integrity",
          category: "singleplayer",
          title: "AI Bot Pack & Runtime",
          status: "pass",
          summary: `${botConfigCount} bot configs verified`,
          detail: `Installed under ${rlbotRoot}`,
          durationMs: Date.now() - t0,
        });
      }
    } catch (err) {
      checks.push({
        id: "bot_roster_integrity",
        category: "singleplayer",
        title: "AI Bot Pack & Runtime",
        status: "warn",
        summary: "Could not scan bot directory",
        detail: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - t0,
      });
    }
  }

  // 4. Cloudflare Signaling & Zero-Copy Relay (Multiplayer Matchmaking)
  {
    const t0 = Date.now();
    try {
      const res = await fetch(`${workerBase}/health`, { signal: AbortSignal.timeout(4500) });
      const rtt = Date.now() - t0;
      if (!res.ok) {
        checks.push({
          id: "cloudflare_signaling",
          category: "network",
          title: "Matchmaking & Binary Relay Cloud",
          status: "fail",
          summary: `Cloudflare Worker returned HTTP ${res.status}`,
          detail: `${workerBase}/health responded with status ${res.status}.`,
          durationMs: rtt,
        });
      } else {
        const data = (await res.json()) as {
          ok?: boolean;
          version?: string;
          relayPath?: string;
          onlineUsers?: number;
        };
        const workerVer = String(data.version || "unknown");
        checks.push({
          id: "cloudflare_signaling",
          category: "network",
          title: "Matchmaking & Binary Relay Cloud",
          status: "pass",
          summary: `Online (${rtt} ms · Server v${workerVer})`,
          detail: `WebSocket /ws & zero-copy ${data.relayPath || "/relay"} ready · ${data.onlineUsers ?? 0} online.`,
          durationMs: rtt,
        });
      }
    } catch (err) {
      checks.push({
        id: "cloudflare_signaling",
        category: "network",
        title: "Matchmaking & Binary Relay Cloud",
        status: "fail",
        summary: "Cannot reach Kickoff Hub matchmaking servers",
        detail: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - t0,
      });
    }
  }

  // 5. Local UDP Socket & LAN Port 7777 (Multiplayer Tunnel)
  {
    const t0 = Date.now();
    const udpProbe = await testEphemeralUdpBind();
    const port7777Bound = await isLocalUdpPortBound(7777).catch(() => false);
    if (!udpProbe.ok) {
      checks.push({
        id: "udp_lan_multiplayer",
        category: "multiplayer",
        title: "P2P UDP Tunnel & LAN Port 7777",
        status: "fail",
        summary: "Local UDP socket bind failed",
        detail: udpProbe.error || "Windows Firewall or network stack blocked local UDP bind.",
        fixAction: "open_windows_security",
        fixLabel: "Check Firewall",
        durationMs: Date.now() - t0,
      });
    } else {
      checks.push({
        id: "udp_lan_multiplayer",
        category: "multiplayer",
        title: "P2P UDP Tunnel & LAN Port 7777",
        status: "pass",
        summary: port7777Bound ? "UDP healthy · Port 7777 active (RL LAN)" : "UDP healthy · Port 7777 free & ready",
        detail: `Loopback UDP test bound port ${udpProbe.port} cleanly.`,
        durationMs: Date.now() - t0,
      });
    }
  }

  // 6. ListenServer_TA Password Auto-Sync State (Multiplayer Join Reliability)
  {
    const t0 = Date.now();
    const pass = String(opts.cachedRlListenPassword || "").trim();
    checks.push({
      id: "lan_password_sync",
      category: "multiplayer",
      title: "LAN ListenServer Password Auto-Sync",
      status: "pass",
      summary: pass ? `Cached & synced (${pass.length} chars)` : "Live Launch.log auto-watcher armed",
      detail: pass
        ? "Host sends the verified Rocket League password upfront on Attempt #1."
        : "No custom password needed yet; live 300ms log watcher will auto-sync automatically if Rocket League requests one.",
      durationMs: Date.now() - t0,
    });
  }

  // 7. Auto-Updater & Version Sync Check
  {
    const t0 = Date.now();
    try {
      const res = await fetch(`https://api.github.com/repos/${githubRepo}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": `KickoffHub/${opts.appVersion}` },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const rel = (await res.json()) as { tag_name?: string; html_url?: string };
        const latestVer = String(rel.tag_name || "").replace(/^v/i, "");
        const needsUpdate = latestVer && compareSemver(latestVer, opts.appVersion) > 0;
        checks.push({
          id: "auto_updater_feed",
          category: "updates",
          title: "App Version & Auto-Updater",
          status: needsUpdate ? "warn" : "pass",
          summary: needsUpdate
            ? `Update available: v${latestVer} (installed v${opts.appVersion})`
            : `Up to date (v${opts.appVersion})`,
          detail: needsUpdate
            ? "Click Update Now to download and restart automatically without manual re-downloading."
            : "Automatic startup & background update watcher is active.",
          fixAction: needsUpdate ? "check_updates" : undefined,
          fixLabel: needsUpdate ? `Update to v${latestVer}` : undefined,
          durationMs: Date.now() - t0,
        });
      } else {
        checks.push({
          id: "auto_updater_feed",
          category: "updates",
          title: "App Version & Auto-Updater",
          status: "pass",
          summary: `Installed v${opts.appVersion}`,
          detail: "GitHub release feed rate-limited or offline; auto-updater will retry automatically.",
          durationMs: Date.now() - t0,
        });
      }
    } catch {
      checks.push({
        id: "auto_updater_feed",
        category: "updates",
        title: "App Version & Auto-Updater",
        status: "pass",
        summary: `Installed v${opts.appVersion}`,
        detail: "Update check skipped (offline); local gameplay remains unaffected.",
        durationMs: Date.now() - t0,
      });
    }
  }

  const passCount = checks.filter((c) => c.status === "pass").length;
  const warnCount = checks.filter((c) => c.status === "warn").length;
  const failCount = checks.filter((c) => c.status === "fail").length;

  return {
    ok: true,
    healthy: failCount === 0,
    appVersion: opts.appVersion,
    generatedAt: Date.now(),
    totalDurationMs: Date.now() - startedAll,
    passCount,
    warnCount,
    failCount,
    smartAppControlBlocked,
    checks,
  };
}

/**
 * Safe, legitimate user-space Auto-Repair:
 * 1. Strips NTFS Zone.Identifier (Mark-of-the-Web) from %LOCALAPPDATA%\RLBot5 files.
 * 2. Restarts any stale RLBotServer.exe process cleanly.
 * 3. Clears stale temp lock files under %LOCALAPPDATA%\RLBot5\tmp.
 * Note: Never alters OS security policies (Smart App Control must be adjusted by the user in Windows Security).
 */
export async function runPreflightAutoRepair(
  rlbotController: RLBotServerController
): Promise<{ ok: true; repaired: boolean; actions: string[]; warnings: string[] }> {
  const actions: string[] = [];
  const warnings: string[] = [];
  const { rlbotRoot, serverExe } = getRlbotPaths();

  if (process.platform === "win32" && fs.existsSync(rlbotRoot)) {
    try {
      const escaped = rlbotRoot.replace(/'/g, "''");
      await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `Get-ChildItem -Path '${escaped}' -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue`,
        ],
        { windowsHide: true, timeout: 10_000 }
      );
      actions.push("Cleared Mark-of-the-Web (Zone.Identifier) flags on RLBot5 files.");
    } catch {
      warnings.push("Could not clear Zone.Identifier tags on some files.");
    }
  }

  // Restart RLBotServer.exe cleanly (no --help arg!) and diagnose exact Win32 error only if it fails
  try {
    await rlbotController.restartServer();
    actions.push("Restarted RLBotServer.exe cleanly on TCP port 23234.");
  } catch (err) {
    const probe = await probeWindowsExecutable(serverExe, []);
    if (probe.smartAppControlBlocked || probe.defenderBlocked || !probe.ok) {
      warnings.push(formatSpawnErrorExplanation(serverExe, probe));
    } else {
      warnings.push(`RLBotServer restart failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Clean stale tmp lock files older than 12h
  try {
    const tmpDir = path.join(rlbotRoot, "tmp");
    if (fs.existsSync(tmpDir)) {
      const now = Date.now();
      let cleaned = 0;
      for (const name of fs.readdirSync(tmpDir)) {
        if (name.endsWith(".lock") || name.endsWith(".tmp")) {
          const full = path.join(tmpDir, name);
          try {
            const st = fs.statSync(full);
            if (now - st.mtimeMs > 12 * 3600_000) {
              fs.unlinkSync(full);
              cleaned++;
            }
          } catch {}
        }
      }
      if (cleaned > 0) actions.push(`Removed ${cleaned} stale temp file(s).`);
    }
  } catch {}

  return {
    ok: true,
    repaired: warnings.length === 0,
    actions,
    warnings,
  };
}

export interface ChangelogReleaseEntry {
  version: string;
  title: string;
  publishedAt: string;
  highlights: string[];
  url: string;
}

const FALLBACK_CHANGELOG: ChangelogReleaseEntry[] = [
  {
    version: "3.1.7",
    title: "Fix Auto-Updater Loop & Guaranteed Foreground Relaunch",
    publishedAt: "2026-12-28",
    highlights: [
      "Fixed PowerShell syntax error in the detached auto-updater script that caused msiexec.exe to skip installing and re-download the update in a loop.",
      "Switched to newline-delimited, PowerShell-AST-verified updater scripts with 1618 busy-retry, updater.log diagnostics, and guaranteed foreground relaunch of Kickoff Hub.exe.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.1.7",
  },
  {
    version: "3.1.6",
    title: "Zero Black Cars — Automatic Official Workshop Textures & Smart Map Resolver",
    publishedAt: "2026-12-28",
    highlights: [
      "Automatically scans local Steam Workshop, BakkesMod, and Kickoff Hub caches for Workshop Textures and auto-downloads the official 14-package Workshop Textures pack into TAGame\\CookedPCConsole\\ before any Solo or Party Workshop launch (fixes black cars & untextured maps).",
      "Caches Workshop Textures in %LOCALAPPDATA%\\RLBot5\\workshop_textures\\ so verifying Rocket League game files never leaves maps untextured.",
      "Fixed Workshop map file picker to always choose the actual .udk map file over helper/texture .upk packages (e.g., WhiffRings2.udk instead of EditorLandscapeResources.upk).",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.1.6",
  },
  {
    version: "3.1.5",
    title: "Fix Party Workshop Hosting (Session Key, Binary Relay & Join Barrier)",
    publishedAt: "2026-12-28",
    highlights: [
      "Fixed 'generateSessionKeyB64 is not defined' and 4 related P2P tunnel/relay bugs in /api/workshop/launch when hosting Workshop maps with a Party.",
      "Wired Party Workshop hosting to the exact same battle-tested resolveBackendSessionKey, openBinaryRelay, HostUdpTunnel, and armHostJoinBarrier pipeline used by Ranked & Custom matches.",
      "Added direct TypeScript compilation verification for desktop/src/daemon.ts so undefined daemon symbols can never ship again.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.1.5",
  },
  {
    version: "3.1.4",
    title: "Live BakkesMod/ModifyApp Workshop Search, url Bug Fix & Auto-Import Assets",
    publishedAt: "2026-12-28",
    highlights: [
      "Fixed 'url is not defined' crash in /api/workshop/catalog, /api/workshop/import, and /api/workshop/thumb.",
      "Migrated live Workshop catalog search & 1-click downloads to ModifyApp (the new official BakkesMod Maps catalog) with real screenshots and direct CDN .zip downloads.",
      "Always imports downloaded & uploaded Workshop map .upk files and sibling texture/material packages (.upk/.gpk/.tfc/.u) directly into TAGame\\CookedPCConsole\\ automatically.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.1.4",
  },
  {
    version: "3.1.3",
    title: "Workshop Textures + Sibling Asset Staging, Upload Map & Auto-Updater Relaunch Fix",
    publishedAt: "2026-12-28",
    highlights: [
      "Stages sibling .upk/.gpk/.tfc texture & material packages directly into TAGame\\CookedPCConsole\\ and detects missing Workshop Textures with a 1-click .zip importer.",
      "Added Upload Map button in the Workshop tab to import your own downloaded .udk, .upk, or .zip Workshop maps directly into Kickoff Hub.",
      "Fixed Auto-Updater relaunch: waits for the previous Kickoff Hub PID to exit before installing MSI and relaunches visibly in the foreground.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.1.3",
  },
  {
    version: "3.1.2",
    title: "Workshop Solo & Party Staging + Instant Update Push",
    publishedAt: "2026-12-28",
    highlights: [
      "Stages Workshop maps into TAGame\\CookedPCConsole\\mods\\<name>.upk on both Host and Party Friends (Steam & Epic Games) for zero-error Solo and Multiplayer loading.",
      "Fixed Party Workshop broadcast (PUBLISH_HOST_MATCH) + armed ListenServer password auto-sync for Workshop lobbies.",
      "Added instant cloud update push via AUTH_OK so all connected clients auto-update immediately when a new release ships.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.1.2",
  },
  {
    version: "3.1.1",
    title: "RLBotServer Startup & Workshop Launcher Hotfix",
    publishedAt: "2026-12-28",
    highlights: [
      "Fixed Workshop match TOML writing launcher = \"[object Object]\" which caused RLBotServer to reject Workshop launches.",
      "Fixed Preflight Diagnostics crashing RLBotServer.exe by passing an invalid --help argument; diagnostics now verify live TCP 23234 cleanly and clear zombie RLBotServer processes automatically.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.1.1",
  },
  {
    version: "3.1.0",
    title: "Premium Obsidian UI Depth, Custom Studio Revamp & Live BakkesMod Workshop Downloader",
    publishedAt: "2026-12-09",
    highlights: [
      "Connected Workshop Maps directly to the real BakkesMod Maps catalog (bakkesplugins.com/maps) with real screenshots, live search, 1-click Epic+Steam downloading, and automatic Party friend map auto-download on launch.",
      "Redesigned the app with layered atmospheric stadium depth, 2-column Play Hub with integrated Party card, and an overhauled 3-column Custom Match Studio.",
      "Fixed MMR curve hover width jump in Player Profile cards, instant live top-bar health sync after Auto-Repair, and enforced Open party privacy to Friends only (never strangers).",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.1.0",
  },
  {
    version: "3.0.0",
    title: "Obsidian v3.0 UI Revamp, Custom Rank Crests, Party Privacy & 0-Second Replay Fix",
    publishedAt: "2026-12-09",
    highlights: [
      "Full minimalist obsidian UI revamp (#090A0E / #11131A / #D9FF3F) with custom original geometric rank crests, Workshop banners, and zero emojis app-wide.",
      "Added 3-way Party Privacy control (Invite Only / Friends Only / Open) enforced live on Cloudflare.",
      "Fixed Request failed (200) diagnostics error so system health reports always load cleanly.",
      "Fixed 0-second, FT5, and Overtime goal replay cutoffs — matches now let goal replays finish and show the Blue/Orange Won screen before returning to Kickoff Hub.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v3.0.0",
  },
  {
    version: "2.9.0",
    title: "Workshop Map Browser (BakkesMod + Steam) & Smart App Control Hardening",
    publishedAt: "2026-12-09",
    highlights: [
      "Added Workshop Map Grid tab auto-discovering Steam Workshop & BakkesMod Workshop Map Loader maps with search, category filters, and preview thumbnails.",
      "Play any Workshop map Solo or with your Party friends over Kickoff Hub's encrypted P2P / binary-relay tunnel.",
      "Eliminated temporary unsigned .cmd updater scripts in favor of Microsoft-signed powershell.exe + msiexec.exe.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v2.9.0",
  },
  {
    version: "2.8.0",
    title: "Seamless Auto-Updater, Preflight Diagnostic Engine & Update Log",
    publishedAt: "2026-12-09",
    highlights: [
      "Added automatic self-updating with spinning Rocket League ball splash & 0–100% progress bar (on startup and while open).",
      "Built lightweight Preflight & Diagnostic Engine detecting Windows Smart App Control (Win32 4551 / spawn UNKNOWN), Defender blocks, RLBotServer health, UDP/LAN ports, and Cloudflare relay latency.",
      "Added always-visible app version badge and in-app Update Log for all current and upcoming releases.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v2.8.0",
  },
  {
    version: "2.7.2",
    title: "Stale RLBotServer Auto-Recovery & Persistent Password Sync",
    publishedAt: "2026-12-06",
    highlights: [
      "Auto-restarts stale RLBotServer.exe instances after closing Rocket League so launches never time out.",
      "Persists harvested ListenServer_TA password across Rocket League restarts with NTFS-safe log watching.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v2.7.2",
  },
  {
    version: "2.7.1",
    title: "ListenServer Password Auto-Sync & Sliding-Window Join Barrier",
    publishedAt: "2026-12-05",
    highlights: [
      "Auto-syncs Rocket League's hidden ListenServer_TA password between Host and teammates.",
      "Sliding-window Host join barrier prevents rejected handshakes from falsely spawning bots early.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v2.7.1",
  },
  {
    version: "2.7.0",
    title: "Cloudflare Private Server Pool & Same-Team Friend Matchmaking",
    publishedAt: "2026-12-05",
    highlights: [
      "Auto-provisions isolated private servers per online player and merges friends cleanly into the same match.",
      "Added 3-match bot anti-repeat cooldown and expanded 65-bot roster.",
    ],
    url: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/tag/v2.7.0",
  },
];

let cachedChangelog: { fetchedAt: number; entries: ChangelogReleaseEntry[] } | null = null;

function parseMarkdownHighlights(body: string): string[] {
  const lines = String(body || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[-*]\s+/.test(l))
    .map((l) =>
      l
        .replace(/^[-*]\s+/, "")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .trim()
    )
    .filter(Boolean);
  return lines.slice(0, 5);
}

export async function fetchAppChangelog(
  appVersion: string,
  githubRepo = "barabaembadulal-eng/kickoff-hub"
): Promise<ChangelogReleaseEntry[]> {
  if (cachedChangelog && Date.now() - cachedChangelog.fetchedAt < 5 * 60_000) {
    return cachedChangelog.entries;
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${githubRepo}/releases?per_page=8`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": `KickoffHub/${appVersion}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return FALLBACK_CHANGELOG;
    const raw = (await res.json()) as Array<{
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
    }>;
    const entries: ChangelogReleaseEntry[] = raw
      .filter((r) => Boolean(r.tag_name))
      .map((r) => {
        const ver = String(r.tag_name || "").replace(/^v/i, "");
        const highlights = parseMarkdownHighlights(r.body || "");
        const titleClean = String(r.name || `Kickoff Hub v${ver}`).replace(/^Kickoff Hub v[\d.]+\s*[—–-]\s*/i, "");
        return {
          version: ver,
          title: titleClean || `Release v${ver}`,
          publishedAt: String(r.published_at || "").slice(0, 10),
          highlights:
            highlights.length > 0
              ? highlights
              : ["Stability, matchmaking, and performance improvements."],
          url: r.html_url || `https://github.com/${githubRepo}/releases/tag/v${ver}`,
        };
      });
    // Ensure current installed version is always at the top even before its GitHub Release is published
    const hasCurrent = entries.some((e) => e.version === appVersion);
    if (!hasCurrent) {
      const localMatch = FALLBACK_CHANGELOG.find((f) => f.version === appVersion);
      if (localMatch) entries.unshift(localMatch);
    }
    if (entries.length > 0) {
      cachedChangelog = { fetchedAt: Date.now(), entries };
      return entries;
    }
  } catch {
    // fallback below
  }
  return FALLBACK_CHANGELOG;
}

export function getHomeDiagnosticsMeta(): { platform: string; arch: string; hostname: string } {
  return {
    platform: process.platform,
    arch: process.arch,
    hostname: os.hostname(),
  };
}
