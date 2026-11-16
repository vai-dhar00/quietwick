// Nell Harrowgate, keeper of the Quietwick reading room.
//
// She mends books, over-steeps her tea, loses the pencil that is in her hair,
// and is two winters into restoring a water-damaged star atlas. Her day follows
// the clock whether or not anyone is watching. Everything she says is below.

import { byVisit, cycle, type Greeting, type NodeDef, type OptDef, type ResidentDef, type TalkCtx } from './resident';
import type { ResidentMemory } from './types';
import { DAY, HOUR, dayKey, hashStr } from './util';

export const NELL_ID = 'nell';

/**
 * How far along the atlas is. Most of it moves with time and ordinary visits;
 * only the missing plate waits on what you notice.
 */
export function nellStage(mem: ResidentMemory, now: number, solvedAt?: number): number {
  if (solvedAt) {
    const since = mem.talks - Number(mem.facts.solvedTalks ?? mem.talks);
    return now - solvedAt > 20 * HOUR || since >= 2 ? 5 : 4;
  }
  if (!mem.met) return 0;
  return Math.min(3, Math.floor((now - mem.met) / (1.5 * DAY)) + Math.floor(mem.talks / 2));
}

function activityAt(now: number): string {
  const d = new Date(now);
  const hr = d.getHours();
  const min = d.getMinutes();
  const h = hashStr(`${dayKey(d)}:${hr * 2 + (min >= 30 ? 1 : 0)}`) % 100;
  if (hr >= 2 && hr < 6) return 'doze';
  if (hr === 12) return min >= 30 ? 'out' : 'tea';
  if (hr >= 6 && hr < 9) return h < 55 ? 'shelve' : h < 80 ? 'cart' : 'tea';
  if (hr >= 9 && hr < 12) return h < 60 ? 'restore' : h < 85 ? 'shelve' : 'cart';
  if (hr >= 13 && hr < 17) return h < 50 ? 'restore' : h < 70 ? 'rounds' : h < 88 ? 'shelve' : 'tea';
  if (hr >= 17 && hr < 20) return h < 45 ? 'read' : h < 75 ? 'restore' : 'cart';
  if (hr >= 20) return h < 55 ? 'restore' : h < 85 ? 'read' : 'tea';
  return h < 60 ? 'read' : 'restore';
}

const stageOf = (c: TalkCtx) => nellStage(c.mem, c.now, c.solvedAt);
const fact = (c: TalkCtx, k: string) => c.mem.facts[k];
const seen = (c: TalkCtx, id: string) => c.mem.seen[id] ?? 0;

// ---------------------------------------------------------------- greetings

const G = (id: string, prio: number, when: Greeting['when'], text: string | Greeting['text']): Greeting => ({ id, prio, when, text: typeof text === 'string' ? () => text : text });

const STUDY_LINE: Record<string, string> = {
  numbers: 'How are the numbers? Behaving, or the other thing?',
  words: 'How are the words coming? Don’t answer if it’s a sore subject.',
  code: 'Is the machine doing what you told it, or what you meant? I gather those differ.',
  bit: 'And what is it today — the numbers, the words, or the thing with the brackets?',
};

