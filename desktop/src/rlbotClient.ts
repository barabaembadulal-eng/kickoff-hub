import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import { spawn, spawnSync, execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import * as flatbuffers from "flatbuffers";
import { getRlbotPaths } from "./provisioner.ts";

const execFileAsync = promisify(execFile);

/**
 * Verified RLBot v5 InterfaceMessage union discriminants from RLBot/flatbuffers-schema/schema/interfacepacket.fbs
 */
export const InterfaceMessageTag = {
  NONE: 0,
  DisconnectSignal: 1,
  StartCommand: 2,
  MatchConfiguration: 3,
  PlayerInput: 4,
  DesiredGameState: 5,
  RenderGroup: 6,
  RemoveRenderGroup: 7,
  MatchComm: 8,
  ConnectionSettings: 9,
  StopCommand: 10,
  SetLoadout: 11,
  InitComplete: 12,
  RenderingStatus: 13,
  PingRequest: 14,
  PingResponse: 15,
  UpdatePerformanceMonitor: 16,
  ConsoleCommand: 17,
} as const;

/**
 * Verified RLBot v5 CoreMessage union discriminants from RLBot/flatbuffers-schema/schema/corepacket.fbs
 */
export const CoreMessageTag = {
  NONE: 0,
  DisconnectSignal: 1,
  GamePacket: 2,
  FieldInfo: 3,
  MatchConfiguration: 4,
  MatchComm: 5,
  BallPrediction: 6,
  ControllableTeamInfo: 7,
  RenderingStatus: 8,
  PingRequest: 9,
  PingResponse: 10,
} as const;

export type RlbotLauncherName = "Steam" | "Epic" | "Custom" | "NoLaunch";

export function mapPlatformToRlbotLauncher(platform: string): {
  launcher: RlbotLauncherName;
  launcherArg: "" | "heroic" | "legendary";
} {
  const low = (platform || "steam").toLowerCase().trim();
  if (low === "epic") return { launcher: "Epic", launcherArg: "" };
  if (low === "heroic") return { launcher: "Custom", launcherArg: "heroic" };
  if (low === "legendary") return { launcher: "Custom", launcherArg: "legendary" };
  if (low === "nolaunch") return { launcher: "NoLaunch", launcherArg: "" };
  return { launcher: "Steam", launcherArg: "" };
}

/**
 * Encodes an InterfacePacket FlatBuffer framed with a 16-bit big-endian length prefix
 * per https://wiki.rlbot.org/v5/framework/sockets-specification/
 */
function frameFlatBuffer(payload: Uint8Array): Buffer {
  const out = Buffer.allocUnsafe(2 + payload.byteLength);
  out.writeUInt16BE(payload.byteLength, 0);
  out.set(payload, 2);
  return out;
}

function wrapInterfacePacket(builder: flatbuffers.Builder, msgType: number, msgOffset: number): Buffer {
  builder.startObject(2);
  builder.addFieldInt8(0, msgType, 0);
  builder.addFieldOffset(1, msgOffset, 0);
  const root = builder.endObject();
  builder.finish(root);
  return frameFlatBuffer(builder.asUint8Array());
}

/**
 * IMPORTANT: Per RLBot/core FlatBuffersSession.cs:147, match runners / controllers MUST send
 * agentId = "" when closeBetweenMatches = false, otherwise RLBotServer immediately disconnects!
 */
export function encodeConnectionSettings(
  agentId = "",
  wantsBallPredictions = false,
  wantsComms = false,
  closeBetweenMatches = false
): Buffer {
  const b = new flatbuffers.Builder(128);
  const agentStr = b.createString(agentId);
  b.startObject(4);
  b.addFieldOffset(0, agentStr, 0);
  b.addFieldInt8(1, wantsBallPredictions ? 1 : 0, 0);
  b.addFieldInt8(2, wantsComms ? 1 : 0, 0);
  b.addFieldInt8(3, closeBetweenMatches ? 1 : 0, 0);
  const msg = b.endObject();
  return wrapInterfacePacket(b, InterfaceMessageTag.ConnectionSettings, msg);
}

export function encodeStartCommand(configPath: string): Buffer {
  const b = new flatbuffers.Builder(256);
  const pathStr = b.createString(configPath);
  b.startObject(1);
  b.addFieldOffset(0, pathStr, 0);
  const msg = b.endObject();
  return wrapInterfacePacket(b, InterfaceMessageTag.StartCommand, msg);
}

export function encodeConsoleCommand(command: string): Buffer {
  const b = new flatbuffers.Builder(256);
  const cmdStr = b.createString(command);
  b.startObject(1);
  b.addFieldOffset(0, cmdStr, 0);
  const msg = b.endObject();
  return wrapInterfacePacket(b, InterfaceMessageTag.ConsoleCommand, msg);
}

/**
 * Encodes console commands inside `DesiredGameState` (InterfaceMessage tag = 5).
 * CRITICAL FIX FOR RLBotServer v5.0.1:
 * In RLBot/core v5.0.1, `RunConsoleCommand.cs` (tag 17) adds the command to `MatchCommandQueue`
 * WITHOUT calling `MatchCommandQueue.Flush()`, leaving `open`/`start` stuck in the queue until
 * `EndMatch` (`StopCommand`) flushes it! `SetGameState.cs` (`DesiredGameState`, tag 5) calls
 * `MatchCommandQueue.Flush()` immediately (matching `RLBot/gui/rockethost.go`).
 *
 * Verified schema (`RLBot/flatbuffers-schema/schema/gamestatemanip.fbs`):
 *   table ConsoleCommand { command: string (required); } // field 0
 *   table DesiredGameState {
 *     ball_states: [DesiredBallState] (required);        // field 0
 *     car_states: [DesiredCarState] (required);          // field 1
 *     match_info: DesiredMatchInfo;                      // field 2 (optional)
 *     console_commands: [ConsoleCommand] (required);     // field 3
 *   }
 */
export function encodeDesiredGameStateConsoleCommands(commands: string[]): Buffer {
  const clean = commands.map((c) => c.trim()).filter(Boolean);
  const b = new flatbuffers.Builder(512);

  const cmdOffsets = clean.map((cmd) => {
    const cmdStr = b.createString(cmd);
    b.startObject(1);
    b.addFieldOffset(0, cmdStr, 0);
    return b.endObject();
  });

  b.startVector(4, 0, 4);
  const ballVec = b.endVector();

  b.startVector(4, 0, 4);
  const carVec = b.endVector();

  b.startVector(4, cmdOffsets.length, 4);
  for (let i = cmdOffsets.length - 1; i >= 0; i--) {
    b.addOffset(cmdOffsets[i]);
  }
  const cmdVec = b.endVector();

  b.startObject(4);
  b.addFieldOffset(0, ballVec, 0);
  b.addFieldOffset(1, carVec, 0);
  b.addFieldOffset(3, cmdVec, 0);
  const msg = b.endObject();

  return wrapInterfacePacket(b, InterfaceMessageTag.DesiredGameState, msg);
}

export function encodeStopCommand(shutdownServer = false): Buffer {
  const b = new flatbuffers.Builder(64);
  b.startObject(1);
  b.addFieldInt8(0, shutdownServer ? 1 : 0, 0);
  const msg = b.endObject();
  return wrapInterfacePacket(b, InterfaceMessageTag.StopCommand, msg);
}

export function encodeDisconnectSignal(): Buffer {
  const b = new flatbuffers.Builder(64);
  b.startObject(0);
  const msg = b.endObject();
  return wrapInterfacePacket(b, InterfaceMessageTag.DisconnectSignal, msg);
}

/**
 * CRITICAL FOR RLBot v5 (`corepacket.fbs`):
 * `GamePacket` frames are ONLY streamed by `RLBotServer.exe` AFTER the client sends `InitComplete` (tag = 12).
 */
export function encodeInitComplete(): Buffer {
  const b = new flatbuffers.Builder(64);
  b.startObject(0);
  const msg = b.endObject();
  return wrapInterfacePacket(b, InterfaceMessageTag.InitComplete, msg);
}

export interface BotCarNudge {
  carIndex: number;
  boostAmount?: number;
  velX?: number;
  velY?: number;
  velZ?: number;
}

/**
 * Bit-exact `DesiredGameState` (`car_states`) encoder verified against `gamestatemanip.fbs`.
 * Used exclusively by `BotHumanizer` to apply subtle human-like consistency imperfections to AI bot cars
 * (NEVER touches human players — empty `DesiredCarState` leaves any car 100% untouched).
 */
export function encodeDesiredBotConsistencyNudge(totalCars: number, nudges: BotCarNudge[]): Buffer {
  const count = Math.max(0, Math.min(16, totalCars));
  const nudgeMap = new Map<number, BotCarNudge>();
  for (const n of nudges) nudgeMap.set(n.carIndex, n);

  const b = new flatbuffers.Builder(512);
  const carOffsets: number[] = [];

  for (let i = 0; i < count; i++) {
    const nudge = nudgeMap.get(i);
    if (!nudge) {
      b.startObject(2);
      carOffsets.push(b.endObject());
      continue;
    }

    let physOff = 0;
    if (
      typeof nudge.velX === "number" ||
      typeof nudge.velY === "number" ||
      typeof nudge.velZ === "number"
    ) {
      // Vector3Partial { x: Float (0), y: Float (1), z: Float (2) }
      b.startObject(3);
      if (typeof nudge.velX === "number") {
        b.prep(4, 4);
        b.writeFloat32(nudge.velX);
        b.addFieldStruct(0, b.offset(), 0);
      }
      if (typeof nudge.velY === "number") {
        b.prep(4, 4);
        b.writeFloat32(nudge.velY);
        b.addFieldStruct(1, b.offset(), 0);
      }
      if (typeof nudge.velZ === "number") {
        b.prep(4, 4);
        b.writeFloat32(nudge.velZ);
        b.addFieldStruct(2, b.offset(), 0);
      }
      const velPartial = b.endObject();

      // DesiredPhysics { location(0), rotation(1), velocity(2), angular_velocity(3) }
      b.startObject(4);
      b.addFieldOffset(2, velPartial, 0);
      physOff = b.endObject();
    }

    // DesiredCarState { physics(0), boost_amount(1: Float struct) }
    b.startObject(2);
    if (physOff) {
      b.addFieldOffset(0, physOff, 0);
    }
    if (typeof nudge.boostAmount === "number") {
      const clampedBoost = Math.max(0, Math.min(100, nudge.boostAmount));
      b.prep(4, 4);
      b.writeFloat32(clampedBoost);
      b.addFieldStruct(1, b.offset(), 0);
    }
    carOffsets.push(b.endObject());
  }

  b.startVector(4, 0, 4);
  const ballVec = b.endVector();

  b.startVector(4, carOffsets.length, 4);
  for (let i = carOffsets.length - 1; i >= 0; i--) {
    b.addOffset(carOffsets[i]);
  }
  const carVec = b.endVector();

  b.startVector(4, 0, 4);
  const cmdVec = b.endVector();

  b.startObject(4);
  b.addFieldOffset(0, ballVec, 0);
  b.addFieldOffset(1, carVec, 0);
  b.addFieldOffset(3, cmdVec, 0);
  const msg = b.endObject();
  return wrapInterfacePacket(b, InterfaceMessageTag.DesiredGameState, msg);
}

export function encodePingRequest(cookie: bigint): Buffer {
  const b = new flatbuffers.Builder(64);
  b.startObject(1);
  b.addFieldInt64(0, cookie, 0n);
  const msg = b.endObject();
  return wrapInterfacePacket(b, InterfaceMessageTag.PingRequest, msg);
}

export function decodeCoreMessageType(flatbufBytes: Uint8Array): number {
  const bb = new flatbuffers.ByteBuffer(flatbufBytes);
  const rootPos = bb.readInt32(bb.position()) + bb.position();
  const vtableOffset = rootPos - bb.readInt32(rootPos);
  const fieldOffset = bb.readInt16(vtableOffset + 4); // field 0: message_type (uint8)
  if (fieldOffset === 0) return 0;
  return bb.readUint8(rootPos + fieldOffset);
}

/**
 * Sanitizes a player display name for Unreal Engine 3 `open ...?Name=` URLs and `SetName` commands.
 * Strips `?`, `&`, quotes, spaces, and control characters so UE3 URL parsing can NEVER break.
 */
export function sanitizeUe3PlayerName(raw?: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .slice(0, 24);
  return cleaned || "Player";
}

/**
 * Maps a Rocket League match mode (e.g. "1v1", "2v2", "3v3", "1v3", "4v4") to its exact
 * UE3 MaxTeamSize (1..4) and GameTags `PlayerCount{2|4|6|8}` so 1v1/2v2/3v3 NEVER open as 4v4!
 */
export function getMaxTeamSizeForMode(mode?: string): number {
  const m = /^([1-4])v([1-4])$/i.exec(String(mode || "").trim());
  const maxPerTeam = m ? Math.max(Number(m[1]), Number(m[2])) : 4;
  return Math.max(1, Math.min(4, maxPerTeam));
}

export function getPlayerCountTagForMode(mode?: string): string {
  return `PlayerCount${getMaxTeamSizeForMode(mode) * 2}`;
}

/**
 * Verified Unreal Engine 3 `Set <Class> <Property> <Value>` match-integrity commands
 * (property names verified directly against BakkesModSDK's Rocket League UE3 headers):
 * - Disables Psyonix AI bot autofill (`bFillWithAI=False`, `NumBots=0`) & pins `MaxTeamSize`
 * - Strips Match Admin (`PRI_TA.bMatchAdmin=False`) so hosts cannot edit scores/time
 * - Locks automatic team placement (`bAlwaysAutoSelectTeam=True`) to eliminate team/spectate menu exploits
 */
export function buildMatchIntegrityCommands(opts: {
  mode?: string;
  disableMatchAdmin?: boolean;
  disableAutoFillBots?: boolean;
  lockTeamSelection?: boolean;
}): string[] {
  const cmds: string[] = [];
  const maxTeamSize = getMaxTeamSizeForMode(opts.mode);
  if (opts.disableAutoFillBots !== false) {
    // Lean UE3 class targets (GameEvent_Soccar_TA inherits GameEvent_Team_TA/GameEvent_TA)
    // Avoids redundant FObjectIterator heap scans on the Rocket League Game Thread!
    cmds.push(
      "Set GameEvent_Soccar_TA bFillWithAI False",
      "Set GameEvent_Soccar_TA NumBots 0",
      `Set GameEvent_Soccar_TA MaxTeamSize ${maxTeamSize}`
    );
  }
  if (opts.disableMatchAdmin !== false) {
    cmds.push(
      "Set PRI_TA bMatchAdmin False",
      "Set GameEvent_Soccar_TA bAllowMatchAdmin False"
    );
  }
  if (opts.lockTeamSelection !== false) {
    cmds.push("Set GameEvent_Soccar_TA bAlwaysAutoSelectTeam True");
  }
  return cmds;
}

/**
 * Verified Unreal Engine 3 LAN listen-server command matching RocketPlugin.cpp & RLBot v5 FlatToCommand.cs.
 * Sets exact mode PlayerCount (PlayerCount2=1v1, PlayerCount4=2v2, PlayerCount6=3v3, PlayerCount8=4v4)
 * + BotsNone so Psyonix AI NEVER backfills empty slots, embeds ?Password=<secret> for private security,
 * and ?Name=<hostName> so player names show in-game!
 */
export function buildLanHostCommand(
  mapUpk: string,
  extraMutators: string[] = [],
  password = "",
  hostPlayerName = "",
  mode?: string
): string {
  const safeMap = mapUpk.replace(/[^a-zA-Z0-9_]/g, "") || "Stadium_P";
  const safePassword = password.replace(/[^a-zA-Z0-9]/g, "");
  const playerCountTag = getPlayerCountTagForMode(mode);
  const filteredExtras = extraMutators.filter(
    (t) => Boolean(t) && t !== "BotsNone" && !/^PlayerCount\d+$/i.test(t)
  );
  const tags = ["BotsNone", playerCountTag, ...filteredExtras].join(",");
  const pwPart = safePassword ? `?Password=${safePassword}` : "";
  const namePart = hostPlayerName.trim() ? `?Name=${sanitizeUe3PlayerName(hostPlayerName)}` : "";
  return `open ${safeMap}?game=TAGame.GameInfo_Soccar_TA?Playtest?GameTags=${tags}?NumPublicConnections=10?NumOpenPublicConnections=10?Port=7777?Lan?Listen${pwPart}${namePart}`;
}

export function buildLanJoinCommand(
  hostIp: string,
  port = 7777,
  password = "",
  playerName = ""
): string {
  const safePassword = password.replace(/[^a-zA-Z0-9]/g, "");
  const pwPart = safePassword ? `?Password=${safePassword}` : "";
  const namePart = playerName.trim() ? `?Name=${sanitizeUe3PlayerName(playerName)}` : "";
  return `open ${hostIp}:${port}?Lan${pwPart}${namePart}`;
}

/**
 * Returns a lightweight bootstrap map guaranteed to differ from `targetMapUpk`,
 * forcing Unreal Engine 3 to execute a genuine clean map load & emit a fresh `FieldInfo`
 * when transitioning to `open <targetMapUpk>?Port=7777?Lan?Listen...`.
 */
export function getDistinctBootstrapMap(targetMapUpk: string): string {
  const clean = String(targetMapUpk || "").trim();
  return clean.toLowerCase() === "park_p" ? "Stadium_P" : "Park_P";
}

/**
 * Fast OS-level check (<80ms) verifying whether Rocket League actually bound UDP port `port`
 * (e.g. 7777 for a Private LAN Listen Server), eliminating false-negative LAN launch timeouts.
 */
export async function isLocalUdpPortBound(port: number): Promise<boolean> {
  if (!Number.isFinite(port) || port <= 0) return false;
  try {
    const { stdout } = await execFileAsync("netstat.exe", ["-ano", "-p", "UDP"], {
      windowsHide: true,
      timeout: 2500,
    });
    const re = new RegExp(`\\b(?:0\\.0\\.0\\.0|127\\.0\\.0\\.1|\\[::\\]|\\[::1\\]):${port}\\b`);
    return re.test(stdout);
  } catch {
    return false;
  }
}

export interface DiscoveredBot {
  id: string;
  name: string;
  agentId: string;
  configPath: string;
  developer: string;
  description: string;
  funFact: string;
  language: string;
  tags: string[];
  supportedModes: Array<"1v1" | "2v2" | "3v3">;
  mechanics: string[];
  excludedFromDefaults: boolean;
  hivemind: boolean;
  tier: "easy" | "medium" | "hard";
  subTier: "diamond" | "champ" | "gc" | "ssl";
  cpuCost: "low" | "medium" | "high";
  requiresFiveMinMatch: boolean;
  source: "local" | "rockethost";
}

function parseSimpleTomlStrings(content: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("[")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }
  return map;
}

