import test from "node:test";
import assert from "node:assert/strict";
import dgram from "node:dgram";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as flatbuffers from "flatbuffers";
import {
  buildOfflineRlbotArgs,
  detectRocketLeagueInstalls,
  parseSteamLibraryFolders,
  validateNoEacExecutable,
} from "./noEacGuard.ts";
import {
  buildLanHostCommand,
  buildLanJoinCommand,
  buildMatchIntegrityCommands,
  buildMatchToml,
  encodeConnectionSettings,
  encodeConsoleCommand,
  encodeDesiredBotConsistencyNudge,
  encodeDesiredGameStateConsoleCommands,
  encodeInitComplete,
  encodeStartCommand,
  getDistinctBootstrapMap,
  getMaxTeamSizeForMode,
  getPlayerCountTagForMode,
  InterfaceMessageTag,
  isLocalUdpPortBound,
  mapPlatformToRlbotLauncher,
  mmrToKilobyteSkill,
  prepareKilobyteConfigIfNeeded,
  sanitizeUe3PlayerName,
  scanInstalledBots,
} from "./rlbotClient.ts";
import {
  buildRocketHostMutatorTags,
  classifyRHostBot,
  resolveBotsAgainstLiveList,
  type RocketHostBot,
} from "./rockethost.ts";
import {
  buildRelayWsUrl,
  ClientUdpTunnel,
  COMMON_KICKOFF_HUB_PASSWORD,
  decryptTunnelFrame,
  deriveCommonKickoffSessionKey,
  encryptTunnelFrame,
  generateSessionKey,
  HostUdpTunnel,
  packBinaryRelayFrame,
  resolveBackendSessionKey,
  unpackBinaryRelayFrame,
} from "./p2pTunnel.ts";
import {
  ARENA_PRESETS,
  RANDOM_ALL_ARENA_KEY,
  applyMatchConfigPatch,
  computeMatchLineup,
  getArenaDisplayName,
  pickNextArena,
} from "../../src/lib/catalog.ts";
import {
  RANK_BANDS,
  PLACEMENT_MATCHES_REQUIRED,
  calculateMmrDelta,
  computeCompetitorRating,
  computePlacementTargetMmr,
  computeRealPlayerConsistency,
  describeRankDivisionDelta,
  formatRankDisplay,
  getBotSupportedModes,
  getHumanConsistencyForMmr,
  getRankDivisions,
  getRankFromMmr,
  getSupportedBotPlaystyles,
  isPlacementPlaylist,
  PERSISTENT_BOT_ROSTER,
  pickAdaptiveBotStyle,
  resolvePermanentBotIdentity,
  selectMmrMatchedBots,
} from "../../src/lib/mmrEngine.ts";
import {
  checkTeamLockViolation,
  computeBotMmrUpdates,
  createDefaultCareerProfile,
  deduplicateMatchHistory,
  detectScoreTampering,
  evaluateForfeitEligibility,
  evaluateForfeitOutcome,
  evaluateMatchEndCondition,
  generateWeakPointDiagnostics,
  isTerribleBotPerformance,
  needsDisplayNameEnforce,
  normalizePlaylistId,
  recordSquadClientMatchResult,
  resolveHudClockAndKickoff,
  resolveLocalHumanTarget,
  shouldEnforceMatchIntegrityNow,
  type DecodedPlayerFrame,
} from "./telemetryAnalyzer.ts";
import {
  detectLocalPlatformAccounts,
  parseRocketLeagueLogAccounts,
  parseSteamLoginUsersVdf,
} from "./accountDetector.ts";
import {
  detectControllerProfile,
  getControllerActionLabel,
} from "../../src/lib/controllerProfile.ts";
import { findBestSpatialTarget } from "../../src/lib/spatialNav.ts";

test("No-EAC Guard strictly rejects RocketLeague_EAC.exe and wrapper launchers", () => {
  const eacRes = validateNoEacExecutable(
    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\rocketleague\\Binaries\\Win64\\RocketLeague_EAC.exe"
  );
  assert.equal(eacRes.ok, false);

  const launcherRes = validateNoEacExecutable(
    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\rocketleague\\Binaries\\Win64\\Launcher.exe"
  );
  assert.equal(launcherRes.ok, false);

  const safeRes = validateNoEacExecutable(
    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\rocketleague\\Binaries\\Win64\\RocketLeague.exe"
  );
  assert.equal(safeRes.ok, true);
});

test("Offline RLBot args ALWAYS include -noeac and -rlbot", () => {
  const args = buildOfflineRlbotArgs(23233, 240, ["-EpicPortal", "-eac_enable"]);
  assert.ok(args.includes("-noeac"));
  assert.ok(args.includes("-rlbot"));
  assert.ok(args.includes("RLBot_ControllerURL=127.0.0.1:23233"));
  assert.ok(!args.includes("-eac_enable"));
});

test("Steam VDF parser extracts multiple library folders", () => {
  const sampleVdf = `
    "libraryfolders" {
      "0" { "path" "C:\\\\Program Files (x86)\\\\Steam" }
      "1" { "path" "D:\\\\Games\\\\SteamLibrary" }
    }
  `;
  const dirs = parseSteamLibraryFolders(sampleVdf, "C:\\Program Files (x86)\\Steam");
  assert.equal(dirs.length, 2);
  assert.ok(dirs.some((d) => d.includes("D:\\Games\\SteamLibrary")));
});

test("LAN host command enforces PlayerCount8 & NumPublicConnections=10 anti-despawn flags", () => {
  const cmd = buildLanHostCommand("Stadium_P");
  assert.ok(cmd.includes("PlayerCount8"));
  assert.ok(cmd.includes("NumPublicConnections=10"));
  assert.ok(cmd.includes("?Lan?Listen"));

  const joinCmd = buildLanJoinCommand("127.0.0.1", 7777, "");
  assert.equal(joinCmd, "open 127.0.0.1:7777?Lan");
});

test("RLBot v5 FlatBuffers encoders frame with 16-bit big-endian length", () => {
  const p1 = encodeConnectionSettings("kickoffhub/test", false, false, false);
  assert.equal(p1.readUInt16BE(0), p1.length - 2);

  const p2 = encodeStartCommand("C:/RLBot5/match.toml");
  assert.equal(p2.readUInt16BE(0), p2.length - 2);

  const p3 = encodeConsoleCommand("ChangeTeam 0");
  assert.equal(p3.readUInt16BE(0), p3.length - 2);

  // Bit-exact verification of DesiredGameState (tag 5) console_commands flush packet for RLBotServer v5.0.1
  const cmds = ["open Stadium_P?Lan?Listen", "ChangeTeam 0"];
  const dgsBuf = encodeDesiredGameStateConsoleCommands(cmds);
  assert.equal(dgsBuf.readUInt16BE(0), dgsBuf.length - 2);
  const bb = new flatbuffers.ByteBuffer(dgsBuf.subarray(2));
  const rootPos = bb.readInt32(bb.position()) + bb.position();
  const rootVt = rootPos - bb.readInt32(rootPos);
  const msgTypeOff = bb.readInt16(rootVt + 4);
  const msgTableOff = bb.readInt16(rootVt + 6);
  assert.equal(bb.readUint8(rootPos + msgTypeOff), InterfaceMessageTag.DesiredGameState);
  const dgsPos = rootPos + msgTableOff + bb.readInt32(rootPos + msgTableOff);
  const dgsVt = dgsPos - bb.readInt32(dgsPos);
  const ballField = bb.readInt16(dgsVt + 4);
  const carField = bb.readInt16(dgsVt + 6);
  const cmdField = bb.readInt16(dgsVt + 10);
  assert.ok(ballField > 0 && carField > 0 && cmdField > 0);
  const ballVecPos = dgsPos + ballField + bb.readInt32(dgsPos + ballField);
  const carVecPos = dgsPos + carField + bb.readInt32(dgsPos + carField);
  const cmdVecPos = dgsPos + cmdField + bb.readInt32(dgsPos + cmdField);
  assert.equal(bb.readInt32(ballVecPos), 0);
  assert.equal(bb.readInt32(carVecPos), 0);
  assert.equal(bb.readInt32(cmdVecPos), 2);
  const decodedCmds: string[] = [];
  for (let i = 0; i < 2; i++) {
    const elemSlot = cmdVecPos + 4 + i * 4;
    const elemPos = elemSlot + bb.readInt32(elemSlot);
    const elemVt = elemPos - bb.readInt32(elemPos);
    const strField = bb.readInt16(elemVt + 4);
    const strPos = elemPos + strField + bb.readInt32(elemPos + strField);
    const strLen = bb.readInt32(strPos);
    decodedCmds.push(Buffer.from(bb.bytes().subarray(strPos + 4, strPos + 4 + strLen)).toString("utf8"));
  }
  assert.deepEqual(decodedCmds, cmds);

  const toml = buildMatchToml({
    mapUpk: "Stadium_P",
    existingMatchBehavior: "ContinueAndSpawn",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: ["C:\\RLBot5\\nexto.toml", "C:\\RLBot5\\nexto.toml", "C:\\RLBot5\\nexto.toml"],
  });
  assert.ok(toml.includes('launcher = "NoLaunch"'));
  assert.ok(toml.includes('existing_match_behavior = "ContinueAndSpawn"'));
  assert.equal((toml.match(/team = 1/g) || []).length, 3);
});

test("AES-256-GCM tunnel frame round-trips and rejects tampered bytes", () => {
  const key = generateSessionKey();
  const frame = encryptTunnelFrame(key, 0x4b, "friend-1", Buffer.from("UE3-PACKET-DATA"));
  const decoded = decryptTunnelFrame(key, frame);
  assert.ok(decoded);
  assert.equal(decoded.peerId, "friend-1");
  assert.equal(decoded.payload.toString("utf8"), "UE3-PACKET-DATA");

  // Tamper one byte -> auth tag must fail
  frame[frame.length - 1] ^= 0xff;
  assert.equal(decryptTunnelFrame(key, frame), null);
});

test("Zero-VPN HostUdpTunnel assigns DISTINCT local ephemeral ports to 2 concurrent friends (no UE3 collision)", async () => {
  // Mock Rocket League LAN server listening on a local UDP port
  const mockRlServer = dgram.createSocket("udp4");
  await new Promise<void>((r) => mockRlServer.bind(0, "127.0.0.1", r));
  const mockRlPort = mockRlServer.address().port;

  const seenClientPorts = new Map<string, number>();
  mockRlServer.on("message", (msg, rinfo) => {
    const txt = msg.toString("utf8");
    seenClientPorts.set(txt, rinfo.port);
    // Echo reply back to the exact ephemeral source port
    mockRlServer.send(Buffer.from(`ACK:${txt}`), rinfo.port, rinfo.address);
  });

  const sessionKey = generateSessionKey();
  const hostTunnel = new HostUdpTunnel({ sessionKey, rlTargetPort: mockRlPort });
  const { localPort: hostExtPort } = await hostTunnel.start(0);

  const clientA = new ClientUdpTunnel({
    peerId: "friend-A",
    sessionKey,
    hostIp: "127.0.0.1",
    hostPort: hostExtPort,
  });
  const clientB = new ClientUdpTunnel({
    peerId: "friend-B",
    sessionKey,
    hostIp: "127.0.0.1",
    hostPort: hostExtPort,
  });

  const infoA = await clientA.start(0);
  const infoB = await clientB.start(0);
  // Wait briefly for punch -> direct_p2p
  await new Promise((r) => setTimeout(r, 250));

  // Simulate two local RocketLeague.exe clients talking to their respective local proxies
  const simGameA = dgram.createSocket("udp4");
  const simGameB = dgram.createSocket("udp4");

  const replyA = new Promise<string>((resolve) =>
    simGameA.once("message", (m) => resolve(m.toString("utf8")))
  );
  const replyB = new Promise<string>((resolve) =>
    simGameB.once("message", (m) => resolve(m.toString("utf8")))
  );

  simGameA.send(Buffer.from("HELLO-A"), infoA.localPort, "127.0.0.1");
  simGameB.send(Buffer.from("HELLO-B"), infoB.localPort, "127.0.0.1");

  const [gotA, gotB] = await Promise.all([replyA, replyB]);
  assert.equal(gotA, "ACK:HELLO-A");
  assert.equal(gotB, "ACK:HELLO-B");

  const portA = seenClientPorts.get("HELLO-A");
  const portB = seenClientPorts.get("HELLO-B");
  assert.ok(portA && portB && portA !== portB, "Each friend MUST arrive at UE3 from a distinct local UDP port");

  simGameA.close();
  simGameB.close();
  clientA.close();
  clientB.close();
  hostTunnel.close();
  mockRlServer.close();
});

test("detectRocketLeagueInstalls runs cleanly on this Windows machine", async () => {
  const installs = await detectRocketLeagueInstalls();
  assert.ok(Array.isArray(installs));
  for (const inst of installs) {
    assert.ok(validateNoEacExecutable(inst.exePath).ok);
  }
});

test("mapPlatformToRlbotLauncher maps Steam, Epic, Heroic, Legendary for RLBot v5 No-EAC launch", () => {
  assert.deepEqual(mapPlatformToRlbotLauncher("steam"), { launcher: "Steam", launcherArg: "" });
  assert.deepEqual(mapPlatformToRlbotLauncher("epic"), { launcher: "Epic", launcherArg: "" });
  assert.deepEqual(mapPlatformToRlbotLauncher("heroic"), { launcher: "Custom", launcherArg: "heroic" });
  assert.deepEqual(mapPlatformToRlbotLauncher("legendary"), { launcher: "Custom", launcherArg: "legendary" });

  const epicToml = buildMatchToml({
    mapUpk: "Stadium_P",
    existingMatchBehavior: "Restart",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: [],
    launcher: "Epic",
  });
  assert.ok(epicToml.includes('launcher = "Epic"'));

  const heroicToml = buildMatchToml({
    mapUpk: "Stadium_P",
    existingMatchBehavior: "Restart",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: [],
    launcher: "Custom",
    launcherArg: "heroic",
  });
  assert.ok(heroicToml.includes('launcher = "Custom"'));
  assert.ok(heroicToml.includes('launcher_arg = "heroic"'));
});

test("resolveBotsAgainstLiveList prevents BOT_NOT_FOUND for stale names like AstraV5, Nexto, RippleV1.1", () => {
  const sampleLive: RocketHostBot[] = [
    { name: "Ordis", displayName: "Ordis", family: "", description: "", developer: "", tags: [], ...classifyRHostBot("Ordis", "Ordis") },
    { name: "Kilobyte", displayName: "Kilobyte", family: "", description: "", developer: "", tags: [], ...classifyRHostBot("Kilobyte", "Kilobyte") },
    { name: "Astra", displayName: "Astra", family: "", description: "", developer: "", tags: [], ...classifyRHostBot("Astra", "Astra") },
    { name: "Daizen", displayName: "Daizen", family: "", description: "", developer: "", tags: [], ...classifyRHostBot("Daizen", "Daizen") },
    { name: "Wisp", displayName: "Wisp v2-124B", family: "", description: "", developer: "", tags: [], ...classifyRHostBot("Wisp", "Wisp v2-124B") },
    { name: "Vortex", displayName: "Vortex v0", family: "", description: "", developer: "", tags: [], ...classifyRHostBot("Vortex", "Vortex v0") },
    { name: "RocketLM", displayName: "RocketLM", family: "", description: "", developer: "", tags: [], ...classifyRHostBot("RocketLM", "RocketLM") },
  ];

  const med = resolveBotsAgainstLiveList({
    liveBots: sampleLive,
    requestedBots: ["Necto", "AstraV5", "UnknownBot999"],
    count: 3,
    difficulty: "medium",
    hardSubTier: "gc",
  });
  assert.equal(med.resolved.length, 3);
  assert.equal(med.resolved[0], "Kilobyte");
  assert.equal(med.resolved[1], "Astra");
  assert.ok(sampleLive.some((b) => b.name === med.resolved[2]));

  const ssl = resolveBotsAgainstLiveList({
    liveBots: sampleLive,
    requestedBots: ["RippleV1.1", "Fury", "Nexto"],
    count: 3,
    difficulty: "hard",
    hardSubTier: "ssl",
  });
  assert.deepEqual(ssl.resolved, ["Vortex", "RocketLM", "Wisp"]);
});

test("Private match password & mutator flags apply to LAN host & RocketHost", () => {
  const lanCmd = buildLanHostCommand("Stadium_P", ["10Minutes", "UnlimitedBooster"], "KHSafe99x2");
  assert.ok(lanCmd.includes("?Password=KHSafe99x2"));
  assert.ok(lanCmd.includes("PlayerCount8"));
  assert.ok(lanCmd.includes("10Minutes"));
  assert.ok(lanCmd.includes("UnlimitedBooster"));

  const joinCmd = buildLanJoinCommand("127.0.0.1", 7777, "KHSafe99x2");
  assert.equal(joinCmd, "open 127.0.0.1:7777?Lan?Password=KHSafe99x2");

  const tags = buildRocketHostMutatorTags({
    matchLength: "TenMinutes",
    boostAmount: "UnlimitedBoost",
    maxScore: "FiveGoals",
  });
  assert.ok(tags.includes("PlayerCount8"));
  assert.ok(tags.includes("10Minutes"));
  assert.ok(tags.includes("UnlimitedBooster"));
  assert.ok(tags.includes("Max5"));
});

test("v1.9.0 Adaptive bot style strictly gates styles to bot capabilities & player stats", () => {
  // Low-MMR Bronze/Silver bot -> strictly Balanced only (cannot do Mechanical/Pass-First!)
  const bronzeStyles = getSupportedBotPlaystyles({ botMmr: 380, botEngine: "Element", mode: "1v1" });
  assert.deepEqual(bronzeStyles, ["Balanced"]);

  // Gold/Diamond 1v1 bot -> no Mechanical Carry and no Passing Playmaker in 1v1
  const dia1s = getSupportedBotPlaystyles({ botMmr: 950, botEngine: "Element", mode: "1v1" });
  assert.ok(!dia1s.includes("Mechanical Carry"));
  assert.ok(!dia1s.includes("Passing Playmaker"));

  // SSL Chronos in 2v2 -> supports Mechanical Carry and Passing Playmaker
  const ssl2s = getSupportedBotPlaystyles({ botMmr: 1950, botEngine: "ChronosV2.1", mode: "2v2" });
  assert.ok(ssl2s.includes("Mechanical Carry"));
  assert.ok(ssl2s.includes("Passing Playmaker"));

  // Adaptive picker returns a valid supported style weighted by real player stats
  for (let i = 0; i < 10; i++) {
    const picked = pickAdaptiveBotStyle({
      botMmr: 1950,
      botEngine: "ChronosV2.1",
      mode: "2v2",
      playerStats: {
        matchesPlayed: 12,
        winRatePct: 75,
        avgGoalsPerMatch: 4.5,
        avgSavesPerMatch: 2.5,
        avgSpeedUu: 1550,
        zeroBoostPct: 18,
      },
      rng: () => i / 10,
    });
    assert.ok(ssl2s.includes(picked));
  }
});

test("v1.9.0 Full official RLBot v5 TOML mutators and RocketHost UE3 mutator tags emit accurately", () => {
  const toml = buildMatchToml({
    mapUpk: "Stadium_P",
    existingMatchBehavior: "Restart",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: [],
    matchLength: "TenMinutes",
    maxScore: "FiveGoals",
    boostAmount: "UnlimitedBoost",
    boostStrength: "Two",
    gameSpeed: "SloMo",
    gravity: "Low",
    ballSize: "Large",
    ballType: "Cube",
    ballBounciness: "High",
    demolish: "OnContact",
    respawnTime: "OneSecond",
    rumble: "SpikesOnly",
    multiBall: "Two",
    jump: "Unlimited",
    inputRestriction: "Backwards",
    skipReplays: true,
  });
  assert.ok(toml.includes('boost_strength = "Two"'));
  assert.ok(toml.includes('gravity = "Low"'));
  assert.ok(toml.includes('ball_size = "Large"'));
  assert.ok(toml.includes('ball_type = "Cube"'));
  assert.ok(toml.includes('demolish = "OnContact"'));
  assert.ok(toml.includes('rumble = "SpikesOnly"'));
  assert.ok(toml.includes('multi_ball = "Two"'));
  assert.ok(toml.includes('jump = "Unlimited"'));
  assert.ok(toml.includes('input_restriction = "Backwards"'));

  const tags = buildRocketHostMutatorTags({
    matchLength: "TenMinutes",
    maxScore: "FiveGoals",
    boostAmount: "UnlimitedBoost",
    boostStrength: "Two",
    gravity: "Low",
    ballSize: "Large",
    ballType: "Cube",
    demolish: "OnContact",
    rumble: "SpikesOnly",
  });
  assert.ok(tags.includes("BoostMultiplier2x"));
  assert.ok(tags.includes("LowGravity"));
  assert.ok(tags.includes("BigBall"));
  assert.ok(tags.includes("BallType_Cube"));
  assert.ok(tags.includes("DemolishAll"));
  assert.ok(tags.includes("ItemsModeSpikesOnly"));
});

