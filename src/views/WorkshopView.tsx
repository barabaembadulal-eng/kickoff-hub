import { useEffect, useMemo, useState } from "react";
import {
  FolderPlus,
  Gamepad2,
  Map as MapIcon,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { desktopApi } from "../lib/api";
import { useHubStore } from "../store/hubStore";

type WorkshopMap = Awaited<ReturnType<typeof desktopApi.getWorkshopMaps>>["maps"][number];
type CategoryFilter = "all" | WorkshopMap["category"];

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "ALL MAPS" },
  { id: "rings", label: "RINGS" },
  { id: "dribble", label: "DRIBBLE" },
  { id: "speedjump", label: "SPEED JUMP" },
  { id: "training", label: "TRAINING" },
  { id: "multiplayer", label: "MULTIPLAYER" },
  { id: "other", label: "CUSTOM" },
];

function getFallbackWorkshopBanner(cat: WorkshopMap["category"]): string {
  if (cat === "rings") return "/assets/v3/banners/workshop-rings.jpg";
  if (cat === "speedjump") return "/assets/v3/banners/workshop-speedjump.jpg";
  if (cat === "dribble") return "/assets/v3/banners/workshop-dribble.jpg";
  if (cat === "training") return "/assets/v3/banners/workshop-training.jpg";
  if (cat === "multiplayer") return "/assets/v3/banners/arena-twilight.jpg";
  return "/assets/v3/banners/arena-midnight.jpg";
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function WorkshopView() {
  const { profile, squad, signalingUrl, safety, setEacModalOpen } = useHubStore();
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

  const loadMaps = async () => {
    setLoading(true);
    try {
      const res = await desktopApi.getWorkshopMaps();
      setMaps(res.maps || []);
      setRoots(res.roots || []);
      setCustomFolders(res.customFolders || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not scan Workshop maps.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMaps();
  }, []);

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
        toast.success(
          partyPeers.length > 0
            ? `Hosting "${map.title}" on your local server for ${partyPeers.length + 1} players!`
            : `Hosting "${map.title}" on LAN port 7777 — invite friends to your Party to join!`
        );
      } else {
        toast.success(`Loaded "${map.title}" in Solo Freeplay!`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Workshop map launch failed.");
    } finally {
      setLaunchingId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-5 bg-[#090A0D]">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header + Search + Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <MapIcon className="w-5 h-5 text-[#D9FF3F]" />
              <h1 className="font-fc text-xl tracking-[0.04em] text-white uppercase">
                Workshop Maps
              </h1>
              <span className="px-2 py-0.5 rounded bg-[#141822] border border-[#252B3B] text-[11px] font-bold text-[#D9FF3F] tabular-nums">
                {maps.length} INSTALLED
              </span>
            </div>
            <p className="text-xs text-[#8D96AA] mt-1">
              Connected to Steam Workshop &amp; BakkesMod Workshop Map Loader · play Solo or host with Friends on your PC
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUnlimitedBoost((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                unlimitedBoost
                  ? "bg-[#D9FF3F]/15 border-[#D9FF3F]/45 text-[#D9FF3F]"
                  : "bg-[#12151E] border-[#242A3A] text-[#9AA3B5]"
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{unlimitedBoost ? "Unlimited Boost: ON" : "Unlimited Boost: OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFolders((v) => !v)}
              className="h-9 px-3 rounded-lg bg-[#12151E] hover:bg-[#191E2B] border border-[#242A3A] text-xs font-semibold text-[#D3DAE8] flex items-center gap-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>BakkesMod Folders ({roots.length})</span>
            </button>

            <button
              type="button"
              onClick={loadMaps}
              disabled={loading}
              className="h-9 px-3 rounded-lg bg-[#12151E] hover:bg-[#191E2B] border border-[#242A3A] text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* BakkesMod / Custom Folder Manager Drawer */}
        {showFolders && (
          <div className="p-4 rounded-xl bg-[#0F121A] border border-[#222838] space-y-3">
            <div className="text-xs font-bold text-white uppercase tracking-wider">
              Connected Workshop Directories (Steam + BakkesMod Map Loader)
            </div>
            <div className="flex flex-wrap gap-2">
              {roots.map((r) => (
                <div
                  key={r.path}
                  className="px-2.5 py-1.5 rounded bg-[#161B27] border border-[#262E42] text-[11px] text-[#C4CBD9] flex items-center gap-2"
                >
                  <span className="uppercase text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-[#232A3C] text-[#38BDF8]">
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
                placeholder="Add BakkesMod Workshop folder path (e.g. C:\RocketLeagueMaps)"
                className="flex-1 h-9 px-3 rounded-lg bg-[#090B10] border border-[#252B3B] text-xs text-white placeholder-[#5E677A] focus:outline-none focus:border-[#D9FF3F]"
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

        {/* Search & Category Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[#6D7588] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rings, dribble, speed jump, creator..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#10131B] border border-[#222838] text-xs text-white placeholder-[#667085] focus:outline-none focus:border-[#D9FF3F]"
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
                      : "bg-[#10131B] text-[#8D96AA] hover:text-white border border-[#1E2330]"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Workshop Map Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-64 rounded-xl bg-[#10131B] border border-[#1E2330] animate-pulse"
              />
            ))}
          </div>
        ) : filteredMaps.length === 0 ? (
          <div className="p-10 rounded-xl bg-[#0F121A] border border-[#1E2330] text-center space-y-2">
            <Gamepad2 className="w-8 h-8 text-[#6D7588] mx-auto" />
            <div className="text-sm font-bold text-white">No matching Workshop maps found</div>
            <p className="text-xs text-[#8D96AA] max-w-md mx-auto">
              Subscribe to maps on Steam Workshop or add your BakkesMod Workshop Map Loader folder above (for example{" "}
              <code className="text-[#D9FF3F]">C:\RocketLeagueMaps</code>).
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-6">
            {filteredMaps.map((map) => {
              const soloBusy = launchingId === `${map.id}:solo`;
              const mpBusy = launchingId === `${map.id}:mp`;
              return (
                <div
                  key={map.id}
                  className="group rounded-xl bg-[#10131B] border border-[#1E2330] hover:border-[#D9FF3F]/50 overflow-hidden flex flex-col transition-colors"
                >
                  {/* 16:9 Preview Banner (local/Steam thumbnail with v3.0 sliced fallback banner) */}
                  <div className="relative h-36 bg-[#0E1016] overflow-hidden">
                    <img
                      src={map.previewUrl || getFallbackWorkshopBanner(map.category)}
                      alt={map.title}
                      loading="lazy"
                      onError={(e) => {
                        const img = e.currentTarget;
                        const fb = getFallbackWorkshopBanner(map.category);
                        if (!img.src.endsWith(fb)) img.src = fb;
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#10131B] via-transparent to-transparent" />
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

                  {/* Card Body */}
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
                        className="h-8 px-2.5 rounded-lg bg-[#182032] hover:bg-[#222D45] border border-[#38BDF8]/40 text-[#E0F2FE] text-[11px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Users className="w-3.5 h-3.5 text-[#38BDF8]" />
                        <span>{mpBusy ? "Hosting..." : partyPeers.length > 0 ? `Party (${partyPeers.length + 1})` : "Host LAN"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
