import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { sanitizeUe3PlayerName } from "./rlbotClient.ts";

export type WorkshopCategory = "rings" | "dribble" | "speedjump" | "training" | "multiplayer" | "other";

export interface WorkshopMapItem {
  id: string;
  title: string;
  description: string;
  author: string;
  category: WorkshopCategory;
  source: "steam" | "bakkesmod" | "custom";
  mapFilePath: string;
  mapFileName: string;
  folderPath: string;
  fileSizeBytes: number;
  previewUrl: string | null;
  localPreviewPath: string | null;
  steamWorkshopId: string | null;
}

export interface WorkshopConfig {
  customFolders: string[];
}

interface SteamMetaCacheEntry {
  title: string;
  description: string;
  previewUrl: string | null;
}

const steamMetaCache = new Map<string, SteamMetaCacheEntry>();
let lastDiscoveredMaps: WorkshopMapItem[] = [];

function getWorkshopConfigPath(): string {
  const base = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  return path.join(base, "KickoffHub", "workshop_config.json");
}

export function loadWorkshopConfig(): WorkshopConfig {
  try {
    const p = getWorkshopConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as Partial<WorkshopConfig>;
      if (Array.isArray(parsed.customFolders)) {
        return {
          customFolders: parsed.customFolders
            .map((f) => String(f || "").trim())
            .filter((f) => Boolean(f)),
        };
      }
    }
  } catch {
    // ignore corrupt config
  }
  return { customFolders: [] };
}

export function saveWorkshopConfig(cfg: WorkshopConfig): WorkshopConfig {
  const clean: WorkshopConfig = {
    customFolders: Array.from(
      new Set((cfg.customFolders || []).map((f) => String(f || "").trim()).filter(Boolean))
    ),
  };
  try {
    const p = getWorkshopConfigPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(clean, null, 2), "utf8");
  } catch {
    // ignore write error
  }
  return clean;
}

function getSteamWorkshopDirs(): string[] {
  const roots = new Set<string>();
  const steamDefaults = [
    "C:\\Program Files (x86)\\Steam",
    "C:\\Program Files\\Steam",
    "D:\\SteamLibrary",
    "E:\\SteamLibrary",
  ];

  // Parse libraryfolders.vdf to discover extra Steam drives
  for (const base of ["C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam"]) {
    const vdfPath = path.join(base, "steamapps", "libraryfolders.vdf");
    if (fs.existsSync(vdfPath)) {
      try {
        const raw = fs.readFileSync(vdfPath, "utf8");
        const re = /"path"\s+"([^"]+)"/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(raw)) !== null) {
          const libPath = m[1].replace(/\\\\/g, "\\");
          if (libPath) steamDefaults.push(libPath);
        }
      } catch {
        // ignore
      }
    }
  }

  for (const lib of steamDefaults) {
    const ws = path.join(lib, "steamapps", "workshop", "content", "252950");
    if (fs.existsSync(ws)) {
      roots.add(path.normalize(ws));
    }
  }
  return Array.from(roots);
}

export function detectBakkesModWorkshopDirs(): string[] {
  const dirs = new Set<string>();
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  const bmRoot = path.join(appData, "bakkesmod", "bakkesmod");
  const bmCfg = path.join(bmRoot, "cfg", "config.cfg");

  // Parse BakkesMod Workshop Map Loader configured maps path if present
  if (fs.existsSync(bmCfg)) {
    try {
      const raw = fs.readFileSync(bmCfg, "utf8");
      const re = /(?:workshop_map_loader_maps_path|wml_maps_path|workshop_maps_path)\s+"([^"]+)"/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(raw)) !== null) {
        const candidate = m[1].trim();
        if (candidate && fs.existsSync(candidate)) {
          dirs.add(path.normalize(candidate));
        }
      }
    } catch {
      // ignore
    }
  }

  const commonBmDirs = [
    path.join(bmRoot, "data", "WorkshopMapLoader"),
    path.join(bmRoot, "data", "workshop"),
    path.join(os.homedir(), "Documents", "My Games", "Rocket League", "WorkshopMaps"),
    "C:\\RocketLeagueMaps",
  ];
  for (const d of commonBmDirs) {
    if (fs.existsSync(d)) {
      dirs.add(path.normalize(d));
    }
  }
  return Array.from(dirs);
}

