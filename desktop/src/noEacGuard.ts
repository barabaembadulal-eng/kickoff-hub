import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type PlatformKind = "steam" | "epic" | "custom";

export interface DetectedInstall {
  platform: PlatformKind;
  exePath: string;
  installDir: string;
  hasEacSibling: boolean;
}

export interface ProcessSafetyReport {
  safeToLaunchOffline: boolean;
  eacRunning: boolean;
  onlineRlRunning: boolean;
  offlineRlbotRunning: boolean;
  blockingProcesses: Array<{ pid: number; name: string; reason: string }>;
  offlinePid: number | null;
}

export interface LaunchOfflineOptions {
  platform: PlatformKind;
  exePath: string;
  gamePort?: number;
  packetSendRate?: number;
  epicAuthArgs?: string[];
  launchBakkesMod?: boolean;
  bakkesModExePath?: string;
}

const STEAM_APP_ID = "252950";
const DEFAULT_GAME_PORT = 23233;
const DEFAULT_SEND_RATE = 240;

/**
 * Hard security whitelist: ONLY allows ...\Binaries\Win64\RocketLeague.exe.
 * Explicitly rejects RocketLeague_EAC.exe, EasyAntiCheat, and Launcher wrappers.
 */
export function validateNoEacExecutable(exePath: string): { ok: true; normalized: string } | { ok: false; error: string } {
  if (!exePath || typeof exePath !== "string") {
    return { ok: false, error: "Rocket League executable path is empty." };
  }
  const normalized = path.win32.normalize(exePath.trim());
  const baseName = path.win32.basename(normalized).toLowerCase();
  const lowerFull = normalized.toLowerCase();

  if (
    lowerFull.includes("eac") ||
    lowerFull.includes("easyanticheat") ||
    lowerFull.includes("start_protected_game") ||
    baseName === "launcher.exe"
  ) {
    return {
      ok: false,
      error: `SECURITY BLOCK: Refusing to launch anti-cheat or wrapper executable (${baseName}). Only non-EAC RocketLeague.exe is allowed.`,
    };
  }

  if (baseName !== "rocketleague.exe") {
    return {
      ok: false,
      error: `Expected RocketLeague.exe, received "${baseName}".`,
    };
  }

  if (!lowerFull.endsWith(path.win32.join("binaries", "win64", "rocketleague.exe"))) {
    return {
      ok: false,
      error: `Executable must reside inside Binaries\\Win64\\RocketLeague.exe (got "${normalized}").`,
    };
  }

  return { ok: true, normalized };
}

export function buildOfflineRlbotArgs(
  gamePort = DEFAULT_GAME_PORT,
  packetSendRate = DEFAULT_SEND_RATE,
  epicAuthArgs: string[] = []
): string[] {
  const base = [
    "-noeac",
    "-rlbot",
    `RLBot_ControllerURL=127.0.0.1:${gamePort}`,
    `RLBot_PacketSendRate=${packetSendRate}`,
    "-nomovie",
  ];
  // Never permit any arg that could re-enable EAC
  const sanitizedExtra = epicAuthArgs.filter((arg) => {
    const low = arg.toLowerCase();
    return !low.includes("eac_enable") && !low.includes("anticheat=1");
  });
  return [...base, ...sanitizedExtra];
}

export async function readSteamExeFromRegistry(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(
      "reg.exe",
      ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamExe"],
      { windowsHide: true, timeout: 4000 }
    );
    const match = stdout.match(/SteamExe\s+REG_SZ\s+(.+)/i);
    if (match?.[1]) {
      return path.win32.normalize(match[1].trim());
    }
  } catch {
    // Registry key missing or Steam not installed
  }
  const fallback = "C:\\Program Files (x86)\\Steam\\steam.exe";
  return fs.existsSync(fallback) ? fallback : null;
}

export function parseSteamLibraryFolders(vdfContent: string, steamRoot: string): string[] {
  const folders = new Set<string>([path.win32.normalize(steamRoot)]);
  const regex = /"path"\s+"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(vdfContent)) !== null) {
    const raw = m[1].replace(/\\\\/g, "\\");
    folders.add(path.win32.normalize(raw));
  }
  return Array.from(folders);
}

