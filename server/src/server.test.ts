import test from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { createSignalingServer, tallyVotes } from "./index.ts";

function waitForMessage(ws: WebSocket, predicate: (msg: any) => boolean, timeoutMs = 4000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for WS message")), timeoutMs);
    const handler = (raw: WebSocket.RawData) => {
      const msg = JSON.parse(raw.toString("utf8"));
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off("message", handler);
        resolve(msg);
      }
    };
    ws.on("message", handler);
  });
}

test("tallyVotes selects 3v3 Hard when majority of 3 friends vote for it", () => {
  const res = tallyVotes(
    [
      {
        userId: "u1",
        displayName: "Host",
        friendCode: "HOST#1111",
        avatarColor: "#38BDF8",
        ready: true,
        team: "blue",
        vote: { mode: "3v3", difficulty: "hard", hardSubTier: "ssl", arena: "Stadium_P", transport: "rockethost" },
      },
      {
        userId: "u2",
        displayName: "FriendA",
        friendCode: "FA#2222",
        avatarColor: "#A855F7",
        ready: true,
        team: "blue",
        vote: { mode: "3v3", difficulty: "hard", hardSubTier: "ssl", arena: "Stadium_P", transport: "rockethost" },
      },
      {
        userId: "u3",
        displayName: "FriendB",
        friendCode: "FB#3333",
        avatarColor: "#22C55E",
        ready: true,
        team: "blue",
        vote: { mode: "2v2", difficulty: "medium", hardSubTier: "gc", arena: "Park_P", transport: "p2p" },
      },
    ],
    "u1",
    "random"
  );

  assert.equal(res.mode, "3v3");
  assert.equal(res.difficulty, "hard");
  assert.equal(res.hardSubTier, "ssl");
  assert.equal(res.wasTieBreak, false);
  assert.equal(res.modeCounts["3v3"], 2);
});

test("end-to-end friends presence, 3v3 squad voting, match broadcast, and encrypted relay", async () => {
  const srv = createSignalingServer({ port: 0, host: "127.0.0.1", inMemory: true });
  const { port } = await srv.start();
  const url = `ws://127.0.0.1:${port}/ws`;

  const ws1 = new WebSocket(url);
  const ws2 = new WebSocket(url);
  await Promise.all([
    new Promise((r) => ws1.once("open", r)),
    new Promise((r) => ws2.once("open", r)),
  ]);

  // Authenticate 2 friends
  const auth1P = waitForMessage(ws1, (m) => m.type === "AUTH_OK");
  ws1.send(JSON.stringify({ type: "AUTH", userId: "host-1", displayName: "Charlie" }));
  const auth1 = await auth1P;

  const auth2P = waitForMessage(ws2, (m) => m.type === "AUTH_OK");
  ws2.send(JSON.stringify({ type: "AUTH", userId: "friend-2", displayName: "Alex" }));
  const auth2 = await auth2P;

  // Add friend via friend code
  const friendSyncP = waitForMessage(ws1, (m) => m.type === "FRIENDS_SYNC" && m.friends.length === 1);
  ws1.send(JSON.stringify({ type: "ADD_FRIEND", friendCode: auth2.profile.friendCode }));
  const friendSync = await friendSyncP;
  assert.equal(friendSync.friends[0].displayName, "Alex");
  assert.equal(friendSync.friends[0].status, "online_hub");

  // Create squad & invite friend
  const squadCreatedP = waitForMessage(ws1, (m) => m.type === "SQUAD_UPDATE" && m.squad);
  ws1.send(JSON.stringify({ type: "CREATE_SQUAD" }));
  const squadCreated = await squadCreatedP;
  const inviteCode = squadCreated.squad.inviteCode;

  const inviteRecvP = waitForMessage(ws2, (m) => m.type === "SQUAD_INVITE");
  ws1.send(JSON.stringify({ type: "INVITE_FRIEND", targetUserId: "friend-2" }));
  const inviteRecv = await inviteRecvP;
  assert.equal(inviteRecv.inviteCode, inviteCode);

  // Friend joins squad
  const squadJoinedP = waitForMessage(ws1, (m) => m.type === "SQUAD_UPDATE" && m.squad?.members.length === 2);
  ws2.send(JSON.stringify({ type: "JOIN_SQUAD", inviteCode }));
  const squadJoined = await squadJoinedP;
  assert.equal(squadJoined.squad.members.length, 2);

  // Both cast votes for 3v3 vs Hard Bots
  const voteSyncP = waitForMessage(
    ws1,
    (m) => m.type === "SQUAD_UPDATE" && m.squad?.tally?.modeCounts?.["3v3"] === 2
  );
  ws1.send(JSON.stringify({ type: "CAST_VOTE", mode: "3v3", difficulty: "hard", hardSubTier: "gc", arena: "Stadium_P", transport: "p2p" }));
  ws2.send(JSON.stringify({ type: "CAST_VOTE", mode: "3v3", difficulty: "hard", hardSubTier: "gc", arena: "Stadium_P", transport: "p2p" }));
  const voteSync = await voteSyncP;
  assert.equal(voteSync.squad.tally.mode, "3v3");
  assert.equal(voteSync.squad.tally.difficulty, "hard");

  // Host publishes match & friend receives MATCH_READY
  const matchReadyP = waitForMessage(ws2, (m) => m.type === "MATCH_READY");
  ws1.send(
    JSON.stringify({
      type: "PUBLISH_HOST_MATCH",
      match: {
        transport: "p2p",
        mapUpk: "Stadium_P",
        mode: "3v3",
        difficulty: "hard",
        hardSubTier: "gc",
        hostPublicUdp: "127.0.0.1:41000",
        sessionKeyB64: "AAAA",
        relayFallback: true,
        teamAssignments: { "host-1": "blue", "friend-2": "blue" },
        blueBots: ["Nexto"],
        orangeBots: ["Nexto", "Nexto", "Nexto"],
      },
    })
  );
  const matchReady = await matchReadyP;
  assert.equal(matchReady.match.orangeBots.length, 3);

  // Encrypted relay packet forwarding check
  const relayP = waitForMessage(ws1, (m) => m.type === "RELAY_PACKET");
  ws2.send(JSON.stringify({ type: "RELAY_PACKET", targetUserId: "host-1", payloadB64: "ZW5jcnlwdGVk" }));
  const relay = await relayP;
  assert.equal(relay.fromUserId, "friend-2");
  assert.equal(relay.payloadB64, "ZW5jcnlwdGVk");

  ws1.close();
  ws2.close();
  await srv.stop();
});