const GREETINGS: Greeting[] = [
  G('g.away', 9, (c) => c.daysAway >= 7, 'There you are. Nothing’s on fire and nothing’s overdue. Sit anywhere.'),
  G('g.after', 8, (c) => c.solved && seen(c, 'g.after') < 2, 'I keep putting the lamp out to look at that wall. The electricity people must think I’ve gone away.'),
  G('g.finished', 7, (c) => c.justFinished, 'I heard your chair go back. That particular scrape means somebody’s finished something.'),
  G('g.late', 6, (c) => c.hour >= 23 || c.hour < 4, 'It’s late. I’m not going to say anything about it. I’m here too.'),
  G('g.early', 6, (c) => c.hour >= 5 && c.hour < 7, 'Early. The radiators haven’t even started complaining yet.'),
  G('g.break', 5, (c) => c.onBreak, 'On a break? Good. The kettle’s just boiled, if you trust my kettle.'),
  G('g.coffee', 4, (c) => fact(c, 'drink') === 'coffee', 'Kettle’s on. For me. I’ve nothing to offer a coffee person except sympathy.'),
  G('g.tea2', 4, (c) => fact(c, 'drink') === 'tea', 'I’ve poured you one. It’s been stewing since you sat down, so it’ll be about right.'),
  G('g.study', 4, (c) => !!STUDY_LINE[fact(c, 'study')], (c) => STUDY_LINE[fact(c, 'study')]),
  G('g.dogear', 4, (c) => fact(c, 'margins') === 'dogear', 'I’ve counted the corners on everything since you told me. All flat. I’m choosing to be reassured.'),
  G('g.night', 4, (c) => fact(c, 'hours') === 'night' && c.hour >= 21, 'Our hours, then. The good ones.'),
  G('g.rounds', 3, (c) => c.activity === 'rounds', (c) => (c.sessions > 0 ? 'I’m only tidying. Your shelves are filling up, you know. I’ve started leaving gaps for you.' : 'I’m only tidying. Straightening spines that were already straight.')),
  G('g.shelve', 3, (c) => c.activity === 'shelve', 'Mind the cart. One of its wheels has ambitions.'),
  G('g.cart', 3, (c) => c.activity === 'cart', 'Somebody returned this one with a train ticket in it. Unused. I worry about that sort of thing.'),
  G('g.restore', 3, (c) => c.activity === 'restore', 'Don’t breathe on anything. — I’m joking. Mostly.'),
  G('g.tea', 3, (c) => c.activity === 'tea', 'You’ve caught me idle. Don’t tell the books.'),
  G('g.read', 3, (c) => c.activity === 'read', 'Hm? — Sorry. Chapter nine. It’s a very good chapter nine.'),
  G('g.cat', 2, (c) => !!c.pet, (c) => `Oh, good, it’s you. I thought it was ${c.pet!.name}.`),
  G('g.pencil', 2, () => true, 'Have you seen a pencil? Yellow. I had it a minute ago.'),
  G('g.rain', 1, () => true, 'Hello again. Still raining; I checked.'),
  G('g.plain', 1, () => true, (c) => (c.player ? `Hello, ${c.player}. Pull up anything that isn’t a first edition.` : 'Hello. Pull up anything that isn’t a first edition.')),
];

// ---------------------------------------------------------------- conversation

const BYES = ['Go on, then. It’ll all still be here.', 'Mind the cart on your way out.', 'Back to it. Both of us.', 'Off you go. I’ll be wherever the pencil is.'];
const back = (label = 'Something else…'): OptDef => ({ id: 'back', label, to: 'again' });
const bye = (label = 'I’ll let you get on.'): OptDef => ({ id: 'bye', label, to: 'bye' });

/** The question she asks today, if any: one at a time, never twice in one visit, never insisted on. */
function pending(c: TalkCtx): string | null {
  const order: [string, string, number][] = [
    ['q.study', 'study', 1],
    ['q.drink', 'drink', 2],
    ['q.margins', 'margins', 3],
    ['q.hours', 'hours', 4],
  ];
  if (c.mem.talks < 2) return null;
  for (const [node, key, fam] of order) {
    if (fact(c, key) !== undefined) continue;
    return c.mem.fam >= fam && seen(c, node) < 2 ? node : null;
  }
  return null;
}

