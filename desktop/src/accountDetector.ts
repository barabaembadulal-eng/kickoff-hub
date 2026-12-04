import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface DetectedPlatformAccount {
  platform: "steam" | "epic";
  platformId: string;
  platformHandle: string;
  accountName?: string;
  mostRecent: boolean;
  source: string;
}

/**
 * Parses Steam's local `config/loginusers.vdf` to find signed-in Steam accounts
 * (public SteamID64 + PersonaName only; never reads tokens or passwords).
 */
export function parseSteamLoginUsersVdf(raw: string): DetectedPlatformAccount[] {
  const results: DetectedPlatformAccount[] = [];
  const blockRegex = /"(7656\d{13})"\s*\{([\s\S]*?)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(raw)) !== null) {
    const steamId64 = match[1];
    const body = match[2];
    const personaMatch = /"PersonaName"\s+"([^"]+)"/i.exec(body);
    const accountMatch = /"AccountName"\s+"([^"]+)"/i.exec(body);
    const recentMatch = /"MostRecent"\s+"1"/i.exec(body);
    const personaName = personaMatch?.[1]?.trim() || accountMatch?.[1]?.trim() || `Steam_${steamId64.slice(-4)}`;
    results.push({
      platform: "steam",
      platformId: steamId64,
      platformHandle: personaName,
      accountName: accountMatch?.[1]?.trim(),
      mostRecent: Boolean(recentMatch),
      source: "Steam loginusers.vdf",
    });
  }
  results.sort((a, b) => Number(b.mostRecent) - Number(a.mostRecent));
  return results;
}

/**
 * Extracts active Steam/Epic identity hints from Rocket League's Launch.log.
 */
