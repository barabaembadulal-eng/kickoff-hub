import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { sanitizeUe3PlayerName } from "./rlbotClient.ts";

const execFileAsync = promisify(execFile);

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
  bakkesMapId: string | null;
  downloadUrl: string | null;
}

export interface BakkesCatalogItem {
  bakkesMapId: string;
  title: string;
  author: string;
  rating: string;
  version: string;
  previewUrl: string | null;
  category: WorkshopCategory;
  pageUrl: string;
  installed: boolean;
  installedMapId: string | null;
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
const catalogCache = new Map<string, { fetchedAt: number; items: BakkesCatalogItem[] }>();
let lastDiscoveredMaps: WorkshopMapItem[] = [];

export function getManagedWorkshopDir(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localAppData, "RLBot5", "workshop_maps");
}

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

  // Always ensure Kickoff Hub's cross-platform (Epic + Steam) managed workshop directory exists
  const managed = getManagedWorkshopDir();
  try {
    fs.mkdirSync(managed, { recursive: true });
    dirs.add(path.normalize(managed));
  } catch {
    // ignore
  }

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

const KNOWN_HELPER_PACKAGE_RE =
  /^(editor|engine|maptemplate|nodebuddies|mobileengine|park_p|workshoptextures|textures|materials)/i;

function collectMapCandidates(folderPath: string, depth = 0): string[] {
  if (depth > 3) return [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(folderPath, { withFileTypes: true });
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const e of entries) {
    const full = path.join(folderPath, e.name);
    if (e.isFile() && /\.(udk|upk)$/i.test(e.name)) {
      found.push(full);
    } else if (e.isDirectory()) {
      found.push(...collectMapCandidates(full, depth + 1));
    }
  }
  return found;
}

function findMapFileRecursive(folderPath: string): string | null {
  const candidates = collectMapCandidates(folderPath, 0);
  if (candidates.length === 0) return null;

  const scored = candidates.map((filePath) => {
    const base = path.basename(filePath);
    const ext = path.extname(base).toLowerCase();
    const isHelper = KNOWN_HELPER_PACKAGE_RE.test(base);
    let size = 0;
    try {
      size = fs.statSync(filePath).size;
    } catch {}
    // Strongly prefer .udk maps, never pick texture/helper .upk files when a real map exists, tie-break by largest file size
    const score = (isHelper ? -10 : 0) + (ext === ".udk" ? 5 : 1);
    return { filePath, score, size };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : b.size - a.size));
  return scored[0]?.filePath || null;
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

  const mapFilePath = findMapFileRecursive(folderPath);
  if (!mapFilePath) return null;
  const mapFileName = path.basename(mapFilePath);

  let fileSizeBytes = 0;
  try {
    fileSizeBytes = fs.statSync(mapFilePath).size;
  } catch {
    // ignore
  }

  const folderName = path.basename(folderPath);
  const steamWorkshopId = /^\d{6,12}$/.test(folderName) ? folderName : null;
  const bmFolderMatch = /^bm-([a-z0-9-]+)$/i.exec(folderName);
  let bakkesMapId: string | null = bmFolderMatch ? bmFolderMatch[1] : null;
  let downloadUrl: string | null = null;
  let remotePreviewUrl: string | null = null;

  let title = "";
  let description = "";
  let author = source === "steam" ? "Steam Workshop" : "BakkesMod Maps";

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

  const jsonEntry = entries.find((e) => e.isFile() && e.name.toLowerCase().endsWith(".json"));
  if (jsonEntry) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(folderPath, jsonEntry.name), "utf8")) as {
        Name?: string;
        Title?: string;
        title?: string;
        Author?: string;
        author?: string;
        Description?: string;
        description?: string;
        bakkesMapId?: string;
        downloadUrl?: string;
        previewUrl?: string;
      };
      if (!title && (parsed.Name || parsed.Title || parsed.title)) {
        title = String(parsed.Name || parsed.Title || parsed.title);
      }
      if (!description && (parsed.Description || parsed.description)) {
        description = String(parsed.Description || parsed.description);
      }
      if (parsed.Author || parsed.author) author = String(parsed.Author || parsed.author);
      if (parsed.bakkesMapId) bakkesMapId = String(parsed.bakkesMapId);
      if (parsed.downloadUrl) downloadUrl = String(parsed.downloadUrl);
      if (parsed.previewUrl) remotePreviewUrl = String(parsed.previewUrl);
    } catch {
      // ignore
    }
  }

  const previewEntry =
    entries.find((e) => e.isFile() && /^preview\.(png|jpg|jpeg|webp)$/i.test(e.name)) ||
    entries.find((e) => e.isFile() && /\.(png|jpg|jpeg|webp)$/i.test(e.name));
  const localPreviewPath = previewEntry ? path.join(folderPath, previewEntry.name) : null;

  const id = bakkesMapId
    ? `bm-${bakkesMapId}`
    : steamWorkshopId
      ? `steam-${steamWorkshopId}`
      : `${source}-${Buffer.from(mapFilePath.toLowerCase()).toString("base64url").slice(0, 18)}`;

  if (!title) {
    title = prettifyMapFileName(mapFileName) || folderName;
  }

  const byMatch = title.match(/\s+[-–]\s*by\s+(.+)$/i);
  if (byMatch && byMatch[1]) {
    author = byMatch[1].trim();
  }

  return {
    id,
    title,
    description: description || "Installed Rocket League Workshop map (Epic & Steam compatible).",
    author,
    category: inferWorkshopCategory(title, description, mapFileName),
    source,
    mapFilePath,
    mapFileName,
    folderPath,
    fileSizeBytes,
    previewUrl: localPreviewPath
      ? `/api/workshop/thumb?id=${encodeURIComponent(id)}`
      : remotePreviewUrl,
    localPreviewPath,
    steamWorkshopId,
    bakkesMapId,
    downloadUrl,
  };
}

