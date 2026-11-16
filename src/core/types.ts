// Domain models for Quietwick. Everything persisted is plain JSON.

export type Mode =
  | 'pomodoro'
  | 'deep'
  | 'custom'
  | 'stopwatch'
  | 'quick'
  | 'flexible'
  | 'sprint'
  | 'juststart';

export type Phase = 'focus' | 'break';
export type WorkKind = 'study' | 'code' | 'read' | 'write';
export type EnvId = 'library' | 'cabin' | 'observatory';

/** A session that is currently in flight. Time is always derived from timestamps. */
export interface ActiveSession {
  id: string;
  mode: Mode;
  phase: Phase;
  status: 'running' | 'paused' | 'review';
  /** Planned length of this phase in ms. 0 means open-ended (stopwatch). */
  plannedMs: number;
  /** Time accumulated in closed running segments of this phase. */
  bankedMs: number;
  /** Wall-clock ms when the current running segment began. */
  segmentStart: number;
  /** Wall-clock ms when this phase began. */
  startedAt: number;
  /** Last wall-clock ms at which any tab saw this session alive. */
  lastBeat: number;
  pauses: number;
  taskId?: string;
  projectId?: string;
  intention?: string;
  kind: WorkKind;
  envId: EnvId;
  /** Pomodoro-style cycle counter (1-based). */
  cycle: number;
  /** Planned break after this focus phase (ms). */
  breakMs: number;
  halfCued?: boolean;
  /** Set when a long unobserved gap was detected and the user must decide. */
  gap?: { from: number; to: number };
  /** For break phases: the focus record this break follows. */
  afterSessionId?: string;
  extendedMs?: number;
  /** Just Start only: false means stop at five minutes instead of rolling on. */
  roll?: boolean;
}

export type Outcome = 'done' | 'partial' | 'blocked';