function classifyBot(
  name: string,
  agentId: string,
  tags: string[] = [],
  description = ""
): {
  tier: "easy" | "medium" | "hard";
  subTier: "diamond" | "champ" | "gc" | "ssl";
  cpuCost: "low" | "medium" | "high";
  requiresFiveMinMatch: boolean;
  mechanics: string[];
  supportedModes: Array<"1v1" | "2v2" | "3v3">;
  excludedFromDefaults: boolean;
} {
  const hay = `${name} ${agentId}`.toLowerCase();
  const lowTags = tags.map((t) => t.toLowerCase());
  const lowDesc = description.toLowerCase();

  // Exclude bots that sit in net, break on multiplayer joins, play Hoops only, or are meme bots!
  const excludedFromDefaults =
    lowTags.includes("memebot") ||
    (lowTags.includes("heatseeker") && !lowTags.includes("1v1") && !lowTags.includes("teamplay")) ||
    lowTags.includes("hoops") ||
    hay.includes("justin") ||
    hay.includes("caya") ||
    hay.includes("swishy") ||
    hay.includes("mirror") ||
    hay.includes("bowie") ||
    hay.includes("noob") ||
    hay.includes("party") ||
    hay.includes("toxic") ||
    hay.includes("phoenix") ||
    hay.includes("kickoffonly");

  let supportedModes: Array<"1v1" | "2v2" | "3v3"> = [];
  // Ground-verified mode overrides for RLBot v5 bots whose neural tensors ONLY support specific team sizes:
  if (hay.includes("chadgpt")) {
    // ChadGPT 3v3 is strictly a 3v3 hivemind — stands still in 1v1/2v2!
    supportedModes = ["3v3"];
  } else if (hay.includes("dice")) {
    // Dice was trained exclusively for 1v1 and 2v2 — avoid in 3v3!
    supportedModes = ["1v1", "2v2"];
  } else if (hay.includes("willo")) {
    // Willo 24k is teamwork/3v3-trained — never spawn in 1v1!
    supportedModes = ["2v2", "3v3"];
  } else if (
    hay.includes("element") ||
    hay.includes("tensor") ||
    hay.includes("beast") ||
    hay.includes("kira")
  ) {
    // Strictly 1v1 bots — stand completely still in 2v2 & 3v3!
    supportedModes = ["1v1"];
  } else {
    if (lowTags.includes("1v1")) supportedModes.push("1v1");
    if (lowTags.includes("2v2") || lowTags.includes("teamplay") || lowTags.includes("teamwork")) {
      supportedModes.push("2v2");
    }
    if (
      lowTags.includes("3v3") ||
      lowTags.includes("teamplay") ||
      lowTags.includes("teamwork") ||
      lowDesc.includes("3v3")
    ) {
      supportedModes.push("3v3");
    }
    if (supportedModes.length === 0) supportedModes.push("1v1", "2v2", "3v3");
  }

  // Easy — Diamond tier
  if (
    hay.includes("element") ||
    hay.includes("tensor") ||
    hay.includes("beast") ||
    hay.includes("phoenix") ||
    hay.includes("kira")
  ) {
    return {
      tier: "easy",
      subTier: "diamond",
      cpuCost: "low",
      requiresFiveMinMatch: false,
      mechanics: hay.includes("phoenix") ? ["Rotations", "Teamplay"] : ["Dribbles", "Ground Shots"],
      supportedModes,
      excludedFromDefaults,
    };
  }

  // Medium — Champion tier
  if (
    (hay.includes("necto") && !hay.includes("nexto")) ||
    hay.includes("kilobyte") ||
    hay.includes("ducky") ||
    hay.includes("willo")
  ) {
    return {
      tier: "medium",
      subTier: "champ",
      cpuCost: "low",
      requiresFiveMinMatch: false,
      mechanics: hay.includes("willo")
        ? ["3v3 Positioning", "Possession"]
        : ["Flicks", "Teamplay", "Saves"],
      supportedModes,
      excludedFromDefaults,
    };
  }

  // Hard — Grand Champion tier
  if (
    hay.includes("nexto") ||
    hay.includes("wisp") ||
    hay.includes("megabyte") ||
    hay.includes("rain") ||
    hay.includes("chadgpt") ||
    hay.includes("dice")
  ) {
    return {
      tier: "hard",
      subTier: "gc",
      cpuCost: "medium",
      requiresFiveMinMatch: false,
      mechanics: hay.includes("wisp")
        ? ["Aerials", "Possession", "Teamplay"]
        : hay.includes("chadgpt")
          ? ["3v3 Hivemind Passing", "Rotations"]
          : ["Flicks", "Aerials", "Fast Challenges"],
      supportedModes,
      excludedFromDefaults,
    };
  }

  // Hard — SSL tier (Aerials, Flip Resets, Double Taps, Pro Replays!)
  if (hay.includes("seer") || hay.includes("lebot")) {
    return {
      tier: "hard",
      subTier: "ssl",
      cpuCost: "high",
      requiresFiveMinMatch: true,
      mechanics: ["Flip Resets", "SSL Mechanics", "Teamplay"],
      supportedModes,
      excludedFromDefaults,
    };
  }
  if (
    hay.includes("chronos") ||
    hay.includes("galactus") ||
    hay.includes("ripple") ||
    hay.includes("vortex") ||
    hay.includes("fury") ||
    name.trim() === "?" ||
    hay.includes("questionmark")
  ) {
    const mechanics = hay.includes("chronos")
      ? ["Flip Resets", "Air Dribbles", "Flashy Mechanics"]
      : hay.includes("galactus")
        ? ["Flip Resets", "Aerials", "Multi-Mode"]
        : hay.includes("ripple")
          ? ["RLCS Replays", "Aerials", "Double Taps"]
          : hay.includes("fury")
            ? ["200B Steps", "Dribbles & Passes", "Aerials"]
            : ["1.6T Steps SSL", "Aerials", "Flip Resets"];
    return {
      tier: "hard",
      subTier: "ssl",
      cpuCost: "high",
      requiresFiveMinMatch: false,
      mechanics,
      supportedModes,
      excludedFromDefaults,
    };
  }

  return {
    tier: "medium",
    subTier: "champ",
    cpuCost: "low",
    requiresFiveMinMatch: false,
    mechanics: ["Soccar"],
    supportedModes,
    excludedFromDefaults,
  };
}