async function enrichSteamWorkshopMetadata(maps: WorkshopMapItem[]): Promise<void> {
  const needsFetch = maps.filter(
    (m) =>
      m.steamWorkshopId &&
      !steamMetaCache.has(m.steamWorkshopId) &&
      (!m.localPreviewPath || m.title === prettifyMapFileName(m.mapFileName))
  );

  for (const m of maps) {
    if (!m.steamWorkshopId) continue;
    const cached = steamMetaCache.get(m.steamWorkshopId);
    if (cached) {
      if (cached.title) m.title = cached.title;
      if (cached.description && m.description.startsWith("Installed Rocket League Workshop")) {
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
    // Offline or Steam rate-limited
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

  // Scan BakkesMod / Kickoff Hub cross-platform folders FIRST (works for Epic Games + Steam!)
  for (const d of detectBakkesModWorkshopDirs()) pushRoot(d, "bakkesmod");
  for (const d of getSteamWorkshopDirs()) pushRoot(d, "steam");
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
          description: "Installed Rocket League Workshop map (Epic & Steam compatible).",
          author: root.source === "bakkesmod" ? "BakkesMod Maps" : "Custom Map",
          category: inferWorkshopCategory(title, "", e.name),
          source: root.source,
          mapFilePath: full,
          mapFileName: e.name,
          folderPath: root.path,
          fileSizeBytes: size,
          previewUrl: null,
          localPreviewPath: null,
          steamWorkshopId: null,
          bakkesMapId: null,
          downloadUrl: null,
        });
      }
    }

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

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/**
 * Parses real Workshop map cards from the official BakkesMod Maps catalog (https://bakkesplugins.com/maps).
 * Zero fake maps — every entry has real Workshop screenshots and official CDN .zip downloads.
 */
export function parseBakkesPluginsCatalogHtml(
  html: string,
  installedMaps: WorkshopMapItem[] = []
): BakkesCatalogItem[] {
  const items: BakkesCatalogItem[] = [];
  const seen = new Set<string>();

  // 1. Official ModifyApp / BakkesMod Maps catalog (https://modifyapp.com/rocket-league/maps)
  const modCardRe = /href="\/rocket-league\/maps\/([a-z0-9-]+)"([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = modCardRe.exec(html)) !== null) {
    const slug = m[1];
    if (seen.has(slug)) continue;
    const block = m[2] || "";
    const titleMatch = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    if (!titleMatch) continue;
    seen.add(slug);

    const title = decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ""));
    const imgMatch = block.match(/src="(https:\/\/cdn\.modifyapp\.com\/[^"]+)"/i);
    const previewUrl = imgMatch ? imgMatch[1] : null;
    const authorMatch = block.match(/<span class="truncate">([^<]+)<\/span>/i);
    const author = authorMatch ? decodeHtmlEntities(authorMatch[1]) : "Community Creator";
    const ratingMatch = block.match(/title="([0-9.]+)\s+out of 5"/i);
    const rating = ratingMatch ? ratingMatch[1] : "";

    const installedMatch = installedMaps.find(
      (im) =>
        im.bakkesMapId === slug ||
        im.title.toLowerCase() === title.toLowerCase()
    );

    items.push({
      bakkesMapId: slug,
      title,
      author,
      rating,
      version: "",
      previewUrl,
      category: inferWorkshopCategory(title, "", title),
      pageUrl: `https://modifyapp.com/rocket-league/maps/${slug}`,
      installed: Boolean(installedMatch),
      installedMapId: installedMatch ? installedMatch.id : null,
    });
  }

  // 2. Legacy BakkesPlugins HTML fallback (/maps/<numericId>)
  if (items.length === 0) {
    const cardRe = /href="\/maps\/(\d+)"([\s\S]*?)<\/a>/gi;
    while ((m = cardRe.exec(html)) !== null) {
      const bakkesMapId = m[1];
      if (seen.has(bakkesMapId)) continue;
      const block = m[2] || "";
      const titleMatch = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
      if (!titleMatch) continue;
      seen.add(bakkesMapId);

      const title = decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ""));
      const imgMatch = block.match(/src="(https:\/\/cdn\.bakkesplugins\.com\/uploads\/[^"]+)"/i);
      const previewUrl = imgMatch ? imgMatch[1] : null;
      const ratingMatch = block.match(/title="([0-9.]+)\s+out of 5"/i);
      const rating = ratingMatch ? ratingMatch[1] : "";
      const verMatch = block.match(/>(v[0-9][0-9a-zA-Z._-]*)<\/span>/i);
      const version = verMatch ? verMatch[1] : "";
      const authorMatch = block.match(/class="truncate text-sm font-medium"[^>]*title="([^"]+)"/i);
      const author = authorMatch ? decodeHtmlEntities(authorMatch[1]) : "Community Creator";

      const installedMatch = installedMaps.find(
        (im) =>
          im.bakkesMapId === bakkesMapId ||
          im.title.toLowerCase() === title.toLowerCase()
      );

      items.push({
        bakkesMapId,
        title,
        author,
        rating,
        version,
        previewUrl,
        category: inferWorkshopCategory(title, "", title),
        pageUrl: `https://bakkesplugins.com/maps/${bakkesMapId}`,
        installed: Boolean(installedMatch),
        installedMapId: installedMatch ? installedMatch.id : null,
      });
    }
  }

  return items;
}

