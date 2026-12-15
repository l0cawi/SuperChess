/**
 * SuperChess 1v1 Link Multiplayer — PeerJS WebRTC DataChannel (zero backend required).
 */

const PEERJS_URL = 'https://esm.sh/peerjs@1.5.4';

let PeerClass = null;

async function loadPeerJs() {
  if (!PeerClass) {
    const mod = await import(PEERJS_URL);
    PeerClass = mod.Peer || mod.default;
  }
  return PeerClass;
}

export function generateRoomId() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let code = 'sc-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function buildInviteUrl(roomId) {
  const url = new URL(window.location.href);
  url.searchParams.set('room', roomId);
  return url.toString();
}

export function getRoomIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('room');
}

export class P2PSession {
  constructor(callbacks) {
    this.cb = callbacks; // { onOpen, onConnected, onMessage, onClose, onError }
    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' (White) | 'guest' (Black)
    this.roomId = null;
  }

  async hostRoom(roomId = generateRoomId()) {
    this.destroy();
    this.role = 'host';
    this.roomId = roomId;
    const Peer = await loadPeerJs();

    this.peer = new Peer(roomId, { debug: 0 });
    this.peer.on('open', (id) => {
      this.cb.onOpen?.(id);
    });
    this.peer.on('connection', (conn) => {
      if (this.conn && this.conn.open) {
        conn.close();
        return;
      }
      this.bindConnection(conn);
    });
    this.peer.on('error', (err) => {
      this.cb.onError?.(err?.message || 'Connection error');
    });
  }

  async joinRoom(roomId) {
    this.destroy();
    this.role = 'guest';
    this.roomId = roomId;
    const Peer = await loadPeerJs();

    this.peer = new Peer(undefined, { debug: 0 });
    this.peer.on('open', () => {
      const conn = this.peer.connect(roomId, { reliable: true });
      this.bindConnection(conn);
    });
    this.peer.on('error', (err) => {
      this.cb.onError?.(err?.message || 'Could not join room');
    });
  }

  bindConnection(conn) {
    this.conn = conn;
    conn.on('open', () => {
      this.cb.onConnected?.();
    });
    conn.on('data', (data) => {
      this.cb.onMessage?.(data);
    });
    conn.on('close', () => {
      this.cb.onClose?.();
    });
    conn.on('error', (err) => {
      this.cb.onError?.(err?.message || 'Peer channel error');
    });
  }

  send(payload) {
    if (this.conn && this.conn.open) {
      this.conn.send(payload);
    }
  }

  destroy() {
    try {
      this.conn?.close();
    } catch {}
    try {
      this.peer?.destroy();
    } catch {}
    this.conn = null;
    this.peer = null;
  }
}