export function parseWorkshopVdf(vdfText: string): {
  title?: string;
  description?: string;
  publishedfileid?: string;
} {
  const grab = (key: string): string | undefined => {
    const re = new RegExp(`"${key}"\\s+"([^"]*)"`, "i");
    const m = vdfText.match(re);
    return m ? m[1].trim() : undefined;
  };
  return {
    title: grab("title"),
    description: grab("description"),
    publishedfileid: grab("publishedfileid"),
  };
}

export function inferWorkshopCategory(title: string, description: string, fileName: string): WorkshopCategory {
  const hay = `${title} ${description} ${fileName}`.toLowerCase();
  if (/\brings?\b|leth.*rings|neon\s*heights|ice\s*rings|lava\s*rings|medieval\s*rings/.test(hay)) {
    return "rings";
  }
  if (/dribble|eversax|overhaul|flick|catch/.test(hay)) {
    return "dribble";
  }
  if (/speed\s*jump|parkour|obstacle|trials|sjt|sj\d|boost\s*course/.test(hay)) {
    return "speedjump";
  }
  if (/aim|coco|hornet|air\s*dribble|shooting|training|aerial|wall/.test(hay)) {
    return "training";
  }
  if (/tether|volleyball|basketball|hide\s*and\s*seek|drop|soccer|pvp|party|multiplayer|arena|among|fall\s*guys/.test(hay)) {
    return "multiplayer";
  }
  return "other";
}

function prettifyMapFileName(fileName: string): string {
  return fileName
    .replace(/\.(udk|upk)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scanSingleMapFolder(
  folderPath: string,
  source: "steam" | "bakkesmod" | "custom"
): WorkshopMapItem | null {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(folderPath, { withFileTypes: true });
  } catch {
    return null;
  }

  const mapFile = entries.find((e) => e.isFile() && /\.(udk|upk)$/i.test(e.name));
  if (!mapFile) return null;

  const mapFilePath = path.join(folderPath, mapFile.name);
  let fileSizeBytes = 0;
  try {
    fileSizeBytes = fs.statSync(mapFilePath).size;
  } catch {
    // ignore
  }

  const folderName = path.basename(folderPath);
  const steamWorkshopId = /^\d{6,12}$/.test(folderName) ? folderName : null;

  let title = "";
  let description = "";
  let author = source === "steam" ? "Steam Workshop" : "BakkesMod Map";

  // Check .vdf metadata
  const vdfEntry = entries.find((e) => e.isFile() && e.name.toLowerCase().endsWith(".vdf"));
  if (vdfEntry) {
    try {
      const parsed = parseWorkshopVdf(fs.readFileSync(path.join(folderPath, vdfEntry.name), "utf8"));
      if (parsed.title) title = parsed.title;
      if (parsed.description) description = parsed.description;
    } catch {
      // ignore
    }
  }

  // Check BakkesMod Workshop Map Loader .json metadata
  const jsonEntry = entries.find((e) => e.isFile() && e.name.toLowerCase().endsWith(".json"));
  if (jsonEntry) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(folderPath, jsonEntry.name), "utf8")) as {
        Name?: string;
        Title?: string;
        Author?: string;
        Description?: string;
      };
      if (!title && (parsed.Name || parsed.Title)) title = String(parsed.Name || parsed.Title);
      if (!description && parsed.Description) description = String(parsed.Description);
      if (parsed.Author) author = String(parsed.Author);
    } catch {
      // ignore
    }
  }

  // Local preview thumbnail
  const previewEntry =
    entries.find((e) => e.isFile() && /^preview\.(png|jpg|jpeg|webp)$/i.test(e.name)) ||
    entries.find((e) => e.isFile() && /\.(png|jpg|jpeg|webp)$/i.test(e.name));
  const localPreviewPath = previewEntry ? path.join(folderPath, previewEntry.name) : null;

  const id = steamWorkshopId
    ? `steam-${steamWorkshopId}`
    : `${source}-${Buffer.from(mapFilePath.toLowerCase()).toString("base64url").slice(0, 18)}`;

  if (!title) {
    title = prettifyMapFileName(mapFile.name) || folderName;
  }

  const byMatch = title.match(/\s+[-–]\s*by\s+(.+)$/i);
  if (byMatch && byMatch[1]) {
    author = byMatch[1].trim();
  }

  return {
    id,
    title,
    description: description || "Custom Rocket League Workshop map ready for Solo or Party play.",
    author,
    category: inferWorkshopCategory(title, description, mapFile.name),
    source,
    mapFilePath,
    mapFileName: mapFile.name,
    folderPath,
    fileSizeBytes,
    previewUrl: localPreviewPath ? `/api/workshop/thumb?id=${encodeURIComponent(id)}` : null,
    localPreviewPath,
    steamWorkshopId,
  };
}