test("Custom asymmetric matchups (1v4, 3v2, 2v4) compute exact human, bot, and spectator lineups", () => {
  const threeFriends = [
    { userId: "u1", displayName: "Leader", avatarColor: "#38BDF8", team: "blue" as const },
    { userId: "u2", displayName: "Mate2", avatarColor: "#A855F7", team: "blue" as const },
    { userId: "u3", displayName: "Mate3", avatarColor: "#22C55E", team: "blue" as const },
  ];

  // 1v4: 1 human plays, 2 auto-spectate, 0 blue bots, 4 orange SSL bots
  const oneVFour = computeMatchLineup({
    mode: "1v4",
    difficulty: "hard",
    hardSubTier: "ssl",
    transport: "rockethost",
    humans: threeFriends,
    fillTeammateBots: true,
  });
  assert.equal(oneVFour.blueHumans.length, 1);
  assert.equal(oneVFour.spectators.length, 2);
  assert.equal(oneVFour.blueBots.length, 0);
  assert.equal(oneVFour.orangeBots.length, 4);

  // 3v2: all 3 friends play vs 2 orange bots
  const threeVTwo = computeMatchLineup({
    mode: "3v2",
    difficulty: "hard",
    hardSubTier: "ssl",
    transport: "rockethost",
    humans: threeFriends,
    fillTeammateBots: true,
  });
  assert.equal(threeVTwo.blueHumans.length, 3);
  assert.equal(threeVTwo.spectators.length, 0);
  assert.equal(threeVTwo.blueBots.length, 0);
  assert.equal(threeVTwo.orangeBots.length, 2);

  // 2v4: 2 friends play, 1 spectates vs 4 orange bots
  const twoVFour = computeMatchLineup({
    mode: "2v4",
    difficulty: "hard",
    hardSubTier: "gc",
    transport: "rockethost",
    humans: threeFriends,
    fillTeammateBots: true,
  });
  assert.equal(twoVFour.blueHumans.length, 2);
  assert.equal(twoVFour.spectators.length, 1);
  assert.equal(twoVFour.orangeBots.length, 4);

  // 1v1 Private Human vs Human with 3rd friend moved to Spectate -> 0 bots spawned!
  const pvp1v1 = computeMatchLineup({
    mode: "1v1",
    difficulty: "hard",
    hardSubTier: "ssl",
    transport: "p2p",
    humans: [
      { userId: "u1", displayName: "Leader", avatarColor: "#38BDF8", team: "blue" },
      { userId: "u2", displayName: "Mate2", avatarColor: "#A855F7", team: "orange" },
      { userId: "u3", displayName: "Mate3", avatarColor: "#22C55E", team: "spectator" },
    ],
    fillTeammateBots: true,
  });
  assert.equal(pvp1v1.blueHumans.length, 1);
  assert.equal(pvp1v1.orangeHumans.length, 1);
  assert.equal(pvp1v1.spectators.length, 1);
  assert.equal(pvp1v1.blueBots.length, 0);
  assert.equal(pvp1v1.orangeBots.length, 0);
});

test("Private HostUdpTunnel strictly blocks uninvited strangers and empty allowlists", async () => {
  const mockRlServer = dgram.createSocket("udp4");
  await new Promise<void>((r) => mockRlServer.bind(0, "127.0.0.1", r));
  const mockRlPort = mockRlServer.address().port;

  const receivedPayloads: string[] = [];
  mockRlServer.on("message", (msg) => {
    receivedPayloads.push(msg.toString("utf8"));
  });

  const sessionKey = generateSessionKey();
  const hostTunnel = new HostUdpTunnel({
    sessionKey,
    rlTargetPort: mockRlPort,
    allowedPeerIds: ["invited-friend"],
  });
  const { localPort: hostExtPort } = await hostTunnel.start(0);

  // Uninvited stranger tries to punch and send encrypted packet (even with leaked key!)
  assert.equal(hostTunnel.punchPeer("random-stranger", "127.0.0.1", 55555), false);
  assert.equal(hostTunnel.punchPeer("invited-friend", "127.0.0.1", 55555), true);

  const strangerFrame = encryptTunnelFrame(sessionKey, 0x4b, "random-stranger", Buffer.from("STRANGER_PACKET"));
  const friendFrame = encryptTunnelFrame(sessionKey, 0x4b, "invited-friend", Buffer.from("FRIEND_PACKET"));

  const sender = dgram.createSocket("udp4");
  sender.send(strangerFrame, hostExtPort, "127.0.0.1");
  hostTunnel.ingestRelayFrame(strangerFrame.toString("base64"));
  sender.send(friendFrame, hostExtPort, "127.0.0.1");

  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(receivedPayloads, ["FRIEND_PACKET"]);

  // Empty allowlist must reject ALL peers (never default to allow-all)
  const lockedSoloTunnel = new HostUdpTunnel({
    sessionKey,
    rlTargetPort: mockRlPort,
    allowedPeerIds: [],
  });
  await lockedSoloTunnel.start(0);
  assert.equal(lockedSoloTunnel.punchPeer("invited-friend", "127.0.0.1", 55555), false);
  lockedSoloTunnel.ingestRelayFrame(friendFrame.toString("base64"));
  await new Promise((r) => setTimeout(r, 120));
  assert.deepEqual(receivedPayloads, ["FRIEND_PACKET"]);

  sender.close();
  lockedSoloTunnel.close();
  hostTunnel.close();
  mockRlServer.close();
});

test("Bidirectional Host-initiated NAT punch upgrades ClientUdpTunnel to direct_p2p cleanly", async () => {
  const sessionKey = generateSessionKey();
  const hostTunnel = new HostUdpTunnel({
    sessionKey,
    rlTargetPort: 7777,
    allowedPeerIds: ["friend-punch"],
  });
  const hostInfo = await hostTunnel.start(0);
  assert.ok(hostInfo.localPort > 0);

  // Client starts WITHOUT knowing Host's port yet, then receives Host's PUNCH directly
  const clientTunnel = new ClientUdpTunnel({
    peerId: "friend-punch",
    sessionKey,
    hostLanIp: "127.0.0.1",
    hostLanPort: hostInfo.localPort,
  });
  const clientInfo = await clientTunnel.start(0);
  assert.ok(clientInfo.localPort > 0);

  await new Promise((r) => setTimeout(r, 300));
  assert.equal(clientTunnel.getStatus().mode, "direct_p2p");

  clientTunnel.close();
  hostTunnel.close();
});

test("MMR engine enforces fair bounded deltas (+6..+15 win, -6..-14 loss) and authentic RL rank tiers", () => {
  const closeWin = calculateMmrDelta({
    playerMmr: 950,
    opponentMmr: 950,
    won: true,
    goalsFor: 3,
    goalsAgainst: 2,
    matchesPlayed: 20,
  });
  assert.ok(closeWin.delta >= 6 && closeWin.delta <= 15);

  const blowoutWin = calculateMmrDelta({
    playerMmr: 950,
    opponentMmr: 950,
    won: true,
    goalsFor: 7,
    goalsAgainst: 1,
    matchesPlayed: 20,
  });
  assert.ok(blowoutWin.delta > closeWin.delta && blowoutWin.delta <= 15);

  const otLoss = calculateMmrDelta({
    playerMmr: 950,
    opponentMmr: 950,
    won: false,
    goalsFor: 2,
    goalsAgainst: 3,
    matchesPlayed: 20,
    isOvertime: true,
  });
  assert.ok(otLoss.delta <= -6 && otLoss.delta >= -14);

  assert.equal(getRankFromMmr(560).family, "Gold");
  assert.equal(getRankFromMmr(950).family, "Diamond");
  assert.equal(getRankFromMmr(1250).family, "Champion");
  assert.equal(getRankFromMmr(1500).family, "Grand Champion");
  assert.equal(getRankFromMmr(1900).family, "Supersonic Legend");
});

