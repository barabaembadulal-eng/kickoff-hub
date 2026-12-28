import { DurableObject } from "cloudflare:workers";

const CURRENT_SEASON_EPOCH = 2;

const AVATAR_PALETTE = [
  "#38BDF8",
  "#A855F7",
  "#22C55E",
  "#F59E0B",
  "#F43F5E",
  "#14B8A6",
  "#818CF8",
];

function randomInt(min, maxExclusive) {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return min + (arr[0] % (maxExclusive - min));
}

async function hashSyncPin(pin, salt) {
  const clean = String(pin || "").trim();
  if (!clean) return "";
  const data = new TextEncoder().encode(`kickoff-pin-v1:${salt}:${clean}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizePlatform(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "steam" || s === "epic") return s;
  return "";
}

function parseModeSizesWorker(raw) {
  const m = /^([1-4])v([1-4])$/.exec(normalizeMode(raw, "2v2"));
  return { blueSize: m ? Number(m[1]) : 2, orangeSize: m ? Number(m[2]) : 2 };
}

function generateFriendCode(displayName, existingCodes) {
  const clean =
    String(displayName || "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(0, 10) || "PLAYER";
  for (let i = 0; i < 60; i++) {
    const code = `${clean}#${randomInt(1000, 9999)}`;
    if (!existingCodes.has(code)) return code;
  }
  return `${clean}#${randomInt(10000, 99999)}`;
}

function generateInviteCode(existing) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 60; attempt++) {
    let p1 = "";
    let p2 = "";
    for (let i = 0; i < 4; i++) {
      p1 += chars[randomInt(0, chars.length)];
      p2 += chars[randomInt(0, chars.length)];
    }
    const code = `KICK-${p1}-${p2}`;
    if (!existing.has(code)) return code;
  }
  return `KICK-${randomInt(1000, 9999)}-${randomInt(1000, 9999)}`;
}

function normalizeMode(raw, fallback = "3v3") {
  const s = String(raw || "").trim().toLowerCase();
  return /^[1-4]v[1-4]$/.test(s) ? s : fallback;
}

function parseBlueSlots(mode) {
  const m = /^([1-4])v([1-4])$/.exec(normalizeMode(mode, "3v3"));
  return m ? Number(m[1]) : 3;
}

function tallyVotes(members, hostUserId, tieBreakMode) {
  const votes = members
    .map((m) => ({ userId: m.userId, vote: m.vote }))
    .filter((x) => Boolean(x.vote));

  if (votes.length === 0) {
    return {
      mode: "3v3",
      difficulty: "medium",
      hardSubTier: "ssl",
      arena: "Stadium_P",
      transport: "p2p",
      preferredBot: "",
      wasTieBreak: false,
      modeCounts: { "1v1": 0, "2v2": 0, "3v3": 0 },
      difficultyCounts: { easy: 0, medium: 0, hard: 0 },
    };
  }

  let wasTieBreak = false;

  function pickWinner(extract, fallback) {
    const counts = {};
    for (const entry of votes) {
      const val = extract(entry.vote);
      counts[val] = (counts[val] || 0) + 1;
    }
    const maxCount = Math.max(...Object.values(counts));
    const leaders = Object.entries(counts)
      .filter(([, c]) => c === maxCount)
      .map(([k]) => k);

    if (leaders.length === 1) {
      return { winner: leaders[0], counts };
    }
    wasTieBreak = true;
    if (tieBreakMode === "host") {
      const hostVote = votes.find((v) => v.userId === hostUserId)?.vote;
      if (hostVote && leaders.includes(extract(hostVote))) {
        return { winner: extract(hostVote), counts };
      }
    }
    return { winner: leaders[randomInt(0, leaders.length)] ?? fallback, counts };
  }

  const modeRes = pickWinner((v) => v.mode, "3v3");
  const diffRes = pickWinner((v) => v.difficulty, "medium");
  const subRes = pickWinner((v) => v.hardSubTier, "ssl");
  const arenaRes = pickWinner((v) => v.arena, "Stadium_P");
  const transportRes = pickWinner((v) => v.transport, "p2p");
  const botRes = pickWinner((v) => v.preferredBot || "", "");

  return {
    mode: modeRes.winner,
    difficulty: diffRes.winner,
    hardSubTier: subRes.winner,
    arena: arenaRes.winner,
    transport: transportRes.winner,
    preferredBot: botRes.winner || "",
    wasTieBreak,
    modeCounts: {
      "1v1": modeRes.counts["1v1"] || 0,
      "2v2": modeRes.counts["2v2"] || 0,
      "3v3": modeRes.counts["3v3"] || 0,
      ...modeRes.counts,
    },
    difficultyCounts: {
      easy: diffRes.counts["easy"] || 0,
      medium: diffRes.counts["medium"] || 0,
      hard: diffRes.counts["hard"] || 0,
    },
  };
}

const PERSISTENT_BOT_SEED = [
  { botId: "bot:noob_1", gamertag: "whiff_king", botEngine: "NoobBlack", baseMmr: 170, consistency: 38, role: "All-Rounder", color: "#B45309" },
  { botId: "bot:noob_2", gamertag: "OpenNetMiss", botEngine: "NoobBlack Rush", baseMmr: 195, consistency: 40, role: "Striker", color: "#B45309" },
  { botId: "bot:noob_3", gamertag: "kickoff_loser", botEngine: "NoobBlack Guard", baseMmr: 225, consistency: 41, role: "3rd Man Anchor", color: "#B45309" },
  { botId: "bot:noob_4", gamertag: "PostMagnet", botEngine: "NoobBlack Pass", baseMmr: 255, consistency: 43, role: "Playmaker", color: "#B45309" },
  { botId: "bot:noobblack", gamertag: "boost_starved", botEngine: "TensorBot Lite", baseMmr: 280, consistency: 44, role: "Disruptor", color: "#B45309" },

  { botId: "bot:silver_1", gamertag: "NoBoostNoProb", botEngine: "Kilobyte Silver I", baseMmr: 310, consistency: 46, role: "All-Rounder", color: "#94A3B8" },
  { botId: "bot:silver_2", gamertag: "BallChaserPro", botEngine: "Kilobyte Silver I", baseMmr: 340, consistency: 48, role: "Striker", color: "#94A3B8" },
  { botId: "bot:silver_3", gamertag: "CrossbarHero", botEngine: "Kilobyte Silver II", baseMmr: 375, consistency: 50, role: "Playmaker", color: "#94A3B8" },
  { botId: "bot:silver_7", gamertag: "WallReadRookie", botEngine: "Kilobyte Silver II", baseMmr: 390, consistency: 51, role: "All-Rounder", color: "#94A3B8" },
  { botId: "bot:silver_4", gamertag: "RuleOneAlways", botEngine: "Kilobyte Silver II", baseMmr: 405, consistency: 52, role: "Disruptor", color: "#94A3B8" },
  { botId: "bot:silver_5", gamertag: "WhatASave_xD", botEngine: "Kilobyte Silver III", baseMmr: 440, consistency: 53, role: "3rd Man Anchor", color: "#94A3B8" },
  { botId: "bot:silver_8", gamertag: "CornerClear_EU", botEngine: "Kilobyte Silver III", baseMmr: 452, consistency: 54, role: "3rd Man Anchor", color: "#94A3B8" },
  { botId: "bot:silver_6", gamertag: "CloseOne99", botEngine: "Kilobyte Silver III", baseMmr: 465, consistency: 54, role: "All-Rounder", color: "#94A3B8" },

  { botId: "bot:gold_1", gamertag: "MustyFlick99", botEngine: "TensorBot Gold", baseMmr: 490, consistency: 56, role: "Striker", color: "#EAB308" },
  { botId: "bot:gold_9", gamertag: "BoostPadBandit", botEngine: "Kilobyte Gold I", baseMmr: 505, consistency: 57, role: "Disruptor", color: "#EAB308" },
  { botId: "bot:gold_2", gamertag: "BackpostOnly", botEngine: "Kilobyte Gold I", baseMmr: 515, consistency: 58, role: "3rd Man Anchor", color: "#EAB308" },
  { botId: "bot:gold_10", gamertag: "AerialAttempt7", botEngine: "Kilobyte Gold I", baseMmr: 532, consistency: 58, role: "Striker", color: "#EAB308" },
  { botId: "bot:gold_3", gamertag: "HalfFlipHero", botEngine: "Kilobyte Gold II", baseMmr: 545, consistency: 59, role: "Playmaker", color: "#EAB308" },
  { botId: "bot:gold_11", gamertag: "MidfieldWall", botEngine: "Kilobyte Gold II", baseMmr: 560, consistency: 60, role: "All-Rounder", color: "#EAB308" },
  { botId: "bot:gold_4", gamertag: "DemoChaser42", botEngine: "Beast Gold", baseMmr: 565, consistency: 60, role: "Disruptor", color: "#EAB308" },
  { botId: "bot:gold_12", gamertag: "FarPostAnchor", botEngine: "Kilobyte Gold II", baseMmr: 580, consistency: 61, role: "3rd Man Anchor", color: "#EAB308" },
  { botId: "bot:gold_5", gamertag: "NordicOctane", botEngine: "Kilobyte Gold II", baseMmr: 590, consistency: 61, role: "All-Rounder", color: "#EAB308" },
  { botId: "bot:gold_13", gamertag: "FlickAndPray", botEngine: "Kilobyte Gold III", baseMmr: 605, consistency: 62, role: "Striker", color: "#EAB308" },
  { botId: "bot:gold_6", gamertag: "RotateBackpost", botEngine: "Kilobyte Gold III", baseMmr: 615, consistency: 62, role: "3rd Man Anchor", color: "#EAB308" },
  { botId: "bot:gold_14", gamertag: "FakeChallenge8", botEngine: "Kilobyte Gold III", baseMmr: 628, consistency: 63, role: "Playmaker", color: "#EAB308" },
  { botId: "bot:gold_7", gamertag: "ShadowDefend", botEngine: "TensorBot Press", baseMmr: 635, consistency: 63, role: "Playmaker", color: "#EAB308" },
  { botId: "bot:gold_15", gamertag: "SweeperKeeper", botEngine: "Kilobyte Gold III", baseMmr: 646, consistency: 64, role: "All-Rounder", color: "#EAB308" },
  { botId: "bot:gold_8", gamertag: "Calculated07", botEngine: "Beast Striker", baseMmr: 650, consistency: 64, role: "Striker", color: "#EAB308" },

  { botId: "bot:plat_1", gamertag: "OctaneMain_EU", botEngine: "Kilobyte Plat I", baseMmr: 675, consistency: 66, role: "All-Rounder", color: "#06B6D4" },
  { botId: "bot:plat_4", gamertag: "FastAerial_SE", botEngine: "Kilobyte Plat I", baseMmr: 690, consistency: 67, role: "Striker", color: "#06B6D4" },
  { botId: "bot:plat_2", gamertag: "PassPlayPlease", botEngine: "Kilobyte Plat I", baseMmr: 700, consistency: 68, role: "Playmaker", color: "#06B6D4" },
  { botId: "bot:tensorbot", gamertag: "plat_mechanics", botEngine: "Kilobyte Plat II", baseMmr: 725, consistency: 69, role: "Striker", color: "#06B6D4" },
  { botId: "bot:plat_5", gamertag: "BackboardRead", botEngine: "Kilobyte Plat II", baseMmr: 745, consistency: 70, role: "3rd Man Anchor", color: "#06B6D4" },
  { botId: "bot:beast", gamertag: "faking_u", botEngine: "Beast", baseMmr: 760, consistency: 71, role: "Disruptor", color: "#06B6D4" },
  { botId: "bot:plat_6", gamertag: "ShadowMaster77", botEngine: "Kilobyte Plat II", baseMmr: 785, consistency: 71, role: "All-Rounder", color: "#06B6D4" },
  { botId: "bot:kira", gamertag: "SpeedflipPro", botEngine: "Kira", baseMmr: 795, consistency: 72, role: "Striker", color: "#06B6D4" },
  { botId: "bot:plat_7", gamertag: "WaveDashKing", botEngine: "Kilobyte Plat III", baseMmr: 810, consistency: 72, role: "Playmaker", color: "#06B6D4" },
  { botId: "bot:plat_3", gamertag: "3rdManLife", botEngine: "Kilobyte Plat III", baseMmr: 820, consistency: 73, role: "3rd Man Anchor", color: "#06B6D4" },

  { botId: "bot:element", gamertag: "diamond_brain", botEngine: "Element", baseMmr: 865, consistency: 74, role: "All-Rounder", color: "#3B82F6" },
  { botId: "bot:phoenix", gamertag: "DoubleTapDan", botEngine: "Kilobyte Diamond I", baseMmr: 910, consistency: 76, role: "Playmaker", color: "#3B82F6" },
  { botId: "bot:diamond_7", gamertag: "CeilingPinch9", botEngine: "Kilobyte Diamond II", baseMmr: 932, consistency: 76, role: "Disruptor", color: "#3B82F6" },
  { botId: "bot:reliefbot", gamertag: "ColdFlicks", botEngine: "Kilobyte Diamond II", baseMmr: 950, consistency: 77, role: "Striker", color: "#3B82F6" },
  { botId: "bot:diamond_anchor", gamertag: "SquishySave", botEngine: "Element Anchor", baseMmr: 985, consistency: 78, role: "3rd Man Anchor", color: "#3B82F6" },
  { botId: "bot:diamond_striker", gamertag: "PinchMaster_SE", botEngine: "Kilobyte Diamond III", baseMmr: 1020, consistency: 79, role: "Striker", color: "#3B82F6" },
  { botId: "bot:diamond_playmaker", gamertag: "ScandinaviaRL", botEngine: "Ducky Diamond III", baseMmr: 1055, consistency: 80, role: "Playmaker", color: "#3B82F6" },

  { botId: "bot:kilobyte", gamertag: "champtears", botEngine: "Kilobyte", baseMmr: 1120, consistency: 82, role: "3rd Man Anchor", color: "#A855F7" },
  { botId: "bot:necto", gamertag: "KuxirPinch", botEngine: "Necto", baseMmr: 1190, consistency: 84, role: "All-Rounder", color: "#A855F7" },
  { botId: "bot:ducky", gamertag: "FlipResetAndy", botEngine: "Ducky", baseMmr: 1255, consistency: 85, role: "Striker", color: "#A855F7" },
  { botId: "bot:willo", gamertag: "AirDribbleGod", botEngine: "Willo 24k", baseMmr: 1315, consistency: 86, role: "Playmaker", color: "#A855F7" },
  { botId: "bot:champ_disruptor", gamertag: "TTV_WaveDash", botEngine: "Necto Press", baseMmr: 1365, consistency: 87, role: "Disruptor", color: "#A855F7" },
  { botId: "bot:champ_anchor", gamertag: "BreeziBoy", botEngine: "Kilobyte Guard", baseMmr: 1410, consistency: 88, role: "3rd Man Anchor", color: "#A855F7" },

  { botId: "bot:wisp", gamertag: "gc_peaker", botEngine: "Wisp", baseMmr: 1475, consistency: 89, role: "Playmaker", color: "#EF4444" },
  { botId: "bot:nexto", gamertag: "zenlover123", botEngine: "Nexto", baseMmr: 1545, consistency: 90, role: "Mechanical Carry", color: "#EF4444" },
  { botId: "bot:megabyte", gamertag: "FennecDiff", botEngine: "Megabyte", baseMmr: 1610, consistency: 91, role: "Striker", color: "#EF4444" },
  { botId: "bot:rain", gamertag: "CeilingShotz", botEngine: "Rain", baseMmr: 1675, consistency: 92, role: "All-Rounder", color: "#EF4444" },
  { botId: "bot:chadgpt", gamertag: "OvertimeKing", botEngine: "ChadGPT", baseMmr: 1740, consistency: 93, role: "Playmaker", color: "#EF4444" },
  { botId: "bot:dice", gamertag: "ZeroSecondGoal", botEngine: "Dice", baseMmr: 1805, consistency: 94, role: "3rd Man Anchor", color: "#EF4444" },
  { botId: "bot:gc_striker", gamertag: "vortex_rl", botEngine: "Nexto Rush", baseMmr: 1840, consistency: 94, role: "Disruptor", color: "#EF4444" },

  { botId: "bot:chronos", gamertag: "vatira_jr", botEngine: "Chronos", baseMmr: 1895, consistency: 95, role: "Mechanical Carry", color: "#F8FAFC" },
  { botId: "bot:galactus", gamertag: "m0nkey_m00n_fan", botEngine: "Galactus", baseMmr: 1950, consistency: 95, role: "All-Rounder", color: "#F8FAFC" },
  { botId: "bot:questionmark", gamertag: "nx_kairo", botEngine: "QuestionMark", baseMmr: 2005, consistency: 96, role: "Disruptor", color: "#F8FAFC" },
  { botId: "bot:ripple", gamertag: "ssl_dreamer", botEngine: "Ripple", baseMmr: 2060, consistency: 96, role: "Playmaker", color: "#F8FAFC" },
  { botId: "bot:fury", gamertag: "firstkiller_1s", botEngine: "Fury", baseMmr: 2115, consistency: 97, role: "Striker", color: "#F8FAFC" },
  { botId: "bot:seer", gamertag: "dralii_flick", botEngine: "Seer", baseMmr: 2165, consistency: 97, role: "Mechanical Carry", color: "#F8FAFC" },
  { botId: "bot:lebot", gamertag: "rw9_defense", botEngine: "LeBot", baseMmr: 2220, consistency: 98, role: "3rd Man Anchor", color: "#D9FF3F" },
];

const BOT_SUPPORTED_MODES = {
  "bot:chadgpt": ["3v3"],
  "bot:dice": ["1v1", "2v2"],
  "bot:gold_1": ["1v1"],
  "bot:gold_4": ["1v1"],
  "bot:gold_7": ["1v1"],
  "bot:gold_8": ["1v1"],
  "bot:beast": ["1v1"],
  "bot:kira": ["1v1"],
  "bot:element": ["1v1"],
  "bot:diamond_anchor": ["1v1"],
};

function getWorkerBotSupportedModes(botId, botEngine) {
  if (botId && BOT_SUPPORTED_MODES[botId]) return BOT_SUPPORTED_MODES[botId];
  if (botId && PERSISTENT_BOT_SEED.some((b) => b.botId === botId)) {
    return ["1v1", "2v2", "3v3"];
  }
  const eng = String(botEngine || "").toLowerCase();
  if (eng.includes("chadgpt")) return ["3v3"];
  if (eng.includes("dice")) return ["1v1", "2v2"];
  if (eng.includes("element") || eng.includes("tensor") || eng.includes("beast") || eng.includes("kira")) {
    return ["1v1"];
  }
  return ["1v1", "2v2", "3v3"];
}

function isSmokeTestUserId(userId) {
  const s = String(userId || "").toLowerCase();
  return s.startsWith("smoke-") || s.startsWith("probe-");
}

function formatLiveMatchClock(sec, isOvertime) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = String(s % 60).padStart(2, "0");
  return isOvertime ? `OT +${m}:${r}` : `${m}:${r}`;
}

/**
 * Pure team-packing matchmaker for 1v1, 2v2, and 3v3 real-player matchmaking.
 * - Strictly preserves parties on the same team (never splits squadmates).
 * - Progressively expands MMR tolerance (250 -> 550 -> 1200) based on wait time so friends
 *   queuing the same mode always match cleanly before bot fallback.
 * - Packs solo players together into real human teammates & opponents up to full 2v2 (4 humans) / 3v3 (6 humans)!
 */
