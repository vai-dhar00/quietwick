import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { audio } from './audio/engine';
import { addTask, awardSecret, capsuleReady, finishOnboarding, noteClue, noteDiscovery, rememberRoom, restoreCorner, savePet, setAudio, setAvatar, setPrefs, solveSmallFlame, takeHint } from './core/actions';
import { KEEPSAKES, NELL, NELL_ID } from './core/nell';
import { favourite, settle } from './core/pet';
import { TalkPanel, activityNow, atlasCard, closedCard, deskCard, stageNow } from './ui/Talk';
import { backupDue } from './core/backup';
import { ENVS, ENV_BY_ID, HAIR_COLORS, ITEM_BY_ID, OUTFIT_COLORS, SKIN_TONES } from './core/catalog';
import { levelFromXp, wallet } from './core/economy';
import * as E from './core/engine';
import { getController, type SessionEvent } from './core/session';
import { summarize, validSessions } from './core/stats';
import { useSlices, type Slices } from './core/store';
import type { AvatarConfig } from './core/types';
import { MIN, dayKey, fmtClock, fmtDuration } from './core/util';
import { studyRoom, type PresenceCard } from './social/room';
import { BackupCard, BreakOverCard, Notebook, RewardFx, resumeStudy } from './ui/Extras';
import { FocusHud, FocusPanel, ReviewDialog, SummaryCard } from './ui/Focus';
import { AudioPanel, CapsulesPanel, RoomsPanel, SettingsPanel, useRoom } from './ui/Panels';
import { DISCOVERIES, NotesPanel } from './ui/Notes';
import { ProgressPanel } from './ui/Progress';
import { ObjectMenu, ReadCardView, RoomSheet, actionsFor, bookCard, runInstant, windowCard, type RoomAction } from './ui/Room';
import { interactables, petSpots, type Interactable } from './core/roomplan';
import { SanctuaryPanel } from './ui/Sanctuary';
import { SkyOverlay } from './ui/Sky';
import { TasksPanel } from './ui/Tasks';
import { Icon, Toasts, ui, useUi, type PanelId } from './ui/common';
import { World, webglAvailable, type CameraPreset, type GuestView, type WorldState } from './world/World';
import type { TimeOfDay } from './world/room';

function todFromClock(d: Date): TimeOfDay {
  const h = d.getHours();
  return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night';
}

const AMBIENT: { id: string; avatar: AvatarConfig }[] = [
  { id: 'sim-1', avatar: { skin: SKIN_TONES[2], hair: 'hair-bun', hairColor: HAIR_COLORS[0], outfit: 'outfit-sweater', outfitColor: OUTFIT_COLORS[3], hat: 'hat-none', glasses: 'glasses-none' } },
  { id: 'sim-2', avatar: { skin: SKIN_TONES[4], hair: 'hair-short', hairColor: HAIR_COLORS[1], outfit: 'outfit-tee', outfitColor: OUTFIT_COLORS[2], hat: 'hat-none', glasses: 'glasses-none' } },
];

function notify(title: string, body: string) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return;
    const n = new Notification(title, { body, icon: '/favicon.svg', tag: 'quietwick-session' });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* notifications are best-effort */
  }
}

// ---------------------------------------------------------------- 3D host

class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() {
    return { err: true };
  }
  componentDidCatch(e: unknown) {
    console.error('[Quietwick] UI error', e);
  }
  render() {
    return this.state.err ? this.props.fallback : this.props.children;
  }
}

function StillScene({ reason, env }: { reason: string; env: string }) {
  return (
    <div className={`still ${env}`} role="img" aria-label="A still picture of a desk by a window with a candle.">
      <div className="still-window">
        <i /><i /><i /><i />
      </div>
      <div className="still-desk" />
      <div className="still-candle"><b /></div>
      <p className="still-note">{reason}</p>
    </div>
  );
}

function WorldHost({ state, onReady, onFail, shift }: { state: WorldState; onReady: (w: World | null) => void; onFail: (msg: string) => void; shift: number }) {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (!host.current) return;
    try {
      if (!webglAvailable()) throw new Error('WebGL is not available in this browser.');
      const w = new World(host.current, {
        onPick: (a) => window.dispatchEvent(new CustomEvent('qw-pick', { detail: a })),
        onCamera: (pose) => {
          const cur = stateRef.current;
          window.dispatchEvent(new CustomEvent('qw-camera', { detail: { env: cur.env, pose } }));
        },
        onLost: (r) => onFail(r),
        onSecret: (id) => window.dispatchEvent(new CustomEvent('qw-secret', { detail: id })),
        onUse: (id, action, at) => window.dispatchEvent(new CustomEvent('qw-use', { detail: { id, action, at } })),
        onPet: (e) => window.dispatchEvent(new CustomEvent('qw-pet', { detail: e })),
      });
      world.current = w;
      (window as unknown as { __qwWorld?: World }).__qwWorld = w;
      w.apply(stateRef.current);
      onReady(w);
    } catch (err) {
      console.warn('[Quietwick] 3D unavailable:', err);
      onFail(err instanceof Error ? err.message : '3D could not start.');
    }
    return () => {
      world.current?.dispose();
      world.current = null;
      onReady(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      world.current?.apply(state);
    } catch (err) {
      console.error('[Quietwick] world update failed', err);
      onFail('The 3D room hit an error and was switched off. Your session is unaffected.');
    }
  }, [state, onFail]);

  useEffect(() => {
    world.current?.setViewShift(shift);
  }, [shift]);

  return <div ref={host} className="world-host" />;
}

// ---------------------------------------------------------------- onboarding

function randomLook(): AvatarConfig {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  return { skin: pick(SKIN_TONES), hair: pick(['hair-soft', 'hair-short', 'hair-bun']), hairColor: pick(HAIR_COLORS), outfit: pick(['outfit-sweater', 'outfit-tee']), outfitColor: pick(OUTFIT_COLORS), hat: 'hat-none', glasses: 'glasses-none' };
}

