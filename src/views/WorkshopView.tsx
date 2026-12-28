import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  Download,
  FolderPlus,
  Gamepad2,
  Globe,
  Map as MapIcon,
  Play,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { desktopApi } from "../lib/api";
import { useHubStore } from "../store/hubStore";

type WorkshopMap = Awaited<ReturnType<typeof desktopApi.getWorkshopMaps>>["maps"][number];
type CatalogMap = Awaited<ReturnType<typeof desktopApi.searchWorkshopCatalog>>["items"][number];
type CategoryFilter = "all" | WorkshopMap["category"];
type WorkshopTab = "installed" | "catalog";

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "ALL MAPS" },
  { id: "rings", label: "RINGS" },
  { id: "dribble", label: "DRIBBLE" },
  { id: "speedjump", label: "SPEED JUMP" },
  { id: "training", label: "TRAINING" },
  { id: "multiplayer", label: "MULTIPLAYER" },
  { id: "other", label: "OTHER" },
];

const QUICK_CATALOG_QUERIES = ["rings", "dribble", "speed jump", "aim", "air dribble", "parkour"];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function WorkshopView() {
  const {
    profile,
    squad,
    signalingUrl,
    safety,
    setEacModalOpen,
    broadcastWorkshopMatchToParty,
  } = useHubStore();

  const [tab, setTab] = useState<WorkshopTab>("installed");
  const [maps, setMaps] = useState<WorkshopMap[]>([]);
  const [roots, setRoots] = useState<Array<{ path: string; source: string }>>([]);
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [newFolderInput, setNewFolderInput] = useState("");
  const [showFolders, setShowFolders] = useState(false);
  const [loading, setLoading] = useState(true);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [unlimitedBoost, setUnlimitedBoost] = useState(true);
  const [texturesStatus, setTexturesStatus] = useState<{
    installed: boolean;
    presentCount: number;
    totalCount: number;
    missingFiles: string[];
    cookedDir: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const mapFileInputRef = useRef<HTMLInputElement | null>(null);
  const texturesFileInputRef = useRef<HTMLInputElement | null>(null);

  // Live BakkesMod Maps Catalog (https://bakkesplugins.com/maps) — works for BOTH Epic Games & Steam!
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogItems, setCatalogItems] = useState<CatalogMap[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogWarning, setCatalogWarning] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadMaps = async () => {
    setLoading(true);
    try {
      const res = await desktopApi.getWorkshopMaps();
      setMaps(res.maps || []);
      setRoots(res.roots || []);
      setCustomFolders(res.customFolders || []);
      if (res.textures) setTexturesStatus(res.textures);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not scan Workshop maps.");
    } finally {
      setLoading(false);
    }
  };

  const runCatalogSearch = async (q: string) => {
    setCatalogLoading(true);
    setCatalogWarning(null);
    try {
      const res = await desktopApi.searchWorkshopCatalog(q, 1);
      setCatalogItems(res.items || []);
      if (res.warning) setCatalogWarning(res.warning);
    } catch (err) {
      setCatalogWarning(err instanceof Error ? err.message : "Could not reach BakkesMod catalog.");
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    loadMaps();
  }, []);

  useEffect(() => {
    if (tab === "catalog" && catalogItems.length === 0 && !catalogLoading) {
      runCatalogSearch(catalogQuery);
    }
  }, [tab]);

  const filteredMaps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return maps.filter((m) => {
      if (category !== "all" && m.category !== category) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.author.toLowerCase().includes(q) ||
        m.mapFileName.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [maps, search, category]);

  const partyPeers = useMemo(() => {
    if (!squad || !profile) return [];
    return (squad.members || []).filter((m) => m.userId !== profile.userId);
  }, [squad, profile]);

  const handleAddFolder = async () => {
    const trimmed = newFolderInput.trim();
    if (!trimmed) return;
    try {
      const next = Array.from(new Set([...customFolders, trimmed]));
      const res = await desktopApi.saveWorkshopConfig(next);
      setCustomFolders(res.customFolders);
      setMaps(res.maps);
      setRoots(res.roots);
      setNewFolderInput("");
      toast.success(`Added Workshop folder (${res.maps.length} total maps found).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save Workshop folder.");
    }
  };

  const handleRemoveFolder = async (folder: string) => {
    try {
      const next = customFolders.filter((f) => f !== folder);
      const res = await desktopApi.saveWorkshopConfig(next);
      setCustomFolders(res.customFolders);
      setMaps(res.maps);
      setRoots(res.roots);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update Workshop folders.");
    }
  };

  const handleAutoInstallTextures = async () => {
    setUploading(true);
    toast.info("Scanning PC & downloading official Workshop Textures pack (fixes black cars & missing textures)...");
    try {
      const res = await desktopApi.autoInstallWorkshopTextures();
      if (res.textures) setTexturesStatus(res.textures);
      toast.success(
        `Installed ${res.extractedAssets} Workshop Texture packages into CookedPCConsole — no more black cars or missing textures!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not auto-install Workshop Textures.");
    } finally {
      setUploading(false);
    }
  };

  const handleUploadFile = async (file: File | null, mode: "map" | "textures") => {
    if (!file) return;
    setUploading(true);
    toast.info(
      mode === "textures"
        ? `Installing Workshop Textures from ${file.name}...`
        : `Importing Workshop map ${file.name}...`
    );
    try {
      const res = await desktopApi.uploadWorkshopFile(file, { mode });
      setMaps(res.maps || []);
      setRoots(res.roots || []);
      if (res.textures) setTexturesStatus(res.textures);
      if (mode === "textures") {
        toast.success(`Installed ${res.extractedAssets ?? 0} texture package(s) into CookedPCConsole!`);
      } else {
        setTab("installed");
        toast.success(`Imported "${res.map?.title || file.name}" — ready for Solo or Party play!`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadCatalogMap = async (item: CatalogMap, autoLaunchSolo = false) => {
    setDownloadingId(item.bakkesMapId);
    toast.info(`Downloading "${item.title}" from BakkesMod CDN (Epic & Steam ready)...`);
    try {
      const res = await desktopApi.downloadWorkshopMap({
        bakkesMapId: item.bakkesMapId,
        title: item.title,
        author: item.author,
        previewUrl: item.previewUrl,
      });
      setMaps(res.maps || []);
      setCatalogItems((prev) =>
        prev.map((c) =>
          c.bakkesMapId === item.bakkesMapId
            ? { ...c, installed: true, installedMapId: res.map.id }
            : c
        )
      );
      toast.success(`Installed "${res.map.title}"!`);
      if (autoLaunchSolo && res.map) {
        const installedObj = (res.maps || []).find((m) => m.id === res.map.id);
        if (installedObj) {
          await handleLaunch(installedObj, false);
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleLaunch = async (map: WorkshopMap, multiplayer: boolean) => {
    if (!safety.safeToLaunchOffline) {
      setEacModalOpen(true);
      return;
    }
    setLaunchingId(`${map.id}:${multiplayer ? "mp" : "solo"}`);
    try {
      const res = await desktopApi.launchWorkshopMap({
        mapId: map.id,
        multiplayer,
        playerName: profile?.displayName || "Player",
        userId: profile?.userId || "host",
        allowedPeerIds: multiplayer ? partyPeers.map((p) => p.userId) : [],
        signalingUrl,
        unlimitedBoost,
      });
      if (!res.ok) {
        toast.error("Could not launch Workshop map.");
        return;
      }
      if (multiplayer) {
        if (partyPeers.length > 0) {
          broadcastWorkshopMatchToParty({
            matchId: res.matchId,
            mapId: res.mapId,
            mapTitle: res.mapTitle,
            mapFileName: res.mapFileName,
            stagedUpkName: res.stagedUpkName,
            bakkesMapId: res.bakkesMapId,
            downloadUrl: res.downloadUrl,
            previewUrl: res.previewUrl,
            matchPassword: res.matchPassword,
            rlExpectedPassword: res.rlExpectedPassword,
            hostPublicUdp: res.hostPublicUdp,
            hostLanUdp: res.hostLanUdp,
            sessionKeyB64: res.sessionKeyB64,
          });
          toast.success(
            `Hosting "${map.title}" on your LAN server — party members will auto-download if needed and join!`
          );
        } else {
          toast.success(
            `Hosting "${map.title}" on your private LAN server (Port 7777) — invite friends to join!`
          );
        }
      } else {
        toast.success(`Loaded "${map.title}" on local No-EAC server (Epic & Steam compatible).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Workshop map launch failed.");
    } finally {
      setLaunchingId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-5">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <MapIcon className="w-5 h-5 text-[#D9FF3F]" />
              <h1 className="font-fc text-2xl tracking-[0.03em] text-white uppercase">
                Workshop Maps
              </h1>
              <span className="px-2.5 py-0.5 rounded-md bg-[#11141E]/90 border border-white/10 text-[11px] font-bold text-[#D9FF3F] tabular-nums">
                {maps.length} INSTALLED
              </span>
              <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-[10px] font-bold uppercase text-sky-300">
                Epic &amp; Steam Ready
              </span>
            </div>
            <p className="text-xs text-[#94A0B8] mt-1">
              Real BakkesMod Workshop Catalog &amp; local library · launches on your private LAN server with automatic friend map sync
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sub-Tab Toggle: Installed vs BakkesMod Catalog Search */}
            <div className="inline-flex p-1 rounded-lg bg-[#0E1119] border border-white/10 gap-1">
              <button
                type="button"
                onClick={() => setTab("installed")}
                className={`h-7 px-3 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  tab === "installed"
                    ? "bg-[#D9FF3F] text-[#090A0D]"
                    : "text-[#94A0B8] hover:text-white"
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>My Maps ({maps.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("catalog")}
                className={`h-7 px-3 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  tab === "catalog"
                    ? "bg-[#D9FF3F] text-[#090A0D]"
                    : "text-[#94A0B8] hover:text-white"
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Browse &amp; Download</span>
              </button>
            </div>

            <input
              ref={mapFileInputRef}
              type="file"
              accept=".udk,.upk,.zip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                e.target.value = "";
                handleUploadFile(file, "map");
              }}
            />
            <input
              ref={texturesFileInputRef}
              type="file"
              accept=".zip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                e.target.value = "";
                handleUploadFile(file, "textures");
              }}
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => mapFileInputRef.current?.click()}
              className="h-9 px-3 rounded-lg bg-[#D9FF3F] hover:bg-[#E7FF75] text-[#090A0D] text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
              title="Upload a downloaded .udk, .upk, or .zip Workshop map"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? "Uploading..." : "Upload Map"}</span>
            </button>

            <button
              type="button"
              onClick={() => setUnlimitedBoost((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                unlimitedBoost
                  ? "bg-[#D9FF3F]/15 border-[#D9FF3F]/45 text-[#D9FF3F]"
                  : "bg-[#11141E] border-white/10 text-[#9AA3B5]"
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{unlimitedBoost ? "Unlimited Boost: ON" : "Unlimited Boost: OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFolders((v) => !v)}
              className="h-9 px-3 rounded-lg bg-[#11141E] hover:bg-[#191E2D] border border-white/10 text-xs font-semibold text-[#D3DAE8] flex items-center gap-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Folders ({roots.length})</span>
            </button>

            <button
              type="button"
              onClick={() => (tab === "installed" ? loadMaps() : runCatalogSearch(catalogQuery))}
              disabled={loading || catalogLoading}
              className="h-9 px-3 rounded-lg bg-[#11141E] hover:bg-[#191E2D] border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || catalogLoading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Workshop Textures Banner (warns if EditorMaterials.upk / core textures are missing in CookedPCConsole) */}
        {texturesStatus && !texturesStatus.installed && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/35 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-300 mt-0.5 shrink-0" />
              <div className="text-xs">
                <div className="font-bold text-amber-200">
                  Workshop Textures Missing ({texturesStatus.presentCount}/{texturesStatus.totalCount} core packages in CookedPCConsole)
                </div>
                <div className="text-[#CBD5E1] mt-0.5">
                  Missing <code className="text-amber-300">{texturesStatus.missingFiles.join(", ")}</code> — custom maps can appear untextured or invisible without them. Import your <code className="text-white">WorkshopTextures.zip</code> in 1 click:
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={uploading}
                onClick={handleAutoInstallTextures}
                className="h-8 px-3 rounded-lg bg-[#D9FF3F] hover:bg-[#e5ff6e] text-[#090A0D] text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
              >
                <CloudDownload className="w-3.5 h-3.5" />
                <span>Auto-Install Official Textures</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => texturesFileInputRef.current?.click()}
                className="h-8 px-3 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import .zip</span>
              </button>
            </div>
          </div>
        )}

        {/* Folder Manager Drawer */}
        {showFolders && (
          <div className="p-4 rounded-xl kh-surface space-y-3">
            <div className="text-xs font-bold text-white uppercase tracking-wider">
              Connected Local Workshop Directories (Epic + BakkesMod + Steam)
            </div>
            <div className="flex flex-wrap gap-2">
              {roots.map((r) => (
                <div
                  key={r.path}
                  className="px-2.5 py-1.5 rounded-md bg-[#0B0D14] border border-white/10 text-[11px] text-[#C4CBD9] flex items-center gap-2"
                >
                  <span className="uppercase text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-[#1B2234] text-[#38BDF8]">
                    {r.source}
                  </span>
                  <span className="font-mono">{r.path}</span>
                  {r.source === "custom" && (
                    <button
                      type="button"
                      onClick={() => handleRemoveFolder(r.path)}
                      className="text-rose-400 hover:text-rose-300"
                      title="Remove folder"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newFolderInput}
                onChange={(e) => setNewFolderInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddFolder()}
                placeholder="Add custom BakkesMod map folder (e.g. C:\RocketLeagueMaps)"
                className="flex-1 h-9 px-3 rounded-lg bg-[#090B10] border border-white/10 text-xs text-white placeholder-[#5E677A] focus:outline-none focus:border-[#D9FF3F]"
              />
              <button
                type="button"
                onClick={handleAddFolder}
                className="h-9 px-4 rounded-lg bg-[#D9FF3F] hover:bg-[#E7FF75] text-[#090A0D] text-xs font-extrabold"
              >
                Add Folder
              </button>
            </div>
          </div>
        )}

        {tab === "installed" ? (
          <>
            {/* Search & Category Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-[#6D7588] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter installed maps..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#10131C]/90 border border-white/10 text-xs text-white placeholder-[#667085] focus:outline-none focus:border-[#D9FF3F]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORY_TABS.map((t) => {
                  const active = category === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setCategory(t.id)}
                      className={`h-8 px-3 rounded-lg text-[11px] font-fc tracking-[0.05em] transition-colors ${
                        active
                          ? "bg-[#D9FF3F] text-[#090A0D] font-extrabold"
                          : "bg-[#10131C]/90 text-[#8D96AA] hover:text-white border border-white/[0.08]"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-64 rounded-xl kh-surface animate-pulse" />
                ))}
              </div>
            ) : filteredMaps.length === 0 ? (
              <div className="p-10 rounded-xl kh-surface text-center space-y-3">
                <CloudDownload className="w-8 h-8 text-[#D9FF3F] mx-auto" />
                <div className="text-sm font-bold text-white">No installed maps match your filter</div>
                <p className="text-xs text-[#8D96AA] max-w-md mx-auto">
                  Switch to <strong>Browse &amp; Download</strong> to search and download real maps directly from BakkesMod Maps (works on both Epic Games and Steam!).
                </p>
                <button
                  type="button"
                  onClick={() => setTab("catalog")}
                  className="h-9 px-4 rounded-lg bg-[#D9FF3F] hover:bg-[#E7FF75] text-[#090A0D] text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Open BakkesMod Catalog</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-6">
                {filteredMaps.map((map) => {
                  const soloBusy = launchingId === `${map.id}:solo`;
                  const mpBusy = launchingId === `${map.id}:mp`;
                  return (
                    <div
                      key={map.id}
                      className="group rounded-xl kh-surface hover:border-[#D9FF3F]/50 overflow-hidden flex flex-col transition-all"
                    >
                      {/* Real Workshop Thumbnail ONLY (zero fake AI images!) */}
                      <div className="relative h-36 bg-[#0B0E16] overflow-hidden">
                        {map.previewUrl ? (
                          <img
                            src={map.previewUrl}
                            alt={map.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-[#0C1019] text-[#5B657C] gap-1.5 px-4 text-center">
                            <MapIcon className="w-6 h-6 text-[#38BDF8]/60" />
                            <span className="text-[10px] font-mono truncate max-w-full">
                              {map.mapFileName}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F16] via-transparent to-transparent" />
                        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[9px] font-extrabold uppercase tracking-wider text-[#D9FF3F]">
                            {map.category}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[9px] font-bold uppercase text-[#94A3B8]">
                            {map.source}
                          </span>
                        </div>
                        {map.fileSizeBytes > 0 && (
                          <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-[#CBD5E1]">
                            {formatBytes(map.fileSizeBytes)}
                          </span>
                        )}
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-bold text-white leading-snug line-clamp-1" title={map.title}>
                            {map.title}
                          </h3>
                          <div className="text-[11px] text-[#7D879C] mt-0.5 line-clamp-1">{map.author}</div>
                          <p className="text-[11px] text-[#9AA4B8] mt-1.5 line-clamp-2 leading-relaxed">
                            {map.description}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            disabled={Boolean(launchingId)}
                            onClick={() => handleLaunch(map, false)}
                            className="h-8 px-2.5 rounded-lg bg-[#D9FF3F] hover:bg-[#E8FF7A] text-[#090A0D] text-[11px] font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{soloBusy ? "Loading..." : "Solo"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(launchingId)}
                            onClick={() => handleLaunch(map, true)}
                            className="h-8 px-2.5 rounded-lg bg-[#161E30] hover:bg-[#1E2942] border border-[#38BDF8]/40 text-[#E0F2FE] text-[11px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <Users className="w-3.5 h-3.5 text-[#38BDF8]" />
                            <span>
                              {mpBusy
                                ? "Hosting..."
                                : partyPeers.length > 0
                                  ? `Party (${partyPeers.length + 1})`
                                  : "Host LAN"}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* LIVE BAKKESMOD MAPS CATALOG (https://bakkesplugins.com/maps) */
          <div className="space-y-4 pb-6">
            <div className="p-4 rounded-xl kh-surface flex flex-wrap items-center justify-between gap-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runCatalogSearch(catalogQuery);
                }}
                className="flex items-center gap-2 flex-1 min-w-[260px]"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#6D7588] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catalogQuery}
                    onChange={(e) => setCatalogQuery(e.target.value)}
                    placeholder="Search BakkesMod Maps catalog (e.g. rings, dribble, speed jump, aim)..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#090B10] border border-white/10 text-xs text-white placeholder-[#667085] focus:outline-none focus:border-[#D9FF3F]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={catalogLoading}
                  className="h-9 px-4 rounded-lg bg-[#D9FF3F] hover:bg-[#E7FF75] text-[#090A0D] text-xs font-extrabold disabled:opacity-50"
                >
                  {catalogLoading ? "Searching..." : "Search"}
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_CATALOG_QUERIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setCatalogQuery(q);
                      runCatalogSearch(q);
                    }}
                    className="h-7 px-2.5 rounded-md bg-[#141824] hover:bg-[#1E2436] border border-white/[0.08] text-[11px] font-semibold text-[#C4CBD9] hover:text-white capitalize"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            {catalogWarning && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                {catalogWarning}
              </div>
            )}

            {catalogLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-64 rounded-xl kh-surface animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {catalogItems.map((item) => {
                  const isDownloading = downloadingId === item.bakkesMapId;
                  return (
                    <div
                      key={item.bakkesMapId}
                      className="group rounded-xl kh-surface hover:border-[#38BDF8]/50 overflow-hidden flex flex-col transition-all"
                    >
                      <div className="relative h-36 bg-[#0B0E16] overflow-hidden">
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt={item.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#5B657C]">
                            <MapIcon className="w-6 h-6" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F16] via-transparent to-transparent" />
                        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[9px] font-extrabold uppercase text-[#38BDF8]">
                            BAKKESMOD
                          </span>
                          {item.rating && (
                            <span className="px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-bold text-amber-300 inline-flex items-center gap-1">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              <span>{item.rating}</span>
                            </span>
                          )}
                        </div>
                        {item.version && (
                          <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-[#CBD5E1]">
                            {item.version}
                          </span>
                        )}
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-bold text-white leading-snug line-clamp-1" title={item.title}>
                            {item.title}
                          </h3>
                          <div className="text-[11px] text-[#7D879C] mt-0.5 line-clamp-1">
                            by {item.author}
                          </div>
                        </div>

                        {item.installed && item.installedMapId ? (
                          <button
                            type="button"
                            onClick={() => {
                              const found = maps.find((m) => m.id === item.installedMapId);
                              if (found) handleLaunch(found, false);
                              else setTab("installed");
                            }}
                            className="h-8 w-full rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-[11px] font-extrabold flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Installed — Play Now</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(downloadingId)}
                            onClick={() => handleDownloadCatalogMap(item, false)}
                            className="h-8 w-full rounded-lg bg-[#D9FF3F] hover:bg-[#E7FF75] text-[#090A0D] text-[11px] font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{isDownloading ? "Downloading..." : "Download Map"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
