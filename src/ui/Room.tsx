// Using the things in the room: the small menu that opens on an object, what
// each action does, and a plain-words view of the same room for when the 3D
// scene is off.

import { useEffect, useRef, type ReactNode } from 'react';
import { audio } from '../audio/engine';
import { setLayer, setPrefs } from '../core/actions';
import { ownedItems } from '../core/economy';
import { interactables, type Interactable } from '../core/roomplan';
import type { Slices } from '../core/store';
import type { EnvId, Prefs } from '../core/types';
import { dayKey, hashStr } from '../core/util';
import { Sheet, ui, type ReadCard } from './common';

export interface RoomAction {
  id: string;
  label: string;
  /** The avatar walks over before this happens. */
  walk?: boolean;
}

export const RESIDENT_ID = 'nell';

/** What can be done with a thing right now. Nothing is listed that does not work. */
export function actionsFor(it: Interactable, s: Slices, seatedOn: string | null): RoomAction[] {
  const out: RoomAction[] = [];
  const a = s.main.audio;
  for (const c of it.caps) {
    if (c === 'seat') out.push(seatedOn === it.id ? { id: 'stand', label: 'Stand up' } : { id: 'sit', label: it.id === 'deskchair' ? 'Sit at your desk' : 'Sit here', walk: true });
    if (c === 'shelf') out.push({ id: 'browse', label: 'Browse the shelves', walk: true }, { id: 'history', label: 'Your session books' });
    if (c === 'window') out.push({ id: 'look', label: 'Look outside', walk: true }, { id: 'sky', label: 'Open your sky' }, { id: 'hour', label: `Change the hour (now: ${s.main.prefs.timeOfDay})` });
    if (c === 'light') out.push({ id: 'light', label: s.main.prefs.floorLampOn ? 'Switch it off' : 'Switch it on' });
    if (c === 'music') out.push({ id: 'music', label: (a.layers.vinyl ?? 0) > 0.001 ? 'Lift the needle' : 'Put a record on' });
    if (c === 'scope') out.push({ id: 'sky', label: 'Look through it' });
    if (c === 'resident') out.push({ id: 'talk', label: 'Say hello', walk: true });
  }
  if (it.slot) out.push({ id: 'decorate', label: 'Move or swap it' });
  return out;
}

const HOURS: Prefs['timeOfDay'][] = ['auto', 'dawn', 'day', 'dusk', 'night'];

