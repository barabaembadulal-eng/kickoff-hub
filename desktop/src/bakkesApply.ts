import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  encodeBakkesLoadoutCode,
  hexToRgb,
  type FullCarLoadout,
} from "../../src/lib/bakkesLoadout.ts";

export interface BakkesApplyResult {
  ok: boolean;
  code: string;
  configPath: string;
  wroteConfig: boolean;
  rconLiveApplied: boolean;
  note: string;
}

function getBakkesConfigPath(): string {
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  return path.join(appData, "bakkesmod", "bakkesmod", "cfg", "config.cfg");
}

function formatBmColor(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const f = (n: number) => Number((n / 255).toFixed(6)).toString();
  return `${f(r)} ${f(g)} ${f(b)} -1`;
}

function upsertCvar(lines: string[], key: string, value: string, comment?: string): boolean {
  const regex = new RegExp(`^\\s*${key}\\s+`, "i");
  const suffix = comment ? ` //${comment}` : "";
  const formatted = `${key} "${value}"${suffix}`;
  for (let i = 0; i < lines.length; i++) {
    if (regex.test(lines[i])) {
      const existingComment = lines[i].indexOf("//");
      lines[i] =
        existingComment >= 0
          ? `${key} "${value}" ${lines[i].slice(existingComment).trim()}`
          : formatted;
      return true;
    }
  }
  lines.push(formatted);
  return true;
}

function readRconSettings(cfgText: string): { port: number; password: string } {
  const portMatch = /^\s*rcon_port\s+"?(\d+)"?/im.exec(cfgText);
  const pwMatch = /^\s*rcon_password\s+"([^"]*)"/im.exec(cfgText);
  return {
    port: portMatch ? Number(portMatch[1]) || 9002 : 9002,
    password: pwMatch ? pwMatch[1] : "password",
  };
}

async function trySendRconCommands(port: number, password: string, commands: string[]): Promise<boolean> {
  if (typeof WebSocket === "undefined") return false;
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {}
      resolve(ok);
    };

    let ws: WebSocket;
    const timer = setTimeout(() => finish(false), 900);
    try {
      ws = new WebSocket(`ws://127.0.0.1:${port}`);
    } catch {
      finish(false);
      return;
    }

    ws.addEventListener("open", () => {
      try {
        ws.send(`rcon_password ${password}`);
        for (const cmd of commands) {
          ws.send(cmd);
        }
        setTimeout(() => finish(true), 160);
      } catch {
        finish(false);
      }
    });
    ws.addEventListener("error", () => finish(false));
  });
}

export async function applyCarLoadoutToBakkesMod(loadout: FullCarLoadout): Promise<BakkesApplyResult> {
  const code = encodeBakkesLoadoutCode(loadout);
  const cfgPath = getBakkesConfigPath();
  const isAlphaBoost = loadout.blue.boostId === 32 || (!loadout.sameForBothTeams && loadout.orange.boostId === 32);

  const bluePri = formatBmColor(loadout.blue.primaryHex);
  const blueSec = formatBmColor(loadout.blue.secondaryHex);
  const orangePri = formatBmColor(
    loadout.sameForBothTeams ? loadout.blue.primaryHex : loadout.orange.primaryHex
  );
  const orangeSec = formatBmColor(
    loadout.sameForBothTeams ? loadout.blue.secondaryHex : loadout.orange.secondaryHex
  );
  const overrideColors = loadout.blue.overrideColors || loadout.orange.overrideColors;

  let wroteConfig = false;
  let rcon = { port: 9002, password: "password" };

  if (fs.existsSync(cfgPath)) {
    const raw = fs.readFileSync(cfgPath, "utf8");
    rcon = readRconSettings(raw);
    const lines = raw.split(/\r?\n/);
    upsertCvar(lines, "cl_itemmod_enabled", "1", "Enable item mod");
    upsertCvar(lines, "cl_itemmod_code", code, "Current loadout code");
    upsertCvar(lines, "cl_alphaboost", isAlphaBoost ? "1" : "0", "Wear alpha boost");
    upsertCvar(lines, "cl_loadout_color_enabled", overrideColors ? "1" : "0", "Override car colors");
    upsertCvar(lines, "cl_loadout_color_same", loadout.sameForBothTeams ? "1" : "0", "Use same car color for both teams");
    upsertCvar(lines, "cl_loadout_blue_primary", bluePri, "Primary RGB values for blue car");
    upsertCvar(lines, "cl_loadout_blue_secondary", blueSec, "Secondary RGB values for blue car");
    upsertCvar(lines, "cl_loadout_orange_primary", orangePri, "Primary RGB values for orange car");
    upsertCvar(lines, "cl_loadout_orange_secondary", orangeSec, "Secondary RGB values for orange car");
    fs.writeFileSync(cfgPath, lines.join("\r\n"), "utf8");
    wroteConfig = true;
  }

  const rconCommands = [
    `cl_itemmod_enabled 1`,
    `cl_itemmod_code "${code}"`,
    `cl_alphaboost ${isAlphaBoost ? 1 : 0}`,
    `cl_loadout_color_enabled ${overrideColors ? 1 : 0}`,
    `cl_loadout_color_same ${loadout.sameForBothTeams ? 1 : 0}`,
    `cl_loadout_blue_primary "${bluePri}"`,
    `cl_loadout_blue_secondary "${blueSec}"`,
    `cl_loadout_orange_primary "${orangePri}"`,
    `cl_loadout_orange_secondary "${orangeSec}"`,
  ];

  const rconLiveApplied = await trySendRconCommands(rcon.port, rcon.password, rconCommands);

  return {
    ok: true,
    code,
    configPath: cfgPath,
    wroteConfig,
    rconLiveApplied,
    note: rconLiveApplied
      ? "Applied live to running Rocket League via BakkesMod RCON + saved to config.cfg."
      : wroteConfig
        ? "Saved to BakkesMod config.cfg — applies automatically when Rocket League launches with BakkesMod."
        : "Generated verified BakkesMod v4 code — install BakkesMod in Setup to auto-apply on launch, or copy the code into F2 → Items.",
  };
}