test("Permanent 1-to-1 bot identities never change names and scale cleanly by MMR", () => {
  const nextoBot = {
    name: "Nexto",
    agentId: "rlbot/nexto",
    configPath: "C:\\RLBot5\\nexto\\bot.toml",
    tier: "hard" as const,
    subTier: "gc" as const,
  };
  const id1 = resolvePermanentBotIdentity(nextoBot);
  const id2 = resolvePermanentBotIdentity(nextoBot);
  assert.equal(id1.botId, "bot:nexto");
  assert.equal(id1.gamertag, id2.gamertag);
  assert.equal(id1.gamertag, "zenlover123");

  // Unlisted custom bot also gets deterministic permanent identity every time
  const customBot = {
    name: "AstraV9",
    agentId: "custom/astra_v9",
    configPath: "C:\\RLBot5\\astra\\bot.toml",
    tier: "hard" as const,
    subTier: "ssl" as const,
  };
  const c1 = resolvePermanentBotIdentity(customBot);
  const c2 = resolvePermanentBotIdentity(customBot);
  assert.equal(c1.botId, c2.botId);
  assert.equal(c1.gamertag, c2.gamertag);

  // Every bot in PERSISTENT_BOT_ROSTER has unique botId, unique gamertag, and ZERO Psyonix defaults!
  assert.equal(new Set(PERSISTENT_BOT_ROSTER.map((b) => b.botId)).size, PERSISTENT_BOT_ROSTER.length);
  assert.equal(new Set(PERSISTENT_BOT_ROSTER.map((b) => b.gamertag)).size, PERSISTENT_BOT_ROSTER.length);
  assert.ok(PERSISTENT_BOT_ROSTER.every((b) => b.kind === "rlbot"), "ZERO Psyonix bots allowed in v1.2.0 roster");

  const sampleCustomBots = [
    { name: "TensorBot", agentId: "rlbot/tensorbot", configPath: "C:\\RLBot5\\tensorbot.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "Element", agentId: "rlbot/element", configPath: "C:\\RLBot5\\element.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "Beast", agentId: "rlbot/beast", configPath: "C:\\RLBot5\\beast.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "Kira", agentId: "rlbot/kira", configPath: "C:\\RLBot5\\kira.toml", tier: "easy" as const, subTier: "diamond" as const },
  ];
  const goldAssigned = selectMmrMatchedBots({
    targetMmr: 590,
    count: 3,
    mode: "3v3",
    installedBots: sampleCustomBots,
  });
  assert.equal(goldAssigned.length, 3);
  assert.equal(new Set(goldAssigned.map((b) => b.botId)).size, 3);
  assert.ok(goldAssigned.every((b) => b.kind === "rlbot" && Boolean(b.configPath)));
  assert.ok(goldAssigned.every((b) => b.estimatedMmr <= 690), "Gold queue stays strictly in Gold rank band");

  const toml = buildMatchToml({
    mapUpk: "Stadium_P",
    existingMatchBehavior: "Restart",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: [],
    customCars: [
      { team: 1, type: "psyonix", skill: "AllStar", name: "zenlover123" },
      { team: 0, type: "rlbot", configPath: "C:\\RLBot5\\bot.toml", name: "MustyFlick99" },
    ],
    includeLocalHumanBlue: true,
    launcher: "Steam",
  });
  assert.ok(toml.includes('name = "zenlover123"'));
  assert.ok(toml.includes('type = "psyonix"'));
  assert.ok(toml.includes('skill = "AllStar"'));
  assert.ok(toml.includes('name = "MustyFlick99"'));
});

test("Overtime-safe match end, 20-goal warning, 21-goal mercy rule, and reciprocal live bot MMR", () => {
  // Never end on a tie (must wait through overtime!)
  assert.equal(
    evaluateMatchEndCondition({ blueScore: 2, orangeScore: 2, matchPhase: 7, isOvertime: false, samples: 100 }).action,
    "continue"
  );
  assert.equal(
    evaluateMatchEndCondition({ blueScore: 2, orangeScore: 2, matchPhase: 3, isOvertime: true, samples: 100 }).action,
    "continue"
  );
  // Overtime golden goal with a clear winner -> end_overtime
  assert.equal(
    evaluateMatchEndCondition({ blueScore: 3, orangeScore: 2, matchPhase: 7, isOvertime: true, samples: 100 }).action,
    "end_overtime"
  );
  // Exact 20-goal differential -> warn_mercy (do NOT close yet!)
  assert.equal(
    evaluateMatchEndCondition({ blueScore: 20, orangeScore: 0, matchPhase: 4, isOvertime: false, samples: 80 }).action,
    "warn_mercy"
  );
  assert.equal(
    evaluateMatchEndCondition({ blueScore: 0, orangeScore: 20, matchPhase: 4, isOvertime: false, samples: 80 }).action,
    "warn_mercy"
  );
  // 21-goal differential -> end_mercy immediately
  assert.equal(
    evaluateMatchEndCondition({ blueScore: 21, orangeScore: 0, matchPhase: 4, isOvertime: false, samples: 80 }).action,
    "end_mercy"
  );
  assert.equal(
    evaluateMatchEndCondition({ blueScore: 0, orangeScore: 21, matchPhase: 4, isOvertime: false, samples: 80 }).action,
    "end_mercy"
  );

  // Reciprocal Bot MMR: if player loses 0-21 to zenlover123 (Nexto), bot GAINS MMR
  const botLossCase = computeBotMmrUpdates({
    botParticipants: [{ botId: "bot:nexto", gamertag: "zenlover123", botEngine: "Nexto", team: 1, mmrBefore: 1555 }],
    blueScore: 0,
    orangeScore: 21,
    humanTeam: 0,
    humanMmr: 1500,
    playlist: "ranked_1v1",
    isOvertime: false,
  });
  assert.equal(botLossCase.length, 1);
  assert.equal(botLossCase[0].won, true);
  assert.ok(botLossCase[0].mmrDelta > 0);
  assert.equal(botLossCase[0].mmrAfter, 1555 + botLossCase[0].mmrDelta);

  // If friend beats zenlover123 21-0, bot LOSES MMR
  const botWinCase = computeBotMmrUpdates({
    botParticipants: [{ botId: "bot:nexto", gamertag: "zenlover123", botEngine: "Nexto", team: 1, mmrBefore: botLossCase[0].mmrAfter }],
    blueScore: 21,
    orangeScore: 0,
    humanTeam: 0,
    humanMmr: 1500,
    playlist: "ranked_1v1",
    isOvertime: false,
  });
  assert.equal(botWinCase[0].won, false);
  assert.ok(botWinCase[0].mmrDelta < 0);
  assert.ok(botWinCase[0].mmrAfter < botLossCase[0].mmrAfter);
});

test("Weak-point telemetry analyzer accurately diagnoses boost, overcommits, saves, and shots", () => {
  const { weakPoints, pillars } = generateWeakPointDiagnostics(
    {
      samplesCollected: 1200,
      avgBoost: 24,
      zeroBoostPct: 26.5,
      fullBoostPct: 4,
      avgSpeedUu: 1090,
      supersonicPct: 12,
      slowPct: 33,
      airbornePct: 11,
      defensiveThirdPct: 25,
      midfieldPct: 40,
      offensiveThirdPct: 35,
      avgBallDistUu: 1850,
      doubleCommitPct: 19.4,
      overcommitsLeadingToGoals: 2,
      kickoffGoalsConceded: 1,
      shotAccuracyPct: 20,
      saveRatePct: 0,
    },
    { score: 340, goals: 0, assists: 0, saves: 0, shots: 1, demos: 0, ownGoals: 0 },
    4,
    true
  );

  const ids = weakPoints.map((w) => w.id);
  assert.ok(ids.includes("boost_starved"));
  assert.ok(ids.includes("overcommit_goals"));
  assert.ok(ids.includes("kickoff_conceded"));
  assert.ok(ids.includes("double_commit"));
  assert.ok(ids.includes("low_momentum"));
  assert.ok(ids.includes("zero_saves_under_pressure"));
  assert.ok(ids.includes("low_shot_pressure"));
  assert.ok(pillars.boost < 60 && pillars.positioning < 60);
});

test("v1.1.0 RLBot v5 InitComplete (tag 12), BotConsistencyNudge DesiredGameState, and LAN ?Port=7777", () => {
  // 1. Verify InitComplete (tag 12) wire format — required by RLBotServer v5 before GamePacket streams!
  const initBuf = encodeInitComplete();
  assert.equal(initBuf.readUInt16BE(0), initBuf.length - 2);
  const initBb = new flatbuffers.ByteBuffer(initBuf.subarray(2));
  const initRoot = initBb.readInt32(initBb.position()) + initBb.position();
  const initVt = initRoot - initBb.readInt32(initRoot);
  const initTypeOff = initBb.readInt16(initVt + 4);
  assert.equal(initBb.readUint8(initRoot + initTypeOff), InterfaceMessageTag.InitComplete);

  // 2. Verify DesiredBotConsistencyNudge leaves untouched human cars empty & sets bot car boost/vel
  const nudgeBuf = encodeDesiredBotConsistencyNudge(4, [
    { carIndex: 2, boostAmount: 24.5, velZ: -180 },
  ]);
  assert.equal(nudgeBuf.readUInt16BE(0), nudgeBuf.length - 2);
  const nBb = new flatbuffers.ByteBuffer(nudgeBuf.subarray(2));
  const nRoot = nBb.readInt32(nBb.position()) + nBb.position();
  const nVt = nRoot - nBb.readInt32(nRoot);
  assert.equal(nBb.readUint8(nRoot + nBb.readInt16(nVt + 4)), InterfaceMessageTag.DesiredGameState);
  const dgsTableOff = nBb.readInt16(nVt + 6);
  const dgsPos = nRoot + dgsTableOff + nBb.readInt32(nRoot + dgsTableOff);
  const dgsVt = dgsPos - nBb.readInt32(dgsPos);
  const carFieldOff = nBb.readInt16(dgsVt + 6);
  const carVecPos = dgsPos + carFieldOff + nBb.readInt32(dgsPos + carFieldOff);
  assert.equal(nBb.readInt32(carVecPos), 4); // exact 4 car entries

  // 3. Verify LAN host command pins ?Port=7777 explicitly so NAT/P2P tunnel always hits the right port
  const lanCmd = buildLanHostCommand("Stadium_P", ["PlayerCount8"], "Pass123");
  assert.ok(lanCmd.includes("?Port=7777"));
});

test("v1.1.0 65-bot roster enforces strict Diamond ceiling, human-like consistency, and HLTV rating", () => {
  assert.equal(PERSISTENT_BOT_ROSTER.length, 65);
  // Only #1 Top SSL reaches 98% consistency; no bot exceeds 98%
  const maxCons = Math.max(...PERSISTENT_BOT_ROSTER.map((b) => b.consistency));
  assert.equal(maxCons, 98);
  const top98 = PERSISTENT_BOT_ROSTER.filter((b) => b.consistency === 98);
  assert.equal(top98.length, 1);
  assert.equal(top98[0].botId, "bot:lebot");

  // Diamond bots stay <= 80% consistency and NEVER pull SSL bots like Nexto/Ripple/Chronos/Seer
  assert.ok(getHumanConsistencyForMmr(950) <= 80);
  const mockInstalled = [
    { name: "Element", agentId: "rlbot/element", configPath: "C:\\bots\\element.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "Phoenix", agentId: "rlbot/phoenix", configPath: "C:\\bots\\phoenix.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "ReliefBot", agentId: "rlbot/relief", configPath: "C:\\bots\\relief.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "Nexto", agentId: "rlbot/nexto", configPath: "C:\\bots\\nexto.toml", tier: "hard" as const, subTier: "gc" as const },
    { name: "Ripple", agentId: "rlbot/ripple", configPath: "C:\\bots\\ripple.toml", tier: "hard" as const, subTier: "ssl" as const },
    { name: "Seer", agentId: "rlbot/seer", configPath: "C:\\bots\\seer.toml", tier: "hard" as const, subTier: "ssl" as const },
  ];
  for (let trial = 0; trial < 10; trial++) {
    const picked = selectMmrMatchedBots({
      targetMmr: 950,
      count: 3,
      mode: "3v3",
      installedBots: mockInstalled,
    });
    assert.equal(picked.length, 3);
    assert.ok(picked.every((b) => b.estimatedMmr <= 1120), "Diamond queue must NEVER pick GC/SSL bots");
    assert.ok(picked.every((b) => b.consistency <= 82), "Diamond bots must remain human-like (<=82%)");
  }

  // HLTV Rating 2.0 bounded cleanly between 0.50 and 2.00
  const ratingSsl = computeCompetitorRating({ wins: 40, losses: 5, goalsPerGame: 3.1, assistsPerGame: 1.4, savesPerGame: 2.5, consistency: 98, mmr: 2200 });
  const ratingBronze = computeCompetitorRating({ wins: 2, losses: 18, goalsPerGame: 0.4, assistsPerGame: 0.1, savesPerGame: 0.3, consistency: 40, mmr: 180 });
  assert.ok(ratingSsl > ratingBronze);
  assert.ok(ratingSsl <= 2.0 && ratingBronze >= 0.5);
});

test("v1.2.0 HostUdpTunnel preserves relay fallback under asymmetric/symmetric NAT", async () => {
  const mockRlServer = dgram.createSocket("udp4");
  await new Promise<void>((r) => mockRlServer.bind(0, "127.0.0.1", r));
  const mockRlPort = mockRlServer.address().port;
  mockRlServer.on("message", (msg, rinfo) => {
    mockRlServer.send(Buffer.from(`ECHO:${msg.toString("utf8")}`), rinfo.port, rinfo.address);
  });

  const relayedBack: Array<{ peerId: string; frameB64: string }> = [];
  const sessionKey = generateSessionKey();
  const hostTunnel = new HostUdpTunnel({
    sessionKey,
    rlTargetPort: mockRlPort,
    allowedPeerIds: ["sym-nat-friend"],
    onRelayOut: (peerId, frameB64) => relayedBack.push({ peerId, frameB64 }),
  });
  const hostInfo = await hostTunnel.start(0);

  // Even if a one-way UDP PUNCH arrived from friend, DATA arriving over WebSocket relay MUST reply over relay!
  const punchFrame = encryptTunnelFrame(sessionKey, 0x50, "sym-nat-friend", Buffer.from("PUNCH"));
  const sender = dgram.createSocket("udp4");
  sender.send(punchFrame, hostInfo.localPort, "127.0.0.1");
  await new Promise((r) => setTimeout(r, 80));

  const dataFrame = encryptTunnelFrame(sessionKey, 0x4b, "sym-nat-friend", Buffer.from("UE3-JOIN-REQ"));
  hostTunnel.ingestRelayFrame(dataFrame.toString("base64"));
  await new Promise((r) => setTimeout(r, 150));

  assert.ok(relayedBack.length >= 1, "Replies MUST flow back over relay when client sends DATA via relay");
  const dec = decryptTunnelFrame(sessionKey, Buffer.from(relayedBack[0].frameB64, "base64"));
  assert.equal(dec?.payload.toString("utf8"), "ECHO:UE3-JOIN-REQ");

  sender.close();
  hostTunnel.close();
  mockRlServer.close();
});

test("v1.3.0 ARENA_PRESETS covers all 42 verified Rocket League maps & auto-rotates without repeats", () => {
  assert.ok(ARENA_PRESETS.length >= 40, `Expected >=40 arenas, got ${ARENA_PRESETS.length}`);
  const uniqueUpks = new Set(ARENA_PRESETS.map((a) => a.upk.toLowerCase()));
  assert.equal(uniqueUpks.size, ARENA_PRESETS.length, "All arena UPKs must be unique");
  assert.equal(getArenaDisplayName(RANDOM_ALL_ARENA_KEY), "All Arenas (Auto-Rotate)");

  // Rotate 10 times with deterministic RNG -> must pick 10 distinct maps with ZERO repeats!
  let recent: string[] = [];
  const pickedMaps: string[] = [];
  for (let i = 0; i < 10; i++) {
    const res = pickNextArena(RANDOM_ALL_ARENA_KEY, recent, () => 0);
    assert.ok(!pickedMaps.includes(res.upk), `Repeated arena too soon: ${res.upk}`);
    pickedMaps.push(res.upk);
    recent = res.nextRecent;
  }
  assert.equal(new Set(pickedMaps).size, 10);

  // Explicit arena selection must be honored verbatim
  const explicit = pickNextArena("NeoTokyo_Standard_P", recent);
  assert.equal(explicit.upk, "NeoTokyo_Standard_P");
  assert.equal(explicit.name, "Neo Tokyo");
});

test("v1.3.0 Custom Pitch Orange/Blue edits & 1v3/2v2 mode changes NEVER reset the other team", () => {
  let state = {
    selectedMode: "2v2" as const,
    selectedDifficulty: "hard" as const,
    selectedHardSubTier: "ssl" as const,
    selectedArena: RANDOM_ALL_ARENA_KEY,
    selectedTransport: "p2p" as const,
    selectedPreferredBot: "",
    fillTeammateBots: true,
    customBlueBots: [] as string[],
    customOrangeBots: [] as string[],
  };

  // 1. User edits Orange bots first
  state = applyMatchConfigPatch(state, {
    transport: "p2p",
    customOrangeBots: ["ChronosV2.1", "GalactusV2"],
  });
  assert.deepEqual(state.customOrangeBots, ["ChronosV2.1", "GalactusV2"]);

  // 2. User now edits Blue bot (even if transport: "p2p" is included) -> Orange MUST NOT RESET!
  state = applyMatchConfigPatch(state, {
    transport: "p2p",
    customBlueBots: ["Ripple v1.1"],
  });
  assert.deepEqual(state.customBlueBots, ["Ripple v1.1"]);
  assert.deepEqual(state.customOrangeBots, ["ChronosV2.1", "GalactusV2"]);

  // 3. User changes arena & toggles fillTeammateBots -> NEITHER team resets!
  state = applyMatchConfigPatch(state, { arena: "Underwater_P", transport: "p2p" });
  state = applyMatchConfigPatch(state, { fillTeammateBots: true });
  assert.deepEqual(state.customBlueBots, ["Ripple v1.1"]);
  assert.deepEqual(state.customOrangeBots, ["ChronosV2.1", "GalactusV2"]);

  // 4. User switches from 2v2 to 2v3 -> existing 2 Orange bots & 1 Blue bot STAY preserved, 3rd Orange fills cleanly!
  state = applyMatchConfigPatch(state, { mode: "2v3" });
  assert.deepEqual(state.customBlueBots, ["Ripple v1.1"]);
  assert.deepEqual(state.customOrangeBots, ["ChronosV2.1", "GalactusV2"]);

  const lineup = computeMatchLineup({
    mode: state.selectedMode,
    difficulty: state.selectedDifficulty,
    hardSubTier: state.selectedHardSubTier,
    transport: "p2p",
    humans: [{ userId: "me", displayName: "Player", avatarColor: "#fff", team: "blue" }],
    fillTeammateBots: true,
    customBlueBots: state.customBlueBots,
    customOrangeBots: state.customOrangeBots,
  });
  assert.deepEqual(lineup.blueBots, ["Ripple v1.1"]);
  assert.equal(lineup.orangeBots.length, 3);
  assert.equal(lineup.orangeBots[0], "ChronosV2.1");
  assert.equal(lineup.orangeBots[1], "GalactusV2");
});

test("v1.3.0 CareerProfile initializes lifetimeStats cleanly for multi-match Coach tracking", () => {
  const career = createDefaultCareerProfile(650);
  assert.ok(career.lifetimeStats);
  assert.equal(career.lifetimeStats.totalMatches, 0);
  assert.equal(career.lifetimeStats.totalWins, 0);
  assert.equal(career.lifetimeStats.totalLosses, 0);
  assert.deepEqual(career.lifetimeStats.arenasPlayed, {});
});

test("v1.4.0 Early-leave protection voids 0-0 & no-bot matches and ONLY deducts MMR when trailing", () => {
  // Leaving when NO opponent bot spawned -> VOID (0 MMR lost!)
  const noBot = evaluateForfeitOutcome({
    myScore: 0,
    oppScore: 0,
    opponentCarsSeen: 0,
    activePlaySeconds: 12,
  });
  assert.equal(noBot.outcome, "void");

  // Even if score looked behind when 0 opponents spawned -> VOID!
  const noBotDown = evaluateForfeitOutcome({
    myScore: 0,
    oppScore: 1,
    opponentCarsSeen: 0,
    activePlaySeconds: 0,
  });
  assert.equal(noBotDown.outcome, "void");

  // Leaving at 0-0 with no time played -> VOID (0 MMR lost!)
  const zeroZero = evaluateForfeitOutcome({
    myScore: 0,
    oppScore: 0,
    opponentCarsSeen: 2,
    activePlaySeconds: 3,
  });
  assert.equal(zeroZero.outcome, "void");

  // Leaving while UNDER on goals (0-2) against real opponents -> LOSS (deducts MMR!)
  const trailing = evaluateForfeitOutcome({
    myScore: 0,
    oppScore: 2,
    opponentCarsSeen: 2,
    activePlaySeconds: 40,
  });
  assert.equal(trailing.outcome, "loss");

  // Leaving while ahead 2-0 (< 21 mercy) -> VOID (no free win farm, no MMR loss)
  const leading = evaluateForfeitOutcome({
    myScore: 2,
    oppScore: 0,
    opponentCarsSeen: 2,
    activePlaySeconds: 60,
  });
  assert.equal(leading.outcome, "void");

  // 21-goal Mercy Rule lead -> WIN
  const mercy = evaluateForfeitOutcome({
    myScore: 21,
    oppScore: 0,
    opponentCarsSeen: 1,
    activePlaySeconds: 180,
  });
  assert.equal(mercy.outcome, "win");
});

test("v1.4.0 Steam loginusers.vdf & Rocket League Launch.log account detector extracts Steam & Epic IDs", () => {
  const sampleVdf = `
  "users"
  {
    "76561198311396068"
    {
      "AccountName"   "henry091001"
      "PersonaName"   "Thanks for watching"
      "MostRecent"    "1"
    }
    "76561198318507841"
    {
      "AccountName"   "tjafan06"
      "PersonaName"   "Dreccan"
      "MostRecent"    "0"
    }
  }`;
  const steamParsed = parseSteamLoginUsersVdf(sampleVdf);
  assert.equal(steamParsed.length, 2);
  assert.equal(steamParsed[0].platform, "steam");
  assert.equal(steamParsed[0].platformId, "76561198311396068");
  assert.equal(steamParsed[0].platformHandle, "Thanks for watching");
  assert.equal(steamParsed[0].mostRecent, true);

  const sampleLog = `
    [1048.47] XPProgression: UniqueId=(Steam|76561198311396068|0)
    [1100.16] UserID=|bc554b64307545febd10fba605cbd91e|||Steam|76561198311396068|0
  `;
  const logParsed = parseRocketLeagueLogAccounts(sampleLog);
  assert.equal(logParsed.activeSteamId, "76561198311396068");
  assert.equal(logParsed.activeEpicId, "bc554b64307545febd10fba605cbd91e");

  const local = detectLocalPlatformAccounts();
  assert.ok(Array.isArray(local));
});

test("v1.5.0 Rank Ladder computes contiguous Div I–IV MMR thresholds & detects division/rank changes", () => {
  assert.equal(RANK_BANDS.length, 22);
  // Every non-SSL rank has 4 contiguous non-overlapping divisions
  for (const band of RANK_BANDS) {
    const divs = getRankDivisions(band);
    if (band.family === "Supersonic Legend") {
      assert.equal(divs.length, 1);
    } else {
      assert.equal(divs.length, 4);
      assert.equal(divs[0].minMmr, band.minMmr);
      assert.equal(divs[3].maxMmr, band.maxMmr);
      for (let i = 0; i < 3; i++) {
        assert.equal(divs[i].maxMmr, divs[i + 1].minMmr);
      }
    }
  }

  // Gold III (595..655): 600 = Div I, 612 = Div II (+12 MMR causes Division Up!)
  const g3d1 = getRankFromMmr(600);
  assert.equal(g3d1.tierName, "Gold III");
  assert.equal(g3d1.divisionRoman, "I");
  assert.equal(g3d1.nextDivisionLabel, "Div II");
  assert.equal(g3d1.mmrToNextDivision, 10);
  assert.equal(g3d1.mmrToNextRank, 55);

  const divUp = describeRankDivisionDelta(600, 614);
  assert.equal(divUp.kind, "div_up");
  assert.equal(divUp.after.divisionRoman, "II");

  const divDown = describeRankDivisionDelta(614, 602);
  assert.equal(divDown.kind, "div_down");
  assert.equal(divDown.after.divisionRoman, "I");

  const rankUp = describeRankDivisionDelta(648, 660);
  assert.equal(rankUp.kind, "rank_up");
  assert.equal(rankUp.after.tierName, "Platinum I");
  assert.equal(rankUp.after.divisionRoman, "I");
});

test("v1.6.0 Controller profile detector recognizes PlayStation, Xbox, Nintendo Switch, and Generic gamepads", () => {
  const ps5 = detectControllerProfile("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)");
  assert.equal(ps5.family, "playstation");
  assert.equal(ps5.confirmButtonIndex, 0);
  assert.equal(ps5.backButtonIndex, 1);
  assert.equal(getControllerActionLabel(ps5.family, "confirm"), "✕");
  assert.equal(getControllerActionLabel(ps5.family, "prev_tab"), "L1");

  const ps4 = detectControllerProfile("Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)");
  assert.equal(ps4.family, "playstation");

  const xbox = detectControllerProfile("Xbox 360 Controller (XInput STANDARD GAMEPAD)");
  assert.equal(xbox.family, "xbox");
  assert.equal(getControllerActionLabel(xbox.family, "confirm"), "A");
  assert.equal(getControllerActionLabel(xbox.family, "prev_tab"), "LB");

  const sw = detectControllerProfile("Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)");
  assert.equal(sw.family, "switch");
  assert.equal(sw.confirmButtonIndex, 1);
  assert.equal(sw.backButtonIndex, 0);
  assert.equal(getControllerActionLabel(sw.family, "prev_tab"), "L");

  const gen = detectControllerProfile("USB Gamepad 0810");
  assert.equal(gen.family, "generic");
});

test("v1.6.0 2D spatial controller navigation picks accurate Up/Down/Left/Right neighbors on a grid", () => {
  const cards = [
    { item: "1v1", rect: { left: 100, top: 200, right: 300, bottom: 350, width: 200, height: 150 } },
    { item: "2v2", rect: { left: 340, top: 200, right: 540, bottom: 350, width: 200, height: 150 } },
    { item: "3v3", rect: { left: 580, top: 200, right: 780, bottom: 350, width: 200, height: 150 } },
    { item: "play", rect: { left: 340, top: 410, right: 540, bottom: 470, width: 200, height: 60 } },
  ];

  // From 1v1 -> Right goes to 2v2
  assert.equal(findBestSpatialTarget(cards[0].rect, cards.slice(1), "right"), "2v2");
  // From 2v2 -> Right goes to 3v3, Left goes to 1v1, Down goes to play
  const othersFrom2v2 = cards.filter((c) => c.item !== "2v2");
  assert.equal(findBestSpatialTarget(cards[1].rect, othersFrom2v2, "right"), "3v3");
  assert.equal(findBestSpatialTarget(cards[1].rect, othersFrom2v2, "left"), "1v1");
  assert.equal(findBestSpatialTarget(cards[1].rect, othersFrom2v2, "down"), "play");
  // From play -> Up returns to 2v2
  assert.equal(findBestSpatialTarget(cards[3].rect, cards.slice(0, 3), "up"), "2v2");
});

test("v1.7.0 selectMmrMatchedBots strictly excludes 1v1-only bots in 2v2/3v3, 3v3-only bots in 1v1, and AFK-flagged bots", () => {
  const mockInstalled = [
    { name: "Element", agentId: "rlbot/element", configPath: "C:\\bots\\element.toml", tier: "easy" as const, subTier: "diamond" as const, supportedModes: ["1v1" as const] },
    { name: "TensorBot", agentId: "rlbot/tensor", configPath: "C:\\bots\\tensor.toml", tier: "easy" as const, subTier: "diamond" as const, supportedModes: ["1v1" as const] },
    { name: "Phoenix CS", agentId: "rlbot/phoenix", configPath: "C:\\bots\\phoenix.toml", tier: "easy" as const, subTier: "diamond" as const, supportedModes: ["1v1" as const, "2v2" as const, "3v3" as const] },
    { name: "Kilobyte[Champ I]", agentId: "rlbot/kilobyte", configPath: "C:\\bots\\kilobyte.toml", tier: "medium" as const, subTier: "champ" as const, supportedModes: ["1v1" as const, "2v2" as const, "3v3" as const] },
    { name: "ChadGPT 3v3", agentId: "rlbot/chadgpt", configPath: "C:\\bots\\chadgpt.toml", tier: "hard" as const, subTier: "gc" as const, supportedModes: ["3v3" as const] },
    { name: "Wisp v2-75B", agentId: "rlbot/wisp", configPath: "C:\\bots\\wisp.toml", tier: "hard" as const, subTier: "gc" as const, supportedModes: ["1v1" as const, "2v2" as const, "3v3" as const] },
  ];

  // In 2v2 at Gold/Diamond MMR -> MUST NEVER pick 1v1-only Element or TensorBot!
  for (let i = 0; i < 10; i++) {
    const picked2s = selectMmrMatchedBots({
      targetMmr: 650,
      count: 2,
      mode: "2v2",
      installedBots: mockInstalled,
    });
    assert.equal(picked2s.length, 2);
    assert.ok(
      picked2s.every((b) => !b.configPath.includes("element") && !b.configPath.includes("tensor")),
      "2v2 MUST never spawn 1v1-only bots that stand still!"
    );
  }

  // In 1v1 at GC MMR -> MUST NEVER pick 3v3-only ChadGPT!
  for (let i = 0; i < 10; i++) {
    const picked1s = selectMmrMatchedBots({
      targetMmr: 1700,
      count: 1,
      mode: "1v1",
      installedBots: mockInstalled,
    });
    assert.equal(picked1s.length, 1);
    assert.ok(!picked1s[0].configPath.includes("chadgpt"), "1v1 MUST never spawn 3v3-only ChadGPT!");
  }

  // If Phoenix CS is flagged AFK/broken in 2v2 via user vote or auto-detection -> MUST skip Phoenix in 2v2!
  const pickedWithBlacklist = selectMmrMatchedBots({
    targetMmr: 650,
    count: 2,
    mode: "2v2",
    installedBots: mockInstalled,
    brokenBotModes: { phoenixcs: ["2v2"] },
  });
  assert.ok(
    pickedWithBlacklist.every((b) => !b.configPath.includes("phoenix")),
    "AFK-flagged bot must never be selected for that broken mode!"
  );
});

test("Short Match (First to 5) awards/deducts 50% MMR of Long Match (5:00) for both wins and losses", () => {
  const longWin = calculateMmrDelta({
    playerMmr: 950,
    opponentMmr: 950,
    won: true,
    goalsFor: 5,
    goalsAgainst: 2,
    matchesPlayed: 20,
    matchFormat: "long",
  });
  const shortWin = calculateMmrDelta({
    playerMmr: 950,
    opponentMmr: 950,
    won: true,
    goalsFor: 5,
    goalsAgainst: 2,
    matchesPlayed: 20,
    matchFormat: "short",
  });
  assert.equal(shortWin.delta, Math.round(longWin.delta * 0.5));
  assert.ok(shortWin.delta >= 3 && shortWin.delta <= 8);
  assert.ok(shortWin.reason.includes("50% MMR"));

  const longLoss = calculateMmrDelta({
    playerMmr: 950,
    opponentMmr: 950,
    won: false,
    goalsFor: 1,
    goalsAgainst: 5,
    matchesPlayed: 20,
    matchFormat: "long",
  });
  const shortLoss = calculateMmrDelta({
    playerMmr: 950,
    opponentMmr: 950,
    won: false,
    goalsFor: 1,
    goalsAgainst: 5,
    matchesPlayed: 20,
    matchFormat: "short",
  });
  assert.equal(shortLoss.delta, -Math.max(3, Math.round(Math.abs(longLoss.delta) * 0.5)));
  assert.ok(shortLoss.delta <= -3 && shortLoss.delta >= -8);
});

test("FACEIT-style Half-Time Forfeit unlocks at 2:30 in Long Match and 1:15 or 3 goals down in Short Match", () => {
  // Long Match: locked at 2:00 (120s played, 180s remaining)
  const longEarly = evaluateForfeitEligibility({
    matchFormat: "long",
    activePlaySeconds: 120,
    gameTimeRemaining: 180,
    oppScore: 3,
  });
  assert.equal(longEarly.unlocked, false);
  assert.equal(longEarly.unlockInSec, 30);

  // Long Match: unlocked right at 2:30 (150s played, 150s remaining)
  const longHalf = evaluateForfeitEligibility({
    matchFormat: "long",
    activePlaySeconds: 150,
    gameTimeRemaining: 150,
    oppScore: 1,
  });
  assert.equal(longHalf.unlocked, true);
  assert.equal(longHalf.unlockInSec, 0);

  // Short Match: locked at 0:45 with opponent at 2 goals
  const shortEarly = evaluateForfeitEligibility({
    matchFormat: "short",
    activePlaySeconds: 45,
    gameTimeRemaining: 255,
    oppScore: 2,
  });
  assert.equal(shortEarly.unlocked, false);
  assert.equal(shortEarly.unlockInSec, 30);

  // Short Match: unlocked at 1:15 (75s)
  const shortHalf = evaluateForfeitEligibility({
    matchFormat: "short",
    activePlaySeconds: 75,
    gameTimeRemaining: 225,
    oppScore: 1,
  });
  assert.equal(shortHalf.unlocked, true);

  // Short Match: also unlocked immediately if opponent hits 3 goals
  const shortDown3 = evaluateForfeitEligibility({
    matchFormat: "short",
    activePlaySeconds: 30,
    gameTimeRemaining: 270,
    oppScore: 3,
  });
  assert.equal(shortDown3.unlocked, true);
});

test("formatRankDisplay omits redundant 'I' on Supersonic Legend and formats tiered divisions cleanly", () => {
  assert.equal(formatRankDisplay(getRankFromMmr(2100)), "Supersonic Legend");
  assert.equal(formatRankDisplay(getRankFromMmr(1900)), "Supersonic Legend");
  assert.equal(formatRankDisplay(getRankFromMmr(1840)), "Grand Champ III · Div IV");
  assert.equal(formatRankDisplay(getRankFromMmr(629)), "Gold III · Div III");
});

test("v1.9.2 player names are sanitized and embedded into LAN Host, LAN Join, and Match TOML", () => {
  assert.equal(sanitizeUe3PlayerName("Dreccan"), "Dreccan");
  assert.equal(sanitizeUe3PlayerName("Thanks for the Win!?&="), "Thanks_for_the_Win");
  assert.equal(sanitizeUe3PlayerName("   "), "Player");
  assert.equal(sanitizeUe3PlayerName("A".repeat(40)).length, 24);

  const hostCmd = buildLanHostCommand("Stadium_P", ["Max5"], "Secret99", "Dreccan RL!");
  assert.ok(hostCmd.includes("?Port=7777?Lan?Listen"));
  assert.ok(hostCmd.includes("?Password=Secret99"));
  assert.ok(hostCmd.includes("?Name=Dreccan_RL"));

  const joinCmd = buildLanJoinCommand("127.0.0.1", 51234, "Secret99", "EpicFriend#1");
  assert.equal(joinCmd, "open 127.0.0.1:51234?Lan?Password=Secret99?Name=EpicFriend1");

  const toml = buildMatchToml({
    mapUpk: "Stadium_P",
    existingMatchBehavior: "Restart",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: [],
    includeLocalHumanBlue: true,
    humanName: "Dreccan RL!",
    launcher: "Steam",
  });
  assert.ok(toml.includes('type = "human"'));
  assert.ok(toml.includes('name = "Dreccan RL!"'));
});

test("v1.9.2 P2P tunnel delivers first packet cleanly over WebSocket relay fallback even with zero direct UDP", async () => {
  const mockRlServer = dgram.createSocket("udp4");
  await new Promise<void>((r) => mockRlServer.bind(0, "127.0.0.1", r));
  const mockRlPort = mockRlServer.address().port;
  mockRlServer.on("message", (msg, rinfo) => {
    mockRlServer.send(Buffer.from(`RELAY-ACK:${msg.toString("utf8")}`), rinfo.port, rinfo.address);
  });

  const sessionKey = generateSessionKey();
  let clientTunnel!: ClientUdpTunnel;
  const hostTunnel = new HostUdpTunnel({
    sessionKey,
    rlTargetPort: mockRlPort,
    allowedPeerIds: ["epic-friend-1"],
    onRelayOut: (_peerId, frameB64) => {
      clientTunnel.ingestRelayFrame(frameB64);
    },
  });
  await hostTunnel.start(0);

  // Strict symmetric NAT simulation: NO direct hostIp/hostPort at all — 100% relayed!
  clientTunnel = new ClientUdpTunnel({
    peerId: "epic-friend-1",
    sessionKey,
    hostIp: null,
    hostPort: null,
    onRelayOut: (frameB64) => {
      hostTunnel.ingestRelayFrame(frameB64);
    },
  });
  const clientInfo = await clientTunnel.start(0);

  // Immediately fire first UE3 packet before host peer localSock has even been created!
  const simGame = dgram.createSocket("udp4");
  const replyPromise = new Promise<string>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Timed out waiting for first relayed UE3 packet")), 3000);
    simGame.once("message", (m) => {
      clearTimeout(t);
      resolve(m.toString("utf8"));
    });
  });
  simGame.send(Buffer.from("FIRST-UE3-HANDSHAKE"), clientInfo.localPort, "127.0.0.1");

  const reply = await replyPromise;
  assert.equal(reply, "RELAY-ACK:FIRST-UE3-HANDSHAKE");
  assert.equal(clientTunnel.getStatus().mode, "relayed");

  simGame.close();
  clientTunnel.close();
  hostTunnel.close();
  mockRlServer.close();
});