function getBotExeProbeCachePath(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const dir = path.join(localAppData, "KickoffHub");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "bot_exe_probe_v1.json");
}

function loadBotExeProbeCache(): Record<string, boolean> {
  try {
    const file = getBotExeProbeCachePath();
    if (!fs.existsSync(file)) return {};
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function saveBotExeProbeCache(cache: Record<string, boolean>) {
  try {
    fs.writeFileSync(getBotExeProbeCachePath(), JSON.stringify(cache, null, 2), "utf8");
  } catch {
    // ignore cache write errors
  }
}

/**
 * Verifies a bot's declared `run_command` binary actually exists on disk AND is NOT blocked
 * by Windows Smart App Control / AppLocker / missing DLLs (which otherwise leaves the bot car
 * standing completely still on the pitch!). Cached per (exePath, size, mtime) so subsequent scans take <1ms.
 */
function verifyBotExecutableLaunchable(
  botDir: string,
  runCommandRaw: string | undefined,
  cache: Record<string, boolean>,
  dirtyRef: { dirty: boolean }
): boolean {
  if (!runCommandRaw || !runCommandRaw.trim()) return true;
  const cleaned = runCommandRaw.trim().replace(/\\\\/g, "\\");
  // Handle commands with args (e.g. "python bot.py") vs direct relative exe path
  const firstToken = cleaned.startsWith('"')
    ? cleaned.slice(1, cleaned.indexOf('"', 1))
    : cleaned.split(/\s+/)[0];
  if (!firstToken) return true;

  const isPathLike = firstToken.includes("\\") || firstToken.includes("/") || firstToken.toLowerCase().endsWith(".exe");
  if (!isPathLike) return true;

  const exePath = path.resolve(botDir, firstToken);
  if (!fs.existsSync(exePath)) {
    return false; // Missing binary (e.g. Phoenix CS missing Phoenix.exe) -> would stand still!
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(exePath);
  } catch {
    return false;
  }

  const cacheKey = `${exePath.toLowerCase()}|${stat.size}|${Math.round(stat.mtimeMs)}`;
  if (typeof cache[cacheKey] === "boolean") {
    return cache[cacheKey];
  }

  let launchable = true;
  if (os.platform() === "win32" && exePath.toLowerCase().endsWith(".exe")) {
    try {
      const res = spawnSync(exePath, [], {
        cwd: botDir,
        timeout: 140,
        windowsHide: true,
        stdio: "ignore",
      });
      const errCode = (res.error as NodeJS.ErrnoException | undefined)?.code;
      if (res.error && errCode !== "ETIMEDOUT") {
        // Blocked by Windows Smart App Control (EACCES/EPERM/UNKNOWN/4551) or unlaunchable binary!
        launchable = false;
      } else if (
        res.status !== null &&
        (res.status === -1073741515 || // 0xC0000135 STATUS_DLL_NOT_FOUND
          res.status === 0xc0000135 ||
          res.status === -1073741701 || // 0xC000007B STATUS_INVALID_IMAGE_FORMAT
          res.status === 0xc000007b)
      ) {
        launchable = false;
      }
    } catch {
      launchable = false;
    }
  }

  cache[cacheKey] = launchable;
  dirtyRef.dirty = true;
  return launchable;
}

export function scanInstalledBots(): DiscoveredBot[] {
  const { botpackDir } = getRlbotPaths();
  if (!fs.existsSync(botpackDir)) return [];

  const bots: DiscoveredBot[] = [];
  const probeCache = loadBotExeProbeCache();
  const dirtyRef = { dirty: false };

  function walk(dir: string, depth: number) {
    if (depth > 4) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".") || entry.name === "000-runtime") continue;
        walk(full, depth + 1);
      } else if (
        !entry.name.startsWith(".") &&
        (entry.name === "bot.toml" || entry.name.endsWith(".bot.toml"))
      ) {
        try {
          const raw = fs.readFileSync(full, "utf8");
          const kv = parseSimpleTomlStrings(raw);
          const name = kv.name || path.basename(dir);
          const agentId = kv.agent_id || name.toLowerCase();
          const tagsRaw = kv.tags || "";
          const tags = Array.from(tagsRaw.matchAll(/["']([^"']+)["']/g)).map((m) => m[1]);
          const cls = classifyBot(name, agentId, tags, kv.description || "");
          // Never probe already-excluded meme/heatseeker bots, and strictly exclude any bot
          // whose executable is missing or blocked by Windows Smart App Control!
          if (!cls.excludedFromDefaults) {
            const runCmd = kv.run_command_windows || kv.run_command;
            if (!verifyBotExecutableLaunchable(dir, runCmd, probeCache, dirtyRef)) {
              continue;
            }
          }
          bots.push({
            id: `local:${agentId}`,
            name,
            agentId,
            configPath: full,
            developer: kv.developer || "RLBot Community",
            description: kv.description || "Community RLBot v5 bot.",
            funFact: kv.fun_fact || "",
            language: kv.language || "C++ / Python",
            tags,
            hivemind: kv.hivemind === "true",
            ...cls,
            source: "local",
          });
        } catch {
          // Ignore unreadable bot.toml
        }
      }
    }
  }

  walk(botpackDir, 0);
  if (dirtyRef.dirty) {
    saveBotExeProbeCache(probeCache);
  }
  return bots;
}

