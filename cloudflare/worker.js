import { DurableObject } from "cloudflare:workers";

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
  { botId: "bot:psyonix_beg_1", gamertag: "whiff_king", botEngine: "Psyonix Beginner", baseMmr: 185, color: "#B45309" },
  { botId: "bot:psyonix_beg_2", gamertag: "OpenNetMiss", botEngine: "Psyonix Beginner", baseMmr: 215, color: "#B45309" },
  { botId: "bot:psyonix_beg_3", gamertag: "kickoff_loser", botEngine: "Psyonix Beginner", baseMmr: 245, color: "#B45309" },
  { botId: "bot:psyonix_rookie_1", gamertag: "NoBoostNoProb", botEngine: "Psyonix Rookie", baseMmr: 305, color: "#94A3B8" },
  { botId: "bot:psyonix_rookie_2", gamertag: "BallChaserPro", botEngine: "Psyonix Rookie", baseMmr: 335, color: "#94A3B8" },
  { botId: "bot:psyonix_rookie_3", gamertag: "CrossbarHero", botEngine: "Psyonix Rookie", baseMmr: 365, color: "#94A3B8" },
  { botId: "bot:psyonix_pro_1", gamertag: "MustyFlick99", botEngine: "Psyonix Pro", baseMmr: 445, color: "#EAB308" },
  { botId: "bot:psyonix_pro_2", gamertag: "BackpostOnly", botEngine: "Psyonix Pro", baseMmr: 490, color: "#EAB308" },
  { botId: "bot:psyonix_pro_3", gamertag: "HalfFlipHero", botEngine: "Psyonix Pro", baseMmr: 530, color: "#EAB308" },
  { botId: "bot:psyonix_allstar_1", gamertag: "NordicOctane", botEngine: "Psyonix AllStar", baseMmr: 575, color: "#EAB308" },
  { botId: "bot:psyonix_allstar_2", gamertag: "RotateBackpost", botEngine: "Psyonix AllStar", baseMmr: 615, color: "#EAB308" },
  { botId: "bot:psyonix_allstar_3", gamertag: "ShadowDefend", botEngine: "Psyonix AllStar", baseMmr: 650, color: "#EAB308" },
  { botId: "bot:tensorbot", gamertag: "plat_mechanics", botEngine: "TensorBot", baseMmr: 720, color: "#06B6D4" },
  { botId: "bot:beast", gamertag: "faking_u", botEngine: "Beast", baseMmr: 760, color: "#06B6D4" },
  { botId: "bot:kira", gamertag: "SpeedflipPro", botEngine: "Kira", baseMmr: 805, color: "#06B6D4" },
  { botId: "bot:element", gamertag: "diamond_brain", botEngine: "Element", baseMmr: 885, color: "#3B82F6" },
  { botId: "bot:phoenix", gamertag: "DoubleTapDan", botEngine: "Phoenix CS", baseMmr: 955, color: "#3B82F6" },
  { botId: "bot:reliefbot", gamertag: "ColdFlicks", botEngine: "ReliefBot", baseMmr: 1020, color: "#3B82F6" },
  { botId: "bot:kilobyte", gamertag: "champtears", botEngine: "Kilobyte", baseMmr: 1135, color: "#A855F7" },
  { botId: "bot:necto", gamertag: "KuxirPinch", botEngine: "Necto", baseMmr: 1215, color: "#A855F7" },
  { botId: "bot:ducky", gamertag: "FlipResetAndy", botEngine: "Ducky", baseMmr: 1295, color: "#A855F7" },
  { botId: "bot:willo", gamertag: "AirDribbleGod", botEngine: "Willo 24k", baseMmr: 1365, color: "#A855F7" },
  { botId: "bot:wisp", gamertag: "gc_peaker", botEngine: "Wisp", baseMmr: 1475, color: "#EF4444" },
  { botId: "bot:nexto", gamertag: "zenlover123", botEngine: "Nexto", baseMmr: 1555, color: "#EF4444" },
  { botId: "bot:megabyte", gamertag: "FennecDiff", botEngine: "Megabyte", baseMmr: 1625, color: "#EF4444" },
  { botId: "bot:rain", gamertag: "CeilingShotz", botEngine: "Rain", baseMmr: 1695, color: "#EF4444" },
  { botId: "bot:chadgpt", gamertag: "OvertimeKing", botEngine: "ChadGPT", baseMmr: 1765, color: "#EF4444" },
  { botId: "bot:dice", gamertag: "ZeroSecondGoal", botEngine: "Dice", baseMmr: 1815, color: "#EF4444" },
  { botId: "bot:chronos", gamertag: "vatira_jr", botEngine: "Chronos", baseMmr: 1895, color: "#F8FAFC" },
  { botId: "bot:galactus", gamertag: "m0nkey_m00n_fan", botEngine: "Galactus", baseMmr: 1955, color: "#F8FAFC" },
  { botId: "bot:ripple", gamertag: "ssl_dreamer", botEngine: "Ripple", baseMmr: 2020, color: "#F8FAFC" },
  { botId: "bot:fury", gamertag: "firstkiller_1s", botEngine: "Fury", baseMmr: 2085, color: "#F8FAFC" },
  { botId: "bot:seer", gamertag: "dralii_flick", botEngine: "Seer", baseMmr: 2145, color: "#F8FAFC" },
  { botId: "bot:lebot", gamertag: "rw9_defense", botEngine: "LeBot", baseMmr: 2205, color: "#F8FAFC" },
];