function hubOptions(c: TalkCtx): OptDef[] {
  const o: OptDef[] = [];
  const st = stageOf(c);
  const { sky, wall, book, plate } = c.clues;
  if (plate && !c.solved) {
    if (sky && wall) o.push({ id: 'm.both', label: 'The stars on the wall and the stars in my sky are the same shape.', to: 'm.both' });
    else if (sky) o.push({ id: 'm.sky', label: 'I think your missing constellation is in my sky.', to: 'm.sky' });
    else if (wall) o.push({ id: 'm.wall', label: 'There are stars under the paint on the wall.', to: 'm.wall' });
  }
  o.push({ id: 'work', label: c.solved ? 'How is plate fourteen?' : seen(c, 'work') ? 'How’s the atlas?' : 'What are you working on?', to: 'work' });
  o.push({ id: 'place', label: seen(c, 'place') ? 'Tell me more about this place.' : 'What is this place, exactly?', to: 'place' });
  if (c.pet) o.push({ id: 'pet', label: `Has ${c.pet.name} been bothering you?`, to: 'pet' });
  if (seen(c, 'work') || st >= 3) o.push({ id: 'tin', label: seen(c, 'tin') ? 'How’s the tin?' : 'What’s in the tin?', to: 'tin' });
  if (book) o.push({ id: 'book', label: 'About that red book that sticks out…', to: 'book' });
  if (c.solved) o.push({ id: 'v', label: 'Who is “V.”?', to: 'v' });
  o.push(bye());
  return o;
}

const ask = (id: string, question: string, key: string, answers: [string, string, string][], skip: string): Record<string, NodeDef> => {
  const out: Record<string, NodeDef> = {
    [id]: {
      lines: () => [question],
      options: () => [...answers.map(([val, label]) => ({ id: val, label, to: `${id}.${val}`, set: { [key]: val } })), { id: 'skip', label: skip, to: 'again' }],
    },
  };
  for (const [val, , reply] of answers) out[`${id}.${val}`] = { lines: () => [reply], options: () => [back('Anyway…'), bye()] };
  return out;
};