export interface SessionRecord {
  id: string;
  mode: Mode;
  kind: WorkKind;
  startedAt: number;
  endedAt: number;
  focusMs: number;
  plannedMs: number;
  status: 'completed' | 'ended-early' | 'abandoned';
  taskId?: string;
  projectId?: string;
  envId: EnvId;
  coins: number;
  xp: number;
  pauses: number;
  intention?: string;
  outcome?: Outcome;
  rating?: number;
  note?: string;
  learned?: string[];
  breakTakenMs?: number;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export type Priority = 'low' | 'med' | 'high';

export interface Task {
  id: string;
  title: string;
  notes?: string;
  projectId?: string;
  priority: Priority;
  due?: string; // YYYY-MM-DD
  estimateMin?: number;
  done: boolean;
  doneAt?: number;
  createdAt: number;
  order: number;
  subtasks: Subtask[];
  repeat?: 'daily' | 'weekly';
  /** Day key this task was pinned to the quest board. */
  questDay?: string;
  /** Next-open bookmark: where to pick this task up next time. */
  next?: string;
}

export interface Project {
  id: string;
  name: string;
  color: string;
  archived?: boolean;
}

export interface Thought {
  id: string;
  text: string;
  at: number;
  sessionId?: string;
  resolved?: boolean;
}

export interface Capsule {
  id: string;
  text: string;
  createdAt: number;
  unlock: { type: 'date'; date: string } | { type: 'sessions'; count: number };
  /** Number of completed sessions at creation time (for session-count capsules). */
  baseSessions: number;
  openedAt?: number;
}

export interface AvatarConfig {
  skin: string;
  hair: string;
  hairColor: string;
  outfit: string;
  outfitColor: string;
  hat: string;
  glasses: string;
}

export interface RoomLayout {
  slots: Record<string, string>; // slot id -> item id ('' = empty)
  theme: string;
}

export interface AudioPrefs {
  master: number;
  muted: boolean;
  layers: Record<string, number>;
  favorite?: Record<string, number>;
  cues: boolean;
  customPresets: { name: string; layers: Record<string, number> }[];
}

export interface TimerPrefs {
  pomodoroMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  longEvery: number;
  deepMin: number;
  deepBreakMin: number;
  sprintMin: number;
  sprintBreakMin: number;
  customMin: number;
  flexibleMin: number;
  autoBreak: boolean;
  autoNext: boolean;
  halfwayCue: boolean;
  notify: boolean;
  dailyGoalMin: number;
  weeklyGoalMin: number;
  justStartRoll: boolean;
}

export interface Prefs {
  quality: 'high' | 'balanced' | 'low' | 'off';
  reducedMotion: boolean;
  timeOfDay: 'auto' | 'dawn' | 'day' | 'dusk' | 'night';
  env: EnvId;
  camera: Record<string, { pos: [number, number, number]; target: [number, number, number] }>;
  zen: boolean;
  companion: string; // '' = none
  companionAcc: string;
  showAmbient: boolean;
  shareProgress: boolean;
  displayName: string;
  askReflection: boolean;
  notifyAsked: boolean;
  lampOn: boolean;
  envSound: boolean;
  calmVisuals: boolean;
  textLarge: boolean;
  highContrast: boolean;
  timerView: 'countdown' | 'elapsed' | 'hidden';
  /** One-time contextual hints already shown. */
  hints: string[];
  /** Offer a backup after meaningful progress. */
  backupReminders: boolean;
  /** Purchased lamps can be switched off. */
  floorLampOn: boolean;
}

export interface Grant {
  key: string;
  coins: number;
  xp: number;
  at: number;
  label: string;
}

export interface Purchase {
  itemId: string;
  price: number;
  at: number;
}

/** What the last session was set up as; offered again as the default next time. */
export interface StudySetup {
  mode: Mode;
  minutes?: number;
  kind: WorkKind;
  taskId?: string;
  projectId?: string;
  at: number;
}

/** A favourite corner: the room, view, light and sound the user chose to keep. Saved only on request. */
export interface Corner {
  env: EnvId;
  camera?: { pos: [number, number, number]; target: [number, number, number] };
  timeOfDay: Prefs['timeOfDay'];
  lampOn: boolean;
  layers: Record<string, number>;
  savedAt: number;
}

/** What a resident remembers about you. Authored dialogue reads this; nothing here is inferred. */
export interface ResidentMemory {
  v: 1;
  /** When you first spoke. */
  met?: number;
  talks: number;
  lastTalk?: number;
  /** Familiarity: grows slowly with ordinary visits, never shrinks, never demands upkeep. */
  fam: number;
  famAt?: number;
  famSessions?: number;
  /** Answers you gave her, by question. */
  facts: Record<string, string>;
  /** How often each line or topic has been heard. */
  seen: Record<string, number>;
  /** The last few greetings, so they are not repeated back to back. */
  recent: string[];
}

/** A companion's soft habits. Preferences drift; nothing decays into guilt. */
export interface PetMemory {
  v: 1;
  /** Fondness per resting spot, 0..1. */
  spots: Record<string, number>;
  /** Furniture it has already investigated. */
  known: string[];
  pats: number;
}

/** Progress through the authored mysteries of the place. */
export interface LoreState {
  v: 1;
  /** Clue id -> when it was noticed. */
  clues: Record<string, number>;
  /** How many nudges were asked for. */
  hints: number;
  solvedAt?: number;
}

export interface BackupState {
  lastExportAt?: number;
  /** Progress marks at the last export (or at the last "later"). */
  sessionsAt: number;
  changesAt: number;
  snoozeUntil?: number;
}

export interface MainState {
  version: number;
  createdAt: number;
  onboarded: boolean;
  avatar: AvatarConfig;
  prefs: Prefs;
  timer: TimerPrefs;
  audio: AudioPrefs;
  projects: Project[];
  tasks: Task[];
  thoughts: Thought[];
  capsules: Capsule[];
  grants: Grant[];
  purchases: Purchase[];
  layout: RoomLayout;
  savedLayouts: { name: string; layout: RoomLayout }[];
  achievements: Record<string, number>; // id -> unlockedAt
  recallSeen: Record<string, number>; // sessionId -> last shown at
  secrets: string[];
  lastRoom?: { code: string; pass: string };
  lastSetup?: StudySetup;
  corner?: Corner;
  /** Next-open bookmark for work that is not tied to a task. */
  bookmark?: { text: string; at: number };
  /** Rooms the user has spent time in (for the field notes). */
  visited: string[];
  residents: Record<string, ResidentMemory>;
  pet: PetMemory;
  lore: LoreState;
  backup: BackupState;
}

export interface ActiveState {
  session: ActiveSession | null;
  /** Id of the record whose summary card should be shown. */
  summaryId: string | null;
}

export interface HistoryState {
  sessions: SessionRecord[];
}

export interface Wallet {
  coins: number;
  xp: number;
  earnedCoins: number;
  spentCoins: number;
}
