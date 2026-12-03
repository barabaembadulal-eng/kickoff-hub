import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

export type PresenceStatus = "offline" | "online_hub" | "in_lobby" | "voting" | "in_match";
export type GameMode = "1v1" | "2v2" | "3v3";
export type DifficultyTier = "easy" | "medium" | "hard";
export type HardSubTier = "gc" | "ssl";
export type TransportMode = "rockethost" | "p2p";
export type TeamSlot = "blue" | "orange" | "spectator";

export interface UserProfile {
  userId: string;
  displayName: string;
  friendCode: string;
  discordHandle?: string;
  avatarColor: string;
  friends: string[]; // userIds
}

export interface SquadVote {
  mode: GameMode;
  difficulty: DifficultyTier;
  hardSubTier: HardSubTier;
  arena: string;
  transport: TransportMode;
}

export interface SquadMember {
  userId: string;
  displayName: string;
  friendCode: string;
  avatarColor: string;
  ready: boolean;
  team: TeamSlot;
  vote?: SquadVote;
  peerPublicEndpoint?: string;
}

export interface MatchLaunchPayload {
  transport: TransportMode;
  mapUpk: string;
  mode: GameMode;
  difficulty: DifficultyTier;
  hardSubTier: HardSubTier;
  rocketHostAddress?: string;
  hostPublicUdp?: string;
  sessionKeyB64?: string;
  relayFallback: boolean;
  teamAssignments: Record<string, TeamSlot>;
  blueBots: string[];
  orangeBots: string[];
}

export interface SquadRoom {
  squadId: string;
  inviteCode: string;
  hostUserId: string;
  members: Map<string, SquadMember>;
  status: "lobby" | "voting" | "launching" | "in_match";
  tieBreakMode: "random" | "host";
  lockedResult?: {
    mode: GameMode;
    difficulty: DifficultyTier;
    hardSubTier: HardSubTier;
    arena: string;
    transport: TransportMode;
    wasTieBreak: boolean;
  };
  activeMatch?: MatchLaunchPayload;
}

interface PersistedData {
  users: Record<string, UserProfile>;
}

const AVATAR_PALETTE = [
  "#38BDF8",
  "#A855F7",
  "#22C55E",
  "#F59E0B",
  "#F43F5E",
  "#14B8A6",
  "#818CF8",
];

function generateFriendCode(displayName: string, existingCodes: Set<string>): string {
  const clean = displayName.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 10) || "PLAYER";
  for (let i = 0; i < 100; i++) {
    const digits = crypto.randomInt(1000, 9999);
    const code = `${clean}#${digits}`;
    if (!existingCodes.has(code)) return code;
  }
  return `${clean}#${crypto.randomInt(10000, 99999)}`;
}

function generateInviteCode(existing: Set<string>): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 100; attempt++) {
    let suffix = "";
    for (let i = 0; i < 4; i++) {
      suffix += chars[crypto.randomInt(0, chars.length)];
    }
    const code = `KICK-${suffix}`;
    if (!existing.has(code)) return code;
  }
  return `KICK-${crypto.randomInt(1000, 9999)}`;
}

export function tallyVotes(
  members: SquadMember[],
  hostUserId: string,
  tieBreakMode: "random" | "host"
) {
  const votes = members.map((m) => ({ userId: m.userId, vote: m.vote })).filter((x) => x.vote);
  if (votes.length === 0) {
    return {
      mode: "3v3" as GameMode,
      difficulty: "medium" as DifficultyTier,
      hardSubTier: "gc" as HardSubTier,
      arena: "Stadium_P",
      transport: "rockethost" as TransportMode,
      wasTieBreak: false,
      modeCounts: { "1v1": 0, "2v2": 0, "3v3": 0 },
      difficultyCounts: { easy: 0, medium: 0, hard: 0 },
    };
  }

  let wasTieBreak = false;

  function pickWinner<T extends string>(
    extract: (v: SquadVote) => T,
    fallback: T
  ): { winner: T; counts: Record<string, number> } {
    const counts: Record<string, number> = {};
    for (const entry of votes) {
      const val = extract(entry.vote!);
      counts[val] = (counts[val] || 0) + 1;
    }
    const maxCount = Math.max(...Object.values(counts));
    const leaders = Object.entries(counts)
      .filter(([, c]) => c === maxCount)
      .map(([k]) => k as T);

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
    const chosen = leaders[crypto.randomInt(0, leaders.length)] ?? fallback;
    return { winner: chosen, counts };
  }

  const modeRes = pickWinner((v) => v.mode, "3v3");
  const diffRes = pickWinner((v) => v.difficulty, "medium");
  const subRes = pickWinner((v) => v.hardSubTier, "gc");
  const arenaRes = pickWinner((v) => v.arena, "Stadium_P");
  const transportRes = pickWinner((v) => v.transport, "rockethost");

  return {
    mode: modeRes.winner,
    difficulty: diffRes.winner,
    hardSubTier: subRes.winner,
    arena: arenaRes.winner,
    transport: transportRes.winner,
    wasTieBreak,
    modeCounts: {
      "1v1": modeRes.counts["1v1"] || 0,
      "2v2": modeRes.counts["2v2"] || 0,
      "3v3": modeRes.counts["3v3"] || 0,
    },
    difficultyCounts: {
      easy: diffRes.counts["easy"] || 0,
      medium: diffRes.counts["medium"] || 0,
      hard: diffRes.counts["hard"] || 0,
    },
  };
}