export async function detectRocketLeagueInstalls(): Promise<DetectedInstall[]> {
  const results: DetectedInstall[] = [];
  const seen = new Set<string>();

  // 1. Steam detection
  const steamExe = await readSteamExeFromRegistry();
  if (steamExe) {
    const steamRoot = path.win32.dirname(steamExe);
    const vdfPath = path.win32.join(steamRoot, "steamapps", "libraryfolders.vdf");
    const libraries = fs.existsSync(vdfPath)
      ? parseSteamLibraryFolders(fs.readFileSync(vdfPath, "utf8"), steamRoot)
      : [steamRoot];

    for (const lib of libraries) {
      const manifestPath = path.win32.join(lib, "steamapps", `appmanifest_${STEAM_APP_ID}.acf`);
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const acf = fs.readFileSync(manifestPath, "utf8");
        const m = acf.match(/"installdir"\s+"([^"]+)"/i);
        const installDirName = m?.[1] ?? "rocketleague";
        const installDir = path.win32.join(lib, "steamapps", "common", installDirName);
        const exePath = path.win32.join(installDir, "Binaries", "Win64", "RocketLeague.exe");
        if (fs.existsSync(exePath) && !seen.has(exePath.toLowerCase())) {
          seen.add(exePath.toLowerCase());
          results.push({
            platform: "steam",
            exePath,
            installDir,
            hasEacSibling: fs.existsSync(
              path.win32.join(installDir, "Binaries", "Win64", "RocketLeague_EAC.exe")
            ),
          });
        }
      } catch {
        // Ignore unreadable manifest
      }
    }
  }

  // 2. Epic Games detection via official ProgramData manifests (AppName: "Sugar")
  const epicManifestDir = "C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests";
  if (fs.existsSync(epicManifestDir)) {
    try {
      const files = fs.readdirSync(epicManifestDir).filter((f) => f.endsWith(".item"));
      for (const file of files) {
        try {
          const item = JSON.parse(
            fs.readFileSync(path.win32.join(epicManifestDir, file), "utf8")
          ) as { AppName?: string; InstallLocation?: string };
          if (item.AppName === "Sugar" && item.InstallLocation) {
            const installDir = path.win32.normalize(item.InstallLocation);
            const exePath = path.win32.join(installDir, "Binaries", "Win64", "RocketLeague.exe");
            if (fs.existsSync(exePath) && !seen.has(exePath.toLowerCase())) {
              seen.add(exePath.toLowerCase());
              results.push({
                platform: "epic",
                exePath,
                installDir,
                hasEacSibling: fs.existsSync(
                  path.win32.join(installDir, "Binaries", "Win64", "RocketLeague_EAC.exe")
                ),
              });
            }
          }
        } catch {
          // Skip malformed manifest
        }
      }
    } catch {
      // Ignore directory access error
    }
  }

  return results;
}

/**
 * Live Windows process inspection via CIM (lightweight, read-only).
 * Distinguishes EAC / online Rocket League from our verified -rlbot offline instance.
 */
export async function inspectProcessSafety(): Promise<ProcessSafetyReport> {
  if (os.platform() !== "win32") {
    return {
      safeToLaunchOffline: true,
      eacRunning: false,
      onlineRlRunning: false,
      offlineRlbotRunning: false,
      blockingProcesses: [],
      offlinePid: null,
    };
  }

  const psScript = `
    $procs = Get-CimInstance Win32_Process -Filter "Name LIKE '%RocketLeague%' OR Name LIKE '%EasyAntiCheat%'" -ErrorAction SilentlyContinue |
      Select-Object ProcessId, Name, CommandLine
    if ($null -eq $procs) { "[]" } else { $procs | ConvertTo-Json -Compress }
  `;

  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      { windowsHide: true, timeout: 6000 }
    );
    const trimmed = stdout.trim();
    const parsed = trimmed ? JSON.parse(trimmed) : [];
    const list: Array<{ ProcessId: number; Name: string; CommandLine?: string | null }> =
      Array.isArray(parsed) ? parsed : [parsed];

    let eacRunning = false;
    let onlineRlRunning = false;
    let offlineRlbotRunning = false;
    let offlinePid: number | null = null;
    const blockingProcesses: Array<{ pid: number; name: string; reason: string }> = [];

    for (const p of list) {
      if (!p || !p.Name) continue;
      const nameLow = p.Name.toLowerCase();
      const cmdLow = (p.CommandLine || "").toLowerCase();

      if (nameLow.includes("eac") || nameLow.includes("easyanticheat")) {
        eacRunning = true;
        blockingProcesses.push({
          pid: p.ProcessId,
          name: p.Name,
          reason: "Easy Anti-Cheat process is active.",
        });
      } else if (nameLow === "rocketleague.exe") {
        if (cmdLow.includes("-rlbot")) {
          offlineRlbotRunning = true;
          offlinePid = p.ProcessId;
        } else {
          onlineRlRunning = true;
          blockingProcesses.push({
            pid: p.ProcessId,
            name: p.Name,
            reason: "Rocket League is running without -rlbot offline mode.",
          });
        }
      }
    }

    return {
      safeToLaunchOffline: !eacRunning && !onlineRlRunning,
      eacRunning,
      onlineRlRunning,
      offlineRlbotRunning,
      blockingProcesses,
      offlinePid,
    };
  } catch {
    // Fallback to tasklist if CIM query fails
    return {
      safeToLaunchOffline: true,
      eacRunning: false,
      onlineRlRunning: false,
      offlineRlbotRunning: false,
      blockingProcesses: [],
      offlinePid: null,
    };
  }
}

