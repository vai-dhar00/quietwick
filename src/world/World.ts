// The 3D world: renderer, camera, picking and the frame loop. It is deliberately
// independent of React and of the focus engine — the UI hands it a plain
// description of what should be visible, and a WebGL failure here can never
// touch a running session.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SlotId } from '../core/catalog';
import { NavGrid, type P } from '../core/nav';
import { ITEM_USE, interactables, navSpec, petSpots, type Interactable } from '../core/roomplan';
import type { PetMemory } from '../core/types';
import { PetCtl } from './petActor';
import { PlayerCtl } from './actors';
import { ResidentCtl } from './resident';
import type { AvatarConfig, EnvId, WorkKind } from '../core/types';
import { Avatar, Companion, buildChair, type Pose } from './avatar';
import { buildDecor, type DecorObj } from './decor';
import { at, cyl, disposeKit, mat } from './kit';
import { ANCHORS, ROOM, Room, type GrowthItem, type RoomInfo, type TimeOfDay } from './room';

export interface GuestView {
  id: string;
  name: string;
  avatar: AvatarConfig;
  status: 'focusing' | 'break' | 'idle' | 'away' | 'paused';
  label: string;
  emote?: { text: string; at: number };
  simulated?: boolean;
}

export interface WorldState {
  env: EnvId;
  theme: string;
  quality: 'high' | 'balanced' | 'low';
  timeOfDay: TimeOfDay;
  reducedMotion: boolean;
  avatar: AvatarConfig;
  companion: string;
  companionAcc: string;
  slots: Record<string, string>;
  lampOn: boolean;
  pose: Pose;
  kind: WorkKind;
  progress: number | null;
  focusMinutes: number;
  info: RoomInfo;
  growth: GrowthItem[];
  guests: GuestView[];
  calm: boolean;
  hotspots: boolean;
  calmVisuals: boolean;
  /** "Enough for today": lamp out, avatar leaning back, companion asleep. */
  resting: boolean;
  /** A focus phase is under way: the avatar belongs at the desk and the room keeps quiet. */
  locked: boolean;
  floorLampOn: boolean;
  /** The librarian: what the clock says she is doing, how far her project has come. Null outside the library. */
  resident: { activity: string; stage: number; talking: boolean } | null;
  /** The wall's painted stars stay faintly visible once their story is known. */
  remembered: boolean;
  pet: PetMemory;
  hour: number;
  /** The record player is turning. */
  recordOn: boolean;
  selfEmote?: { text: string; at: number };
}

export type CameraPreset = 'overview' | 'desk' | 'closeup' | 'window' | 'nook';
export interface CameraPose {
  pos: [number, number, number];
  target: [number, number, number];
}

const PRESETS: Record<CameraPreset, CameraPose> = {
  overview: { pos: [11.4, 8.8, 14.2], target: [0, 1.0, -0.3] },
  desk: { pos: [5.0, 3.9, 6.6], target: [0.3, 1.15, -0.2] },
  closeup: { pos: [2.5, 2.25, 3.3], target: [0.4, 1.38, -0.2] },
  window: { pos: [3.2, 3.3, 5.2], target: [-1.6, 2.2, -4] },
  nook: { pos: [12.6, 5.0, 6.6], target: [6.6, 1.1, -1.7] },
};

export interface WorldEvents {
  onPick?: (action: string) => void;
  onCamera?: (pose: CameraPose) => void;
  onLost?: (reason: string) => void;
  onSecret?: (id: string) => void;
  /** Something usable was clicked ('menu'), or the avatar got there and did `action`. */
  onUse?: (id: string, action: string, at?: { x: number; y: number }) => void;
  /** The companion settled somewhere, looked over new furniture, or was patted. */
  onPet?: (e: { settle?: string; known?: string; pat?: string }) => void;
}