async function enrichSteamWorkshopMetadata(maps: WorkshopMapItem[]): Promise<void> {
  const needsFetch = maps.filter(
    (m) =>
      m.steamWorkshopId &&
      (!steamMetaCache.has(m.steamWorkshopId) &&
        (!m.localPreviewPath || m.title === prettifyMapFileName(m.mapFileName)))
  );

  // Apply already-cached entries first
  for (const m of maps) {
    if (!m.steamWorkshopId) continue;
    const cached = steamMetaCache.get(m.steamWorkshopId);
    if (cached) {
      if (cached.title) m.title = cached.title;
      if (cached.description && m.description.startsWith("Custom Rocket League Workshop")) {
        m.description = cached.description;
      }
      if (!m.previewUrl && cached.previewUrl) m.previewUrl = cached.previewUrl;
      m.category = inferWorkshopCategory(m.title, m.description, m.mapFileName);
    }
  }

  if (needsFetch.length === 0) return;

  try {
    const form = new URLSearchParams();
    form.set("itemcount", String(needsFetch.length));
    needsFetch.forEach((m, idx) => {
      form.set(`publishedfileids[${idx}]`, m.steamWorkshopId!);
    });
    const res = await fetch("https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      response?: {
        publishedfiledetails?: Array<{
          publishedfileid?: string;
          title?: string;
          description?: string;
          preview_url?: string;
        }>;
      };
    };
    const details = data.response?.publishedfiledetails || [];
    for (const d of details) {
      const fid = String(d.publishedfileid || "");
      if (!fid || !d.title) continue;
      const entry: SteamMetaCacheEntry = {
        title: String(d.title).trim(),
        description: String(d.description || "")
          .replace(/\[[^\]]+\]/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 220),
        previewUrl: d.preview_url ? String(d.preview_url) : null,
      };
      steamMetaCache.set(fid, entry);
      const target = maps.find((m) => m.steamWorkshopId === fid);
      if (target) {
        target.title = entry.title;
        if (entry.description) target.description = entry.description;
        if (!target.previewUrl && entry.previewUrl) target.previewUrl = entry.previewUrl;
        const byMatch = target.title.match(/\s+[-–]\s*by\s+(.+)$/i);
        if (byMatch && byMatch[1]) target.author = byMatch[1].trim();
        target.category = inferWorkshopCategory(target.title, target.description, target.mapFileName);
      }
    }
  } catch {
    // Offline or Steam rate-limited — local metadata still works cleanly
  }
}

