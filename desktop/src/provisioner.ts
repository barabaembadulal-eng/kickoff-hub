import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface ComponentStatus {
  id: "rlbot_server" | "pytorch_archive" | "botpack" | "bakkesmod";
  name: string;
  installed: boolean;
  version: string | null;
  installPath: string;
  sizeHintMb: number;
  requiredFor: "all" | "local_host" | "optional";
  description: string;
}

export interface ProvisionProgressEvent {
  componentId: ComponentStatus["id"];
  stage: "fetching_release" | "downloading" | "verifying" | "extracting" | "complete" | "error";
  percent: number;
  message: string;
  bytesDone?: number;
  bytesTotal?: number;
}

export interface ProvisioningSnapshot {
  rlbotRoot: string;
  fastJoinReady: boolean;
  localHostReady: boolean;
  bakkesModReady: boolean;
  components: ComponentStatus[];
}

export function getRlbotPaths() {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || "C:\\Users\\Public", "AppData", "Local");
  const appData =
    process.env.APPDATA || path.join(process.env.USERPROFILE || "C:\\Users\\Public", "AppData", "Roaming");

  const rlbotRoot = path.join(localAppData, "RLBot5");
  const binDir = path.join(rlbotRoot, "bin");
  const botsDir = path.join(rlbotRoot, "bots");
  const botpackDir = path.join(botsDir, "botpack");
  const torchDir = path.join(botsDir, "torch-archive");
  const stateFile = path.join(rlbotRoot, "kickoffhub-versions.json");
  const bakkesDataDir = path.join(appData, "bakkesmod", "bakkesmod");
  const bakkesInjectorDir = path.join(localAppData, "KickoffHub", "bakkesmod");

  return {
    rlbotRoot,
    binDir,
    serverExe: path.join(binDir, "RLBotServer.exe"),
    botsDir,
    botpackDir,
    torchDir,
    stateFile,
    bakkesDataDir,
    bakkesInjectorDir,
    bakkesExe: fs.existsSync("C:\\Program Files\\BakkesMod\\BakkesMod.exe")
      ? "C:\\Program Files\\BakkesMod\\BakkesMod.exe"
      : path.join(bakkesInjectorDir, "BakkesMod.exe"),
  };
}

function readInstalledVersions(): Record<string, string> {
  const { stateFile } = getRlbotPaths();
  try {
    if (fs.existsSync(stateFile)) {
      return JSON.parse(fs.readFileSync(stateFile, "utf8")) as Record<string, string>;
    }
  } catch {
    // ignore
  }
  return {};
}

function saveInstalledVersion(key: string, version: string) {
  const { rlbotRoot, stateFile } = getRlbotPaths();
  fs.mkdirSync(rlbotRoot, { recursive: true });
  const current = readInstalledVersions();
  current[key] = version;
  fs.writeFileSync(stateFile, JSON.stringify(current, null, 2), "utf8");
}

export function repairDoubleNestedTorchIfPresent() {
  const { torchDir } = getRlbotPaths();
  const nested = path.join(torchDir, "torch-archive");
  if (!fs.existsSync(nested)) return;
  try {
    for (const entry of fs.readdirSync(nested)) {
      const src = path.join(nested, entry);
      const dst = path.join(torchDir, entry);
      if (!fs.existsSync(dst)) {
        fs.renameSync(src, dst);
      }
    }
    fs.rmSync(nested, { recursive: true, force: true });
  } catch {
    // Non-fatal if files are in use
  }
}