export function parseRocketLeagueLogAccounts(raw: string): {
  activeSteamId?: string;
  activeEpicId?: string;
  epicDisplayName?: string;
} {
  const out: { activeSteamId?: string; activeEpicId?: string; epicDisplayName?: string } = {};

  // Look for latest UniqueId=(Steam|7656...|0) or UniqueId=(Epic|...|0)
  const steamUidMatches = Array.from(raw.matchAll(/UniqueId=\(Steam\|(7656\d{13})\|\d+\)/gi));
  if (steamUidMatches.length > 0) {
    out.activeSteamId = steamUidMatches[steamUidMatches.length - 1][1];
  }

  const epicUidMatches = Array.from(raw.matchAll(/UniqueId=\(Epic\|([a-f0-9]{16,64})\|\d+\)/gi));
  if (epicUidMatches.length > 0) {
    out.activeEpicId = epicUidMatches[epicUidMatches.length - 1][1];
  } else {
    // Also check datarouter UserID=|<epicId>|||
    const drMatches = Array.from(raw.matchAll(/UserID=\|([a-f0-9]{24,64})\|\|\|/gi));
    if (drMatches.length > 0) {
      out.activeEpicId = drMatches[drMatches.length - 1][1];
    }
  }

  const epicNameMatches = Array.from(
    raw.matchAll(/(?:EpicDisplayName|DisplayName)\s*[=:]\s*["']?([A-Za-z0-9 _.-]{2,28})["']?/gi)
  );
  if (epicNameMatches.length > 0) {
    out.epicDisplayName = epicNameMatches[epicNameMatches.length - 1][1].trim();
  }

  return out;
}

/**
 * Auto-detects verified local Steam and Epic Games accounts on this Windows PC
 * so the user can verify with 1 click and sync across devices.
 */
export function detectLocalPlatformAccounts(): DetectedPlatformAccount[] {
  const found: DetectedPlatformAccount[] = [];
  const seenKeys = new Set<string>();

  const addUnique = (acct: DetectedPlatformAccount) => {
    const key = `${acct.platform}:${acct.platformId.toLowerCase()}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    found.push(acct);
  };

  // 1. Check Rocket League Launch.log first to know which account actually played RL last
  const rlLogPaths = [
    path.join(os.homedir(), "Documents", "My Games", "Rocket League", "TAGame", "Logs", "Launch.log"),
    path.join(os.homedir(), "OneDrive", "Documents", "My Games", "Rocket League", "TAGame", "Logs", "Launch.log"),
  ];
  let logInfo: ReturnType<typeof parseRocketLeagueLogAccounts> = {};
  for (const logPath of rlLogPaths) {
    if (fs.existsSync(logPath)) {
      try {
        const stat = fs.statSync(logPath);
        // Read last 256 KB for speed
        const fd = fs.openSync(logPath, "r");
        const size = Math.min(stat.size, 262_144);
        const buf = Buffer.alloc(size);
        fs.readSync(fd, buf, 0, size, Math.max(0, stat.size - size));
        fs.closeSync(fd);
        logInfo = parseRocketLeagueLogAccounts(buf.toString("utf8"));
        break;
      } catch {}
    }
  }

  // 2. Scan Steam loginusers.vdf across common install drives
  const steamVdfPaths = [
    "C:\\Program Files (x86)\\Steam\\config\\loginusers.vdf",
    "C:\\Program Files\\Steam\\config\\loginusers.vdf",
    "D:\\Steam\\config\\loginusers.vdf",
    "E:\\Steam\\config\\loginusers.vdf",
  ];
  for (const vdfPath of steamVdfPaths) {
    if (!fs.existsSync(vdfPath)) continue;
    try {
      const raw = fs.readFileSync(vdfPath, "utf8");
      const steamAccts = parseSteamLoginUsersVdf(raw);
      for (const a of steamAccts) {
        if (logInfo.activeSteamId && a.platformId === logInfo.activeSteamId) {
          a.mostRecent = true;
          a.source = "Steam + Rocket League Verified";
        }
        addUnique(a);
      }
      break;
    } catch {}
  }

  // Fallback if RL Launch.log had a SteamID not in loginusers.vdf
  if (logInfo.activeSteamId && !seenKeys.has(`steam:${logInfo.activeSteamId}`)) {
    addUnique({
      platform: "steam",
      platformId: logInfo.activeSteamId,
      platformHandle: `Steam_${logInfo.activeSteamId.slice(-5)}`,
      mostRecent: true,
      source: "Rocket League Launch.log",
    });
  }

  // 3. Scan Epic Games Launcher logs & Rocket League Launch.log for Epic Games account
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const epicLogPath = path.join(localAppData, "EpicGamesLauncher", "Saved", "Logs", "EpicGamesLauncher.log");
  let epicNameFromLauncher = "";
  let epicIdFromLauncher = "";
  if (fs.existsSync(epicLogPath)) {
    try {
      const stat = fs.statSync(epicLogPath);
      const fd = fs.openSync(epicLogPath, "r");
      const size = Math.min(stat.size, 262_144);
      const buf = Buffer.alloc(size);
      fs.readSync(fd, buf, 0, size, Math.max(0, stat.size - size));
      fs.closeSync(fd);
      const text = buf.toString("utf8");
      const nameM = /DisplayName["']?\s*[:=]\s*["']([^"'\r\n]{2,28})["']/i.exec(text);
      if (nameM) epicNameFromLauncher = nameM[1].trim();
      const idM = /AccountId["']?\s*[:=]\s*["']([a-f0-9]{16,64})["']/i.exec(text);
      if (idM) epicIdFromLauncher = idM[1].trim();
    } catch {}
  }

  const epicId = epicIdFromLauncher || logInfo.activeEpicId;
  const epicHandle = epicNameFromLauncher || logInfo.epicDisplayName;
  if (epicId) {
    addUnique({
      platform: "epic",
      platformId: epicId,
      platformHandle: epicHandle || `Epic_${epicId.slice(0, 8)}`,
      mostRecent: !found.some((f) => f.mostRecent),
      source: epicNameFromLauncher ? "Epic Games Launcher" : "Rocket League EOS Link",
    });
  }

  // Sort most recent first
  found.sort((a, b) => Number(b.mostRecent) - Number(a.mostRecent));
  return found;
}