test("v1.9.3 resolveLocalHumanTarget locks Blue vs Orange human cars deterministically (zero PvP win/loss inversion)", () => {
  const mkPlayer = (name: string, team: number, isBot: boolean, goals = 0): DecodedPlayerFrame => ({
    name,
    team,
    isBot,
    boost: 50,
    isSupersonic: false,
    airState: 0,
    locX: 0,
    locY: 0,
    locZ: 17,
    speed: 1200,
    score: goals * 100,
    goals,
    ownGoals: 0,
    assists: 0,
    saves: 0,
    shots: goals,
    demolitions: 0,
  });

  // Blue Host is at index 0, Orange Client is at index 2 (exact 2v2 Quick Queue PvP layout)
  const players = [
    mkPlayer("BlueHost", 0, false, 1),
    mkPlayer("NordicOctane", 0, true, 1),
    mkPlayer("OrangeClient", 1, false, 3),
    mkPlayer("RotateBackpost", 1, true, 1),
  ];

  // Orange Client PC MUST resolve OrangeClient (team 1), NEVER BlueHost (team 0)!
  const orangeRes = resolveLocalHumanTarget(players, 1, "OrangeClient");
  assert.equal(orangeRes.humanTeam, 1);
  assert.equal(orangeRes.human?.name, "OrangeClient");
  assert.equal(orangeRes.human?.goals, 3);

  // Even if UE3 name hasn't replicated yet ("Player"), expectedHumanTeam=1 still locks OrangeClient!
  const orangeNoName = resolveLocalHumanTarget(players, 1, "UnreplicatedName");
  assert.equal(orangeNoName.humanTeam, 1);
  assert.equal(orangeNoName.human?.name, "OrangeClient");

  // Even while OrangeClient is temporarily demolished (absent), NEVER fall back to BlueHost!
  const whileDemoed = resolveLocalHumanTarget(
    players.filter((p) => p.name !== "OrangeClient"),
    1,
    "OrangeClient"
  );
  assert.equal(whileDemoed.humanTeam, 1);
  assert.equal(whileDemoed.human, null);

  // Reversed array order (Orange at index 0): Blue Host PC MUST still resolve BlueHost (team 0)!
  const reversed = [...players].reverse();
  const blueRes = resolveLocalHumanTarget(reversed, 0, "BlueHost");
  assert.equal(blueRes.humanTeam, 0);
  assert.equal(blueRes.human?.name, "BlueHost");

  // Multi-human same team (2v2 squad on Blue): picks exact local player by normalized name!
  const squadPlayers = [
    mkPlayer("SquadMate_A", 0, false, 0),
    mkPlayer("Thanks_for_the_Win", 0, false, 4),
    mkPlayer("BotOpp1", 1, true, 1),
  ];
  const squadRes = resolveLocalHumanTarget(squadPlayers, 0, "Thanks for the Win");
  assert.equal(squadRes.humanTeam, 0);
  assert.equal(squadRes.human?.name, "Thanks_for_the_Win");
  assert.equal(squadRes.human?.goals, 4);
});

test("v1.9.3 normalizePlaylistId maps quick_* to ranked_* and squad client recording deduplicates cleanly", () => {
  assert.equal(normalizePlaylistId("quick_1v1"), "ranked_1v1");
  assert.equal(normalizePlaylistId("quick_2v2"), "ranked_2v2");
  assert.equal(normalizePlaylistId("quick_3v3"), "ranked_3v3");
  assert.equal(normalizePlaylistId("casual_2v2"), "casual_2v2");
  assert.equal(normalizePlaylistId("tournament"), "tournament");

  // Isolate career.json in a temporary LOCALAPPDATA directory so user career is untouched
  const prevLocalAppData = process.env.LOCALAPPDATA;
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kickoff-193-test-"));
  process.env.LOCALAPPDATA = tmpRoot;
  try {
    // Blue 2 - Orange 4: Orange player MUST win (+MMR), Blue player MUST lose (-MMR)
    const orangeWin = recordSquadClientMatchResult({
      playlist: normalizePlaylistId("quick_2v2"),
      mode: "2v2",
      matchFormat: "short",
      arena: "EuroStadium_Night_P",
      blueScore: 2,
      orangeScore: 4,
      humanTeam: 1,
      isOvertime: false,
      endReason: "normal",
      opponentAvgMmr: 615,
      opponents: ["BlueHost"],
      teammates: ["RotateBackpost"],
    });
    assert.equal(orangeWin.summary.playlist, "ranked_2v2");
    assert.equal(orangeWin.summary.won, true);
    assert.ok(orangeWin.summary.mmrDelta > 0);
    assert.equal(orangeWin.career.matchHistory.length, 1);

    // Duplicate SQUAD_MATCH_COMPLETED 50ms later MUST NOT double-record or double-apply MMR!
    const dup = recordSquadClientMatchResult({
      playlist: "ranked_2v2",
      mode: "2v2",
      matchFormat: "long",
      arena: "EuroStadium_Night_P",
      blueScore: 2,
      orangeScore: 4,
      humanTeam: 1,
      isOvertime: false,
      endReason: "normal",
      opponentAvgMmr: 615,
      opponents: ["BlueHost"],
      teammates: ["RotateBackpost"],
    });
    assert.equal(dup.deduplicated, true);
    assert.equal(dup.career.matchHistory.length, 1);
    assert.equal(dup.career.playlists.ranked_2v2.mmr, orangeWin.career.playlists.ranked_2v2.mmr);
  } finally {
    if (prevLocalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("v1.9.3 telemetryAnalyzer contains ZERO mid-air bot downward velocity flinging overrides", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "telemetryAnalyzer.ts"), "utf8");
  assert.ok(!src.includes("velZ:"), "Bot physics MUST NOT inject downward velZ overrides!");
  assert.ok(!src.includes("aerialCeilingZ"), "Bot physics MUST NOT enforce artificial aerial ceiling!");
  assert.ok(!src.includes("encodeDesiredBotConsistencyNudge"), "Observer MUST NOT tamper with live bot car physics!");
});

test("v1.9.4 mmrToKilobyteSkill & headless Kilobyte --skill N --no-ui wrapper calibrate exact Bronze..SSL ranks", () => {
  assert.equal(mmrToKilobyteSkill(150), 1);   // Bronze I
  assert.equal(mmrToKilobyteSkill(320), 4);   // Silver I
  assert.equal(mmrToKilobyteSkill(580), 8);   // Gold II
  assert.equal(mmrToKilobyteSkill(630), 9);   // Gold III
  assert.equal(mmrToKilobyteSkill(750), 11);  // Plat II
  assert.equal(mmrToKilobyteSkill(950), 14);  // Diamond II
  assert.equal(mmrToKilobyteSkill(1150), 16); // Champ I
  assert.equal(mmrToKilobyteSkill(1500), 19); // GC I
  assert.equal(mmrToKilobyteSkill(2050), 22); // SSL

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kickoff-kilo-194-"));
  try {
    const fakeKiloPath = path.join(tmpDir, "KilobyteReduced", "bot.toml");
    fs.mkdirSync(path.dirname(fakeKiloPath), { recursive: true });
    fs.writeFileSync(fakeKiloPath, "", "utf8");
    const wrapped = prepareKilobyteConfigIfNeeded(fakeKiloPath, 580, tmpDir);
    assert.ok(wrapped.endsWith("kilobyte_skill_8.bot.toml"));
    const content = fs.readFileSync(wrapped, "utf8");
    assert.ok(content.includes("--skill 8 --no-ui"));
    assert.ok(content.includes('agent_id = "SubparNova/KilobyteReduced/skill-8"'));

    // Non-Kilobyte bot config is returned untouched
    const otherPath = path.join(tmpDir, "Nexto", "bot.toml");
    assert.equal(prepareKilobyteConfigIfNeeded(otherPath, 580, tmpDir), otherPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Verify live installed bots on this PC select mode-safe, rank-calibrated bots for Gold 2v2!
  const installed = scanInstalledBots();
  if (installed.length > 0) {
    const gold2v2 = selectMmrMatchedBots({
      targetMmr: 600,
      count: 2,
      mode: "2v2",
      installedBots: installed,
    });
    assert.equal(gold2v2.length, 2);
    for (const b of gold2v2) {
      assert.ok(b.estimatedMmr <= 690, `Gold 2v2 bot ${b.gamertag} MMR (${b.estimatedMmr}) must stay in Gold range`);
      assert.ok(
        !b.configPath.toLowerCase().includes("element") &&
          !b.configPath.toLowerCase().includes("tensor") &&
          !b.configPath.toLowerCase().includes("beast") &&
          !b.configPath.toLowerCase().includes("kira") &&
          !b.configPath.toLowerCase().includes("chadgpt"),
        `Gold 2v2 MUST NOT spawn 1v1-only or 3v3-only bot: ${b.configPath}`
      );
    }
  }
});

test("v1.9.4 Cloudflare Worker strictly separates Casual vs Ranked and Long vs Short queues", () => {
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  assert.ok(
    workerSrc.includes("WHERE playlist = ? AND mode = ? AND match_format = ?"),
    "tryMatchQuickQueueBucket must strictly require exact playlist + mode + match_format match"
  );
  assert.ok(
    !workerSrc.includes('playlist.startsWith("quick") ||\n            cand.playlist.startsWith("quick")'),
    "Legacy quick wildcard that mixed Casual and Ranked MUST be removed"
  );
});

test("v1.9.5 tunnel tracks packetsFromHost & getConnectedPeerIds() for verified pre-match join proof", async () => {
  const mockRlServer = dgram.createSocket("udp4");
  await new Promise<void>((r) => mockRlServer.bind(0, "127.0.0.1", r));
  const mockRlPort = mockRlServer.address().port;
  mockRlServer.on("message", (msg, rinfo) => {
    mockRlServer.send(Buffer.from(`ECHO:${msg.toString("utf8")}`), rinfo.port, rinfo.address);
  });

  const sessionKey = generateSessionKey();
  let clientTunnel!: ClientUdpTunnel;
  const hostTunnel = new HostUdpTunnel({
    sessionKey,
    rlTargetPort: mockRlPort,
    allowedPeerIds: ["peer-verified-1"],
    onRelayOut: (_peerId, frameB64) => clientTunnel.ingestRelayFrame(frameB64),
  });
  await hostTunnel.start(0);

  clientTunnel = new ClientUdpTunnel({
    peerId: "peer-verified-1",
    sessionKey,
    hostIp: null,
    hostPort: null,
    onRelayOut: (frameB64) => hostTunnel.ingestRelayFrame(frameB64),
  });
  const info = await clientTunnel.start(0);

  // Before any game packet, proof MUST be 0 / empty!
  assert.equal(clientTunnel.getStatus().packetsFromHost, 0);
  assert.deepEqual(hostTunnel.getConnectedPeerIds(), []);

  // Simulate UE3 handshake packet -> round-trip proves BOTH Client packetsFromHost > 0 AND Host getConnectedPeerIds()!
  const simGame = dgram.createSocket("udp4");
  const ack = new Promise<string>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), 3000);
    simGame.once("message", (m) => {
      clearTimeout(t);
      resolve(m.toString("utf8"));
    });
  });
  simGame.send(Buffer.from("JOIN-PING"), info.localPort, "127.0.0.1");
  assert.equal(await ack, "ECHO:JOIN-PING");

  assert.ok(clientTunnel.getStatus().packetsFromHost >= 1, "Client must prove packets received from Host");
  assert.deepEqual(hostTunnel.getConnectedPeerIds(), ["peer-verified-1"], "Host must detect bidirectional peer");

  simGame.close();
  clientTunnel.close();
  hostTunnel.close();
  mockRlServer.close();
});

test("v1.9.5 Host Pre-Match Barrier & Client Verified Join Rollback are wired end-to-end", () => {
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  assert.ok(workerSrc.includes('case "MATCH_PLAYER_JOINED":'));
  assert.ok(workerSrc.includes('type: "MATCH_ALL_PLAYERS_READY"'));
  assert.ok(workerSrc.includes('case "MATCH_ABORT":'));
  assert.ok(workerSrc.includes('type: "MATCH_ABORTED"'));
  assert.ok(daemonSrc.includes("armHostJoinBarrier("));
  assert.ok(daemonSrc.includes("packetsNow >= packetsBefore + 20"));
  assert.ok(daemonSrc.includes("JOIN_FAILED:"));
  assert.ok(daemonSrc.includes('pathname === "/api/match/barrier-release"'));
  assert.ok(daemonSrc.includes('pathname === "/api/match/client-ready-team"'));
  assert.ok(daemonSrc.includes('pathname === "/api/match/abort"'));
});

test("v2.0.0 buildMatchToml disables all bot visual debug lines (enable_rendering = AlwaysOff)", () => {
  const toml = buildMatchToml({
    mapUpk: "Stadium_P",
    existingMatchBehavior: "Restart",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: [],
    includeLocalHumanBlue: true,
  });
  assert.ok(toml.includes('enable_rendering = "AlwaysOff"'));
  assert.ok(!toml.includes('enable_rendering = "OnByDefault"'));
});

test("v2.0.0 10-match Unranked Placements start at 600, shift -100 per loss / +100 per win, with high placement MMR volatility", () => {
  assert.equal(PLACEMENT_MATCHES_REQUIRED, 10);
  assert.equal(isPlacementPlaylist(0, false), true);
  assert.equal(isPlacementPlaylist(9, false), true);
  assert.equal(isPlacementPlaylist(10, false), false);
  assert.equal(isPlacementPlaylist(0, true), false); // Casual is never unranked placements

  // Losing drops matched opponent target by -100 per net loss!
  assert.equal(computePlacementTargetMmr({ currentMmr: 600, wins: 0, losses: 0, matchesPlayed: 0 }), 600);
  assert.equal(computePlacementTargetMmr({ currentMmr: 550, wins: 0, losses: 1, matchesPlayed: 1 }), 500);
  assert.equal(computePlacementTargetMmr({ currentMmr: 480, wins: 0, losses: 2, matchesPlayed: 2 }), 400);
  assert.equal(computePlacementTargetMmr({ currentMmr: 420, wins: 0, losses: 3, matchesPlayed: 3 }), 300);

  // Winning ramps matched opponent target UP by +100 per net win!
  assert.equal(computePlacementTargetMmr({ currentMmr: 660, wins: 1, losses: 0, matchesPlayed: 1 }), 700);
  assert.equal(computePlacementTargetMmr({ currentMmr: 790, wins: 3, losses: 0, matchesPlayed: 3 }), 900);
  assert.equal(computePlacementTargetMmr({ currentMmr: 1050, wins: 7, losses: 0, matchesPlayed: 7 }), 1300);

  // Placement MMR wins grant big volatility (+48..+88 Long, 50% Short) so winning all 10 climbs smoothly!
  const longPlaceWin = calculateMmrDelta({
    playerMmr: 600,
    opponentMmr: 600,
    won: true,
    goalsFor: 6,
    goalsAgainst: 1,
    isCasual: false,
    matchesPlayed: 0,
    matchFormat: "long",
  });
  const shortPlaceWin = calculateMmrDelta({
    playerMmr: 600,
    opponentMmr: 600,
    won: true,
    goalsFor: 5,
    goalsAgainst: 0,
    isCasual: false,
    matchesPlayed: 0,
    matchFormat: "short",
  });
  assert.ok(longPlaceWin.delta >= 48 && longPlaceWin.delta <= 88, `Expected +48..+88 placement win, got ${longPlaceWin.delta}`);
  assert.ok(shortPlaceWin.delta >= 24 && shortPlaceWin.delta <= 44, `Expected Short FT5 = 50% placement win, got ${shortPlaceWin.delta}`);

  assert.equal(
    formatRankDisplay(getRankFromMmr(600), { matchesPlayed: 3, isCasual: false }),
    "Unranked (3/10)"
  );
});