function packQuickQueueMatch(entries, teamSize, now, options = {}) {
  if (!Array.isArray(entries) || entries.length < 2) return null;

  // Optional 2v2/3v3 coalescing window: gives 3+ friends clicking Queue within ~3.5s time to land
  // in the SAME server together (with 2 friends on the same team!) instead of popping 1v1 at 0.2s!
  const coalesceMs = Number(options?.coalesceMs || 0);
  if (teamSize >= 2 && coalesceMs > 0) {
    const totalHumans = entries.reduce((sum, e) => sum + (e.memberIds?.length || 1), 0);
    if (totalHumans < teamSize * 2) {
      const oldestWait = Math.max(...entries.map((e) => Math.max(0, now - Number(e.joinedAt || now))));
      if (oldestWait < coalesceMs) return null;
    }
  }

  const sorted = [...entries].sort((a, b) => Number(a.joinedAt || 0) - Number(b.joinedAt || 0));

  for (let i = 0; i < sorted.length; i++) {
    const anchor = sorted[i];
    if (!anchor.memberIds || anchor.memberIds.length === 0 || anchor.memberIds.length > teamSize) continue;

    const anchorWait = Math.max(0, now - Number(anchor.joinedAt || now));
    const compatible = [];
    for (let j = 0; j < sorted.length; j++) {
      if (j === i) continue;
      const cand = sorted[j];
      if (!cand.memberIds || cand.memberIds.length === 0 || cand.memberIds.length > teamSize) continue;
      if (cand.squadId && anchor.squadId && cand.squadId === anchor.squadId) continue;
      if (cand.memberIds.some((id) => anchor.memberIds.includes(id))) continue;

      const candWait = Math.max(0, now - Number(cand.joinedAt || now));
      const longestWait = Math.max(anchorWait, candWait);
      const maxDiff = longestWait >= 7500 ? 2500 : longestWait >= 5000 ? 1200 : longestWait >= 2500 ? 550 : 250;
      if (Math.abs(Number(cand.mmr || 600) - Number(anchor.mmr || 600)) > maxDiff) continue;
      compatible.push(cand);
    }

    if (compatible.length === 0) continue;

    // Shuffle compatible candidates when requested so 3+ friends queuing 3s rotate teammates fairly!
    if (options?.shuffleCandidates && compatible.length >= 2) {
      for (let k = compatible.length - 1; k > 0; k--) {
        const swapIdx =
          typeof randomInt === "function" ? randomInt(0, k + 1) : Math.floor(Math.random() * (k + 1));
        const tmp = compatible[k];
        compatible[k] = compatible[swapIdx];
        compatible[swapIdx] = tmp;
      }
    }

    const blueEntries = [anchor];
    const orangeEntries = [];
    const blueIds = [...anchor.memberIds];
    const orangeIds = [];
    const usedIds = new Set(anchor.memberIds);
    const usedSquads = new Set(anchor.squadId ? [anchor.squadId] : []);

    // Special 2v2 / 3v3 Co-op Same-Team Pairing: when exactly 2 compatible entries queue 2s/3s and
    // allowSameTeamCoop is enabled, team them up TOGETHER on Blue vs MMR-matched Orange bots!
    if (
      teamSize >= 2 &&
      options?.allowSameTeamCoop &&
      compatible.length === 1 &&
      blueIds.length + compatible[0].memberIds.length <= teamSize
    ) {
      const mate = compatible[0];
      blueEntries.push(mate);
      blueIds.push(...mate.memberIds);
      const teamAssignments = {};
      for (const uid of blueIds) teamAssignments[uid] = "blue";
      return {
        hostEntry: anchor,
        primaryOrangeEntry: null,
        primaryTeammateEntry: mate,
        isCoopSameTeam: true,
        consumedQueueUserIds: [anchor.userId, mate.userId],
        blueUserIds: blueIds,
        orangeUserIds: [],
        teamAssignments,
      };
    }

    for (const cand of compatible) {
      if (cand.squadId && usedSquads.has(cand.squadId)) continue;
      if (cand.memberIds.some((id) => usedIds.has(id))) continue;

      // Priority 1: Fill at least one real opponent on Orange first
      if (orangeEntries.length === 0) {
        if (cand.memberIds.length > teamSize) continue;
        orangeEntries.push(cand);
        orangeIds.push(...cand.memberIds);
        cand.memberIds.forEach((id) => usedIds.add(id));
        if (cand.squadId) usedSquads.add(cand.squadId);
        continue;
      }

      // Priority 2 (2v2 & 3v3): Pair additional friends onto Blue first when tied (so 3 friends in 3s
      // become 2 friends together on Blue + 1 friend on Orange!), then balance up to full 2v2 / 3v3!
      const canFitBlue = blueIds.length + cand.memberIds.length <= teamSize;
      const canFitOrange = orangeIds.length + cand.memberIds.length <= teamSize;
      if (!canFitBlue && !canFitOrange) continue;

      if (canFitBlue && (!canFitOrange || blueIds.length <= orangeIds.length)) {
        blueEntries.push(cand);
        blueIds.push(...cand.memberIds);
      } else {
        orangeEntries.push(cand);
        orangeIds.push(...cand.memberIds);
      }
      cand.memberIds.forEach((id) => usedIds.add(id));
      if (cand.squadId) usedSquads.add(cand.squadId);
    }

    if (orangeEntries.length > 0) {
      const teamAssignments = {};
      for (const uid of blueIds) teamAssignments[uid] = "blue";
      for (const uid of orangeIds) teamAssignments[uid] = "orange";
      return {
        hostEntry: anchor,
        primaryOrangeEntry: orangeEntries[0],
        primaryTeammateEntry: blueEntries[1] || null,
        isCoopSameTeam: false,
        consumedQueueUserIds: [...blueEntries, ...orangeEntries].map((e) => e.userId),
        blueUserIds: blueIds,
        orangeUserIds: orangeIds,
        teamAssignments,
      };
    }
  }
  return null;
}

const BACKEND_ARENA_POOL = [
  "Stadium_P",
  "Park_P",
  "EuroStadium_P",
  "UtopiaStadium_Dusk_P",
  "TrainStation_Dawn_P",
  "NeoTokyo_Standard_P",
  "CS_HW_P",
  "Beach_Night_P",
  "CHN_Stadium_P",
  "Farm_Night_P",
];

function resolveBackendArena(requestedArena) {
  const clean = String(requestedArena || "").replace(/[^a-zA-Z0-9_]/g, "");
  if (clean && clean !== "RANDOM_ALL" && clean.endsWith("_P")) {
    return clean;
  }
  return BACKEND_ARENA_POOL[randomInt(0, BACKEND_ARENA_POOL.length)];
}