/**
 * Maps any Rocket League MMR (100..2200+) to the exact KilobyteReduced CLI `--skill` level (1..22):
 * 1..3 = Bronze I–III, 4..6 = Silver I–III, 7..9 = Gold I–III, 10..12 = Plat I–III,
 * 13..15 = Diamond I–III, 16..18 = Champ I–III, 19..21 = GC I–III, 22 = SSL.
 */
export function mmrToKilobyteSkill(mmr: number): number {
  const m = Number.isFinite(mmr) ? mmr : 600;
  if (m < 175) return 1;   // Bronze I
  if (m < 235) return 2;   // Bronze II
  if (m < 295) return 3;   // Bronze III
  if (m < 355) return 4;   // Silver I
  if (m < 415) return 5;   // Silver II
  if (m < 475) return 6;   // Silver III
  if (m < 535) return 7;   // Gold I
  if (m < 595) return 8;   // Gold II
  if (m < 655) return 9;   // Gold III
  if (m < 715) return 10;  // Platinum I
  if (m < 775) return 11;  // Platinum II
  if (m < 835) return 12;  // Platinum III
  if (m < 915) return 13;  // Diamond I
  if (m < 995) return 14;  // Diamond II
  if (m < 1075) return 15; // Diamond III
  if (m < 1195) return 16; // Champion I
  if (m < 1315) return 17; // Champion II
  if (m < 1435) return 18; // Champion III
  if (m < 1575) return 19; // Grand Champion I
  if (m < 1715) return 20; // Grand Champion II
  if (m < 1860) return 21; // Grand Champion III
  return 22;               // Supersonic Legend
}

/**
 * Generates a headless, exact-rank wrapper `.bot.toml` for `KilobyteReduced` (`--skill N --no-ui`)
 * so Kilobyte plays at the EXACT target MMR rank (Bronze I..SSL) in 1v1/2v2/3v3 with ZERO popup windows
 * and 100% pure Rocket League physics! Returns the original configPath for all non-Kilobyte bots.
 */
export function prepareKilobyteConfigIfNeeded(
  configPath: string,
  targetMmr: number,
  tempDir: string
): string {
  if (!configPath) return configPath;
  const low = configPath.toLowerCase();
  if (!low.includes("kilobytereduced")) return configPath;

  const skill = Math.max(1, Math.min(22, mmrToKilobyteSkill(targetMmr)));
  const botDir = path.dirname(configPath);
  const esc = (p: string) => p.replace(/\\/g, "/");
  const loadoutPath = path.join(botDir, "loadout.toml");
  const hasLoadout = fs.existsSync(loadoutPath);

  fs.mkdirSync(tempDir, { recursive: true });
  const wrapperPath = path.join(tempDir, `kilobyte_skill_${skill}.bot.toml`);
  const tomlLines = [
    "[details]",
    `description = "Kilobyte calibrated to skill ${skill} (headless --no-ui)."`,
    'developer = "SubparNova"',
    'language = "C++"',
    'tags = ["1v1", "2v2", "3v3", "3v2", "2v1"]',
    "",
    "[settings]",
    `agent_id = "SubparNova/KilobyteReduced/skill-${skill}"`,
    "hivemind = true",
    ...(hasLoadout ? [`loadout_file = "${esc(loadoutPath)}"`] : []),
    `name = "Kilobyte[Skill ${skill}]"`,
    `root_dir = "${esc(botDir)}"`,
    `run_command = 'x86_64-pc-windows-msvc\\\\GGLBot.exe --skill ${skill} --no-ui'`,
    `run_command_linux = "x86_64-unknown-linux-gnu/GGLBot --skill ${skill} --no-ui"`,
    "",
  ];
  fs.writeFileSync(wrapperPath, tomlLines.join("\n"), "utf8");
  return wrapperPath;
}

/**
 * Returns the validated bot.toml path for RLBotServer.exe.
 * For `KilobyteReduced`, generates a headless `--skill N --no-ui` wrapper calibrated to the exact MMR/tier!
 */
export function prepareBotConfigPath(
  bot: DiscoveredBot,
  requestedTier: "easy" | "medium" | "hard",
  tempDir: string,
  targetMmr?: number
): string {
  const fallbackMmr =
    typeof targetMmr === "number" && Number.isFinite(targetMmr)
      ? targetMmr
      : requestedTier === "easy"
        ? 950
        : requestedTier === "medium"
          ? 1180
          : 1600;
  return prepareKilobyteConfigIfNeeded(bot.configPath, fallbackMmr, tempDir);
}

export interface TomlCarSpec {
  team: 0 | 1;
  type: "rlbot" | "psyonix";
  name?: string;
  configPath?: string;
  skill?: "Beginner" | "Rookie" | "Pro" | "AllStar";
}