test("v2.0.0 Stomp blowout vs horrible bot awards big human MMR gain & drops bot much more MMR", () => {
  const normalWin = calculateMmrDelta({
    playerMmr: 700,
    opponentMmr: 700,
    won: true,
    goalsFor: 3,
    goalsAgainst: 2,
    matchesPlayed: 20,
    matchFormat: "long",
  });
  const stompWin = calculateMmrDelta({
    playerMmr: 700,
    opponentMmr: 700,
    won: true,
    goalsFor: 12,
    goalsAgainst: 0,
    matchesPlayed: 20,
    matchFormat: "long",
    opponentTerribleStats: true,
  });
  assert.ok(stompWin.delta >= 22 && stompWin.delta > normalWin.delta + 8, `Stomp win (${stompWin.delta}) must far exceed normal win (${normalWin.delta})`);

  const botStats = new Map([["badbot", { score: 45, goals: 0, assists: 0, saves: 0, shots: 0 }]]);
  assert.equal(isTerribleBotPerformance({ goalsFor: 0, goalsAgainst: 10, stats: botStats.get("badbot") }), true);

  const botUpdates = computeBotMmrUpdates({
    botParticipants: [
      { botId: "bot:gold_6", gamertag: "BadBot", botEngine: "Kilobyte Gold III", team: 1, mmrBefore: 615 },
    ],
    blueScore: 10,
    orangeScore: 0,
    humanTeam: 0,
    humanMmr: 650,
    playlist: "ranked_1v1",
    isOvertime: false,
    matchFormat: "long",
    botScoreboards: botStats,
  });
  assert.equal(botUpdates.length, 1);
  assert.ok(botUpdates[0].mmrDelta <= -24, `Horrible bot crushed 10-0 must drop >=24 MMR, got ${botUpdates[0].mmrDelta}`);
});

test("v2.0.0 Mode-specific bot leaderboard filtering excludes 3v3-only ChadGPT from 1v1/2v2 and 1v1-only bots from 2v2/3v3", () => {
  assert.deepEqual(getBotSupportedModes("bot:chadgpt", "ChadGPT"), ["3v3"]);
  assert.deepEqual(getBotSupportedModes("bot:dice", "Dice"), ["1v1", "2v2"]);
  assert.deepEqual(getBotSupportedModes("bot:element", "Element"), ["1v1"]);
  assert.deepEqual(getBotSupportedModes("bot:beast", "Beast"), ["1v1"]);
  assert.deepEqual(getBotSupportedModes("bot:kira", "Kira"), ["1v1"]);
  assert.deepEqual(getBotSupportedModes("bot:kilobyte", "Kilobyte Champ I"), ["1v1", "2v2", "3v3"]);
});

test("v2.0.0 Real player consistency returns null at 0 matches (ZERO fake stats) and real measured % after played matches", () => {
  assert.equal(computeRealPlayerConsistency([]), null);
  const measured = computeRealPlayerConsistency([
    { won: true, pillars: { boost: 80, speed: 78, positioning: 82, defense: 85, offense: 90, kickoffs: 88 } },
    { won: true, pillars: { boost: 76, speed: 75, positioning: 80, defense: 82, offense: 86, kickoffs: 84 } },
  ]);
  assert.ok(measured !== null && measured >= 70 && measured <= 90, `Expected real measured consistency ~80, got ${measured}`);
});

test("v2.0.0 Anti-Cheat Team-Lock, Match Admin Score-Tamper Detector, and Epic Forced Display Name", () => {
  // 1. Score tamper detection catches Match Admin multi-goal jumps & score reductions
  assert.equal(
    detectScoreTampering({ prevBlue: 1, prevOrange: 1, nextBlue: 2, nextOrange: 1, matchPhase: 3 }).tampered,
    false
  );
  assert.equal(
    detectScoreTampering({ prevBlue: 1, prevOrange: 1, nextBlue: 5, nextOrange: 1, matchPhase: 3 }).tampered,
    true
  );
  assert.equal(
    detectScoreTampering({ prevBlue: 3, prevOrange: 1, nextBlue: 2, nextOrange: 1, matchPhase: 3 }).tampered,
    true
  );

  // 2. Team lock catches unauthorized mid-match team switch & forces player back to assigned team (or spectate)
  const switchedCar: DecodedPlayerFrame = {
    name: "Dreccan",
    team: 1,
    isBot: false,
    boost: 33,
    isSupersonic: false,
    airState: 0,
    locX: 0,
    locY: 0,
    locZ: 17,
    speed: 0,
    score: 0,
    goals: 0,
    ownGoals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    demolitions: 0,
  };
  const lockCheck = checkTeamLockViolation({
    expectedHumanTeam: 0,
    localPlayerName: "Dreccan",
    players: [switchedCar],
  });
  assert.equal(lockCheck.violated, true);
  assert.equal(lockCheck.correctiveCommand, "ChangeTeam 0");

  const specCheck = checkTeamLockViolation({
    isSpectator: true,
    localPlayerName: "Dreccan",
    players: [switchedCar],
  });
  assert.equal(specCheck.violated, true);
  assert.equal(specCheck.correctiveCommand, "spectate");

  // 3. Epic Match #1 "Player" default name detection forces SetName <HubDisplayName>
  assert.equal(needsDisplayNameEnforce("Player", "Samtares"), true);
  assert.equal(needsDisplayNameEnforce("Player 1", "MR.Lean"), true);
  assert.equal(needsDisplayNameEnforce("", "Samtares"), true);
  assert.equal(needsDisplayNameEnforce("Samtares", "Samtares"), false);
});

test("v2.0.0 Universal Coach match deduplication collapses duplicate Long + FT5 entries into ONE real entry", () => {
  const baseTime = Date.now();
  const realMatch = {
    matchId: "m-1001",
    timestamp: baseTime,
    playlist: "ranked_3v3" as const,
    mode: "3v3",
    matchFormat: "short" as const,
    arena: "UtopiaStadium_P",
    won: true,
    blueScore: 5,
    orangeScore: 0,
    humanTeam: 0 as const,
    isOvertime: false,
    endReason: "normal" as const,
    durationSeconds: 180,
    mmrBefore: 600,
    mmrAfter: 608,
    mmrDelta: 8,
    mmrReason: "Short win",
    opponentAvgMmr: 600,
    opponents: ["BotA"],
    teammates: [],
    botMmrUpdates: [],
    scoreboard: { score: 500, goals: 5, assists: 0, saves: 1, shots: 6, demos: 0, ownGoals: 0 },
    metrics: {
      samplesCollected: 1200,
      avgBoost: 45,
      zeroBoostPct: 10,
      fullBoostPct: 10,
      avgSpeedUu: 1400,
      supersonicPct: 20,
      slowPct: 10,
      airbornePct: 15,
      defensiveThirdPct: 30,
      midfieldPct: 40,
      offensiveThirdPct: 30,
      avgBallDistUu: 1200,
      doubleCommitPct: 5,
      overcommitsLeadingToGoals: 0,
      kickoffGoalsConceded: 0,
      shotAccuracyPct: 83,
      saveRatePct: 100,
    },
    pillars: { boost: 80, speed: 80, positioning: 80, defense: 85, offense: 95, kickoffs: 90 },
    weakPoints: [],
  };
  const dupSyntheticLong = {
    ...realMatch,
    matchId: "m-sq-1002",
    timestamp: baseTime + 2500,
    matchFormat: "long" as const,
    mmrDelta: 14,
    metrics: { ...realMatch.metrics, samplesCollected: 120 },
  };
  const deduped = deduplicateMatchHistory([dupSyntheticLong, realMatch]);
  assert.equal(deduped.length, 1, "Duplicate Long + FT5 match MUST collapse to exactly 1 entry");
  assert.equal(deduped[0].matchId, "m-1001", "Must keep the real telemetry entry over synthetic m-sq-*");
});

test("v2.0.0 HostUdpTunnel.allowPeer dynamically authorizes live friend spectators & Cloudflare presence/spectate wired", async () => {
  const sessionKey = generateSessionKey();
  const host = new HostUdpTunnel({ sessionKey, rlTargetPort: 7777, allowedPeerIds: ["squadmate-1"] });
  await host.start(0);
  host.allowPeer("friend-spectator-99");
  const info = host.getConnectionInfo();
  assert.equal(info.sessionKeyB64, sessionKey.toString("base64"));
  assert.ok(info.localPort > 0);
  host.close();

  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  assert.ok(workerSrc.includes('case "LIVE_MATCH_PRESENCE":'));
  assert.ok(workerSrc.includes('case "REQUEST_SPECTATE_FRIEND":'));
  assert.ok(workerSrc.includes('case "SPECTATE_HOST_READY":'));
  assert.ok(workerSrc.includes("areSpectatePeers("));
  assert.ok(workerSrc.includes("cleanup_v2_0"));
});

test("v2.1.0 Weak-point-driven adaptive bot style counters Coach leaks & manual bot playstyle dropdown is removed", () => {
  // Shooting weak point -> heavily counters with Defensive Anchor!
  let defensivePicks = 0;
  for (let i = 0; i < 40; i++) {
    const picked = pickAdaptiveBotStyle({
      botMmr: 1200,
      botEngine: "Necto",
      mode: "2v2",
      playerStats: {
        matchesPlayed: 8,
        winRatePct: 50,
        avgGoalsPerMatch: 1.5,
        avgSavesPerMatch: 1.0,
        avgSpeedUu: 1300,
        zeroBoostPct: 8,
        weakPointCounts: { shot_conversion: 4, low_shot_pressure: 3 },
      },
      rng: () => i / 40,
    });
    if (picked === "Defensive Anchor") defensivePicks++;
  }
  assert.ok(defensivePicks >= 12, `Expected heavy Defensive Anchor counter-weighting, got ${defensivePicks}/40`);

  // Boost starvation weak point -> counters with Demo / Disruptor & Aggressive Striker
  let pressurePicks = 0;
  for (let i = 0; i < 40; i++) {
    const picked = pickAdaptiveBotStyle({
      botMmr: 900,
      botEngine: "Kilobyte Diamond I",
      mode: "2v2",
      playerStats: {
        matchesPlayed: 8,
        winRatePct: 50,
        avgGoalsPerMatch: 1.5,
        avgSavesPerMatch: 1.0,
        avgSpeedUu: 1300,
        zeroBoostPct: 20,
        weakPointCounts: { boost_starved: 5 },
      },
      rng: () => i / 40,
    });
    if (picked === "Demo / Disruptor" || picked === "Aggressive Striker") pressurePicks++;
  }
  assert.ok(pressurePicks >= 24, `Expected strong boost-pressure counter-weighting, got ${pressurePicks}/40`);

  // Ensure manual BOT PLAYSTYLE dropdown is completely gone from CompetitorTrackerModal
  const modalSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "CompetitorTrackerModal.tsx"),
    "utf8"
  );
  assert.ok(!modalSrc.includes("BOT_PLAYSTYLES"), "Manual BOT_PLAYSTYLES selector MUST be removed");
  assert.ok(!modalSrc.includes("setBotPlaystyle"), "Manual setBotPlaystyle handler MUST be removed");
  assert.ok(modalSrc.includes("buildModeMmrSeries"), "Per-mode 1v1/2v2/3v3 MMR graph builder must be present");
  assert.ok(!modalSrc.includes("Season 1"), "Stale Season 1 copy must be removed");
});

test("v2.1.0 resolveHudClockAndKickoff renders 3-2-1-GO kickoff timer & never glitches clock to 0:00", () => {
  // 1. Pre-kickoff Countdown (rawTimeRemaining = 0 before match clock starts) -> shows 5:00 + 3, 2, 1!
  const c3 = resolveHudClockAndKickoff({
    rawTimeRemaining: 0,
    matchPhase: 1,
    isOvertime: false,
    hadActivePlay: false,
    lastValidClockSec: 300,
    countdownElapsedMs: 150,
    overtimeElapsedSec: 0,
  });
  assert.equal(c3.displayClockSec, 300);
  assert.equal(c3.kickoffLabel, "3");

  const c2 = resolveHudClockAndKickoff({
    rawTimeRemaining: 0,
    matchPhase: 1,
    isOvertime: false,
    hadActivePlay: false,
    lastValidClockSec: 300,
    countdownElapsedMs: 1200,
    overtimeElapsedSec: 0,
  });
  assert.equal(c2.displayClockSec, 300);
  assert.equal(c2.kickoffLabel, "2");

  const c1 = resolveHudClockAndKickoff({
    rawTimeRemaining: 0,
    matchPhase: 1,
    isOvertime: false,
    hadActivePlay: false,
    lastValidClockSec: 300,
    countdownElapsedMs: 2400,
    overtimeElapsedSec: 0,
  });
  assert.equal(c1.displayClockSec, 300);
  assert.equal(c1.kickoffLabel, "1");

  // 2. Kickoff live phase (2) -> shows "GO!" and keeps 5:00
  const go = resolveHudClockAndKickoff({
    rawTimeRemaining: 0,
    matchPhase: 2,
    isOvertime: false,
    hadActivePlay: false,
    lastValidClockSec: 300,
    countdownElapsedMs: null,
    overtimeElapsedSec: 0,
  });
  assert.equal(go.displayClockSec, 300);
  assert.equal(go.kickoffLabel, "GO!");

  // 3. Mid-match Replay glitch (rawTime = 0 with 142s left) -> preserves 142s instead of flashing 0:00!
  const rep = resolveHudClockAndKickoff({
    rawTimeRemaining: 0,
    matchPhase: 5,
    isOvertime: false,
    hadActivePlay: true,
    lastValidClockSec: 142,
    countdownElapsedMs: null,
    overtimeElapsedSec: 0,
  });
  assert.equal(rep.displayClockSec, 142);

  // 4. Overtime counts UP from +0:00 -> +0:05 cleanly (never jumps to +5:00!)
  const ot0 = resolveHudClockAndKickoff({
    rawTimeRemaining: 0,
    matchPhase: 1,
    isOvertime: true,
    hadActivePlay: true,
    lastValidClockSec: 0,
    countdownElapsedMs: 200,
    overtimeElapsedSec: 0,
  });
  assert.equal(ot0.displayClockSec, 0);
  assert.equal(ot0.kickoffLabel, "3");

  const ot12 = resolveHudClockAndKickoff({
    rawTimeRemaining: 12.4,
    matchPhase: 3,
    isOvertime: true,
    hadActivePlay: true,
    lastValidClockSec: 0,
    countdownElapsedMs: null,
    overtimeElapsedSec: 12,
  });
  assert.equal(ot12.displayClockSec, 12);
  assert.equal(ot12.kickoffLabel, "");
});

test("v2.2.0 getDistinctBootstrapMap guarantees a different bootstrap map so UE3 open ?Lan?Listen always reloads cleanly", () => {
  assert.notEqual(getDistinctBootstrapMap("Stadium_P"), "Stadium_P");
  assert.equal(getDistinctBootstrapMap("Stadium_P"), "Park_P");
  assert.equal(getDistinctBootstrapMap("Park_P"), "Stadium_P");
  assert.equal(getDistinctBootstrapMap("EuroStadium_Night_P"), "Park_P");
  assert.equal(getDistinctBootstrapMap("park_p"), "Stadium_P");
});

test("v2.2.0 isLocalUdpPortBound verifies OS UDP listener binding accurately", async () => {
  const sock = dgram.createSocket("udp4");
  await new Promise<void>((r) => sock.bind(0, "0.0.0.0", r));
  const port = sock.address().port;
  try {
    const bound = await isLocalUdpPortBound(port);
    assert.equal(bound, true, `Bound UDP port ${port} must be detected by isLocalUdpPortBound`);
  } finally {
    await new Promise<void>((r) => sock.close(r));
  }
  const unbound = await isLocalUdpPortBound(port);
  assert.equal(unbound, false, `Closed UDP port ${port} must no longer report bound`);
});

test("v2.2.0 Cloudflare Worker packQuickQueueMatch handles 1v1 progressive MMR expansion + 2v2/3v3 real teammates & parties", async () => {
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  const startIdx = workerSrc.indexOf("function packQuickQueueMatch(");
  assert.ok(startIdx > 0, "packQuickQueueMatch must exist in cloudflare/worker.js");
  const endIdx = workerSrc.indexOf("\nexport class KickoffHub", startIdx);
  assert.ok(endIdx > startIdx, "packQuickQueueMatch must precede KickoffHub class");
  const fnSource = workerSrc.slice(startIdx, endIdx);
  const packQuickQueueMatch = new Function(`${fnSource}\nreturn packQuickQueueMatch;`)() as (
    entries: Array<{
      userId: string;
      displayName: string;
      mmr: number;
      squadId: string;
      memberIds: string[];
      joinedAt: number;
    }>,
    teamSize: number,
    now: number
  ) => {
    blueUserIds: string[];
    orangeUserIds: string[];
    teamAssignments: Record<string, "blue" | "orange">;
    consumedQueueUserIds: string[];
  } | null;

  const now = 100_000;

  // 1. 1v1 friends 400 MMR apart (600 vs 1000): at t=1s (window ±250) don't match yet; at t=3s (window ±550) MUST match!
  const duelTooEarly = packQuickQueueMatch(
    [
      { userId: "p1", displayName: "Dreccan", mmr: 600, squadId: "", memberIds: ["p1"], joinedAt: now - 1000 },
      { userId: "p2", displayName: "Samtares", mmr: 1000, squadId: "", memberIds: ["p2"], joinedAt: now - 500 },
    ],
    1,
    now
  );
  assert.equal(duelTooEarly, null, "400 MMR gap should wait until progressive window expands past ±250");

  const duelExpanded = packQuickQueueMatch(
    [
      { userId: "p1", displayName: "Dreccan", mmr: 600, squadId: "", memberIds: ["p1"], joinedAt: now - 3000 },
      { userId: "p2", displayName: "Samtares", mmr: 1000, squadId: "", memberIds: ["p2"], joinedAt: now - 500 },
    ],
    1,
    now
  );
  assert.ok(duelExpanded, "1v1 friends 400 MMR apart MUST match once wait >= 2.5s (±550 window)");
  assert.deepEqual(duelExpanded.blueUserIds, ["p1"]);
  assert.deepEqual(duelExpanded.orangeUserIds, ["p2"]);
  assert.equal(duelExpanded.teamAssignments.p1, "blue");
  assert.equal(duelExpanded.teamAssignments.p2, "orange");

  // 2. 2v2: 4 solo players -> packs 2 real teammates on Blue + 2 real opponents on Orange!
  const fourSolos2v2 = packQuickQueueMatch(
    [
      { userId: "a", displayName: "A", mmr: 600, squadId: "", memberIds: ["a"], joinedAt: now - 2000 },
      { userId: "b", displayName: "B", mmr: 620, squadId: "", memberIds: ["b"], joinedAt: now - 1800 },
      { userId: "c", displayName: "C", mmr: 640, squadId: "", memberIds: ["c"], joinedAt: now - 1500 },
      { userId: "d", displayName: "D", mmr: 610, squadId: "", memberIds: ["d"], joinedAt: now - 1200 },
    ],
    2,
    now
  );
  assert.ok(fourSolos2v2, "4 solo players in 2v2 must pack into a full 2v2 match");
  assert.equal(fourSolos2v2.blueUserIds.length, 2, "Blue team must have 2 real players");
  assert.equal(fourSolos2v2.orangeUserIds.length, 2, "Orange team must have 2 real players");

  // 3. 2v2: Party of 2 + 2 solos -> Party stays together on Blue, 2 solos team up on Orange!
  const partyVsSolos = packQuickQueueMatch(
    [
      { userId: "lead", displayName: "Lead", mmr: 650, squadId: "sq1", memberIds: ["lead", "mate"], joinedAt: now - 2000 },
      { userId: "s1", displayName: "Solo1", mmr: 680, squadId: "", memberIds: ["s1"], joinedAt: now - 1500 },
      { userId: "s2", displayName: "Solo2", mmr: 640, squadId: "", memberIds: ["s2"], joinedAt: now - 1000 },
    ],
    2,
    now
  );
  assert.ok(partyVsSolos, "2-man party + 2 solos must pack into full 2v2");
  assert.deepEqual(partyVsSolos.blueUserIds, ["lead", "mate"], "Party members must stay together on Blue");
  assert.deepEqual(partyVsSolos.orangeUserIds, ["s1", "s2"], "Solos must team up together on Orange");
  assert.equal(partyVsSolos.teamAssignments.mate, "blue", "Blue party teammate MUST stay on blue");

  // 4. 3v3: Party of 2 + 4 solos -> 3 real players Blue (party + 1 solo) + 3 real players Orange!
  const full3v3 = packQuickQueueMatch(
    [
      { userId: "p1", displayName: "P1", mmr: 700, squadId: "sq2", memberIds: ["p1", "p2"], joinedAt: now - 2000 },
      { userId: "u1", displayName: "U1", mmr: 710, squadId: "", memberIds: ["u1"], joinedAt: now - 1800 },
      { userId: "u2", displayName: "U2", mmr: 690, squadId: "", memberIds: ["u2"], joinedAt: now - 1600 },
      { userId: "u3", displayName: "U3", mmr: 720, squadId: "", memberIds: ["u3"], joinedAt: now - 1400 },
      { userId: "u4", displayName: "U4", mmr: 680, squadId: "", memberIds: ["u4"], joinedAt: now - 1200 },
    ],
    3,
    now
  );
  assert.ok(full3v3, "Party of 2 + 4 solos must pack into a full 3v3 human match");
  assert.equal(full3v3.blueUserIds.length, 3);
  assert.equal(full3v3.orangeUserIds.length, 3);
  assert.ok(full3v3.blueUserIds.includes("p1") && full3v3.blueUserIds.includes("p2"), "Party must never be split in 3v3");
});