function Onboarding() {
  const [name, setName] = useState('');
  const [task, setTask] = useState('');
  const go = (mode: 'juststart' | 'pomodoro' | null) => {
    if (mode) audio.unlock();
    finishOnboarding(name);
    const t = task.trim() ? addTask({ title: task, questDay: dayKey() }) : null;
    if (mode) getController().start({ mode, taskId: t?.id, projectId: t?.projectId, cycle: 1 });
    else ui.toast('Look around — everything glowing in the room opens something.', { glyph: '✨', ms: 6000 });
  };
  return (
    <div className="onboard" role="dialog" aria-label="Welcome to Quietwick" data-testid="onboarding">
      <div className="brand big">
        <Logo /> <span>Quietwick</span>
      </div>
      <h1>A small world that glows a little brighter every time you focus.</h1>
      <p>This is your desk. Nothing to sign up for — everything is saved in this browser.</p>
      <label className="field">
        <span>What should the room call you? <em>(optional)</em></span>
        <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="Your name" data-testid="onboard-name" />
      </label>
      <div className="row between">
        <span className="hint">That is you at the desk. The wardrobe has more.</span>
        <button className="btn small" onClick={() => setAvatar(randomLook())}>
          Shuffle look
        </button>
      </div>
      <label className="field">
        <span>What are you working on first? <em>(optional)</em></span>
        <input value={task} maxLength={120} onChange={(e) => setTask(e.target.value)} placeholder="e.g. Read chapter 4" data-testid="onboard-task" />
      </label>
      <div className="onboard-actions">
        <button className="btn primary big" onClick={() => go('juststart')} data-testid="onboard-just">
          🌱 Just start — 5 minutes
        </button>
        <span className="hint">After five minutes the clock keeps counting until you stop it. Stopping at five is a complete session.</span>
        <button className="btn big" onClick={() => go('pomodoro')} data-testid="onboard-25">
          Start 25 minutes
        </button>
        <button className="btn ghost" onClick={() => go(null)} data-testid="onboard-look">
          Look around first
        </button>
      </div>
    </div>
  );
}

function WelcomeBack({ s, onClose, onCorner }: { s: Slices; onClose: () => void; onCorner: (() => void) | null }) {
  const ctl = getController();
  const t = s.main.timer;
  const last = s.main.lastSetup;
  const task = last?.taskId ? s.main.tasks.find((x) => x.id === last.taskId && !x.done) : undefined;
  const proj = s.main.projects.find((x) => x.id === (task?.projectId ?? last?.projectId));
  const bookmark = task ? task.next : s.main.bookmark?.text;
  const mode = last?.mode ?? 'pomodoro';
  const custom = mode === 'custom' || mode === 'flexible' ? last?.minutes : undefined;
  const mins = mode === 'stopwatch' ? null : (custom ?? (mode === 'deep' ? t.deepMin : mode === 'sprint' ? t.sprintMin : t.pomodoroMin));
  const name = s.main.prefs.displayName;
  const soundWaiting = !audio.ready && !s.main.audio.muted && Object.values(s.main.audio.layers).some((v) => v > 0.001);
  const start = (m: typeof mode | 'juststart') => {
    audio.unlock();
    const ok = ctl.start({ mode: m, minutes: m === 'juststart' ? undefined : custom, taskId: task?.id, projectId: task?.projectId, kind: last?.kind, cycle: ctl.cycleToday() + 1, roll: t.justStartRoll });
    if (!ok) ui.toast('A session is already running in another tab.', { tone: 'warn' });
    onClose();
  };
  return (
    <div className="onboard welcome" role="dialog" aria-label="Welcome back" data-testid="welcome">
      <button className="icon-btn corner" onClick={onClose} aria-label="Dismiss" data-testid="welcome-close">
        <Icon name="x" />
      </button>
      <div className="kicker">Welcome back{name ? `, ${name}` : ''}</div>
      <h1>{proj ? `Ready to continue your ${proj.name.toLowerCase()}?` : 'Your desk is as you left it.'}</h1>
      {bookmark && (
        <p className="bookmark" data-testid="welcome-bookmark">
          <span className="kicker">Next</span> <span>{bookmark}</span>
        </p>
      )}
      <div className="onboard-actions">
        <button className="btn primary big" onClick={() => start(mode)} data-testid="welcome-start">
          <Icon name="play" fill />
          <span className="clip">
            {task ? `Continue “${task.title}”` : 'Start studying'}
            {mins ? ` · ${mins} min` : ' · stopwatch'}
          </span>
        </button>
        <button className="btn" onClick={() => start('juststart')} data-testid="welcome-just">
          🌱 Just start — 5 minutes{t.justStartRoll ? ', then keep going' : ', then stop'}
        </button>
        <div className="row wrap">
          {onCorner && (
            <button className="btn small" onClick={onCorner} data-testid="welcome-corner">
              🪑 Return to my corner
            </button>
          )}
          <button
            className="btn small ghost"
            onClick={() => {
              onClose();
              ui.open('focus');
            }}
          >
            More options
          </button>
        </div>
      </div>
      <span className="hint">
        Nothing starts until you press a button.{soundWaiting ? ' Your sound mix stays off until you start a session or press the speaker.' : ''}
      </span>
    </div>
  );
}

function RestCard({ todayMs, sessions }: { todayMs: number; sessions: number }) {
  return (
    <div className="rest-card" role="status" data-testid="rest">
      <div className="kicker">Enough for today</div>
      <p>
        {sessions > 0 ? `${fmtDuration(todayMs)} of focus across ${sessions} session${sessions === 1 ? '' : 's'}. ` : ''}
        It is all saved. The room will keep.
      </p>
      <span className="hint">You can close this tab now. Nothing here needs you until you want it.</span>
      <button className="btn small ghost" onClick={() => ui.rest(false)} data-testid="rest-stay">
        Stay a while
      </button>
    </div>
  );
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 6c7 9 12 15 12 23a12 12 0 0 1-24 0c0-8 5-14 12-23z" fill="#f5a94e" />
      <path d="M32 20c3.5 4.5 6 8 6 12a6 6 0 0 1-12 0c0-4 2.5-7.500 6-12z" fill="#fff1c9" />
      <rect x="22" y="44" width="20" height="14" rx="5" fill="#f3e6d2" />
    </svg>
  );
}

