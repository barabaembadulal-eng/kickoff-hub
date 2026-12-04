import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type BotVoteVerdict = "fair" | "too_easy" | "too_hard" | "afk_broken";

export interface BotHealthEntry {
  botId: string;
  botEngine: string;
  gamertag: string;
  fairVotes: number;
  tooEasyVotes: number;
  tooHardVotes: number;
  afkVotes: number;
  autoAfkDetections: number;
  brokenModes: Array<"1v1" | "2v2" | "3v3">;
  ratingSum: number;
  ratingCount: number;
  updatedAt: number;
}

export interface BotHealthStore {
  bots: Record<string, BotHealthEntry>;
}

function getBotHealthPath(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const dir = path.join(localAppData, "KickoffHub");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "bot-health.json");
}

function normalizeModeTag(mode: string): "1v1" | "2v2" | "3v3" {
  const m = String(mode || "2v2").toLowerCase();
  if (m === "1v1") return "1v1";
  if (m === "2v2" || m === "2v1" || m === "1v2") return "2v2";
  return "3v3";
}

export function normalizeBotEngineKey(botEngineOrName: string): string {
  return String(botEngineOrName || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

export function loadBotHealthStore(): BotHealthStore {
  const file = getBotHealthPath();
  if (!fs.existsSync(file)) return { bots: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<BotHealthStore>;
    return { bots: parsed.bots && typeof parsed.bots === "object" ? parsed.bots : {} };
  } catch {
    return { bots: {} };
  }
}

export function saveBotHealthStore(store: BotHealthStore): void {
  try {
    fs.writeFileSync(getBotHealthPath(), JSON.stringify(store, null, 2), "utf8");
  } catch {
    // ignore disk errors
  }
}

/**
 * Records a user's post-match vote for a bot OR an automatic telemetry AFK detection.
 * If verdict === "afk_broken" (or autoAfk === true), immediately adds `mode` to `brokenModes`
 * so that bot is NEVER spawned in that mode again!
 */
export function recordBotFeedback(params: {
  botId: string;
  botEngine: string;
  gamertag: string;
  mode: string;
  verdict: BotVoteVerdict;
  stars?: number;
  autoDetected?: boolean;
}): BotHealthStore {
  const store = loadBotHealthStore();
  const key = normalizeBotEngineKey(params.botEngine || params.botId);
  if (!key) return store;

  const modeTag = normalizeModeTag(params.mode);
  const existing: BotHealthEntry = store.bots[key] || {
    botId: params.botId,
    botEngine: params.botEngine,
    gamertag: params.gamertag,
    fairVotes: 0,
    tooEasyVotes: 0,
    tooHardVotes: 0,
    afkVotes: 0,
    autoAfkDetections: 0,
    brokenModes: [],
    ratingSum: 0,
    ratingCount: 0,
    updatedAt: Date.now(),
  };

  if (params.autoDetected) {
    existing.autoAfkDetections += 1;
    if (!existing.brokenModes.includes(modeTag)) {
      existing.brokenModes.push(modeTag);
    }
  } else {
    if (params.verdict === "fair") {
      existing.fairVotes += 1;
      existing.brokenModes = existing.brokenModes.filter((m) => m !== modeTag);
    } else if (params.verdict === "too_easy") {
      existing.tooEasyVotes += 1;
    } else if (params.verdict === "too_hard") {
      existing.tooHardVotes += 1;
    } else if (params.verdict === "afk_broken") {
      existing.afkVotes += 1;
      if (!existing.brokenModes.includes(modeTag)) {
        existing.brokenModes.push(modeTag);
      }
    }
    const stars = Math.max(
      1,
      Math.min(
        5,
        Math.round(
          params.stars ??
            (params.verdict === "fair"
              ? 5
              : params.verdict === "too_easy" || params.verdict === "too_hard"
                ? 3
                : 1)
        )
      )
    );
    existing.ratingSum += stars;
    existing.ratingCount += 1;
  }

  existing.updatedAt = Date.now();
  store.bots[key] = existing;
  saveBotHealthStore(store);
  return store;
}

/**
 * Returns a lookup map of normalized bot engine keys -> modes where that bot is broken/AFK.
 */
export function getBrokenBotModesMap(): Record<string, Array<"1v1" | "2v2" | "3v3">> {
  const store = loadBotHealthStore();
  const out: Record<string, Array<"1v1" | "2v2" | "3v3">> = {};
  for (const [k, entry] of Object.entries(store.bots)) {
    if (entry.brokenModes && entry.brokenModes.length > 0) {
      out[k] = [...entry.brokenModes];
    }
  }
  return out;
}