export function getProvisioningStatus(): ProvisioningSnapshot {
  repairDoubleNestedTorchIfPresent();
  const p = getRlbotPaths();
  const versions = readInstalledVersions();

  const serverInstalled = fs.existsSync(p.serverExe);
  const torchInstalled =
    fs.existsSync(path.join(p.torchDir, "torch")) ||
    (fs.existsSync(p.torchDir) && fs.readdirSync(p.torchDir).length > 0);
  const botpackInstalled =
    fs.existsSync(p.botpackDir) && fs.readdirSync(p.botpackDir).length > 0;
  const bakkesInstalled =
    fs.existsSync(p.bakkesExe) || fs.existsSync(path.join(p.bakkesDataDir, "dll", "bakkesmod.dll"));

  const components: ComponentStatus[] = [
    {
      id: "rlbot_server",
      name: "RLBot v5 Server Core",
      installed: serverInstalled,
      version: versions.rlbot_server ?? (serverInstalled ? "installed" : null),
      installPath: p.serverExe,
      sizeHintMb: 6,
      requiredFor: "all",
      description:
        "Required for everyone (~5.6 MB). Launches bots & sends native No-EAC join/team commands.",
    },
    {
      id: "pytorch_archive",
      name: "Shared CPU PyTorch Runtime",
      installed: torchInstalled,
      version: versions.pytorch_archive ?? (torchInstalled ? "installed" : null),
      installPath: p.torchDir,
      sizeHintMb: 105,
      requiredFor: "local_host",
      description:
        "Needed ONLY if you host local ML bots on your PC. Not needed for RocketHost Cloud or joining friends.",
    },
    {
      id: "botpack",
      name: "RLBot v5 Official Botpack",
      installed: botpackInstalled,
      version: versions.botpack ?? (botpackInstalled ? "installed" : null),
      installPath: p.botpackDir,
      sizeHintMb: 922,
      requiredFor: "local_host",
      description:
        "Pre-compiled Diamond, Champ, GC & SSL bots (Element, Necto, Nexto, Ripple, Seer, Fury, Byte, Ducky). Not needed for RocketHost Cloud!",
    },
    {
      id: "bakkesmod",
      name: "BakkesMod (Non-EAC Offline Build)",
      installed: bakkesInstalled,
      version: versions.bakkesmod ?? (bakkesInstalled ? "detected" : null),
      installPath: p.bakkesDataDir,
      sizeHintMb: 31,
      requiredFor: "optional",
      description:
        "Optional offline training QoL & Rocket Plugin fallback. Refuses to inject when EAC is active.",
    },
  ];

  return {
    rlbotRoot: p.rlbotRoot,
    fastJoinReady: serverInstalled,
    localHostReady: serverInstalled && torchInstalled && botpackInstalled,
    bakkesModReady: bakkesInstalled,
    components,
  };
}

interface GhAsset {
  name: string;
  size: number;
  digest?: string;
  browser_download_url: string;
}

interface GhRelease {
  tag_name: string;
  name: string;
  assets: GhAsset[];
}

async function fetchLatestRelease(repo: string): Promise<GhRelease> {
  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: {
      "User-Agent": "KickoffHub/1.0",
      Accept: "application/vnd.github+json",
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub API error for ${repo}: HTTP ${res.status}`);
  }
  return (await res.json()) as GhRelease;
}

async function downloadFileWithProgress(
  url: string,
  destPath: string,
  expectedSha256: string | undefined,
  onProgress: (done: number, total: number) => void
): Promise<string> {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.downloading`;

  const res = await fetch(url, { headers: { "User-Agent": "KickoffHub/1.0" } });
  if (!res.ok || !res.body) {
    throw new Error(`Download failed (${res.status}) for ${url}`);
  }

  const total = Number(res.headers.get("content-length") || 0);
  const hash = crypto.createHash("sha256");
  const out = fs.createWriteStream(tmpPath);

  let done = 0;
  let lastEmit = 0;

  for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
    const buf = Buffer.from(chunk);
    hash.update(buf);
    out.write(buf);
    done += buf.length;
    const now = Date.now();
    if (now - lastEmit > 120 || done === total) {
      lastEmit = now;
      onProgress(done, total);
    }
  }

  await new Promise<void>((resolve, reject) => {
    out.on("finish", resolve);
    out.on("error", reject);
    out.end();
  });

  const computed = hash.digest("hex").toLowerCase();
  if (expectedSha256) {
    const expectedClean = expectedSha256.replace(/^sha256:/i, "").toLowerCase();
    if (computed !== expectedClean) {
      fs.rmSync(tmpPath, { force: true });
      throw new Error(`SHA-256 mismatch! Expected ${expectedClean}, got ${computed}`);
    }
  }

  fs.renameSync(tmpPath, destPath);
  return computed;
}

/**
 * Extracts .tar.xz or .zip using Windows built-in signed C:\Windows\System32\tar.exe (bsdtar + liblzma).
 */
async function extractArchiveNative(archivePath: string, destDir: string): Promise<void> {
  fs.mkdirSync(destDir, { recursive: true });
  const tarBin = fs.existsSync("C:\\Windows\\System32\\tar.exe")
    ? "C:\\Windows\\System32\\tar.exe"
    : "tar.exe";

  await execFileAsync(tarBin, ["-xf", archivePath, "-C", destDir], {
    windowsHide: true,
    timeout: 600_000,
    maxBuffer: 10 * 1024 * 1024,
  });
}

