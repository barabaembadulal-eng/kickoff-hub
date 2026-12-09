import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import esbuild from "esbuild";

const ROOT = process.cwd();
const RELEASE_DIR = path.join(ROOT, "release");
const STAGE_APP_DIR = path.join(RELEASE_DIR, ".electron-app");
const NATIVE_OUT_DIR = path.join(RELEASE_DIR, "native");
const BUILDER_CONFIG_PATH = path.join(RELEASE_DIR, ".electron-builder.json");

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const VERSION = pkg.version || "1.0.0";
const ELECTRON_VERSION = (pkg.devDependencies?.electron || "34.5.8").replace(/^[^\d]*/, "");

console.log(`[1/5] Ensuring Electron v${ELECTRON_VERSION} binary is extracted...`);
const electronExePath = path.join(ROOT, "node_modules", "electron", "dist", "electron.exe");
if (!fs.existsSync(electronExePath)) {
  execFileSync(process.execPath, [path.join(ROOT, "node_modules", "electron", "install.js")], {
    cwd: ROOT,
    stdio: "inherit",
  });
}

console.log("[2/5] Preparing clean native app staging directory...");
fs.rmSync(STAGE_APP_DIR, { recursive: true, force: true });
fs.rmSync(NATIVE_OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(STAGE_APP_DIR, { recursive: true });

console.log("[3/5] Bundling desktop daemon into zero-dependency daemon.cjs...");
await esbuild.build({
  entryPoints: [path.join(ROOT, "desktop", "src", "daemon.ts")],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  minify: true,
  outfile: path.join(STAGE_APP_DIR, "daemon.cjs"),
});

fs.copyFileSync(path.join(ROOT, "electron", "main.cjs"), path.join(STAGE_APP_DIR, "main.cjs"));
fs.copyFileSync(path.join(ROOT, "electron", "preload.cjs"), path.join(STAGE_APP_DIR, "preload.cjs"));
fs.copyFileSync(path.join(ROOT, "electron", "updater.cjs"), path.join(STAGE_APP_DIR, "updater.cjs"));
fs.cpSync(path.join(ROOT, "dist"), path.join(STAGE_APP_DIR, "dist"), { recursive: true });

function ensure256MultiResIco() {
  const icon32 = path.join(ROOT, "src-tauri", "icons", "32x32.png");
  const icon128 = path.join(ROOT, "src-tauri", "icons", "128x128.png");
  const icon256 = path.join(ROOT, "src-tauri", "icons", "256x256.png");
  const iconOut = path.join(ROOT, "src-tauri", "icons", "icon.ico");
  const entries = [];
  if (fs.existsSync(icon32)) entries.push({ size: 32, data: fs.readFileSync(icon32) });
  if (fs.existsSync(icon128)) entries.push({ size: 128, data: fs.readFileSync(icon128) });
  if (fs.existsSync(icon256)) entries.push({ size: 256, data: fs.readFileSync(icon256) });
  if (entries.length === 0) return iconOut;

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  let offset = 6 + entries.length * 16;
  const dirs = entries.map(({ size, data }) => {
    const b = Buffer.alloc(16);
    b.writeUInt8(size >= 256 ? 0 : size, 0);
    b.writeUInt8(size >= 256 ? 0 : size, 1);
    b.writeUInt16LE(1, 4);
    b.writeUInt16LE(32, 6);
    b.writeUInt32LE(data.length, 8);
    b.writeUInt32LE(offset, 12);
    offset += data.length;
    return b;
  });

  fs.writeFileSync(iconOut, Buffer.concat([header, ...dirs, ...entries.map((e) => e.data)]));
  return iconOut;
}

const iconSrc = ensure256MultiResIco();
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(STAGE_APP_DIR, "icon.ico"));
}

const stagedPkg = {
  name: "kickoff-hub",
  productName: "Kickoff Hub",
  version: VERSION,
  description: "Native Windows Offline Rocket League & RLBot Multiplayer Hub",
  author: "Kickoff Hub",
  main: "main.cjs",
};
fs.writeFileSync(path.join(STAGE_APP_DIR, "package.json"), JSON.stringify(stagedPkg, null, 2), "utf8");

console.log("[4/5] Building native Windows Kickoff Hub.exe + MSI Installer...");
const builderConfig = {
  appId: "com.kickoffhub.rlbot",
  productName: "Kickoff Hub",
  electronVersion: ELECTRON_VERSION,
  asar: false,
  compression: "normal",
  directories: {
    app: STAGE_APP_DIR,
    output: NATIVE_OUT_DIR,
  },
  win: {
    icon: iconSrc,
    // Keep official electron.exe bytes untouched so Windows 11 Smart App Control trusts its hash!
    signAndEditExecutable: false,
    target: [{ target: "msi", arch: ["x64"] }],
  },
  msi: {
    oneClick: false,
    perMachine: false,
    upgradeCode: "8f4b6c1e-3a72-4d91-b5e8-2c9f1a6e4d03",
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: "Kickoff Hub",
    runAfterFinish: true,
    warningsAsErrors: false,
    additionalLightArgs: ["-sval"],
    artifactName: "Kickoff-Hub-${version}.msi",
  },
};

fs.writeFileSync(BUILDER_CONFIG_PATH, JSON.stringify(builderConfig, null, 2), "utf8");

const electronBuilderCli = path.join(ROOT, "node_modules", "electron-builder", "cli.js");
execFileSync(
  process.execPath,
  [electronBuilderCli, "--win", "msi", "--x64", "--config", BUILDER_CONFIG_PATH],
  {
    cwd: ROOT,
    stdio: "inherit",
  }
);

console.log("[5/5] Publishing final MSI installer artifact to release/...");
const msiName = `Kickoff-Hub-${VERSION}.msi`;
const msiSrc = path.join(NATIVE_OUT_DIR, msiName);
const msiDst = path.join(RELEASE_DIR, msiName);
if (!fs.existsSync(msiSrc)) {
  throw new Error(`Expected MSI installer not found at ${msiSrc}`);
}
fs.copyFileSync(msiSrc, msiDst);
const msiMb = (fs.statSync(msiDst).size / (1024 * 1024)).toFixed(1);
console.log(`  READY MSI: ${msiDst} (${msiMb} MB)`);

const unpackedExe = path.join(NATIVE_OUT_DIR, "win-unpacked", "Kickoff Hub.exe");
if (fs.existsSync(unpackedExe)) {
  const mb = (fs.statSync(unpackedExe).size / (1024 * 1024)).toFixed(1);
  console.log(`  NATIVE EXE: ${unpackedExe} (${mb} MB)`);
}

fs.rmSync(STAGE_APP_DIR, { recursive: true, force: true });
fs.rmSync(BUILDER_CONFIG_PATH, { force: true });
console.log("\nDONE! Native Windows Kickoff Hub EXE + MSI Installer built cleanly.");