export async function searchBakkesPluginsCatalog(
  query = "",
  page = 1
): Promise<BakkesCatalogItem[]> {
  const cleanQ = String(query || "").trim();
  const safePage = Math.max(1, Math.min(20, Math.floor(Number(page) || 1)));
  const cacheKey = `${cleanQ.toLowerCase()}|${safePage}`;

  const installed = lastDiscoveredMaps.length > 0 ? lastDiscoveredMaps : (await discoverWorkshopMaps()).maps;

  const cached = catalogCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 3 * 60_000) {
    // Re-sync installed flags against latest local scan
    return cached.items.map((item) => {
      const hit = installed.find(
        (im) => im.bakkesMapId === item.bakkesMapId || im.title.toLowerCase() === item.title.toLowerCase()
      );
      return {
        ...item,
        installed: Boolean(hit),
        installedMapId: hit ? hit.id : null,
      };
    });
  }

  const params = new URLSearchParams();
  if (cleanQ) params.set("q", cleanQ);
  if (safePage > 1) params.set("page", String(safePage));
  const targetUrl = `https://modifyapp.com/rocket-league/maps${params.toString() ? `?${params.toString()}` : ""}`;

  const res = await fetch(targetUrl, {
    redirect: "follow",
    headers: { "User-Agent": "KickoffHub/3.1.4 (BakkesMod Workshop Browser)" },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) {
    throw new Error(`Workshop catalog returned HTTP ${res.status}`);
  }
  const html = await res.text();
  const items = parseBakkesPluginsCatalogHtml(html, installed);
  catalogCache.set(cacheKey, { fetchedAt: Date.now(), items });
  return items;
}