export class KickoffHubDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.liveMatchPresence = new Map();
    this.activeSpectators = new Map();
    this.relayAuthCache = new Map();
    this.processedBotMatchIds = new Set();
    this.privateServerPool = new Map();
    this.pairCoopToggle = new Map();
    this.serverKeySecret = "";
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS users (
          user_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          friend_code TEXT NOT NULL UNIQUE,
          discord_handle TEXT,
          avatar_color TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS friends (
          user_id TEXT NOT NULL,
          friend_id TEXT NOT NULL,
          PRIMARY KEY (user_id, friend_id)
        );
        CREATE TABLE IF NOT EXISTS friend_requests (
          request_id TEXT PRIMARY KEY,
          from_user_id TEXT NOT NULL,
          to_user_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(from_user_id, to_user_id)
        );
        CREATE TABLE IF NOT EXISTS squads (
          squad_id TEXT PRIMARY KEY,
          invite_code TEXT NOT NULL UNIQUE,
          data_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS leaderboard (
          user_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          friend_code TEXT NOT NULL,
          avatar_color TEXT NOT NULL,
          mmr_1v1 INTEGER NOT NULL DEFAULT 600,
          mmr_2v2 INTEGER NOT NULL DEFAULT 600,
          mmr_3v3 INTEGER NOT NULL DEFAULT 600,
          peak_mmr INTEGER NOT NULL DEFAULT 600,
          wins INTEGER NOT NULL DEFAULT 0,
          losses INTEGER NOT NULL DEFAULT 0,
          tournament_wins INTEGER NOT NULL DEFAULT 0,
          is_bot INTEGER NOT NULL DEFAULT 0,
          bot_engine TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tournaments (
          tournament_id TEXT PRIMARY KEY,
          data_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS accounts (
          account_key TEXT PRIMARY KEY,
          user_id TEXT NOT NULL UNIQUE,
          platform TEXT NOT NULL,
          platform_id TEXT NOT NULL,
          platform_handle TEXT NOT NULL,
          pin_hash TEXT NOT NULL DEFAULT '',
          career_json TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS quick_queue (
          user_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          platform TEXT NOT NULL DEFAULT '',
          platform_handle TEXT NOT NULL DEFAULT '',
          verified INTEGER NOT NULL DEFAULT 0,
          playlist TEXT NOT NULL,
          mode TEXT NOT NULL,
          mmr INTEGER NOT NULL,
          arena TEXT NOT NULL DEFAULT 'RANDOM_ALL',
          squad_id TEXT NOT NULL DEFAULT '',
          member_ids_json TEXT NOT NULL DEFAULT '[]',
          match_format TEXT NOT NULL DEFAULT 'long',
          joined_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS quick_matches (
          match_id TEXT PRIMARY KEY,
          data_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS bot_feedback (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          bot_id TEXT NOT NULL,
          bot_engine TEXT NOT NULL,
          gamertag TEXT NOT NULL,
          mode TEXT NOT NULL,
          verdict TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);

      // Safe schema upgrade for existing Durable Object SQLite tables
      const alterCols = [
        "ALTER TABLE users ADD COLUMN platform TEXT NOT NULL DEFAULT '';",
        "ALTER TABLE users ADD COLUMN platform_id TEXT NOT NULL DEFAULT '';",
        "ALTER TABLE users ADD COLUMN platform_handle TEXT NOT NULL DEFAULT '';",
        "ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN bot_engine TEXT NOT NULL DEFAULT '';",
        "ALTER TABLE leaderboard ADD COLUMN role TEXT NOT NULL DEFAULT 'All-Rounder';",
        "ALTER TABLE leaderboard ADD COLUMN consistency INTEGER NOT NULL DEFAULT 75;",
        "ALTER TABLE leaderboard ADD COLUMN goals INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN assists INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN saves INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN shots INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN recent_matches_json TEXT NOT NULL DEFAULT '[]';",
        "ALTER TABLE leaderboard ADD COLUMN mmr_history_json TEXT NOT NULL DEFAULT '[]';",
        "ALTER TABLE leaderboard ADD COLUMN platform TEXT NOT NULL DEFAULT '';",
        "ALTER TABLE leaderboard ADD COLUMN platform_id TEXT NOT NULL DEFAULT '';",
        "ALTER TABLE leaderboard ADD COLUMN platform_handle TEXT NOT NULL DEFAULT '';",
        "ALTER TABLE leaderboard ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN matches_1v1 INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN matches_2v2 INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE leaderboard ADD COLUMN matches_3v3 INTEGER NOT NULL DEFAULT 0;",
        "ALTER TABLE quick_queue ADD COLUMN match_format TEXT NOT NULL DEFAULT 'long';",
      ];
      for (const sql of alterCols) {
        try {
          this.ctx.storage.sql.exec(sql);
        } catch {}
      }

      // Ensure persistent backend-only secret for deterministic match session keys (survives DO hibernation!)
      const secretRow = this.ctx.storage.sql
        .exec("SELECT value FROM meta WHERE key = 'server_hmac_secret_v1'")
        .toArray()[0];
      if (secretRow?.value && String(secretRow.value).length >= 32) {
        this.serverKeySecret = String(secretRow.value);
      } else {
        const randBytes = new Uint8Array(32);
        crypto.getRandomValues(randBytes);
        const generatedSecret = Array.from(randBytes)
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        this.serverKeySecret = generatedSecret;
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO meta (key, value) VALUES ('server_hmac_secret_v1', ?)",
          generatedSecret
        );
      }

      // One-time v2.0.0 cleanup: remove ONLY stray automated smoke/probe rows from REAL PLAYERS
      // (NEVER touches real users or real match history!) and clear fake 75% consistency on 0-match humans.
      const cleanupV20 = this.ctx.storage.sql
        .exec("SELECT value FROM meta WHERE key = 'cleanup_v2_0'")
        .toArray();
      if (cleanupV20.length === 0) {
        const now = Date.now();
        this.ctx.storage.sql.exec(
          "DELETE FROM leaderboard WHERE is_bot = 0 AND (LOWER(user_id) LIKE 'smoke-%' OR LOWER(user_id) LIKE 'probe-%')"
        );
        this.ctx.storage.sql.exec(
          "DELETE FROM users WHERE LOWER(user_id) LIKE 'smoke-%' OR LOWER(user_id) LIKE 'probe-%'"
        );
        this.ctx.storage.sql.exec(
          "UPDATE leaderboard SET is_bot = 1 WHERE user_id LIKE 'bot:%'"
        );
        this.ctx.storage.sql.exec(
          "UPDATE leaderboard SET consistency = 0 WHERE is_bot = 0 AND wins = 0 AND losses = 0"
        );
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO meta (key, value) VALUES ('cleanup_v2_0', ?)",
          String(now)
        );
      }

      // One-time full clean progress reset for v1.4.0 (clears ALL players & bots for fresh standings!)
      const resetV14 = this.ctx.storage.sql
        .exec("SELECT value FROM meta WHERE key = 'season_reset_v1_4'")
        .toArray();
      if (resetV14.length === 0) {
        const now = Date.now();
        this.ctx.storage.sql.exec("DELETE FROM leaderboard");
        this.ctx.storage.sql.exec("DELETE FROM tournaments");
        this.ctx.storage.sql.exec("DELETE FROM quick_queue");
        this.ctx.storage.sql.exec("DELETE FROM quick_matches");
        this.ctx.storage.sql.exec("UPDATE accounts SET career_json = '', updated_at = ?", now);
        for (const bot of PERSISTENT_BOT_SEED) {
          this.ctx.storage.sql.exec(
            `INSERT OR REPLACE INTO leaderboard
             (user_id, display_name, friend_code, avatar_color, mmr_1v1, mmr_2v2, mmr_3v3, peak_mmr, wins, losses, tournament_wins, is_bot, bot_engine, role, consistency, goals, assists, saves, shots, recent_matches_json, mmr_history_json, platform, platform_id, platform_handle, verified, updated_at)
             VALUES (?, ?, 'AI#BOT', ?, ?, ?, ?, ?, 0, 0, 0, 1, ?, ?, ?, 0, 0, 0, 0, '[]', ?, '', '', '', 0, ?)`,
            bot.botId,
            bot.gamertag,
            bot.color,
            bot.baseMmr,
            bot.baseMmr,
            bot.baseMmr,
            bot.baseMmr,
            bot.botEngine,
            bot.role,
            bot.consistency,
            JSON.stringify([bot.baseMmr]),
            now
          );
        }
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO meta (key, value) VALUES ('leaderboard_bots_v5', ?)",
          String(now)
        );
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO meta (key, value) VALUES ('season_reset_v1_4', ?)",
          String(now)
        );
      }

      // Non-destructive v2.7.0 bot variety expansion: insert the 14 new ALL_MODES bots without touching existing player or bot stats!
      const seedV27 = this.ctx.storage.sql
        .exec("SELECT value FROM meta WHERE key = 'leaderboard_bots_v2_7'")
        .toArray();
      if (seedV27.length === 0) {
        const now = Date.now();
        for (const bot of PERSISTENT_BOT_SEED) {
          this.ctx.storage.sql.exec(
            `INSERT OR IGNORE INTO leaderboard
             (user_id, display_name, friend_code, avatar_color, mmr_1v1, mmr_2v2, mmr_3v3, peak_mmr, wins, losses, tournament_wins, is_bot, bot_engine, role, consistency, goals, assists, saves, shots, recent_matches_json, mmr_history_json, platform, platform_id, platform_handle, verified, updated_at)
             VALUES (?, ?, 'AI#BOT', ?, ?, ?, ?, ?, 0, 0, 0, 1, ?, ?, ?, 0, 0, 0, 0, '[]', ?, '', '', '', 0, ?)`,
            bot.botId,
            bot.gamertag,
            bot.color,
            bot.baseMmr,
            bot.baseMmr,
            bot.baseMmr,
            bot.baseMmr,
            bot.botEngine,
            bot.role,
            bot.consistency,
            JSON.stringify([bot.baseMmr]),
            now
          );
          // Also sync updated Kilobyte engine labels on existing ALL_MODES bots so 2v2/3v3 leaderboards stay 100% accurate
          this.ctx.storage.sql.exec(
            "UPDATE leaderboard SET bot_engine = ? WHERE user_id = ? AND is_bot = 1",
            bot.botEngine,
            bot.botId
          );
        }
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO meta (key, value) VALUES ('leaderboard_bots_v2_7', ?)",
          String(now)
        );
      }
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === "/health" || url.pathname === "/") {
      const poolStats = this.reconcilePrivateServerPool();
      const online = this.getOnlineSocketMap().size;
      const squads = this.loadAllSquads().length;
      return Response.json(
        {
          ok: true,
          version: "3.1.7",
          service: "kickoff-hub-cloudflare-signaling",
          wsPath: "/ws",
          relayPath: "/relay",
          onlineUsers: online,
          privateServersProvisioned: poolStats.totalPrivateServers,
          privateServersStandby: poolStats.standbyPrivateServers,
          privateMatchesLive: poolStats.livePrivateMatches,
          activeSquads: squads,
          ts: Date.now(),
        },
        { headers: cors }
      );
    }

    if (url.pathname === "/leaderboard" && request.method === "GET") {
      const entries = this.getLeaderboard();
      return Response.json(
        {
          ok: true,
          total: entries.length,
          players: entries.filter((e) => !e.isBot).length,
          bots: entries.filter((e) => e.isBot).length,
          entries,
        },
        { headers: cors }
      );
    }

    if (url.pathname === "/ws") {
      const upgrade = request.headers.get("Upgrade");
      if (!upgrade || upgrade.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426, headers: cors });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ kind: "ui", userId: null });
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/relay") {
      const upgrade = request.headers.get("Upgrade");
      if (!upgrade || upgrade.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426, headers: cors });
      }
      const relayUserId = String(url.searchParams.get("userId") || "").trim().slice(0, 64);
      const relayRoom = String(url.searchParams.get("room") || "").trim().slice(0, 64);
      if (!relayUserId) {
        return Response.json({ error: "Missing userId" }, { status: 400, headers: cors });
      }
      // Replace any stale relay socket for the same userId cleanly
      for (const existing of this.ctx.getWebSockets()) {
        try {
          const att = existing.deserializeAttachment();
          if (att?.kind === "relay" && att.userId === relayUserId) {
            existing.close(1000, "Replaced by newer relay socket");
          }
        } catch {}
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ kind: "relay", userId: relayUserId, room: relayRoom || null });
      return new Response(null, { status: 101, webSocket: client });
    }

    return Response.json({ error: "Not found" }, { status: 404, headers: cors });
  }

  sendJson(ws, payload) {
    if (!ws) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Socket already closed
    }
  }

  getOnlineSocketMap() {
    const map = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      try {
        const att = ws.deserializeAttachment();
        if (att && att.userId && att.kind !== "relay") {
          map.set(att.userId, ws);
        }
      } catch {
        // Ignore stale attachment
      }
    }
    return map;
  }

  getRelaySocketMap() {
    const map = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      try {
        if (ws.readyState !== 1) continue;
        const att = ws.deserializeAttachment();
        if (att && att.kind === "relay" && att.userId) {
          map.set(att.userId, { ws, room: att.room || null });
        }
      } catch {
        // Ignore stale attachment
      }
    }
    return map;
  }

  /**
   * 15-second in-memory peer authorization cache so 60Hz multiplayer packet relay
   * NEVER executes 360 SQLite SELECT queries/sec inside the Durable Object!
   */
  isPeerRelayAuthorized(userA, userB) {
    if (!userA || !userB || userA === userB) return false;
    const now = Date.now();
    const cacheKey = `${userA}|${userB}`;
    const cached = this.relayAuthCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.allowed;
    }
    const mySquad = this.findSquadByUser(userA);
    const allowed = Boolean(
      (mySquad && mySquad.members.some((m) => m.userId === userB)) ||
        this.areTournamentOpponents(userA, userB) ||
        this.areQuickMatchPeers(userA, userB) ||
        this.areSpectatePeers(userA, userB)
    );
    const ttlMs = allowed ? 15_000 : 1500;
    this.relayAuthCache.set(cacheKey, { allowed, expiresAt: now + ttlMs });
    if (allowed) {
      this.relayAuthCache.set(`${userB}|${userA}`, { allowed: true, expiresAt: now + ttlMs });
    }
    if (this.relayAuthCache.size > 500) {
      for (const [k, v] of this.relayAuthCache.entries()) {
        if (v.expiresAt <= now) this.relayAuthCache.delete(k);
      }
    }
    return allowed;
  }

  getUser(userId) {
    const rows = this.ctx.storage.sql
      .exec(
        "SELECT user_id, display_name, friend_code, discord_handle, avatar_color, platform, platform_id, platform_handle, verified FROM users WHERE user_id = ?",
        userId
      )
      .toArray();
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      userId: r.user_id,
      displayName: r.display_name,
      friendCode: r.friend_code,
      discordHandle: r.discord_handle || undefined,
      avatarColor: r.avatar_color,
      platform: normalizePlatform(r.platform) || undefined,
      platformId: r.platform_id || undefined,
      platformHandle: r.platform_handle || undefined,
      verified: Boolean(r.verified),
    };
  }

  getUserByFriendCode(code) {
    const rows = this.ctx.storage.sql
      .exec(
        "SELECT user_id, display_name, friend_code, discord_handle, avatar_color, platform, platform_id, platform_handle, verified FROM users WHERE UPPER(friend_code) = ?",
        code.toUpperCase()
      )
      .toArray();
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      userId: r.user_id,
      displayName: r.display_name,
      friendCode: r.friend_code,
      discordHandle: r.discord_handle || undefined,
      avatarColor: r.avatar_color,
      platform: normalizePlatform(r.platform) || undefined,
      platformId: r.platform_id || undefined,
      platformHandle: r.platform_handle || undefined,
      verified: Boolean(r.verified),
    };
  }

  getFriendIds(userId) {
    return this.ctx.storage.sql
      .exec("SELECT friend_id FROM friends WHERE user_id = ?", userId)
      .toArray()
      .map((r) => r.friend_id);
  }

  getFriendRequestsFor(userId) {
    const incomingRows = this.ctx.storage.sql
      .exec(
        "SELECT request_id, from_user_id, created_at FROM friend_requests WHERE to_user_id = ? ORDER BY created_at DESC",
        userId
      )
      .toArray();
    const outgoingRows = this.ctx.storage.sql
      .exec(
        "SELECT request_id, to_user_id, created_at FROM friend_requests WHERE from_user_id = ? ORDER BY created_at DESC",
        userId
      )
      .toArray();
    const incoming = [];
    for (const r of incomingRows) {
      const u = this.getUser(r.from_user_id);
      if (!u) continue;
      incoming.push({
        requestId: r.request_id,
        fromUserId: u.userId,
        fromDisplayName: u.displayName,
        fromFriendCode: u.friendCode,
        fromAvatarColor: u.avatarColor,
        fromPlatform: u.platform,
        fromPlatformHandle: u.platformHandle,
        createdAt: r.created_at,
      });
    }
    const outgoing = [];
    for (const r of outgoingRows) {
      const u = this.getUser(r.to_user_id);
      if (!u) continue;
      outgoing.push({
        requestId: r.request_id,
        toUserId: u.userId,
        toDisplayName: u.displayName,
        toFriendCode: u.friendCode,
        toAvatarColor: u.avatarColor,
        toPlatform: u.platform,
        toPlatformHandle: u.platformHandle,
        createdAt: r.created_at,
      });
    }
    return { incoming, outgoing };
  }

  pushFriendRequestsTo(userId) {
    const ws = this.getOnlineSocketMap().get(userId);
    if (!ws) return;
    const reqs = this.getFriendRequestsFor(userId);
    this.sendJson(ws, {
      type: "FRIEND_REQUESTS_SYNC",
      incoming: reqs.incoming,
      outgoing: reqs.outgoing,
    });
  }

  loadAllSquads() {
    const rows = this.ctx.storage.sql
      .exec("SELECT data_json FROM squads")
      .toArray();
    const out = [];
    for (const r of rows) {
      try {
        out.push(JSON.parse(r.data_json));
      } catch {
        // skip
      }
    }
    return out;
  }

  saveSquad(room) {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO squads (squad_id, invite_code, data_json, updated_at) VALUES (?, ?, ?, ?)",
      room.squadId,
      room.inviteCode,
      JSON.stringify(room),
      Date.now()
    );
  }

  deleteSquad(squadId) {
    this.ctx.storage.sql.exec("DELETE FROM squads WHERE squad_id = ?", squadId);
  }

  upsertLeaderboard(profile, stats = {}) {
    if (!stats.isBot && isSmokeTestUserId(profile.userId)) {
      return;
    }
    const existing = this.ctx.storage.sql
      .exec("SELECT * FROM leaderboard WHERE user_id = ?", profile.userId)
      .toArray()[0];
    const isBot = stats.isBot || String(profile.userId || "").startsWith("bot:") ? 1 : Number(existing?.is_bot ?? 0);

    // Server-side anti-cheat sanity cap: prevent forged single-request MMR leaps (> 115 MMR) on humans
    const clampMmrWithGuard = (incoming, prev) => {
      const target = Math.max(100, Math.min(2500, Math.round(Number(incoming ?? prev ?? 600))));
      if (!isBot && existing && Number.isFinite(prev) && incoming !== undefined) {
        const diff = target - prev;
        if (Math.abs(diff) > 115) {
          return Math.max(100, Math.min(2500, prev + Math.sign(diff) * 115));
        }
      }
      return target;
    };

    const mmr1v1 = clampMmrWithGuard(stats.mmr1v1, Number(existing?.mmr_1v1 ?? 600));
    const mmr2v2 = clampMmrWithGuard(stats.mmr2v2, Number(existing?.mmr_2v2 ?? 600));
    const mmr3v3 = clampMmrWithGuard(stats.mmr3v3, Number(existing?.mmr_3v3 ?? 600));
    const peakMmr = Math.max(mmr1v1, mmr2v2, mmr3v3, Number(existing?.peak_mmr ?? 600));
    const wins = Math.max(0, Math.round(Number(stats.wins ?? existing?.wins ?? 0)));
    const losses = Math.max(0, Math.round(Number(stats.losses ?? existing?.losses ?? 0)));
    const matches1v1 = Math.max(0, Math.round(Number(stats.matches1v1 ?? existing?.matches_1v1 ?? 0)));
    const matches2v2 = Math.max(0, Math.round(Number(stats.matches2v2 ?? existing?.matches_2v2 ?? 0)));
    const matches3v3 = Math.max(0, Math.round(Number(stats.matches3v3 ?? existing?.matches_3v3 ?? 0)));
    const tournamentWins = Math.max(
      Number(existing?.tournament_wins ?? 0),
      Math.round(Number(stats.tournamentWins ?? existing?.tournament_wins ?? 0))
    );
    const botEngine = String(stats.botEngine ?? existing?.bot_engine ?? "");
    const role = String(stats.role ?? existing?.role ?? (isBot ? "All-Rounder" : "Competitor")).slice(0, 32);

    // 100% REAL consistency for human players (0 -> null when 0 matches played; NEVER fake 75%!)
    let consistency;
    if (isBot) {
      consistency = Math.max(35, Math.min(99, Math.round(Number(stats.consistency ?? existing?.consistency ?? 75))));
    } else if (wins + losses === 0) {
      consistency = 0;
    } else if (stats.consistency !== undefined && stats.consistency !== null && Number(stats.consistency) > 0) {
      consistency = Math.max(15, Math.min(99, Math.round(Number(stats.consistency))));
    } else if (existing && Number(existing.consistency) > 0 && Number(existing.consistency) !== 75) {
      consistency = Number(existing.consistency);
    } else {
      // Compute genuine consistency from real recentMatches ratings when available
      const rmList = Array.isArray(stats.recentMatches) ? stats.recentMatches : [];
      if (rmList.length > 0) {
        const ratings = rmList.map((m) => Number(m?.rating || 1.0));
        const avgR = ratings.reduce((a, b) => a + b, 0) / ratings.length;
        const winRatio = wins / Math.max(1, wins + losses);
        consistency = Math.max(20, Math.min(98, Math.round(35 + winRatio * 30 + Math.min(33, (avgR - 0.6) * 28))));
      } else {
        consistency = 0;
      }
    }
    const goals = Math.max(0, Math.round(Number(stats.goals ?? existing?.goals ?? 0)));
    const assists = Math.max(0, Math.round(Number(stats.assists ?? existing?.assists ?? 0)));
    const saves = Math.max(0, Math.round(Number(stats.saves ?? existing?.saves ?? 0)));
    const shots = Math.max(0, Math.round(Number(stats.shots ?? existing?.shots ?? 0)));
    const recentMatchesJson = Array.isArray(stats.recentMatches)
      ? JSON.stringify(stats.recentMatches.slice(0, 30))
      : existing?.recent_matches_json || "[]";
    const mmrHistoryJson = Array.isArray(stats.mmrHistory) && stats.mmrHistory.length > 0
      ? JSON.stringify(stats.mmrHistory.slice(-30))
      : existing?.mmr_history_json || JSON.stringify([peakMmr]);

    const platform = normalizePlatform(stats.platform ?? profile.platform ?? existing?.platform ?? "");
    const platformId = String(stats.platformId ?? profile.platformId ?? existing?.platform_id ?? "").slice(0, 64);
    const platformHandle = String(stats.platformHandle ?? profile.platformHandle ?? existing?.platform_handle ?? "").slice(0, 32);
    const verified = stats.verified !== undefined ? (stats.verified ? 1 : 0) : profile.verified ? 1 : Number(existing?.verified ?? 0);

    // Deduplicate human leaderboard rows so the same player NEVER shows up twice!
    if (!isBot) {
      if (platform && platformId) {
        this.ctx.storage.sql.exec(
          "DELETE FROM leaderboard WHERE is_bot = 0 AND user_id != ? AND platform = ? AND LOWER(platform_id) = LOWER(?)",
          profile.userId,
          platform,
          platformId
        );
      }
      if (verified) {
        // Also remove stale unverified duplicate rows with the exact same display name
        this.ctx.storage.sql.exec(
          "DELETE FROM leaderboard WHERE is_bot = 0 AND user_id != ? AND verified = 0 AND LOWER(display_name) = LOWER(?)",
          profile.userId,
          profile.displayName
        );
      } else {
        // Remove stale offline unverified duplicates with identical display name (e.g. old browser/device profile)
        const onlineIds = this.getOnlineSocketMap();
        const dupes = this.ctx.storage.sql
          .exec(
            "SELECT user_id FROM leaderboard WHERE is_bot = 0 AND user_id != ? AND verified = 0 AND LOWER(display_name) = LOWER(?)",
            profile.userId,
            profile.displayName
          )
          .toArray();
        for (const d of dupes) {
          if (!onlineIds.has(d.user_id)) {
            this.ctx.storage.sql.exec("DELETE FROM leaderboard WHERE user_id = ?", d.user_id);
          }
        }
      }
    }

    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO leaderboard
       (user_id, display_name, friend_code, avatar_color, mmr_1v1, mmr_2v2, mmr_3v3, peak_mmr, wins, losses, tournament_wins, is_bot, bot_engine, role, consistency, goals, assists, saves, shots, recent_matches_json, mmr_history_json, platform, platform_id, platform_handle, verified, matches_1v1, matches_2v2, matches_3v3, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      profile.userId,
      profile.displayName,
      profile.friendCode,
      profile.avatarColor,
      mmr1v1,
      mmr2v2,
      mmr3v3,
      peakMmr,
      wins,
      losses,
      tournamentWins,
      isBot,
      botEngine,
      role,
      consistency,
      goals,
      assists,
      saves,
      shots,
      recentMatchesJson,
      mmrHistoryJson,
      platform,
      platformId,
      platformHandle,
      verified,
      matches1v1,
      matches2v2,
      matches3v3,
      Date.now()
    );
  }

  applyBotMatchResults(updates = []) {
    if (!Array.isArray(updates) || updates.length === 0) return;
    const now = Date.now();
    for (const raw of updates.slice(0, 8)) {
      const botId = String(raw?.botId || "").trim();
      if (!botId.startsWith("bot:")) continue;
      const gamertag = String(raw?.gamertag || botId).slice(0, 32);
      const botEngine = String(raw?.botEngine || "AI Bot").slice(0, 40);
      const playlist = String(raw?.playlist || "ranked_2v2");
      const won = Boolean(raw?.won);
      const clampedDelta = Math.max(-45, Math.min(30, Math.round(Number(raw?.mmrDelta || 0))));
      const baseFallback = Math.max(100, Math.min(2400, Math.round(Number(raw?.mmrBefore || 600))));

      const existing = this.ctx.storage.sql
        .exec("SELECT * FROM leaderboard WHERE user_id = ?", botId)
        .toArray()[0];

      let mmr1v1 = Number(existing?.mmr_1v1 ?? baseFallback);
      let mmr2v2 = Number(existing?.mmr_2v2 ?? baseFallback);
      let mmr3v3 = Number(existing?.mmr_3v3 ?? baseFallback);
      let updatedPlaylistMmr = baseFallback;

      if (playlist.includes("1v1")) {
        mmr1v1 = Math.max(100, Math.min(2500, mmr1v1 + clampedDelta));
        updatedPlaylistMmr = mmr1v1;
      } else if (playlist.includes("2v2")) {
        mmr2v2 = Math.max(100, Math.min(2500, mmr2v2 + clampedDelta));
        updatedPlaylistMmr = mmr2v2;
      } else if (playlist.includes("3v3")) {
        mmr3v3 = Math.max(100, Math.min(2500, mmr3v3 + clampedDelta));
        updatedPlaylistMmr = mmr3v3;
      } else {
        mmr1v1 = Math.max(100, Math.min(2500, mmr1v1 + clampedDelta));
        mmr2v2 = Math.max(100, Math.min(2500, mmr2v2 + clampedDelta));
        mmr3v3 = Math.max(100, Math.min(2500, mmr3v3 + clampedDelta));
        updatedPlaylistMmr = mmr2v2;
      }

      const peakMmr = Math.max(mmr1v1, mmr2v2, mmr3v3);
      const wins = Number(existing?.wins ?? 0) + (won ? 1 : 0);
      const losses = Number(existing?.losses ?? 0) + (won ? 0 : 1);
      const displayName = existing?.display_name || gamertag;
      const avatarColor = existing?.avatar_color || "#64748B";
      const role = existing?.role || String(raw?.role || "All-Rounder");
      const consistency = Number(existing?.consistency ?? raw?.consistency ?? 75);

      const mGoals = Math.max(0, Math.round(Number(raw?.goals || 0)));
      const mAssists = Math.max(0, Math.round(Number(raw?.assists || 0)));
      const mSaves = Math.max(0, Math.round(Number(raw?.saves || 0)));
      const mShots = Math.max(0, Math.round(Number(raw?.shots || 0)));

      const totalGoals = Number(existing?.goals ?? 0) + mGoals;
      const totalAssists = Number(existing?.assists ?? 0) + mAssists;
      const totalSaves = Number(existing?.saves ?? 0) + mSaves;
      const totalShots = Number(existing?.shots ?? 0) + mShots;

      let prevMatches = [];
      try {
        prevMatches = JSON.parse(existing?.recent_matches_json || "[]");
        if (!Array.isArray(prevMatches)) prevMatches = [];
      } catch {
        prevMatches = [];
      }
      const matchRating =
        Math.round(
          Math.max(0.55, Math.min(1.95, (won ? 1.04 : 0.78) + mGoals * 0.12 + mAssists * 0.08 + mSaves * 0.09)) * 100
        ) / 100;
      const nextMatches = [
        {
          score: String(raw?.matchScore || (won ? "W" : "L")).slice(0, 12),
          won,
          opponent: String(raw?.opponentLabel || "Player").slice(0, 32),
          arena: String(raw?.arena || "Stadium_P").slice(0, 32),
          mode: playlist.includes("1v1") ? "1v1" : playlist.includes("3v3") ? "3v3" : "2v2",
          goals: mGoals,
          assists: mAssists,
          saves: mSaves,
          shots: mShots,
          rating: matchRating,
          mmrDelta: clampedDelta,
          mmrAfter: updatedPlaylistMmr,
          ts: now,
        },
        ...prevMatches,
      ].slice(0, 12);

      let prevHist = [];
      try {
        prevHist = JSON.parse(existing?.mmr_history_json || "[]");
        if (!Array.isArray(prevHist)) prevHist = [];
      } catch {
        prevHist = [];
      }
      if (prevHist.length === 0) prevHist.push(baseFallback);
      const nextHist = [...prevHist, updatedPlaylistMmr].slice(-24);

      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO leaderboard
         (user_id, display_name, friend_code, avatar_color, mmr_1v1, mmr_2v2, mmr_3v3, peak_mmr, wins, losses, tournament_wins, is_bot, bot_engine, role, consistency, goals, assists, saves, shots, recent_matches_json, mmr_history_json, updated_at)
         VALUES (?, ?, 'AI#BOT', ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        botId,
        displayName,
        avatarColor,
        mmr1v1,
        mmr2v2,
        mmr3v3,
        peakMmr,
        wins,
        losses,
        existing?.bot_engine || botEngine,
        role,
        consistency,
        totalGoals,
        totalAssists,
        totalSaves,
        totalShots,
        JSON.stringify(nextMatches),
        JSON.stringify(nextHist),
        now
      );
    }
  }

  getLeaderboard() {
    const onlineMap = this.getOnlineSocketMap();
    const rows = this.ctx.storage.sql
      .exec("SELECT * FROM leaderboard ORDER BY peak_mmr DESC, tournament_wins DESC, wins DESC, updated_at DESC LIMIT 200")
      .toArray();
    const seenHumanKeys = new Set();
    const deduped = [];
    for (const r of rows) {
      const rowIsBot = Boolean(r.is_bot) || String(r.user_id || "").startsWith("bot:");
      if (!rowIsBot && isSmokeTestUserId(r.user_id)) continue;
      if (!rowIsBot) {
        const key =
          r.platform && r.platform_id
            ? `acct:${String(r.platform).toLowerCase()}:${String(r.platform_id).toLowerCase()}`
            : `name:${String(r.display_name || "").trim().toLowerCase()}`;
        if (seenHumanKeys.has(key)) continue;
        seenHumanKeys.add(key);
      }
      deduped.push(r);
    }
    return deduped.map((r, idx) => {
      let recentMatches = [];
      let mmrHistory = [];
      try {
        recentMatches = JSON.parse(r.recent_matches_json || "[]");
      } catch {}
      try {
        mmrHistory = JSON.parse(r.mmr_history_json || "[]");
      } catch {}
      const isBot = Boolean(r.is_bot) || String(r.user_id || "").startsWith("bot:");
      const totalGames = Number(r.wins || 0) + Number(r.losses || 0);
      let realConsistency = null;
      if (isBot) {
        realConsistency = Number(r.consistency ?? 75);
      } else if (totalGames > 0) {
        const storedCons = Number(r.consistency ?? 0);
        if (storedCons > 0 && storedCons !== 75) {
          realConsistency = storedCons;
        } else if (Array.isArray(recentMatches) && recentMatches.length > 0) {
          const ratings = recentMatches.map((m) => Number(m?.rating || 1.0));
          const avgR = ratings.reduce((a, b) => a + b, 0) / ratings.length;
          const wr = Number(r.wins || 0) / totalGames;
          realConsistency = Math.max(20, Math.min(98, Math.round(35 + wr * 30 + Math.min(33, (avgR - 0.6) * 28))));
        } else {
          realConsistency = Math.max(20, Math.min(95, Math.round(40 + (Number(r.wins || 0) / totalGames) * 45)));
        }
      }
      return {
        rank: idx + 1,
        userId: r.user_id,
        displayName: r.display_name,
        friendCode: r.friend_code,
        avatarColor: r.avatar_color,
        mmr1v1: r.mmr_1v1,
        mmr2v2: r.mmr_2v2,
        mmr3v3: r.mmr_3v3,
        peakMmr: r.peak_mmr,
        wins: r.wins,
        losses: r.losses,
        matches1v1: Number(r.matches_1v1 ?? 0),
        matches2v2: Number(r.matches_2v2 ?? 0),
        matches3v3: Number(r.matches_3v3 ?? 0),
        tournamentWins: r.tournament_wins,
        online: isBot ? true : onlineMap.has(r.user_id),
        isBot,
        botEngine: r.bot_engine || undefined,
        supportedModes: isBot ? getWorkerBotSupportedModes(r.user_id, r.bot_engine) : undefined,
        role: r.role || undefined,
        consistency: realConsistency,
        goals: Number(r.goals ?? 0),
        assists: Number(r.assists ?? 0),
        saves: Number(r.saves ?? 0),
        shots: Number(r.shots ?? 0),
        recentMatches: Array.isArray(recentMatches) ? recentMatches : [],
        mmrHistory: Array.isArray(mmrHistory) ? mmrHistory : [],
        platform: normalizePlatform(r.platform) || undefined,
        platformId: r.platform_id || undefined,
        platformHandle: r.platform_handle || undefined,
        verified: Boolean(r.verified),
        updatedAt: r.updated_at,
      };
    });
  }

  areQuickMatchPeers(userA, userB) {
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    this.ctx.storage.sql.exec("DELETE FROM quick_matches WHERE created_at < ?", cutoff);
    const rows = this.ctx.storage.sql.exec("SELECT data_json FROM quick_matches").toArray();
    for (const r of rows) {
      try {
        const qm = JSON.parse(r.data_json);
        const allIds = new Set([...(qm.blueUserIds || []), ...(qm.orangeUserIds || [])]);
        if (allIds.has(userA) && allIds.has(userB)) return true;
      } catch {}
    }
    return false;
  }

  pruneStaleQuickQueue() {
    const online = this.getOnlineSocketMap();
    const cutoff = Date.now() - 45_000;
    const rows = this.ctx.storage.sql.exec("SELECT user_id, joined_at FROM quick_queue").toArray();
    for (const r of rows) {
      if (!online.has(r.user_id) || Number(r.joined_at) < cutoff) {
        this.ctx.storage.sql.exec("DELETE FROM quick_queue WHERE user_id = ?", r.user_id);
      }
    }
  }

  /**
   * Backend-authoritative 32-byte AES-256-GCM session key derivation per unique matchId.
   * Frontends NEVER generate encryption keys — every participant in `matchId` receives the
   * exact same backend-minted key, immune to DO hibernation or frontend race conditions.
   */
  async deriveMatchSessionKeyB64(matchId) {
    const cleanId = String(matchId || "").trim() || "default";
    const data = new TextEncoder().encode(`kickoff-match-key-v2:${this.serverKeySecret}:${cleanId}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    const bytes = new Uint8Array(digest);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  /**
   * 1-Private-Server-Per-Online-Player Pool Manager (100% hidden outside Kickoff Hub, $0 cost, 0% idle lag):
   * - Provisions a dedicated `srv-<userId>` slot for every online real player.
   * - Merges players onto `srv-<hostId>` when queuing the same playlist+mode+format (`merged_client` puts the 2nd server in 0-CPU standby).
   * - Keeps servers strictly isolated when players queue different playlists/modes/formats.
   */
  reconcilePrivateServerPool() {
    const onlineMap = this.getOnlineSocketMap();
    const now = Date.now();
    for (const uid of onlineMap.keys()) {
      if (isSmokeTestUserId(uid)) continue;
      if (!this.privateServerPool.has(uid)) {
        const u = this.getUser(uid);
        this.privateServerPool.set(uid, {
          serverId: `srv-${uid.slice(0, 12)}`,
          ownerUserId: uid,
          ownerName: u?.displayName || "Player",
          status: "standby",
          activeMatchId: null,
          mergedIntoServerId: null,
          playlist: null,
          mode: null,
          occupantIds: [uid],
          visibility: "kickoff_private_only",
          updatedAt: now,
        });
      }
    }
    for (const [uid] of this.privateServerPool.entries()) {
      if (!onlineMap.has(uid)) {
        this.privateServerPool.delete(uid);
      }
    }
    let standby = 0;
    let live = 0;
    for (const slot of this.privateServerPool.values()) {
      if (slot.status === "standby") standby += 1;
      else if (slot.status === "live_host") live += 1;
    }
    return {
      totalPrivateServers: this.privateServerPool.size,
      standbyPrivateServers: standby,
      livePrivateMatches: live,
    };
  }

  broadcastServerPoolSync() {
    const stats = this.reconcilePrivateServerPool();
    const onlineMap = this.getOnlineSocketMap();
    for (const [uid, ws] of onlineMap.entries()) {
      if (isSmokeTestUserId(uid)) continue;
      const myServer = this.privateServerPool.get(uid) || null;
      this.sendJson(ws, {
        type: "SERVER_POOL_SYNC",
        ...stats,
        myServer,
      });
    }
  }

  markServerPoolMergedMatch({ hostUserId, participantIds, matchId, playlist, mode }) {
    this.reconcilePrivateServerPool();
    const now = Date.now();
    const hostServerId = `srv-${String(hostUserId).slice(0, 12)}`;
    const hostSlot = this.privateServerPool.get(hostUserId);
    if (hostSlot) {
      hostSlot.status = "live_host";
      hostSlot.activeMatchId = matchId;
      hostSlot.mergedIntoServerId = null;
      hostSlot.playlist = playlist;
      hostSlot.mode = mode;
      hostSlot.occupantIds = participantIds;
      hostSlot.updatedAt = now;
    }
    for (const uid of participantIds) {
      if (uid === hostUserId) continue;
      const slot = this.privateServerPool.get(uid);
      if (slot) {
        slot.status = "merged_client";
        slot.activeMatchId = matchId;
        slot.mergedIntoServerId = hostServerId;
        slot.playlist = playlist;
        slot.mode = mode;
        slot.occupantIds = participantIds;
        slot.updatedAt = now;
      }
    }
    this.broadcastServerPoolSync();
    return hostServerId;
  }

  releaseServerPoolForUsers(userIds) {
    const now = Date.now();
    for (const uid of userIds) {
      const slot = this.privateServerPool.get(uid);
      if (slot) {
        slot.status = "standby";
        slot.activeMatchId = null;
        slot.mergedIntoServerId = null;
        slot.playlist = null;
        slot.mode = null;
        slot.occupantIds = [uid];
        slot.updatedAt = now;
      }
    }
    this.broadcastServerPoolSync();
  }

  getBackendBotMmrs(mode) {
    const col = mode === "1v1" ? "mmr_1v1" : mode === "3v3" ? "mmr_3v3" : "mmr_2v2";
    const rows = this.ctx.storage.sql
      .exec(`SELECT user_id, ${col} AS mmr FROM leaderboard WHERE is_bot = 1`)
      .toArray();
    const out = {};
    for (const r of rows) {
      out[r.user_id] = Number(r.mmr || 600);
    }
    return out;
  }

  broadcastQuickQueueCounts() {
    const online = this.getOnlineSocketMap();
    const now = Date.now();
    const rows = this.ctx.storage.sql
      .exec("SELECT user_id, mode, playlist, match_format, joined_at FROM quick_queue")
      .toArray();
    for (const r of rows) {
      const ws = online.get(r.user_id);
      if (!ws) continue;
      const fmt = r.match_format === "short" ? "short" : "long";
      const otherFmt = fmt === "short" ? "long" : "short";
      const elapsedSec = Math.max(0, Math.floor((now - Number(r.joined_at || now)) / 1000));
      // Strictly count players in the EXACT same Ranked/Casual playlist, mode, and Long/Short format!
      const sameBucket = rows.filter(
        (x) =>
          x.playlist === r.playlist &&
          x.mode === r.mode &&
          (x.match_format === "short" ? "short" : "long") === fmt
      ).length;
      const otherFormatCount = rows.filter(
        (x) =>
          x.user_id !== r.user_id &&
          x.playlist === r.playlist &&
          x.mode === r.mode &&
          (x.match_format === "short" ? "short" : "long") === otherFmt
      ).length;
      this.sendJson(ws, {
        type: "QUICK_QUEUE_STATUS",
        queued: true,
        mode: r.mode,
        playlist: r.playlist,
        matchFormat: fmt,
        elapsedSec,
        onlineInQueue: sameBucket,
        otherFormatInQueue: otherFormatCount,
        otherFormatLabel: otherFmt === "short" ? "SHORT FT5" : "LONG 5:00",
        totalInQueue: rows.length,
      });
    }
  }

  async tryMatchQuickQueueBucket(playlist, mode, matchFormat) {
    this.pruneStaleQuickQueue();
    const onlineMap = this.getOnlineSocketMap();
    const teamSize = mode === "1v1" ? 1 : mode === "2v2" ? 2 : 3;
    const rows = this.ctx.storage.sql
      .exec(
        "SELECT * FROM quick_queue WHERE playlist = ? AND mode = ? AND match_format = ? ORDER BY joined_at ASC",
        playlist,
        mode,
        matchFormat
      )
      .toArray();

    const entries = [];
    for (const r of rows) {
      if (!onlineMap.has(r.user_id)) continue;
      let memberIds = [r.user_id];
      try {
        const parsed = JSON.parse(r.member_ids_json || "[]");
        if (Array.isArray(parsed) && parsed.length > 0) memberIds = parsed.slice(0, teamSize);
      } catch {}
      entries.push({
        userId: r.user_id,
        displayName: r.display_name,
        platform: normalizePlatform(r.platform) || undefined,
        platformHandle: r.platform_handle || undefined,
        verified: Boolean(r.verified),
        mmr: Number(r.mmr || 600),
        arena: r.arena || "RANDOM_ALL",
        squadId: r.squad_id || "",
        memberIds,
        joinedAt: Number(r.joined_at || Date.now()),
      });
    }

    const now = Date.now();
    // Alternate Same-Team Co-op vs Head-to-Head when 2 solo friends queue 2v2/3v3!
    let allowSameTeamCoop = false;
    if (teamSize >= 2 && entries.length === 2) {
      const pairKey = [entries[0].userId, entries[1].userId].sort().join("|");
      const prevCoop = Boolean(this.pairCoopToggle.get(pairKey));
      allowSameTeamCoop = !prevCoop;
      this.pairCoopToggle.set(pairKey, allowSameTeamCoop);
    }

    const packed = packQuickQueueMatch(entries, teamSize, now, {
      coalesceMs: teamSize >= 2 ? 3200 : 0,
      allowSameTeamCoop,
      shuffleCandidates: true,
    });
    if (!packed) return false;

    for (const qUid of packed.consumedQueueUserIds) {
      this.ctx.storage.sql.exec("DELETE FROM quick_queue WHERE user_id = ?", qUid);
    }

    const { hostEntry, primaryOrangeEntry, primaryTeammateEntry, isCoopSameTeam, blueUserIds, orangeUserIds, teamAssignments } = packed;
    const partnerOrOpp = primaryOrangeEntry || primaryTeammateEntry || hostEntry;
    const matchId = `qm-${crypto.randomUUID().slice(0, 8)}`;
    const sessionKeyB64 = await this.deriveMatchSessionKeyB64(matchId);
    const chosenArenaRaw =
      hostEntry.arena && hostEntry.arena !== "RANDOM_ALL"
        ? hostEntry.arena
        : partnerOrOpp.arena || "RANDOM_ALL";
    const resolvedArena = resolveBackendArena(chosenArenaRaw);
    const liveBotMmrs = this.getBackendBotMmrs(mode);
    const allParticipants = [...blueUserIds, ...orangeUserIds];
    const serverId = this.markServerPoolMergedMatch({
      hostUserId: hostEntry.userId,
      participantIds: allParticipants,
      matchId,
      playlist,
      mode,
    });

    const qmRecord = {
      matchId,
      serverId,
      sessionKeyB64,
      playlist,
      mode,
      matchFormat,
      arena: resolvedArena,
      hostUserId: hostEntry.userId,
      clientUserId: partnerOrOpp.userId,
      isCoopSameTeam: Boolean(isCoopSameTeam),
      blueUserIds,
      orangeUserIds,
      teamAssignments,
      createdAt: now,
    };
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO quick_matches (match_id, data_json, created_at) VALUES (?, ?, ?)",
      matchId,
      JSON.stringify(qmRecord),
      now
    );

    // Pre-authorize relay cache for all matched peers immediately!
    for (let a = 0; a < allParticipants.length; a++) {
      for (let b = a + 1; b < allParticipants.length; b++) {
        this.relayAuthCache.set(`${allParticipants[a]}|${allParticipants[b]}`, { allowed: true, expiresAt: now + 60_000 });
        this.relayAuthCache.set(`${allParticipants[b]}|${allParticipants[a]}`, { allowed: true, expiresAt: now + 60_000 });
      }
    }

    // Clear squad queueState on any matched parties
    for (const uid of packed.consumedQueueUserIds) {
      const sq = this.findSquadByUser(uid);
      if (sq && sq.queueState) {
        sq.queueState = null;
        this.saveSquad(sq);
        this.broadcastSquad(sq);
      }
    }

    const oppForBlue = isCoopSameTeam
      ? {
          userId: partnerOrOpp.userId,
          displayName: `${partnerOrOpp.displayName} (Teammate)`,
          platform: partnerOrOpp.platform,
          platformHandle: partnerOrOpp.platformHandle,
          verified: partnerOrOpp.verified,
          mmr: Math.round((hostEntry.mmr + partnerOrOpp.mmr) / 2),
          isTeammateMatch: true,
        }
      : {
          userId: partnerOrOpp.userId,
          displayName: partnerOrOpp.displayName,
          platform: partnerOrOpp.platform,
          platformHandle: partnerOrOpp.platformHandle,
          verified: partnerOrOpp.verified,
          mmr: partnerOrOpp.mmr,
        };
    const oppForJoiningMate = {
      userId: hostEntry.userId,
      displayName: `${hostEntry.displayName} (Teammate)`,
      platform: hostEntry.platform,
      platformHandle: hostEntry.platformHandle,
      verified: hostEntry.verified,
      mmr: Math.round((hostEntry.mmr + partnerOrOpp.mmr) / 2),
      isTeammateMatch: true,
    };
    const oppForOrange = {
      userId: hostEntry.userId,
      displayName: hostEntry.displayName,
      platform: hostEntry.platform,
      platformHandle: hostEntry.platformHandle,
      verified: hostEntry.verified,
      mmr: hostEntry.mmr,
    };

    for (const uid of allParticipants) {
      const tws = onlineMap.get(uid);
      if (!tws) continue;
      const myTeam = teamAssignments[uid] || "orange";
      const oppPayload =
        myTeam === "orange"
          ? oppForOrange
          : isCoopSameTeam && uid !== hostEntry.userId
            ? oppForJoiningMate
            : oppForBlue;
      this.sendJson(tws, {
        type: "QUICK_MATCH_FOUND",
        matchId,
        serverId,
        sessionKeyB64,
        hostUserId: hostEntry.userId,
        isCoopSameTeam: Boolean(isCoopSameTeam),
        role: uid === hostEntry.userId ? "host" : "client",
        myTeam,
        playlist,
        mode,
        matchFormat,
        arena: resolvedArena,
        blueUserIds,
        orangeUserIds,
        teamAssignments,
        blueHumanCount: blueUserIds.length,
        orangeHumanCount: orangeUserIds.length,
        peerUserIds: allParticipants.filter((id) => id !== uid),
        liveBotMmrs,
        opponent: oppPayload,
      });
    }
    this.broadcastQuickQueueCounts();
    return true;
  }

  /**
   * Single-threaded backend queue evaluator:
   * 1. Attempts human PvP/co-op match packing first.
   * 2. If another human is in the same bucket, extends wait up to 16s so progressive MMR windows (±2500 at 7.5s) match them!
   * 3. Only after backend confirms zero compatible humans after 10.5s does backend atomically issue a Bot Match ticket.
   */
  async evaluateQuickQueueTickForUser(userId) {
    const myRow = this.ctx.storage.sql
      .exec("SELECT * FROM quick_queue WHERE user_id = ?", userId)
      .toArray()[0];
    if (!myRow) return;
    const fmt = myRow.match_format === "short" ? "short" : "long";
    const matchedNow = await this.tryMatchQuickQueueBucket(myRow.playlist, myRow.mode, fmt);
    if (matchedNow) {
      const stillQueued = this.ctx.storage.sql
        .exec("SELECT 1 FROM quick_queue WHERE user_id = ?", userId)
        .toArray()[0];
      if (!stillQueued) return;
    }

    const now = Date.now();
    const elapsedMs = Math.max(0, now - Number(myRow.joined_at || now));
    const onlineMap = this.getOnlineSocketMap();
    const bucketRows = this.ctx.storage.sql
      .exec(
        "SELECT user_id FROM quick_queue WHERE playlist = ? AND mode = ? AND match_format = ?",
        myRow.playlist,
        myRow.mode,
        fmt
      )
      .toArray()
      .filter((r) => onlineMap.has(r.user_id));

    const othersInSameBucket = bucketRows.filter((r) => r.user_id !== userId).length;
    const botFallbackMs = othersInSameBucket > 0 ? 16_000 : 10_500;

    if (elapsedMs >= botFallbackMs) {
      // Atomic backend transition: delete from quick_queue FIRST so no human match can race with bot launch!
      this.ctx.storage.sql.exec("DELETE FROM quick_queue WHERE user_id = ?", userId);
      const matchId = `botm-${crypto.randomUUID().slice(0, 8)}`;
      const sessionKeyB64 = await this.deriveMatchSessionKeyB64(matchId);
      const resolvedArena = resolveBackendArena(myRow.arena);
      const mode = myRow.mode || "2v2";
      const teamSize = mode === "1v1" ? 1 : mode === "2v2" ? 2 : 3;
      const liveBotMmrs = this.getBackendBotMmrs(mode);

      const mySquad = this.findSquadByUser(userId);
      const isSquad = Boolean(mySquad && mySquad.members.length > 1 && mySquad.hostUserId === userId);
      const teamAssignments = {};
      let allowedPeerIds = [];
      let squadBlueHumans = 1;

      if (isSquad && mySquad) {
        const playingMembers = mySquad.members.filter((m) => m.team !== "spectator").slice(0, teamSize);
        const playingSet = new Set(playingMembers.map((m) => m.userId));
        for (const m of mySquad.members) {
          teamAssignments[m.userId] = playingSet.has(m.userId) ? "blue" : "spectator";
        }
        allowedPeerIds = mySquad.members.filter((m) => m.userId !== userId).map((m) => m.userId);
        squadBlueHumans = Math.max(1, playingMembers.length);
        mySquad.currentMatchId = matchId;
        mySquad.currentSessionKeyB64 = sessionKeyB64;
        mySquad.queueState = null;
        mySquad.status = "launching";
        mySquad.activeMatch = null;
        mySquad.memberLoadState = {};
        for (const m of mySquad.members) {
          mySquad.memberLoadState[m.userId] =
            m.userId === userId
              ? { progress: 10, loaded: false, stage: "starting_host" }
              : { progress: 5, loaded: false, stage: "waiting_for_host" };
        }
        this.saveSquad(mySquad);
        this.broadcastSquad(mySquad);
      } else {
        teamAssignments[userId] = "blue";
      }

      const serverId = this.markServerPoolMergedMatch({
        hostUserId: userId,
        participantIds: [userId, ...allowedPeerIds],
        matchId,
        playlist: myRow.playlist,
        mode,
      });

      const ws = onlineMap.get(userId);
      if (ws) {
        this.sendJson(ws, {
          type: "QUICK_QUEUE_BOT_MATCH",
          matchId,
          serverId,
          sessionKeyB64,
          playlist: myRow.playlist,
          mode,
          matchFormat: fmt,
          arena: resolvedArena,
          targetMmr: Number(myRow.mmr || 600),
          isSquad,
          squadBlueHumans,
          allowedPeerIds,
          teamAssignments,
          liveBotMmrs,
        });
      }
      this.broadcastQuickQueueCounts();
      return;
    }

    this.broadcastQuickQueueCounts();
  }

  broadcastLeaderboard() {
    const entries = this.getLeaderboard();
    for (const ws of this.ctx.getWebSockets()) {
      this.sendJson(ws, { type: "LEADERBOARD_UPDATE", entries });
    }
  }

  loadAllTournaments() {
    const rows = this.ctx.storage.sql
      .exec("SELECT data_json FROM tournaments ORDER BY updated_at DESC LIMIT 30")
      .toArray();
    const out = [];
    for (const r of rows) {
      try {
        out.push(JSON.parse(r.data_json));
      } catch {
        // skip
      }
    }
    return out;
  }

  getTournament(id) {
    const rows = this.ctx.storage.sql
      .exec("SELECT data_json FROM tournaments WHERE tournament_id = ?", id)
      .toArray();
    if (rows.length === 0) return null;
    try {
      return JSON.parse(rows[0].data_json);
    } catch {
      return null;
    }
  }

  saveTournament(t) {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO tournaments (tournament_id, data_json, updated_at) VALUES (?, ?, ?)",
      t.tournamentId,
      JSON.stringify(t),
      Date.now()
    );
  }

  broadcastTournaments() {
    const tournaments = this.loadAllTournaments();
    for (const ws of this.ctx.getWebSockets()) {
      this.sendJson(ws, { type: "TOURNAMENTS_UPDATE", tournaments });
    }
  }

  areTournamentOpponents(userA, userB) {
    for (const t of this.loadAllTournaments()) {
      if (t.status !== "in_progress") continue;
      for (const m of t.matches || []) {
        if (m.status === "completed") continue;
        const ids = [
          ...(m.teamA?.memberIds || []),
          ...(m.teamB?.memberIds || []),
        ];
        if (ids.includes(userA) && ids.includes(userB)) return true;
      }
    }
    return false;
  }

  findSquadByUser(userId) {
    for (const room of this.loadAllSquads()) {
      if (room.members.some((m) => m.userId === userId)) return room;
    }
    return null;
  }

  findSquadByLookup(lookup) {
    const target = String(lookup || "").trim().toUpperCase();
    for (const room of this.loadAllSquads()) {
      if (
        room.inviteCode.toUpperCase() === target ||
        room.squadId.toUpperCase() === target
      ) {
        return room;
      }
    }
    return null;
  }

  serializeSquad(room) {
    const tally = tallyVotes(room.members, room.hostUserId, room.tieBreakMode);
    const leader = room.members.find((m) => m.userId === room.hostUserId) || room.members[0];
    let matchLoad = null;
    if (room.status === "launching" || room.status === "in_match") {
      const states = room.memberLoadState || {};
      const perMember = room.members.map((m) => {
        const entry = states[m.userId] || { progress: 0, loaded: false, stage: "waiting" };
        const progress = Math.max(0, Math.min(100, Math.round(Number(entry.progress) || 0)));
        const loaded = Boolean(entry.loaded) || progress >= 100;
        return {
          userId: m.userId,
          displayName: m.displayName,
          progress: loaded ? 100 : progress,
          loaded,
          stage: String(entry.stage || (loaded ? "in_match" : "loading")),
        };
      });
      const totalCount = perMember.length;
      const loadedCount = perMember.filter((p) => p.loaded).length;
      const allLoaded = totalCount > 0 && loadedCount === totalCount;
      const avg =
        totalCount > 0
          ? Math.round(perMember.reduce((acc, p) => acc + p.progress, 0) / totalCount)
          : 0;
      matchLoad = {
        overallPercent: allLoaded ? 100 : Math.min(99, Math.max(0, avg)),
        loadedCount,
        totalCount,
        allLoaded,
        perMember,
      };
    }
    return {
      squadId: room.squadId,
      inviteCode: room.inviteCode,
      hostUserId: room.hostUserId,
      leaderName: leader?.displayName || "Leader",
      privacy: room.privacy || "invite_only",
      invitedUserIds: Array.isArray(room.invitedUserIds) ? room.invitedUserIds : [],
      status: room.status,
      tieBreakMode: room.tieBreakMode,
      members: room.members,
      tally,
      lockedResult: room.lockedResult ?? null,
      matchConfig: room.matchConfig ?? null,
      activeMatch: room.activeMatch ?? null,
      queueState: room.queueState ?? null,
      matchLoad,
    };
  }

  areSpectatePeers(userA, userB) {
    return (
      this.activeSpectators.get(userA) === userB ||
      this.activeSpectators.get(userB) === userA
    );
  }

  getFreshLiveMatch(userId) {
    const lm = this.liveMatchPresence.get(userId);
    if (!lm) return null;
    if (Date.now() - Number(lm.updatedAt || 0) > 25_000) {
      this.liveMatchPresence.delete(userId);
      return null;
    }
    return lm;
  }

  getFriendViews(userId) {
    const onlineMap = this.getOnlineSocketMap();
    const allSquads = this.loadAllSquads();
    const friendIds = this.getFriendIds(userId);
    const out = [];

    for (const fid of friendIds) {
      const f = this.getUser(fid);
      if (!f) continue;
      const isOnline = onlineMap.has(fid);
      const sq = isOnline ? allSquads.find((s) => s.members.some((m) => m.userId === fid)) : null;
      const lm = isOnline ? this.getFreshLiveMatch(fid) : null;
      const status = !isOnline
        ? "offline"
        : lm
          ? "in_match"
          : sq
            ? sq.status === "in_match"
              ? "in_match"
              : sq.status === "voting"
                ? "voting"
                : "in_lobby"
            : "online_hub";

      const canSeeJoinCode =
        sq &&
        ((sq.privacy || "invite_only") === "open" ||
          (sq.privacy || "invite_only") === "code_join" ||
          sq.privacy === "friends_only" ||
          (Array.isArray(sq.invitedUserIds) && sq.invitedUserIds.includes(userId)) ||
          sq.members.some((m) => m.userId === userId));

      const formatPlaylistLabel = (pl, mode) => {
        const clean = String(pl || "").replace("_", " ").toUpperCase();
        if (clean) return clean;
        return `MATCH ${String(mode || "2v2").toUpperCase()}`;
      };

      const activitySummary = !isOnline
        ? "Offline"
        : lm
          ? `${formatPlaylistLabel(lm.playlist, lm.mode)} · ${lm.blueScore}–${lm.orangeScore} · ${formatLiveMatchClock(lm.gameTimeRemaining, lm.isOvertime)}`
          : sq
            ? sq.status === "in_match" && sq.activeMatch
              ? `In Match · ${String(sq.activeMatch.mode).toUpperCase()}`
              : `In Private Squad (${sq.members.length}/6)`
            : "Online — In Hub";

      out.push({
        userId: f.userId,
        displayName: f.displayName,
        friendCode: f.friendCode,
        discordHandle: f.discordHandle,
        avatarColor: f.avatarColor,
        status,
        squadId: sq?.squadId ?? null,
        inviteCode: canSeeJoinCode ? sq?.inviteCode ?? null : null,
        squadSize: sq ? sq.members.length : 0,
        activitySummary,
        liveMatch: lm,
      });
    }
    return out;
  }

  pushFriendsTo(userId) {
    const ws = this.getOnlineSocketMap().get(userId);
    if (!ws) return;
    this.sendJson(ws, {
      type: "FRIENDS_SYNC",
      friends: this.getFriendViews(userId),
    });
  }

  notifyFriendsOf(userId) {
    const onlineMap = this.getOnlineSocketMap();
    for (const fid of this.getFriendIds(userId)) {
      if (onlineMap.has(fid)) {
        this.pushFriendsTo(fid);
      }
    }
  }

  broadcastSquad(room) {
    const onlineMap = this.getOnlineSocketMap();
    const snapshot = this.serializeSquad(room);
    for (const m of room.members) {
      this.sendJson(onlineMap.get(m.userId), {
        type: "SQUAD_UPDATE",
        squad: snapshot,
      });
      this.notifyFriendsOf(m.userId);
    }
  }

  removeUserFromSquad(userId) {
    const room = this.findSquadByUser(userId);
    if (!room) return;
    room.members = room.members.filter((m) => m.userId !== userId);
    const onlineMap = this.getOnlineSocketMap();
    this.sendJson(onlineMap.get(userId), { type: "SQUAD_UPDATE", squad: null });

    if (room.members.length === 0) {
      this.deleteSquad(room.squadId);
    } else {
      if (room.hostUserId === userId) {
        room.hostUserId = room.members[0].userId;
      }
      this.saveSquad(room);
      this.broadcastSquad(room);
    }
    this.notifyFriendsOf(userId);
  }

  async webSocketMessage(ws, raw) {
    // ULTRA-FAST ZERO-COPY BINARY RELAY PATH (/relay):
    // Bypasses JSON parsing, Base64, Chromium Renderer, SSE, HTTP POST, and per-packet SQLite!
    // Wire format: [1-byte targetIdLen][targetUserId UTF-8][raw AES-256-GCM tunnel bytes]
    let wsAtt = null;
    try {
      wsAtt = ws.deserializeAttachment();
    } catch {}
    if (wsAtt?.kind === "relay") {
      if (typeof raw === "string") {
        if (raw === "PING") {
          try {
            ws.send("PONG");
          } catch {}
        }
        return;
      }
      const bytes =
        raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : ArrayBuffer.isView(raw)
            ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
            : null;
      if (!bytes || bytes.length < 4) return;
      const targetLen = bytes[0];
      if (targetLen < 1 || targetLen > 64 || bytes.length <= 1 + targetLen) return;
      const targetId = new TextDecoder().decode(bytes.subarray(1, 1 + targetLen));
      const payload = bytes.subarray(1 + targetLen);
      const relayMap = this.getRelaySocketMap();
      const targetEntry = relayMap.get(targetId);
      const isIsolatedSmokePair = Boolean(
        wsAtt.room &&
          targetEntry?.room &&
          wsAtt.room === targetEntry.room &&
          isSmokeTestUserId(wsAtt.userId) &&
          isSmokeTestUserId(targetId)
      );
      if (!isIsolatedSmokePair && !this.isPeerRelayAuthorized(wsAtt.userId, targetId)) {
        return;
      }
      if (targetEntry?.ws) {
        try {
          targetEntry.ws.send(payload.slice().buffer);
          return;
        } catch {}
      }
      // 100% backwards-compatible fallback for friends on older versions (v2.4.x without /relay)
      const fallbackUiWs = this.getOnlineSocketMap().get(targetId);
      if (fallbackUiWs) {
        let bin = "";
        for (let i = 0; i < payload.length; i++) bin += String.fromCharCode(payload[i]);
        this.sendJson(fallbackUiWs, {
          type: "RELAY_PACKET",
          fromUserId: wsAtt.userId,
          payloadB64: btoa(bin),
        });
      }
      return;
    }

    let msg;
    try {
      const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
      msg = JSON.parse(text);
    } catch {
      this.sendJson(ws, { type: "ERROR", message: "Malformed JSON message" });
      return;
    }

    if (msg.type === "PING") {
      this.sendJson(ws, { type: "PONG", ts: Date.now() });
      return;
    }

    if (msg.type === "AUTH") {
      const requestedId =
        typeof msg.userId === "string" && msg.userId.trim()
          ? msg.userId.trim().slice(0, 64)
          : crypto.randomUUID();
      const displayName =
        typeof msg.displayName === "string" && msg.displayName.trim()
          ? msg.displayName.trim().slice(0, 24)
          : "Pilot";
      const discordHandle =
        typeof msg.discordHandle === "string" && msg.discordHandle.trim()
          ? msg.discordHandle.trim().slice(0, 32)
          : null;

      const platform = normalizePlatform(msg.platform);
      const platformId =
        typeof msg.platformId === "string" && msg.platformId.trim()
          ? msg.platformId.trim().slice(0, 64)
          : "";
      const platformHandle =
        typeof msg.platformHandle === "string" && msg.platformHandle.trim()
          ? msg.platformHandle.trim().slice(0, 32)
          : "";

      // If client presents a verified platform account key, resolve its canonical userId automatically!
      let canonicalUserId = requestedId;
      let cloudCareer = null;
      if (platform && platformId) {
        const acctKey = `${platform}:${platformId.toLowerCase()}`;
        const acctRow = this.ctx.storage.sql
          .exec("SELECT user_id, career_json FROM accounts WHERE account_key = ?", acctKey)
          .toArray()[0];
        if (acctRow) {
          canonicalUserId = acctRow.user_id;
          if (acctRow.career_json) {
            try {
              cloudCareer = JSON.parse(acctRow.career_json);
            } catch {}
          }
        }
      }

      let profile = this.getUser(canonicalUserId);
      if (!profile) {
        const existingCodes = new Set(
          this.ctx.storage.sql
            .exec("SELECT friend_code FROM users")
            .toArray()
            .map((r) => r.friend_code)
        );
        const totalUsers = existingCodes.size;
        const friendCode = generateFriendCode(displayName, existingCodes);
        const avatarColor = AVATAR_PALETTE[totalUsers % AVATAR_PALETTE.length];
        this.ctx.storage.sql.exec(
          "INSERT INTO users (user_id, display_name, friend_code, discord_handle, avatar_color, platform, platform_id, platform_handle, verified, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          canonicalUserId,
          displayName,
          friendCode,
          discordHandle,
          avatarColor,
          platform,
          platformId,
          platformHandle,
          platform && platformId ? 1 : 0,
          Date.now()
        );
        profile = {
          userId: canonicalUserId,
          displayName,
          friendCode,
          discordHandle: discordHandle || undefined,
          avatarColor,
          platform: platform || undefined,
          platformId: platformId || undefined,
          platformHandle: platformHandle || undefined,
          verified: Boolean(platform && platformId),
        };
      } else {
        this.ctx.storage.sql.exec(
          `UPDATE users SET
             display_name = ?,
             discord_handle = COALESCE(?, discord_handle),
             platform = CASE WHEN ? != '' THEN ? ELSE platform END,
             platform_id = CASE WHEN ? != '' THEN ? ELSE platform_id END,
             platform_handle = CASE WHEN ? != '' THEN ? ELSE platform_handle END,
             verified = CASE WHEN ? != '' AND ? != '' THEN 1 ELSE verified END
           WHERE user_id = ?`,
          displayName,
          discordHandle,
          platform,
          platform,
          platformId,
          platformId,
          platformHandle,
          platformHandle,
          platform,
          platformId,
          canonicalUserId
        );
        profile = this.getUser(canonicalUserId) || profile;
      }

      ws.serializeAttachment({ kind: "ui", userId: profile.userId, displayName: profile.displayName });
      // Only upsert careerStats if the client is already on CURRENT_SEASON_EPOCH (never re-pollute post-reset!)
      const clientEpoch = Number(msg.seasonEpoch ?? 0);
      this.upsertLeaderboard(profile, clientEpoch >= CURRENT_SEASON_EPOCH ? msg.careerStats || {} : {});
      const room = this.findSquadByUser(profile.userId);
      const poolStats = this.reconcilePrivateServerPool();
      const myServer = this.privateServerPool.get(profile.userId) || null;

      this.sendJson(ws, {
        type: "AUTH_OK",
        latestAppVersion: "3.1.7",
        latestReleaseUrl: "https://github.com/barabaembadulal-eng/kickoff-hub/releases/latest",
        profile,
        seasonEpoch: CURRENT_SEASON_EPOCH,
        cloudCareer,
        friends: this.getFriendViews(profile.userId),
        friendRequests: this.getFriendRequestsFor(profile.userId),
        squad: room ? this.serializeSquad(room) : null,
        leaderboard: this.getLeaderboard(),
        tournaments: this.loadAllTournaments(),
        serverPool: { ...poolStats, myServer },
      });
      this.broadcastServerPoolSync();
      this.notifyFriendsOf(profile.userId);
      return;
    }

    const att = ws.deserializeAttachment();
    const authedUserId = att?.userId;
    if (!authedUserId) {
      this.sendJson(ws, { type: "ERROR", message: "Authenticate with AUTH first." });
      return;
    }
    const me = this.getUser(authedUserId);
    if (!me) return;

    switch (msg.type) {
      case "VERIFY_PLATFORM_ACCOUNT": {
        const platform = normalizePlatform(msg.platform);
        const rawPlatformId = String(msg.platformId || "").trim().slice(0, 64);
        const rawHandle = String(msg.platformHandle || msg.displayName || "").trim().slice(0, 32);
        const pin = String(msg.pin || "").trim().slice(0, 24);
        const localVerified = Boolean(msg.localVerified);

        if (!platform) {
          this.sendJson(ws, { type: "ACCOUNT_ERROR", message: "Choose Steam or Epic Games." });
          break;
        }
        const platformId = rawPlatformId || rawHandle.toLowerCase().replace(/\s+/g, "_");
        const platformHandle = rawHandle || rawPlatformId;
        if (!platformId || !platformHandle) {
          this.sendJson(ws, { type: "ACCOUNT_ERROR", message: "Enter your Steam or Epic Games username / ID." });
          break;
        }

        const accountKey = `${platform}:${platformId.toLowerCase()}`;
        const pinHash = pin ? await hashSyncPin(pin, accountKey) : "";
        const now = Date.now();
        const existingAcct = this.ctx.storage.sql
          .exec("SELECT * FROM accounts WHERE account_key = ?", accountKey)
          .toArray()[0];

        if (existingAcct) {
          // Cross-device sign-in! Verify either matching Sync PIN OR locally verified native SteamID64 / Epic EOS ID
          const isStrongNativeId =
            localVerified &&
            ((platform === "steam" && /^7656\d{13}$/.test(platformId)) ||
              (platform === "epic" && /^[a-f0-9]{16,64}$/i.test(platformId)));
          const pinOk = !existingAcct.pin_hash || (pinHash && pinHash === existingAcct.pin_hash);

          if (!pinOk && !isStrongNativeId) {
            this.sendJson(ws, {
              type: "ACCOUNT_ERROR",
              message: "That Steam/Epic account already exists — enter its Sync PIN to sign in on this device.",
            });
            break;
          }

          const targetUserId = existingAcct.user_id;
          // Remove the temporary unlinked device's duplicate leaderboard row if switching to canonical userId
          if (targetUserId !== me.userId) {
            this.ctx.storage.sql.exec("DELETE FROM leaderboard WHERE user_id = ? AND is_bot = 0", me.userId);
          }

          const nextDisplayName = String(msg.displayName || platformHandle).trim().slice(0, 24) || platformHandle;
          this.ctx.storage.sql.exec(
            `UPDATE users SET display_name = ?, platform = ?, platform_id = ?, platform_handle = ?, verified = 1 WHERE user_id = ?`,
            nextDisplayName,
            platform,
            platformId,
            platformHandle,
            targetUserId
          );
          if (pinHash && !existingAcct.pin_hash) {
            this.ctx.storage.sql.exec(
              "UPDATE accounts SET pin_hash = ?, platform_handle = ?, updated_at = ? WHERE account_key = ?",
              pinHash,
              platformHandle,
              now,
              accountKey
            );
          } else {
            this.ctx.storage.sql.exec(
              "UPDATE accounts SET platform_handle = ?, updated_at = ? WHERE account_key = ?",
              platformHandle,
              now,
              accountKey
            );
          }

          ws.serializeAttachment({ userId: targetUserId });
          const targetProfile = this.getUser(targetUserId);
          let cloudCareer = null;
          if (existingAcct.career_json) {
            try {
              cloudCareer = JSON.parse(existingAcct.career_json);
            } catch {}
          }
          if (targetProfile) {
            this.upsertLeaderboard(targetProfile, {
              platform,
              platformId,
              platformHandle,
              verified: true,
            });
          }
          const room = this.findSquadByUser(targetUserId);
          this.sendJson(ws, {
            type: "ACCOUNT_VERIFIED",
            mode: "signed_in",
            profile: targetProfile,
            seasonEpoch: CURRENT_SEASON_EPOCH,
            cloudCareer,
            friends: this.getFriendViews(targetUserId),
            friendRequests: this.getFriendRequestsFor(targetUserId),
            squad: room ? this.serializeSquad(room) : null,
            leaderboard: this.getLeaderboard(),
            tournaments: this.loadAllTournaments(),
          });
          this.broadcastLeaderboard();
          break;
        }

        // First-time verification: link this Steam/Epic identity to the user's current profile
        const nextDisplayName = String(msg.displayName || platformHandle).trim().slice(0, 24) || me.displayName;
        // Remove any previous account link for this user_id if switching platform
        this.ctx.storage.sql.exec("DELETE FROM accounts WHERE user_id = ?", me.userId);
        this.ctx.storage.sql.exec(
          `INSERT INTO accounts (account_key, user_id, platform, platform_id, platform_handle, pin_hash, career_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          accountKey,
          me.userId,
          platform,
          platformId,
          platformHandle,
          pinHash,
          msg.careerJson ? JSON.stringify(msg.careerJson) : "",
          now,
          now
        );
        this.ctx.storage.sql.exec(
          `UPDATE users SET display_name = ?, platform = ?, platform_id = ?, platform_handle = ?, verified = 1 WHERE user_id = ?`,
          nextDisplayName,
          platform,
          platformId,
          platformHandle,
          me.userId
        );
        const updatedProfile = this.getUser(me.userId);
        if (updatedProfile) {
          this.upsertLeaderboard(updatedProfile, {
            ...(msg.careerStats || {}),
            platform,
            platformId,
            platformHandle,
            verified: true,
          });
        }
        const room = this.findSquadByUser(me.userId);
        this.sendJson(ws, {
          type: "ACCOUNT_VERIFIED",
          mode: "linked",
          profile: updatedProfile,
          seasonEpoch: CURRENT_SEASON_EPOCH,
          cloudCareer: msg.careerJson || null,
          friends: this.getFriendViews(me.userId),
          friendRequests: this.getFriendRequestsFor(me.userId),
          squad: room ? this.serializeSquad(room) : null,
          leaderboard: this.getLeaderboard(),
          tournaments: this.loadAllTournaments(),
        });
        this.broadcastLeaderboard();
        break;
      }

      case "SYNC_CLOUD_CAREER": {
        if (msg.career && typeof msg.career === "object") {
          this.ctx.storage.sql.exec(
            "UPDATE accounts SET career_json = ?, updated_at = ? WHERE user_id = ?",
            JSON.stringify(msg.career),
            Date.now(),
            me.userId
          );
        }
        break;
      }

      case "QUICK_QUEUE_JOIN": {
        this.pruneStaleQuickQueue();
        const mode = normalizeMode(msg.mode || "2v2", "2v2");
        const teamSize = mode === "1v1" ? 1 : mode === "2v2" ? 2 : 3;
        const rawPlaylist = String(msg.playlist || `ranked_${mode}`).trim().toLowerCase();
        // STRICT SEPARATION: Casual ONLY matches Casual; Ranked ONLY matches Ranked!
        const isCasual = rawPlaylist.startsWith("casual");
        const playlist = `${isCasual ? "casual" : "ranked"}_${mode}`;
        const matchFormat = msg.matchFormat === "short" ? "short" : "long";
        const mmr = Math.max(100, Math.min(2500, Math.round(Number(msg.mmr || 600))));
        const arena = String(msg.arena || "RANDOM_ALL");
        const mySquad = this.findSquadByUser(me.userId);
        const squadId = mySquad?.squadId || "";
        const rawMembers = mySquad
          ? [
              me.userId,
              ...mySquad.members
                .filter((m) => m.userId !== me.userId && m.team !== "spectator")
                .map((m) => m.userId),
            ]
          : [me.userId];
        const memberIds = rawMembers.slice(0, teamSize);
        const now = Date.now();

        // Insert into queue bucket first, then run the unified team-packing matchmaker!
        this.ctx.storage.sql.exec(
          `INSERT OR REPLACE INTO quick_queue
           (user_id, display_name, platform, platform_handle, verified, playlist, mode, mmr, arena, squad_id, member_ids_json, match_format, joined_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          me.userId,
          me.displayName,
          me.platform || "",
          me.platformHandle || "",
          me.verified ? 1 : 0,
          playlist,
          mode,
          mmr,
          arena,
          squadId,
          JSON.stringify(memberIds),
          matchFormat,
          now
        );

        await this.evaluateQuickQueueTickForUser(me.userId);
        break;
      }

      case "QUICK_QUEUE_POLL": {
        await this.evaluateQuickQueueTickForUser(me.userId);
        break;
      }

      case "QUICK_QUEUE_LEAVE": {
        this.ctx.storage.sql.exec("DELETE FROM quick_queue WHERE user_id = ?", me.userId);
        this.sendJson(ws, { type: "QUICK_QUEUE_STATUS", queued: false, onlineInQueue: 0, totalInQueue: 0 });
        this.broadcastQuickQueueCounts();
        break;
      }

      case "PUBLISH_QUICK_MATCH": {
        const matchId = String(msg.matchId || "");
        const row = this.ctx.storage.sql
          .exec("SELECT data_json FROM quick_matches WHERE match_id = ?", matchId)
          .toArray()[0];
        if (!row) break;
        const qm = JSON.parse(row.data_json);
        if (qm.hostUserId !== me.userId) break;
        const onlineMap = this.getOnlineSocketMap();
        const teamAssignments = {};
        for (const uid of qm.blueUserIds || []) teamAssignments[uid] = "blue";
        for (const uid of qm.orangeUserIds || []) teamAssignments[uid] = "orange";
        const canonicalKeyB64 =
          qm.sessionKeyB64 || (await this.deriveMatchSessionKeyB64(matchId));
        qm.sessionKeyB64 = canonicalKeyB64;
        qm.teamAssignments = teamAssignments;
        qm.joinedUserIds = Array.from(new Set([...(qm.joinedUserIds || []), me.userId]));
        qm.released = false;
        this.ctx.storage.sql.exec(
          "UPDATE quick_matches SET data_json = ? WHERE match_id = ?",
          JSON.stringify(qm),
          matchId
        );
        const enrichedMatch = {
          ...(msg.match || {}),
          matchId,
          quickMatchId: matchId,
          sessionKeyB64: canonicalKeyB64,
          hostUserId: me.userId,
          teamAssignments,
          launchedAt: Date.now(),
          waitForAllPlayers: true,
        };
        const targets = [...(qm.blueUserIds || []), ...(qm.orangeUserIds || [])].filter((id) => id !== me.userId);
        for (const tid of targets) {
          const tws = onlineMap.get(tid);
          if (tws) {
            this.sendJson(tws, {
              type: "QUICK_MATCH_READY",
              matchId,
              match: enrichedMatch,
            });
          }
        }
        break;
      }

      case "MATCH_PLAYER_JOINED": {
        const matchId = String(msg.matchId || "").trim();
        const onlineMap = this.getOnlineSocketMap();
        if (matchId) {
          const row = this.ctx.storage.sql
            .exec("SELECT data_json FROM quick_matches WHERE match_id = ?", matchId)
            .toArray()[0];
          if (row) {
            const qm = JSON.parse(row.data_json);
            const expectedUserIds = Array.from(
              new Set([...(qm.blueUserIds || []), ...(qm.orangeUserIds || [])])
            );
            if (!expectedUserIds.includes(me.userId)) break;
            const joinedSet = new Set([...(qm.joinedUserIds || []), qm.hostUserId, me.userId].filter(Boolean));
            qm.joinedUserIds = Array.from(joinedSet);
            const allJoined = expectedUserIds.every((id) => joinedSet.has(id));
            const shouldRelease = allJoined && !qm.released;
            if (shouldRelease) qm.released = true;
            this.ctx.storage.sql.exec(
              "UPDATE quick_matches SET data_json = ? WHERE match_id = ?",
              JSON.stringify(qm),
              matchId
            );
            for (const uid of expectedUserIds) {
              const tws = onlineMap.get(uid);
              if (!tws) continue;
              this.sendJson(tws, {
                type: "MATCH_JOIN_PROGRESS",
                matchId,
                joinedCount: qm.joinedUserIds.length,
                expectedCount: expectedUserIds.length,
                allJoined,
              });
              if (shouldRelease) {
                this.sendJson(tws, {
                  type: "MATCH_ALL_PLAYERS_READY",
                  matchId,
                  teamAssignments: qm.teamAssignments || {},
                });
              }
            }
            break;
          }
        }
        // Squad match fallback coordination
        const room = this.findSquadByUser(me.userId);
        if (room && room.activeMatch) {
          const joined = new Set([...(room.activeMatch.joinedUserIds || []), room.hostUserId, me.userId].filter(Boolean));
          room.activeMatch.joinedUserIds = Array.from(joined);
          const expectedIds = room.members.map((m) => m.userId);
          const allJoined = expectedIds.every((id) => joined.has(id));
          const shouldRelease = allJoined && !room.activeMatch.released;
          if (shouldRelease) room.activeMatch.released = true;
          this.saveSquad(room);
          for (const uid of expectedIds) {
            const tws = onlineMap.get(uid);
            if (!tws) continue;
            this.sendJson(tws, {
              type: "MATCH_JOIN_PROGRESS",
              squadId: room.squadId,
              joinedCount: room.activeMatch.joinedUserIds.length,
              expectedCount: expectedIds.length,
              allJoined,
            });
            if (shouldRelease) {
              this.sendJson(tws, {
                type: "MATCH_ALL_PLAYERS_READY",
                squadId: room.squadId,
                teamAssignments: room.activeMatch.teamAssignments || {},
              });
            }
          }
        }
        break;
      }

      case "MATCH_ABORT": {
        const matchId = String(msg.matchId || "").trim();
        const reason = String(msg.reason || `${me.displayName} could not join the server — match cancelled (0 MMR lost).`).slice(0, 180);
        const onlineMap = this.getOnlineSocketMap();

        // 1. Check Quick Matches (by matchId or any active quick match containing me.userId)
        const qRows = matchId
          ? this.ctx.storage.sql.exec("SELECT match_id, data_json FROM quick_matches WHERE match_id = ?", matchId).toArray()
          : this.ctx.storage.sql.exec("SELECT match_id, data_json FROM quick_matches").toArray();
        for (const row of qRows) {
          try {
            const qm = JSON.parse(row.data_json);
            const participants = Array.from(new Set([...(qm.blueUserIds || []), ...(qm.orangeUserIds || [])]));
            if (!participants.includes(me.userId)) continue;
            this.ctx.storage.sql.exec("DELETE FROM quick_matches WHERE match_id = ?", row.match_id);
            this.releaseServerPoolForUsers(participants);
            for (const uid of participants) {
              if (uid === me.userId) continue;
              const tws = onlineMap.get(uid);
              if (tws) {
                this.sendJson(tws, {
                  type: "MATCH_ABORTED",
                  matchId: row.match_id,
                  reason,
                });
              }
            }
          } catch {}
        }

        // 2. Also abort active Squad match if in launching/in_match state
        const room = this.findSquadByUser(me.userId);
        if (room && (room.status === "launching" || room.status === "in_match")) {
          room.activeMatch = null;
          room.memberLoadState = null;
          room.queueState = null;
          room.status = "lobby";
          for (const m of room.members) m.ready = false;
          this.saveSquad(room);
          for (const m of room.members) {
            if (m.userId === me.userId) continue;
            const tws = onlineMap.get(m.userId);
            if (tws) {
              this.sendJson(tws, {
                type: "MATCH_ABORTED",
                squadId: room.squadId,
                reason,
              });
            }
          }
          this.broadcastSquad(room);
        }
        break;
      }

      case "ADD_FRIEND": {
        const rawCode = String(msg.friendCode || "").trim().toUpperCase();
        const rawTargetId = String(msg.targetUserId || "").trim();
        const target = rawTargetId ? this.getUser(rawTargetId) : this.getUserByFriendCode(rawCode);
        if (!target) {
          this.sendJson(ws, {
            type: "ERROR",
            message: rawCode
              ? `No Kickoff Hub player found with friend code "${rawCode}".`
              : "Player not found.",
          });
          return;
        }
        if (target.userId === me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "You cannot add yourself as a friend." });
          return;
        }
        const alreadyFriends = this.getFriendIds(me.userId).includes(target.userId);
        if (alreadyFriends) {
          this.sendJson(ws, {
            type: "ERROR",
            message: `You are already friends with ${target.displayName}.`,
          });
          return;
        }

        // If target already sent us a pending request, accept it immediately!
        const reverseReq = this.ctx.storage.sql
          .exec(
            "SELECT request_id FROM friend_requests WHERE from_user_id = ? AND to_user_id = ?",
            target.userId,
            me.userId
          )
          .toArray()[0];
        if (reverseReq) {
          this.ctx.storage.sql.exec("DELETE FROM friend_requests WHERE request_id = ?", reverseReq.request_id);
          this.ctx.storage.sql.exec("INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)", me.userId, target.userId);
          this.ctx.storage.sql.exec("INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)", target.userId, me.userId);
          this.pushFriendsTo(me.userId);
          this.pushFriendsTo(target.userId);
          this.pushFriendRequestsTo(me.userId);
          this.pushFriendRequestsTo(target.userId);
          const payload = {
            type: "FRIEND_REQUEST_ACCEPTED",
            friend: {
              userId: target.userId,
              displayName: target.displayName,
              friendCode: target.friendCode,
            },
          };
          this.sendJson(ws, payload);
          const targetWs = this.getOnlineSocketMap().get(target.userId);
          if (targetWs) {
            this.sendJson(targetWs, {
              type: "FRIEND_REQUEST_ACCEPTED",
              friend: { userId: me.userId, displayName: me.displayName, friendCode: me.friendCode },
            });
          }
          break;
        }

        const existingReq = this.ctx.storage.sql
          .exec(
            "SELECT request_id FROM friend_requests WHERE from_user_id = ? AND to_user_id = ?",
            me.userId,
            target.userId
          )
          .toArray()[0];
        if (existingReq) {
          this.sendJson(ws, {
            type: "ERROR",
            message: `Friend request already sent to ${target.displayName} (waiting for accept).`,
          });
          return;
        }

        const requestId = `fr-${crypto.randomUUID().slice(0, 8)}`;
        const now = Date.now();
        this.ctx.storage.sql.exec(
          "INSERT INTO friend_requests (request_id, from_user_id, to_user_id, created_at) VALUES (?, ?, ?, ?)",
          requestId,
          me.userId,
          target.userId,
          now
        );
        this.pushFriendRequestsTo(me.userId);
        this.pushFriendRequestsTo(target.userId);
        this.sendJson(ws, {
          type: "FRIEND_REQUEST_SENT",
          requestId,
          target: {
            userId: target.userId,
            displayName: target.displayName,
            friendCode: target.friendCode,
          },
        });
        const targetWs = this.getOnlineSocketMap().get(target.userId);
        if (targetWs) {
          this.sendJson(targetWs, {
            type: "FRIEND_REQUEST_RECEIVED",
            request: {
              requestId,
              fromUserId: me.userId,
              fromDisplayName: me.displayName,
              fromFriendCode: me.friendCode,
              fromAvatarColor: me.avatarColor,
              fromPlatform: me.platform,
              fromPlatformHandle: me.platformHandle,
              createdAt: now,
            },
          });
        }
        break;
      }

      case "RESPOND_FRIEND_REQUEST": {
        const requestId = String(msg.requestId || "").trim();
        const accept = Boolean(msg.accept);
        const row = this.ctx.storage.sql
          .exec("SELECT * FROM friend_requests WHERE request_id = ?", requestId)
          .toArray()[0];
        if (!row || row.to_user_id !== me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "Friend request not found or already handled." });
          return;
        }
        this.ctx.storage.sql.exec("DELETE FROM friend_requests WHERE request_id = ?", requestId);
        const sender = this.getUser(row.from_user_id);
        const senderWs = this.getOnlineSocketMap().get(row.from_user_id);

        if (accept && sender) {
          this.ctx.storage.sql.exec("INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)", me.userId, sender.userId);
          this.ctx.storage.sql.exec("INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)", sender.userId, me.userId);
          this.pushFriendsTo(me.userId);
          this.pushFriendsTo(sender.userId);
          this.sendJson(ws, {
            type: "FRIEND_REQUEST_ACCEPTED",
            friend: { userId: sender.userId, displayName: sender.displayName, friendCode: sender.friendCode },
          });
          if (senderWs) {
            this.sendJson(senderWs, {
              type: "FRIEND_REQUEST_ACCEPTED",
              friend: { userId: me.userId, displayName: me.displayName, friendCode: me.friendCode },
            });
          }
        } else {
          this.sendJson(ws, {
            type: "FRIEND_REQUEST_DECLINED",
            requestId,
            byMe: true,
            otherName: sender?.displayName || "Player",
          });
          if (senderWs) {
            this.sendJson(senderWs, {
              type: "FRIEND_REQUEST_DECLINED",
              requestId,
              byMe: false,
              otherName: me.displayName,
            });
          }
        }
        this.pushFriendRequestsTo(me.userId);
        if (sender) this.pushFriendRequestsTo(sender.userId);
        break;
      }

      case "CREATE_SQUAD": {
        this.removeUserFromSquad(me.userId);
        const existingInvites = new Set(this.loadAllSquads().map((s) => s.inviteCode));
        const room = {
          squadId: crypto.randomUUID(),
          inviteCode: generateInviteCode(existingInvites),
          hostUserId: me.userId,
          privacy: ["invite_only", "friends_only", "open", "code_join"].includes(msg.privacy)
            ? msg.privacy
            : "invite_only",
          invitedUserIds: [],
          status: "lobby",
          tieBreakMode: msg.tieBreakMode === "host" ? "host" : "random",
          members: [
            {
              userId: me.userId,
              displayName: me.displayName,
              friendCode: me.friendCode,
              avatarColor: me.avatarColor,
              ready: true,
              team: "blue",
            },
          ],
          lockedResult: null,
          matchConfig: null,
          activeMatch: null,
        };
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "JOIN_SQUAD": {
        const lookup = String(msg.inviteCode || msg.squadId || "").trim();
        const room = this.findSquadByLookup(lookup);
        if (!room) {
          this.sendJson(ws, {
            type: "ERROR",
            message: `Private squad "${lookup.toUpperCase()}" was not found or closed.`,
          });
          return;
        }
        const alreadyIn = room.members.some((m) => m.userId === me.userId);
        if (!alreadyIn) {
          const privacy = room.privacy || "invite_only";
          const invitedList = Array.isArray(room.invitedUserIds) ? room.invitedUserIds : [];
          if (privacy === "invite_only" && !invitedList.includes(me.userId)) {
            this.sendJson(ws, {
              type: "ERROR",
              message: "This squad is Private (Invite-Only). Ask the Party Leader to invite you.",
            });
            return;
          }
          if (privacy === "friends_only" || privacy === "open") {
            const leaderFriends = this.getFriendIds(room.hostUserId);
            if (!leaderFriends.includes(me.userId) && !invitedList.includes(me.userId)) {
              this.sendJson(ws, {
                type: "ERROR",
                message: "This party is Open to Friends only. Add the Party Leader as a friend first.",
              });
              return;
            }
          }
          if (room.members.length >= 6) {
            this.sendJson(ws, { type: "ERROR", message: "Squad is full (max 6 players)." });
            return;
          }
        }
        this.removeUserFromSquad(me.userId);
        const refreshed = this.findSquadByLookup(room.squadId);
        if (!refreshed) return;
        const blueCount = refreshed.members.filter((m) => m.team === "blue").length;
        refreshed.members.push({
          userId: me.userId,
          displayName: me.displayName,
          friendCode: me.friendCode,
          avatarColor: me.avatarColor,
          ready: false,
          team: blueCount < 3 ? "blue" : "orange",
        });
        refreshed.invitedUserIds = (refreshed.invitedUserIds || []).filter((id) => id !== me.userId);
        this.saveSquad(refreshed);
        this.broadcastSquad(refreshed);
        break;
      }

      case "LEAVE_SQUAD": {
        this.removeUserFromSquad(me.userId);
        break;
      }

      case "INVITE_FRIEND": {
        const rawTargetId = String(msg.targetUserId || "").trim();
        const rawFriendCode = String(msg.friendCode || "").trim().toUpperCase();
        const targetUser = rawTargetId ? this.getUser(rawTargetId) : this.getUserByFriendCode(rawFriendCode);
        if (!targetUser) {
          this.sendJson(ws, {
            type: "ERROR",
            message: rawFriendCode
              ? `No player found with code "${rawFriendCode}".`
              : "Target player not found.",
          });
          return;
        }
        if (targetUser.userId === me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "You cannot invite yourself." });
          return;
        }
        const targetId = targetUser.userId;
        let room = this.findSquadByUser(me.userId);
        if (!room) {
          // Auto-create a private squad so inviting anyone works in 1 click!
          const existingInvites = new Set(this.loadAllSquads().map((s) => s.inviteCode));
          room = {
            squadId: crypto.randomUUID(),
            inviteCode: generateInviteCode(existingInvites),
            hostUserId: me.userId,
            privacy: "invite_only",
            invitedUserIds: [],
            status: "lobby",
            tieBreakMode: "random",
            members: [
              {
                userId: me.userId,
                displayName: me.displayName,
                friendCode: me.friendCode,
                avatarColor: me.avatarColor,
                ready: true,
                team: "blue",
              },
            ],
            lockedResult: null,
            matchConfig: null,
            activeMatch: null,
          };
          this.saveSquad(room);
          this.broadcastSquad(room);
        }
        if ((room.privacy || "invite_only") === "invite_only" && room.hostUserId !== me.userId) {
          this.sendJson(ws, {
            type: "ERROR",
            message: "Only the Party Leader can invite players to an Invite-Only squad.",
          });
          return;
        }
        const targetWs = this.getOnlineSocketMap().get(targetId);
        if (!targetWs) {
          this.sendJson(ws, { type: "ERROR", message: `${targetUser.displayName} is currently offline.` });
          return;
        }
        if (!Array.isArray(room.invitedUserIds)) room.invitedUserIds = [];
        if (!room.invitedUserIds.includes(targetId)) {
          room.invitedUserIds.push(targetId);
          this.saveSquad(room);
        }
        this.sendJson(targetWs, {
          type: "SQUAD_INVITE",
          fromUserId: me.userId,
          fromDisplayName: me.displayName,
          fromFriendCode: me.friendCode,
          fromPlatform: me.platform,
          fromPlatformHandle: me.platformHandle,
          squadId: room.squadId,
          inviteCode: room.inviteCode,
          memberCount: room.members.length,
        });
        this.pushFriendsTo(targetId);
        this.sendJson(ws, {
          type: "INVITE_SENT",
          targetUserId: targetId,
          targetDisplayName: targetUser.displayName,
        });
        break;
      }

      case "DECLINE_SQUAD_INVITE": {
        const squadId = String(msg.squadId || "").trim();
        const fromUserId = String(msg.fromUserId || "").trim();
        const room = squadId ? this.findSquadByLookup(squadId) : null;
        if (room && Array.isArray(room.invitedUserIds)) {
          room.invitedUserIds = room.invitedUserIds.filter((id) => id !== me.userId);
          this.saveSquad(room);
        }
        const inviterWs = fromUserId ? this.getOnlineSocketMap().get(fromUserId) : null;
        if (inviterWs) {
          this.sendJson(inviterWs, {
            type: "SQUAD_INVITE_DECLINED",
            byUserId: me.userId,
            byDisplayName: me.displayName,
          });
        }
        break;
      }

      case "TRANSFER_LEADER": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "Only the Party Leader can transfer leadership." });
          return;
        }
        const targetId = String(msg.targetUserId || "");
        const targetMember = room.members.find((m) => m.userId === targetId);
        if (!targetMember) {
          this.sendJson(ws, { type: "ERROR", message: "Selected player is not in your squad." });
          return;
        }
        room.hostUserId = targetId;
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "KICK_MEMBER": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "Only the Party Leader can kick squad members." });
          return;
        }
        const targetId = String(msg.targetUserId || "");
        if (!targetId || targetId === me.userId) return;
        room.members = room.members.filter((m) => m.userId !== targetId);
        room.invitedUserIds = (room.invitedUserIds || []).filter((id) => id !== targetId);
        this.saveSquad(room);
        const targetWs = this.getOnlineSocketMap().get(targetId);
        this.sendJson(targetWs, { type: "SQUAD_UPDATE", squad: null });
        this.sendJson(targetWs, { type: "ERROR", message: "You were removed from the squad by the Party Leader." });
        this.broadcastSquad(room);
        this.notifyFriendsOf(targetId);
        break;
      }

      case "SET_SQUAD_PRIVACY": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "Only the Party Leader can change lobby privacy." });
          return;
        }
        if (["invite_only", "friends_only", "open", "code_join"].includes(msg.privacy)) {
          room.privacy = msg.privacy;
          this.saveSquad(room);
          this.broadcastSquad(room);
          this.notifyFriendsOf(me.userId);
        }
        break;
      }

      case "SET_SQUAD_CONFIG": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        room.matchConfig = msg.matchConfig && typeof msg.matchConfig === "object" ? msg.matchConfig : null;
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "SHUFFLE_LINEUP": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "Only the Party Leader can shuffle players." });
          return;
        }
        const tally = tallyVotes(room.members, room.hostUserId, room.tieBreakMode);
        const mode = normalizeMode(
          msg.mode,
          normalizeMode(room.matchConfig?.mode || tally.mode, "3v3")
        );
        const slots = parseBlueSlots(mode);

        // Cryptographically fair Fisher-Yates shuffle across all squad members
        const ids = room.members.map((m) => m.userId);
        for (let i = ids.length - 1; i > 0; i--) {
          const j = randomInt(0, i + 1);
          const tmp = ids[i];
          ids[i] = ids[j];
          ids[j] = tmp;
        }
        const playingNames = [];
        const spectatingNames = [];
        if (msg.pvp && ids.length >= 2) {
          const blueId = ids[0];
          const orangeId = ids[1];
          for (const m of room.members) {
            if (m.userId === blueId) {
              m.team = "blue";
              playingNames.push(`${m.displayName} (Blue)`);
            } else if (m.userId === orangeId) {
              m.team = "orange";
              playingNames.push(`${m.displayName} (Orange)`);
            } else {
              m.team = "spectator";
              spectatingNames.push(m.displayName);
            }
          }
          room.matchConfig = { ...(room.matchConfig || {}), mode: "1v1" };
        } else {
          const playingSet = new Set(ids.slice(0, Math.min(slots, ids.length)));
          for (const m of room.members) {
            if (playingSet.has(m.userId)) {
              m.team = "blue";
              playingNames.push(m.displayName);
            } else {
              m.team = "spectator";
              spectatingNames.push(m.displayName);
            }
          }
          room.matchConfig = { ...(room.matchConfig || {}), mode };
        }
        this.saveSquad(room);
        const onlineMap = this.getOnlineSocketMap();
        for (const m of room.members) {
          this.sendJson(onlineMap.get(m.userId), {
            type: "LINEUP_SHUFFLED",
            mode,
            playingNames,
            spectatingNames,
          });
        }
        this.broadcastSquad(room);
        break;
      }

      case "SET_LINEUP_PLAYERS": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "Only the Party Leader can choose playing members." });
          return;
        }
        const playingIds = new Set(
          Array.isArray(msg.playingUserIds) ? msg.playingUserIds.map((x) => String(x)) : []
        );
        for (const m of room.members) {
          m.team = playingIds.has(m.userId) ? "blue" : "spectator";
        }
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "CAST_VOTE": {
        const room = this.findSquadByUser(me.userId);
        if (!room) {
          this.sendJson(ws, { type: "ERROR", message: "Join or create a squad to vote." });
          return;
        }
        const member = room.members.find((m) => m.userId === me.userId);
        if (!member) return;
        member.vote = {
          mode: normalizeMode(msg.mode, "3v3"),
          difficulty: ["easy", "medium", "hard"].includes(msg.difficulty) ? msg.difficulty : "medium",
          hardSubTier: msg.hardSubTier === "ssl" ? "ssl" : "gc",
          arena: typeof msg.arena === "string" && msg.arena ? msg.arena : "Stadium_P",
          transport: msg.transport === "rockethost" ? "rockethost" : "p2p",
          preferredBot: typeof msg.preferredBot === "string" ? msg.preferredBot.trim().slice(0, 48) : "",
        };
        room.status = "voting";
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "SET_TEAM": {
        const room = this.findSquadByUser(me.userId);
        if (!room) return;
        const targetId =
          typeof msg.targetUserId === "string" && room.hostUserId === me.userId
            ? msg.targetUserId
            : me.userId;
        const member = room.members.find((m) => m.userId === targetId);
        if (!member) return;
        if (["blue", "orange", "spectator"].includes(msg.team)) {
          member.team = msg.team;
          this.saveSquad(room);
          this.broadcastSquad(room);
        }
        break;
      }

      case "TOGGLE_READY": {
        const room = this.findSquadByUser(me.userId);
        if (!room) return;
        const member = room.members.find((m) => m.userId === me.userId);
        if (!member) return;
        member.ready = typeof msg.ready === "boolean" ? msg.ready : !member.ready;
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "LOCK_VOTE": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        const tally = tallyVotes(room.members, room.hostUserId, room.tieBreakMode);
        room.lockedResult = {
          mode: tally.mode,
          difficulty: tally.difficulty,
          hardSubTier: tally.hardSubTier,
          arena: tally.arena,
          transport: tally.transport,
          wasTieBreak: tally.wasTieBreak,
        };
        room.status = "launching";
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "BEGIN_QUEUE": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        room.queueState = {
          active: true,
          playlist: String(msg.playlist || "ranked_2v2").slice(0, 32),
          mode: normalizeMode(msg.mode, "2v2"),
          targetMmr: Math.max(100, Math.min(2500, Math.round(Number(msg.targetMmr) || 600))),
          startedAt: Date.now(),
          phase: msg.phase === "found" ? "found" : "searching",
        };
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "CANCEL_QUEUE": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        room.queueState = null;
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "REQUEST_SQUAD_MATCH_TICKET": {
        const room = this.findSquadByUser(me.userId);
        const matchId = `sqm-${crypto.randomUUID().slice(0, 8)}`;
        const sessionKeyB64 = await this.deriveMatchSessionKeyB64(matchId);
        if (room && room.hostUserId === me.userId) {
          room.currentMatchId = matchId;
          room.currentSessionKeyB64 = sessionKeyB64;
          room.status = "launching";
          room.activeMatch = null;
          room.queueState = null;
          room.memberLoadState = {};
          for (const m of room.members) {
            room.memberLoadState[m.userId] =
              m.userId === me.userId
                ? { progress: 10, loaded: false, stage: "starting_host" }
                : { progress: 5, loaded: false, stage: "waiting_for_host" };
          }
          this.saveSquad(room);
          this.broadcastSquad(room);
        }
        this.sendJson(ws, {
          type: "SQUAD_MATCH_TICKET",
          requestId: String(msg.requestId || ""),
          matchId,
          sessionKeyB64,
          hostUserId: me.userId,
        });
        break;
      }

      case "BEGIN_MATCH_LAUNCH": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        if (!room.currentMatchId) {
          room.currentMatchId = `sqm-${crypto.randomUUID().slice(0, 8)}`;
          room.currentSessionKeyB64 = await this.deriveMatchSessionKeyB64(room.currentMatchId);
        }
        room.status = "launching";
        room.activeMatch = null;
        room.queueState = null;
        room.memberLoadState = {};
        for (const m of room.members) {
          room.memberLoadState[m.userId] =
            m.userId === me.userId
              ? { progress: 10, loaded: false, stage: "starting_host" }
              : { progress: 5, loaded: false, stage: "waiting_for_host" };
        }
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "PLAYER_LOAD_STATUS": {
        const room = this.findSquadByUser(me.userId);
        if (!room) return;
        if (room.status !== "launching" && room.status !== "in_match") return;
        if (!room.memberLoadState || typeof room.memberLoadState !== "object") {
          room.memberLoadState = {};
        }
        const rawProg = Math.max(0, Math.min(100, Math.round(Number(msg.progress) || 0)));
        const loaded = Boolean(msg.loaded) || rawProg >= 100;
        room.memberLoadState[me.userId] = {
          progress: loaded ? 100 : rawProg,
          loaded,
          stage: typeof msg.stage === "string" ? msg.stage.slice(0, 48) : loaded ? "in_match" : "loading",
        };
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "PUBLISH_HOST_MATCH": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        const matchId =
          String(msg.match?.matchId || room.currentMatchId || "").trim() ||
          `sqm-${crypto.randomUUID().slice(0, 8)}`;
        const canonicalKeyB64 =
          room.currentSessionKeyB64 ||
          (msg.match?.sessionKeyB64 ? String(msg.match.sessionKeyB64) : await this.deriveMatchSessionKeyB64(matchId));
        room.currentMatchId = null;
        room.currentSessionKeyB64 = null;
        room.activeMatch = {
          ...(msg.match || {}),
          matchId,
          sessionKeyB64: canonicalKeyB64,
          hostUserId: me.userId,
          launchedAt: Date.now(),
          joinedUserIds: [me.userId],
          released: false,
          waitForAllPlayers: room.members.length > 1,
        };
        room.status = "in_match";
        if (!room.memberLoadState || typeof room.memberLoadState !== "object") {
          room.memberLoadState = {};
        }
        room.memberLoadState[me.userId] = { progress: 100, loaded: true, stage: "in_match" };
        for (const m of room.members) {
          if (m.userId !== me.userId && !room.memberLoadState[m.userId]?.loaded) {
            room.memberLoadState[m.userId] = {
              progress: Math.max(15, Number(room.memberLoadState[m.userId]?.progress) || 15),
              loaded: false,
              stage: "joining_host",
            };
          }
        }
        this.saveSquad(room);
        const onlineMap = this.getOnlineSocketMap();
        for (const m of room.members) {
          if (m.userId !== me.userId) {
            this.sendJson(onlineMap.get(m.userId), {
              type: "MATCH_READY",
              match: room.activeMatch,
            });
          }
        }
        this.broadcastSquad(room);
        break;
      }

      case "SQUAD_MATCH_COMPLETED": {
        const onlineMap = this.getOnlineSocketMap();
        const deliveredTo = new Set([me.userId]);
        const matchId = String(msg.matchId || "").trim();

        // 1. Deliver to all Quick-Queue PvP participants (1v1 / 2v2 / 3v3 Blue teammates + Orange opponents)
        const qRows = matchId
          ? this.ctx.storage.sql
              .exec("SELECT match_id, data_json FROM quick_matches WHERE match_id = ?", matchId)
              .toArray()
          : this.ctx.storage.sql.exec("SELECT match_id, data_json FROM quick_matches").toArray();
        for (const row of qRows) {
          try {
            const qm = JSON.parse(row.data_json);
            if (qm.hostUserId !== me.userId) continue;
            const mergedAssignments = {
              ...(qm.teamAssignments || {}),
              ...(msg.result?.teamAssignments || {}),
            };
            const mergedResult = {
              ...(msg.result || {}),
              teamAssignments: mergedAssignments,
            };
            const participants = Array.from(
              new Set([...(qm.blueUserIds || []), ...(qm.orangeUserIds || [])])
            );
            for (const uid of participants) {
              if (deliveredTo.has(uid)) continue;
              deliveredTo.add(uid);
              this.sendJson(onlineMap.get(uid), {
                type: "SQUAD_MATCH_COMPLETED",
                matchId: row.match_id,
                result: mergedResult,
              });
            }
            this.ctx.storage.sql.exec("DELETE FROM quick_matches WHERE match_id = ?", row.match_id);
            this.releaseServerPoolForUsers(participants);
          } catch {}
        }

        // 2. Also deliver to any Squad members & reset Squad back to lobby
        const room = this.findSquadByUser(me.userId);
        if (room && room.hostUserId === me.userId) {
          this.releaseServerPoolForUsers(room.members.map((m) => m.userId));
          room.activeMatch = null;
          room.memberLoadState = null;
          room.queueState = null;
          room.status = "lobby";
          for (const m of room.members) m.ready = false;
          this.saveSquad(room);
          for (const m of room.members) {
            if (deliveredTo.has(m.userId)) continue;
            deliveredTo.add(m.userId);
            this.sendJson(onlineMap.get(m.userId), {
              type: "SQUAD_MATCH_COMPLETED",
              result: msg.result,
            });
          }
          this.broadcastSquad(room);
        }
        break;
      }

      case "SET_BOT_PLAYSTYLE": {
        // Manual bot playstyle editing removed in v2.1.0 — bots adapt automatically to each player's Coach weak points!
        break;
      }

      case "END_MATCH": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        room.activeMatch = null;
        room.memberLoadState = null;
        room.queueState = null;
        room.status = "lobby";
        for (const m of room.members) m.ready = false;
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "SYNC_CAREER_STATS": {
        if (Number(msg.seasonEpoch ?? 0) < CURRENT_SEASON_EPOCH) {
          break;
        }
        this.upsertLeaderboard(me, msg);
        this.broadcastLeaderboard();
        break;
      }

      case "REPORT_BOT_MATCH_RESULTS": {
        const reportMatchId = String(msg.matchId || "").trim();
        if (reportMatchId) {
          if (this.processedBotMatchIds.has(reportMatchId)) break;
          this.processedBotMatchIds.add(reportMatchId);
          if (this.processedBotMatchIds.size > 250) {
            const first = this.processedBotMatchIds.values().next().value;
            if (first) this.processedBotMatchIds.delete(first);
          }
        }
        this.applyBotMatchResults(msg.updates || []);
        this.broadcastLeaderboard();
        break;
      }

      case "REPORT_BOT_FEEDBACK": {
        const verdict = String(msg.verdict || "fair").slice(0, 24);
        const botId = String(msg.botId || "").slice(0, 64);
        const botEngine = String(msg.botEngine || "").slice(0, 64);
        const gamertag = String(msg.gamertag || "").slice(0, 32);
        const mode = normalizeMode(msg.mode || "2v2", "2v2");
        if (botId || botEngine) {
          this.ctx.storage.sql.exec(
            `INSERT INTO bot_feedback (id, user_id, bot_id, bot_engine, gamertag, mode, verdict, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            `bf-${crypto.randomUUID().slice(0, 10)}`,
            me.userId,
            botId,
            botEngine,
            gamertag,
            mode,
            verdict,
            Date.now()
          );
        }
        break;
      }

      case "GET_LEADERBOARD": {
        this.sendJson(ws, { type: "LEADERBOARD_UPDATE", entries: this.getLeaderboard() });
        break;
      }

      case "GET_TOURNAMENTS": {
        this.sendJson(ws, { type: "TOURNAMENTS_UPDATE", tournaments: this.loadAllTournaments() });
        break;
      }

      case "CREATE_TOURNAMENT": {
        const mode = ["1v1", "2v2", "3v3"].includes(msg.mode) ? msg.mode : "2v2";
        const maxTeams = msg.maxTeams === 8 ? 8 : 4;
        const name =
          typeof msg.name === "string" && msg.name.trim()
            ? msg.name.trim().slice(0, 42)
            : `${mode.toUpperCase()} Championship Cup`;
        const mySquad = this.findSquadByUser(me.userId);
        const lbRow = this.getLeaderboard().find((e) => e.userId === me.userId);
        const myMmr =
          mode === "1v1"
            ? lbRow?.mmr1v1 ?? 600
            : mode === "2v2"
              ? lbRow?.mmr2v2 ?? 600
              : lbRow?.mmr3v3 ?? 600;
        const teamMembers =
          mySquad && mode !== "1v1"
            ? mySquad.members.slice(0, mode === "2v2" ? 2 : 3)
            : [{ userId: me.userId, displayName: me.displayName }];
        const creatorTeam = {
          teamId: `tm-${crypto.randomUUID().slice(0, 8)}`,
          name:
            teamMembers.length > 1
              ? `${teamMembers[0].displayName} & ${teamMembers.slice(1).map((m) => m.displayName).join(", ")}`
              : me.displayName,
          captainUserId: me.userId,
          memberIds: teamMembers.map((m) => m.userId),
          memberNames: teamMembers.map((m) => m.displayName),
          avgMmr: myMmr,
          isBotTeam: false,
        };
        const t = {
          tournamentId: `trn-${crypto.randomUUID().slice(0, 8)}`,
          name,
          mode,
          maxTeams,
          hostUserId: me.userId,
          hostName: me.displayName,
          status: "registration",
          createdAt: Date.now(),
          teams: [creatorTeam],
          matches: [],
          winnerTeam: null,
        };
        this.saveTournament(t);
        this.broadcastTournaments();
        break;
      }

      case "REGISTER_TOURNAMENT": {
        const t = this.getTournament(String(msg.tournamentId || ""));
        if (!t || t.status !== "registration") {
          this.sendJson(ws, { type: "ERROR", message: "Tournament is no longer open for registration." });
          return;
        }
        if (t.teams.some((tm) => tm.memberIds.includes(me.userId))) {
          this.sendJson(ws, { type: "ERROR", message: "You are already signed in to this tournament." });
          return;
        }
        if (t.teams.length >= t.maxTeams) {
          this.sendJson(ws, { type: "ERROR", message: "Tournament bracket is full." });
          return;
        }
        const mySquad = this.findSquadByUser(me.userId);
        const lbRow = this.getLeaderboard().find((e) => e.userId === me.userId);
        const myMmr =
          t.mode === "1v1"
            ? lbRow?.mmr1v1 ?? 600
            : t.mode === "2v2"
              ? lbRow?.mmr2v2 ?? 600
              : lbRow?.mmr3v3 ?? 600;
        const teamMembers =
          mySquad && t.mode !== "1v1"
            ? mySquad.members.slice(0, t.mode === "2v2" ? 2 : 3)
            : [{ userId: me.userId, displayName: me.displayName }];
        t.teams.push({
          teamId: `tm-${crypto.randomUUID().slice(0, 8)}`,
          name:
            teamMembers.length > 1
              ? `${teamMembers[0].displayName} & ${teamMembers.slice(1).map((m) => m.displayName).join(", ")}`
              : me.displayName,
          captainUserId: me.userId,
          memberIds: teamMembers.map((m) => m.userId),
          memberNames: teamMembers.map((m) => m.displayName),
          avgMmr: myMmr,
          isBotTeam: false,
        });
        this.saveTournament(t);
        this.broadcastTournaments();
        break;
      }

      case "LEAVE_TOURNAMENT": {
        const t = this.getTournament(String(msg.tournamentId || ""));
        if (!t || t.status !== "registration") return;
        t.teams = t.teams.filter((tm) => !tm.memberIds.includes(me.userId));
        this.saveTournament(t);
        this.broadcastTournaments();
        break;
      }

      case "START_TOURNAMENT": {
        const t = this.getTournament(String(msg.tournamentId || ""));
        if (!t || t.hostUserId !== me.userId || t.status !== "registration") {
          this.sendJson(ws, { type: "ERROR", message: "Only the tournament organizer can start the bracket." });
          return;
        }
        const avgMmr =
          t.teams.length > 0
            ? Math.round(t.teams.reduce((a, b) => a + (b.avgMmr || 600), 0) / t.teams.length)
            : 600;
        const botChallengerNames = [
          "zenlover123", "MustyFlick99", "KuxirPinch", "FlipResetAndy",
          "SquishySave", "SpeedflipPro", "OctaneMain_EU", "DoubleTapDan",
        ];
        let botIdx = 0;
        while (t.teams.length < t.maxTeams) {
          const bName = botChallengerNames[botIdx % botChallengerNames.length];
          botIdx += 1;
          t.teams.push({
            teamId: `bot-tm-${botIdx}`,
            name: t.mode === "1v1" ? bName : `${bName} Squad`,
            captainUserId: "",
            memberIds: [],
            memberNames: [bName],
            avgMmr: Math.max(200, avgMmr + randomInt(-45, 46)),
            isBotTeam: true,
          });
        }

        // Seed bracket so REAL signed-in players face each other when possible!
        const matches = [];
        const totalRounds = Math.log2(t.maxTeams);
        const r1Count = t.maxTeams / 2;
        for (let i = 0; i < r1Count; i++) {
          const teamA = t.teams[i * 2];
          const teamB = t.teams[i * 2 + 1];
          const bothBots = teamA.isBotTeam && teamB.isBotTeam;
          const scoreA = bothBots ? randomInt(1, 5) : 0;
          const scoreB = bothBots ? (scoreA >= 4 ? randomInt(0, 4) : scoreA + 1) : 0;
          matches.push({
            matchId: `r1-m${i + 1}`,
            round: 1,
            slot: i,
            teamA,
            teamB,
            scoreA,
            scoreB,
            winnerTeamId: bothBots ? (scoreA >= scoreB ? teamA.teamId : teamB.teamId) : null,
            status: bothBots ? "completed" : "ready",
          });
        }
        for (let r = 2; r <= totalRounds; r++) {
          const count = t.maxTeams / Math.pow(2, r);
          for (let i = 0; i < count; i++) {
            matches.push({
              matchId: `r${r}-m${i + 1}`,
              round: r,
              slot: i,
              teamA: null,
              teamB: null,
              scoreA: 0,
              scoreB: 0,
              winnerTeamId: null,
              status: "pending",
            });
          }
        }
        // Auto-propagate any bot-vs-bot Round 1 winners into Round 2
        for (const m of matches.filter((x) => x.round === 1 && x.winnerTeamId)) {
          const next = matches.find((x) => x.round === 2 && x.slot === Math.floor(m.slot / 2));
          if (next) {
            const winTeam = m.winnerTeamId === m.teamA.teamId ? m.teamA : m.teamB;
            if (m.slot % 2 === 0) next.teamA = winTeam;
            else next.teamB = winTeam;
            if (next.teamA && next.teamB) next.status = "ready";
          }
        }
        t.matches = matches;
        t.status = "in_progress";
        this.saveTournament(t);
        this.broadcastTournaments();
        break;
      }

      case "LAUNCH_TOURNAMENT_MATCH": {
        const t = this.getTournament(String(msg.tournamentId || ""));
        if (!t || t.status !== "in_progress") {
          this.sendJson(ws, { type: "ERROR", message: "Tournament is not currently active." });
          break;
        }
        const m = (t.matches || []).find((x) => x.matchId === msg.matchId);
        if (!m || m.status === "completed") {
          this.sendJson(ws, { type: "ERROR", message: "Tournament match is already completed." });
          break;
        }
        const teamAHumans = m.teamA?.isBotTeam ? [] : m.teamA?.memberIds || [];
        const teamBHumans = m.teamB?.isBotTeam ? [] : m.teamB?.memberIds || [];
        const allHumans = Array.from(new Set([...teamAHumans, ...teamBHumans]));
        if (!allHumans.includes(me.userId)) {
          this.sendJson(ws, { type: "ERROR", message: "You are not a participant in this bracket match." });
          break;
        }

        const onlineMap = this.getOnlineSocketMap();
        const now = Date.now();
        // Deterministic single-host election on the backend — eliminates dual-host collisions!
        const existingHostAlive =
          m.hostUserId &&
          onlineMap.has(m.hostUserId) &&
          m.hostAssignedAt &&
          now - Number(m.hostAssignedAt) < 90_000;
        if (!existingHostAlive) {
          const onlineTeamA = teamAHumans.find((uid) => onlineMap.has(uid));
          const onlineTeamB = teamBHumans.find((uid) => onlineMap.has(uid));
          m.hostUserId = onlineTeamA || onlineTeamB || me.userId;
          m.hostAssignedAt = now;
          m.publishedMatch = null;
        }

        const canonicalMatchId = m.backendMatchId || `trnm-${t.tournamentId}-${m.matchId}`;
        const sessionKeyB64 = m.sessionKeyB64 || (await this.deriveMatchSessionKeyB64(canonicalMatchId));
        const resolvedArena = m.arena || resolveBackendArena(msg.arena);
        m.backendMatchId = canonicalMatchId;
        m.sessionKeyB64 = sessionKeyB64;
        m.arena = resolvedArena;
        this.saveTournament(t);

        const teamAssignments = {};
        for (const uid of teamAHumans) teamAssignments[uid] = "blue";
        for (const uid of teamBHumans) teamAssignments[uid] = "orange";

        // Register in quick_matches so relay auth, join barrier, abort, and result sync work identically!
        if (allHumans.length > 1) {
          const qmRecord = {
            matchId: canonicalMatchId,
            sessionKeyB64,
            playlist: "tournament",
            mode: t.mode,
            matchFormat: "long",
            arena: resolvedArena,
            hostUserId: m.hostUserId,
            blueUserIds: teamAHumans,
            orangeUserIds: teamBHumans,
            teamAssignments,
            createdAt: now,
          };
          this.ctx.storage.sql.exec(
            "INSERT OR REPLACE INTO quick_matches (match_id, data_json, created_at) VALUES (?, ?, ?)",
            canonicalMatchId,
            JSON.stringify(qmRecord),
            now
          );
        }

        // If a non-host clicks while Host already published the server, send MATCH_READY immediately!
        if (me.userId !== m.hostUserId && m.publishedMatch) {
          this.sendJson(ws, {
            type: "MATCH_READY",
            match: m.publishedMatch,
          });
          break;
        }

        const liveBotMmrs = this.getBackendBotMmrs(t.mode);
        const hostInTeamA = teamAHumans.includes(m.hostUserId);
        const teamSize = t.mode === "1v1" ? 1 : t.mode === "2v2" ? 2 : 3;
        const oppTeamForHost = hostInTeamA ? m.teamB : m.teamA;

        for (const uid of allHumans) {
          const tws = onlineMap.get(uid);
          if (!tws) continue;
          const isHost = uid === m.hostUserId;
          this.sendJson(tws, {
            type: "TOURNAMENT_MATCH_ASSIGNED",
            role: isHost ? "host" : "client",
            matchId: canonicalMatchId,
            sessionKeyB64,
            hostUserId: m.hostUserId,
            tournamentId: t.tournamentId,
            tournamentMatchId: m.matchId,
            round: m.round,
            mode: t.mode,
            arena: resolvedArena,
            hostTeam: hostInTeamA ? "blue" : "orange",
            squadBlueHumans: Math.min(teamSize, teamAHumans.length),
            squadOrangeHumans: Math.min(teamSize, teamBHumans.length),
            allowedPeerIds: allHumans.filter((id) => id !== m.hostUserId),
            teamAssignments,
            targetMmr: Number(oppTeamForHost?.avgMmr || 600),
            opponentName: String(oppTeamForHost?.name || "Challenger"),
            liveBotMmrs,
          });
        }
        break;
      }

      case "PUBLISH_TOURNAMENT_MATCH": {
        const t = this.getTournament(String(msg.tournamentId || ""));
        if (!t) return;
        const m = (t.matches || []).find((x) => x.matchId === msg.matchId);
        if (!m) return;
        if (m.hostUserId && m.hostUserId !== me.userId) return;
        m.hostUserId = me.userId;
        const canonicalMatchId = m.backendMatchId || `trnm-${t.tournamentId}-${m.matchId}`;
        const canonicalKeyB64 =
          m.sessionKeyB64 || (await this.deriveMatchSessionKeyB64(canonicalMatchId));
        m.backendMatchId = canonicalMatchId;
        m.sessionKeyB64 = canonicalKeyB64;

        const onlineMap = this.getOnlineSocketMap();
        const allParticipants = [
          ...(m.teamA?.memberIds || []).map((id) => ({ id, team: "blue" })),
          ...(m.teamB?.memberIds || []).map((id) => ({ id, team: "orange" })),
        ];
        const teamAssignments = {};
        for (const p of allParticipants) teamAssignments[p.id] = p.team;
        const enrichedMatch = {
          ...(msg.match || {}),
          matchId: canonicalMatchId,
          quickMatchId: allParticipants.length > 1 ? canonicalMatchId : undefined,
          sessionKeyB64: canonicalKeyB64,
          hostUserId: me.userId,
          teamAssignments,
          tournamentId: t.tournamentId,
          tournamentMatchId: m.matchId,
          launchedAt: Date.now(),
          waitForAllPlayers: allParticipants.length > 1,
        };
        m.publishedMatch = enrichedMatch;
        this.saveTournament(t);

        if (allParticipants.length > 1) {
          const row = this.ctx.storage.sql
            .exec("SELECT data_json FROM quick_matches WHERE match_id = ?", canonicalMatchId)
            .toArray()[0];
          if (row) {
            try {
              const qm = JSON.parse(row.data_json);
              qm.joinedUserIds = [me.userId];
              qm.released = false;
              this.ctx.storage.sql.exec(
                "UPDATE quick_matches SET data_json = ? WHERE match_id = ?",
                JSON.stringify(qm),
                canonicalMatchId
              );
            } catch {}
          }
        }

        for (const p of allParticipants) {
          if (p.id !== me.userId) {
            this.sendJson(onlineMap.get(p.id), {
              type: "MATCH_READY",
              match: enrichedMatch,
            });
          }
        }
        break;
      }

      case "REPORT_TOURNAMENT_RESULT": {
        const t = this.getTournament(String(msg.tournamentId || ""));
        if (!t || t.status !== "in_progress") return;
        const m = (t.matches || []).find((x) => x.matchId === msg.matchId);
        if (!m || m.status === "completed") return;
        const allowedReporters = new Set([
          t.hostUserId,
          ...(m.teamA?.memberIds || []),
          ...(m.teamB?.memberIds || []),
        ]);
        if (!allowedReporters.has(me.userId)) return;
        const sA = Math.max(0, Math.round(Number(msg.scoreA) || 0));
        const sB = Math.max(0, Math.round(Number(msg.scoreB) || 0));
        const winnerTeam =
          msg.winnerTeamId === m.teamB?.teamId || sB > sA ? m.teamB : m.teamA;
        if (!winnerTeam) return;
        m.scoreA = sA;
        m.scoreB = sB;
        m.winnerTeamId = winnerTeam.teamId;
        m.status = "completed";

        const next = t.matches.find(
          (x) => x.round === m.round + 1 && x.slot === Math.floor(m.slot / 2)
        );
        if (next) {
          if (m.slot % 2 === 0) next.teamA = winnerTeam;
          else next.teamB = winnerTeam;
          if (next.teamA && next.teamB) {
            if (next.teamA.isBotTeam && next.teamB.isBotTeam) {
              next.scoreA = 3;
              next.scoreB = 2;
              next.winnerTeamId = next.teamA.teamId;
              next.status = "completed";
            } else {
              next.status = "ready";
            }
          }
        } else {
          // Grand Final finished -> crown Champion!
          t.status = "completed";
          t.winnerTeam = winnerTeam;
          for (const uid of winnerTeam.memberIds || []) {
            const prof = this.getUser(uid);
            if (prof) {
              const cur = this.getLeaderboard().find((e) => e.userId === uid);
              this.upsertLeaderboard(prof, { tournamentWins: (cur?.tournamentWins ?? 0) + 1 });
            }
          }
          this.broadcastLeaderboard();
        }
        this.saveTournament(t);
        this.broadcastTournaments();
        break;
      }

      case "LIVE_MATCH_PRESENCE": {
        if (!msg.active) {
          this.liveMatchPresence.delete(me.userId);
          this.releaseServerPoolForUsers([me.userId]);
          this.notifyFriendsOf(me.userId);
          break;
        }
        const mySq = this.findSquadByUser(me.userId);
        const hostId = String(msg.hostUserId || mySq?.hostUserId || me.userId);
        this.liveMatchPresence.set(me.userId, {
          playlist: String(msg.playlist || "ranked_2v2").slice(0, 32),
          mode: normalizeMode(msg.mode || "2v2", "2v2"),
          matchFormat: msg.matchFormat === "short" ? "short" : "long",
          arena: String(msg.arena || "Stadium_P").slice(0, 48),
          blueScore: Math.max(0, Math.min(99, Math.round(Number(msg.blueScore) || 0))),
          orangeScore: Math.max(0, Math.min(99, Math.round(Number(msg.orangeScore) || 0))),
          gameTimeRemaining: Math.max(0, Math.min(1200, Math.round(Number(msg.gameTimeRemaining) || 0))),
          isOvertime: Boolean(msg.isOvertime),
          spectatable: Boolean(msg.spectatable),
          hostUserId: hostId,
          updatedAt: Date.now(),
        });
        this.notifyFriendsOf(me.userId);
        break;
      }

      case "REQUEST_SPECTATE_FRIEND": {
        const targetId = String(msg.targetUserId || "").trim();
        if (!targetId || targetId === me.userId) break;
        const myFriendIds = new Set(this.getFriendIds(me.userId));
        const mySq = this.findSquadByUser(me.userId);
        const isFriendOrSquad =
          myFriendIds.has(targetId) || Boolean(mySq && mySq.members.some((m) => m.userId === targetId));
        if (!isFriendOrSquad) {
          this.sendJson(ws, { type: "SPECTATE_DENIED", reason: "You can only spectate your friends." });
          break;
        }
        const lm = this.getFreshLiveMatch(targetId);
        const hostId = lm?.hostUserId || targetId;
        const hostWs = this.getOnlineSocketMap().get(hostId);
        if (!hostWs) {
          this.sendJson(ws, { type: "SPECTATE_DENIED", reason: "Friend's match host is offline." });
          break;
        }
        this.activeSpectators.set(me.userId, hostId);
        this.sendJson(hostWs, {
          type: "SPECTATOR_JOIN_REQUEST",
          spectatorUserId: me.userId,
          spectatorName: me.displayName,
          targetFriendId: targetId,
        });
        break;
      }

      case "SPECTATE_HOST_READY": {
        const spectatorId = String(msg.spectatorUserId || "").trim();
        const specWs = this.getOnlineSocketMap().get(spectatorId);
        if (!specWs) break;
        if (msg.denied) {
          this.activeSpectators.delete(spectatorId);
          this.sendJson(specWs, {
            type: "SPECTATE_DENIED",
            reason: String(msg.reason || "Friend's match cannot be spectated right now."),
          });
          break;
        }
        this.activeSpectators.set(spectatorId, me.userId);
        this.relayAuthCache.set(`${spectatorId}|${me.userId}`, { allowed: true, expiresAt: Date.now() + 60_000 });
        this.relayAuthCache.set(`${me.userId}|${spectatorId}`, { allowed: true, expiresAt: Date.now() + 60_000 });
        this.sendJson(specWs, {
          type: "SPECTATE_GRANTED",
          hostUserId: me.userId,
          hostDisplayName: me.displayName,
          match: {
            ...(msg.match || {}),
            matchId: String(msg.match?.matchId || `spec-${me.userId}-${Date.now()}`),
          },
        });
        break;
      }

      case "SPECTATE_END": {
        this.activeSpectators.delete(me.userId);
        break;
      }

      case "P2P_SIGNAL": {
        const targetId = String(msg.targetUserId || "");
        const mySquad = this.findSquadByUser(me.userId);
        const allowed =
          (mySquad && mySquad.members.some((m) => m.userId === targetId)) ||
          this.areTournamentOpponents(me.userId, targetId) ||
          this.areQuickMatchPeers(me.userId, targetId) ||
          this.areSpectatePeers(me.userId, targetId);
        if (!allowed) return;
        const targetWs = this.getOnlineSocketMap().get(targetId);
        if (targetWs) {
          this.sendJson(targetWs, {
            type: "P2P_SIGNAL",
            fromUserId: me.userId,
            signal: msg.signal,
          });
        }
        break;
      }

      case "RELAY_PACKET": {
        const targetId = String(msg.targetUserId || "");
        if (!this.isPeerRelayAuthorized(me.userId, targetId)) return;
        // Fast-path: if target has a direct binary /relay daemon socket, forward raw bytes immediately!
        const targetRelay = this.getRelaySocketMap().get(targetId);
        if (targetRelay?.ws && typeof msg.payloadB64 === "string" && msg.payloadB64) {
          try {
            const rawStr = atob(msg.payloadB64);
            const buf = new Uint8Array(rawStr.length);
            for (let i = 0; i < rawStr.length; i++) buf[i] = rawStr.charCodeAt(i);
            targetRelay.ws.send(buf.buffer);
            break;
          } catch {}
        }
        const targetWs = this.getOnlineSocketMap().get(targetId);
        if (targetWs) {
          this.sendJson(targetWs, {
            type: "RELAY_PACKET",
            fromUserId: me.userId,
            payloadB64: msg.payloadB64,
          });
        }
        break;
      }

      default:
        this.sendJson(ws, { type: "ERROR", message: `Unknown message type: ${String(msg.type)}` });
    }
  }

  async webSocketClose(ws, code, reason) {
    try {
      const att = ws.deserializeAttachment();
      if (att?.kind === "relay") {
        // Relay socket closed (match ended or reconnecting) — NEVER disrupt UI presence/queue/squad!
        try {
          ws.close();
        } catch {}
        return;
      }
      if (att?.userId) {
        this.liveMatchPresence.delete(att.userId);
        this.activeSpectators.delete(att.userId);
        for (const [specId, hostId] of this.activeSpectators.entries()) {
          if (hostId === att.userId) this.activeSpectators.delete(specId);
        }
        this.ctx.storage.sql.exec("DELETE FROM quick_queue WHERE user_id = ?", att.userId);
        // Abort any unreleased Quick Match if a player disconnects before everyone finishes joining
        try {
          const qRows = this.ctx.storage.sql.exec("SELECT match_id, data_json FROM quick_matches").toArray();
          const onlineMap = this.getOnlineSocketMap();
          for (const row of qRows) {
            const qm = JSON.parse(row.data_json);
            if (qm.released) continue;
            const participants = Array.from(new Set([...(qm.blueUserIds || []), ...(qm.orangeUserIds || [])]));
            if (!participants.includes(att.userId)) continue;
            this.ctx.storage.sql.exec("DELETE FROM quick_matches WHERE match_id = ?", row.match_id);
            this.releaseServerPoolForUsers(participants);
            for (const uid of participants) {
              if (uid === att.userId) continue;
              const tws = onlineMap.get(uid);
              if (tws) {
                this.sendJson(tws, {
                  type: "MATCH_ABORTED",
                  matchId: row.match_id,
                  reason: `${att.displayName || "A player"} disconnected before joining — match cancelled (0 MMR lost).`,
                });
              }
            }
          }
        } catch {}
        this.removeUserFromSquad(att.userId);
        this.reconcilePrivateServerPool();
        this.broadcastServerPoolSync();
        this.notifyFriendsOf(att.userId);
        this.broadcastQuickQueueCounts();
      }
    } catch {
      // ignore
    }
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
        ws.close(code, reason);
      } else {
        ws.close();
      }
    } catch {
      // ignore
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws, 1006, "");
  }
}

export default {
  async fetch(request, env) {
    const stub = env.KICKOFF_HUB.getByName("global-hub-v1");
    return stub.fetch(request);
  },
};