export interface GeneratedMatchTomlInput {
  mapUpk: string;
  existingMatchBehavior: "Restart" | "ContinueAndSpawn" | "RestartIfDifferent";
  blueBotConfigPaths: string[];
  orangeBotConfigPaths: string[];
  /** Optional rich car specs (supports native RLBot v5 custom player gamertags & Psyonix Beginner..AllStar bots!) */
  customCars?: TomlCarSpec[];
  includeLocalHumanBlue?: boolean;
  humanName?: string;
  matchLength?: "FiveMinutes" | "TenMinutes" | "TwentyMinutes" | "Unlimited";
  maxScore?: "Unlimited" | "OneGoal" | "ThreeGoals" | "FiveGoals" | "SevenGoals" | "TenGoals" | "TwentyGoals";
  overtime?: "Unlimited" | "FiveMaxFirstScore" | "FiveMaxRandomTeam";
  boostAmount?: "NormalBoost" | "UnlimitedBoost" | "SlowRecharge" | "RapidRecharge" | "NoBoost";
  boostStrength?: "One" | "OneAndAHalf" | "Two" | "Five" | "Ten";
  gameSpeed?: "Default" | "SloMo" | "TimeWarp";
  ballMaxSpeed?: "Default" | "Slow" | "Fast" | "SuperFast";
  ballType?: "Default" | "Cube" | "Puck" | "Basketball" | "Beachball";
  ballWeight?: "Default" | "Light" | "Heavy" | "SuperLight" | "CurveBall";
  ballSize?: "Default" | "Small" | "Medium" | "Large" | "Gigantic";
  ballBounciness?: "Default" | "Low" | "High" | "SuperHigh";
  gravity?: "Default" | "Low" | "High" | "SuperHigh" | "Reverse";
  demolish?: "Default" | "Disabled" | "FriendlyFire" | "OnContact" | "OnContactFF";
  respawnTime?: "ThreeSeconds" | "TwoSeconds" | "OneSecond" | "DisableGoalReset";
  rumble?: "Off" | "DefaultRumble" | "Slow" | "Civilized" | "DestructionDerby" | "SpringLoaded" | "SpikesOnly" | "SpikeRush";
  multiBall?: "One" | "Two" | "Four" | "Six";
  jump?: "Default" | "Two" | "Three" | "Unlimited" | "NoJumps";
  inputRestriction?: "Default" | "Backwards";
  skipReplays?: boolean;
  /** When true, launches arena in Freeplay mode (0 Psyonix bots ever spawned — ideal for bootstrap!). */
  freeplay?: boolean;
  launcher?: RlbotLauncherName;
  launcherArg?: "" | "heroic" | "legendary";
}

/**
 * Generates an RLBot v5.0.1-validated match TOML (verified against https://rlbot.org/schemas/match.json).
 * When launcher is "Steam" | "Epic" | "Custom", RLBotServer.exe itself launches Rocket League in No-EAC -rlbot mode!
 */