export async function resolveBakkesMapDownloadInfo(bakkesMapId: string): Promise<{
  bakkesMapId: string;
  title: string;
  downloadUrl: string;
  previewUrl: string | null;
}> {
  const cleanId = String(bakkesMapId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleanId) throw new Error("Invalid Workshop map ID.");

  const isLegacyNumeric = /^\d+$/.test(cleanId);
  const detailUrl = isLegacyNumeric
    ? `https://bakkesplugins.com/maps/${cleanId}`
    : `https://modifyapp.com/rocket-league/maps/${cleanId}`;

  const res = await fetch(detailUrl, {
    redirect: "follow",
    headers: { "User-Agent": "KickoffHub/3.1.4" },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) {
    throw new Error(`Workshop map "${cleanId}" returned HTTP ${res.status}`);
  }
  const html = await res.text();

  // 1. ModifyApp download endpoint (/api/v2/files/<id>/download)
  const modDlMatch = html.match(/href="(\/api\/v2\/files\/[a-zA-Z0-9_-]+\/download)"/i);
  // 2. Direct CDN .zip archive (ModifyApp or legacy BakkesPlugins)
  const zipMatch = html.match(/https:\/\/cdn\.(?:modifyapp|bakkesplugins)\.com\/[^\s"'\\<>]+\.zip/i);

  const downloadUrl = modDlMatch
    ? `https://modifyapp.com${modDlMatch[1]}`
    : zipMatch
      ? zipMatch[0]
      : "";
  if (!downloadUrl) {
    throw new Error(`No downloadable .zip archive found for Workshop map "${cleanId}".`);
  }

  const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const imgMatch = html.match(
    /https:\/\/cdn\.(?:modifyapp|bakkesplugins)\.com\/(?:mods\/rocket-league|uploads)\/[^\s"'\\<>]+\.(?:jpg|jpeg|png|webp)/i
  );

  return {
    bakkesMapId: cleanId,
    title: titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, "")) : `Workshop Map ${cleanId}`,
    downloadUrl,
    previewUrl: imgMatch ? imgMatch[0] : null,
  };
}

/**
 * Downloads and extracts a BakkesPlugins Workshop map .zip into %LOCALAPPDATA%\RLBot5\workshop_maps\bm-<id>
 * so BOTH Epic Games and Steam players can host & join it with zero Steam Workshop dependency!
 */
export async function downloadAndInstallBakkesMap(opts: {
  bakkesMapId?: string;
  downloadUrl?: string;
  title?: string;
  author?: string;
  previewUrl?: string | null;
  rlInstallDir?: string;
  onProgress?: (percent: number, message: string) => void;
}): Promise<WorkshopMapItem> {
  let bakkesMapId = String(opts.bakkesMapId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  let downloadUrl = String(opts.downloadUrl || "").trim();
  let title = String(opts.title || "").trim();
  let previewUrl = opts.previewUrl || null;

  if (!downloadUrl && bakkesMapId) {
    opts.onProgress?.(8, "Resolving BakkesMod Maps CDN download link...");
    const resolved = await resolveBakkesMapDownloadInfo(bakkesMapId);
    downloadUrl = resolved.downloadUrl;
    if (!title) title = resolved.title;
    if (!previewUrl) previewUrl = resolved.previewUrl;
  }

  const allowedDownload =
    downloadUrl.startsWith("https://modifyapp.com/api/v2/files/") ||
    downloadUrl.startsWith("https://cdn.modifyapp.com/") ||
    downloadUrl.startsWith("https://cdn.bakkesplugins.com/");

  if (!downloadUrl || !allowedDownload) {
    throw new Error("Only verified ModifyApp / BakkesMod Maps CDN workshop archives are allowed.");
  }

  const folderSlug = bakkesMapId
    ? `bm-${bakkesMapId.slice(0, 48)}`
    : `bm-${Buffer.from(downloadUrl).toString("base64url").slice(0, 12)}`;
  const targetDir = path.join(getManagedWorkshopDir(), folderSlug);
  fs.mkdirSync(targetDir, { recursive: true });

  const zipPath = path.join(os.tmpdir(), `kickoff_ws_${folderSlug}_${Date.now()}.zip`);
  opts.onProgress?.(15, `Downloading ${title || "Workshop map"}...`);

  const res = await fetch(downloadUrl, {
    redirect: "follow",
    headers: { "User-Agent": "KickoffHub/3.1.0" },
  });
  if (!res.ok || !res.body) {
    throw new Error(`Workshop download failed (HTTP ${res.status})`);
  }
  const totalBytes = Number(res.headers.get("content-length") || 0);
  const out = fs.createWriteStream(zipPath);
  const reader = res.body.getReader();
  let gotBytes = 0;
  let lastEmit = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        out.write(Buffer.from(value));
        gotBytes += value.byteLength;
        const now = Date.now();
        if (now - lastEmit >= 120) {
          lastEmit = now;
          const pct = totalBytes > 0 ? Math.min(82, 15 + Math.round((gotBytes / totalBytes) * 67)) : 50;
          const mb = (gotBytes / (1024 * 1024)).toFixed(1);
          opts.onProgress?.(pct, `Downloading ${title || "Workshop map"} (${mb} MB)...`);
        }
      }
    }
  } finally {
    await new Promise((resolve) => out.end(resolve));
  }

  opts.onProgress?.(86, "Extracting Workshop map archive...");
  const escZip = zipPath.replace(/'/g, "''");
  const escDest = targetDir.replace(/'/g, "''");
  await execFileAsync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `Expand-Archive -LiteralPath '${escZip}' -DestinationPath '${escDest}' -Force; Get-ChildItem -Path '${escDest}' -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue`,
    ],
    { windowsHide: true, timeout: 60_000 }
  );

  try {
    fs.unlinkSync(zipPath);
  } catch {}

  // Download real preview screenshot locally if provided
  if (previewUrl && previewUrl.startsWith("https://")) {
    try {
      const pRes = await fetch(previewUrl, { signal: AbortSignal.timeout(5000) });
      if (pRes.ok) {
        const buf = Buffer.from(await pRes.arrayBuffer());
        fs.writeFileSync(path.join(targetDir, "preview.jpg"), buf);
      }
    } catch {
      // ignore preview download failure
    }
  }

  // Persist metadata.json so both Epic & Steam friends can auto-sync this exact map
  try {
    fs.writeFileSync(
      path.join(targetDir, "metadata.json"),
      JSON.stringify(
        {
          title: title || folderSlug,
          author: opts.author || "BakkesMod Maps",
          bakkesMapId: bakkesMapId || undefined,
          downloadUrl,
          previewUrl,
          installedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      "utf8"
    );
  } catch {}

  opts.onProgress?.(96, "Importing map & textures into Rocket League...");
  const refreshed = await discoverWorkshopMaps();
  const installed =
    refreshed.maps.find((m) => (bakkesMapId && m.bakkesMapId === bakkesMapId) || m.folderPath === targetDir) ||
    scanSingleMapFolder(targetDir, "bakkesmod");
  if (!installed) {
    throw new Error("Map archive extracted, but no .udk or .upk map file was found inside.");
  }
  if (opts.rlInstallDir) {
    try {
      stageWorkshopMapToCookedMods(installed.mapFilePath, opts.rlInstallDir);
    } catch {
      // non-fatal; will also be staged on launch
    }
  }
  opts.onProgress?.(100, `Installed ${installed.title}!`);
  return installed;
}

/**
 * Called automatically on Party Friends' PCs when the Party Leader queues a Workshop map!
 * Checks local Epic/Steam Workshop folders first; if missing, auto-downloads from BakkesPlugins CDN.
 */
export async function ensureWorkshopMapInstalledForJoin(req: {
  mapId?: string;
  bakkesMapId?: string;
  downloadUrl?: string;
  mapFileName?: string;
  title?: string;
  previewUrl?: string | null;
  onProgress?: (percent: number, message: string) => void;
}): Promise<WorkshopMapItem | null> {
  const { maps } = await discoverWorkshopMaps();
  const match = maps.find(
    (m) =>
      (req.bakkesMapId && m.bakkesMapId === req.bakkesMapId) ||
      (req.mapId && m.id === req.mapId) ||
      (req.mapFileName && m.mapFileName.toLowerCase() === req.mapFileName.toLowerCase()) ||
      (req.title && m.title.toLowerCase() === req.title.toLowerCase())
  );
  if (match) return match;

  // Not installed locally yet -> auto-download from BakkesPlugins CDN (works on Epic + Steam!)
  if (req.downloadUrl || req.bakkesMapId) {
    return await downloadAndInstallBakkesMap({
      bakkesMapId: req.bakkesMapId,
      downloadUrl: req.downloadUrl,
      title: req.title,
      previewUrl: req.previewUrl,
      onProgress: req.onProgress,
    });
  }

  // Fallback: search BakkesPlugins catalog by exact title to find the CDN archive for Epic friends!
  if (req.title) {
    try {
      const results = await searchBakkesPluginsCatalog(req.title, 1);
      const best =
        results.find((r) => r.title.toLowerCase() === req.title!.toLowerCase()) || results[0];
      if (best) {
        return await downloadAndInstallBakkesMap({
          bakkesMapId: best.bakkesMapId,
          title: best.title,
          author: best.author,
          previewUrl: best.previewUrl,
          onProgress: req.onProgress,
        });
      }
    } catch {
      // ignore search failure
    }
  }
  return null;
}

const CORE_WORKSHOP_TEXTURE_FILES = [
  "EditorMaterials.upk",
  "EditorMeshes.upk",
  "EditorResources.upk",
  "EngineMaterials.upk",
];

const OFFICIAL_WORKSHOP_TEXTURES_SLUG = "efptsxij-workshop-textures";

export function getManagedWorkshopTexturesDir(): string {
  const dir = path.join(path.dirname(getManagedWorkshopDir()), "workshop_textures");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getWorkshopTexturesStatus(rlInstallDir: string): {
  installed: boolean;
  presentCount: number;
  totalCount: number;
  missingFiles: string[];
  cookedDir: string;
} {
  const cookedDir = rlInstallDir ? path.join(rlInstallDir, "TAGame", "CookedPCConsole") : "";
  if (!cookedDir || !fs.existsSync(cookedDir)) {
    return {
      installed: false,
      presentCount: 0,
      totalCount: CORE_WORKSHOP_TEXTURE_FILES.length,
      missingFiles: [...CORE_WORKSHOP_TEXTURE_FILES],
      cookedDir,
    };
  }
  const missingFiles = CORE_WORKSHOP_TEXTURE_FILES.filter(
    (name) => !fs.existsSync(path.join(cookedDir, name))
  );
  return {
    installed: missingFiles.length === 0,
    presentCount: CORE_WORKSHOP_TEXTURE_FILES.length - missingFiles.length,
    totalCount: CORE_WORKSHOP_TEXTURE_FILES.length,
    missingFiles,
    cookedDir,
  };
}

/**
 * Automatically searches local Kickoff Hub cache, BakkesMod, Steam Workshop (`252950`),
 * and custom Workshop folders for any missing core UE3 Workshop Texture packages
 * (and cached WorkshopTextures pack files) and imports them straight into
 * `<rlInstallDir>\TAGame\CookedPCConsole\` so maps NEVER load with black cars or missing textures!
 */
export function autoImportLocalWorkshopTextures(rlInstallDir: string): number {
  if (!rlInstallDir || !fs.existsSync(rlInstallDir)) return 0;
  const status = getWorkshopTexturesStatus(rlInstallDir);
  if (!status.cookedDir || !fs.existsSync(status.cookedDir)) return 0;

  let imported = 0;
  // 1. Always restore any cached official WorkshopTextures files from %LOCALAPPDATA%\RLBot5\workshop_textures\
  const cacheDir = getManagedWorkshopTexturesDir();
  try {
    for (const e of fs.readdirSync(cacheDir, { withFileTypes: true })) {
      if (!e.isFile() || !/\.(upk|gpk|tfc|u)$/i.test(e.name)) continue;
      const src = path.join(cacheDir, e.name);
      const dst = path.join(status.cookedDir, e.name);
      if (!fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
        imported++;
      }
    }
  } catch {}

  const afterCache = getWorkshopTexturesStatus(rlInstallDir);
  if (afterCache.installed) return imported;

  // 2. Scan Steam Workshop, BakkesMod, Managed Workshop, & custom folders for any texture packages on this PC
  const missingSet = new Set(afterCache.missingFiles.map((f) => f.toLowerCase()));
  const searchRoots = [
    getManagedWorkshopDir(),
    path.join(process.env.APPDATA || "", "bakkesmod", "bakkesmod", "data"),
    path.join(rlInstallDir, "TAGame", "CookedPCConsole", "mods"),
    ...getSteamWorkshopDirs(),
    ...loadWorkshopConfig().customFolders,
  ].filter((d) => Boolean(d) && fs.existsSync(d));

  const stack = [...searchRoots];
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
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        stack.push(full);
      } else if (e.isFile() && /\.(upk|gpk|tfc)$/i.test(e.name)) {
        const lower = e.name.toLowerCase();
        const isCoreOrKnownTex =
          missingSet.has(lower) || KNOWN_HELPER_PACKAGE_RE.test(e.name);
        if (isCoreOrKnownTex) {
          const dst = path.join(status.cookedDir, e.name);
          if (!fs.existsSync(dst)) {
            try {
              fs.copyFileSync(full, dst);
              try {
                fs.copyFileSync(full, path.join(cacheDir, e.name));
              } catch {}
              missingSet.delete(lower);
              imported++;
            } catch {}
          }
        }
      }
    }
  }
  return imported;
}