export async function discoverWorkshopMaps(): Promise<{
  maps: WorkshopMapItem[];
  roots: Array<{ path: string; source: "steam" | "bakkesmod" | "custom" }>;
}> {
  const cfg = loadWorkshopConfig();
  const roots: Array<{ path: string; source: "steam" | "bakkesmod" | "custom" }> = [];
  const seenRootPaths = new Set<string>();

  const pushRoot = (p: string, source: "steam" | "bakkesmod" | "custom") => {
    const norm = path.normalize(p);
    const key = norm.toLowerCase();
    if (seenRootPaths.has(key) || !fs.existsSync(norm)) return;
    seenRootPaths.add(key);
    roots.push({ path: norm, source });
  };

  for (const d of getSteamWorkshopDirs()) pushRoot(d, "steam");
  for (const d of detectBakkesModWorkshopDirs()) pushRoot(d, "bakkesmod");
  for (const d of cfg.customFolders) pushRoot(d, "custom");

  const maps: WorkshopMapItem[] = [];
  const seenMapPaths = new Set<string>();

  for (const root of roots) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(root.path, { withFileTypes: true });
    } catch {
      continue;
    }

    // Direct .udk/.upk files sitting inside the root folder itself
    for (const e of entries) {
      if (e.isFile() && /\.(udk|upk)$/i.test(e.name)) {
        const full = path.join(root.path, e.name);
        const key = full.toLowerCase();
        if (seenMapPaths.has(key)) continue;
        seenMapPaths.add(key);
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {}
        const title = prettifyMapFileName(e.name);
        maps.push({
          id: `${root.source}-${Buffer.from(key).toString("base64url").slice(0, 18)}`,
          title,
          description: "Custom Rocket League Workshop map ready for Solo or Party play.",
          author: root.source === "bakkesmod" ? "BakkesMod Map" : "Custom Map",
          category: inferWorkshopCategory(title, "", e.name),
          source: root.source,
          mapFilePath: full,
          mapFileName: e.name,
          folderPath: root.path,
          fileSizeBytes: size,
          previewUrl: null,
          localPreviewPath: null,
          steamWorkshopId: null,
        });
      }
    }

    // Subfolders (Steam Workshop IDs & BakkesMod WorkshopMapLoader map folders)
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const item = scanSingleMapFolder(path.join(root.path, e.name), root.source);
      if (!item) continue;
      const key = item.mapFilePath.toLowerCase();
      if (seenMapPaths.has(key)) continue;
      seenMapPaths.add(key);
      maps.push(item);
    }
  }

  await enrichSteamWorkshopMetadata(maps);
  maps.sort((a, b) => a.title.localeCompare(b.title));
  lastDiscoveredMaps = maps;
  return { maps, roots };
}

export function getDiscoveredWorkshopMapById(id: string): WorkshopMapItem | null {
  return lastDiscoveredMaps.find((m) => m.id === id) || null;
}

/**
 * Builds the Unreal Engine 3 `open` command for a local Workshop .udk/.upk map.
 * Supports both Solo Freeplay and Multiplayer LAN Listen Server (Port 7777).
 */
export function buildWorkshopHostCommand(
  mapFilePath: string,
  opts: {
    multiplayer: boolean;
    hostPlayerName?: string;
    unlimitedBoost?: boolean;
  }
): string {
  // UE3 open command accepts forward slashes cleanly without path escaping issues
  const normalized = mapFilePath.replace(/\\/g, "/");
  const tags = ["BotsNone", "PlayerCount8", "UnlimitedTime", "Freeplay"];
  if (opts.unlimitedBoost !== false) tags.push("UnlimitedBoost");
  const namePart = opts.hostPlayerName?.trim()
    ? `?Name=${sanitizeUe3PlayerName(opts.hostPlayerName)}`
    : "";
  const netPart = opts.multiplayer
    ? "?NumPublicConnections=10?NumOpenPublicConnections=10?Port=7777?Lan?Listen"
    : "?Lan?Listen";
  return `open ${normalized}?game=TAGame.GameInfo_Soccar_TA?Playtest?GameTags=${tags.join(",")}${netPart}${namePart}`;
}
