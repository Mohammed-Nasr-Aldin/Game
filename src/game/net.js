// =====================================================================
//  net.js - peer-to-peer rooms (WebRTC through PeerJS)
//  One player creates a room and gets a code, the friend joins with it.
//  No game server is needed: both browsers talk directly to each other.
// =====================================================================
import Peer from 'peerjs';

const PREFIX = 'sparkfall-coop-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O or 1/I mix-ups

const makeCode = () =>
  Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

// A link wraps one data connection and hides the PeerJS details
function makeLink(role, peer, code) {
  const listeners = new Set();
  const closers = new Set();
  let conn = null;
  let open = false;

  const link = {
    role,
    code,
    get open() { return open; },
    send(message) {
      if (!open || !conn) return;
      try { conn.send(message); } catch { /* the connection is closing */ }
    },
    // Messages from the other player. Returns a function that stops listening.
    listen(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    onClose(fn) {
      closers.add(fn);
      return () => closers.delete(fn);
    },
    close() {
      open = false;
      try { conn?.close(); } catch { /* already closed */ }
      try { peer.destroy(); } catch { /* already destroyed */ }
    },
    attach(c) {
      conn = c;
      const markOpen = () => {
        open = true;
        listeners.forEach((fn) => fn({ t: 'connected' }));
      };
      if (c.open) markOpen(); else c.on('open', markOpen);
      c.on('data', (message) => listeners.forEach((fn) => fn(message)));
      const lost = () => {
        if (conn !== c || !open) return;
        open = false;
        closers.forEach((fn) => fn());
      };
      c.on('close', lost);
      c.on('error', lost);
    },
  };
  return link;
}

// Create a room. Resolves with a link that already has a code to share.
export function hostRoom() {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    let settled = false;

    const tryOpen = () => {
      const code = makeCode();
      const peer = new Peer(PREFIX + code);
      const link = makeLink('host', peer, code);

      peer.on('open', () => {
        settled = true;
        resolve(link);
      });
      peer.on('connection', (c) => {
        // Only one friend per room
        if (link.open) { c.on('open', () => c.close()); return; }
        link.attach(c);
      });
      // The free signaling server may drop us now and then: just reconnect
      peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id' && attempts++ < 5) {
          peer.destroy();
          tryOpen();
        } else if (!settled) {
          settled = true;
          reject(new Error('Could not create a room (' + err.type + ').'));
        }
      });
    };
    tryOpen();
  });
}

// Join a friend's room by code. Resolves once the connection is open.
export function joinRoom(rawCode) {
  const code = rawCode.trim().toUpperCase();
  return new Promise((resolve, reject) => {
    const peer = new Peer();
    const link = makeLink('guest', peer, code);
    let done = false;

    const fail = (message) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { peer.destroy(); } catch { /* ignore */ }
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail('Could not reach the room. Check the code and your connection.'), 15000);

    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      link.attach(conn);
      conn.on('open', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(link);
      });
    });
    peer.on('error', (err) => {
      fail(err.type === 'peer-unavailable' ? 'Room not found. Check the code.' : 'Connection error (' + err.type + ').');
    });
  });
}