export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private room: Room | null = null;
  private avatar: Avatar | null = null;
  private avatarG = new THREE.Group();
  private companion: Companion | null = null;
  private decor = new Map<string, { id: string; obj: DecorObj }>();
  private guestG = new THREE.Group();
  private guests = new Map<string, { avatar: Avatar; view: GuestView; seat: number; key: string }>();
  private raycaster = new THREE.Raycaster();
  private state: WorldState | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private t = 0;
  private disposed = false;
  private flight: { from: CameraPose; to: CameraPose; t: number } | null = null;
  private down: { x: number; y: number } | null = null;
  private labelLayer: HTMLDivElement;
  private tip: HTMLDivElement;
  private labels = new Map<string, HTMLElement>();
  private hotspots: { el: HTMLButtonElement; obj: THREE.Object3D; off: number }[] = [];
  private viewShift = 0;
  private companionClicks = 0;
  private resizeObs: ResizeObserver;
  private container: HTMLElement;
  private nav: NavGrid | null = null;
  private things: Interactable[] = [];
  private player = new PlayerCtl((id, action) => this.ev.onUse?.(id, action));
  private lastPointer = { x: 0, y: 0 };
  private resident: ResidentCtl | null = null;
  private pet = new PetCtl({ onSettle: (id) => this.ev.onPet?.({ settle: id }), onKnown: (key) => this.ev.onPet?.({ known: key }) });

  constructor(container: HTMLElement, private ev: WorldEvents = {}) {
    this.container = container;
    const canvas = document.createElement('canvas');
    canvas.className = 'world-canvas';
    canvas.setAttribute('aria-label', 'Your study room. Use the buttons over the room or the dock below to open tools.');
    container.appendChild(canvas);
    // Throws when WebGL is unavailable; the caller shows the non-3D fallback.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 200);
    this.camera.position.set(...PRESETS.overview.pos);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(...PRESETS.overview.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 26;
    this.controls.minAzimuthAngle = -0.18;
    this.controls.maxAzimuthAngle = 1.32;
    this.controls.minPolarAngle = 0.5;
    this.controls.maxPolarAngle = 1.43;
    this.controls.zoomSpeed = 0.7;
    this.controls.rotateSpeed = 0.55;
    this.controls.panSpeed = 0.6;
    this.controls.addEventListener('start', () => (this.flight = null));
    this.controls.addEventListener('end', () => this.emitCamera());
    this.controls.addEventListener('change', () => {
      // Keep the look-at point inside the room so panning cannot lose the scene.
      const tg = this.controls.target;
      tg.x = Math.min(this.state?.env === 'library' ? 7.4 : 4, Math.max(-4, tg.x));
      tg.y = Math.min(3.6, Math.max(0.3, tg.y));
      tg.z = Math.min(3, Math.max(-4, tg.z));
    });

    this.scene.add(this.avatarG, this.guestG);

    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'world-labels';
    container.appendChild(this.labelLayer);
    this.tip = document.createElement('div');
    this.tip.className = 'world-tip';
    this.tip.setAttribute('role', 'tooltip');
    container.appendChild(this.tip);

    canvas.addEventListener('pointerdown', (e) => (this.down = { x: e.clientX, y: e.clientY }));
    canvas.addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
      const hit = this.pick(e.clientX, e.clientY);
      const r = container.getBoundingClientRect();
      this.lastPointer = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (hit?.action === 'walk') {
        if (hit.point && !this.state?.locked) this.player.walkTo({ x: hit.point.x, z: hit.point.z });
      } else if (hit) this.activate(hit.action);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.down || e.pointerType === 'touch') return;
      const hit = this.pick(e.clientX, e.clientY);
      canvas.style.cursor = hit && hit.action !== 'walk' ? 'pointer' : 'grab';
      if (hit && hit.action !== 'walk') {
        const r = container.getBoundingClientRect();
        this.tip.textContent = hit.label;
        this.tip.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 16}px)`;
        this.tip.classList.add('show');
      } else this.tip.classList.remove('show');
    });
    canvas.addEventListener('pointerleave', () => this.tip.classList.remove('show'));
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAnimationFrame(this.raf);
      this.ev.onLost?.('The graphics context was lost.');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.last = 0;
      this.loop(performance.now());
    });

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------- state

  apply(next: WorldState) {
    const prev = this.state;
    this.state = next;

    const rebuild = !prev || prev.env !== next.env || prev.theme !== next.theme || prev.quality !== next.quality;
    if (rebuild) {
      this.buildRoom(next);
      this.applyQuality(next.quality);
    }
    if (rebuild || prev!.timeOfDay !== next.timeOfDay) this.room!.setTime(next.timeOfDay);
    if (rebuild || prev!.lampOn !== next.lampOn || prev!.resting !== next.resting) this.room!.setLamp(next.lampOn && !next.resting);
    if (rebuild || prev!.calmVisuals !== next.calmVisuals) this.room!.setCalm(next.calmVisuals);
    if (rebuild || prev!.remembered !== next.remembered) this.room!.setRemembered(next.remembered);
    if (rebuild) {
      this.resident?.dispose();
      this.resident = null;
      if (next.env === 'library') {
        this.resident = new ResidentCtl();
        this.scene.add(this.resident.root);
      }
    }
    if (rebuild || prev!.info !== next.info) this.room!.setInfo(next.info);
    if (rebuild || prev!.growth !== next.growth) this.room!.setGrowth(next.growth);
    this.room!.setClock(next.progress);

    if (!prev || JSON.stringify(prev.avatar) !== JSON.stringify(next.avatar)) {
      if (!this.avatar) {
        this.avatar = new Avatar(next.avatar);
        const chair = buildChair();
        chair.userData.action = 'use:deskchair';
        chair.userData.label = 'Your desk';
        // The chair and the work on the desk stay put; the avatar itself is free to walk off.
        this.avatarG.add(chair, this.avatar.prop);
        this.avatarG.position.copy(ANCHORS.avatar);
        this.scene.add(this.avatar.root);
        this.player.attach(this.avatar);
      } else this.avatar.setConfig(next.avatar);
    }
    this.avatar!.setPose(next.resting ? 'rest' : next.pose);
    this.avatar!.setKind(next.kind);
    if (rebuild || JSON.stringify(prev!.slots) !== JSON.stringify(next.slots) || prev!.guests.length !== next.guests.length) this.replan(next, rebuild && !!prev && prev.env !== next.env);
    // Studying happens at the desk. Anything else is up to you.
    const desk = this.things.find((x) => x.id === 'deskchair');
    if (desk && !this.player.atDesk) {
      if (next.locked && !prev?.locked) this.player.sit(desk, next.reducedMotion || document.hidden);
      else if (next.resting && !prev?.resting && !this.player.seat) this.player.sit(desk, next.reducedMotion);
    }
    if (this.resident && next.resident) {
      if (this.nav && (rebuild || !prev || JSON.stringify(prev.slots) !== JSON.stringify(next.slots))) this.resident.setNav(this.nav);
      // While you are focusing she stays where she is: nobody crosses the room in the corner of your eye.
      const act = next.locked && next.resident.activity === 'rounds' ? 'restore' : next.resident.activity;
      const fresh = rebuild || !prev?.resident;
      if (fresh || !next.locked) this.resident.setActivity(act, fresh || next.reducedMotion || document.hidden);
      this.resident.talk(next.resident.talking, { x: this.player.m.x, z: this.player.m.z });
      this.room!.setNook(next.resident.stage, act === 'out');
    }
    if (prev && next.pose === 'break' && prev.pose !== 'break' && this.player.atDesk && !next.reducedMotion && !document.hidden) this.player.standUp(true);

    if (rebuild || prev!.companion !== next.companion || prev!.companionAcc !== next.companionAcc) {
      if (this.companion) this.scene.remove(this.companion.root);
      this.companion = null;
      if (next.companion && next.companion !== 'comp-none') {
        this.companion = new Companion(next.companion, next.companionAcc);
        this.companion.root.userData.action = 'companion';
        this.companion.root.userData.label = 'Your companion';
        this.scene.add(this.companion.root);
      }
      this.pet.attach(this.companion);
    }

    if (rebuild || JSON.stringify(prev!.slots) !== JSON.stringify(next.slots)) this.applyDecor(next.slots);
    for (const d of this.decor.values()) {
      d.obj.setOn?.(next.floorLampOn && !next.resting);
      d.obj.setPlaying?.(next.recordOn);
    }
    if (rebuild || prev!.guests !== next.guests) this.applyGuests(next.guests);
    if (rebuild || prev!.hotspots !== next.hotspots || JSON.stringify(prev!.slots) !== JSON.stringify(next.slots) || (prev!.resident?.activity === 'out') !== (next.resident?.activity === 'out')) this.buildHotspots(next.hotspots);
    if (next.selfEmote && (!prev || prev.selfEmote?.at !== next.selfEmote.at)) this.showEmote('self', next.selfEmote.text);
  }

  private buildRoom(s: WorldState) {
    if (this.room) {
      this.scene.remove(this.room.root);
      this.room.dispose();
    }
    for (const d of this.decor.values()) this.scene.remove(d.obj.root);
    this.decor.clear();
    this.room = new Room(s.env, s.theme, s.quality);
    const room = this.room;
    room.onSky = () => (this.scene.background = room.skyTex ?? room.bg);
    this.scene.add(room.root);
    this.scene.background = room.bg;
  }

  private applyQuality(q: WorldState['quality']) {
    const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : q === 'balanced' ? 1.5 : 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.resize();
  }

  private applyDecor(slots: Record<string, string>) {
    const want = new Map<string, string>();
    for (const [slot, id] of Object.entries(slots)) if (id) want.set(slot, id);
    for (const [slot, d] of this.decor) {
      if (want.get(slot) !== d.id) {
        this.scene.remove(d.obj.root);
        this.decor.delete(slot);
      }
    }
    for (const [slot, id] of want) {
      if (this.decor.has(slot)) continue;
      const obj = buildDecor(id);
      const anchor = (ANCHORS as unknown as Record<string, THREE.Vector3>)[slot as SlotId];
      if (!obj || !anchor) continue;
      obj.root.position.copy(anchor);
      if (slot === 'wall') obj.root.position.z += 0.01;
      if (slot === 'floorR') obj.root.rotation.y = -0.5;
      if (slot === 'floorL') obj.root.rotation.y = 0.6;
      const use = ITEM_USE[id];
      if (slot === 'rug') obj.root.traverse((o) => (o.userData.floor = true));
      else if (use && use.caps.length) {
        obj.root.userData.action = 'use:slot:' + slot;
        obj.root.userData.label = use.label;
      } else {
        obj.root.userData.action = 'decorate';
        obj.root.userData.label = 'Decorate your sanctuary';
      }
      this.scene.add(obj.root);
      this.decor.set(slot, { id, obj });
    }
  }

  private applyGuests(list: GuestView[]) {
    const seen = new Set<string>();
    const taken = new Set<number>();
    for (const g of this.guests.values()) taken.add(g.seat);
    for (const v of list.slice(0, ANCHORS.guests.length)) {
      seen.add(v.id);
      const key = JSON.stringify(v.avatar);
      let g = this.guests.get(v.id);
      if (g && g.key !== key) {
        g.avatar.setConfig(v.avatar);
        g.key = key;
      }
      if (!g) {
        let seat = 0;
        while (taken.has(seat)) seat++;
        if (seat >= ANCHORS.guests.length) continue;
        taken.add(seat);
        const av = new Avatar(v.avatar, { ghost: !!v.simulated });
        const holder = new THREE.Group();
        holder.name = 'guest:' + v.id;
        holder.add(buildChair('#7a5a48'), av.root, av.prop);
        const table = new THREE.Group();
        table.add(at(cyl(0.5, 0.5, 0.05, mat('#a9805c'), 20), 0, ROOM.deskY - 0.025, 0.62), at(cyl(0.05, 0.08, ROOM.deskY - 0.05, mat('#7a5a48'), 8), 0, (ROOM.deskY - 0.05) / 2, 0.62), at(cyl(0.26, 0.3, 0.04, mat('#7a5a48'), 14), 0, 0.02, 0.62));
        holder.add(table);
        const p = ANCHORS.guests[seat];
        holder.position.copy(p);
        holder.rotation.y = Math.atan2(2 - p.x, 6 - p.z) * 0.7;
        this.guestG.add(holder);
        g = { avatar: av, view: v, seat, key };
        this.guests.set(v.id, g);
        av.wave(this.t);
      }
      const prevEmote = g.view.emote?.at;
      g.view = v;
      g.avatar.setPose(v.status === 'focusing' ? 'focus' : v.status === 'break' ? 'break' : v.status === 'paused' || v.status === 'away' ? 'paused' : 'idle');
      this.setLabel('guest:' + v.id, `<b>${escapeHtml(v.name)}</b><span class="st st-${v.status}${v.simulated ? ' sim' : ''}">${escapeHtml(v.label)}</span>`);
      if (v.emote && v.emote.at !== prevEmote && Date.now() - v.emote.at < 6000) {
        this.showEmote('guest:' + v.id, v.emote.text);
        g.avatar.wave(this.t);
      }
    }
    for (const [id, g] of this.guests) {
      if (seen.has(id)) continue;
      const holder = this.guestG.getObjectByName('guest:' + id);
      if (holder) this.guestG.remove(holder);
      this.guests.delete(id);
      this.labels.get('guest:' + id)?.remove();
      this.labels.delete('guest:' + id);
      void g;
    }
  }

  private setLabel(key: string, html: string) {
    let el = this.labels.get(key);
    if (!el) {
      el = document.createElement('div');
      el.className = 'world-label';
      this.labelLayer.appendChild(el);
      this.labels.set(key, el);
    }
    if (el.dataset.html !== html) {
      el.dataset.html = html;
      el.innerHTML = html;
    }
  }

  private showEmote(key: string, text: string) {
    const el = document.createElement('div');
    el.className = 'world-emote';
    el.textContent = text;
    el.dataset.key = key;
    this.labelLayer.appendChild(el);
    setTimeout(() => el.remove(), 2600);
    if (key === 'self') this.avatar?.wave(this.t);
  }

  private buildHotspots(show: boolean) {
    for (const h of this.hotspots) h.el.remove();
    this.hotspots = [];
    if (!show || !this.room) return;
    const seen = new Set<string>();
    const roots: THREE.Object3D[] = [this.room.root, this.avatarG];
    for (const d of this.decor.values()) if (String(d.obj.root.userData.action ?? '').startsWith('use:')) roots.push(d.obj.root);
    if (this.resident?.present) roots.push(this.resident.root);
    for (const root of roots) root.traverse((o) => {
      const a = o.userData.action as string | undefined;
      if (!a || a.startsWith('secret:') || seen.has(a + o.uuid) || (o as THREE.InstancedMesh).isInstancedMesh) return;
      // one hotspot per action, on the first object found
      if (this.hotspots.some((h) => h.el.dataset.action === a)) return;
      seen.add(a + o.uuid);
      const el = document.createElement('button');
      el.className = 'hotspot';
      el.dataset.action = a;
      el.setAttribute('aria-label', o.userData.label);
      el.innerHTML = `<i></i><span>${escapeHtml(o.userData.label)}</span>`;
      el.addEventListener('click', () => {
        const r = el.getBoundingClientRect();
        const c = this.container.getBoundingClientRect();
        this.lastPointer = { x: r.left - c.left + 13, y: r.top - c.top + 13 };
        this.activate(a);
      });
      this.labelLayer.appendChild(el);
      const box3 = new THREE.Box3().setFromObject(o);
      this.hotspots.push({ el, obj: o, off: (box3.max.y - box3.min.y) * 0.5 + (box3.min.y - o.getWorldPosition(new THREE.Vector3()).y) });
    });
  }

  // ---------------------------------------------------------------- interaction

  private replan(s: WorldState, moved: boolean) {
    const seats: P[] = [];
    for (const g of this.guests.values()) seats.push({ x: ANCHORS.guests[g.seat].x, z: ANCHORS.guests[g.seat].z });
    this.nav = new NavGrid(navSpec(s.env, s.slots, seats));
    this.things = interactables(s.env, s.slots);
    if (moved) this.player.snapHome();
    this.player.plan(this.nav, this.things);
    this.pet.setRoom(this.nav, petSpots(s.env, s.slots), moved);
  }

  /** Walk to something and use it. With `snap`, be there at once (reduced motion). */
  use(id: string, action: string, at?: { approach: P; face: number }) {
    if (this.state?.locked) return;
    if (id === 'nell' && this.resident?.present) at = this.resident.approach();
    this.player.use(id, action, !!this.state?.reducedMotion, at);
  }

  standUp() {
    if (!this.state?.locked) this.player.standUp();
  }

  /** The hands go back to rest: a card was closed, a conversation ended. */
  relax() {
    this.player.relax();
  }

  /** Arrow-key movement, as a direction on screen: x right, z away from the camera. */
  setMove(x: number, z: number) {
    this.player.setKeys(this.state?.locked ? 0 : x, this.state?.locked ? 0 : z);
  }

  playerState() {
    return this.player.state();
  }

  residentState() {
    return this.resident?.state() ?? null;
  }

  private pick(cx: number, cy: number): { action: string; label: string; point?: THREE.Vector3 } | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    for (const h of hits) {
      if ((h.object as THREE.Points).isPoints || (h.object as THREE.LineSegments).isLineSegments) continue;
      let o: THREE.Object3D | null = h.object;
      while (o) {
        if (o.userData.action) return { action: o.userData.action, label: o.userData.label };
        o = o.parent;
      }
      if (h.object.userData.floor) return { action: 'walk', label: '', point: h.point };
      // The first solid thing under the cursor is not interactive: stop, so
      // you cannot click "through" the desk or a wall.
      const m = (h.object as THREE.Mesh).material as THREE.Material;
      if (m && !m.transparent) return null;
    }
    return null;
  }

  private activate(action: string) {
    if (action === 'companion') {
      // It is its own animal: sometimes it wants the fuss, sometimes it has other things on.
      const r = this.companion?.walks ? this.pet.pat() : 'purr';
      if (r === 'purr') {
        if (!this.companion?.walks) this.companion?.hop(this.t);
        this.companionClicks++;
        if (this.companionClicks === 5) this.ev.onSecret?.('companion-pats');
      }
      if (!this.state?.locked) this.showEmote('pet', r === 'purr' ? '♥' : r === 'sleepy' ? 'z z' : '…');
      this.ev.onPet?.({ pat: r });
      return;
    }
    if (action.startsWith('secret:')) return void this.ev.onSecret?.(action.slice(7));
    if (action.startsWith('use:')) return void this.ev.onUse?.(action.slice(4), 'menu', this.lastPointer);
    this.ev.onPick?.(action);
  }

  celebrate() {
    this.avatar?.celebrate(this.t);
    if (this.pet.state().action !== 'nap') this.companion?.hop(this.t);
  }

  petState() {
    return this.pet.state();
  }

  // ---------------------------------------------------------------- camera

  getCamera(): CameraPose {
    return { pos: this.camera.position.toArray() as [number, number, number], target: this.controls.target.toArray() as [number, number, number] };
  }

  setCamera(pose: CameraPose, animate = true) {
    if (!animate || this.state?.reducedMotion) {
      this.camera.position.set(...pose.pos);
      this.controls.target.set(...pose.target);
      this.controls.update();
      this.flight = null;
      return;
    }
    this.flight = { from: this.getCamera(), to: pose, t: 0 };
  }

  preset(name: CameraPreset) {
    // The library is wider than the other rooms: its overview steps back to take in the nook.
    this.setCamera(name === 'overview' && this.state?.env === 'library' ? { pos: [13.4, 9.6, 15.4], target: [1.5, 1.0, -0.5] } : PRESETS[name]);
    setTimeout(() => this.emitCamera(), 1100);
  }

  private emitCamera() {
    this.ev.onCamera?.(this.getCamera());
  }

  /** Shift the picture sideways so an open side panel does not cover the desk. */
  setViewShift(px: number) {
    this.viewShift = px;
    this.resize();
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = Math.min(60, Math.max(32, 32 * Math.pow(1.7 / aspect, 0.75)));
    if (this.viewShift) this.camera.setViewOffset(w, h, this.viewShift, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- loop

  private loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.last) this.last = now;
    const rawDt = (now - this.last) / 1000;
    this.last = now;
    // Frame budget: calmer and cheaper while you are focusing or on low quality.
    const s = this.state;
    // Tests under software rendering may throttle drawing so the page stays responsive; nobody else can.
    const forced = Number((window as unknown as { __qwForce?: Record<string, string> }).__qwForce?.fps) || 0;
    const fps = forced ? forced : !s ? 60 : s.quality === 'low' ? 24 : s.calm ? 30 : s.reducedMotion ? 30 : 60;
    this.acc += rawDt;
    if (this.acc < 1 / fps - 0.002) return;
    const dt = Math.min(this.acc, 0.1);
    this.acc = 0;
    this.t += dt;
    const reduced = !!s?.reducedMotion;

    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / 0.95);
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - Math.pow(-2 * f.t + 2, 3) / 2;
      this.camera.position.set(lerp(f.from.pos[0], f.to.pos[0], e), lerp(f.from.pos[1], f.to.pos[1], e), lerp(f.from.pos[2], f.to.pos[2], e));
      this.controls.target.set(lerp(f.from.target[0], f.to.target[0], e), lerp(f.from.target[1], f.to.target[1], e), lerp(f.from.target[2], f.to.target[2], e));
      if (f.t >= 1) this.flight = null;
    }
    this.controls.update();

    this.sim(dt, reduced);

    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  };

  /** One step of everything that lives in the room. */
  private sim(dt: number, reduced: boolean) {
    const s = this.state;
    this.room?.update(this.t, dt, reduced);
    if (this.avatar) {
      const cd = this.controls.target.clone().sub(this.camera.position);
      this.player.update(this.t, dt, Math.atan2(cd.x, cd.z));
      this.avatar.root.position.set(this.player.m.x, 0, this.player.m.z);
      this.avatar.root.rotation.y = this.player.m.yaw;
    }
    this.avatar?.update(this.t, dt, reduced);
    this.resident?.update(this.t, dt, reduced);
    if (this.companion && s) {
      this.pet.update(this.t, dt, { mem: s.pet, hour: s.hour, locked: s.locked, calm: s.calmVisuals || reduced, resting: s.resting, taken: this.player.seat?.id ?? null, player: { x: this.player.m.x, z: this.player.m.z }, focusMinutes: s.focusMinutes });
      this.companion.root.position.set(this.pet.m.x, this.pet.y, this.pet.m.z);
      this.companion.root.rotation.y = this.pet.m.yaw;
    }
    this.companion?.update(this.t, dt, reduced);
    for (const g of this.guests.values()) g.avatar.update(this.t, dt, reduced);
    const progress = s?.progress ?? 0;
    for (const d of this.decor.values()) d.obj.update?.(this.t, dt, { progress });
  }

  /** Test hook: let the room live for `seconds` without drawing it. */
  advance(seconds: number) {
    const reduced = !!this.state?.reducedMotion;
    for (let left = seconds; left > 0; left -= 0.05) {
      this.t += 0.05;
      this.sim(0.05, reduced);
    }
  }

  private v = new THREE.Vector3();
  private project(p: THREE.Vector3): { x: number; y: number; ok: boolean } {
    this.v.copy(p).project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return { x: (this.v.x * 0.5 + 0.5) * w, y: (-this.v.y * 0.5 + 0.5) * h, ok: this.v.z < 1 && this.v.z > -1 };
  }

  private placeLabels() {
    const wp = new THREE.Vector3();
    for (const [id, g] of this.guests) {
      const el = this.labels.get('guest:' + id);
      const holder = this.guestG.getObjectByName('guest:' + id);
      if (!el || !holder) continue;
      holder.getWorldPosition(wp);
      wp.y += 2.28;
      const s = this.project(wp);
      el.style.transform = `translate(-50%, -100%) translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
      el.style.display = s.ok ? '' : 'none';
      void g;
    }
    for (const el of Array.from(this.labelLayer.querySelectorAll<HTMLElement>('.world-emote'))) {
      const key = el.dataset.key!;
      if (key === 'self') wp.set(this.player.m.x, 0, this.player.m.z);
      else if (key === 'pet') wp.set(this.pet.m.x, this.pet.y - 1.75, this.pet.m.z);
      else {
        const holder = this.guestG.getObjectByName(key);
        if (!holder) continue;
        holder.getWorldPosition(wp);
      }
      wp.y += 2.7;
      const s = this.project(wp);
      el.style.left = s.x.toFixed(1) + 'px';
      el.style.top = s.y.toFixed(1) + 'px';
    }
    for (const h of this.hotspots) {
      h.obj.getWorldPosition(wp);
      wp.y += h.off;
      const s = this.project(wp);
      h.el.style.transform = `translate(-50%, -50%) translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    }
  }

  /** Numbers for the performance readout in Settings. */
  stats() {
    const i = this.renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.controls.dispose();
    this.room?.dispose();
    disposeKit();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelLayer.remove();
    this.tip.remove();
  }
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}