// ---------------------------------------------------------------- app

const DOCK: { id: Exclude<PanelId, null>; label: string; icon: string; key: string }[] = [
  { id: 'tasks', label: 'Tasks', icon: 'book', key: 'T' },
  { id: 'progress', label: 'Progress', icon: 'chart', key: 'G' },
  { id: 'sanctuary', label: 'My room', icon: 'home', key: 'B' },
  { id: 'sky', label: 'Sky', icon: 'star', key: 'K' },
  { id: 'rooms', label: 'Friends', icon: 'users', key: 'R' },
  { id: 'audio', label: 'Sound', icon: 'music', key: 'S' },
];

export default function App() {
  const s: Slices = useSlices();
  const u = useUi();
  const room = useRoom();
  const ctl = getController();
  const [now, setNow] = useState(Date.now());
  const [world, setWorld] = useState<World | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [selfEmote, setSelfEmote] = useState<{ text: string; at: number } | undefined>();
  const [presetTask, setPresetTask] = useState<string | undefined>();
  const [audible, setAudible] = useState(false);
  const [welcome, setWelcome] = useState(true);
  const [menu, setMenu] = useState<{ it: Interactable; x: number; y: number } | null>(null);
  /** She has walked over to look at the wall; she goes back when the conversation ends. */
  const [nellAt, setNellAt] = useState<string | null>(null);
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setVw(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // A narrow window is the study-companion view: timer, task and sound, without the 3D room.
  const compact = vw < 560;
  const sysReduced = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);
  const session = s.active.session;
  const p = s.main.prefs;
  const reduced = p.reducedMotion || sysReduced;

  // The app's clock for display only. Truth always comes from timestamps.
  useEffect(() => {
    ctl.attach();
    const id = setInterval(() => setNow(Date.now()), session ? 250 : 20_000);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [!!session, ctl]);

  // Audio follows saved preferences and waits for a first gesture.
  useEffect(() => audio.sync(s.main.audio), [s.main.audio]);
  // Sound never starts from a stray click: only from a sound control or from starting a session.
  useEffect(() => {
    const off = audio.onChange(() => setAudible(audio.audible));
    return () => void off();
  }, []);

  const w = useMemo(() => wallet(s.main, s.history), [s.main, s.history]);
  const lv = levelFromXp(w.xp);
  const today = dayKey(now);
  const sum = useMemo(() => summarize(s.history, now), [s.history, today]);
  const completed = useMemo(() => validSessions(s.history), [s.history]);

  // ---- session events → sound, celebration, notifications, toasts
  const worldRef = useRef<World | null>(null);
  worldRef.current = world;
  useEffect(() => {
    const reward = (coins: number) => coins > 0 && window.dispatchEvent(new CustomEvent('qw-reward', { detail: { coins } }));
    const announce = (e: Extract<SessionEvent, { grants: unknown }>) => {
      for (const g of e.grants) ui.toast(`${g.label}  +${g.coins}`, { tone: 'good', glyph: g.key.startsWith('ach:') ? '🏆' : '◆' });
      if (e.leveledTo) {
        ui.toast(`Level ${e.leveledTo}!`, { tone: 'good', glyph: '✦', ms: 6000 });
        const opened = ENVS.find((x) => x.minLevel === e.leveledTo);
        if (opened) ui.toast(`${opened.name} is now open — see Sanctuary › Places.`, { tone: 'good', glyph: '🗝', ms: 9000, action: { label: 'Show me', run: () => ui.open('sanctuary', 'places') } });
      }
    };
    const off = ctl.on((e) => {
      switch (e.type) {
        case 'completed':
        case 'ended':
          audio.cue('complete');
          worldRef.current?.celebrate();
          if (e.type === 'completed') notify('Session complete', `${fmtDuration(e.record.focusMs)} of focus · +${e.record.coins} coins`);
          reward(e.record.coins + e.grants.reduce((a, g) => a + g.coins, 0));
          announce(e);
          if (e.record.coins > 0 && takeHint('shop')) ui.toast('Coins buy things for your room — lamps, plants, a companion.', { glyph: '🪴', ms: 9000, action: { label: 'See the shop', run: () => ui.open('sanctuary', 'shop') } });
          break;
        case 'grants':
          audio.cue('coin');
          reward(e.grants.reduce((a, g) => a + g.coins, 0));
          announce(e);
          break;
        case 'started':
        case 'breakStarted':
          ui.breakOver(false);
          if (e.type === 'breakStarted') audio.cue('soft');
          break;
        case 'breakOver':
          audio.cue('break');
          notify('Break is over', 'Ready when you are.');
          // A standing notice instead of a passing toast: nothing closes, moves or restarts by itself.
          if (!getController().active) ui.breakOver(true);
          break;
        case 'halfway':
          audio.cue('half');
          break;
        case 'rolling':
          audio.cue('soft');
          ui.toast('Five minutes done — you are rolling. Stop whenever you like.', { tone: 'good', glyph: '🌱', ms: 5000 });
          break;
      }
    });
    return () => void off();
  }, [ctl]);

  // ---- in-world clicks, camera persistence, secrets, emotes
  useEffect(() => {
    const onPick = (e: Event) => {
      const a = (e as CustomEvent<string>).detail;
      const focusing = getController().active?.phase === 'focus';
      if (a === 'lamp') {
        const on = !getStoreMain().prefs.lampOn;
        setPrefs({ lampOn: on });
        if (!on && !focusing && noteDiscovery('wall-stars')) ui.toast(`${DISCOVERIES['wall-stars'].title}. Look at the wall.`, { glyph: '✨', ms: 7000, action: { label: 'Field notes', run: () => ui.open('notes') } });
        return;
      }
      const map: Record<string, [PanelId, string]> = {
        focus: ['focus', ''], tasks: ['tasks', 'tasks'], today: ['tasks', 'today'], audio: ['audio', ''], capsules: ['capsules', ''], wardrobe: ['sanctuary', 'wardrobe'],
        achievements: ['progress', 'achievements'], history: ['progress', 'history'], sky: ['sky', ''], decorate: ['sanctuary', 'decorate'],
      };
      const t = map[a];
      if (!t) return;
      // While focusing the room stays quiet: only the planner and the radio answer.
      if (focusing && !(t[0] === 'tasks' || t[0] === 'audio')) return;
      ui.open(t[0], t[1]);
    };
    const onCam = (e: Event) => {
      const d = (e as CustomEvent<{ env: string; pose: { pos: [number, number, number]; target: [number, number, number] } }>).detail;
      setPrefs({ camera: { ...getStoreMain().prefs.camera, [d.env]: d.pose } });
    };
    const onSecret = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      // Discoveries wait politely: nothing surfaces while you are focusing. Breaks are yours.
      if (getController().active?.phase === 'focus') return;
      if (id === 'companion-pats') {
        if (awardSecret(id, 'Secret · A well-loved companion', 15)) ui.toast('Your companion is delighted. You found a secret.  +15', { tone: 'good', glyph: '💛', ms: 6000 });
        return;
      }
      const d = DISCOVERIES[id];
      if (!d) return;
      noteDiscovery(id);
      ui.toast(d.text, { glyph: '📖', ms: 12000, action: { label: 'Field notes', run: () => ui.open('notes') } });
    };
    const onEmote = (e: Event) => setSelfEmote({ text: (e as CustomEvent<string>).detail, at: Date.now() });
    window.addEventListener('qw-pick', onPick);
    window.addEventListener('qw-camera', onCam);
    window.addEventListener('qw-secret', onSecret);
    window.addEventListener('qw-emote', onEmote);
    return () => {
      window.removeEventListener('qw-pick', onPick);
      window.removeEventListener('qw-camera', onCam);
      window.removeEventListener('qw-secret', onSecret);
      window.removeEventListener('qw-emote', onEmote);
    };
  }, []);

  // Restore each room's saved camera when you arrive in it.
  useEffect(() => {
    if (!world) return;
    const saved = p.camera[p.env];
    if (saved) world.setCamera(saved, false);
    else world.preset('overview');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, p.env]);

  const returnToCorner = () => {
    const c = getStoreMain().corner;
    if (!restoreCorner() || !c) return;
    if (c.camera) worldRef.current?.setCamera(c.camera);
    ui.toast('Back in your corner.', { glyph: '🪑', tone: 'good' });
  };

  // Invite links open the rooms panel with the invite filled in.
  useEffect(() => {
    if (location.hash.includes('room=') && s.main.onboarded) ui.open('rooms');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.main.onboarded]);

  // A capsule that has become ready is announced once per visit.
  const capReady = useMemo(() => s.main.capsules.some((c) => capsuleReady(c, completed.length, today)), [s.main.capsules, completed.length, today]);
  const toldCapsule = useRef(false);
  useEffect(() => {
    if (capReady && !toldCapsule.current && !session) {
      toldCapsule.current = true;
      ui.toast('A time capsule is ready to open.', { glyph: '💌', ms: 9000, action: { label: 'Open the jar', run: () => ui.open('capsules') } });
    }
  }, [capReady, session]);

  // ---- derived view state
  const focusing = !!session && session.phase === 'focus';
  /** Only a focus phase quiets the room. A break belongs to the user. */
  const locked = focusing;
  const onBreak = !!session && session.phase === 'break';
  const elapsed = session ? E.elapsedMs(session, now) : 0;
  const progress = session ? (session.plannedMs > 0 ? Math.min(1, E.rawElapsedMs(session, now) / session.plannedMs) : (elapsed % (60 * MIN)) / (60 * MIN)) : null;
  const pose = !session ? 'idle' : session.status === 'paused' || session.status === 'review' ? 'paused' : session.phase === 'break' ? 'break' : 'focus';
  const focusMin = focusing ? Math.floor(elapsed / MIN) : 0;

  const growth = useMemo(
    () => completed.map((r) => ({ color: s.main.projects.find((x) => x.id === r.projectId)?.color ?? ['#c9a36a', '#9a6b8a', '#6f8fa8', '#8fa37a'][r.startedAt % 4], minutes: r.focusMs / MIN })),
    [completed, s.main.projects],
  );
  const trophies = Object.keys(s.main.achievements).length;
  const sealed = s.main.capsules.filter((c) => !c.openedAt).length;
  const info = useMemo(() => ({ trophies, capsules: sealed, capsuleReady: capReady, audioOn: audible, candlesToday: completed.filter((r) => dayKey(r.endedAt) === today).length, date: new Date() }), [trophies, sealed, capReady, audible, completed, today]);

  const guests: GuestView[] = useMemo(() => {
    const real = room.peers.map<GuestView>((g) => ({
      id: g.id,
      name: g.card.name,
      avatar: g.card.avatar,
      status: g.card.status,
      label: g.card.status === 'focusing' ? (g.card.minutes !== undefined ? `Focusing · ${g.card.minutes} min` : 'Focusing') : g.card.status === 'break' ? 'On a break' : g.card.status === 'paused' ? 'Paused' : g.card.status === 'away' ? 'Away' : 'Here',
      emote: g.emote,
    }));
    if (real.length || !p.showAmbient) return real;
    return AMBIENT.map((a) => ({ id: a.id, name: 'Lantern-folk', avatar: a.avatar, status: 'focusing' as const, label: 'simulated · not a person', simulated: true }));
  }, [room.peers, p.showAmbient]);

  const tod: TimeOfDay = p.timeOfDay === 'auto' ? todFromClock(new Date(now)) : p.timeOfDay;
  const panelOpen = u.panel !== null && u.panel !== 'sky';
  const use3d = p.quality !== 'off' && !fail && !compact;
  const showWelcome = welcome && s.main.onboarded && !session && !s.active.summaryId && !u.panel && !u.rest && completed.length > 0;
  const cornerAway = !!s.main.corner && (s.main.corner.env !== p.env || JSON.stringify(s.main.corner.camera) !== JSON.stringify(p.camera[p.env]) || JSON.stringify(s.main.corner.layers) !== JSON.stringify(Object.fromEntries(Object.entries(s.main.audio.layers).filter(([, v]) => v > 0.001))));
  const showHot = !locked && !u.panel && s.main.onboarded && !s.active.summaryId && !u.rest;

  const petItem = ITEM_BY_ID[p.companion];
  const petName = petItem && petItem.id !== 'comp-none' ? petItem.name.split(' ')[0] : '';
  const petFav = useMemo(() => favourite(s.main.pet, petSpots(p.env, s.main.layout.slots))?.label, [s.main.pet, p.env, s.main.layout.slots]);
  const nellActivity = activityNow(NELL_ID, now);
  const nellStageNow = stageNow(s, now);
  const worldState: WorldState = useMemo(
    () => ({
      env: p.env,
      theme: s.main.layout.theme,
      // Tests may ask for the cheapest renderer; nobody else can.
      quality: (window as unknown as { __qwForce?: Record<string, string> }).__qwForce?.quality === 'low' || p.quality === 'off' ? 'low' : p.quality,
      timeOfDay: tod,
      reducedMotion: reduced,
      avatar: s.main.avatar,
      companion: p.companion,
      companionAcc: p.companionAcc,
      slots: s.main.layout.slots,
      lampOn: p.lampOn,
      pose,
      kind: session?.kind ?? 'study',
      progress: progress === null ? null : Math.round(progress * 200) / 200,
      focusMinutes: focusMin,
      info,
      growth,
      guests,
      calm: focusing && session?.status === 'running',
      hotspots: showHot,
      calmVisuals: p.calmVisuals,
      resting: u.rest,
      locked,
      floorLampOn: p.floorLampOn,
      resident: p.env === 'library' ? { activity: nellAt ?? nellActivity, stage: nellStageNow, talking: u.talk === NELL_ID } : null,
      remembered: !!s.main.lore.solvedAt,
      pet: s.main.pet,
      hour: new Date(now).getHours(),
      recordOn: audible && !s.main.audio.muted && (s.main.audio.layers.vinyl ?? 0) > 0.001,
      selfEmote,
    }),
    [p.env, s.main.layout, p.quality, tod, reduced, s.main.avatar, p.companion, p.companionAcc, p.lampOn, pose, session?.kind, progress === null ? null : Math.round(progress * 200), focusMin, info, growth, guests, focusing, session?.status, showHot, selfEmote, p.calmVisuals, u.rest, locked, p.floorLampOn, nellAt, nellActivity, nellStageNow, u.talk, s.main.lore.solvedAt, s.main.pet, new Date(now).getHours(), audible, s.main.audio.muted, s.main.audio.layers.vinyl],
  );

  // ---- using things in the room
  const things = useMemo(() => interactables(p.env, s.main.layout.slots), [p.env, s.main.layout.slots]);
  const live = useRef({ s, things, tod, use3d, locked });
  live.current = { s, things, tod, use3d, locked };
  /** What happens once the avatar is there (or at once, when there is no 3D room to walk through). */
  const performUse = (id: string, action: string) => {
    const c = live.current;
    if (action === 'browse') ui.read(bookCard());
    else if (action === 'look') ui.read(windowCard(c.s.main.prefs.env, c.tod));
    else if (action === 'talk') {
      const shut = closedCard(id, c.s, Date.now());
      if (shut) ui.read(shut);
      else ui.talk(id);
    }
  };
  const talkTo = (id: string) => {
    const c = live.current;
    if (c.locked) return;
    const shut = closedCard(id, c.s, Date.now());
    if (shut) return ui.read(shut);
    if (c.use3d && worldRef.current) {
      if (ui.get().panel) ui.close();
      worldRef.current.use(id, 'talk');
    } else ui.talk(id);
  };
  /** Things a conversation changes in the world. */
  const onTalkEffect = (e: string) => {
    if (e.startsWith('clue:')) {
      if (noteClue(e.slice(5)) && e === 'clue:plate') ui.toast('A loose thread. It is in your field notes.', { glyph: '🧵', ms: 7000 });
    } else if (e === 'lamp:off') {
      setPrefs({ lampOn: false });
      noteDiscovery('wall-stars');
    } else if (e === 'go:wall') setNellAt('wall');
    else if (e === 'solve') {
      if (solveSmallFlame()) {
        audio.cue('coin');
        window.dispatchEvent(new CustomEvent('qw-reward', { detail: { coins: 40, label: 'The Small Flame' } }));
        ui.toast('The Small Flame is back in the atlas. Your sky has a name for those fourteen stars now.', { tone: 'good', glyph: '🕯', ms: 12000, action: { label: 'Field notes', run: () => ui.open('notes') } });
      }
    } else if (e.startsWith('keepsake:')) ui.toast(`Nell gave you something. ${KEEPSAKES[e.slice(9)] ?? ''}`, { glyph: '🔖', ms: 9000, action: { label: 'Field notes', run: () => ui.open('notes') } });
  };
  useEffect(() => {
    if (!u.talk) setNellAt(null);
  }, [u.talk]);
  useEffect(() => {
    const onPet = (e: Event) => {
      const d = (e as CustomEvent<{ settle?: string; known?: string; pat?: string }>).detail;
      if (d.settle) savePet((m) => settle(m, d.settle!));
      if (d.known) savePet((m) => (m.known.includes(d.known!) ? m : { ...m, known: [...m.known, d.known!].slice(-24) }));
      if (d.pat === 'purr') savePet((m) => ({ ...m, pats: m.pats + 1 }));
    };
    window.addEventListener('qw-pet', onPet);
    return () => window.removeEventListener('qw-pet', onPet);
  }, []);
  const chooseAction = (it: Interactable, a: RoomAction) => {
    setMenu(null);
    const c = live.current;
    if (c.locked) return;
    if (a.id === 'stand') return worldRef.current?.standUp();
    if (runInstant(a.id, c.s)) return;
    if (c.use3d && worldRef.current) {
      if (ui.get().panel === 'room') ui.close();
      worldRef.current.use(it.id, a.id);
    } else performUse(it.id, a.id);
  };
  useEffect(() => {
    const onUse = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; action: string; at?: { x: number; y: number } }>).detail;
      const c = live.current;
      if (d.action !== 'menu') return performUse(d.id, d.action);
      if (c.locked) return;
      if (d.id === NELL_ID) return talkTo(d.id);
      if (d.id === 'nell-desk') return ui.read(deskCard(c.s, Date.now()));
      if (d.id === 'atlas') return ui.read(atlasCard());
      const it = c.things.find((x) => x.id === d.id);
      if (!it) return;
      const acts = actionsFor(it, c.s, worldRef.current?.playerState().seat ?? null);
      // One obvious thing to do: just do it.
      if (acts.length === 1 && acts[0].walk) return chooseAction(it, acts[0]);
      setMenu({ it, x: d.at?.x ?? window.innerWidth / 2, y: d.at?.y ?? window.innerHeight / 2 });
    };
    window.addEventListener('qw-use', onUse);
    return () => window.removeEventListener('qw-use', onUse);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!u.read && !u.talk) world?.relax();
  }, [u.read, u.talk, world]);
  useEffect(() => {
    if (locked) {
      setMenu(null);
      ui.read(null);
      ui.talk(null);
    }
  }, [locked]);
  // Arrow keys walk the avatar when nothing else wants them.
  useEffect(() => {
    const held = new Set<string>();
    const push = () => worldRef.current?.setMove((held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0), (held.has('ArrowUp') ? 1 : 0) - (held.has('ArrowDown') ? 1 : 0));
    const down = (e: KeyboardEvent) => {
      if (!e.key.startsWith('Arrow') || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement;
      const g = ui.get();
      if (g.panel || g.park || g.talk || live.current.locked) return;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || el.closest('[role=menu],[role=dialog]'))) return;
      e.preventDefault();
      held.add(e.key);
      push();
    };
    const up = (e: KeyboardEvent) => {
      if (held.delete(e.key)) push();
    };
    const clear = () => {
      held.clear();
      push();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }, []);

  // ---- presence for friend rooms (never includes tasks or notes)
  const card: PresenceCard = useMemo(
    () => ({ v: 1, name: p.displayName || 'Friend', avatar: s.main.avatar, status: !session ? 'idle' : session.status === 'paused' || session.status === 'review' ? 'paused' : session.phase === 'break' ? 'break' : 'focusing', minutes: p.shareProgress && focusing ? focusMin : undefined, env: p.env }),
    [p.displayName, s.main.avatar, session?.status, session?.phase, !!session, p.shareProgress, focusing, focusMin, p.env],
  );
  useEffect(() => studyRoom.setPresence(card), [card]);
  const joinRoom = (code: string, key: string) => {
    rememberRoom(code, key);
    void studyRoom.join(code, key, card);
    if (location.hash.includes('room=')) history.replaceState(null, '', location.pathname);
  };
  const peerCount = useRef(0);
  useEffect(() => {
    if (room.peers.length > peerCount.current) ui.toast(`${room.peers[room.peers.length - 1].card.name} joined the room.`, { glyph: '👋' });
    peerCount.current = room.peers.length;
  }, [room.peers.length]);

  // ---- document title reflects the timer even when the tab is in the background
  useEffect(() => {
    if (!session) {
      document.title = s.active.summaryId ? '✓ Session complete — Quietwick' : u.rest ? 'Resting — Quietwick' : 'Quietwick — a cozy study world';
      return;
    }
    const open = session.plannedMs === 0 || (session.mode === 'juststart' && session.plannedMs > 5 * MIN);
    const t = fmtClock(open ? elapsed : E.remainingMs(session, now));
    document.title = `${session.status === 'paused' ? '⏸ ' : ''}${t} · ${session.phase === 'break' ? 'Break' : 'Focus'} — Quietwick`;
  }, [session, Math.floor(now / 1000), s.active.summaryId, u.rest]);

  // ---- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === 'Escape') {
        if (ui.get().park) return ui.park(false);
        if (ui.get().read) return ui.read(null);
        if (ui.get().talk) return ui.talk(null);
        if (ui.get().panel) return ui.close();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      const act = getController().active;
      const k = e.key.toLowerCase();
      if (k === ' ') {
        if (el?.tagName === 'BUTTON') return;
        e.preventDefault();
        if (act) getController().toggle();
        else ui.open('focus');
        return;
      }
      if (k === 'm') {
        if (getStoreMain().audio.muted) audio.unlock();
        return setAudio({ muted: !getStoreMain().audio.muted });
      }
      if (k === 'z') return setPrefs({ zen: !getStoreMain().prefs.zen });
      if (k === 'p') {
        // The notebook opens from anywhere: before, during and between sessions.
        e.preventDefault();
        return ui.park(!ui.get().park);
      }
      if (['1', '2', '3', '4'].includes(k)) return worldRef.current?.preset((['overview', 'desk', 'closeup', 'window'] as CameraPreset[])[Number(k) - 1]);
      if (k === '5' && getStoreMain().prefs.env === 'library') return worldRef.current?.preset('nook');
      const quiet = !!act && act.phase === 'focus';
      const map: Record<string, PanelId> = { f: 'focus', t: 'tasks', g: 'progress', b: 'sanctuary', k: 'sky', r: 'rooms', s: 'audio', n: 'notes', l: 'room' };
      const target = map[k];
      if (!target) return;
      if (target === 'focus' && act) return;
      if (quiet && !(target === 'tasks' || target === 'audio')) return;
      ui.toggle(target);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (session || u.panel || u.rest) setWelcome(false);
  }, [!!session, u.panel, u.rest]);

  const summary = s.active.summaryId ? s.history.sessions.find((r) => r.id === s.active.summaryId) : null;
  const zen = p.zen && focusing;
  const env = ENV_BY_ID[p.env];
  const wide = window.innerWidth > 900;
  const shift = !wide ? 0 : panelOpen ? Math.min(440, window.innerWidth * 0.36) / 2 : (!s.main.onboarded && !session) || showWelcome ? -Math.min(420, window.innerWidth * 0.3) / 2 : 0;
  const showBackup = s.main.onboarded && !session && !summary && !u.panel && !showWelcome && !u.rest && !u.breakOver && !u.park && backupDue(s.main, s.history, now);
  const soundPaused = !audio.ready && !s.main.audio.muted && Object.values(s.main.audio.layers).some((v) => v > 0.001);

  return (
    <div className={`app${locked ? ' in-session' : ''}${zen ? ' zen' : ''}${panelOpen ? ' with-panel' : ''}${compact ? ' compact' : ''}${u.rest ? ' resting' : ''}${p.calmVisuals ? ' calm' : ''}${p.textLarge ? ' text-large' : ''}${p.highContrast ? ' hi-contrast' : ''}`}>
      {use3d ? (
        <Boundary fallback={<StillScene reason="The 3D room hit an error. Your timer, tasks and rewards all still work." env={p.env} />}>
          <WorldHost state={worldState} onReady={setWorld} onFail={setFail} shift={shift} />
        </Boundary>
      ) : (
        <StillScene env={p.env} reason={compact ? 'Compact view — timer, task and sound only. Widen the window to step back into the room.' : fail ? `${fail} Showing a still picture instead — the timer, tasks, rewards and sound all work the same.` : '3D is switched off. Turn it back on in Settings › Graphics.'} />
      )}
      <div className="vignette" aria-hidden="true" />

      <header className="topbar">
        <button className="brand" onClick={() => !locked && ui.toggle('notes')} title="Wick’s field notes (N)" aria-label="Quietwick — open Wick’s field notes" data-testid="brand">
          <Logo /> <span>Quietwick</span>
        </button>
        <button className="pill" onClick={() => !locked && ui.toggle('sanctuary', 'places')} disabled={locked} title="Change room" data-testid="env-pill">
          <Icon name="moon" size={15} /> {env.name}
        </button>
        <span className="spacer" />
        {room.status !== 'idle' && (
          <button className="pill" onClick={() => ui.toggle('rooms')} title="Study room">
            <Icon name="users" size={15} /> {room.status === 'connecting' ? 'Connecting…' : `${room.peers.length + 1} here`}
          </button>
        )}
        <button className="pill" onClick={() => ui.toggle('progress')} title={`Today: ${fmtDuration(sum.todayMs)} of ${fmtDuration(s.main.timer.dailyGoalMin * MIN)}`} data-testid="today-pill">
          <Icon name="flame" size={15} /> {fmtDuration(sum.todayMs)}
          <i className="pill-bar"><b style={{ width: `${Math.min(100, (sum.todayMs / (s.main.timer.dailyGoalMin * MIN)) * 100)}%` }} /></i>
        </button>
        <button className="pill" onClick={() => ui.toggle('progress')} title={`${lv.into} of ${lv.span} XP to the next level`} data-testid="level-pill">
          ✦ Lv {lv.level}
          <i className="pill-bar"><b style={{ width: `${(lv.into / lv.span) * 100}%` }} /></i>
        </button>
        <button className="pill coin" onClick={() => !locked && ui.toggle('sanctuary', 'shop')} title="Coins — earned by focusing" data-testid="coins">
          <Icon name="coin" size={16} /> <span data-testid="coin-count">{w.coins}</span>
        </button>
        <button
          className={`icon-btn${soundPaused ? ' waiting' : ''}`}
          onClick={() => {
            const wasReady = audio.ready;
            audio.unlock();
            // The first press after a reload brings your saved mix back; after that it is a mute switch.
            if (wasReady || s.main.audio.muted) setAudio({ muted: !s.main.audio.muted });
          }}
          aria-label={s.main.audio.muted ? 'Unmute sound' : soundPaused ? 'Resume your sound mix' : 'Mute sound'}
          aria-pressed={s.main.audio.muted}
          title={s.main.audio.muted ? 'Muted — press to unmute (M)' : soundPaused ? 'Sound is off until you start a session or press here' : 'Mute (M)'}
          data-testid="top-mute"
        >
          <Icon name={s.main.audio.muted || soundPaused ? 'mute' : 'sound'} />
        </button>
        <button className={`icon-btn${u.park ? ' on' : ''}`} onClick={() => ui.park(!u.park)} aria-label="Notebook — park a thought" aria-pressed={u.park} title="Notebook — park a thought (P)" data-testid="notebook-btn">
          <Icon name="note" />
          {s.main.thoughts.length > 0 && <i className="dot-badge" aria-hidden="true" />}
        </button>
        <button className="icon-btn" onClick={() => ui.toggle('settings')} aria-label="Settings" title="Settings">
          <Icon name="gear" />
        </button>
      </header>

      {use3d && !locked && s.main.onboarded && !showWelcome && !u.rest && (
        <nav className="cams" aria-label="Camera views">
          {(['overview', 'desk', 'closeup', 'window', 'nook'] as CameraPreset[]).filter((c) => c !== 'nook' || p.env === 'library').map((c, i) => (
            <button key={c} onClick={() => world?.preset(c)} title={`${['Whole room', 'Desk', 'Close-up', 'Window', 'Nell’s nook'][i]} (${i + 1})`} aria-label={`Camera: ${['whole room', 'desk', 'close-up', 'window', 'the nook'][i]}`} data-testid={`cam-${c}`}>
              {i + 1}
            </button>
          ))}
        </nav>
      )}

      {!s.main.onboarded && !session && <Onboarding />}
      {showWelcome && <WelcomeBack s={s} onClose={() => setWelcome(false)} onCorner={cornerAway ? returnToCorner : null} />}
      {u.rest && !session && <RestCard todayMs={sum.todayMs} sessions={completed.filter((r) => dayKey(r.endedAt) === today).length} />}

      {s.main.onboarded && !locked && !summary && !u.rest && (
        <nav className="dock" aria-label="Main">
          {onBreak ? (
            <button className="dock-main" onClick={() => { ctl.endBreak(false); if (resumeStudy(s)) ui.close(); }} data-testid="dock-back" title="End the break and start studying again">
              <Icon name="flame" size={22} fill /> <span>Back to work</span>
            </button>
          ) : (
            <button className="dock-main" onClick={() => { setPresetTask(undefined); ui.toggle('focus'); }} data-testid="dock-focus" title="Start a focus session (F)">
              <Icon name="flame" size={22} fill /> <span>Focus</span>
            </button>
          )}
          {DOCK.map((d) => (
            <button key={d.id} className={u.panel === d.id ? 'on' : ''} onClick={() => ui.toggle(d.id)} title={`${d.label} (${d.key})`} data-testid={`dock-${d.id}`}>
              <Icon name={d.icon} />
              <span>{d.label}</span>
              {d.id === 'tasks' && s.main.thoughts.length > 0 && <i className="dot-badge" aria-label={`${s.main.thoughts.length} parked thoughts`} />}
              {d.id === 'rooms' && room.status === 'open' && <i className="dot-badge moss" />}
            </button>
          ))}
          {!use3d && (
            <button className={u.panel === 'room' ? 'on' : ''} onClick={() => ui.toggle('room')} title="Look around the room (L)" data-testid="dock-room">
              <Icon name="eye" />
              <span>Look around</span>
            </button>
          )}
        </nav>
      )}

      {session && session.status !== 'review' && !onBreak && <FocusHud s={s} session={session} now={now} />}
      <div className={`stack${locked ? ' over-hud' : summary ? ' over-summary' : ''}`}>
        {u.park && <Notebook s={s} sessionId={locked ? session?.id : undefined} focusing={locked} />}
        {showBackup && <BackupCard s={s} />}
        {u.breakOver && !session && <BreakOverCard s={s} />}
        {session && onBreak && session.status !== 'review' && <FocusHud s={s} session={session} now={now} />}
      </div>
      {session && session.status === 'review' && <ReviewDialog session={session} />}
      {!session && summary && <SummaryCard key={summary.id} s={s} record={summary} />}

      {u.panel === 'focus' && !session && <FocusPanel key={presetTask ?? 'f'} s={s} presetTask={presetTask} />}
      {u.panel === 'tasks' && <TasksPanel s={s} onStart={(id) => { if (session) { ctl.setTask(id, s.main.tasks.find((t) => t.id === id)?.projectId); ui.close(); ui.toast('This session now counts toward that task.'); } else { setPresetTask(id); ui.open('focus'); } }} />}
      {u.panel === 'progress' && <ProgressPanel s={s} now={now} />}
      {u.panel === 'sanctuary' && <SanctuaryPanel s={s} getCamera={() => world?.getCamera()} onReturn={returnToCorner} />}
      {u.panel === 'notes' && <NotesPanel s={s} />}
      {u.panel === 'audio' && <AudioPanel s={s} />}
      {u.panel === 'capsules' && <CapsulesPanel s={s} />}
      {u.panel === 'rooms' && <RoomsPanel s={s} onJoin={joinRoom} />}
      {u.panel === 'settings' && <SettingsPanel s={s} world={world} />}
      {u.panel === 'sky' && <SkyOverlay s={s} reduced={reduced} />}
      {u.panel === 'room' && !locked && (
        <RoomSheet
          s={s}
          can3d={use3d}
          seatedOn={world?.playerState().seat ?? null}
          onAct={chooseAction}
          extra={
            <ul className="room-list">
              {p.env === 'library' && (
                <li data-testid="room-nell">
                  <strong>Nell, in the nook</strong>
                  <span className="hint">{NELL.activities[nellActivity]?.describe({ stage: nellStageNow })}</span>
                  <div className="row wrap">
                    <button className="btn small" onClick={() => talkTo(NELL_ID)} data-testid="room-nell-talk">
                      Say hello
                    </button>
                    <button className="btn small" onClick={() => ui.read(deskCard(s, Date.now()))} data-testid="room-nell-desk">
                      Look at her desk
                    </button>
                    {nellStageNow >= 5 && (
                      <button className="btn small" onClick={() => ui.read(atlasCard())}>
                        Look at the atlas
                      </button>
                    )}
                  </div>
                </li>
              )}
              {petName && (
                <li data-testid="room-pet">
                  <strong>{petName}</strong>
                  <span className="hint">{petFav ? `Probably ${petFav} — the favourite spot lately.` : 'Somewhere about. No favourite spot yet.'} Needs nothing from you.</span>
                </li>
              )}
            </ul>
          }
        />
      )}
      {menu && !locked && <ObjectMenu title={menu.it.label} x={menu.x} y={menu.y} actions={actionsFor(menu.it, s, world?.playerState().seat ?? null)} onPick={(a) => chooseAction(menu.it, a)} onClose={() => setMenu(null)} />}
      {u.read && !locked && <ReadCardView card={u.read} onClose={() => ui.read(null)} />}
      {u.talk && !locked && <TalkPanel key={u.talk} id={u.talk} onEffect={onTalkEffect} onClose={() => ui.talk(null)} />}

      <RewardFx reduced={reduced} />
      <Toasts />
    </div>
  );
}

import { getStore } from './core/store';
function getStoreMain() {
  return getStore().get('main');
}