export function createSignalingServer(options?: {
  port?: number;
  host?: string;
  dataFile?: string;
  inMemory?: boolean;
}) {
  const port = options?.port ?? Number(process.env.PORT || 8787);
  const host = options?.host ?? process.env.HOST ?? "0.0.0.0";
  const inMemory = options?.inMemory ?? process.env.IN_MEMORY === "1";
  const dataFile =
    options?.dataFile ?? path.join(process.cwd(), "server", "data", "store.json");

  const users = new Map<string, UserProfile>();
  const sockets = new Map<string, WebSocket>();
  const userPresence = new Map<string, PresenceStatus>();
  const userSquad = new Map<string, string>();
  const squads = new Map<string, SquadRoom>();
  const startedAt = Date.now();

  if (!inMemory && fs.existsSync(dataFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(dataFile, "utf8")) as PersistedData;
      for (const [id, profile] of Object.entries(parsed.users || {})) {
        users.set(id, profile);
      }
    } catch {
      // Ignore corrupt local dev store and start clean
    }
  }

  let saveTimer: NodeJS.Timeout | null = null;
  function persistSoon() {
    if (inMemory) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        fs.mkdirSync(path.dirname(dataFile), { recursive: true });
        const obj: PersistedData = { users: Object.fromEntries(users.entries()) };
        fs.writeFileSync(dataFile, JSON.stringify(obj, null, 2), "utf8");
      } catch {
        // Non-fatal
      }
    }, 250);
  }

  function send(ws: WebSocket | undefined, payload: unknown) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function serializeSquad(room: SquadRoom) {
    const members = Array.from(room.members.values());
    const tally = tallyVotes(members, room.hostUserId, room.tieBreakMode);
    return {
      squadId: room.squadId,
      inviteCode: room.inviteCode,
      hostUserId: room.hostUserId,
      status: room.status,
      tieBreakMode: room.tieBreakMode,
      members,
      tally,
      lockedResult: room.lockedResult ?? null,
      activeMatch: room.activeMatch ?? null,
    };
  }

  function getFriendViews(userId: string) {
    const profile = users.get(userId);
    if (!profile) return [];
    return profile.friends
      .map((fid) => users.get(fid))
      .filter((f): f is UserProfile => Boolean(f))
      .map((f) => {
        const sqId = userSquad.get(f.userId);
        const sq = sqId ? squads.get(sqId) : undefined;
        return {
          userId: f.userId,
          displayName: f.displayName,
          friendCode: f.friendCode,
          discordHandle: f.discordHandle,
          avatarColor: f.avatarColor,
          status: userPresence.get(f.userId) ?? "offline",
          squadId: sq?.squadId ?? null,
          inviteCode: sq?.inviteCode ?? null,
          squadSize: sq ? sq.members.size : 0,
          activitySummary: sq
            ? sq.status === "in_match" && sq.activeMatch
              ? `${sq.activeMatch.mode.toUpperCase()} vs ${sq.activeMatch.difficulty.toUpperCase()} Bots`
              : `In Squad (${sq.members.size}/6)`
            : userPresence.get(f.userId) === "online_hub"
              ? "Online — In Hub"
              : "Offline",
        };
      });
  }

  function pushFriendsTo(userId: string) {
    send(sockets.get(userId), {
      type: "FRIENDS_SYNC",
      friends: getFriendViews(userId),
    });
  }

  function notifyFriendsOf(userId: string) {
    const profile = users.get(userId);
    if (!profile) return;
    for (const fid of profile.friends) {
      if (sockets.has(fid)) {
        pushFriendsTo(fid);
      }
    }
  }

  function broadcastSquad(room: SquadRoom) {
    const snapshot = serializeSquad(room);
    for (const memberId of room.members.keys()) {
      send(sockets.get(memberId), {
        type: "SQUAD_UPDATE",
        squad: snapshot,
      });
      notifyFriendsOf(memberId);
    }
  }

  function removeUserFromSquad(userId: string) {
    const squadId = userSquad.get(userId);
    if (!squadId) return;
    userSquad.delete(userId);
    const room = squads.get(squadId);
    if (!room) return;
    room.members.delete(userId);
    if (sockets.has(userId)) {
      userPresence.set(userId, "online_hub");
      send(sockets.get(userId), { type: "SQUAD_UPDATE", squad: null });
    }
    if (room.members.size === 0) {
      squads.delete(squadId);
    } else {
      if (room.hostUserId === userId) {
        const nextHost = room.members.keys().next().value;
        if (nextHost) room.hostUserId = nextHost;
      }
      broadcastSquad(room);
    }
    notifyFriendsOf(userId);
  }

  const httpServer = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          service: "kickoff-hub-signaling",
          uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
          onlineUsers: sockets.size,
          activeSquads: squads.size,
        })
      );
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });

  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  wss.on("connection", (ws) => {
    let authedUserId: string | null = null;

    ws.on("message", (raw) => {
      let msg: Record<string, any>;
      try {
        msg = JSON.parse(raw.toString("utf8"));
      } catch {
        send(ws, { type: "ERROR", message: "Malformed JSON message" });
        return;
      }

      if (msg.type === "PING") {
        send(ws, { type: "PONG", ts: Date.now() });
        return;
      }

      if (msg.type === "AUTH") {
        const requestedId =
          typeof msg.userId === "string" && msg.userId.trim()
            ? msg.userId.trim()
            : crypto.randomUUID();
        const displayName =
          typeof msg.displayName === "string" && msg.displayName.trim()
            ? msg.displayName.trim().slice(0, 24)
            : "Pilot";
        const discordHandle =
          typeof msg.discordHandle === "string" && msg.discordHandle.trim()
            ? msg.discordHandle.trim().slice(0, 32)
            : undefined;

        let profile = users.get(requestedId);
        if (!profile) {
          const codes = new Set(Array.from(users.values()).map((u) => u.friendCode));
          profile = {
            userId: requestedId,
            displayName,
            friendCode: generateFriendCode(displayName, codes),
            discordHandle,
            avatarColor: AVATAR_PALETTE[users.size % AVATAR_PALETTE.length],
            friends: [],
          };
          users.set(requestedId, profile);
          persistSoon();
        } else {
          profile.displayName = displayName;
          if (discordHandle !== undefined) profile.discordHandle = discordHandle;
          persistSoon();
        }

        authedUserId = profile.userId;
        sockets.set(profile.userId, ws);
        userPresence.set(profile.userId, userSquad.has(profile.userId) ? "in_lobby" : "online_hub");

        send(ws, {
          type: "AUTH_OK",
          profile,
          friends: getFriendViews(profile.userId),
          squad: userSquad.get(profile.userId)
            ? serializeSquad(squads.get(userSquad.get(profile.userId)!)!)
            : null,
        });
        notifyFriendsOf(profile.userId);
        return;
      }

      if (!authedUserId) {
        send(ws, { type: "ERROR", message: "Authenticate with AUTH before sending commands" });
        return;
      }

      const me = users.get(authedUserId)!;

      switch (msg.type) {
        case "ADD_FRIEND": {
          const code = String(msg.friendCode || "").trim().toUpperCase();
          const target = Array.from(users.values()).find(
            (u) => u.friendCode.toUpperCase() === code
          );
          if (!target) {
            send(ws, {
              type: "ERROR",
              message: `No Kickoff Hub player found with friend code "${code}".`,
            });
            return;
          }
          if (target.userId === me.userId) {
            send(ws, { type: "ERROR", message: "You cannot add yourself as a friend." });
            return;
          }
          if (!me.friends.includes(target.userId)) me.friends.push(target.userId);
          if (!target.friends.includes(me.userId)) target.friends.push(me.userId);
          persistSoon();
          pushFriendsTo(me.userId);
          pushFriendsTo(target.userId);
          send(ws, {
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
          removeUserFromSquad(me.userId);
          const existingInvites = new Set(Array.from(squads.values()).map((s) => s.inviteCode));
          const squadId = crypto.randomUUID();
          const room: SquadRoom = {
            squadId,
            inviteCode: generateInviteCode(existingInvites),
            hostUserId: me.userId,
            members: new Map([
              [
                me.userId,
                {
                  userId: me.userId,
                  displayName: me.displayName,
                  friendCode: me.friendCode,
                  avatarColor: me.avatarColor,
                  ready: false,
                  team: "blue",
                },
              ],
            ]),
            status: "lobby",
            tieBreakMode: msg.tieBreakMode === "host" ? "host" : "random",
          };
          squads.set(squadId, room);
          userSquad.set(me.userId, squadId);
          userPresence.set(me.userId, "in_lobby");
          broadcastSquad(room);
          break;
        }

        case "JOIN_SQUAD": {
          const lookup = String(msg.inviteCode || msg.squadId || "").trim().toUpperCase();
          const room = Array.from(squads.values()).find(
            (s) => s.inviteCode.toUpperCase() === lookup || s.squadId.toUpperCase() === lookup
          );
          if (!room) {
            send(ws, { type: "ERROR", message: `Squad "${lookup}" was not found or closed.` });
            return;
          }
          if (room.members.size >= 6 && !room.members.has(me.userId)) {
            send(ws, { type: "ERROR", message: "Squad is full (max 6 players)." });
            return;
          }
          removeUserFromSquad(me.userId);
          const blueCount = Array.from(room.members.values()).filter((m) => m.team === "blue").length;
          room.members.set(me.userId, {
            userId: me.userId,
            displayName: me.displayName,
            friendCode: me.friendCode,
            avatarColor: me.avatarColor,
            ready: false,
            team: blueCount < 3 ? "blue" : "orange",
          });
          userSquad.set(me.userId, room.squadId);
          userPresence.set(me.userId, "in_lobby");
          broadcastSquad(room);
          break;
        }

        case "LEAVE_SQUAD": {
          removeUserFromSquad(me.userId);
          break;
        }

        case "INVITE_FRIEND": {
          const targetId = String(msg.targetUserId || "");
          const squadId = userSquad.get(me.userId);
          const room = squadId ? squads.get(squadId) : undefined;
          if (!room) {
            send(ws, { type: "ERROR", message: "Create a squad before sending invites." });
            return;
          }
          const targetWs = sockets.get(targetId);
          if (!targetWs) {
            send(ws, { type: "ERROR", message: "That friend is currently offline." });
            return;
          }
          send(targetWs, {
            type: "SQUAD_INVITE",
            fromUserId: me.userId,
            fromDisplayName: me.displayName,
            squadId: room.squadId,
            inviteCode: room.inviteCode,
            memberCount: room.members.size,
          });
          send(ws, { type: "INVITE_SENT", targetUserId: targetId });
          break;
        }

        case "CAST_VOTE": {
          const squadId = userSquad.get(me.userId);
          const room = squadId ? squads.get(squadId) : undefined;
          if (!room) {
            send(ws, { type: "ERROR", message: "Join or create a squad to cast a vote." });
            return;
          }
          const member = room.members.get(me.userId);
          if (!member) return;
          member.vote = {
            mode: (["1v1", "2v2", "3v3"].includes(msg.mode) ? msg.mode : "3v3") as GameMode,
            difficulty: (["easy", "medium", "hard"].includes(msg.difficulty)
              ? msg.difficulty
              : "medium") as DifficultyTier,
            hardSubTier: (msg.hardSubTier === "ssl" ? "ssl" : "gc") as HardSubTier,
            arena: typeof msg.arena === "string" && msg.arena ? msg.arena : "Stadium_P",
            transport: (msg.transport === "p2p" ? "p2p" : "rockethost") as TransportMode,
          };
          room.status = "voting";
          userPresence.set(me.userId, "voting");
          broadcastSquad(room);
          break;
        }

        case "SET_TEAM": {
          const squadId = userSquad.get(me.userId);
          const room = squadId ? squads.get(squadId) : undefined;
          if (!room) return;
          const targetUserId =
            typeof msg.targetUserId === "string" && room.hostUserId === me.userId
              ? msg.targetUserId
              : me.userId;
          const member = room.members.get(targetUserId);
          if (!member) return;
          if (["blue", "orange", "spectator"].includes(msg.team)) {
            member.team = msg.team as TeamSlot;
            broadcastSquad(room);
          }
          break;
        }

        case "TOGGLE_READY": {
          const squadId = userSquad.get(me.userId);
          const room = squadId ? squads.get(squadId) : undefined;
          if (!room) return;
          const member = room.members.get(me.userId);
          if (!member) return;
          member.ready = typeof msg.ready === "boolean" ? msg.ready : !member.ready;
          broadcastSquad(room);
          break;
        }

        case "LOCK_VOTE": {
          const squadId = userSquad.get(me.userId);
          const room = squadId ? squads.get(squadId) : undefined;
          if (!room || room.hostUserId !== me.userId) return;
          const members = Array.from(room.members.values());
          const tally = tallyVotes(members, room.hostUserId, room.tieBreakMode);
          room.lockedResult = {
            mode: tally.mode,
            difficulty: tally.difficulty,
            hardSubTier: tally.hardSubTier,
            arena: tally.arena,
            transport: tally.transport,
            wasTieBreak: tally.wasTieBreak,
          };
          room.status = "launching";
          broadcastSquad(room);
          break;
        }

        case "PUBLISH_HOST_MATCH": {
          const squadId = userSquad.get(me.userId);
          const room = squadId ? squads.get(squadId) : undefined;
          if (!room || room.hostUserId !== me.userId) return;
          room.activeMatch = msg.match as MatchLaunchPayload;
          room.status = "in_match";
          for (const memberId of room.members.keys()) {
            userPresence.set(memberId, "in_match");
            if (memberId !== me.userId) {
              send(sockets.get(memberId), {
                type: "MATCH_READY",
                match: room.activeMatch,
              });
            }
          }
          broadcastSquad(room);
          break;
        }

        case "END_MATCH": {
          const squadId = userSquad.get(me.userId);
          const room = squadId ? squads.get(squadId) : undefined;
          if (!room || room.hostUserId !== me.userId) return;
          room.activeMatch = undefined;
          room.status = "lobby";
          for (const m of room.members.values()) {
            m.ready = false;
            userPresence.set(m.userId, "in_lobby");
          }
          broadcastSquad(room);
          break;
        }

        case "P2P_SIGNAL": {
          const targetId = String(msg.targetUserId || "");
          const targetWs = sockets.get(targetId);
          if (targetWs) {
            send(targetWs, {
              type: "P2P_SIGNAL",
              fromUserId: me.userId,
              signal: msg.signal,
            });
          }
          break;
        }

        case "RELAY_PACKET": {
          // Zero-knowledge relay of ChaCha20-Poly1305 encrypted UE3 UDP datagrams
          const targetId = String(msg.targetUserId || "");
          const targetWs = sockets.get(targetId);
          if (targetWs) {
            send(targetWs, {
              type: "RELAY_PACKET",
              fromUserId: me.userId,
              payloadB64: msg.payloadB64,
            });
          }
          break;
        }

        default:
          send(ws, { type: "ERROR", message: `Unknown message type: ${String(msg.type)}` });
      }
    });

    ws.on("close", () => {
      if (!authedUserId) return;
      if (sockets.get(authedUserId) === ws) {
        sockets.delete(authedUserId);
        userPresence.set(authedUserId, "offline");
        removeUserFromSquad(authedUserId);
        notifyFriendsOf(authedUserId);
      }
    });
  });

  return {
    httpServer,
    wss,
    start: () =>
      new Promise<{ port: number }>((resolve) => {
        httpServer.listen(port, host, () => {
          const addr = httpServer.address();
          const boundPort = typeof addr === "object" && addr ? addr.port : port;
          resolve({ port: boundPort });
        });
      }),
    stop: () =>
      new Promise<void>((resolve) => {
        if (saveTimer) clearTimeout(saveTimer);
        wss.close(() => httpServer.close(() => resolve()));
      }),
  };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")).toLowerCase();

if (isDirectRun) {
  const srv = createSignalingServer();
  srv.start().then(({ port }) => {
    console.log(`[Kickoff Hub Signaling] Listening on http://0.0.0.0:${port} (ws://0.0.0.0:${port}/ws)`);
  });
}