export function buildMatchToml(input: GeneratedMatchTomlInput): string {
  const esc = (p: string) => p.replace(/\\/g, "/");
  const escStr = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const rawLauncher = input.launcher as unknown;
  const launcher: RlbotLauncherName =
    rawLauncher && typeof rawLauncher === "object" && "launcher" in rawLauncher
      ? String((rawLauncher as { launcher: string }).launcher) as RlbotLauncherName
      : (input.launcher ?? "NoLaunch");
  const mutatorLines: string[] = [
    "[mutators]",
    `match_length = "${input.matchLength ?? "FiveMinutes"}"`,
    `max_score = "${input.maxScore ?? "Unlimited"}"`,
    `boost_amount = "${input.boostAmount ?? "NormalBoost"}"`,
    `game_speed = "${input.gameSpeed ?? "Default"}"`,
  ];
  if (input.overtime && input.overtime !== "Unlimited") mutatorLines.push(`overtime = "${input.overtime}"`);
  if (input.boostStrength && input.boostStrength !== "One") mutatorLines.push(`boost_strength = "${input.boostStrength}"`);
  if (input.ballMaxSpeed && input.ballMaxSpeed !== "Default") mutatorLines.push(`ball_max_speed = "${input.ballMaxSpeed}"`);
  if (input.ballType && input.ballType !== "Default") mutatorLines.push(`ball_type = "${input.ballType}"`);
  if (input.ballWeight && input.ballWeight !== "Default") mutatorLines.push(`ball_weight = "${input.ballWeight}"`);
  if (input.ballSize && input.ballSize !== "Default") mutatorLines.push(`ball_size = "${input.ballSize}"`);
  if (input.ballBounciness && input.ballBounciness !== "Default") mutatorLines.push(`ball_bounciness = "${input.ballBounciness}"`);
  if (input.gravity && input.gravity !== "Default") mutatorLines.push(`gravity = "${input.gravity}"`);
  if (input.demolish && input.demolish !== "Default") mutatorLines.push(`demolish = "${input.demolish}"`);
  if (input.respawnTime && input.respawnTime !== "ThreeSeconds") mutatorLines.push(`respawn_time = "${input.respawnTime}"`);
  if (input.rumble && input.rumble !== "Off") mutatorLines.push(`rumble = "${input.rumble}"`);
  if (input.multiBall && input.multiBall !== "One") mutatorLines.push(`multi_ball = "${input.multiBall}"`);
  if (input.jump && input.jump !== "Default") mutatorLines.push(`jump = "${input.jump}"`);
  if (input.inputRestriction && input.inputRestriction !== "Default") mutatorLines.push(`input_restriction = "${input.inputRestriction}"`);

  const lines: string[] = [
    "[rlbot]",
    `launcher = "${launcher}"`,
    ...(launcher === "Custom" && input.launcherArg ? [`launcher_arg = "${input.launcherArg}"`] : []),
    "auto_start_agents = true",
    "wait_for_agents = true",
    "",
    "[match]",
    'game_mode = "Soccar"',
    `game_map_upk = "${input.mapUpk}"`,
    `skip_replays = ${input.skipReplays ? "true" : "false"}`,
    ...(input.freeplay ? ["freeplay = true"] : []),
    `existing_match_behavior = "${input.existingMatchBehavior}"`,
    "enable_state_setting = true",
    'enable_rendering = "AlwaysOff"',
    "",
    ...mutatorLines,
    "",
  ];

  if (input.customCars && input.customCars.length > 0) {
    for (const car of input.customCars) {
      lines.push("[[cars]]", `team = ${car.team}`, `type = "${car.type}"`);
      if (car.name && car.name.trim()) {
        lines.push(`name = "${escStr(car.name.trim())}"`);
      }
      if (car.type === "psyonix") {
        lines.push(`skill = "${car.skill ?? "AllStar"}"`);
      } else if (car.configPath) {
        lines.push(`config_file = "${esc(car.configPath)}"`);
      }
      lines.push("");
    }
  } else {
    for (const cfg of input.blueBotConfigPaths) {
      lines.push("[[cars]]", "team = 0", 'type = "rlbot"', `config_file = "${esc(cfg)}"`, "");
    }

    for (const cfg of input.orangeBotConfigPaths) {
      lines.push("[[cars]]", "team = 1", 'type = "rlbot"', `config_file = "${esc(cfg)}"`, "");
    }
  }

  // Per ConfigValidator.cs, Human should be placed last
  if (input.includeLocalHumanBlue) {
    lines.push("[[cars]]", "team = 0", 'type = "human"');
    if (input.humanName && input.humanName.trim()) {
      lines.push(`name = "${escStr(input.humanName.trim().slice(0, 24))}"`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

export class RLBotServerController {
  private serverProc: ChildProcess | null = null;
  private readonly host = "127.0.0.1";
  private readonly port = 23234;
  private recentLogs: string[] = [];

  private pushLog(chunk: Buffer | string) {
    // Strip ANSI color escape sequences so error messages & toasts are always human-readable
    const text = chunk.toString("utf8").replace(/\x1b\[[0-9;]*m/g, "");
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      this.recentLogs.push(line);
      if (this.recentLogs.length > 60) {
        this.recentLogs.shift();
      }
    }
  }

  getRecentLogs(): string[] {
    return [...this.recentLogs];
  }

  async isServerListening(): Promise<boolean> {
    return new Promise((resolve) => {
      const sock = net.createConnection({ host: this.host, port: this.port });
      const timer = setTimeout(() => {
        sock.destroy();
        resolve(false);
      }, 600);
      sock.once("connect", () => {
        clearTimeout(timer);
        sock.destroy();
        resolve(true);
      });
      sock.once("error", () => {
        clearTimeout(timer);
        resolve(false);
      });
    });
  }

  async restartServer(): Promise<void> {
    if (await this.isServerListening()) {
      await this.sendPackets([encodeStopCommand(true)], undefined, 1500).catch(() => {});
    }
    if (this.serverProc && !this.serverProc.killed) {
      try {
        this.serverProc.kill();
      } catch {
        // ignore
      }
      this.serverProc = null;
    }
    if (process.platform === "win32") {
      await execFileAsync("taskkill", ["/F", "/IM", "RLBotServer.exe"], {
        windowsHide: true,
        timeout: 4000,
      }).catch(() => {});
    }
    this.recentLogs = [];
    for (let i = 0; i < 12; i++) {
      if (!(await this.isServerListening())) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    await this.ensureRunning();
  }

  private async isRocketLeagueRunning(): Promise<{ running: boolean; hasRlbot: boolean }> {
    if (process.platform !== "win32") return { running: false, hasRlbot: false };
    try {
      const { stdout } = await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Get-CimInstance Win32_Process -Filter \"Name='RocketLeague.exe'\" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty CommandLine",
        ],
        { windowsHide: true, timeout: 4000 }
      );
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return { running: false, hasRlbot: false };
      const hasRlbot = lines.some((l) => l.toLowerCase().includes("-rlbot"));
      return { running: true, hasRlbot };
    } catch {
      return { running: false, hasRlbot: false };
    }
  }

  async ensureRunning(): Promise<void> {
    if (await this.isServerListening()) return;

    const { serverExe } = getRlbotPaths();
    if (!fs.existsSync(serverExe)) {
      throw new Error("RLBotServer.exe is not installed yet. Click Setup to auto-download it (~5.6 MB).");
    }

    // Clear any zombie non-listening RLBotServer.exe left over from an earlier crash before spawning fresh
    if (process.platform === "win32") {
      await execFileAsync("taskkill", ["/F", "/IM", "RLBotServer.exe"], {
        windowsHide: true,
        timeout: 3000,
      }).catch(() => {});
    }

    let spawnErr: NodeJS.ErrnoException | null = null;
    const proc = spawn(serverExe, [], {
      cwd: path.dirname(serverExe),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    this.serverProc = proc;
    proc.once("error", (err) => {
      spawnErr = err as NodeJS.ErrnoException;
      if (this.serverProc === proc) {
        this.serverProc = null;
      }
    });
    proc.stdout?.on("data", (d) => this.pushLog(d));
    proc.stderr?.on("data", (d) => this.pushLog(d));
    proc.once("exit", () => {
      if (this.serverProc === proc) {
        this.serverProc = null;
      }
    });

    for (let i = 0; i < 30; i++) {
      if (spawnErr) break;
      if (await this.isServerListening()) return;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (spawnErr) {
      const code = String(spawnErr.code || "UNKNOWN");
      if (code === "UNKNOWN" || code === "EACCES" || code === "EPERM") {
        throw new Error(
          `Windows Security / Smart App Control blocked RLBotServer.exe (${code}). Click the version/debug badge in the top bar -> Diagnostics to inspect & open Windows Security.`
        );
      }
      throw new Error(`Failed to start RLBotServer.exe (${code}): ${spawnErr.message}`);
    }
    const tail = this.recentLogs.slice(-4).join(" | ");
    throw new Error(
      `RLBotServer.exe started but did not open TCP port 23234 in time.${tail ? ` (${tail})` : ""}`
    );
  }

  async sendPackets(
    packets: Buffer[],
    waitForCoreMessageType?: number,
    timeoutMs = 15000
  ): Promise<{ receivedTypes: number[] }> {
    await this.ensureRunning();

    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host: this.host, port: this.port });
      const receivedTypes: number[] = [];
      let rxBuf = Buffer.alloc(0);
      let settled = false;

      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          sock.write(encodeDisconnectSignal());
          sock.end();
        } catch {
          sock.destroy();
        }
        if (err) reject(err);
        else resolve({ receivedTypes });
      };

      const timer = setTimeout(() => {
        if (waitForCoreMessageType !== undefined) {
          finish(new Error(`Timed out waiting for RLBotServer packet type ${waitForCoreMessageType}`));
        } else {
          finish();
        }
      }, timeoutMs);

      sock.once("error", (err) => finish(err));

      sock.once("connect", () => {
        for (const pkt of packets) {
          sock.write(pkt);
        }
        if (waitForCoreMessageType === undefined) {
          setTimeout(() => finish(), 400);
        }
      });

      sock.on("data", (chunk) => {
        rxBuf = Buffer.concat([rxBuf, chunk]);
        while (rxBuf.length >= 2) {
          const msgLen = rxBuf.readUInt16BE(0);
          if (rxBuf.length < 2 + msgLen) break;
          const payload = rxBuf.subarray(2, 2 + msgLen);
          rxBuf = rxBuf.subarray(2 + msgLen);
          try {
            const tag = decodeCoreMessageType(payload);
            receivedTypes.push(tag);
            if (waitForCoreMessageType !== undefined && tag === waitForCoreMessageType) {
              finish();
              return;
            }
          } catch {
            // Ignore malformed frame
          }
        }
      });
    });
  }

  /**
   * Official RLBot v5 flow (matching RLBot/gui/rockethost.go):
   * 1. Writes match.toml with RLBotServer's native No-EAC launcher ("Steam" | "Epic" | "Custom").
   * 2. Connects to RLBotServer (23234), sends StartCommand + ConnectionSettings(agentId="").
   * 3. Waits for CoreMessageTag.FieldInfo (3) — confirming RLBotServer launched Rocket League
   *    WITHOUT EAC, attached to port 23233, and loaded into the game!
   * 4. Optionally runs post-FieldInfo ConsoleCommands (e.g. `start <rhostIpPort>/?Lan?Password=` or `open ...`).
   */
  async launchViaRlbotAndRunCommands(opts: {
    tomlContent: string;
    getCommands?: () => Promise<string[]>;
    waitForFieldInfoTimeoutMs?: number;
    waitForSecondFieldInfoMs?: number;
    /** Ignore cached FieldInfo packets arriving within this window after StartCommand (prevents warm-relaunch race!). */
    ignoreStaleFieldInfoMs?: number;
    /** Settle delay after fresh FieldInfo #1 before sending `open ...?Lan?Listen` so UE3 PlayerController is ready. */
    settleBeforeCommandsMs?: number;
    /** Re-issue commands automatically if secondFieldInfo has not arrived within this interval. */
    retryCommandsAfterMs?: number;
    /** Optional OS UDP port verification (e.g. 7777) proving LAN Listen Server opened cleanly. */
    verifyUdpPortBound?: number;
    onFieldInfo?: () => void;
    onSecondFieldInfo?: () => void;
    /** Internal retry flag to prevent infinite restarts */
    _restartedOnce?: boolean;
  }): Promise<{ matchTomlPath: string; sentCommands: string[]; secondFieldInfoReceived: boolean }> {
    const rlStateBefore = await this.isRocketLeagueRunning();
    // If Rocket League is NOT running with -rlbot but an old RLBotServer is still listening from an earlier
    // session, restart RLBotServer cleanly so it reliably launches Rocket League instead of timing out!
    if (!rlStateBefore.hasRlbot && !opts._restartedOnce && (await this.isServerListening())) {
      await this.restartServer();
    } else {
      await this.ensureRunning();
    }

    const { rlbotRoot } = getRlbotPaths();
    const matchTomlPath = path.join(rlbotRoot, "kickoffhub_active_match.toml");
    fs.mkdirSync(rlbotRoot, { recursive: true });
    fs.writeFileSync(matchTomlPath, opts.tomlContent, "utf8");

    const timeoutMs = opts.waitForFieldInfoTimeoutMs ?? 90_000;
    const ignoreStaleMs = Math.max(0, opts.ignoreStaleFieldInfoMs ?? 0);
    const settleMs = opts.getCommands ? Math.max(0, opts.settleBeforeCommandsMs ?? 650) : 0;
    const retryAfterMs = Math.max(0, opts.retryCommandsAfterMs ?? 0);
    const verifyUdpPort = opts.verifyUdpPortBound ?? 0;

    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host: this.host, port: this.port });
      let rxBuf = Buffer.alloc(0);
      let settled = false;
      let startedAtMs = Date.now();
      let fieldInfoReceived = false;
      let sawStaleFieldInfo = false;
      let waitingForSecondFieldInfo = false;
      let secondTimer: ReturnType<typeof setTimeout> | null = null;
      let staleFallbackTimer: ReturnType<typeof setTimeout> | null = null;
      let settleTimer: ReturnType<typeof setTimeout> | null = null;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      let udpPollTimer: ReturnType<typeof setInterval> | null = null;
      let deliveredCommands: string[] = [];

      const closeAndFinish = (
        err?: Error,
        sentCommands: string[] = [],
        secondFieldInfoReceived = false
      ) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (secondTimer) clearTimeout(secondTimer);
        if (staleFallbackTimer) clearTimeout(staleFallbackTimer);
        if (settleTimer) clearTimeout(settleTimer);
        if (retryTimer) clearTimeout(retryTimer);
        if (udpPollTimer) clearInterval(udpPollTimer);
        try {
          sock.write(encodeDisconnectSignal());
          sock.end();
        } catch {
          sock.destroy();
        }
        if (err) reject(err);
        else resolve({ matchTomlPath, sentCommands, secondFieldInfoReceived });
      };

      const dispatchPostFieldInfoCommands = () => {
        if (settled || fieldInfoReceived) return;
        fieldInfoReceived = true;
        clearTimeout(timer);
        if (staleFallbackTimer) {
          clearTimeout(staleFallbackTimer);
          staleFallbackTimer = null;
        }
        opts.onFieldInfo?.();

        if (!opts.getCommands) {
          setTimeout(() => closeAndFinish(undefined, [], false), 350);
          return;
        }

        const runCommands = () => {
          if (settled) return;
          opts
            .getCommands!()
            .then((commands) => {
              if (settled) return;
              const clean = commands.map((c) => c.trim()).filter(Boolean);
              deliveredCommands = clean;
              if (clean.length > 0) {
                // Send via DesiredGameState so RLBotServer v5.0.1 flushes MatchCommandQueue immediately!
                sock.write(encodeDesiredGameStateConsoleCommands(clean));
              }
              if (opts.waitForSecondFieldInfoMs && opts.waitForSecondFieldInfoMs > 0) {
                waitingForSecondFieldInfo = true;
                const commandsSentAt = Date.now();
                let retriedOnce = false;

                if (retryAfterMs > 0 && clean.length > 0) {
                  retryTimer = setTimeout(() => {
                    if (settled || !waitingForSecondFieldInfo || retriedOnce) return;
                    retriedOnce = true;
                    try {
                      sock.write(encodeDesiredGameStateConsoleCommands(clean));
                    } catch {
                      // ignore write error on retry
                    }
                  }, retryAfterMs);
                }

                if (verifyUdpPort > 0) {
                  udpPollTimer = setInterval(() => {
                    if (settled || !waitingForSecondFieldInfo) return;
                    if (Date.now() - commandsSentAt < 2500) return;
                    isLocalUdpPortBound(verifyUdpPort)
                      .then((bound) => {
                        if (bound && !settled && waitingForSecondFieldInfo) {
                          waitingForSecondFieldInfo = false;
                          opts.onSecondFieldInfo?.();
                          setTimeout(() => closeAndFinish(undefined, clean, true), 450);
                        }
                      })
                      .catch(() => {});
                  }, 1800);
                }

                secondTimer = setTimeout(async () => {
                  if (settled) return;
                  let boundNow = false;
                  if (verifyUdpPort > 0) {
                    boundNow = await isLocalUdpPortBound(verifyUdpPort).catch(() => false);
                  }
                  waitingForSecondFieldInfo = false;
                  if (boundNow) {
                    opts.onSecondFieldInfo?.();
                    closeAndFinish(undefined, clean, true);
                  } else {
                    closeAndFinish(undefined, clean, false);
                  }
                }, opts.waitForSecondFieldInfoMs);
              } else {
                setTimeout(() => closeAndFinish(undefined, clean, false), 500);
              }
            })
            .catch((cmdErr) => {
              try {
                sock.write(encodeStopCommand(false));
              } catch {
                // ignore
              }
              setTimeout(
                () =>
                  closeAndFinish(
                    cmdErr instanceof Error ? cmdErr : new Error(String(cmdErr))
                  ),
                300
              );
            });
        };

        if (settleMs > 0) {
          settleTimer = setTimeout(runCommands, settleMs);
        } else {
          runCommands();
        }
      };

      const firstAttemptTimeoutMs =
        !opts._restartedOnce && timeoutMs >= 45_000 ? Math.min(42_000, timeoutMs) : timeoutMs;
      const timer = setTimeout(async () => {
        if (!opts._restartedOnce && !fieldInfoReceived && !settled && timeoutMs >= 45_000) {
          const rlNow = await this.isRocketLeagueRunning().catch(() => ({ running: false, hasRlbot: false }));
          if (!rlNow.hasRlbot && !settled) {
            settled = true;
            if (secondTimer) clearTimeout(secondTimer);
            if (staleFallbackTimer) clearTimeout(staleFallbackTimer);
            if (settleTimer) clearTimeout(settleTimer);
            if (retryTimer) clearTimeout(retryTimer);
            if (udpPollTimer) clearInterval(udpPollTimer);
            try {
              sock.write(encodeDisconnectSignal());
              sock.end();
            } catch {
              sock.destroy();
            }
            try {
              await this.restartServer();
              const retryRes = await this.launchViaRlbotAndRunCommands({
                ...opts,
                waitForFieldInfoTimeoutMs: 65_000,
                _restartedOnce: true,
              });
              resolve(retryRes);
            } catch (retryErr) {
              reject(retryErr instanceof Error ? retryErr : new Error(String(retryErr)));
            }
            return;
          }
        }
        const tail = this.recentLogs.slice(-3).join(" | ");
        closeAndFinish(
          new Error(
            `Timed out waiting for Rocket League to connect to RLBotServer (ensure Steam or Epic Games is installed & signed in).${
              tail ? ` RLBot log: ${tail}` : ""
            }`
          )
        );
      }, firstAttemptTimeoutMs);

      sock.once("error", (err) => closeAndFinish(err));

      sock.once("close", async () => {
        if (!settled && !fieldInfoReceived) {
          const tail = this.recentLogs.slice(-3).join(" | ");
          closeAndFinish(
            new Error(
              `RLBotServer closed the connection before Rocket League became ready.${
                tail ? ` RLBot log: ${tail}` : ""
              }`
            )
          );
        } else if (!settled && waitingForSecondFieldInfo) {
          const boundNow = verifyUdpPort > 0 ? await isLocalUdpPortBound(verifyUdpPort).catch(() => false) : false;
          if (boundNow) {
            waitingForSecondFieldInfo = false;
            opts.onSecondFieldInfo?.();
            closeAndFinish(undefined, deliveredCommands, true);
          } else {
            closeAndFinish(undefined, deliveredCommands, false);
          }
        }
      });

      sock.once("connect", () => {
        startedAtMs = Date.now();
        // Exact order from RLBot/gui/rockethost.go: StartCommand -> ConnectionSettings(agentId="")
        sock.write(encodeStartCommand(matchTomlPath));
        sock.write(encodeConnectionSettings("", false, false, false));
      });

      sock.on("data", (chunk) => {
        rxBuf = Buffer.concat([rxBuf, chunk]);
        while (rxBuf.length >= 2) {
          const msgLen = rxBuf.readUInt16BE(0);
          if (rxBuf.length < 2 + msgLen) break;
          const payload = rxBuf.subarray(2, 2 + msgLen);
          rxBuf = rxBuf.subarray(2 + msgLen);
          let tag = 0;
          try {
            tag = decodeCoreMessageType(payload);
          } catch {
            continue;
          }

          if (tag === CoreMessageTag.FieldInfo && waitingForSecondFieldInfo) {
            waitingForSecondFieldInfo = false;
            opts.onSecondFieldInfo?.();
            setTimeout(() => closeAndFinish(undefined, deliveredCommands, true), 350);
            return;
          }

          if (tag === CoreMessageTag.FieldInfo && !fieldInfoReceived) {
            const elapsedSinceStart = Date.now() - startedAtMs;
            if (ignoreStaleMs > 0 && elapsedSinceStart < ignoreStaleMs && !sawStaleFieldInfo) {
              // Stale cached FieldInfo from previous match! Wait for RL to finish reloading bootstrapToml
              // (with a safe 5s fallback if RL is already live in-arena and skips re-emitting FieldInfo).
              sawStaleFieldInfo = true;
              staleFallbackTimer = setTimeout(() => {
                dispatchPostFieldInfoCommands();
              }, 5000);
              continue;
            }
            dispatchPostFieldInfoCommands();
            return;
          }
        }
      });
    });
  }

  /**
   * Direct fast-path for opening a Private LAN Listen Server when Rocket League is ALREADY running
   * in `-rlbot` mode (`safety.offlineRlbotRunning === true`).
   * Avoids loading a competing dummy bootstrap map & stale-FieldInfo race conditions!
   * Retries at 5s and 11s and verifies BOTH fresh FieldInfo AND OS UDP port 7777 binding.
   */
  async openLanServerDirectly(opts: {
    lanCommand: string;
    timeoutMs?: number;
    verifyUdpPort?: number;
    onReady?: () => void;
  }): Promise<boolean> {
    await this.ensureRunning();
    const cmd = opts.lanCommand.trim();
    if (!cmd) return false;
    const timeoutMs = opts.timeoutMs ?? 16_000;
    const verifyUdpPort = opts.verifyUdpPort ?? 7777;

    return new Promise((resolve) => {
      const sock = net.createConnection({ host: this.host, port: this.port });
      let rxBuf = Buffer.alloc(0);
      let settled = false;
      const startedAt = Date.now();
      let retry1: ReturnType<typeof setTimeout> | null = null;
      let retry2: ReturnType<typeof setTimeout> | null = null;
      let udpPoll: ReturnType<typeof setInterval> | null = null;

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (retry1) clearTimeout(retry1);
        if (retry2) clearTimeout(retry2);
        if (udpPoll) clearInterval(udpPoll);
        try {
          sock.write(encodeDisconnectSignal());
          sock.end();
        } catch {
          sock.destroy();
        }
        if (ok) opts.onReady?.();
        resolve(ok);
      };

      const sendOpen = () => {
        if (settled) return;
        try {
          sock.write(encodeDesiredGameStateConsoleCommands([cmd]));
        } catch {
          // ignore
        }
      };

      const timer = setTimeout(async () => {
        const bound = verifyUdpPort > 0 ? await isLocalUdpPortBound(verifyUdpPort).catch(() => false) : false;
        finish(bound);
      }, timeoutMs);

      sock.once("error", () => finish(false));
      sock.once("close", async () => {
        if (settled) return;
        const bound = verifyUdpPort > 0 ? await isLocalUdpPortBound(verifyUdpPort).catch(() => false) : false;
        finish(bound);
      });

      sock.once("connect", () => {
        sock.write(encodeConnectionSettings("", false, false, false));
        // Small 200ms beat so any cached FieldInfo from RLBotServer arrives BEFORE we send `open`
        setTimeout(() => {
          sendOpen();
          retry1 = setTimeout(() => sendOpen(), 5000);
          retry2 = setTimeout(() => sendOpen(), 10500);
          if (verifyUdpPort > 0) {
            udpPoll = setInterval(() => {
              if (settled || Date.now() - startedAt < 2400) return;
              isLocalUdpPortBound(verifyUdpPort)
                .then((bound) => {
                  if (bound && !settled) finish(true);
                })
                .catch(() => {});
            }, 1500);
          }
        }, 200);
      });

      sock.on("data", (chunk) => {
        if (settled) return;
        rxBuf = Buffer.concat([rxBuf, chunk]);
        while (rxBuf.length >= 2) {
          const msgLen = rxBuf.readUInt16BE(0);
          if (rxBuf.length < 2 + msgLen) break;
          const payload = rxBuf.subarray(2, 2 + msgLen);
          rxBuf = rxBuf.subarray(2 + msgLen);
          let tag = 0;
          try {
            tag = decodeCoreMessageType(payload);
          } catch {
            continue;
          }
          // Any FieldInfo arriving >= 600ms after we started is the FRESH LAN Listen Server map load!
          if (tag === CoreMessageTag.FieldInfo && Date.now() - startedAt >= 600) {
            setTimeout(() => finish(true), 350);
            return;
          }
        }
      });
    });
  }

  async sendConsoleCommands(commands: string[]): Promise<void> {
    const clean = commands.map((c) => c.trim()).filter(Boolean);
    if (clean.length === 0) return;
    const packets: Buffer[] = [
      encodeConnectionSettings("", false, false, false),
      encodeDesiredGameStateConsoleCommands(clean),
    ];
    await this.sendPackets(packets, undefined, 4000);
  }

  /**
   * Sends a LAN join command (`open 127.0.0.1:<port>?Lan...`) to Rocket League via RLBotServer
   * while IGNORING the stale cached FieldInfo that RLBotServer immediately echoes on ConnectionSettings (~2ms!).
   * Waits up to `timeoutMs` (default 14s) for BOTH/EITHER:
   * - A genuinely FRESH FieldInfo arriving >= 450ms after `joinCommand` was sent, AND/OR
   * - `isTunnelFlowing()` returning true (live 60Hz UE3 packets arriving from Host!).
   * Never aborts an in-flight UE3 LAN connection prematurely on a 2ms cached FieldInfo!
   */
  async sendJoinCommandAndWait(opts: {
    joinCommand: string;
    timeoutMs?: number;
    isTunnelFlowing?: () => boolean;
  }): Promise<{ fieldLoaded: boolean; tunnelFlowing: boolean }> {
    const cmd = opts.joinCommand.trim();
    if (!cmd) return { fieldLoaded: false, tunnelFlowing: false };
    const timeoutMs = opts.timeoutMs ?? 14_000;

    return new Promise((resolve) => {
      const sock = net.createConnection({ host: this.host, port: this.port });
      let rxBuf = Buffer.alloc(0);
      let settled = false;
      let sentAt = 0;
      let fieldLoaded = false;
      let flowSuccessTicks = 0;
      let pollTimer: ReturnType<typeof setInterval> | null = null;

      const finish = (fl: boolean, tf: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (pollTimer) clearInterval(pollTimer);
        try {
          sock.write(encodeDisconnectSignal());
          sock.end();
        } catch {
          sock.destroy();
        }
        resolve({ fieldLoaded: fl, tunnelFlowing: tf });
      };

      const timer = setTimeout(() => {
        const tf = Boolean(opts.isTunnelFlowing?.());
        finish(fieldLoaded, tf);
      }, timeoutMs);

      sock.once("error", () => finish(false, Boolean(opts.isTunnelFlowing?.())));
      sock.once("close", () => {
        if (!settled) {
          finish(fieldLoaded, Boolean(opts.isTunnelFlowing?.()));
        }
      });

      sock.once("connect", () => {
        // Step 1: Connect and let RLBotServer flush any cached stale FieldInfo (~2ms) BEFORE we send `open`!
        sock.write(encodeConnectionSettings("", false, false, false));
        setTimeout(() => {
          if (settled) return;
          sentAt = Date.now();
          try {
            sock.write(encodeDesiredGameStateConsoleCommands([cmd]));
          } catch {
            finish(false, false);
            return;
          }
          // Poll live tunnel replication stream every 350ms so we finish immediately once connected!
          pollTimer = setInterval(() => {
            if (settled) return;
            const flowing = Boolean(opts.isTunnelFlowing?.());
            if (flowing) {
              flowSuccessTicks += 1;
              // Either fresh FieldInfo + live tunnel flow, OR sustained flow for 1.05s (3 ticks) confirms connection!
              if (fieldLoaded || flowSuccessTicks >= 3) {
                finish(true, true);
              }
            } else {
              flowSuccessTicks = 0;
            }
          }, 350);
        }, 250);
      });

      sock.on("data", (chunk) => {
        if (settled) return;
        rxBuf = Buffer.concat([rxBuf, chunk]);
        while (rxBuf.length >= 2) {
          const msgLen = rxBuf.readUInt16BE(0);
          if (rxBuf.length < 2 + msgLen) break;
          const payload = rxBuf.subarray(2, 2 + msgLen);
          rxBuf = rxBuf.subarray(2 + msgLen);
          let tag = 0;
          try {
            tag = decodeCoreMessageType(payload);
          } catch {
            continue;
          }
          // ONLY accept FieldInfo arriving >= 450ms AFTER `joinCommand` was actually sent (never the 2ms cached one!)
          if (tag === CoreMessageTag.FieldInfo && sentAt > 0 && Date.now() - sentAt >= 450) {
            fieldLoaded = true;
            if (!opts.isTunnelFlowing) {
              finish(true, false);
              return;
            }
            if (opts.isTunnelFlowing()) {
              finish(true, true);
              return;
            }
          }
        }
      });
    });
  }

  /**
   * Sends console command(s) (e.g. a retry of `open 127.0.0.1:<port>?Lan...`) and waits for
   * Rocket League to emit a fresh `FieldInfo` packet proving a real server/arena transition occurred!
   */
  async sendConsoleCommandsAndWaitForFieldInfo(
    commands: string[],
    timeoutMs = 14_000
  ): Promise<boolean> {
    const clean = commands.map((c) => c.trim()).filter(Boolean);
    if (clean.length === 0) return false;
    const res = await this.sendJoinCommandAndWait({
      joinCommand: clean[0],
      timeoutMs,
    });
    return res.fieldLoaded;
  }

  async startMatchFromToml(tomlContent: string, waitForFieldInfo = false): Promise<string> {
    const { rlbotRoot } = getRlbotPaths();
    const matchTomlPath = path.join(rlbotRoot, "kickoffhub_active_match.toml");
    fs.mkdirSync(rlbotRoot, { recursive: true });
    fs.writeFileSync(matchTomlPath, tomlContent, "utf8");

    await this.sendPackets(
      [
        encodeStartCommand(matchTomlPath),
        encodeConnectionSettings("", false, false, false),
      ],
      waitForFieldInfo ? CoreMessageTag.FieldInfo : undefined,
      waitForFieldInfo ? 90_000 : 6000
    );

    // Lower spawned bot CPU priorities so Rocket League never stutters
    this.deprioritizeBotProcesses().catch(() => {});
    return matchTomlPath;
  }

  async stopMatch(shutdownServer = false): Promise<void> {
    if (!(await this.isServerListening())) return;
    await this.sendPackets([encodeStopCommand(shutdownServer)], undefined, 3000);
  }

  /**
   * Anti-lag CPU scheduling:
   * - Promotes offline RocketLeague.exe to AboveNormal (32768) for rock-solid frame pacing.
   * - Pins local bot worker processes inside %LOCALAPPDATA%\RLBot5\bots to BelowNormal (16384)
   *   so neural-network inference NEVER causes micro-stutters in Rocket League.
   */
  async deprioritizeBotProcesses(): Promise<void> {
    const ps = `
      Get-CimInstance Win32_Process -Filter "Name='RocketLeague.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -like '*-rlbot*' } |
        ForEach-Object { $_.SetPriority(32768) | Out-Null };
      Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
        Where-Object { $_.ExecutablePath -like '*RLBot5\\bots*' } |
        ForEach-Object { $_.SetPriority(16384) | Out-Null }
    `;
    await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
      windowsHide: true,
      timeout: 5000,
    });
  }

  shutdown() {
    if (this.serverProc && !this.serverProc.killed) {
      this.serverProc.kill();
      this.serverProc = null;
    }
  }
}