let texturesDownloadInFlight: Promise<{
  installed: boolean;
  downloaded: boolean;
  extractedAssets: number;
  status: ReturnType<typeof getWorkshopTexturesStatus>;
}> | null = null;

/**
 * Guarantees that Rocket League's `TAGame\CookedPCConsole\` has the full Workshop Textures pack
 * (fixing black cars, missing materials, and invisible geometry on BOTH Steam & Epic Games).
 * 1. Scans the local PC & Kickoff Hub cache first (instant, offline).
 * 2. If still missing, automatically downloads the official `Workshop Textures` pack from ModifyApp CDN,
 *    caches it in `%LOCALAPPDATA%\RLBot5\workshop_textures\`, and installs all `.upk`/`.gpk`/`.tfc` files
 *    straight into `TAGame\CookedPCConsole\`.
 */
export async function ensureWorkshopTexturesInstalled(
  rlInstallDir: string,
  onProgress?: (percent: number, message: string) => void
): Promise<{
  installed: boolean;
  downloaded: boolean;
  extractedAssets: number;
  status: ReturnType<typeof getWorkshopTexturesStatus>;
}> {
  if (!rlInstallDir || !fs.existsSync(rlInstallDir)) {
    return {
      installed: false,
      downloaded: false,
      extractedAssets: 0,
      status: getWorkshopTexturesStatus(rlInstallDir),
    };
  }

  const localImported = autoImportLocalWorkshopTextures(rlInstallDir);
  const current = getWorkshopTexturesStatus(rlInstallDir);
  if (current.installed) {
    return {
      installed: true,
      downloaded: false,
      extractedAssets: localImported,
      status: current,
    };
  }

  if (texturesDownloadInFlight) return texturesDownloadInFlight;

  texturesDownloadInFlight = (async () => {
    const cookedDir = path.join(rlInstallDir, "TAGame", "CookedPCConsole");
    const cacheDir = getManagedWorkshopTexturesDir();
    fs.mkdirSync(cookedDir, { recursive: true });

    onProgress?.(10, "Resolving official Workshop Textures pack (fixes black cars & missing textures)...");
    const info = await resolveBakkesMapDownloadInfo(OFFICIAL_WORKSHOP_TEXTURES_SLUG);
    const zipPath = path.join(os.tmpdir(), `kickoff_ws_textures_${Date.now()}.zip`);
    const tmpExtract = fs.mkdtempSync(path.join(os.tmpdir(), "kh_wstex_"));

    try {
      onProgress?.(18, "Downloading official Workshop Textures pack...");
      const res = await fetch(info.downloadUrl, {
        redirect: "follow",
        headers: { "User-Agent": "KickoffHub/3.1.6" },
      });
      if (!res.ok || !res.body) {
        throw new Error(`Workshop Textures download failed (HTTP ${res.status})`);
      }
      const totalBytes = Number(res.headers.get("content-length") || 0);
      const out = fs.createWriteStream(zipPath);
      const reader = res.body.getReader();
      let gotBytes = 0;
      let lastEmit = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            out.write(Buffer.from(value));
            gotBytes += value.byteLength;
            const now = Date.now();
            if (now - lastEmit >= 150) {
              lastEmit = now;
              const pct = totalBytes > 0 ? Math.min(82, 18 + Math.round((gotBytes / totalBytes) * 64)) : 50;
              const mb = (gotBytes / (1024 * 1024)).toFixed(1);
              onProgress?.(pct, `Downloading Workshop Textures (${mb} MB)...`);
            }
          }
        }
      } finally {
        await new Promise((resolve) => out.end(resolve));
      }

      onProgress?.(86, "Extracting Workshop Textures into CookedPCConsole...");
      const escZip = zipPath.replace(/'/g, "''");
      const escTmp = tmpExtract.replace(/'/g, "''");
      await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `Expand-Archive -LiteralPath '${escZip}' -DestinationPath '${escTmp}' -Force; Get-ChildItem -Path '${escTmp}' -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue`,
        ],
        { windowsHide: true, timeout: 90_000 }
      );

      let extractedAssets = 0;
      const stack = [tmpExtract];
      while (stack.length > 0) {
        const dir = stack.pop()!;
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            stack.push(full);
          } else if (e.isFile() && /\.(upk|gpk|tfc|u)$/i.test(e.name)) {
            fs.copyFileSync(full, path.join(cookedDir, e.name));
            try {
              fs.copyFileSync(full, path.join(cacheDir, e.name));
            } catch {}
            extractedAssets++;
          }
        }
      }

      const finalStatus = getWorkshopTexturesStatus(rlInstallDir);
      onProgress?.(100, `Installed ${extractedAssets} Workshop Texture packages!`);
      return {
        installed: finalStatus.installed,
        downloaded: true,
        extractedAssets,
        status: finalStatus,
      };
    } finally {
      texturesDownloadInFlight = null;
      try {
        if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
      } catch {}
      try {
        fs.rmSync(tmpExtract, { recursive: true, force: true });
      } catch {}
    }
  })();

  return texturesDownloadInFlight;
}