test("v2.2.0 hubStore preserves server-authoritative Blue/Orange teamAssignments & sends QUICK_QUEUE_POLL", () => {
  const hubSrc = fs.readFileSync(path.join(process.cwd(), "src", "store", "hubStore.ts"), "utf8");
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  assert.ok(
    hubSrc.includes('type: "QUICK_QUEUE_POLL"'),
    "hubStore must send QUICK_QUEUE_POLL while searching so expanding MMR windows match waiting players"
  );
  assert.ok(
    workerSrc.includes('case "QUICK_QUEUE_POLL":'),
    "Cloudflare Worker must handle QUICK_QUEUE_POLL"
  );
  assert.ok(
    hubSrc.includes("msg.teamAssignments && typeof msg.teamAssignments === \"object\""),
    "hubStore must preserve server-authoritative teamAssignments so Blue teammates are NEVER put on Orange"
  );
  assert.ok(
    hubSrc.includes("if (completedLiveMatchId || isSquadHost)"),
    "Host must broadcast SQUAD_MATCH_COMPLETED to all PvP quick_matches participants (not only Squad members)"
  );
});

test("v2.3.0 buildLanHostCommand sets exact mode PlayerCount (1v1/2v2/3v3 NEVER 4v4) + BotsNone & Match-Integrity locks", () => {
  assert.equal(getMaxTeamSizeForMode("1v1"), 1);
  assert.equal(getMaxTeamSizeForMode("2v2"), 2);
  assert.equal(getMaxTeamSizeForMode("3v3"), 3);
  assert.equal(getMaxTeamSizeForMode("1v3"), 3);
  assert.equal(getMaxTeamSizeForMode("1v4"), 4);

  assert.equal(getPlayerCountTagForMode("1v1"), "PlayerCount2");
  assert.equal(getPlayerCountTagForMode("2v2"), "PlayerCount4");
  assert.equal(getPlayerCountTagForMode("3v3"), "PlayerCount6");
  assert.equal(getPlayerCountTagForMode("4v4"), "PlayerCount8");

  const cmd1s = buildLanHostCommand("Stadium_P", ["Max5"], "Secret123", "Dreccan", "1v1");
  assert.ok(cmd1s.includes("GameTags=BotsNone,PlayerCount2,Max5"), `1v1 MUST use PlayerCount2 + BotsNone: ${cmd1s}`);
  assert.ok(!cmd1s.includes("PlayerCount8"), "1v1 MUST NEVER use PlayerCount8 (4v4)");

  const cmd2s = buildLanHostCommand("Stadium_P", [], "Secret123", "Dreccan", "2v2");
  assert.ok(cmd2s.includes("GameTags=BotsNone,PlayerCount4"), `2v2 MUST use PlayerCount4 + BotsNone: ${cmd2s}`);
  assert.ok(!cmd2s.includes("PlayerCount8"), "2v2 MUST NEVER use PlayerCount8 (4v4)");

  const cmd3s = buildLanHostCommand("Stadium_P", [], "Secret123", "Dreccan", "3v3");
  assert.ok(cmd3s.includes("GameTags=BotsNone,PlayerCount6"), `3v3 MUST use PlayerCount6 + BotsNone: ${cmd3s}`);

  const integrity = buildMatchIntegrityCommands({
    mode: "2v2",
    disableMatchAdmin: true,
    disableAutoFillBots: true,
    lockTeamSelection: true,
  });
  assert.ok(integrity.includes("Set GameEvent_Soccar_TA bFillWithAI False"), "Must disable UE3 bFillWithAI");
  assert.ok(integrity.includes("Set GameEvent_Soccar_TA NumBots 0"), "Must zero UE3 NumBots");
  assert.ok(integrity.includes("Set GameEvent_Soccar_TA MaxTeamSize 2"), "Must pin MaxTeamSize to 2 for 2v2");
  assert.ok(integrity.includes("Set PRI_TA bMatchAdmin False"), "Must strip Match Admin from PRI_TA");
  assert.ok(integrity.includes("Set GameEvent_Soccar_TA bAlwaysAutoSelectTeam True"), "Must lock team auto-select");
});

test("v2.3.0 checkTeamLockViolation catches mid-match Spectate escape and forces player back onto assigned team", () => {
  const botCar: DecodedPlayerFrame = {
    name: "RotateBackpost",
    team: 1,
    isBot: true,
    boost: 33,
    isSupersonic: false,
    airState: 0,
    locX: 0,
    locY: 0,
    locZ: 17,
    speed: 0,
    score: 0,
    goals: 0,
    ownGoals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    demolitions: 0,
  };

  // Player assigned to Blue (0) clicked Spectate -> their car disappeared from players[] -> MUST force ChangeTeam 0!
  const escapedBlue = checkTeamLockViolation({
    expectedHumanTeam: 0,
    isSpectator: false,
    localPlayerName: "Dreccan",
    players: [botCar],
    matchPhase: 3,
  });
  assert.equal(escapedBlue.violated, true);
  assert.equal(escapedBlue.correctiveCommand, "ChangeTeam 0");
  assert.equal(escapedBlue.reason, "escaped_to_spectate");

  // Player assigned to Orange (1) clicked Spectate in PvP -> MUST force ChangeTeam 1!
  const escapedOrange = checkTeamLockViolation({
    expectedHumanTeam: 1,
    isSpectator: false,
    localPlayerName: "Samtares",
    players: [{ ...botCar, name: "Dreccan", team: 0, isBot: false }],
    matchPhase: 3,
  });
  assert.equal(escapedOrange.violated, true);
  assert.equal(escapedOrange.correctiveCommand, "ChangeTeam 1");
  assert.equal(escapedOrange.reason, "escaped_to_spectate");
});

test("v2.3.0 PlayHubView supports live queue mode switching and hides jumping placement targetMmr search text", () => {
  const playSrc = fs.readFileSync(path.join(process.cwd(), "src", "views", "PlayHubView.tsx"), "utf8");
  assert.ok(
    playSrc.includes("cancelMatchQueue();") && playSrc.includes("startMatchQueue(nextPlaylist, next, prevQuick);"),
    "PlayHubView must seamlessly re-queue when clicking 1v1/2v2/3v3 while actively queuing"
  );
  assert.ok(
    !playSrc.includes("~${targetMmr} MMR"),
    "PlayHubView search stage text must NOT display jumping internal placement targetMmr (~700 MMR)"
  );
});

test("v2.3.1 completed 5-2 Short FT5, 0:00 Long, and Overtime matches ALWAYS award MMR (never voided as early leave!)", () => {
  // 1. Short FT5 5-2 victory caught by watchdog -> MUST award WIN (naturalFinish), NEVER void!
  const ft5Win = evaluateForfeitOutcome({
    myScore: 5,
    oppScore: 2,
    opponentCarsSeen: 1,
    activePlaySeconds: 185,
    matchFormat: "short",
    gameTimeRemaining: 115,
    isOvertime: false,
    matchPhase: 0,
  });
  assert.equal(ft5Win.outcome, "win");
  assert.equal(ft5Win.naturalFinish, true);

  // 2. Short FT5 2-5 defeat -> MUST deduct LOSS (naturalFinish)
  const ft5Loss = evaluateForfeitOutcome({
    myScore: 2,
    oppScore: 5,
    opponentCarsSeen: 1,
    activePlaySeconds: 185,
    matchFormat: "short",
    gameTimeRemaining: 115,
    isOvertime: false,
    matchPhase: 0,
  });
  assert.equal(ft5Loss.outcome, "loss");
  assert.equal(ft5Loss.naturalFinish, true);

  // 3. Long 5:00 regulation win at 0:00 (3-1) -> MUST award WIN (naturalFinish), NEVER void!
  const longWin = evaluateForfeitOutcome({
    myScore: 3,
    oppScore: 1,
    opponentCarsSeen: 2,
    activePlaySeconds: 298,
    matchFormat: "long",
    gameTimeRemaining: 0,
    isOvertime: false,
    matchPhase: 0,
  });
  assert.equal(longWin.outcome, "win");
  assert.equal(longWin.naturalFinish, true);

  // 4. Overtime golden goal win (4-3) -> MUST award WIN (naturalFinish)!
  const otWin = evaluateForfeitOutcome({
    myScore: 4,
    oppScore: 3,
    opponentCarsSeen: 1,
    activePlaySeconds: 315,
    matchFormat: "long",
    gameTimeRemaining: 15,
    isOvertime: true,
    matchPhase: 0,
  });
  assert.equal(otWin.outcome, "win");
  assert.equal(otWin.naturalFinish, true);

  // 5. Actual mid-match early leave while leading 2-1 with 3:30 left -> STILL void (0 MMR)!
  const trueEarlyLeave = evaluateForfeitOutcome({
    myScore: 2,
    oppScore: 1,
    opponentCarsSeen: 1,
    activePlaySeconds: 90,
    matchFormat: "long",
    gameTimeRemaining: 210,
    isOvertime: false,
    matchPhase: 3,
  });
  assert.equal(trueEarlyLeave.outcome, "void");

  // 6. evaluateMatchEndCondition immediately finishes Short FT5 5-2 on Inactive(0) or Ended(7)
  const ft5End = evaluateMatchEndCondition({
    blueScore: 5,
    orangeScore: 2,
    matchPhase: 0,
    isOvertime: false,
    samples: 4,
    matchFormat: "short",
    hadActivePlay: true,
    gameTimeRemaining: 115,
    activePlaySeconds: 180,
  });
  assert.equal(ft5End.action, "end_normal");

  // 7. Multiplayer team-lock does NOT false-fire when Steam keeps Steam handle instead of Hub displayName
  const steamBlue: DecodedPlayerFrame = {
    name: "SHudgaow23fsa",
    team: 0,
    isBot: false,
    boost: 33,
    isSupersonic: false,
    airState: 0,
    locX: 0,
    locY: 0,
    locZ: 17,
    speed: 0,
    score: 0,
    goals: 0,
    ownGoals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    demolitions: 0,
  };
  const epicOrange: DecodedPlayerFrame = { ...steamBlue, name: "Samtares", team: 1 };
  const okCheck = checkTeamLockViolation({
    expectedHumanTeam: 0,
    isSpectator: false,
    localPlayerName: "Dreccan",
    players: [steamBlue, epicOrange],
    matchPhase: 3,
  });
  assert.equal(
    okCheck.violated,
    false,
    "Must NOT falsely trigger spectate snap-back when Steam kept Steam username on Blue"
  );
});

test("v2.4.0 Private P2P LAN omits UE3 ?Password= (fixes InvalidPassword), uses Freeplay bootstrap (0 Psyonix bots), & requires sustained replication", async () => {
  // 1. Empty password omits ?Password= completely on both Host & Client (prevents UE3 ListenServer_TA InvalidPassword)
  const hostCmd = buildLanHostCommand("EuroStadium_Rainy_P", ["Max5"], "", "Dreccan", "1v1");
  assert.ok(!hostCmd.includes("?Password="), `Private P2P Host command MUST omit ?Password=: ${hostCmd}`);
  assert.ok(hostCmd.includes("GameTags=BotsNone,PlayerCount2,Max5"), `1v1 Host command must use BotsNone,PlayerCount2: ${hostCmd}`);

  const joinCmd = buildLanJoinCommand("127.0.0.1", 59631, "", "Samtares");
  assert.equal(joinCmd, "open 127.0.0.1:59631?Lan?Name=Samtares");
  assert.ok(!joinCmd.includes("?Password="), "Private P2P Client join MUST omit ?Password=");

  // 2. Freeplay bootstrap TOML emits `freeplay = true` so RLBotServer NEVER spawns Bot_Maverick/Bot_Tex/Bot_Yuri!
  const fpToml = buildMatchToml({
    mapUpk: "Park_P",
    existingMatchBehavior: "Restart",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: [],
    includeLocalHumanBlue: false,
    freeplay: true,
    launcher: "NoLaunch",
  });
  assert.ok(fpToml.includes("freeplay = true"), "Bootstrap TOML must set freeplay = true to guarantee 0 Psyonix bots");

  // 3. HostUdpTunnel.getActivePeerIds() rejects 2-packet handshake blips and requires sustained >= 15 packets
  const mockRl = dgram.createSocket("udp4");
  await new Promise<void>((r) => mockRl.bind(0, "127.0.0.1", r));
  const rlPort = mockRl.address().port;
  const sessionKey = generateSessionKey();
  let client!: ClientUdpTunnel;
  const host = new HostUdpTunnel({
    sessionKey,
    rlTargetPort: rlPort,
    allowedPeerIds: ["peer-sam"],
    onRelayOut: (_pid, b64) => client.ingestRelayFrame(b64),
  });
  await host.start(0);
  client = new ClientUdpTunnel({
    peerId: "peer-sam",
    sessionKey,
    hostIp: null,
    hostPort: null,
    onRelayOut: (b64) => host.ingestRelayFrame(b64),
  });
  const cInfo = await client.start(0);
  const gameSock = dgram.createSocket("udp4");
  try {
    // Only 2 handshake packets -> NOT active! (Prevents barrier releasing on rejected InvalidPassword)
    for (let i = 0; i < 2; i++) {
      await new Promise<void>((r) => gameSock.send(Buffer.from(`HS${i}`), cInfo.localPort, "127.0.0.1", () => r()));
    }
    await new Promise((r) => setTimeout(r, 80));
    assert.deepEqual(host.getActivePeerIds(15, 5000), [], "2 handshake packets must NEVER count as sustained active peer");

    // 18 live replication packets -> ACTIVE!
    for (let i = 0; i < 18; i++) {
      await new Promise<void>((r) => gameSock.send(Buffer.from(`REP${i}`), cInfo.localPort, "127.0.0.1", () => r()));
    }
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(host.getActivePeerIds(15, 5000), ["peer-sam"], "Sustained replication packets must confirm active peer");
  } finally {
    gameSock.close();
    client.close();
    host.close();
    mockRl.close();
  }

  // 4. Verify daemon.ts uses openLanServerDirectly for warm launches and omits ?Password= on P2P LAN
  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  assert.ok(daemonSrc.includes("openLanServerDirectly("), "daemon.ts must use direct warm LAN open when RL is already running");
  assert.ok(daemonSrc.includes("freeplay: true"), "daemon.ts must use Freeplay bootstrap TOML (0 Psyonix bots)");
  assert.ok(daemonSrc.includes("getActivePeerIds(45, 3500)"), "Host barrier must require sustained sliding-window 60Hz replication packets");
  assert.ok(daemonSrc.includes("sendJoinCommandAndWait("), "Client join must ignore 2ms cached FieldInfo and wait for live connection");
  assert.ok(daemonSrc.includes("COMMON_KICKOFF_HUB_PASSWORD"), "Kickoff Hub uses a simple common shared key with zero random password errors");
});

test("v2.5.0 zero-stutter UE3 integrity scheduler NEVER fires Set heap scans during live gameplay", () => {
  // Applies ONCE on initial match load
  assert.equal(
    shouldEnforceMatchIntegrityNow({
      matchPhase: 1,
      appliedOnce: false,
      prevPhase: 0,
      nowWall: 1000,
      lastEnforceWallMs: 0,
    }),
    true,
    "Should apply match integrity commands once on match load"
  );

  // NEVER fires during active play (phase 3) or kickoff (phase 2) even after 60 seconds!
  assert.equal(
    shouldEnforceMatchIntegrityNow({
      matchPhase: 3,
      appliedOnce: true,
      prevPhase: 3,
      nowWall: 60_000,
      lastEnforceWallMs: 1000,
    }),
    false,
    "MUST NEVER run UE3 Set FObjectIterator scans during active gameplay (phase 3)"
  );
  assert.equal(
    shouldEnforceMatchIntegrityNow({
      matchPhase: 2,
      appliedOnce: true,
      prevPhase: 1,
      nowWall: 20_000,
      lastEnforceWallMs: 1000,
    }),
    false,
    "MUST NEVER run UE3 Set scans during kickoff (phase 2)"
  );

  // Re-applies immediately ONLY when Pause Menu opens (phase 6) to keep Match Admin locked!
  assert.equal(
    shouldEnforceMatchIntegrityNow({
      matchPhase: 6,
      appliedOnce: true,
      prevPhase: 3,
      nowWall: 22_000,
      lastEnforceWallMs: 1000,
    }),
    true,
    "Should re-lock Match Admin immediately when Pause Menu opens (phase 6)"
  );
  assert.equal(
    shouldEnforceMatchIntegrityNow({
      matchPhase: 6,
      appliedOnce: true,
      prevPhase: 6,
      nowWall: 23_000,
      lastEnforceWallMs: 22_000,
    }),
    false,
    "Should throttle repeated checks while staying paused (<5s)"
  );

  // Verify lean command count (6 essential commands instead of 12 redundant heap scans)
  const leanCmds = buildMatchIntegrityCommands({
    mode: "2v2",
    disableMatchAdmin: true,
    disableAutoFillBots: true,
    lockTeamSelection: true,
  });
  assert.ok(leanCmds.length <= 6, `Expected lean <=6 UE3 integrity commands, got ${leanCmds.length}`);
});

