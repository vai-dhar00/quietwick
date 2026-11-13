// Friend study rooms.
//
// Real presence between real browsers, with no server of ours and no account:
// peers find each other through public signalling relays (Trystero) and then
// talk directly over encrypted WebRTC data channels.
//
// Access control: an invite carries a room code *and* a random 96-bit key. The
// key is used as the room password, which encrypts the connection handshake,
// so knowing or guessing the short code alone does not let anyone in.
//
// Privacy: the only thing that ever leaves this browser is the presence card
// below — display name, avatar look, a status word and (optionally) minutes.
// Task names, notes, intentions and history are never sent, and everything
// received is validated and clamped before it is shown.

import { HAIR_COLORS, ITEM_BY_ID, OUTFIT_COLORS, SKIN_TONES } from '../core/catalog';
import type { AvatarConfig } from '../core/types';
import { sanitizeText } from '../core/util';

export type PresenceStatus = 'focusing' | 'break' | 'idle' | 'paused' | 'away';

export interface PresenceCard {
  v: 1;
  name: string;
  avatar: AvatarConfig;
  status: PresenceStatus;
  /** Minutes focused so far in the current session; omitted when sharing is off. */
  minutes?: number;
  env?: string;
}

export interface Peer {
  id: string;
  card: PresenceCard;
  lastSeen: number;
  emote?: { text: string; at: number };
}

export interface RoomState {
  status: 'idle' | 'connecting' | 'open' | 'error';
  code: string;
  key: string;
  peers: Peer[];
  error?: string;
  since?: number;
}

export const EMOTES = ['👋', '🎉', '💪', '☕', '🌟', '🫶'];
export const MAX_ROOM = 6;
const APP_ID = 'quietwick-study-rooms-v1';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomString(len: number, alphabet: string): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export function newInvite(): { code: string; key: string } {
  return { code: randomString(6, CODE_ALPHABET), key: randomString(20, CODE_ALPHABET + 'abcdefghijkmnpqrstuvwxyz') };
}

export function inviteLink(code: string, key: string): string {
  return `${location.origin}${location.pathname}#room=${code}.${key}`;
}

