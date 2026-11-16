// Talking with a resident. Authored lines and a few choices — never a text box,
// because there is nobody on the other end who could honestly answer one.

import { useEffect, useRef, useState } from 'react';
import { saveResident } from '../core/actions';
import { clues } from '../core/lore';
import { NELL, NELL_ID, nellStage } from '../core/nell';
import { favourite } from '../core/pet';
import { choose, normMemory, startTalk, type ResidentDef, type TalkCtx, type TalkNode, type TalkStep } from '../core/resident';
import { petSpots } from '../core/roomplan';
import { ITEM_BY_ID } from '../core/catalog';
import { validSessions } from '../core/stats';
import { getStore, type Slices } from '../core/store';
import type { ReadCard } from './common';
import { MIN } from '../core/util';

export const RESIDENTS: Record<string, ResidentDef> = { [NELL_ID]: NELL };

/** What she is doing right now. Tests may pin it; otherwise it is the clock's business. */
export function activityNow(id: string, now: number): string {
  const forced = (window as unknown as { __qwForce?: Record<string, string> }).__qwForce?.[id];
  return forced ?? RESIDENTS[id].activityAt(now);
}

export function stageNow(s: Slices, now: number): number {
  return nellStage(normMemory(s.main.residents[NELL_ID]), now, s.main.lore.solvedAt);
}

export function talkCtx(id: string, now: number): TalkCtx {
  const st = getStore();
  const main = st.get('main');
  const hist = st.get('history');
  const done = validSessions(hist);
  const last = done[done.length - 1];
  const active = st.get('active').session;
  const c = clues(main, done.length);
  const comp = ITEM_BY_ID[main.prefs.companion];
  const fav = favourite(main.pet, petSpots(main.prefs.env, main.layout.slots));
  return {
    mem: normMemory(main.residents[id]),
    now,
    hour: new Date(now).getHours(),
    activity: activityNow(id, now),
    sessions: done.length,
    justFinished: !!last && now - last.endedAt < 15 * MIN,
    onBreak: active?.phase === 'break',
    daysAway: 0,
    clues: { sky: c.sky, wall: c.wall, book: c.book, plate: c.plate },
    solved: c.solved,
    solvedAt: main.lore.solvedAt,
    pet: comp && comp.id !== 'comp-none' && (comp.id === 'comp-cat' || comp.id === 'comp-fox') ? { name: comp.name.split(' ')[0], kind: comp.name.split(' ').pop() ?? 'cat', fav: fav?.label } : null,
    player: main.prefs.displayName,
  };
}

const DESK: string[] = [
  'The atlas lies open under blotting paper, weighted with a clean brick. The pages have dried into gentle waves.',
  'A soft brush, an eraser worn to a nub, a saucer of crumbs. In the margin of the open page, in small sharp pencil: “No. — V.”',
  'Needle, waxed thread, a row of neat new stitches along the spine. Between plates XIII and XV there is a clean stub, cut with a ruler.',
  'The atlas is shut inside the press. Beside it the tin stands open: tickets, a violet, a ferry boarding card.',
  'A sheet of tracing paper and a pencil sharpened to a needle. Eleven small stars, and four places where one has been rubbed out.',
  'Ordinary mending: a cookbook with a broken back. The atlas has gone to the stand by her chair.',
];

export function deskCard(s: Slices, now: number): ReadCard {
  const out = activityNow(NELL_ID, now) === 'out';
  return { kicker: 'In the nook', title: 'Nell’s desk', text: DESK[stageNow(s, now)], foot: out ? 'A card stands against the lamp: “Back shortly. Gone for bread. — N.”' : undefined };
}

export function atlasCard(): ReadCard {
  return { kicker: 'On the stand', title: 'Plate XIV — The Small Flame', text: 'Fourteen stars in soft pencil, and a ring at the wick with nothing in it. Underneath, in a different hand from the rest of the book: “Drawn back in. N. H. — with apologies to A. H.”' };
}

/** When she cannot be spoken to, say why, as something you can see. */
export function closedCard(id: string, s: Slices, now: number): ReadCard | null {
  const def = RESIDENTS[id];
  const a = def.activities[activityNow(id, now)];
  if (!a || a.open) return null;
  return { kicker: 'In the nook', title: def.name, text: a.describe({ stage: stageNow(s, now) }) };
}

export function TalkPanel({ id, onEffect, onClose }: { id: string; onEffect: (e: string) => void; onClose: () => void }) {
  const def = RESIDENTS[id];
  const [node, setNode] = useState<TalkNode | null>(null);
  const started = useRef(false);
  const turns = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const apply = (st: TalkStep) => {
    saveResident(id, st.mem);
    for (const e of st.effects) onEffect(e);
    turns.current++;
    if (st.node) setNode(st.node);
    else onClose();
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    apply(startTalk(def, talkCtx(id, Date.now())));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // Land on the first reply, not on "Leave".
    box.current?.querySelector<HTMLElement>('.talk-opts button')?.focus();
  }, [node]);
  if (!node) return null;
  const s = getStore().snapshot();
  const what = def.activities[activityNow(id, Date.now())]?.describe({ stage: stageNow(s, Date.now()) });
  return (
    <div ref={box} className="talk" role="dialog" aria-label={`Talking with ${def.name}`} data-testid="talk" data-node={node.id}>
      <div className="row between">
        <span className="kicker">{def.name}</span>
        <button className="btn small ghost" onClick={onClose} data-testid="talk-close">
          Leave
        </button>
      </div>
      {what && turns.current <= 1 && <span className="hint">{what}</span>}
      <div className="talk-lines" aria-live="polite">
        {node.lines.map((l, i) =>
          l.startsWith('~') ? (
            <p key={i} className="narr" data-testid="talk-line">
              {l.slice(1)}
            </p>
          ) : (
            <p key={i} data-testid="talk-line">
              {l}
            </p>
          ),
        )}
      </div>
      <div className="talk-opts">
        {node.options.map((o) => (
          <button key={o.id} className="btn small" onClick={() => apply(choose(def, talkCtx(id, Date.now()), node.id, o.id))} data-testid={`talk-opt-${o.id}`}>
            {o.label}
          </button>
        ))}
        {node.options.length === 0 && (
          <button className="btn small primary" onClick={onClose} data-testid="talk-done">
            Back to the room
          </button>
        )}
      </div>
    </div>
  );
}
