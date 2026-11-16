import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

// ---------------------------------------------------------------- ephemeral UI state

export type PanelId = 'focus' | 'tasks' | 'progress' | 'sanctuary' | 'sky' | 'rooms' | 'audio' | 'capsules' | 'settings' | 'notes' | 'room' | null;

export interface Toast {
  id: number;
  text: string;
  tone?: 'good' | 'info' | 'warn';
  glyph?: string;
  action?: { label: string; run: () => void };
}

interface UiState {
  panel: PanelId;
  tab: string;
  toasts: Toast[];
  park: boolean;
  rest: boolean;
  /** A break ran out; the notice stays until the user answers it. */
  breakOver: boolean;
  /** Resident being spoken with. */
  talk: string | null;
  /** A small card describing something looked at in the room. */
  read: ReadCard | null;
}

export interface ReadCard {
  kicker: string;
  title: string;
  text: string;
  foot?: string;
  actions?: { label: string; run: () => void }[];
}

let state: UiState = { panel: null, tab: '', toasts: [], park: false, rest: false, breakOver: false, talk: null, read: null };

/** The notebook draft outlives the notebook being closed, and a reload. */
export const noteDraft = {
  get(): string {
    try {
      return sessionStorage.getItem('qw-note-draft') ?? '';
    } catch {
      return '';
    }
  },
  set(v: string) {
    try {
      if (v) sessionStorage.setItem('qw-note-draft', v);
      else sessionStorage.removeItem('qw-note-draft');
    } catch {
      /* the draft then lives only in the open field */
    }
  },
};
const listeners = new Set<() => void>();
let toastId = 1;

function set(patch: Partial<UiState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const ui = {
  open(panel: PanelId, tab = '') {
    set({ panel, tab, park: false, rest: false, talk: null, read: null });
  },
  close() {
    set({ panel: null, tab: '' });
  },
  toggle(panel: Exclude<PanelId, null>, tab = '') {
    if (state.panel === panel && (!tab || state.tab === tab)) set({ panel: null, tab: '' });
    else set({ panel, tab, park: false, rest: false, talk: null, read: null });
  },
  setTab(tab: string) {
    set({ tab });
  },
  park(on: boolean) {
    set({ park: on });
  },
  /** "Enough for today": the room settles and nothing asks for anything. */
  rest(on: boolean) {
    set({ rest: on, panel: on ? null : state.panel });
  },
  breakOver(on: boolean) {
    set({ breakOver: on });
  },
  talk(id: string | null) {
    set({ talk: id, read: null, panel: id ? null : state.panel, tab: id ? '' : state.tab });
  },
  read(card: ReadCard | null) {
    set({ read: card, talk: card ? null : state.talk });
  },
  toast(text: string, opts: Partial<Omit<Toast, 'id' | 'text'>> & { ms?: number } = {}) {
    const id = toastId++;
    const t: Toast = { id, text, tone: opts.tone ?? 'info', glyph: opts.glyph, action: opts.action };
    set({ toasts: [...state.toasts.slice(-3), t] });
    setTimeout(() => set({ toasts: state.toasts.filter((x) => x.id !== id) }), opts.ms ?? (opts.action ? 7000 : 4200));
  },
  dismissToast(id: number) {
    set({ toasts: state.toasts.filter((x) => x.id !== id) });
  },
  get: () => state,
};

export function useUi(): UiState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
    () => state,
  );
}

// ---------------------------------------------------------------- icons

const PATHS: Record<string, string> = {
  flame: 'M12 3c3 4 5 6.5 5 10a5 5 0 0 1-10 0c0-1.6.6-3 1.6-4.2.3 1.3 1 2 2 2.2C10.2 8.6 10.7 5.8 12 3z',
  play: 'M8 5.5v13l10.5-6.5L8 5.5z',
  pause: 'M8 5h3v14H8zM13 5h3v14h-3z',
  stop: 'M7 7h10v10H7z',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  book: 'M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5v-15zM5 20.5A2.5 2.5 0 0 0 7.5 23H19',
  chart: 'M5 20V10M10.5 20V4M16 20v-7M21 20H3',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4v-9z',
  star: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7L12 3z',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.5a3.3 3.3 0 0 1 0 6.3M18 14.8c2 .7 3.2 2.4 3.6 5.2',
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  mute: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4v-5zM16 9.5l5 5M21 9.5l-5 5',
  sound: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4v-5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19 12l2-1.2-1.8-3.2-2.3.6-1.5-1-.4-2.4h-3.6l-.4 2.4-1.5 1-2.3-.6L3 10.8 5 12l-2 1.2 1.8 3.2 2.3-.6 1.5 1 .4 2.4h3.6l.4-2.4 1.5-1 2.3.6 1.8-3.2L19 12z',
  coin: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4',
  clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 7.5V12l3 2',
  park: 'M7 20V4h6a4.5 4.5 0 0 1 0 9H7',
  note: 'M7 3.5h10.5A1.5 1.5 0 0 1 19 5v14a1.5 1.5 0 0 1-1.5 1.5H7zM7 3.5v17M10.5 8.5h5M10.5 12.500h5M4.500 7.500h2.500M4.500 12h2.500M4.500 16.500h2.500',
  camera: 'M4 8h3l1.5-2.5h7L17 8h3v11H4V8zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  leaf: 'M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19c2-4 5-7 9-9',
  trash: 'M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13M10 11v6M14 11v6',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  chevron: 'M9 6l6 6-6 6',
  mail: 'M4 6.5h16v11H4v-11zM4 7l8 6 8-6',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  bag: 'M5 8h14l-1 12H6L5 8zM9 8V6a3 3 0 0 1 6 0v2',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 1 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 1 0 5.7 5.7l1-1',
  download: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14',
  zen: 'M12 5a7 7 0 1 0 7 7M12 9a3 3 0 1 0 3 3',
  target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 12h.01',
  moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
  help: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9.8 9.5a2.3 2.3 0 1 1 3.3 2.1c-.7.4-1.1.9-1.1 1.7M12 16.5h.01',
};

export function Icon({ name, size = 20, fill = false }: { name: string; size?: number; fill?: boolean }) {
  return (
    <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={fill ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name] ?? PATHS.star} />
    </svg>
  );
}

// ---------------------------------------------------------------- building blocks

export function Sheet({ title, kicker, onClose, children, wide, footer }: { title: string; kicker?: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // Move focus into the sheet so keyboard users land in it.
    (ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? ref.current?.querySelector<HTMLElement>('h2'))?.focus();
  }, []);
  return (
    <aside ref={ref} className={`sheet${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
      <header className="sheet-head">
        <div>
          {kicker && <div className="kicker">{kicker}</div>}
          <h2 tabIndex={-1}>{title}</h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close panel">
          <Icon name="x" />
        </button>
      </header>
      <div className="sheet-body">{children}</div>
      {footer && <footer className="sheet-foot">{footer}</footer>}
    </aside>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string; badge?: number }[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}>
          {t.label}
          {!!t.badge && <span className="badge">{t.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ glyph, title, children }: { glyph: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-glyph" aria-hidden="true">
        {glyph}
      </div>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="toggle">
      <span>
        <span className="toggle-label">{label}</span>
        {hint && <span className="hint">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export function Meter({ value, max, tone = 'amber' }: { value: number; max: number; tone?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={`meter ${tone}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: pct + '%' }} />
    </div>
  );
}

export function Toasts() {
  const { toasts } = useUi();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.glyph && <span aria-hidden="true">{t.glyph}</span>}
          <span>{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                ui.dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function download(filename: string, text: string, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