/** Actions that need no walking. Returns false when the action belongs to the avatar instead. */
export function runInstant(action: string, s: Slices): boolean {
  switch (action) {
    case 'history':
      ui.open('progress', 'history');
      return true;
    case 'sky':
      ui.open('sky');
      return true;
    case 'decorate':
      ui.open('sanctuary', 'decorate');
      return true;
    case 'hour': {
      const next = HOURS[(HOURS.indexOf(s.main.prefs.timeOfDay) + 1) % HOURS.length];
      setPrefs({ timeOfDay: next });
      ui.toast(next === 'auto' ? 'The window follows the real time of day again.' : `It is ${next} outside now.`, { glyph: '🪟' });
      return true;
    }
    case 'light':
      setPrefs({ floorLampOn: !s.main.prefs.floorLampOn });
      return true;
    case 'music': {
      const on = (s.main.audio.layers.vinyl ?? 0) > 0.001;
      if (!on) audio.unlock();
      setLayer('vinyl', on ? 0 : 0.45);
      ui.toast(on ? 'The needle lifts. The room settles.' : 'A record starts, a little warped, mostly crackle.', { glyph: '🎶' });
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- authored reading

const BOOKS: [string, string][] = [
  ['A Field Guide to Rain', 'Forty-one kinds, sorted by the sound each makes on glass. The author admits, in a footnote, to inventing six.'],
  ['The Night School Register, Vol. III', 'Names in careful ink, each followed by a subject and a small tick. The ticks stop one spring, and start again in a different hand.'],
  ['Lamplighters’ Byelaws', 'Rule 9: one lamp stays lit in the reading-room window while anyone is working inside. Rule 10 has been crossed out so firmly the page tore.'],
  ['Bread: A Polite Argument', 'Borrowed eleven times by the same person. The slip in the back just says “N.”'],
  ['Stars for People Who Are Busy', 'Every chapter has pencil notes in the margin, signed “V.”, disagreeing with it.'],
  ['How to Mend a Book', 'A previous reader has mended this copy. Visibly. Twice.'],
  ['The Cat in Winter', 'Mostly photographs of one cat declining to go outside.'],
  ['Timetables of a Railway That Was Never Built', 'Someone has pencilled in which trains they would have taken.'],
  ['Elementary Knots', 'The bookmark is a length of string, tied in something that is not in the book.'],
  ['Letters to an Observatory', 'Carbon copies only. None of the replies are here.'],
  ['The Quietwick Parish Almanac', 'Under “notable events”, for most years: “None, thankfully.”'],
  ['Marginalia: A Defence', 'Heavily annotated. One note near the end reads only: “Fine. You win.”'],
  ['An Atlas of Small Rivers', 'Each river gets one page and one sentence. The sentences are all about who lives beside it.'],
  ['A Short History of Long Afternoons', 'The chapters get shorter as the book goes on, and the last one is a single line about the light.'],
];
let bookAt = -1;

export function bookCard(): ReadCard {
  if (bookAt < 0) bookAt = hashStr(dayKey()) % BOOKS.length;
  else bookAt = (bookAt + 1) % BOOKS.length;
  const [title, text] = BOOKS[bookAt];
  return { kicker: 'From the shelves', title, text, foot: 'You put it back where it was.', actions: [{ label: 'Another', run: () => ui.read(bookCard()) }] };
}

const OUTSIDE: Record<EnvId, Record<string, string>> = {
  library: {
    night: 'Rain on the lamppost. Across the way one window is still lit — someone else is up late too.',
    dusk: 'The lamppost has just come on. For a minute the rain is gold.',
    dawn: 'The rain has thinned to mist. A window across the way goes dark; someone has finished.',
    day: 'Wet garden, grey light. The trees hold the rain in their leaves and let it go a drop at a time.',
  },
  cabin: {
    night: 'Snow coming down through the dark with no hurry at all. The ridge is only a darker line.',
    dusk: 'The ridge turns pink, then blue. The snow keeps the light a little longer than the sky does.',
    dawn: 'New snow, no tracks. The first light finds the top of the ridge and works its way down.',
    day: 'Bright snow, long blue shadows from the pines. Something small has crossed the clearing and left a neat line.',
  },
  observatory: {
    night: 'Cloud far below, lit from above. Up here the stars do not twinkle; they just look back.',
    dusk: 'The cloud-sea is turning copper. The first stars are already out on the dark side of the sky.',
    dawn: 'A thin bright line at the edge of everything. The cloud below is the colour of the inside of a shell.',
    day: 'Nothing but blue above and white below. A long way off, the shadow of the observatory rides the cloud.',
  },
};

export function windowCard(env: EnvId, tod: string): ReadCard {
  return { kicker: 'At the window', title: 'Outside', text: OUTSIDE[env][tod] ?? OUTSIDE[env].night };
}

// ---------------------------------------------------------------- menu and cards

export function ObjectMenu({ title, x, y, actions, onPick, onClose }: { title: string; x: number; y: number; actions: RoomAction[]; onPick: (a: RoomAction) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(() => window.addEventListener('pointerdown', away), 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', away);
    };
  }, [onClose]);
  const left = Math.max(12, Math.min(x + 14, window.innerWidth - 250));
  const top = Math.max(70, Math.min(y - 10, window.innerHeight - 60 - actions.length * 40));
  return (
    <div ref={ref} className="obj-menu" role="menu" aria-label={title} style={{ left, top }} data-testid="obj-menu" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}>
      <div className="kicker">{title}</div>
      {actions.length === 0 && <span className="hint">Just nice to look at.</span>}
      {actions.map((a) => (
        <button key={a.id} role="menuitem" className="btn small" onClick={() => onPick(a)} data-testid={`act-${a.id}`}>
          {a.label}
        </button>
      ))}
    </div>
  );
}

export function ReadCardView({ card, onClose }: { card: ReadCard; onClose: () => void }) {
  return (
    <div className="read-card" role="dialog" aria-label={card.title} data-testid="read-card">
      <div className="kicker">{card.kicker}</div>
      <strong>{card.title}</strong>
      <p>{card.text}</p>
      {card.foot && <span className="hint">{card.foot}</span>}
      <div className="row">
        {card.actions?.map((a) => (
          <button key={a.label} className="btn small" onClick={a.run}>
            {a.label}
          </button>
        ))}
        <button className="btn small ghost" onClick={onClose} data-testid="read-close" data-autofocus>
          Close
        </button>
      </div>
    </div>
  );
}

/** The room in words. Everything the 3D room offers, as an ordinary list. */
export function RoomSheet({ s, seatedOn, onAct, extra, can3d }: { s: Slices; seatedOn: string | null; onAct: (it: Interactable, a: RoomAction) => void; extra?: ReactNode; can3d: boolean }) {
  const owned = ownedItems(s.main);
  const things = interactables(s.main.prefs.env, s.main.layout.slots).filter((t) => !t.itemId || owned.has(t.itemId));
  return (
    <Sheet title="The room, in words" kicker="Everything here can be used from this list" onClose={ui.close}>
      {extra}
      <ul className="room-list">
        {things.map((it) => {
          const acts = actionsFor(it, s, seatedOn).filter((a) => can3d || (a.id !== 'sit' && a.id !== 'stand'));
          return (
            <li key={it.id} data-testid={`room-${it.id}`}>
              <strong>{it.label}</strong>
              <div className="row wrap">
                {acts.map((a) => (
                  <button key={a.id} className="btn small" onClick={() => onAct(it, a)} data-testid={`room-${it.id}-${a.id}`}>
                    {a.label}
                  </button>
                ))}
                {acts.length === 0 && <span className="hint">{it.caps.includes('perch') ? 'A place for your companion.' : 'Just nice to look at.'}</span>}
              </div>
            </li>
          );
        })}
        <li>
          <strong>Desk lamp</strong>
          <div className="row wrap">
            <button className="btn small" onClick={() => window.dispatchEvent(new CustomEvent('qw-pick', { detail: 'lamp' }))} data-testid="room-lamp">
              {s.main.prefs.lampOn ? 'Put the lamp out' : 'Light the lamp'}
            </button>
          </div>
        </li>
      </ul>
    </Sheet>
  );
}