/** Accepts a full invite link, a "CODE.KEY" pair, or the two pasted with a space. */
export function parseInvite(input: string): { code: string; key: string } | null {
  const s = input.trim();
  const m = s.match(/(?:#room=|^)\s*([A-Za-z0-9]{6})[.\s:/-]+([A-Za-z0-9]{12,40})\s*$/);
  if (!m) return null;
  return { code: m[1].toUpperCase(), key: m[2] };
}

const STATUSES: PresenceStatus[] = ['focusing', 'break', 'idle', 'paused', 'away'];

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function itemOf(v: unknown, cat: string, fallback: string): string {
  return typeof v === 'string' && ITEM_BY_ID[v]?.cat === cat ? v : fallback;
}

/** Validate an untrusted presence card from the network. Returns null if unusable. */
export function sanitizeCard(raw: unknown): PresenceCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return null;
  const a = (r.avatar && typeof r.avatar === 'object' ? r.avatar : {}) as Record<string, unknown>;
  const minutes = typeof r.minutes === 'number' && Number.isFinite(r.minutes) ? Math.max(0, Math.min(600, Math.round(r.minutes))) : undefined;
  return {
    v: 1,
    name: sanitizeText(r.name, 20).replace(/[<>]/g, '') || 'Friend',
    avatar: {
      skin: pick(a.skin, SKIN_TONES, SKIN_TONES[1]),
      hair: itemOf(a.hair, 'hair', 'hair-soft'),
      hairColor: pick(a.hairColor, HAIR_COLORS, HAIR_COLORS[1]),
      outfit: itemOf(a.outfit, 'outfit', 'outfit-sweater'),
      outfitColor: pick(a.outfitColor, OUTFIT_COLORS, OUTFIT_COLORS[0]),
      hat: itemOf(a.hat, 'hat', 'hat-none'),
      glasses: itemOf(a.glasses, 'glasses', 'glasses-none'),
    },
    status: pick(r.status, STATUSES, 'idle'),
    minutes,
    env: typeof r.env === 'string' ? sanitizeText(r.env, 16) : undefined,
  };
}

type Listener = (s: RoomState) => void;

interface TrysteroRoom {
  leave: () => Promise<void>;
  onPeerJoin: (fn: (c: { peerId: string }) => unknown) => unknown;
  onPeerLeave: (fn: (c: { peerId: string }) => unknown) => unknown;
  makeAction: <T>(ns: string) => { send: (d: T, o?: { target?: string | string[] | null }) => Promise<void>; onMessage: (fn: (d: T, c: { peerId: string }) => unknown) => unknown };
}

export class StudyRoom {
  state: RoomState = { status: 'idle', code: '', key: '', peers: [] };
  private listeners = new Set<Listener>();
  private room: TrysteroRoom | null = null;
  private sendCard: ((c: PresenceCard, target?: string) => void) | null = null;
  private sendEmoteAction: ((e: string) => void) | null = null;
  private card: PresenceCard | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;
  private lastEmote = 0;
  private emoteLog = new Map<string, number[]>();
  private token = 0;

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  snapshot = () => this.state;

  private set(patch: Partial<RoomState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  async join(code: string, key: string, card: PresenceCard) {
    await this.leave();
    const token = ++this.token;
    this.card = card;
    this.set({ status: 'connecting', code, key, peers: [], error: undefined });
    if (typeof RTCPeerConnection === 'undefined') {
      this.set({ status: 'error', error: 'This browser does not support peer-to-peer connections (WebRTC).' });
      return;
    }
    try {
      const { joinRoom } = await import('trystero');
      if (token !== this.token) return;
      const room = joinRoom({ appId: APP_ID, password: key, maxUsers: MAX_ROOM } as never, code) as unknown as TrysteroRoom;
      this.room = room;
      const presence = room.makeAction<PresenceCard>('presence');
      const emote = room.makeAction<{ e: string }>('emote');
      this.sendCard = (c, target) => void presence.send(c, target ? { target } : undefined).catch(() => {});
      this.sendEmoteAction = (e) => void emote.send({ e }).catch(() => {});

      room.onPeerJoin(({ peerId }) => {
        // Introduce ourselves to the newcomer straight away.
        if (this.card) this.sendCard?.(this.card, peerId);
      });
      room.onPeerLeave(({ peerId }) => {
        this.set({ peers: this.state.peers.filter((p) => p.id !== peerId) });
      });
      presence.onMessage((data, { peerId }) => {
        const clean = sanitizeCard(data);
        if (!clean) return;
        const now = Date.now();
        const others = this.state.peers.filter((p) => p.id !== peerId);
        const prev = this.state.peers.find((p) => p.id === peerId);
        if (!prev && others.length >= MAX_ROOM - 1) return;
        this.set({ peers: [...others, { id: peerId, card: clean, lastSeen: now, emote: prev?.emote }].sort((a, b) => a.id.localeCompare(b.id)) });
      });
      emote.onMessage((data, { peerId }) => {
        const e = (data as { e?: unknown })?.e;
        if (typeof e !== 'string' || !EMOTES.includes(e)) return;
        // Per-peer rate limit: at most 5 emotes in any 10 seconds.
        const now = Date.now();
        const log = (this.emoteLog.get(peerId) ?? []).filter((t) => now - t < 10_000);
        if (log.length >= 5) return;
        log.push(now);
        this.emoteLog.set(peerId, log);
        this.set({ peers: this.state.peers.map((p) => (p.id === peerId ? { ...p, emote: { text: e, at: now } } : p)) });
      });

      this.beat = setInterval(() => {
        if (this.card) this.sendCard?.(this.card);
        // Anyone we have not heard from in a while is shown as away, then dropped.
        const now = Date.now();
        let changed = false;
        const peers = this.state.peers
          .filter((p) => {
            const keep = now - p.lastSeen < 90_000;
            if (!keep) changed = true;
            return keep;
          })
          .map((p) => {
            if (now - p.lastSeen > 30_000 && p.card.status !== 'away') {
              changed = true;
              return { ...p, card: { ...p.card, status: 'away' as const } };
            }
            return p;
          });
        if (changed) this.set({ peers });
      }, 10_000);

      this.set({ status: 'open', since: Date.now() });
      this.sendCard(card);
    } catch (err) {
      if (token !== this.token) return;
      console.warn('[Quietwick] room error', err);
      this.set({ status: 'error', error: 'Could not reach the signalling relays. Check your connection and try again.' });
    }
  }

  /** Update what others see. Sends only when something actually changed. */
  setPresence(card: PresenceCard) {
    const same = this.card && JSON.stringify(this.card) === JSON.stringify(card);
    this.card = card;
    if (!same && this.state.status === 'open') this.sendCard?.(card);
  }

  /** Returns false when rate-limited. */
  emote(e: string): boolean {
    if (!EMOTES.includes(e) || this.state.status !== 'open') return false;
    const now = Date.now();
    if (now - this.lastEmote < 1500) return false;
    this.lastEmote = now;
    this.sendEmoteAction?.(e);
    return true;
  }

  async leave() {
    this.token++;
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    const r = this.room;
    this.room = null;
    this.sendCard = null;
    this.sendEmoteAction = null;
    this.emoteLog.clear();
    if (this.state.status !== 'idle') this.set({ status: 'idle', peers: [], code: '', key: '', error: undefined });
    if (r) {
      try {
        await r.leave();
      } catch {
        /* already gone */
      }
    }
  }
}

export const studyRoom = new StudyRoom();