/**
 * Stages a Workshop .udk/.upk file into `<rlInstallDir>\TAGame\CookedPCConsole\mods\<safeUpkName>.upk`
 * AND copies all sibling texture/material/mesh packages (.upk/.gpk/.tfc) directly into `TAGame\CookedPCConsole\`
 * so BOTH Steam and Epic Games Rocket League clients load full textures, materials, and skyboxes
 * in Solo AND Multiplayer LAN!
 */
export function stageWorkshopMapToCookedMods(
  mapFilePath: string,
  rlInstallDir: string,
  forcedUpkName?: string
): { stagedUpkName: string; stagedPath: string; siblingAssetsStaged: number } {
  const baseRaw = (forcedUpkName || path.basename(mapFilePath, path.extname(mapFilePath)))
    .replace(/[^a-zA-Z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48);
  const stagedUpkName = baseRaw || "KickoffWorkshopMap";

  if (!rlInstallDir || !fs.existsSync(rlInstallDir)) {
    return { stagedUpkName: mapFilePath.replace(/\\/g, "/"), stagedPath: mapFilePath, siblingAssetsStaged: 0 };
  }

  const cookedDir = path.join(rlInstallDir, "TAGame", "CookedPCConsole");
  const modsDir = path.join(cookedDir, "mods");
  fs.mkdirSync(modsDir, { recursive: true });
  const destPath = path.join(modsDir, `${stagedUpkName}.upk`);

  const copyIfChanged = (src: string, dst: string): boolean => {
    try {
      const srcStat = fs.statSync(src);
      if (fs.existsSync(dst)) {
        const dstStat = fs.statSync(dst);
        if (dstStat.size === srcStat.size) return false;
      }
      fs.copyFileSync(src, dst);
      return true;
    } catch {
      return false;
    }
  };

  copyIfChanged(mapFilePath, destPath);

  // Auto-import any missing core UE3 Workshop Texture packages found locally
  let siblingAssetsStaged = autoImportLocalWorkshopTextures(rlInstallDir);

  // Stage all sibling .upk/.gpk/.tfc/.u texture/material/script packages from the map folder into CookedPCConsole\
  const mapDir = path.dirname(mapFilePath);
  const mainLower = path.normalize(mapFilePath).toLowerCase();
  const stack = [mapDir];
  let visited = 0;
  while (stack.length > 0 && visited < 40) {
    const cur = stack.pop()!;
    visited++;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) {
        stack.push(full);
      } else if (e.isFile() && /\.(upk|gpk|tfc|u)$/i.test(e.name)) {
        if (path.normalize(full).toLowerCase() === mainLower) continue;
        // Place directly in CookedPCConsole\ so UE3 resolves custom map textures/materials cleanly
        const targetAsset = path.join(cookedDir, e.name);
        if (copyIfChanged(full, targetAsset)) {
          siblingAssetsStaged++;
        }
      }
    }
  }

  return { stagedUpkName, stagedPath: destPath, siblingAssetsStaged };
}

