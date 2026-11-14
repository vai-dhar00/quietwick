import { ENV_BY_ID } from '../core/catalog';
import { taskActualMs, validSessions } from '../core/stats';
import type { Slices } from '../core/store';
import type { EnvId } from '../core/types';
import { HOUR, fmtDuration } from '../core/util';
import { Sheet, ui } from './common';

/** Handcrafted, finite, and worth nothing but themselves. */
export const DISCOVERIES: Record<string, { title: string; text: string; where: string }> = {
  'companion-pats': { title: 'A well-loved companion', text: 'Five pats in a row. Your companion has decided you are acceptable.', where: 'At your feet' },
  'wall-stars': { title: 'The wall remembers', text: 'With the lamp out, a sky someone once painted on the wall shows through the paint — a small flame, drawn in stars.', where: 'Any room, in the dark' },
  book: { title: 'On the Keeping of Small Flames', text: 'A red book with gold bands. A pressed clover marks page 47, where one line is underlined: “A wick does not burn brighter for being watched.”', where: 'The Midnight Library' },
  photo: { title: 'The summer photograph', text: 'A faded photograph of this cabin in summer. Count the windows: the picture has one more than the room does.', where: 'The Mountain Cabin' },
};

const PLACE_NOTE: Record<EnvId, string> = {
  library: 'Rain on tall glass, and shelves that keep count for you.',
  cabin: 'Snow outside, a fire inside, and a woodpile that only grows.',
  observatory: 'Above the weather entirely. The stars here are yours.',
};

export function NotesPanel({ s }: { s: Slices }) {
  const found = s.main.secrets.filter((id) => DISCOVERIES[id]);
  const visited = (s.main.visited.length ? s.main.visited : [s.main.prefs.env]).filter((e): e is EnvId => e in ENV_BY_ID);
  const valid = validSessions(s.history);
  const total = valid.reduce((a, r) => a + r.focusMs, 0);
  const actual = taskActualMs(s.history);
  // The Study Trail, in miniature: finished tasks that took real time leave a line here.
  const made = s.main.tasks
    .filter((t) => t.done && (actual.get(t.id) ?? 0) >= HOUR)
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    .slice(0, 12);
  return (
    <Sheet title="Wick’s field notes" kicker="A small journal of this place" onClose={ui.close}>
      <p className="hint">Not a checklist. Nothing here earns anything, nothing expires, and it is fine to never fill it in.</p>

      <h4 className="sect">Places I’ve been</h4>
      <ul className="notes">
        {visited.map((e) => (
          <li key={e}>
            <strong>{ENV_BY_ID[e].name}</strong>
            <span>{PLACE_NOTE[e]}</span>
            <span className="hint">{valid.filter((r) => r.envId === e).length} sessions here</span>
          </li>
        ))}
      </ul>

      <h4 className="sect">Things I’ve found</h4>
      {found.length === 0 ? (
        <p className="note-blank">These pages are blank. The rooms have a few things in them that are not on any menu.</p>
      ) : (
        <ul className="notes">
          {found.map((id) => (
            <li key={id} data-testid={`note-${id}`}>
              <strong>{DISCOVERIES[id].title}</strong>
              <span>{DISCOVERIES[id].text}</span>
              <span className="hint">{DISCOVERIES[id].where}</span>
            </li>
          ))}
          <li className="note-blank">Some pages are still blank.</li>
        </ul>
      )}

      <h4 className="sect">Things I’ve made</h4>
      {valid.length === 0 ? (
        <p className="note-blank">Your first session will be the first line here.</p>
      ) : (
        <ul className="notes">
          <li>
            <strong>{fmtDuration(total)} of real work</strong>
            <span>
              Across {valid.length} session{valid.length === 1 ? '' : 's'}, since {new Date(valid[0].startedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}.
            </span>
          </li>
          {made.map((t) => {
            const p = s.main.projects.find((x) => x.id === t.projectId);
            return (
              <li key={t.id}>
                <strong>
                  <i className="swatch" style={{ background: p?.color ?? '#c9a36a' }} /> {t.title}
                </strong>
                <span>
                  Finished after {fmtDuration(actual.get(t.id) ?? 0)} of focus{p ? ` · ${p.name}` : ''}.
                </span>
              </li>
            );
          })}
          {made.length === 0 && <li className="note-blank">Finished tasks that took an hour or more of focus are remembered here.</li>}
        </ul>
      )}
    </Sheet>
  );
}