export class KickoffHubDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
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
      `);

      // Safe schema upgrade for existing Durable Object SQLite tables
      try {
        this.ctx.storage.sql.exec("ALTER TABLE leaderboard ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0;");
      } catch {}
      try {
        this.ctx.storage.sql.exec("ALTER TABLE leaderboard ADD COLUMN bot_engine TEXT NOT NULL DEFAULT '';");
      } catch {}

      // One-time clean leaderboard reset (removes stale/old test accounts & seeds persistent bot roster)
      const resetFlag = this.ctx.storage.sql
        .exec("SELECT value FROM meta WHERE key = 'leaderboard_fresh_reset_v3'")
        .toArray();
      if (resetFlag.length === 0) {
        this.ctx.storage.sql.exec("DELETE FROM leaderboard;");
        const now = Date.now();
        for (const bot of PERSISTENT_BOT_SEED) {
          this.ctx.storage.sql.exec(
            `INSERT OR REPLACE INTO leaderboard
             (user_id, display_name, friend_code, avatar_color, mmr_1v1, mmr_2v2, mmr_3v3, peak_mmr, wins, losses, tournament_wins, is_bot, bot_engine, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 1, ?, ?)`,
            bot.botId,
            bot.gamertag,
            "AI#BOT",
            bot.color,
            bot.baseMmr,
            bot.baseMmr,
            bot.baseMmr,
            bot.baseMmr,
            bot.botEngine,
            now
          );
        }
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO meta (key, value) VALUES ('leaderboard_fresh_reset_v3', ?)",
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
      const online = this.getOnlineSocketMap().size;
      const squads = this.loadAllSquads().length;
      return Response.json(
        {
          ok: true,
          service: "kickoff-hub-cloudflare-signaling",
          wsPath: "/ws",
          onlineUsers: online,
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
      server.serializeAttachment({ userId: null });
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
        if (att && att.userId) {
          map.set(att.userId, ws);
        }
      } catch {
        // Ignore stale attachment
      }
    }
    return map;
  }

  getUser(userId) {
    const rows = this.ctx.storage.sql
      .exec(
        "SELECT user_id, display_name, friend_code, discord_handle, avatar_color FROM users WHERE user_id = ?",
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
    };
  }

  getUserByFriendCode(code) {
    const rows = this.ctx.storage.sql
      .exec(
        "SELECT user_id, display_name, friend_code, discord_handle, avatar_color FROM users WHERE UPPER(friend_code) = ?",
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
    };
  }

  getFriendIds(userId) {
    return this.ctx.storage.sql
      .exec("SELECT friend_id FROM friends WHERE user_id = ?", userId)
      .toArray()
      .map((r) => r.friend_id);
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
    const existing = this.ctx.storage.sql
      .exec("SELECT * FROM leaderboard WHERE user_id = ?", profile.userId)
      .toArray()[0];
    const mmr1v1 = Math.max(100, Math.min(2500, Math.round(Number(stats.mmr1v1 ?? existing?.mmr_1v1 ?? 600))));
    const mmr2v2 = Math.max(100, Math.min(2500, Math.round(Number(stats.mmr2v2 ?? existing?.mmr_2v2 ?? 600))));
    const mmr3v3 = Math.max(100, Math.min(2500, Math.round(Number(stats.mmr3v3 ?? existing?.mmr_3v3 ?? 600))));
    const peakMmr = Math.max(mmr1v1, mmr2v2, mmr3v3, Number(existing?.peak_mmr ?? 600));
    const wins = Math.max(0, Math.round(Number(stats.wins ?? existing?.wins ?? 0)));
    const losses = Math.max(0, Math.round(Number(stats.losses ?? existing?.losses ?? 0)));
    const tournamentWins = Math.max(
      Number(existing?.tournament_wins ?? 0),
      Math.round(Number(stats.tournamentWins ?? existing?.tournament_wins ?? 0))
    );
    const isBot = stats.isBot ? 1 : Number(existing?.is_bot ?? 0);
    const botEngine = String(stats.botEngine ?? existing?.bot_engine ?? "");
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO leaderboard
       (user_id, display_name, friend_code, avatar_color, mmr_1v1, mmr_2v2, mmr_3v3, peak_mmr, wins, losses, tournament_wins, is_bot, bot_engine, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      const clampedDelta = Math.max(-15, Math.min(15, Math.round(Number(raw?.mmrDelta || 0))));
      const baseFallback = Math.max(100, Math.min(2400, Math.round(Number(raw?.mmrBefore || 600))));

      const existing = this.ctx.storage.sql
        .exec("SELECT * FROM leaderboard WHERE user_id = ?", botId)
        .toArray()[0];

      let mmr1v1 = Number(existing?.mmr_1v1 ?? baseFallback);
      let mmr2v2 = Number(existing?.mmr_2v2 ?? baseFallback);
      let mmr3v3 = Number(existing?.mmr_3v3 ?? baseFallback);

      if (playlist.includes("1v1")) {
        mmr1v1 = Math.max(100, Math.min(2500, mmr1v1 + clampedDelta));
      } else if (playlist.includes("2v2")) {
        mmr2v2 = Math.max(100, Math.min(2500, mmr2v2 + clampedDelta));
      } else if (playlist.includes("3v3")) {
        mmr3v3 = Math.max(100, Math.min(2500, mmr3v3 + clampedDelta));
      } else {
        mmr1v1 = Math.max(100, Math.min(2500, mmr1v1 + clampedDelta));
        mmr2v2 = Math.max(100, Math.min(2500, mmr2v2 + clampedDelta));
        mmr3v3 = Math.max(100, Math.min(2500, mmr3v3 + clampedDelta));
      }

      const peakMmr = Math.max(mmr1v1, mmr2v2, mmr3v3);
      const wins = Number(existing?.wins ?? 0) + (won ? 1 : 0);
      const losses = Number(existing?.losses ?? 0) + (won ? 0 : 1);
      const displayName = existing?.display_name || gamertag;
      const avatarColor = existing?.avatar_color || "#64748B";

      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO leaderboard
         (user_id, display_name, friend_code, avatar_color, mmr_1v1, mmr_2v2, mmr_3v3, peak_mmr, wins, losses, tournament_wins, is_bot, bot_engine, updated_at)
         VALUES (?, ?, 'AI#BOT', ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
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
        now
      );
    }
  }

  getLeaderboard() {
    const onlineMap = this.getOnlineSocketMap();
    const rows = this.ctx.storage.sql
      .exec("SELECT * FROM leaderboard ORDER BY peak_mmr DESC, tournament_wins DESC, wins DESC LIMIT 120")
      .toArray();
    return rows.map((r, idx) => ({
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
      tournamentWins: r.tournament_wins,
      online: Boolean(r.is_bot) ? true : onlineMap.has(r.user_id),
      isBot: Boolean(r.is_bot),
      botEngine: r.bot_engine || undefined,
      updatedAt: r.updated_at,
    }));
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
      matchLoad,
    };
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
      const status = !isOnline
        ? "offline"
        : sq
          ? sq.status === "in_match"
            ? "in_match"
            : sq.status === "voting"
              ? "voting"
              : "in_lobby"
          : "online_hub";

      const canSeeJoinCode =
        sq &&
        ((sq.privacy || "invite_only") === "code_join" ||
          sq.privacy === "friends_only" ||
          (Array.isArray(sq.invitedUserIds) && sq.invitedUserIds.includes(userId)) ||
          sq.members.some((m) => m.userId === userId));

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
        activitySummary: !isOnline
          ? "Offline"
          : sq
            ? sq.status === "in_match" && sq.activeMatch
              ? `Private ${String(sq.activeMatch.mode).toUpperCase()} vs ${String(sq.activeMatch.difficulty).toUpperCase()} Bots`
              : `In Private Squad (${sq.members.length}/6)`
            : "Online — In Hub",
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

      let profile = this.getUser(requestedId);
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
          "INSERT INTO users (user_id, display_name, friend_code, discord_handle, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          requestedId,
          displayName,
          friendCode,
          discordHandle,
          avatarColor,
          Date.now()
        );
        profile = {
          userId: requestedId,
          displayName,
          friendCode,
          discordHandle: discordHandle || undefined,
          avatarColor,
        };
      } else {
        this.ctx.storage.sql.exec(
          "UPDATE users SET display_name = ?, discord_handle = COALESCE(?, discord_handle) WHERE user_id = ?",
          displayName,
          discordHandle,
          requestedId
        );
        profile.displayName = displayName;
      }

      ws.serializeAttachment({ userId: profile.userId });
      this.upsertLeaderboard(profile, msg.careerStats || {});
      const room = this.findSquadByUser(profile.userId);

      this.sendJson(ws, {
        type: "AUTH_OK",
        profile,
        friends: this.getFriendViews(profile.userId),
        squad: room ? this.serializeSquad(room) : null,
        leaderboard: this.getLeaderboard(),
        tournaments: this.loadAllTournaments(),
      });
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
      case "ADD_FRIEND": {
        const code = String(msg.friendCode || "").trim().toUpperCase();
        const target = this.getUserByFriendCode(code);
        if (!target) {
          this.sendJson(ws, {
            type: "ERROR",
            message: `No Kickoff Hub player found with friend code "${code}".`,
          });
          return;
        }
        if (target.userId === me.userId) {
          this.sendJson(ws, { type: "ERROR", message: "You cannot add yourself as a friend." });
          return;
        }
        this.ctx.storage.sql.exec(
          "INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)",
          me.userId,
          target.userId
        );
        this.ctx.storage.sql.exec(
          "INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)",
          target.userId,
          me.userId
        );
        this.pushFriendsTo(me.userId);
        this.pushFriendsTo(target.userId);
        this.sendJson(ws, {
          type: "FRIEND_ADDED",
          friend: {
            userId: target.userId,
            displayName: target.displayName,
            friendCode: target.friendCode,
          },
        });
        break;
      }

      case "CREATE_SQUAD": {
        this.removeUserFromSquad(me.userId);
        const existingInvites = new Set(this.loadAllSquads().map((s) => s.inviteCode));
        const room = {
          squadId: crypto.randomUUID(),
          inviteCode: generateInviteCode(existingInvites),
          hostUserId: me.userId,
          privacy: ["invite_only", "friends_only", "code_join"].includes(msg.privacy)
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
          if (privacy === "friends_only") {
            const leaderFriends = this.getFriendIds(room.hostUserId);
            if (!leaderFriends.includes(me.userId) && !invitedList.includes(me.userId)) {
              this.sendJson(ws, {
                type: "ERROR",
                message: "This squad is Friends-Only. Add the Party Leader as a friend first.",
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
        const targetId = String(msg.targetUserId || "");
        const room = this.findSquadByUser(me.userId);
        if (!room) {
          this.sendJson(ws, { type: "ERROR", message: "Create a squad before sending invites." });
          return;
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
          this.sendJson(ws, { type: "ERROR", message: "That friend is currently offline." });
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
          squadId: room.squadId,
          inviteCode: room.inviteCode,
          memberCount: room.members.length,
        });
        this.pushFriendsTo(targetId);
        this.sendJson(ws, { type: "INVITE_SENT", targetUserId: targetId });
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
        if (["invite_only", "friends_only", "code_join"].includes(msg.privacy)) {
          room.privacy = msg.privacy;
          this.saveSquad(room);
          this.broadcastSquad(room);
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

      case "BEGIN_MATCH_LAUNCH": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        room.status = "launching";
        room.activeMatch = null;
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
        room.activeMatch = msg.match;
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

      case "END_MATCH": {
        const room = this.findSquadByUser(me.userId);
        if (!room || room.hostUserId !== me.userId) return;
        room.activeMatch = null;
        room.memberLoadState = null;
        room.status = "lobby";
        for (const m of room.members) m.ready = false;
        this.saveSquad(room);
        this.broadcastSquad(room);
        break;
      }

      case "SYNC_CAREER_STATS": {
        this.upsertLeaderboard(me, msg);
        this.broadcastLeaderboard();
        break;
      }

      case "REPORT_BOT_MATCH_RESULTS": {
        this.applyBotMatchResults(msg.updates || []);
        this.broadcastLeaderboard();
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

      case "PUBLISH_TOURNAMENT_MATCH": {
        const t = this.getTournament(String(msg.tournamentId || ""));
        if (!t) return;
        const m = (t.matches || []).find((x) => x.matchId === msg.matchId);
        if (!m) return;
        const onlineMap = this.getOnlineSocketMap();
        const allParticipants = [
          ...(m.teamA?.memberIds || []).map((id) => ({ id, team: "blue" })),
          ...(m.teamB?.memberIds || []).map((id) => ({ id, team: "orange" })),
        ];
        const teamAssignments = {};
        for (const p of allParticipants) teamAssignments[p.id] = p.team;
        for (const p of allParticipants) {
          if (p.id !== me.userId) {
            this.sendJson(onlineMap.get(p.id), {
              type: "MATCH_READY",
              match: {
                ...msg.match,
                teamAssignments,
                tournamentId: t.tournamentId,
                tournamentMatchId: m.matchId,
              },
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

      case "P2P_SIGNAL": {
        const targetId = String(msg.targetUserId || "");
        const mySquad = this.findSquadByUser(me.userId);
        const allowed =
          (mySquad && mySquad.members.some((m) => m.userId === targetId)) ||
          this.areTournamentOpponents(me.userId, targetId);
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
        const mySquad = this.findSquadByUser(me.userId);
        const allowed =
          (mySquad && mySquad.members.some((m) => m.userId === targetId)) ||
          this.areTournamentOpponents(me.userId, targetId);
        if (!allowed) return;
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
      if (att?.userId) {
        this.removeUserFromSquad(att.userId);
        this.notifyFriendsOf(att.userId);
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