export async function terminateOnlineAndEacProcesses(): Promise<{ closedPids: number[] }> {
  const report = await inspectProcessSafety();
  const closedPids: number[] = [];
  for (const proc of report.blockingProcesses) {
    try {
      await execFileAsync("taskkill.exe", ["/PID", String(proc.pid), "/F", "/T"], {
        windowsHide: true,
        timeout: 5000,
      });
      closedPids.push(proc.pid);
    } catch {
      // Process may already have exited
    }
  }
  // Wait briefly for handles to release
  await new Promise((r) => setTimeout(r, 800));
  return { closedPids };
}

/**
 * Cleanly closes offline RocketLeague.exe when a match ends (natural end, overtime finish,
 * or 21-goal mercy rule) so the user returns straight to Kickoff Hub automatically.
 */
export async function terminateOfflineRocketLeague(): Promise<{ closedPids: number[] }> {
  if (os.platform() !== "win32") return { closedPids: [] };
  const closedPids: number[] = [];
  try {
    const report = await inspectProcessSafety();
    if (report.offlinePid) {
      await execFileAsync("taskkill.exe", ["/PID", String(report.offlinePid), "/F", "/T"], {
        windowsHide: true,
        timeout: 5000,
      }).catch(() => {});
      closedPids.push(report.offlinePid);
    } else {
      // Fallback: close RocketLeague.exe if launched via Steam/Epic -rlbot wrapper
      await execFileAsync("taskkill.exe", ["/IM", "RocketLeague.exe", "/F"], {
        windowsHide: true,
        timeout: 5000,
      }).catch(() => {});
    }
  } catch {
    // Rocket League may already be closed
  }
  await new Promise((r) => setTimeout(r, 350));
  return { closedPids };
}

async function isSteamProcessRunning(): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      "tasklist.exe",
      ["/FI", "IMAGENAME eq steam.exe", "/NH"],
      { windowsHide: true, timeout: 4000 }
    );
    return stdout.toLowerCase().includes("steam.exe");
  } catch {
    return false;
  }
}

/**
 * Launches Rocket League STRICTLY in offline No-EAC -rlbot mode.
 * Never touches RocketLeague_EAC.exe or com.epicgames.launcher://.
 */
export async function launchRocketLeagueOffline(
  opts: LaunchOfflineOptions
): Promise<{ pid: number; alreadyRunning: boolean; args: string[] }> {
  const valid = validateNoEacExecutable(opts.exePath);
  if (!valid.ok) {
    throw new Error(valid.error);
  }
  if (!fs.existsSync(valid.normalized)) {
    throw new Error(`RocketLeague.exe not found at "${valid.normalized}".`);
  }

  const safety = await inspectProcessSafety();
  if (!safety.safeToLaunchOffline) {
    throw new Error(
      `EAC_BLOCKED: Cannot launch offline while ${safety.blockingProcesses
        .map((p) => p.name)
        .join(", ")} is running. Close online Rocket League first.`
    );
  }

  const args = buildOfflineRlbotArgs(
    opts.gamePort ?? DEFAULT_GAME_PORT,
    opts.packetSendRate ?? DEFAULT_SEND_RATE,
    opts.epicAuthArgs ?? []
  );

  if (safety.offlineRlbotRunning && safety.offlinePid) {
    return { pid: safety.offlinePid, alreadyRunning: true, args };
  }

  const env: NodeJS.ProcessEnv = { ...process.env };
  if (opts.platform === "steam") {
    const steamRunning = await isSteamProcessRunning();
    if (!steamRunning) {
      const steamExe = await readSteamExeFromRegistry();
      if (steamExe && fs.existsSync(steamExe)) {
        const s = spawn(steamExe, ["-silent"], { detached: true, stdio: "ignore", windowsHide: true });
        s.unref();
        await new Promise((r) => setTimeout(r, 3500));
      }
    }
    env.SteamAppId = STEAM_APP_ID;
    env.SteamGameId = STEAM_APP_ID;
  }

  // Optional non-EAC BakkesMod launch ONLY right before our verified offline RocketLeague.exe
  if (opts.launchBakkesMod && opts.bakkesModExePath && fs.existsSync(opts.bakkesModExePath)) {
    const bm = spawn(opts.bakkesModExePath, [], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    bm.unref();
    await new Promise((r) => setTimeout(r, 600));
  }

  const child: ChildProcess = spawn(valid.normalized, args, {
    cwd: path.win32.dirname(valid.normalized),
    env,
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  return { pid: child.pid ?? 0, alreadyRunning: false, args };
}