const NODES: Record<string, NodeDef> = {
  meet: {
    lines: () => ['Oh — hello. You’re the one at the big desk. I’m Nell. I keep the books here, or they keep me; we’ve never settled it.', 'I don’t shush, I don’t hover, and I won’t ask how the work’s going unless you bring it up. Mostly you’ll hear me dropping things.'],
    options: () => [
      { id: 'hi', label: 'Nice to meet you, Nell.', to: 'meet.hi' },
      { id: 'what', label: 'What do you do back here?', to: 'meet.what' },
    ],
  },
  'meet.hi': {
    lines: () => ['Likewise. The kettle’s communal, the biscuits are not.', 'Come by when you’re not working. I’m usually here, and when I’m not there’s a card on the desk.'],
    options: (c) => hubOptions(c),
  },
  'meet.what': {
    lines: () => ['Mend things, mostly. People return books in conditions you wouldn’t believe. Jam. Once, a pressed fish.', 'And there’s the atlas — but that’s a longer answer. Ask me when I’ve both hands free.'],
    options: (c) => hubOptions(c),
  },
  hub: { lines: () => [], options: (c) => hubOptions(c) },
  again: { lines: (c) => [cycle(['Mm?', 'Go on.', 'What else?', 'I’m listening. Well — half.'], seen(c, 'again'))], options: (c) => hubOptions(c) },
  bye: { lines: (c) => [cycle(BYES, c.mem.talks)], options: () => [] },

  work: {
    lines: (c) => {
      const st = stageOf(c);
      const n = seen(c, 'work.' + st);
      switch (st) {
        case 0:
          return byVisit(
            [
              ['The atlas. It sat under a leak for most of a winter before anyone noticed — pages like wet bread.', 'For now I’m pressing them flat between blotters and waiting. Most of mending is waiting, and then not rushing the bit after.'],
              ['Still drying. You can’t hurry paper. People have tried; that’s how you get the other kind of book.'],
            ],
            n,
          );
        case 1:
          return byVisit(
            [
              ['Cleaning the plates. Soft brush, then a little eraser, then a long look.', 'Somebody wrote in the margins. Small sharp pencil, and every note is signed “V.” — who disagrees with the mapmaker about nearly everything. I’ve grown rather fond of V.'],
              ['More plates. More V. Today’s note says, in full: “No.” I’d give a lot to know what the question was.'],
            ],
            n,
          );
        case 2:
          return byVisit(
            [
              ['Re-sewing the binding. The old thread comes out like hair from a drain; you don’t want details.', 'And I’ve found something. Plate fourteen wasn’t washed out. It was cut. One clean line close to the gutter, with a ruler. Somebody took that page out on purpose and was neat about it.'],
              ['Still sewing. Still thinking about that cut. You don’t use a ruler on something you’re angry with.'],
            ],
            n,
          );
        case 3:
          return byVisit(
            [
              ['The binding’s done. She’s under weights for a week and I’m not allowed to look.', 'I’ve stopped expecting to find fourteen. I’ve started rather liking the gap. Don’t tell anyone; it’s unprofessional.'],
              ['Under weights. I’ve taken up my tin again in the meantime. It’s that or watch a book be heavy.'],
            ],
            n,
          );
        case 4:
          return byVisit(
            [
              ['Plate fourteen. In pencil — I’m copying it off the wall at night with the lamp out, like a burglar.', 'I keep getting the wick wrong. She drew it leaning; I keep straightening it. Thirty years of shelving does that to a person.'],
              ['Eleven stars in, three to go. I’ve rubbed the fourth one out six times. It’s the paper I feel sorry for.'],
            ],
            n,
          );
        default:
          return byVisit(
            [
              ['Finished. She’s on the stand, open at fourteen. First time that book has had forty plates since before I was born.', 'I left the pencil unfixed. If Ada wants to rub it out, she’ll find a way.'],
              ['Done, and I’ve nothing to mend but ordinary books. It’s very peaceful. I give it a fortnight.'],
            ],
            n,
          );
      }
    },
    options: (c) => {
      const st = stageOf(c);
      const o: OptDef[] = [];
      if (!c.solved && st >= 1 && c.mem.fam >= 2 && !c.clues.plate) o.push({ id: 'plate', label: 'Is anything missing from it?', to: 'plate' });
      else if (!c.solved && c.clues.plate) o.push({ id: 'plate', label: 'Tell me about plate fourteen again.', to: 'plate' });
      return [...o, back(), bye()];
    },
    effects: (c) => ['seen:work.' + stageOf(c)],
  },
  plate: {
    lines: (c) =>
      seen(c, 'plate')
        ? ['Forty plates in the index, thirty-nine in the book. Number fourteen: “The Small Flame”. Fourteen stars, the index says, and not one word about where.']
        : ['Funny you should ask. The index at the back lists forty plates. I have thirty-nine.', 'Number fourteen. The index calls it “The Small Flame”, gives a count — fourteen stars — and that’s all. No coordinates, no season. Every other constellation in here I can find in any star book in the building. Not that one.'],
    options: () => [
      { id: 'flood', label: 'Lost in the leak?', to: 'plate.flood' },
      { id: 'shape', label: 'What does a small flame look like, in stars?', to: 'plate.shape' },
      back(),
    ],
    effects: () => ['clue:plate'],
  },
  'plate.flood': {
    lines: (c) => (stageOf(c) >= 2 ? ['I thought so, until I saw the stub. Cut, not torn. Somebody wanted it gone and wanted the rest left tidy.'] : ['That’s what I’ve assumed. I’m not sure why I’ve stopped assuming it.']),
    options: () => [back(), bye()],
  },
  'plate.shape': {
    lines: () => ['I’ve no idea. That’s rather the trouble.', 'I’d know it if I saw it, I think. Fourteen of anything is a number you can count.'],
    options: () => [back(), bye()],
  },

  place: {
    lines: (c) =>
      byVisit(
        [
          ['It was a night school, to begin with. For people who worked all day and wanted something else by evening — clerks, a great many seamstresses, one very determined chimney sweep.', 'The rule was one lamp in that window for as long as anybody was still working inside. Lamplighters’ byelaws, number nine. It’s on the shelf, if you like rules.'],
          ['They called the reading room the Quiet Wick, after the lamp. Then the street. Then everyone forgot which came first.', 'The school closed. The lamp didn’t, particularly. Somebody always seems to be working late in here. Present company included.'],
          ['The first keeper was a woman called Ada. Kept the lamp, kept the register, wrote one small stern book about it that nobody borrows.', 'She was my grandmother, as it happens. I didn’t get the job that way — I got it because nobody else applied. I’ve decided not to mind which.'],
          [c.solved ? 'You know what I know. More than I did, in fact. I’m still deciding how I feel about that.' : 'You know what I know, mostly. The rest is in the register, and the register has a great many ticks in it and very few explanations.'],
        ],
        seen(c, 'place'),
      ),
    options: () => [back(), bye()],
  },

  pet: {
    lines: (c) => {
      const p = c.pet!;
      return byVisit(
        [
          [`${p.name} and I have an understanding. I don’t move ${p.name} off the returns cart, and ${p.name} doesn’t look at me like that.`, 'Very good company, though. Has never once asked what I’m reading.'],
          [p.fav ? `${p.name} has taken to sitting ${p.fav}. I don’t know what changed. I don’t think ${p.name} does either.` : `${p.name} patrols. Round the shelves, under the desk, window, back again. Very thorough. Finds nothing, every time.`],
          [`I looked up from the atlas yesterday and ${p.name} was simply watching the rain. For an hour. I’ve known scholars with less concentration.`],
          [p.fav ? `Still ${p.fav}, last I looked. I’ve stopped trying to understand it.` : `Asleep somewhere, I should think. ${p.name} keeps better hours than either of us.`],
        ],
        seen(c, 'pet'),
      );
    },
    options: () => [back(), bye()],
  },

  tin: {
    lines: (c) => {
      const k = fact(c, 'keepsake');
      if (!seen(c, 'tin')) return ['Bookmarks. Not real ones — the things people leave in books and forget. Bus tickets. A pressed violet. A shopping list that just says “NOT the green one.”', 'I keep them. Somebody was in the middle of something. That seems worth a tin.'];
      if (k && k !== 'none') return [`How’s the ${k === 'ticket' ? 'ticket' : k === 'violet' ? 'violet' : 'shopping list'} holding up? No — don’t tell me if you’ve lost it. Let me assume.`];
      if (c.mem.fam >= 3 && !k) return ['A hundred and twelve, as of this morning. I’ve more than I can catalogue.', 'Take one. Go on — they like being used.'];
      return ['A hundred and twelve, as of this morning. The newest is a boarding card for a ferry. I’d like to think they caught it.'];
    },
    options: (c) => {
      if (seen(c, 'tin') && c.mem.fam >= 3 && !fact(c, 'keepsake')) {
        return [
          { id: 'ticket', label: 'The bus ticket, never used.', to: 'tin.ticket', set: { keepsake: 'ticket' } },
          { id: 'violet', label: 'The pressed violet.', to: 'tin.violet', set: { keepsake: 'violet' } },
          { id: 'list', label: 'The shopping list.', to: 'tin.list', set: { keepsake: 'list' } },
          { id: 'none', label: 'I couldn’t. They’re yours.', to: 'tin.none', set: { keepsake: 'none' } },
        ];
      }
      return [back(), bye()];
    },
  },
  'tin.ticket': { lines: () => ['Good choice. Somebody decided not to go somewhere. I like to think it worked out.'], options: () => [back(), bye()], effects: () => ['keepsake:ticket'] },
  'tin.violet': { lines: () => ['Careful, it’s older than both of us. It was marking a page about drainage, which I’ve never understood.'], options: () => [back(), bye()], effects: () => ['keepsake:violet'] },
  'tin.list': { lines: () => ['“NOT the green one.” Words to live by. I do hope they got the right one.'], options: () => [back(), bye()], effects: () => ['keepsake:list'] },
  'tin.none': { lines: () => ['Suit yourself. It isn’t going anywhere. Nothing in here does.'], options: () => [back(), bye()] },

  book: {
    lines: (c) => {
      const ada = seen(c, 'place') >= 3 || c.solved;
      const a = ['“On the Keeping of Small Flames”? It works its way out of the shelf. I push it back in every Thursday.', 'Small stern book. Nobody borrows it. I’ve read it nine times and I still couldn’t tell you whether it’s about lamps.'];
      return ada ? [...a, '“A. H.” on the spine. Ada Harrowgate. She’d be livid it’s shelved under Household.'] : a;
    },
    options: () => [back(), bye()],
  },

  // ---- the missing plate
  'm.sky': {
    lines: () => ['Fourteen stars? That aren’t yours?', '…I’ve looked for it for two winters. It isn’t in mine. Whatever you’re seeing, I can’t copy it from up there.', 'There’s one more line under fourteen in the index. I’d taken it for a joke. “Kept where the lamp can’t find it.”'],
    options: () => [back(), bye()],
    effects: () => ['clue:riddle'],
  },
  'm.wall': {
    lines: () => ['Under the — in here?', 'That wall’s been Reading Room Green since before I had a key. If there’s something under it, it could be anybody’s stencil. I’d need to know it was the same figure, and I’ve nothing to check it against.', 'The index says the Small Flame “can still be seen by those who keep working under it.” I always took that for sentiment.'],
    options: () => [back(), bye()],
    effects: () => ['clue:sentiment'],
  },
  'm.both': {
    lines: () => ['Say that again, slowly.', '…How many? On the wall. Don’t guess.'],
    options: (c) => [
      { id: 'n12', label: 'Twelve.', to: 'm.wrong' },
      { id: 'n14', label: 'Fourteen.', to: 'm.s1', set: { solvedTalks: String(c.mem.talks) } },
      { id: 'n16', label: 'Sixteen.', to: 'm.wrong' },
    ],
  },
  'm.wrong': {
    lines: () => ['Then it isn’t mine.', '— Count again, would you? Lamp out. I’ll put the kettle on; it’s that sort of evening.'],
    options: () => [back(), bye()],
  },
  'm.s1': {
    lines: () => ['Fourteen.', '~Nell doesn’t say anything else. She walks to your desk, puts the lamp out herself, and stands in front of the wall for a long time.'],
    options: () => [{ id: 'wait', label: '(Wait.)', to: 'm.s2' }],
    effects: () => ['lamp:off', 'go:wall'],
  },
  'm.s2': {
    lines: () => ['I painted that wall.', 'I was nineteen. The trust paid by the hour and the colour was called Reading Room Green. There were pale marks in the plaster and I thought it was damp. I gave it two coats.'],
    options: () => [{ id: 'who', label: 'Who put them there?', to: 'm.s3' }],
  },
  'm.s3': {
    lines: () => ['Ada. My grandmother. She used to tell me she’d put a new constellation in the sky, and I thought it was a thing you say to children.', 'She didn’t put it in the sky. She put it on the wall — one star for everyone who finished what they came here to do. Then she cut the plate out of her own atlas, so nobody could look it up instead of looking up.'],
    options: () => [{ id: 'and', label: 'And you’ve been restoring the page she removed.', to: 'm.s4' }],
  },
  'm.s4': {
    lines: () => ['~She laughs, once.', 'Two winters. Trying to put back the one page she didn’t want put back.', 'I’m going to draw it in anyway. Pencil. She’d allow pencil.', '…There’s a fifteenth mark, you know. Just a ring, no star in it. Right at the wick. I don’t think it’s a mistake, and I don’t think it’s for me.'],
    options: () => [
      { id: 'why', label: 'Why does it show in my sky and not yours?', to: 'm.s5' },
      { id: 'leave', label: '(Leave her with it.)', to: null },
    ],
    effects: () => ['solve'],
  },
  'm.s5': {
    lines: () => ['I couldn’t tell you. I’m a librarian, not an astronomer.', 'I know an astronomer. She signs things “V.” and has never once answered a letter. Perhaps she’ll answer this one.'],
    options: () => [{ id: 'leave', label: '(Leave her with it.)', to: null }],
  },
  v: {
    lines: (c) =>
      byVisit(
        [
          ['Up at the observatory, I believe. Or was. The letters don’t come back, which means somebody is collecting them.', 'She disagreed with everything in that atlas except plate fourteen. Next to the stub where it was cut there’s one note. It says: “Leave it. She’s right.”', 'I haven’t decided what to do about that yet.'],
          ['No reply. I didn’t expect one. I’ve written again anyway; it’s nice to have someone to disagree with.'],
        ],
        seen(c, 'v'),
      ),
    options: () => [back(), bye()],
  },

  ...ask(
    'q.study',
    '…What is it you’re doing over there, if it isn’t rude? I only ever see the back of your head.',
    'study',
    [
      ['numbers', 'Numbers, mostly.', 'Ah. I respect numbers. We’re not close.'],
      ['words', 'Words — reading and writing.', 'Then you’re in the right building.'],
      ['code', 'Code.', 'I’m told that’s also words, but stricter. Like Latin with consequences.'],
      ['bit', 'A bit of everything.', 'The honest answer. Nobody’s ever doing one thing.'],
    ],
    'Just saying hello.',
  ),
  ...ask(
    'q.drink',
    'Do you take tea? I’m making it either way.',
    'drink',
    [
      ['tea', 'Yes, please.', 'Good. Milk’s in the jug that says “ink”. It’s a long story and it isn’t interesting.'],
      ['coffee', 'Coffee, really.', 'I’ll try not to hold it against you. I’ll fail, but quietly.'],
      ['neither', 'Neither, thanks.', 'More for me. I wasn’t going to say it, but: more for me.'],
    ],
    'Not just now.',
  ),
  ...ask(
    'q.margins',
    'Settle something for me. Do you write in your books?',
    'margins',
    [
      ['margins', 'In the margins, yes.', 'Good. Marginalia is conversation. I’ve met some of my favourite people in margins.'],
      ['dogear', 'I fold the corners down.', '…I’m going to pretend I didn’t hear that, and we’re going to stay friends.'],
      ['clean', 'Never. Not a mark.', 'Tidy. A little lonely for the book, but tidy.'],
    ],
    'I plead the fifth.',
  ),
  ...ask(
    'q.hours',
    'Are you a morning person, or one of mine?',
    'hours',
    [
      ['morning', 'Mornings.', 'I’ve heard of those. Do let me know what they’re like.'],
      ['night', 'Nights.', 'Thought so. You’ve the look.'],
      ['any', 'Whenever the work is.', 'Sensible. Annoyingly.'],
    ],
    'Depends on the day.',
  ),
};