export const COMPONENT_REPOS: Record<ComponentStatus["id"], string> = {
  rlbot_server: "RLBot/core",
  pytorch_archive: "VirxEC/pytorch-archive",
  botpack: "RLBot/botpack",
  bakkesmod: "bakkesmodorg/BakkesModInjectorCpp",
};

export async function checkLatestComponentVersions(): Promise<
  Record<ComponentStatus["id"], { latestVersion: string | null; publishedAt: string | null; error?: string }>
> {
  const ids = Object.keys(COMPONENT_REPOS) as ComponentStatus["id"][];
  const entries = await Promise.all(
    ids.map(async (id) => {
      try {
        const rel = await fetchLatestRelease(COMPONENT_REPOS[id]);
        return [id, { latestVersion: rel.tag_name, publishedAt: (rel as GhRelease & { published_at?: string }).published_at ?? null }] as const;
      } catch (err) {
        return [id, { latestVersion: null, publishedAt: null, error: err instanceof Error ? err.message : String(err) }] as const;
      }
    })
  );
  return Object.fromEntries(entries) as Record<
    ComponentStatus["id"],
    { latestVersion: string | null; publishedAt: string | null; error?: string }
  >;
}

async function stopRunningRlbotServerBeforeUpdate() {
  try {
    await execFileAsync("taskkill.exe", ["/IM", "RLBotServer.exe", "/F"], {
      windowsHide: true,
      timeout: 4000,
    });
    await new Promise((r) => setTimeout(r, 450));
  } catch {
    // Not running — safe to write directly
  }
}