test("v2.5.0 zero-copy binary relay frame packing, URL builder, and HostUdpTunnel direct_p2p lock", async () => {
  // 1. Relay URL builder
  assert.equal(
    buildRelayWsUrl("wss://kickoff-hub.charlofg.workers.dev/ws", "user-dreccan"),
    "wss://kickoff-hub.charlofg.workers.dev/relay?userId=user-dreccan"
  );

  // 2. Binary relay frame pack/unpack round-trip & micro-benchmark (<0.1ms/frame)
  const key = generateSessionKey();
  const encrypted = encryptTunnelFrame(key, 0x4b, "peer-sam", Buffer.from("UE3_TICK_60HZ_PAYLOAD"));
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) {
    const packed = packBinaryRelayFrame("host-dreccan", encrypted);
    const unpacked = unpackBinaryRelayFrame(packed);
    assert.ok(unpacked, "Unpacked binary frame must not be null");
    if (i === 0) {
      assert.equal(unpacked.targetUserId, "host-dreccan");
      assert.equal(Buffer.compare(unpacked.payload, encrypted), 0);
    }
  }
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 250, `1000 binary relay pack/unpack frames must take <250ms (took ${elapsedMs.toFixed(2)}ms)`);

  // 3. HostUdpTunnel MUST NEVER downgrade an active direct_p2p peer back to relayed on a stray late relay packet!
  const mockRl = dgram.createSocket("udp4");
  await new Promise<void>((r) => mockRl.bind(0, "127.0.0.1", r));
  const rlPort = mockRl.address().port;

  let rawRelayCalls = 0;
  const host = new HostUdpTunnel({
    sessionKey: key,
    rlTargetPort: rlPort,
    allowedPeerIds: ["peer-sam"],
    onRelayOutRaw: () => {
      rawRelayCalls += 1;
      return true;
    },
  });
  const hostInfo = await host.start(0);
  const directClientSock = dgram.createSocket("udp4");
  await new Promise<void>((r) => directClientSock.bind(0, "127.0.0.1", r));

  try {
    // Establish direct_p2p via direct UDP DATA packet
    const directPkt = encryptTunnelFrame(key, 0x4b, "peer-sam", Buffer.from("DIRECT_1"));
    await new Promise<void>((r) => directClientSock.send(directPkt, hostInfo.localPort, "127.0.0.1", () => r()));
    await new Promise((r) => setTimeout(r, 60));

    let peerMetric = host.getMetrics().peers.find((p) => p.peerId === "peer-sam");
    assert.equal(peerMetric?.mode, "direct_p2p", "Peer must be in direct_p2p after direct UDP DATA");

    // Now inject a stray late relayed frame — MUST stay locked on direct_p2p!
    const strayRelayPkt = encryptTunnelFrame(key, 0x4b, "peer-sam", Buffer.from("LATE_RELAY"));
    host.ingestRelayBuffer(strayRelayPkt);
    peerMetric = host.getMetrics().peers.find((p) => p.peerId === "peer-sam");
    assert.equal(
      peerMetric?.mode,
      "direct_p2p",
      "Stray late relayed packet MUST NEVER downgrade active direct_p2p back to relayed!"
    );
    assert.equal(rawRelayCalls, 0, "Direct P2P peer should not needlessly fire relay outbound");
  } finally {
    directClientSock.close();
    host.close();
    mockRl.close();
  }

  // 4. Verify zero-lag architecture across worker.js, daemon.ts, and electron/main.cjs
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  assert.ok(workerSrc.includes('url.pathname === "/relay"'), "Cloudflare worker must expose /relay binary WS route");
  assert.ok(workerSrc.includes("isPeerRelayAuthorized("), "Cloudflare worker must cache peer relay authorization in RAM");

  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  assert.ok(daemonSrc.includes("DaemonBinaryRelayClient"), "daemon.ts must use direct DaemonBinaryRelayClient");

  const mainCjsSrc = fs.readFileSync(path.join(process.cwd(), "electron", "main.cjs"), "utf8");
  assert.ok(!mainCjsSrc.includes("backdrop-filter"), "Electron overlays must not use backdrop-filter over fullscreen RL");
});

test("v2.6.0 backend-authoritative session keys, zero-error dual-key GCM fallback, and split-brain queue fix", () => {
  // 1. resolveBackendSessionKey strictly honors backend-minted 32-byte keys & deterministic matchId keys
  const backendKeyRaw = Buffer.alloc(32, 0x7a);
  const backendKeyB64 = backendKeyRaw.toString("base64");
  const resolvedExact = resolveBackendSessionKey(backendKeyB64, "qm-test123");
  assert.equal(Buffer.compare(resolvedExact, backendKeyRaw), 0, "Must use exact backend-minted 32-byte sessionKeyB64");

  const detA = resolveBackendSessionKey("", "qm-same-match");
  const detB = resolveBackendSessionKey(null, "qm-same-match");
  const detOther = resolveBackendSessionKey("", "qm-next-match");
  assert.equal(detA.length, 32);
  assert.equal(Buffer.compare(detA, detB), 0, "Deterministic fallback for same matchId must be identical across peers");
  assert.notEqual(Buffer.compare(detA, detOther), 0, "Different matchIds must produce distinct fallback keys");

  // 2. Zero-error dual-key GCM decryption:
  //    - Frames encrypted with backend match key decrypt cleanly
  //    - Frames from a v2.4.1/v2.5.0 peer using COMMON_KICKOFF_HUB_PASSWORD ALSO decrypt cleanly (0% key mismatch drops!)
  //    - Frames encrypted with an unrelated rogue key or tampered bytes STILL fail GCM auth tag!
  const backendMatchFrame = encryptTunnelFrame(backendKeyRaw, 0x4b, "peer-sam", Buffer.from("BACKEND_KEY_PACKET"));
  const decPrimary = decryptTunnelFrame(backendKeyRaw, backendMatchFrame);
  assert.ok(decPrimary, "Backend match key frame must decrypt");
  assert.equal(decPrimary.payload.toString("utf8"), "BACKEND_KEY_PACKET");

  const legacyCommonKey = deriveCommonKickoffSessionKey(COMMON_KICKOFF_HUB_PASSWORD);
  const legacyFriendFrame = encryptTunnelFrame(legacyCommonKey, 0x4b, "peer-sam", Buffer.from("LEGACY_FRIEND_PACKET"));
  const decCrossVersion = decryptTunnelFrame(backendKeyRaw, legacyFriendFrame);
  assert.ok(decCrossVersion, "Cross-version friend packet using common Kickoff Hub key must NEVER fail decryption!");
  assert.equal(decCrossVersion.payload.toString("utf8"), "LEGACY_FRIEND_PACKET");

  const rogueKey = Buffer.alloc(32, 0x13);
  const rogueFrame = encryptTunnelFrame(rogueKey, 0x4b, "attacker", Buffer.from("ROGUE"));
  assert.equal(decryptTunnelFrame(backendKeyRaw, rogueFrame), null, "Unauthorized rogue key MUST be rejected by AES-256-GCM");

  // 3. Verify Cloudflare Worker owns match key derivation, queue bot-fallback, squad tickets, and single-host tournament election
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  assert.ok(workerSrc.includes("deriveMatchSessionKeyB64("), "Backend must derive canonical sessionKeyB64 per matchId");
  assert.ok(workerSrc.includes("evaluateQuickQueueTickForUser("), "Backend must evaluate queue & bot fallback atomically");
  assert.ok(workerSrc.includes('type: "QUICK_QUEUE_BOT_MATCH"'), "Backend must issue QUICK_QUEUE_BOT_MATCH tickets");
  assert.ok(workerSrc.includes('case "REQUEST_SQUAD_MATCH_TICKET":'), "Backend must issue SQUAD_MATCH_TICKET");
  assert.ok(workerSrc.includes('case "LAUNCH_TOURNAMENT_MATCH":'), "Backend must elect single Tournament host");
  assert.ok(workerSrc.includes("longestWait >= 7500 ? 2500"), "Backend matchmaker must expand to ±2500 MMR at 7.5s");

  // 4. Verify hubStore.ts fixes Match #2+ auto-join bug (never keys on sessionKeyB64) & removes online frontend QUICK_QUEUE_LEAVE race
  const storeSrc = fs.readFileSync(path.join(process.cwd(), "src", "store", "hubStore.ts"), "utf8");
  assert.ok(
    !storeSrc.includes("String(match.sessionKeyB64 || match.matchPassword"),
    "joinLeaderActiveMatch MUST NEVER key autoJoinedMatchKeys on sessionKeyB64 (fixes Match #2+ silent skip bug!)"
  );
  assert.ok(
    storeSrc.includes('case "QUICK_QUEUE_BOT_MATCH":') && storeSrc.includes('case "TOURNAMENT_MATCH_ASSIGNED":'),
    "Frontend store must follow backend bot-match and tournament host assignments"
  );

  // 5. Verify daemon.ts honors resolveBackendSessionKey and single-flight join deduplication
  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  assert.ok(daemonSrc.includes("resolveBackendSessionKey("), "daemon.ts must honor backend-minted sessionKeyB64");
  assert.ok(daemonSrc.includes("activeJoinInFlightKey"), "daemon.ts must deduplicate concurrent identical join requests");
});

test("v2.7.0 Private Server Pool, 3v3 same-team friend packing, loopback shield, and 3-match bot variety cooldown", async () => {
  // 1. Loopback DNS-Rebinding & External Origin Shield (isTrustedLoopbackRequest)
  const { isTrustedLoopbackRequest } = await import("./daemon.ts");
  assert.equal(isTrustedLoopbackRequest("127.0.0.1:43120", "http://127.0.0.1:43120"), true);
  assert.equal(isTrustedLoopbackRequest("localhost:43120", ""), true);
  assert.equal(isTrustedLoopbackRequest("127.0.0.1:43120", "null"), true);
  assert.equal(isTrustedLoopbackRequest("127.0.0.1:43120", "file://"), true);
  assert.equal(isTrustedLoopbackRequest("evil.example.com", "http://127.0.0.1:43120"), false, "Must block DNS rebinding Host");
  assert.equal(isTrustedLoopbackRequest("127.0.0.1:43120", "https://attacker.example"), false, "Must block external browser Origin");
  assert.equal(isTrustedLoopbackRequest("192.168.1.55:43120", ""), false, "Must block non-loopback LAN Host header");

  // 2. 3v3 & 2v2 Multi-Friend Team Packing (Coalescing + 3 Friends -> 2 on SAME team + 2-Solo Co-op Same Team!)
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  const startIdx = workerSrc.indexOf("function packQuickQueueMatch(");
  const endIdx = workerSrc.indexOf("\nconst BACKEND_ARENA_POOL", startIdx);
  const fnSource = workerSrc.slice(startIdx, endIdx);
  const packQuickQueueMatch = new Function(`${fnSource}\nreturn packQuickQueueMatch;`)() as (
    entries: Array<{
      userId: string;
      displayName: string;
      mmr: number;
      squadId: string;
      memberIds: string[];
      joinedAt: number;
    }>,
    teamSize: number,
    now: number,
    options?: { coalesceMs?: number; allowSameTeamCoop?: boolean; shuffleCandidates?: boolean }
  ) => {
    blueUserIds: string[];
    orangeUserIds: string[];
    isCoopSameTeam?: boolean;
    teamAssignments: Record<string, "blue" | "orange">;
    consumedQueueUserIds: string[];
  } | null;

  const now = 200_000;
  // Coalescing holds 2 solos at t=500ms in 3v3 so a 3rd friend clicking Queue at t=1200ms joins the SAME server!
  const heldFor3rd = packQuickQueueMatch(
    [
      { userId: "f1", displayName: "Dreccan", mmr: 620, squadId: "", memberIds: ["f1"], joinedAt: now - 500 },
      { userId: "f2", displayName: "Samtares", mmr: 635, squadId: "", memberIds: ["f2"], joinedAt: now - 200 },
    ],
    3,
    now,
    { coalesceMs: 3200 }
  );
  assert.equal(heldFor3rd, null, "3v3 queue must briefly coalesce (<3.2s) so 3rd friend lands in the SAME server");

  // Once 3 solo friends are queued in 3v3 (t >= 3200ms), ALL 3 enter the SAME server with 2 friends on BLUE (same team!) + 1 on ORANGE!
  const threeFriends3v3 = packQuickQueueMatch(
    [
      { userId: "f1", displayName: "Dreccan", mmr: 620, squadId: "", memberIds: ["f1"], joinedAt: now - 3500 },
      { userId: "f2", displayName: "Samtares", mmr: 635, squadId: "", memberIds: ["f2"], joinedAt: now - 2800 },
      { userId: "f3", displayName: "MR.Lean", mmr: 615, squadId: "", memberIds: ["f3"], joinedAt: now - 2100 },
    ],
    3,
    now,
    { coalesceMs: 3200, shuffleCandidates: true }
  );
  assert.ok(threeFriends3v3, "All 3 friends queuing 3v3 must pack into the SAME server");
  assert.equal(threeFriends3v3.blueUserIds.length, 2, "2 of the 3 friends MUST be paired on the SAME team (Blue)");
  assert.equal(threeFriends3v3.orangeUserIds.length, 1, "1 friend on Orange (+2 MMR bots)");
  assert.equal(threeFriends3v3.consumedQueueUserIds.length, 3, "All 3 friends must be consumed into one match");

  // 2 solo friends queuing 3v3 with allowSameTeamCoop=true -> BOTH paired onto BLUE together vs 3 MMR bots!
  const twoFriendsCoop3v3 = packQuickQueueMatch(
    [
      { userId: "f1", displayName: "Dreccan", mmr: 620, squadId: "", memberIds: ["f1"], joinedAt: now - 4000 },
      { userId: "f2", displayName: "Samtares", mmr: 635, squadId: "", memberIds: ["f2"], joinedAt: now - 3500 },
    ],
    3,
    now,
    { coalesceMs: 3200, allowSameTeamCoop: true }
  );
  assert.ok(twoFriendsCoop3v3, "2 solo friends in 3v3 with allowSameTeamCoop must team up");
  assert.equal(twoFriendsCoop3v3.isCoopSameTeam, true);
  assert.deepEqual(twoFriendsCoop3v3.blueUserIds, ["f1", "f2"], "Both friends MUST be on Blue together!");
  assert.deepEqual(twoFriendsCoop3v3.orangeUserIds, [], "Orange filled cleanly by 3 MMR-matched bots");

  // 3. Anti-Repeat Bot Variety Cooldown across 5 consecutive matches in 1v1, 2v2, and 3v3 at 625 MMR (Gold III)!
  const mockInstalled = [
    { name: "Kilobyte", agentId: "rlbot/kilobyte", configPath: "C:\\bots\\kilobyte.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "TensorBot", agentId: "rlbot/tensor", configPath: "C:\\bots\\tensor.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "Beast", agentId: "rlbot/beast", configPath: "C:\\bots\\beast.toml", tier: "easy" as const, subTier: "diamond" as const },
    { name: "Ducky", agentId: "rlbot/ducky", configPath: "C:\\bots\\ducky.toml", tier: "medium" as const, subTier: "champ" as const },
  ];

  for (const mode of ["1v1", "2v2", "3v3"] as const) {
    const oppCount = mode === "1v1" ? 1 : mode === "2v2" ? 2 : 3;
    const recentGroups: string[][] = [];
    const oppHistory: string[][] = [];
    for (let mIdx = 0; mIdx < 5; mIdx++) {
      const opps = selectMmrMatchedBots({
        targetMmr: 625,
        count: oppCount,
        mode,
        installedBots: mockInstalled,
        recentMatchBotGroups: recentGroups,
        preferredPlaystyle: "striker",
      });
      assert.equal(opps.length, oppCount, `Mode ${mode} must spawn exact ${oppCount} opponents`);
      const tags = opps.map((b) => b.gamertag);
      oppHistory.push(tags);
      recentGroups.unshift(tags);
      if (recentGroups.length > 3) recentGroups.pop();
    }
    // Verify ZERO opponent EVER appears 3 matches in a row in 1v1, 2v2, or 3v3!
    for (let i = 0; i <= oppHistory.length - 3; i++) {
      const mA = new Set(oppHistory[i]);
      const mB = new Set(oppHistory[i + 1]);
      const mC = new Set(oppHistory[i + 2]);
      for (const botTag of mA) {
        const threeInARow = mB.has(botTag) && mC.has(botTag);
        assert.equal(
          threeInARow,
          false,
          `Bot ${botTag} MUST NEVER appear 3 matches in a row in ${mode}! History: ${JSON.stringify(oppHistory)}`
        );
      }
    }
  }

  // 4. Verify Private Server Pool & 65-bot parity in worker.js
  assert.ok(workerSrc.includes("reconcilePrivateServerPool("), "worker.js must maintain Private Server Pool per online player");
  assert.ok(workerSrc.includes("markServerPoolMergedMatch("), "worker.js must atomically merge same-queue servers");
  assert.ok(workerSrc.includes('type: "SERVER_POOL_SYNC"'), "worker.js must sync Private Server Pool state to clients");
});

test("v2.7.1 Launch.log ListenServer_TA password harvester & sliding-window anti-false-release barrier", async () => {
  const { parseListenServerExpectedPassword } = await import("./daemon.ts");

  // 1. Exact real Launch.log line from Dreccan's host PC
  const realLog = `
[0852.03] ListenServer: ListenServer_TA_2 AllowPlayerLogin PlayerID=Epic|4fa9cf7bf6134c92b5bdb7eaa1ce58c0|0 Options=?Lan?Name=Samtares200kph
[0852.03] ListenServer: ListenServer_TA_2 AllowPlayerLogin password mismatch. Expected=FKII9DDDPEKKPHAV Given=
[0852.03] DevNet: PreLogin failure: ProjectX.OnlineGameJoinGame_X.InvalidPassword
`;
  assert.deepEqual(
    parseListenServerExpectedPassword(realLog),
    { expectedPassword: "FKII9DDDPEKKPHAV" },
    "Must harvest exact Expected=FKII9DDDPEKKPHAV from Launch.log"
  );

  // 2. Handles transition back to empty Expected= password (returns LAST observed expected password)
  const changedLog = `${realLog}\n[0900.10] ListenServer: ListenServer_TA_3 AllowPlayerLogin password mismatch. Expected= Given=FKII9DDDPEKKPHAV\n`;
  assert.deepEqual(
    parseListenServerExpectedPassword(changedLog),
    { expectedPassword: "" },
    "Must detect when ListenServer_TA expects an empty password"
  );
  assert.equal(parseListenServerExpectedPassword("[0010.00] Log: Normal boot"), null);

  // 3. Sliding-window HostUdpTunnel.getActivePeerIds(45, 3500) rejects 2x 8-packet failed handshakes (16 total < 45)!
  const mockRl = dgram.createSocket("udp4");
  await new Promise<void>((r) => mockRl.bind(0, "127.0.0.1", r));
  const key = generateSessionKey();
  const host = new HostUdpTunnel({
    sessionKey: key,
    rlTargetPort: mockRl.address().port,
    allowedPeerIds: ["peer-sam"],
  });
  await host.start(0);
  try {
    for (let i = 0; i < 16; i++) {
      const pkt = encryptTunnelFrame(key, 0x4b, "peer-sam", Buffer.from(`REJECTED_${i}`));
      host.ingestRelayBuffer(pkt);
    }
    assert.deepEqual(
      host.getActivePeerIds(45, 3500),
      [],
      "16 rejected handshake packets MUST NEVER falsely release the Host join barrier!"
    );
    for (let i = 0; i < 35; i++) {
      const pkt = encryptTunnelFrame(key, 0x4b, "peer-sam", Buffer.from(`LIVE60HZ_${i}`));
      host.ingestRelayBuffer(pkt);
    }
    assert.deepEqual(
      host.getActivePeerIds(45, 3500),
      ["peer-sam"],
      "Sustained >=45 packets inside 3.5s sliding window must confirm active connected peer"
    );
  } finally {
    host.close();
    mockRl.close();
  }

  // 4. Verify live rl_expected_password P2P_SIGNAL wiring across daemon.ts and hubStore.ts
  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  const storeSrc = fs.readFileSync(path.join(process.cwd(), "src", "store", "hubStore.ts"), "utf8");
  assert.ok(daemonSrc.includes('broadcastSse("host-rl-password-detected"'), "Host must broadcast detected ListenServer_TA password");
  assert.ok(daemonSrc.includes('pathname === "/api/tunnel/rl-password"'), "Client daemon must accept live expected password updates");
  assert.ok(storeSrc.includes('kind: "rl_expected_password"'), "hubStore must forward detected RL password over P2P_SIGNAL");
});

test("v2.7.2 stale RLBotServer auto-recovery, ANSI log stripping, & persistent password buffering", () => {
  const rlbotSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "rlbotClient.ts"), "utf8");
  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");

  assert.ok(
    rlbotSrc.includes('replace(/\\x1b\\[[0-9;]*m/g, "")'),
    "RLBotServerController.pushLog must strip ANSI color escape codes from logs"
  );
  assert.ok(
    rlbotSrc.includes("async restartServer(): Promise<void>") &&
      rlbotSrc.includes("await this.restartServer();"),
    "RLBotServerController must cleanly restart stale RLBotServer instances before & during launch"
  );
  assert.ok(
    daemonSrc.includes("rl_listen_password.txt") &&
      daemonSrc.includes("savePersistedRlListenPassword(") &&
      daemonSrc.includes("loadPersistedRlListenPassword("),
    "daemon must persist ListenServer_TA password across Rocket League restarts"
  );
  assert.ok(
    daemonSrc.includes("fs.fstatSync(fd)") && daemonSrc.includes("pendingClientRlPassword"),
    "daemon must use NTFS-cache-safe fstatSync log watching and buffer early rl_expected_password signals"
  );
});