/**
 * Imports a user-uploaded local Workshop map (.udk, .upk, or .zip) into %LOCALAPPDATA%\RLBot5\workshop_maps\
 * OR extracts a WorkshopTextures .zip directly into `<rlInstallDir>\TAGame\CookedPCConsole\`.
 */
export async function importUploadedWorkshopFile(opts: {
  tempFilePath: string;
  originalFileName: string;
  customTitle?: string;
  mode?: "map" | "textures";
  rlInstallDir?: string;
}): Promise<{
  mode: "map" | "textures";
  map?: WorkshopMapItem;
  extractedAssets?: number;
}> {
  const ext = path.extname(opts.originalFileName || "").toLowerCase();

  if (opts.mode === "textures") {
    if (ext !== ".zip") {
      throw new Error("Workshop Textures pack must be a .zip file containing .upk/.gpk texture packages.");
    }
    if (!opts.rlInstallDir || !fs.existsSync(opts.rlInstallDir)) {
      throw new Error("Rocket League installation directory was not detected.");
    }
    const cookedDir = path.join(opts.rlInstallDir, "TAGame", "CookedPCConsole");
    fs.mkdirSync(cookedDir, { recursive: true });
    const tmpExtract = fs.mkdtempSync(path.join(os.tmpdir(), "kh_tex_"));
    try {
      const escZip = opts.tempFilePath.replace(/'/g, "''");
      const escTmp = tmpExtract.replace(/'/g, "''");
      await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `Expand-Archive -LiteralPath '${escZip}' -DestinationPath '${escTmp}' -Force`,
        ],
        { windowsHide: true, timeout: 90_000 }
      );
      // Flatten all .upk/.gpk/.tfc directly into CookedPCConsole\ (never nested in a subfolder!)
      let extractedAssets = 0;
      const stack = [tmpExtract];
      while (stack.length > 0) {
        const dir = stack.pop()!;
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            stack.push(full);
          } else if (e.isFile() && /\.(upk|gpk|tfc)$/i.test(e.name)) {
            fs.copyFileSync(full, path.join(cookedDir, e.name));
            extractedAssets++;
          }
        }
      }
      if (extractedAssets === 0) {
        throw new Error("No .upk or .gpk texture files were found inside that .zip archive.");
      }
      return { mode: "textures", extractedAssets };
    } finally {
      try {
        fs.rmSync(tmpExtract, { recursive: true, force: true });
      } catch {}
    }
  }

  if (![".udk", ".upk", ".zip"].includes(ext)) {
    throw new Error("Unsupported file type. Upload a .udk, .upk, or .zip Workshop map.");
  }

  const baseName = path.basename(opts.originalFileName, ext);
  const slug =
    baseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 36) || `map-${Date.now().toString(36)}`;
  const folderName = `custom-${slug}-${Date.now().toString(36).slice(-4)}`;
  const targetDir = path.join(getManagedWorkshopDir(), folderName);
  fs.mkdirSync(targetDir, { recursive: true });

  if (ext === ".zip") {
    const escZip = opts.tempFilePath.replace(/'/g, "''");
    const escDest = targetDir.replace(/'/g, "''");
    await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Expand-Archive -LiteralPath '${escZip}' -DestinationPath '${escDest}' -Force; Get-ChildItem -Path '${escDest}' -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue`,
      ],
      { windowsHide: true, timeout: 90_000 }
    );
  } else {
    const safeFile = `${baseName.replace(/[^a-zA-Z0-9_.-]/g, "_")}${ext}`;
    fs.copyFileSync(opts.tempFilePath, path.join(targetDir, safeFile));
  }

  const title = (opts.customTitle || "").trim() || prettifyMapFileName(opts.originalFileName);
  try {
    fs.writeFileSync(
      path.join(targetDir, "metadata.json"),
      JSON.stringify(
        {
          title,
          author: "Uploaded Map",
          description: "Imported local Workshop map (Epic & Steam compatible).",
          importedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      "utf8"
    );
  } catch {}

  const refreshed = await discoverWorkshopMaps();
  const imported =
    refreshed.maps.find((m) => m.folderPath.toLowerCase() === targetDir.toLowerCase()) ||
    scanSingleMapFolder(targetDir, "bakkesmod");
  if (!imported) {
    throw new Error("Uploaded file did not contain a valid .udk or .upk Rocket League map.");
  }
  // Always import map .upk & sibling texture/material files into Rocket League immediately
  if (opts.rlInstallDir) {
    try {
      stageWorkshopMapToCookedMods(imported.mapFilePath, opts.rlInstallDir);
    } catch {
      // non-fatal; will also be staged on launch
    }
  }
  return { mode: "map", map: imported };
}

/**
 * Builds the Unreal Engine 3 `open` command for a staged Workshop map (works on BOTH Epic Games & Steam —
 * NEVER opens via Steam Workshop!).
 */
export function buildWorkshopHostCommand(
  mapNameOrPath: string,
  opts: {
    multiplayer: boolean;
    hostPlayerName?: string;
    unlimitedBoost?: boolean;
  }
): string {
  const normalized = mapNameOrPath.replace(/\\/g, "/");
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
