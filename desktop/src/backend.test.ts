import test from "node:test";
import assert from "node:assert/strict";
import dgram from "node:dgram";
import {
  buildOfflineRlbotArgs,
  detectRocketLeagueInstalls,
  parseSteamLibraryFolders,
  validateNoEacExecutable,
} from "./noEacGuard.ts";
import {
  buildLanHostCommand,
  buildLanJoinCommand,
  buildMatchToml,
  encodeConnectionSettings,
  encodeConsoleCommand,
  encodeStartCommand,
} from "./rlbotClient.ts";
import {
  ClientUdpTunnel,
  decryptTunnelFrame,
  encryptTunnelFrame,
  generateSessionKey,
  HostUdpTunnel,
} from "./p2pTunnel.ts";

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
  assert.equal(joinCmd, "open 127.0.0.1:7777?Lan?Password=");
});

test("RLBot v5 FlatBuffers encoders frame with 16-bit big-endian length", () => {
  const p1 = encodeConnectionSettings("kickoffhub/test", false, false, false);
  assert.equal(p1.readUInt16BE(0), p1.length - 2);

  const p2 = encodeStartCommand("C:/RLBot5/match.toml");
  assert.equal(p2.readUInt16BE(0), p2.length - 2);

  const p3 = encodeConsoleCommand("ChangeTeam 0");
  assert.equal(p3.readUInt16BE(0), p3.length - 2);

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

test("ChaCha20-Poly1305 tunnel frame round-trips and rejects tampered bytes", () => {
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
