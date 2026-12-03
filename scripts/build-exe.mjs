import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import esbuild from "esbuild";
import * as ResEdit from "resedit";

const ROOT = process.cwd();
const LAUNCHER_DIR = path.join(ROOT, "launcher");
const STAGE_DIR = path.join(LAUNCHER_DIR, ".stage");
const PAYLOAD_ZIP = path.join(LAUNCHER_DIR, "payload.zip");
const BUILD_ID_FILE = path.join(LAUNCHER_DIR, "build_id.txt");
const RELEASE_DIR = path.join(ROOT, "release");
const OUT_EXE = path.join(RELEASE_DIR, "KickoffHub.exe");

const SIGNED_NODE_EXE = process.execPath;

console.log("[1/5] Staging signed runtime + single-file daemon + production UI...");
fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.mkdirSync(STAGE_DIR, { recursive: true });
fs.mkdirSync(RELEASE_DIR, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(ROOT, "desktop", "src", "daemon.ts")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  minify: true,
  outfile: path.join(STAGE_DIR, "daemon.cjs"),
});

fs.cpSync(path.join(ROOT, "dist"), path.join(STAGE_DIR, "dist"), { recursive: true });
fs.copyFileSync(SIGNED_NODE_EXE, path.join(STAGE_DIR, "node.exe"));

console.log("[2/5] Packing compressed embedded payload...");
fs.rmSync(PAYLOAD_ZIP, { force: true });
const tarBin = fs.existsSync("C:\\Windows\\System32\\tar.exe")
  ? "C:\\Windows\\System32\\tar.exe"
  : "tar.exe";

execFileSync(tarBin, ["-a", "-c", "-f", PAYLOAD_ZIP, "-C", STAGE_DIR, "node.exe", "daemon.cjs", "dist"], {
  stdio: "inherit",
});

const payloadHash = crypto
  .createHash("sha256")
  .update(fs.readFileSync(PAYLOAD_ZIP))
  .digest("hex")
  .slice(0, 12);
fs.writeFileSync(BUILD_ID_FILE, `v1.0.0-${payloadHash}`, "utf8");

console.log("[3/5] Compiling native Windows GUI KickoffHub.exe (zero console window)...");
const rawExe = path.join(LAUNCHER_DIR, "KickoffHub.raw.exe");
fs.rmSync(rawExe, { force: true });
execFileSync(
  "rustc",
  [
    "+stable-x86_64-pc-windows-gnu",
    "--edition",
    "2024",
    path.join(LAUNCHER_DIR, "kickoff_hub.rs"),
    "-C",
    "opt-level=s",
    "-C",
    "strip=symbols",
    "-o",
    rawExe,
  ],
  { stdio: "inherit" }
);

console.log("[4/5] Embedding Kickoff Hub icon & Windows File Properties into KickoffHub.exe...");
const exeData = fs.readFileSync(rawExe);
const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);

// Build multi-resolution .ico (32x32 + 128x128) for crisp Explorer/Taskbar icons
function buildMultiResIco(pngEntries) {
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;
  for (const { size, data } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...dirEntries, ...pngEntries.map((e) => e.data)]);
}

const icon32Path = path.join(ROOT, "src-tauri", "icons", "32x32.png");
const icon128Path = path.join(ROOT, "src-tauri", "icons", "128x128.png");
const iconPath = path.join(ROOT, "src-tauri", "icons", "icon.ico");
if (fs.existsSync(icon32Path) && fs.existsSync(icon128Path)) {
  const multiIco = buildMultiResIco([
    { size: 32, data: fs.readFileSync(icon32Path) },
    { size: 128, data: fs.readFileSync(icon128Path) },
  ]);
  fs.writeFileSync(iconPath, multiIco);
}
if (fs.existsSync(iconPath)) {
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(iconPath));
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    1033,
    iconFile.icons.map((i) => i.data)
  );
}

// Embed authentic Windows Version Info metadata
const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
const vi = viList[0] || ResEdit.Resource.VersionInfo.createEmpty();
vi.setFileVersion(1, 0, 0, 0, 1033);
vi.setProductVersion(1, 0, 0, 0, 1033);
vi.setStringValues(
  { lang: 1033, codepage: 1200 },
  {
    CompanyName: "Kickoff Hub",
    FileDescription: "Kickoff Hub — Offline Rocket League & RLBot Multiplayer",
    FileVersion: "1.0.0.0",
    InternalName: "KickoffHub",
    OriginalFilename: "KickoffHub.exe",
    ProductName: "Kickoff Hub",
    ProductVersion: "1.0.0",
  }
);
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);

const finalBuf = Buffer.from(exe.generate());
fs.writeFileSync(OUT_EXE, finalBuf);

console.log("[5/5] Cleaning temporary staging files...");
fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.rmSync(rawExe, { force: true });
fs.rmSync(PAYLOAD_ZIP, { force: true });

const exeSizeMb = (fs.statSync(OUT_EXE).size / (1024 * 1024)).toFixed(1);
console.log(`\nDONE! Single-file native app built: ${OUT_EXE} (${exeSizeMb} MB) | Build ${payloadHash}`);