export async function installComponent(
  componentId: ComponentStatus["id"],
  emit: (evt: ProvisionProgressEvent) => void
): Promise<ProvisioningSnapshot> {
  const p = getRlbotPaths();

  try {
    if (componentId === "rlbot_server") {
      emit({ componentId, stage: "fetching_release", percent: 5, message: "Checking RLBot/core latest release..." });
      const rel = await fetchLatestRelease("RLBot/core");
      const asset = rel.assets.find((a) => a.name === "RLBotServer.exe");
      if (!asset) throw new Error("RLBotServer.exe not found in latest RLBot/core release.");

      // Stop running RLBotServer.exe so Windows doesn't lock the file during update
      await stopRunningRlbotServerBeforeUpdate();

      await downloadFileWithProgress(asset.browser_download_url, p.serverExe, asset.digest, (done, total) => {
        const pct = total ? Math.round((done / total) * 90) + 5 : 50;
        emit({
          componentId,
          stage: "downloading",
          percent: Math.min(95, pct),
          message: `Downloading RLBotServer.exe (${rel.tag_name})...`,
          bytesDone: done,
          bytesTotal: total,
        });
      });

      saveInstalledVersion("rlbot_server", rel.tag_name);
      emit({ componentId, stage: "complete", percent: 100, message: `RLBotServer ${rel.tag_name} verified & ready!` });
      return getProvisioningStatus();
    }

    if (componentId === "pytorch_archive") {
      emit({ componentId, stage: "fetching_release", percent: 5, message: "Checking VirxEC/pytorch-archive..." });
      const rel = await fetchLatestRelease("VirxEC/pytorch-archive");
      const asset = rel.assets.find((a) => a.name === "botpack_x86_64-windows.tar.xz");
      if (!asset) throw new Error("Windows PyTorch archive asset missing.");

      const tmpArchive = path.join(p.rlbotRoot, "tmp", asset.name);
      await downloadFileWithProgress(asset.browser_download_url, tmpArchive, asset.digest, (done, total) => {
        const pct = total ? Math.round((done / total) * 75) + 5 : 40;
        emit({
          componentId,
          stage: "downloading",
          percent: Math.min(80, pct),
          message: `Downloading shared CPU PyTorch runtime (${Math.round(done / 1048576)} / ${Math.round(total / 1048576)} MB)...`,
          bytesDone: done,
          bytesTotal: total,
        });
      });

      emit({ componentId, stage: "extracting", percent: 85, message: "Extracting CPU PyTorch runtime..." });
      // Archive already contains a top-level `torch-archive/` directory -> extract into `botsDir`
      await extractArchiveNative(tmpArchive, p.botsDir);
      repairDoubleNestedTorchIfPresent();
      fs.rmSync(tmpArchive, { force: true });
      saveInstalledVersion("pytorch_archive", rel.tag_name);
      emit({ componentId, stage: "complete", percent: 100, message: `PyTorch runtime (${rel.tag_name}) ready!` });
      return getProvisioningStatus();
    }

    if (componentId === "botpack") {
      emit({ componentId, stage: "fetching_release", percent: 3, message: "Checking RLBot/botpack latest release..." });
      const rel = await fetchLatestRelease("RLBot/botpack");
      const asset = rel.assets.find((a) => a.name === "botpack_x86_64-windows.tar.xz");
      if (!asset) throw new Error("botpack_x86_64-windows.tar.xz asset missing.");

      const tmpArchive = path.join(p.rlbotRoot, "tmp", asset.name);
      await downloadFileWithProgress(asset.browser_download_url, tmpArchive, asset.digest, (done, total) => {
        const pct = total ? Math.round((done / total) * 75) + 5 : 40;
        emit({
          componentId,
          stage: "downloading",
          percent: Math.min(80, pct),
          message: `Downloading RLBot v5 Botpack ${rel.tag_name} (${Math.round(done / 1048576)} / ${Math.round(total / 1048576)} MB)...`,
          bytesDone: done,
          bytesTotal: total,
        });
      });

      emit({ componentId, stage: "extracting", percent: 85, message: "Extracting pre-compiled bots with native Windows bsdtar..." });
      await extractArchiveNative(tmpArchive, p.botpackDir);
      fs.rmSync(tmpArchive, { force: true });
      saveInstalledVersion("botpack", rel.tag_name);
      emit({ componentId, stage: "complete", percent: 100, message: `RLBot v5 Botpack (${rel.tag_name}) installed!` });
      return getProvisioningStatus();
    }

    if (componentId === "bakkesmod") {
      emit({ componentId, stage: "fetching_release", percent: 5, message: "Checking BakkesMod non-EAC latest release..." });
      const rel = await fetchLatestRelease("bakkesmodorg/BakkesModInjectorCpp");
      const zipAsset = rel.assets.find((a) => a.name === "bakkesmod.zip");
      const exeAsset = rel.assets.find((a) => a.name === "BakkesMod.exe");
      if (!zipAsset || !exeAsset) throw new Error("BakkesMod release assets not found.");

      const tmpZip = path.join(p.bakkesInjectorDir, "bakkesmod.zip");
      const targetExe = path.join(p.bakkesInjectorDir, "BakkesMod.exe");

      await downloadFileWithProgress(exeAsset.browser_download_url, targetExe, exeAsset.digest, (done, total) => {
        const pct = total ? Math.round((done / total) * 40) + 5 : 25;
        emit({ componentId, stage: "downloading", percent: pct, message: `Downloading BakkesMod.exe (${rel.tag_name})...`, bytesDone: done, bytesTotal: total });
      });

      await downloadFileWithProgress(zipAsset.browser_download_url, tmpZip, zipAsset.digest, (done, total) => {
        const pct = total ? Math.round((done / total) * 40) + 45 : 65;
        emit({ componentId, stage: "downloading", percent: pct, message: `Downloading BakkesMod offline runtime (${rel.tag_name})...`, bytesDone: done, bytesTotal: total });
      });

      emit({ componentId, stage: "extracting", percent: 90, message: "Deploying offline BakkesMod runtime & RCON config..." });
      await extractArchiveNative(tmpZip, p.bakkesDataDir);
      fs.rmSync(tmpZip, { force: true });

      // Ensure local RCON config exists (loopback only)
      const cfgDir = path.join(p.bakkesDataDir, "cfg");
      fs.mkdirSync(cfgDir, { recursive: true });
      const rconCfgPath = path.join(cfgDir, "kickoffhub_offline.cfg");
      fs.writeFileSync(rconCfgPath, "rcon_enabled 1\nrcon_port 9002\n", "utf8");

      saveInstalledVersion("bakkesmod", rel.tag_name);
      emit({ componentId, stage: "complete", percent: 100, message: `BakkesMod ${rel.tag_name} (Non-EAC Offline) ready!` });
      return getProvisioningStatus();
    }

    throw new Error(`Unknown component: ${componentId}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emit({ componentId, stage: "error", percent: 0, message });
    throw err;
  }
}
