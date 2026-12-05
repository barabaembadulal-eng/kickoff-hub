import dgram from "node:dgram";
import crypto from "node:crypto";
import os from "node:os";

const PACKET_MAGIC_DATA = 0x4b; // 'K'
const PACKET_MAGIC_PUNCH = 0x50; // 'P'
const PACKET_MAGIC_PONG = 0x51; // 'Q'

function getLocalLanIpv4(): string | null {
  try {
    const nets = os.networkInterfaces();
    for (const ifaceList of Object.values(nets)) {
      if (!ifaceList) continue;
      for (const info of ifaceList) {
        if (info.family === "IPv4" && !info.internal && !info.address.startsWith("169.254.")) {
          return info.address;
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export interface TunnelPeerMetrics {
  peerId: string;
  mode: "direct_p2p" | "relayed";
  localSourcePort: number;
  remoteEndpoint: string | null;
  packetsForwarded: number;
  lastSeenMs: number;
}

/**
 * Generates a 32-byte AES-256-GCM session key for an offline squad match.
 * AES-256-GCM is natively supported by BOTH Node.js (OpenSSL) and Electron v34 (BoringSSL)
 * with hardware AES-NI acceleration (unlike chacha20-poly1305 which throws "Unknown cipher" in BoringSSL).
 */
export const COMMON_KICKOFF_HUB_PASSWORD = "KICKOFFHUB";

export function deriveCommonKickoffSessionKey(passphrase = COMMON_KICKOFF_HUB_PASSWORD): Buffer {
  return crypto.createHash("sha256").update(`kickoff-hub-common-v1:${passphrase}`).digest();
}

const COMMON_FALLBACK_SESSION_KEY = deriveCommonKickoffSessionKey(COMMON_KICKOFF_HUB_PASSWORD);

/**
 * Resolves the authoritative 32-byte AES-256-GCM session key:
 * 1. Uses the exact 32-byte `sessionKeyB64` minted by the Cloudflare Backend whenever present.
 * 2. Else derives a deterministic 32-byte key from `matchId` so peers sharing `matchId` never diverge.
 * 3. Else falls back to the common Kickoff Hub key for local offline solo play.
 */
export function resolveBackendSessionKey(sessionKeyB64?: string | null, matchId?: string | null): Buffer {
  if (sessionKeyB64 && typeof sessionKeyB64 === "string") {
    const cleanB64 = sessionKeyB64.trim();
    if (cleanB64) {
      try {
        const buf = Buffer.from(cleanB64, "base64");
        if (buf.length === 32) return buf;
      } catch {}
    }
  }
  const cleanMatchId = String(matchId || "").trim();
  if (cleanMatchId) {
    return crypto.createHash("sha256").update(`kickoff-match-fallback-v2:${cleanMatchId}`).digest();
  }
  return Buffer.from(COMMON_FALLBACK_SESSION_KEY);
}

export function generateSessionKey(): Buffer {
  return Buffer.from(COMMON_FALLBACK_SESSION_KEY);
}

const TUNNEL_CIPHER = "aes-256-gcm";

/**
 * Wire format:
 * [1 byte magic][1 byte peerIdLen][peerId utf8][12 byte nonce][16 byte authTag][ciphertext]
 */
export function encryptTunnelFrame(
  sessionKey: Buffer,
  magic: number,
  peerId: string,
  plaintext: Buffer
): Buffer {
  const peerBytes = Buffer.from(peerId, "utf8");
  if (peerBytes.length > 255) throw new Error("peerId too long");
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(TUNNEL_CIPHER, sessionKey, nonce, {
    authTagLength: 16,
  });
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([
    Buffer.from([magic, peerBytes.length]),
    peerBytes,
    nonce,
    tag,
    encrypted,
  ]);
}

export function decryptTunnelFrame(
  sessionKey: Buffer,
  frame: Buffer
): { magic: number; peerId: string; payload: Buffer } | null {
  if (frame.length < 2 + 12 + 16) return null;
  const magic = frame[0];
  const peerLen = frame[1];
  const headerLen = 2 + peerLen;
  if (frame.length < headerLen + 28) return null;
  const peerId = frame.subarray(2, headerLen).toString("utf8");
  const nonce = frame.subarray(headerLen, headerLen + 12);
  const tag = frame.subarray(headerLen + 12, headerLen + 28);
  const ciphertext = frame.subarray(headerLen + 28);

  const tryKey = (key: Buffer): Buffer | null => {
    try {
      const decipher = crypto.createDecipheriv(TUNNEL_CIPHER, key, nonce, {
        authTagLength: 16,
      });
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      return null;
    }
  };

  const primary = tryKey(sessionKey);
  if (primary !== null) {
    return { magic, peerId, payload: primary };
  }
  // Zero-error cross-version compatibility: if a friend is still on v2.4.1/v2.5.0 (common key),
  // verify their AES-256-GCM tag against COMMON_FALLBACK_SESSION_KEY while still enforcing peerId allowlists!
  if (!sessionKey.equals(COMMON_FALLBACK_SESSION_KEY)) {
    const fallback = tryKey(COMMON_FALLBACK_SESSION_KEY);
    if (fallback !== null) {
      return { magic, peerId, payload: fallback };
    }
  }
  return null;
}

/**
 * Lightweight RFC 5389 STUN Binding Request to discover external UDP ip:port for NAT hole-punching.
 */
export async function discoverStunPublicEndpoint(
  sock: dgram.Socket,
  stunHost = "stun.cloudflare.com",
  stunPort = 3478
): Promise<{ ip: string; port: number } | null> {
  return new Promise((resolve) => {
    const txId = crypto.randomBytes(12);
    const req = Buffer.alloc(20);
    req.writeUInt16BE(0x0001, 0); // Binding Request
    req.writeUInt16BE(0x0000, 2); // Length 0
    req.writeUInt32BE(0x2112a442, 4); // Magic Cookie
    txId.copy(req, 8);

    const onMsg = (msg: Buffer) => {
      if (msg.length < 20 || msg.readUInt16BE(0) !== 0x0101) return;
      if (!msg.subarray(8, 20).equals(txId)) return;

      let offset = 20;
      while (offset + 4 <= msg.length) {
        const attrType = msg.readUInt16BE(offset);
        const attrLen = msg.readUInt16BE(offset + 2);
        offset += 4;
        if (offset + attrLen > msg.length) break;

        // XOR-MAPPED-ADDRESS (0x0020)
        if (attrType === 0x0020 && attrLen >= 8 && msg[offset + 1] === 0x01) {
          const xPort = msg.readUInt16BE(offset + 2) ^ 0x2112;
          const xIp = msg.readUInt32BE(offset + 4) ^ 0x2112a442;
          const ip = `${(xIp >>> 24) & 255}.${(xIp >>> 16) & 255}.${(xIp >>> 8) & 255}.${xIp & 255}`;
          cleanup();
          resolve({ ip, port: xPort });
          return;
        }
        offset += attrLen + ((4 - (attrLen % 4)) % 4);
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      sock.off("message", onMsg);
    };

    const timer = setTimeout(() => {
      cleanup();
      resolve(null);
    }, 1800);

    sock.on("message", onMsg);
    sock.send(req, stunPort, stunHost, () => {});
  });
}

/**
 * HOST SIDE TUNNEL:
 * Receives encrypted UE3 UDP datagrams from remote friends (via direct UDP hole-punching OR encrypted relay)
 * and forwards each friend through their OWN DEDICATED ephemeral local UDP socket (127.0.0.1:0 -> 127.0.0.1:rlPort).
 * This guarantees Unreal Engine 3 never collides multiple human players (up to 6 humans in 3v3)!
 */
export class HostUdpTunnel {
  private readonly externalSock: dgram.Socket;
  private readonly sessionKey: Buffer;
  private readonly rlTargetPort: number;
  private readonly allowedPeerIds: Set<string> | null;
  private readonly onRelayOut?: (peerId: string, frameB64: string) => void;
  private readonly onRelayOutRaw?: (peerId: string, frameBuf: Buffer) => boolean | void;
  private readonly peers = new Map<
    string,
    {
      localSock: dgram.Socket;
      localPort: number;
      listening: boolean;
      pendingOutbound: Buffer[];
      remoteIp: string | null;
      remotePort: number | null;
      mode: "direct_p2p" | "relayed";
      packetsForwarded: number;
      lastSeenMs: number;
      lastDirectRxMs: number;
      recentPacketTimes: number[];
    }
  >();
  private externalPort = 0;
  private publicEndpoint: string | null = null;
  private closed = false;

  constructor(options: {
    sessionKey: Buffer;
    rlTargetPort?: number;
    allowedPeerIds?: string[];
    onRelayOut?: (peerId: string, frameB64: string) => void;
    onRelayOutRaw?: (peerId: string, frameBuf: Buffer) => boolean | void;
  }) {
    this.sessionKey = options.sessionKey;
    this.rlTargetPort = options.rlTargetPort ?? 7777;
    this.allowedPeerIds =
      options.allowedPeerIds !== undefined ? new Set(options.allowedPeerIds) : null;
    this.onRelayOut = options.onRelayOut;
    this.onRelayOutRaw = options.onRelayOutRaw;
    this.externalSock = dgram.createSocket("udp4");
  }

  private emitRelayOut(peerId: string, outFrame: Buffer) {
    if (this.onRelayOutRaw && this.onRelayOutRaw(peerId, outFrame) === true) {
      return;
    }
    this.onRelayOut?.(peerId, outFrame.toString("base64"));
  }

  async start(
    bindPort = 0
  ): Promise<{ localPort: number; publicEndpoint: string | null; localLanEndpoint: string | null }> {
    await new Promise<void>((resolve, reject) => {
      this.externalSock.once("error", reject);
      this.externalSock.bind(bindPort, "0.0.0.0", () => {
        this.externalSock.off("error", reject);
        try {
          this.externalSock.setRecvBufferSize(2 * 1024 * 1024);
          this.externalSock.setSendBufferSize(2 * 1024 * 1024);
        } catch {
          // OS may cap UDP buffer sizes
        }
        resolve();
      });
    });
    // Permanent error handler prevents Windows WSAECONNRESET (ICMP Port Unreachable) from crashing daemon!
    this.externalSock.on("error", () => {});

    this.externalPort = this.externalSock.address().port;
    const stun =
      (await discoverStunPublicEndpoint(this.externalSock, "stun.cloudflare.com", 3478).catch(() => null)) ||
      (await discoverStunPublicEndpoint(this.externalSock, "stun.l.google.com", 19302).catch(() => null)) ||
      (await discoverStunPublicEndpoint(this.externalSock, "stun.stunprotocol.org", 3478).catch(() => null));
    this.publicEndpoint = stun ? `${stun.ip}:${stun.port}` : null;
    const lanIp = getLocalLanIpv4();
    const localLanEndpoint = lanIp ? `${lanIp}:${this.externalPort}` : null;

    this.externalSock.on("message", (msg, rinfo) => {
      const decoded = decryptTunnelFrame(this.sessionKey, msg);
      if (!decoded) return;
      if (this.allowedPeerIds && !this.allowedPeerIds.has(decoded.peerId)) return;
      this.handleInboundFrame(decoded.peerId, decoded.magic, decoded.payload, rinfo.address, rinfo.port);
    });

    return { localPort: this.externalPort, publicEndpoint: this.publicEndpoint, localLanEndpoint };
  }

  /**
   * Injects an encrypted frame arriving over the direct zero-copy binary relay WebSocket.
   */
  ingestRelayBuffer(raw: Buffer): void {
    if (this.closed || !raw || raw.length === 0) return;
    const decoded = decryptTunnelFrame(this.sessionKey, raw);
    if (!decoded) return;
    if (this.allowedPeerIds && !this.allowedPeerIds.has(decoded.peerId)) return;
    this.handleInboundFrame(decoded.peerId, decoded.magic, decoded.payload, null, null);
  }

  /**
   * Injects an encrypted frame arriving over the legacy Base64 signaling relay fallback.
   */
  ingestRelayFrame(frameB64: string): void {
    this.ingestRelayBuffer(Buffer.from(frameB64, "base64"));
  }

  /**
   * Dynamically authorizes a verified friend peer (e.g., live mid-match spectator) on this active tunnel.
   */
  allowPeer(peerId: string): void {
    const clean = String(peerId || "").trim();
    if (!clean) return;
    if (this.allowedPeerIds) {
      this.allowedPeerIds.add(clean);
    }
  }

  getConnectionInfo(): {
    localPort: number;
    publicEndpoint: string | null;
    localLanEndpoint: string | null;
    sessionKeyB64: string;
  } {
    const lanIp = getLocalLanIpv4();
    return {
      localPort: this.externalPort,
      publicEndpoint: this.publicEndpoint,
      localLanEndpoint: lanIp && this.externalPort > 0 ? `${lanIp}:${this.externalPort}` : null,
      sessionKeyB64: this.sessionKey.toString("base64"),
    };
  }

  /**
   * Sends simultaneous NAT hole-punching packets toward a verified squad peer's STUN endpoint.
   */
  punchPeer(peerId: string, remoteIp: string, remotePort: number): boolean {
    if (this.allowedPeerIds && !this.allowedPeerIds.has(peerId)) {
      return false;
    }
    const frame = encryptTunnelFrame(this.sessionKey, PACKET_MAGIC_PUNCH, peerId, Buffer.from("PUNCH"));
    for (let i = 0; i < 10; i++) {
      setTimeout(() => {
        if (this.closed) return;
        try {
          this.externalSock.send(frame, remotePort, remoteIp);
        } catch {
          // ignore
        }
      }, i * 150);
    }
    return true;
  }

  private getOrCreatePeerSocket(peerId: string) {
    let peer = this.peers.get(peerId);
    if (peer) return peer;

    const localSock = dgram.createSocket("udp4");
    localSock.on("error", () => {});

    const record = {
      localSock,
      localPort: 0,
      listening: false,
      pendingOutbound: [] as Buffer[],
      remoteIp: null as string | null,
      remotePort: null as number | null,
      mode: "relayed" as "direct_p2p" | "relayed",
      packetsForwarded: 0,
      lastSeenMs: Date.now(),
      lastDirectRxMs: 0,
      recentPacketTimes: [] as number[],
    };

    localSock.once("listening", () => {
      record.listening = true;
      try {
        record.localPort = localSock.address().port;
        localSock.setRecvBufferSize(2 * 1024 * 1024);
        localSock.setSendBufferSize(2 * 1024 * 1024);
      } catch {
        // ignore
      }
      // Flush any UE3 handshake packets that arrived while bind() was completing
      const queued = record.pendingOutbound.splice(0, record.pendingOutbound.length);
      for (const pkt of queued) {
        if (this.closed) break;
        try {
          localSock.send(pkt, this.rlTargetPort, "127.0.0.1");
        } catch {
          // ignore
        }
      }
    });
    localSock.bind(0, "127.0.0.1");

    // Replies from local RocketLeague.exe (UDP 7777) -> back to THIS specific friend only
    localSock.on("message", (rlPayload) => {
      if (this.closed) return;
      const now = Date.now();
      record.packetsForwarded += 1;
      record.lastSeenMs = now;
      record.recentPacketTimes.push(now);
      if (record.recentPacketTimes.length > 240) {
        record.recentPacketTimes.splice(0, record.recentPacketTimes.length - 240);
      }
      // Direct-P2P stall watchdog: if direct UDP stopped receiving for >5s, fail over seamlessly to binary relay!
      if (record.mode === "direct_p2p" && record.lastDirectRxMs > 0 && now - record.lastDirectRxMs > 5000) {
        record.mode = "relayed";
      }
      const outFrame = encryptTunnelFrame(this.sessionKey, PACKET_MAGIC_DATA, peerId, rlPayload);
      if (record.mode === "direct_p2p" && record.remoteIp && record.remotePort) {
        try {
          this.externalSock.send(outFrame, record.remotePort, record.remoteIp);
        } catch {
          // fall back to relay on send error
          record.mode = "relayed";
          this.emitRelayOut(peerId, outFrame);
        }
      } else {
        this.emitRelayOut(peerId, outFrame);
      }
    });

    this.peers.set(peerId, record);
    return record;
  }

  private handleInboundFrame(
    peerId: string,
    magic: number,
    payload: Buffer,
    srcIp: string | null,
    srcPort: number | null
  ) {
    const peer = this.getOrCreatePeerSocket(peerId);
    const now = Date.now();
    peer.lastSeenMs = now;

    if (srcIp && srcPort) {
      peer.remoteIp = srcIp;
      peer.remotePort = srcPort;
      peer.lastDirectRxMs = now;
      // Switch outbound replies to 0-hop direct UDP once bidirectional UDP is confirmed (PONG or direct DATA)
      if (magic === PACKET_MAGIC_PONG || magic === PACKET_MAGIC_DATA) {
        peer.mode = "direct_p2p";
      }
    } else if (magic === PACKET_MAGIC_DATA) {
      // CRITICAL ZERO-LAG FIX: A late in-flight relayed packet MUST NEVER knock an active direct_p2p peer
      // back onto relayed mode while direct UDP is alive (<5s since last direct packet)!
      if (peer.mode !== "direct_p2p" || peer.lastDirectRxMs === 0 || now - peer.lastDirectRxMs > 5000) {
        peer.mode = "relayed";
      }
    }

    if (magic === PACKET_MAGIC_PUNCH && srcIp && srcPort) {
      const pong = encryptTunnelFrame(this.sessionKey, PACKET_MAGIC_PONG, peerId, payload);
      try {
        this.externalSock.send(pong, srcPort, srcIp);
      } catch {
        // ignore
      }
      return;
    }

    if (magic === PACKET_MAGIC_PONG) {
      return;
    }

    if (magic === PACKET_MAGIC_DATA) {
      peer.packetsForwarded += 1;
      peer.recentPacketTimes.push(now);
      if (peer.recentPacketTimes.length > 240) {
        peer.recentPacketTimes.splice(0, peer.recentPacketTimes.length - 240);
      }
      if (!peer.listening) {
        if (peer.pendingOutbound.length < 32) {
          peer.pendingOutbound.push(Buffer.from(payload));
        }
        return;
      }
      try {
        peer.localSock.send(payload, this.rlTargetPort, "127.0.0.1");
      } catch {
        // ignore
      }
    }
  }

  getConnectedPeerIds(): string[] {
    const out: string[] = [];
    for (const [peerId, p] of this.peers.entries()) {
      if (p.packetsForwarded >= 2) out.push(peerId);
    }
    return out;
  }

  /**
   * Returns peerIds with sustained active 60Hz UE3 replication traffic WITHIN the sliding `maxAgeMs` window
   * (NEVER fooled by 2 rejected 8-packet InvalidPassword handshakes spaced 15 seconds apart!).
   */
  getActivePeerIds(minPackets = 15, maxAgeMs = 5000): string[] {
    const now = Date.now();
    const cutoff = now - maxAgeMs;
    const out: string[] = [];
    for (const [peerId, p] of this.peers.entries()) {
      // Prune stale timestamps outside the sliding window
      while (p.recentPacketTimes.length > 0 && p.recentPacketTimes[0] < cutoff) {
        p.recentPacketTimes.shift();
      }
      if (p.recentPacketTimes.length >= minPackets && now - p.lastSeenMs <= maxAgeMs) {
        out.push(peerId);
      }
    }
    return out;
  }

  getMetrics(): { externalPort: number; publicEndpoint: string | null; peers: TunnelPeerMetrics[] } {
    return {
      externalPort: this.externalPort,
      publicEndpoint: this.publicEndpoint,
      peers: Array.from(this.peers.entries()).map(([peerId, p]) => ({
        peerId,
        mode: p.mode,
        localSourcePort: p.localPort,
        remoteEndpoint: p.remoteIp && p.remotePort ? `${p.remoteIp}:${p.remotePort}` : null,
        packetsForwarded: p.packetsForwarded,
        lastSeenMs: p.lastSeenMs,
      })),
    };
  }

  close() {
    this.closed = true;
    for (const p of this.peers.values()) {
      try {
        p.localSock.close();
      } catch {
        // ignore
      }
    }
    this.peers.clear();
    try {
      this.externalSock.close();
    } catch {
      // ignore
    }
  }
}

/**
 * CLIENT SIDE TUNNEL:
 * Binds local 127.0.0.1:<localPort> for RocketLeague.exe (`open 127.0.0.1:<localPort>?Lan?Password=`)
 * and forwards encrypted datagrams to the Host over direct UDP (with automatic relay fallback).
 */
export class ClientUdpTunnel {
  private readonly localProxySock: dgram.Socket;
  private readonly externalSock: dgram.Socket;
  private readonly sessionKey: Buffer;
  private readonly peerId: string;
  private readonly onRelayOut?: (frameB64: string) => void;
  private readonly onRelayOutRaw?: (frameBuf: Buffer) => boolean | void;
  private hostIp: string | null;
  private hostPort: number | null;
  private hostLanIp: string | null;
  private hostLanPort: number | null;
  private activeHostIp: string | null = null;
  private activeHostPort: number | null = null;
  private rlClientPort: number | null = null;
  private mode: "direct_p2p" | "relayed" = "relayed";
  private rttMs: number | null = null;
  private localPort = 0;
  private lastDirectRxMs = 0;
  private packetsFromHost = 0;
  private packetsToHost = 0;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private closed = false;

  constructor(options: {
    peerId: string;
    sessionKey: Buffer;
    hostIp?: string | null;
    hostPort?: number | null;
    hostLanIp?: string | null;
    hostLanPort?: number | null;
    onRelayOut?: (frameB64: string) => void;
    onRelayOutRaw?: (frameBuf: Buffer) => boolean | void;
  }) {
    this.peerId = options.peerId;
    this.sessionKey = options.sessionKey;
    this.hostIp = options.hostIp ?? null;
    this.hostPort = options.hostPort ?? null;
    this.hostLanIp = options.hostLanIp ?? null;
    this.hostLanPort = options.hostLanPort ?? null;
    this.onRelayOut = options.onRelayOut;
    this.onRelayOutRaw = options.onRelayOutRaw;
    this.localProxySock = dgram.createSocket("udp4");
    this.externalSock = dgram.createSocket("udp4");
  }

  private emitRelayOut(frame: Buffer) {
    if (this.onRelayOutRaw && this.onRelayOutRaw(frame) === true) {
      return;
    }
    this.onRelayOut?.(frame.toString("base64"));
  }

  async start(
    preferredLocalPort = 7777
  ): Promise<{ localPort: number; publicEndpoint: string | null; localLanEndpoint: string | null }> {
    // Bind loopback proxy for local RocketLeague.exe
    await new Promise<void>((resolve, reject) => {
      const tryBind = (port: number) => {
        this.localProxySock.once("error", (err: NodeJS.ErrnoException) => {
          if (err.code === "EADDRINUSE" && port !== 0) {
            tryBind(0);
          } else {
            reject(err);
          }
        });
        this.localProxySock.bind(port, "127.0.0.1", () => resolve());
      };
      tryBind(preferredLocalPort);
    });
    this.localProxySock.on("error", () => {});
    this.localPort = this.localProxySock.address().port;
    try {
      this.localProxySock.setRecvBufferSize(2 * 1024 * 1024);
      this.localProxySock.setSendBufferSize(2 * 1024 * 1024);
    } catch {}

    // Bind external UDP socket for direct hole-punching
    await new Promise<void>((resolve, reject) => {
      this.externalSock.once("error", reject);
      this.externalSock.bind(0, "0.0.0.0", () => {
        this.externalSock.off("error", reject);
        resolve();
      });
    });
    this.externalSock.on("error", () => {});
    try {
      this.externalSock.setRecvBufferSize(2 * 1024 * 1024);
      this.externalSock.setSendBufferSize(2 * 1024 * 1024);
    } catch {}

    const extPort = this.externalSock.address().port;
    const stun =
      (await discoverStunPublicEndpoint(this.externalSock, "stun.cloudflare.com", 3478).catch(() => null)) ||
      (await discoverStunPublicEndpoint(this.externalSock, "stun.l.google.com", 19302).catch(() => null)) ||
      (await discoverStunPublicEndpoint(this.externalSock, "stun.stunprotocol.org", 3478).catch(() => null));
    const publicEndpoint = stun ? `${stun.ip}:${stun.port}` : null;
    const lanIp = getLocalLanIpv4();
    const localLanEndpoint = lanIp ? `${lanIp}:${extPort}` : null;

    // Packets from local RocketLeague.exe -> Host
    this.localProxySock.on("message", (rlPayload, rinfo) => {
      if (this.closed) return;
      this.rlClientPort = rinfo.port;
      this.packetsToHost += 1;
      // Direct-P2P stall watchdog: if direct UDP hasn't delivered any reply for >6s, fall back to relay automatically!
      if (this.mode === "direct_p2p" && this.lastDirectRxMs > 0 && Date.now() - this.lastDirectRxMs > 6000) {
        this.mode = "relayed";
      }
      const frame = encryptTunnelFrame(this.sessionKey, PACKET_MAGIC_DATA, this.peerId, rlPayload);
      const targetIp = this.activeHostIp || this.hostIp;
      const targetPort = this.activeHostPort || this.hostPort;
      if (this.mode === "direct_p2p" && targetIp && targetPort) {
        try {
          this.externalSock.send(frame, targetPort, targetIp);
        } catch {
          this.mode = "relayed";
          this.emitRelayOut(frame);
        }
      } else {
        this.emitRelayOut(frame);
      }
    });

    // Direct UDP replies from Host -> local RocketLeague.exe
    this.externalSock.on("message", (msg, rinfo) => {
      if (this.closed) return;
      const decoded = decryptTunnelFrame(this.sessionKey, msg);
      if (!decoded) return;
      this.lastDirectRxMs = Date.now();
      if (decoded.magic === PACKET_MAGIC_PUNCH) {
        // Host's NAT hole-punch reached us directly! Upgrade to direct P2P and reply PONG immediately.
        this.mode = "direct_p2p";
        this.activeHostIp = rinfo.address;
        this.activeHostPort = rinfo.port;
        const pong = encryptTunnelFrame(this.sessionKey, PACKET_MAGIC_PONG, this.peerId, decoded.payload);
        try {
          this.externalSock.send(pong, rinfo.port, rinfo.address);
        } catch {
          // ignore
        }
        return;
      }
      if (decoded.magic === PACKET_MAGIC_PONG) {
        this.mode = "direct_p2p";
        this.activeHostIp = rinfo.address;
        this.activeHostPort = rinfo.port;
        const sentTs = Number(decoded.payload.toString("utf8"));
        if (Number.isFinite(sentTs) && sentTs > 0) {
          this.rttMs = Math.max(1, Date.now() - sentTs);
        }
        return;
      }
      if (decoded.magic === PACKET_MAGIC_DATA && this.rlClientPort !== null) {
        this.mode = "direct_p2p";
        this.activeHostIp = rinfo.address;
        this.activeHostPort = rinfo.port;
        this.packetsFromHost += 1;
        try {
          this.localProxySock.send(decoded.payload, this.rlClientPort, "127.0.0.1");
        } catch {
          // ignore
        }
      }
    });

    if ((this.hostIp && this.hostPort) || (this.hostLanIp && this.hostLanPort)) {
      this.sendPunch();
      // Keep NAT pinhole probing brisk (1.2s) while relayed so cone-NAT pairs upgrade straight to 0-hop direct_p2p,
      // then throttle down to 3.6s keepalive once direct UDP is locked!
      let tickCount = 0;
      this.keepaliveTimer = setInterval(() => {
        if (this.closed) return;
        tickCount += 1;
        if (this.mode === "direct_p2p" && tickCount % 3 !== 0) return;
        this.sendSingleKeepalive();
      }, 1200);
      this.keepaliveTimer.unref?.();
    }

    return { localPort: this.localPort, publicEndpoint, localLanEndpoint };
  }

  private sendSingleKeepalive() {
    if (this.closed) return;
    const targets: Array<{ ip: string; port: number }> = [];
    if (this.activeHostIp && this.activeHostPort) {
      targets.push({ ip: this.activeHostIp, port: this.activeHostPort });
    } else {
      if (this.hostIp && this.hostPort) targets.push({ ip: this.hostIp, port: this.hostPort });
      if (this.hostLanIp && this.hostLanPort) {
        if (this.hostLanIp !== this.hostIp || this.hostLanPort !== this.hostPort) {
          targets.push({ ip: this.hostLanIp, port: this.hostLanPort });
        }
      }
    }
    if (targets.length === 0) return;
    const stamp = Buffer.from(String(Date.now()), "utf8");
    const frame = encryptTunnelFrame(this.sessionKey, PACKET_MAGIC_PUNCH, this.peerId, stamp);
    for (const t of targets) {
      try {
        this.externalSock.send(frame, t.port, t.ip);
      } catch {
        // ignore
      }
    }
  }

  sendPunch() {
    const targets: Array<{ ip: string; port: number }> = [];
    if (this.hostIp && this.hostPort) targets.push({ ip: this.hostIp, port: this.hostPort });
    if (this.hostLanIp && this.hostLanPort) {
      if (this.hostLanIp !== this.hostIp || this.hostLanPort !== this.hostPort) {
        targets.push({ ip: this.hostLanIp, port: this.hostLanPort });
      }
    }
    if (targets.length === 0) return;
    const stamp = Buffer.from(String(Date.now()), "utf8");
    const frame = encryptTunnelFrame(this.sessionKey, PACKET_MAGIC_PUNCH, this.peerId, stamp);
    for (let i = 0; i < 10; i++) {
      setTimeout(() => {
        if (this.closed) return;
        for (const t of targets) {
          try {
            this.externalSock.send(frame, t.port, t.ip);
          } catch {
            // ignore
          }
        }
      }, i * 150);
    }
  }

  ingestRelayBuffer(raw: Buffer) {
    if (this.closed || !raw || raw.length === 0) return;
    const decoded = decryptTunnelFrame(this.sessionKey, raw);
    if (!decoded || decoded.magic !== PACKET_MAGIC_DATA) return;
    if (this.rlClientPort !== null) {
      this.packetsFromHost += 1;
      try {
        this.localProxySock.send(decoded.payload, this.rlClientPort, "127.0.0.1");
      } catch {
        // ignore
      }
    }
  }

  ingestRelayFrame(frameB64: string) {
    this.ingestRelayBuffer(Buffer.from(frameB64, "base64"));
  }

  getStatus() {
    return {
      localPort: this.localPort,
      mode: this.mode,
      rttMs: this.rttMs,
      packetsFromHost: this.packetsFromHost,
      packetsToHost: this.packetsToHost,
      hostEndpoint: this.hostIp && this.hostPort ? `${this.hostIp}:${this.hostPort}` : null,
    };
  }

  close() {
    this.closed = true;
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
    try {
      this.localProxySock.close();
    } catch {
      // ignore
    }
    try {
      this.externalSock.close();
    } catch {
      // ignore
    }
  }
}

/**
 * Packs a direct zero-copy binary relay frame for Cloudflare `/relay`:
 * Wire format: [1-byte targetIdLen][targetUserId UTF-8][raw AES-256-GCM encrypted tunnel frame]
 */
export function packBinaryRelayFrame(targetUserId: string, encryptedFrame: Buffer): Buffer {
  const idBuf = Buffer.from(String(targetUserId || "").trim().slice(0, 64), "utf8");
  if (idBuf.length === 0 || idBuf.length > 64) {
    throw new Error("Invalid binary relay targetUserId");
  }
  const out = Buffer.allocUnsafe(1 + idBuf.length + encryptedFrame.length);
  out[0] = idBuf.length;
  idBuf.copy(out, 1);
  encryptedFrame.copy(out, 1 + idBuf.length);
  return out;
}

/**
 * Unpacks a direct binary relay frame back into targetUserId + encrypted tunnel bytes.
 */
export function unpackBinaryRelayFrame(
  raw: Buffer | Uint8Array
): { targetUserId: string; payload: Buffer } | null {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  if (buf.length < 4) return null;
  const idLen = buf[0];
  if (idLen < 1 || idLen > 64 || buf.length <= 1 + idLen) return null;
  return {
    targetUserId: buf.subarray(1, 1 + idLen).toString("utf8"),
    payload: buf.subarray(1 + idLen),
  };
}

/**
 * Converts a Kickoff Hub signaling WebSocket URL (e.g. `wss://kickoff-hub.charlofg.workers.dev/ws`)
 * into the dedicated zero-copy binary relay URL (`wss://kickoff-hub.charlofg.workers.dev/relay?userId=...`).
 */
export function buildRelayWsUrl(signalingWsUrl: string, userId: string): string {
  const cleanUser = String(userId || "").trim().slice(0, 64);
  const raw = String(signalingWsUrl || "wss://kickoff-hub.charlofg.workers.dev/ws").trim();
  const parsed = new URL(raw);
  parsed.pathname = "/relay";
  parsed.search = "";
  parsed.searchParams.set("userId", cleanUser);
  return parsed.toString();
}

/**
 * DIRECT DAEMON-TO-CLOUDFLARE ZERO-COPY BINARY RELAY CLIENT:
 * Runs natively inside the Node.js daemon (bypassing Electron Chromium, EventSource SSE,
 * Base64 encoding, JSON serialization, 8ms batch timers, and localhost HTTP POSTs!).
 */
export class DaemonBinaryRelayClient {
  private readonly relayUrl: string;
  private readonly onInboundFrame: (rawEncrypted: Buffer) => void;
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private closed = false;

  constructor(options: {
    signalingWsUrl: string;
    userId: string;
    onInboundFrame: (rawEncrypted: Buffer) => void;
  }) {
    this.relayUrl = buildRelayWsUrl(options.signalingWsUrl, options.userId);
    this.onInboundFrame = options.onInboundFrame;
    this.connect();
  }

  private connect() {
    if (this.closed || typeof globalThis.WebSocket !== "function") return;
    try {
      const ws = new globalThis.WebSocket(this.relayUrl);
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      ws.addEventListener("open", () => {
        if (this.closed || this.ws !== ws) {
          try {
            ws.close();
          } catch {}
          return;
        }
        this.reconnectAttempt = 0;
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (this.ws === ws && ws.readyState === globalThis.WebSocket.OPEN) {
            try {
              ws.send("PING");
            } catch {}
          }
        }, 18_000);
        this.pingTimer.unref?.();
      });

      ws.addEventListener("message", (ev: MessageEvent) => {
        if (this.closed || this.ws !== ws) return;
        const data = ev.data;
        if (data instanceof ArrayBuffer) {
          this.onInboundFrame(Buffer.from(data));
        } else if (ArrayBuffer.isView(data)) {
          this.onInboundFrame(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
        }
      });

      const scheduleReconnect = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (this.closed) return;
        this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 5);
        const delayMs = Math.min(4000, 400 * this.reconnectAttempt);
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, delayMs);
        this.reconnectTimer.unref?.();
      };

      ws.addEventListener("close", scheduleReconnect);
      ws.addEventListener("error", scheduleReconnect);
    } catch {
      // Fall back transparently to SSE relay if native WebSocket fails
    }
  }

  isOpen(): boolean {
    return Boolean(!this.closed && this.ws && this.ws.readyState === globalThis.WebSocket.OPEN);
  }

  send(targetUserId: string, encryptedFrame: Buffer): boolean {
    if (!this.isOpen() || !this.ws || !targetUserId) return false;
    try {
      const packed = packBinaryRelayFrame(targetUserId, encryptedFrame);
      this.ws.send(packed);
      return true;
    } catch {
      return false;
    }
  }

  close() {
    this.closed = true;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
  }
}