test("v2.8.0 PreflightEngine Smart App Control (4551) detection, Auto-Updater splash, & Update Log", async () => {
  const { compareSemver, formatSpawnErrorExplanation } = await import("./preflightEngine.ts");
  assert.equal(compareSemver("2.8.0", "2.7.2"), 1);
  assert.equal(compareSemver("v2.8.0", "2.8.0"), 0);
  assert.equal(compareSemver("2.7.9", "2.8.0"), -1);

  const sacMsg = formatSpawnErrorExplanation("C:\\RLBot5\\bin\\RLBotServer.exe", {
    ok: false,
    errorCode: "UNKNOWN",
    nativeWin32Code: 4551,
    nativeMessage: "En programkontrollprincip har blockerat den här filen",
    smartAppControlBlocked: true,
    defenderBlocked: false,
    hasZoneIdentifier: false,
    fileSize: 5605888,
    validPeHeader: true,
  });
  assert.ok(
    sacMsg.includes("Smart App Control") && sacMsg.includes("4551"),
    "Win32 4551 must produce a clear Smart App Control explanation instead of spawn UNKNOWN"
  );

  const updaterSrc = fs.readFileSync(path.join(process.cwd(), "electron", "updater.cjs"), "utf8");
  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  const topBarSrc = fs.readFileSync(path.join(process.cwd(), "src", "components", "TopBroadcastBar.tsx"), "utf8");
  assert.ok(
    updaterSrc.includes("spinBall") && updaterSrc.includes("msiexec.exe") && updaterSrc.includes("performAutoUpdate"),
    "updater.cjs must render spinning Rocket League ball splash with 0-100% progress and silent MSI relaunch"
  );
  assert.ok(
    daemonSrc.includes('pathname === "/api/debug/preflight"') &&
      daemonSrc.includes('pathname === "/api/debug/repair"') &&
      daemonSrc.includes('pathname === "/api/updates/changelog"'),
    "daemon must expose preflight diagnostics, auto-repair, and changelog endpoints"
  );
  assert.ok(
    topBarSrc.includes("kickoff:open-diagnostics") && topBarSrc.includes("v{appVersion}"),
    "TopBroadcastBar must show always-visible version badge linked to Diagnostics & Update Log"
  );
});

test("v2.9.0 Smart App Control zero-.cmd updater & Workshop Map Engine (BakkesMod + Steam)", async () => {
  const updaterSrc = fs.readFileSync(path.join(process.cwd(), "electron", "updater.cjs"), "utf8");
  assert.ok(
    !updaterSrc.includes("kickoffhub_update_") &&
      updaterSrc.includes("-EncodedCommand") &&
      updaterSrc.includes("powershell.exe"),
    "updater.cjs must NOT write unsigned .cmd scripts — invoke Microsoft-signed powershell.exe + msiexec.exe"
  );

  const { parseWorkshopVdf, inferWorkshopCategory, buildWorkshopHostCommand } = await import(
    "./workshopEngine.ts"
  );
  const vdf = parseWorkshopVdf(`"workshopitem" { "title" "Speed Jump 2 - By dmc" "publishedfileid" "1429288182" }`);
  assert.equal(vdf.title, "Speed Jump 2 - By dmc");
  assert.equal(vdf.publishedfileid, "1429288182");
  assert.equal(inferWorkshopCategory("Lethamyr's Neon Heights Rings", "", "rings.udk"), "rings");
  assert.equal(inferWorkshopCategory("Dribble 2 Overhaul", "", "dribble.udk"), "dribble");

  const soloCmd = buildWorkshopHostCommand("C:\\Maps\\rings.udk", {
    multiplayer: false,
    hostPlayerName: "Dreccan",
  });
  assert.ok(soloCmd.startsWith("open C:/Maps/rings.udk?") && soloCmd.includes("UnlimitedBoost"));

  const mpCmd = buildWorkshopHostCommand("C:\\Maps\\rings.udk", {
    multiplayer: true,
    hostPlayerName: "Dreccan",
  });
  assert.ok(mpCmd.includes("Port=7777?Lan?Listen") && mpCmd.includes("Name=Dreccan"));
});

test("v3.0.0 sliced assets, Request failed (200) fix, 0s goal replay preservation, & Open party privacy", () => {
  const iconsDir = path.join(process.cwd(), "public", "assets", "v3", "icons");
  const bannersDir = path.join(process.cwd(), "public", "assets", "v3", "banners");
  assert.equal(fs.readdirSync(iconsDir).length, 16, "All 16 sliced v3 icons must exist");
  assert.equal(fs.readdirSync(bannersDir).length, 6, "All 6 sliced v3 banners must exist");

  // 0-second goal replay preservation: matchPhase 4 (GoalScored) & 5 (Replay) must NEVER end the match prematurely!
  const during0SecGoal = evaluateMatchEndCondition({
    blueScore: 3,
    orangeScore: 2,
    matchPhase: 4,
    isOvertime: false,
    samples: 120,
    matchFormat: "long",
    hadActivePlay: true,
    gameTimeRemaining: 0,
    isUnlimitedTime: false,
    activePlaySeconds: 300,
  });
  assert.equal(during0SecGoal.action, "continue", "Must NOT interrupt GoalScored (phase 4) on 0-second goal");

  const during0SecReplay = evaluateMatchEndCondition({
    blueScore: 3,
    orangeScore: 2,
    matchPhase: 5,
    isOvertime: false,
    samples: 140,
    matchFormat: "long",
    hadActivePlay: true,
    gameTimeRemaining: 0,
    isUnlimitedTime: false,
    activePlaySeconds: 300,
  });
  assert.equal(during0SecReplay.action, "continue", "Must NOT interrupt Goal Replay (phase 5) on 0-second goal");

  const afterReplayEnded = evaluateMatchEndCondition({
    blueScore: 3,
    orangeScore: 2,
    matchPhase: 7,
    isOvertime: false,
    samples: 160,
    matchFormat: "long",
    hadActivePlay: true,
    gameTimeRemaining: 0,
    isUnlimitedTime: false,
    activePlaySeconds: 300,
  });
  assert.equal(afterReplayEnded.action, "end_normal", "Must finalize cleanly once RL enters Ended (phase 7: Blue/Orange Won)");

  // Verify Request failed (200) fix + Open party privacy wiring
  const apiSrc = fs.readFileSync(path.join(process.cwd(), "src", "lib", "api.ts"), "utf8");
  const preflightSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "preflightEngine.ts"), "utf8");
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  assert.ok(preflightSrc.includes("healthy: failCount === 0"), "PreflightReport must return ok:true + healthy boolean");
  assert.ok(apiSrc.includes('typeof obj.error === "string"'), "apiFetch must never throw Request failed (200) on valid status payloads");
  assert.ok(workerSrc.includes('"invite_only", "friends_only", "open"'), "Worker must support Open party privacy");
});

test("v3.1.0 BakkesMod Catalog parser, Friends-only Open privacy, live health badge sync, & MMR hover lock", async () => {
  const { parseBakkesPluginsCatalogHtml } = await import("./workshopEngine.ts");
  const sampleHtml = `
    <a href="/maps/138" class="group">
      <img src="https://cdn.bakkesplugins.com/uploads/aa314487-preview.jpg"/>
      <span title="5.0 out of 5">5.0</span>
      <span>v1.0.0</span>
      <h2>Ice Rings</h2>
      <span class="truncate text-sm font-medium" title="Lethamyr">Lethamyr</span>
    </a>
  `;
  const parsed = parseBakkesPluginsCatalogHtml(sampleHtml, []);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].bakkesMapId, "138");
  assert.equal(parsed[0].title, "Ice Rings");
  assert.equal(parsed[0].author, "Lethamyr");
  assert.equal(parsed[0].previewUrl, "https://cdn.bakkesplugins.com/uploads/aa314487-preview.jpg");

  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  const topBarSrc = fs.readFileSync(path.join(process.cwd(), "src", "components", "TopBroadcastBar.tsx"), "utf8");
  const trackerSrc = fs.readFileSync(path.join(process.cwd(), "src", "components", "CompetitorTrackerModal.tsx"), "utf8");

  assert.ok(
    workerSrc.includes('if (privacy === "friends_only" || privacy === "open")'),
    "Open party privacy must strictly restrict joins to Friends (never strangers)"
  );
  assert.ok(
    daemonSrc.includes('pathname === "/api/workshop/catalog"') &&
      daemonSrc.includes('pathname === "/api/workshop/download"') &&
      daemonSrc.includes("ensureWorkshopMapInstalledForJoin("),
    "daemon must expose BakkesMod catalog search, download, and automatic Party friend map download"
  );
  assert.ok(
    topBarSrc.includes("kickoff:preflight-updated"),
    "TopBroadcastBar must live-sync preflight status after Diagnostics Re-Scan / Auto-Repair"
  );
  assert.ok(
    trackerSrc.includes("minmax(0,1.05fr)") && trackerSrc.includes("h-4 flex items-center"),
    "CompetitorTrackerModal must lock grid width so hovering MMR dots causes zero layout jump"
  );
});

test("v3.1.1 Workshop TOML never emits [object Object] launcher & preflight never crashes RLBotServer with --help", () => {
  // Defensive coercion even if someone passes mapPlatformToRlbotLauncher() return object
  const mapped = mapPlatformToRlbotLauncher("steam");
  const safeToml = buildMatchToml({
    mapUpk: "Stadium_P",
    blueBotConfigPaths: [],
    orangeBotConfigPaths: [],
    includeLocalHumanBlue: true,
    launcher: mapped as unknown as "Steam",
  });
  assert.ok(
    safeToml.includes('launcher = "Steam"') && !safeToml.includes("[object Object]"),
    "buildMatchToml must NEVER write launcher = [object Object]"
  );

  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  const preflightSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "preflightEngine.ts"), "utf8");
  assert.ok(
    daemonSrc.includes("const { launcher: wsMappedLauncher, launcherArg: wsMappedLauncherArg } ="),
    "/api/workshop/launch must destructure mapPlatformToRlbotLauncher()"
  );
  assert.ok(
    !preflightSrc.includes('probeWindowsExecutable(serverExe, ["--help"])'),
    "preflightEngine must NEVER pass --help to RLBotServer.exe (triggers .NET System.FormatException!)"
  );
});

test("v3.1.2 Workshop CookedPCConsole\\mods staging, PUBLISH_HOST_MATCH Party sync, & AUTH_OK update push", async () => {
  const { stageWorkshopMapToCookedMods } = await import("./workshopEngine.ts");
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kh-ws-stage-"));
  try {
    const fakeUdk = path.join(tmpRoot, "Speed Jump 2.udk");
    fs.writeFileSync(fakeUdk, Buffer.from("FAKE_UDK_DATA_123456"));
    const rlDir = path.join(tmpRoot, "RocketLeague");
    fs.mkdirSync(rlDir, { recursive: true });

    const staged = stageWorkshopMapToCookedMods(fakeUdk, rlDir);
    assert.equal(staged.stagedUpkName, "Speed_Jump_2");
    assert.ok(
      staged.stagedPath.endsWith(path.join("TAGame", "CookedPCConsole", "mods", "Speed_Jump_2.upk")) &&
        fs.existsSync(staged.stagedPath),
      "Workshop .udk must be staged into TAGame\\CookedPCConsole\\mods\\<safeName>.upk for Epic & Steam"
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const storeSrc = fs.readFileSync(path.join(process.cwd(), "src", "store", "hubStore.ts"), "utf8");
  const workerSrc = fs.readFileSync(path.join(process.cwd(), "cloudflare", "worker.js"), "utf8");
  assert.ok(
    storeSrc.includes('type: "PUBLISH_HOST_MATCH"') && !storeSrc.includes('type: "SQUAD_MATCH_LAUNCH"'),
    "Workshop Party launch must use PUBLISH_HOST_MATCH so Cloudflare broadcasts MATCH_READY to party friends"
  );
  assert.ok(
    workerSrc.includes('latestAppVersion: "3.1.7"') && storeSrc.includes("msg.latestAppVersion"),
    "Cloudflare AUTH_OK must push latestAppVersion for instant client auto-updates"
  );
});

test("v3.1.3 Workshop sibling texture staging, Upload Map import, & reliable updater relaunch", async () => {
  const { stageWorkshopMapToCookedMods, getWorkshopTexturesStatus } = await import("./workshopEngine.ts");
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kh-ws-tex-"));
  try {
    const mapDir = path.join(tmpRoot, "my_map");
    fs.mkdirSync(mapDir, { recursive: true });
    const fakeUdk = path.join(mapDir, "RingsCourse.udk");
    const fakeTex = path.join(mapDir, "CustomRingTextures.upk");
    fs.writeFileSync(fakeUdk, Buffer.from("UDK_MAP"));
    fs.writeFileSync(fakeTex, Buffer.from("UPK_TEXTURES"));

    const rlDir = path.join(tmpRoot, "RocketLeague");
    fs.mkdirSync(rlDir, { recursive: true });

    const emptyStatus = getWorkshopTexturesStatus(rlDir);
    assert.equal(emptyStatus.installed, false);
    assert.ok(emptyStatus.missingFiles.includes("EditorMaterials.upk"));

    const staged = stageWorkshopMapToCookedMods(fakeUdk, rlDir);
    assert.ok(
      staged.siblingAssetsStaged >= 1,
      `Sibling .upk texture package (+ any cached official textures) must be staged into CookedPCConsole, got ${staged.siblingAssetsStaged}`
    );
    assert.ok(
      fs.existsSync(path.join(rlDir, "TAGame", "CookedPCConsole", "CustomRingTextures.upk")),
      "Sibling texture .upk must exist directly in TAGame\\CookedPCConsole\\"
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const updaterSrc = fs.readFileSync(path.join(process.cwd(), "electron", "updater.cjs"), "utf8");
  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  assert.ok(
    updaterSrc.includes("Wait-Process -Id $pidToWait") &&
      updaterSrc.includes("-WindowStyle Normal") &&
      updaterSrc.includes("explorer.exe"),
    "updater.cjs must wait for parent PID exit before MSI install and relaunch visibly"
  );
  assert.ok(
    daemonSrc.includes('pathname === "/api/workshop/import"'),
    "daemon must expose streaming /api/workshop/import for user-uploaded maps & textures"
  );
});

test("v3.1.4 Fix url is not defined in daemon, ModifyApp Workshop search parser, & auto-import textures", async () => {
  const { parseBakkesPluginsCatalogHtml } = await import("./workshopEngine.ts");
  const sampleHtml = `
    <li>
      <a class="ma-card" href="/rocket-league/maps/hr5qa3ud-ice-rings">
        <img src="https://cdn.modifyapp.com/mods/rocket-league/100137/media/ice.jpg" />
        <h3>Ice Rings</h3>
        <p><span class="truncate">Lethamyr</span></p>
      </a>
    </li>
  `;
  const parsed = parseBakkesPluginsCatalogHtml(sampleHtml, []);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].bakkesMapId, "hr5qa3ud-ice-rings");
  assert.equal(parsed[0].title, "Ice Rings");
  assert.equal(parsed[0].author, "Lethamyr");
  assert.equal(parsed[0].previewUrl, "https://cdn.modifyapp.com/mods/rocket-league/100137/media/ice.jpg");

  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  assert.equal(
    /\burl\.searchParams\b/.test(daemonSrc),
    false,
    "daemon.ts must never reference undefined 'url.searchParams' (must use urlObj.searchParams)"
  );
  assert.ok(
    daemonSrc.includes("autoImportLocalWorkshopTextures"),
    "daemon.ts must auto-import local Workshop textures when scanning maps"
  );
  assert.equal(
    daemonSrc.includes("generateSessionKeyB64") || daemonSrc.includes("buildBinaryRelayUrl"),
    false,
    "daemon.ts must NEVER reference undefined generateSessionKeyB64 or buildBinaryRelayUrl"
  );
  assert.equal(
    daemonSrc.includes("expectedPeers: allowedPeerIds"),
    false,
    "armHostJoinBarrier must use allowedPeerIds, never expectedPeers"
  );
});

test("v3.1.6 Workshop map picker skips helper .upk textures & daemon auto-installs official Workshop Textures", async () => {
  const { discoverWorkshopMaps, saveWorkshopConfig, loadWorkshopConfig } = await import("./workshopEngine.ts");
  const prevCfg = loadWorkshopConfig();
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kh-ws-pick-"));
  try {
    const mapFolder = path.join(tmpRoot, "lucid_test");
    fs.mkdirSync(mapFolder, { recursive: true });
    fs.writeFileSync(path.join(mapFolder, "EditorLandscapeResources.upk"), Buffer.alloc(1024, 1));
    fs.writeFileSync(path.join(mapFolder, "MapTemplates.upk"), Buffer.alloc(2048, 2));
    fs.writeFileSync(path.join(mapFolder, "RealRingsMap.udk"), Buffer.alloc(4096, 3));

    saveWorkshopConfig({ customFolders: [...prevCfg.customFolders, tmpRoot] });
    const discovered = await discoverWorkshopMaps();
    const hit = discovered.maps.find((m) => m.folderPath.toLowerCase() === mapFolder.toLowerCase());
    assert.ok(hit, "Custom test workshop map folder must be discovered");
    assert.equal(
      hit.mapFileName,
      "RealRingsMap.udk",
      "Workshop scanner must pick RealRingsMap.udk over EditorLandscapeResources.upk / MapTemplates.upk"
    );
  } finally {
    saveWorkshopConfig(prevCfg);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const daemonSrc = fs.readFileSync(path.join(process.cwd(), "desktop", "src", "daemon.ts"), "utf8");
  assert.ok(
    daemonSrc.includes('pathname === "/api/workshop/textures/auto-install"') &&
      daemonSrc.includes("ensureWorkshopTexturesInstalled"),
    "daemon.ts must expose /api/workshop/textures/auto-install and call ensureWorkshopTexturesInstalled before Workshop launch & join"
  );
});

test("v3.1.7 Auto-Updater PowerShell script parses with ZERO PowerShell 5.1 syntax errors", async () => {
  const { execFileSync } = await import("node:child_process");
  const updaterSrc = fs.readFileSync(path.join(process.cwd(), "electron", "updater.cjs"), "utf8");
  assert.ok(
    updaterSrc.includes("function buildMsiUpgradePowerShellScript") &&
      updaterSrc.includes('.join("\\r\\n")'),
    "updater.cjs must build newline-delimited PowerShell script"
  );
  // Extract the exact script by evaluating buildMsiUpgradePowerShellScript in a tiny sandboxed node call
  const psScript = execFileSync(
    process.execPath,
    [
      "-e",
      `const src = require('fs').readFileSync('electron/updater.cjs','utf8');
       const m = src.match(/function buildMsiUpgradePowerShellScript[\\s\\S]*?\\n\\}/);
       const fn = new Function(m[0] + '; return buildMsiUpgradePowerShellScript; ')();
       process.stdout.write(fn('C:\\\\Temp\\\\Kickoff-Hub-3.1.7.msi', 'C:\\\\Users\\\\test\\\\AppData\\\\Local\\\\Programs\\\\Kickoff Hub\\\\Kickoff Hub.exe', 12345));`,
    ],
    { encoding: "utf8" }
  );
  assert.ok(psScript.includes("msiexec.exe") && psScript.includes("Start-Process"), "Script must invoke msiexec & relaunch");

  // Validate syntax directly with Windows PowerShell 5.1 AST Parser!
  const b64 = Buffer.from(psScript, "utf8").toString("base64");
  const parseOut = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$code = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}')); $errs = $null; $toks = $null; [void][System.Management.Automation.Language.Parser]::ParseInput($code, [ref]$toks, [ref]$errs); Write-Output ("PARSE_ERRORS=" + $errs.Count); if ($errs.Count -gt 0) { $errs | ForEach-Object { Write-Output $_.Message } }`,
    ],
    { encoding: "utf8" }
  );
  assert.ok(
    parseOut.includes("PARSE_ERRORS=0"),
    `Updater PowerShell script MUST have 0 syntax errors, got:\n${parseOut}`
  );
});