export const NELL: ResidentDef = {
  id: NELL_ID,
  name: 'Nell',
  activityAt,
  activities: {
    shelve: { station: 'shelves', open: true, describe: () => 'Nell is shelving returns, reading the first line of each before it goes back.' },
    cart: { station: 'cart', open: true, describe: () => 'Nell is sorting the returns cart into an order only she understands.' },
    restore: {
      station: 'stool',
      open: true,
      describe: ({ stage }) => (stage >= 5 ? 'Nell is at her desk mending an ordinary book, and humming, slightly flat.' : stage === 4 ? 'Nell is at her desk drawing, very lightly, in pencil.' : 'Nell is at her desk, easing a page of the old atlas flat with a bone folder.'),
    },
    tea: { station: 'chair', open: true, describe: () => 'Nell is having tea. The pot has been stewing for some time, on purpose.' },
    read: { station: 'chair', open: true, describe: () => 'Nell is reading in her chair, one finger keeping a second place further on.' },
    rounds: { station: 'rounds', open: true, describe: () => 'Nell is at the big shelves, straightening spines that were already straight.' },
    doze: { station: 'chair', open: false, describe: () => 'Nell has fallen asleep in her chair with a book open on her knee. Best left.' },
    out: { station: 'out', open: false, describe: () => 'Nell is out. A card on her desk reads: “Back shortly. Gone for bread. — N.”' },
  },
  greetings: GREETINGS,
  nodes: NODES,
  entry: (c) => (c.mem.talks <= 1 && !c.mem.seen.meet ? 'meet' : (pending(c) ?? 'hub')),
};

/** Small things she has given you, for the field notes. */
export const KEEPSAKES: Record<string, string> = {
  ticket: 'A bus ticket, never used. Somebody decided not to go somewhere.',
  violet: 'A pressed violet, older than either of you. It was marking a page about drainage.',
  list: 'A shopping list that says only: “NOT the green one.”',
};
