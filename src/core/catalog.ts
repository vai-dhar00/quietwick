// Everything that can be owned. All of it is earned with focus time; nothing costs real money.

import type { EnvId } from './types';

export type ItemCategory = 'hair' | 'outfit' | 'hat' | 'glasses' | 'companion' | 'companionAcc' | 'decor' | 'theme';
export type SlotId = 'deskL' | 'deskR' | 'floorL' | 'floorR' | 'wall' | 'rug' | 'ceiling';

export interface Item {
  id: string;
  name: string;
  cat: ItemCategory;
  price: number; // 0 = owned from the start
  blurb: string;
  slot?: SlotId;
  minLevel?: number;
  swatch: string; // preview colour
  glyph: string; // preview glyph
}

export const SLOT_LABEL: Record<SlotId, string> = {
  deskL: 'Desk, left',
  deskR: 'Desk, right',
  floorL: 'Floor, left',
  floorR: 'Floor, right',
  wall: 'Wall',
  rug: 'Rug',
  ceiling: 'Overhead',
};

export const SKIN_TONES = ['#f6d7c0', '#eebf9d', '#d9a37c', '#b9805a', '#8d5a3b', '#5f3b27'];
export const HAIR_COLORS = ['#2b2230', '#5a3a2a', '#a3643a', '#e2b45f', '#c8553d', '#3f7f8c', '#8f6fc4', '#e9a1b8', '#e8e3da'];
export const OUTFIT_COLORS = ['#e07a5f', '#f2cc8f', '#81b29a', '#5b7fa6', '#8d6fb0', '#d98fa6', '#3d405b', '#f4f1de'];

export const ITEMS: Item[] = [
  // Hair
  { id: 'hair-soft', name: 'Soft bob', cat: 'hair', price: 0, blurb: 'Rounded and easy.', swatch: '#5a3a2a', glyph: '◠' },
  { id: 'hair-short', name: 'Short crop', cat: 'hair', price: 0, blurb: 'Out of your eyes.', swatch: '#2b2230', glyph: '◡' },
  { id: 'hair-bun', name: 'Top bun', cat: 'hair', price: 0, blurb: 'Study-session classic.', swatch: '#a3643a', glyph: '●' },
  { id: 'hair-spiky', name: 'Windswept', cat: 'hair', price: 60, blurb: 'A little dramatic.', swatch: '#3f7f8c', glyph: '✦' },
  { id: 'hair-long', name: 'Long waves', cat: 'hair', price: 80, blurb: 'Falls past the shoulders.', swatch: '#e2b45f', glyph: '≈' },
  { id: 'hair-puffs', name: 'Twin puffs', cat: 'hair', price: 80, blurb: 'Two clouds.', swatch: '#8f6fc4', glyph: '∞' },
  { id: 'hair-curly', name: 'Curly crown', cat: 'hair', price: 100, blurb: 'Big, soft curls.', swatch: '#c8553d', glyph: '❋' },

  // Outfits
  { id: 'outfit-sweater', name: 'Knit sweater', cat: 'outfit', price: 0, blurb: 'Warm and plain.', swatch: '#e07a5f', glyph: '▲' },
  { id: 'outfit-tee', name: 'Everyday tee', cat: 'outfit', price: 0, blurb: 'Short sleeves.', swatch: '#81b29a', glyph: '▼' },
  { id: 'outfit-hoodie', name: 'Big hoodie', cat: 'outfit', price: 90, blurb: 'Hood down, sleeves long.', swatch: '#5b7fa6', glyph: '◆' },
  { id: 'outfit-overalls', name: 'Overalls', cat: 'outfit', price: 120, blurb: 'Pockets for pencils.', swatch: '#3d405b', glyph: '▮' },
  { id: 'outfit-cardigan', name: 'Librarian cardigan', cat: 'outfit', price: 140, blurb: 'Buttons and a collar.', swatch: '#8d6fb0', glyph: '◈' },
  { id: 'outfit-scarf', name: 'Scarf & coat', cat: 'outfit', price: 180, blurb: 'For the cabin.', swatch: '#f2cc8f', glyph: '❖', minLevel: 3 },

  // Hats
  { id: 'hat-none', name: 'No hat', cat: 'hat', price: 0, blurb: '', swatch: '#3a2f45', glyph: '∅' },
  { id: 'hat-beanie', name: 'Beanie', cat: 'hat', price: 50, blurb: 'With a pom.', swatch: '#e07a5f', glyph: '◓' },
  { id: 'hat-headphones', name: 'Headphones', cat: 'hat', price: 110, blurb: 'Over-ear, lo-fi ready.', swatch: '#f4f1de', glyph: '∩' },
  { id: 'hat-beret', name: 'Beret', cat: 'hat', price: 90, blurb: 'Tilted.', swatch: '#8d6fb0', glyph: '◖' },
  { id: 'hat-wizard', name: 'Stargazer hat', cat: 'hat', price: 220, blurb: 'Pointed, with a star.', swatch: '#3d405b', glyph: '▲', minLevel: 4 },
  { id: 'hat-flower', name: 'Flower crown', cat: 'hat', price: 130, blurb: 'Tiny blooms.', swatch: '#d98fa6', glyph: '✿' },

  // Glasses
  { id: 'glasses-none', name: 'No glasses', cat: 'glasses', price: 0, blurb: '', swatch: '#3a2f45', glyph: '∅' },
  { id: 'glasses-round', name: 'Round frames', cat: 'glasses', price: 40, blurb: 'Thin wire.', swatch: '#f2cc8f', glyph: '○' },
  { id: 'glasses-square', name: 'Square frames', cat: 'glasses', price: 60, blurb: 'Bold and dark.', swatch: '#2b2230', glyph: '□' },

  // Companions
  { id: 'comp-none', name: 'No companion', cat: 'companion', price: 0, blurb: '', swatch: '#3a2f45', glyph: '∅' },
  { id: 'comp-cat', name: 'Pip the cat', cat: 'companion', price: 0, blurb: 'Naps when you focus for a while.', swatch: '#e9b872', glyph: '🐈' },
  { id: 'comp-fox', name: 'Rusk the fox', cat: 'companion', price: 160, blurb: 'Curls up by the desk.', swatch: '#e07a5f', glyph: '🦊' },
  { id: 'comp-owl', name: 'Moth the owl', cat: 'companion', price: 200, blurb: 'Blinks slowly. Judges nothing.', swatch: '#b39a7c', glyph: '🦉' },
  { id: 'comp-bot', name: 'Tock the robot', cat: 'companion', price: 260, blurb: 'A small lantern on legs.', swatch: '#9fc5c9', glyph: '🤖', minLevel: 3 },

  { id: 'acc-none', name: 'Nothing', cat: 'companionAcc', price: 0, blurb: '', swatch: '#3a2f45', glyph: '∅' },
  { id: 'acc-scarf', name: 'Tiny scarf', cat: 'companionAcc', price: 70, blurb: 'For your companion.', swatch: '#c8553d', glyph: '〰' },
  { id: 'acc-bow', name: 'Bow', cat: 'companionAcc', price: 60, blurb: 'Tied at the neck.', swatch: '#d98fa6', glyph: '⋈' },
  { id: 'acc-cap', name: 'Night cap', cat: 'companionAcc', price: 120, blurb: 'For long naps.', swatch: '#5b7fa6', glyph: '◗' },

  // Decor — desk
  { id: 'decor-succulent', name: 'Succulent', cat: 'decor', slot: 'deskL', price: 0, blurb: 'Asks for nothing.', swatch: '#81b29a', glyph: '❀' },
  { id: 'decor-mug', name: 'Steaming mug', cat: 'decor', slot: 'deskR', price: 30, blurb: 'Always warm.', swatch: '#f4f1de', glyph: '☕' },
  { id: 'decor-candle', name: 'Beeswax candle', cat: 'decor', slot: 'deskR', price: 45, blurb: 'A small steady flame.', swatch: '#f5a94e', glyph: '🕯' },
  { id: 'decor-hourglass', name: 'Hourglass', cat: 'decor', slot: 'deskL', price: 70, blurb: 'Sand that follows your timer.', swatch: '#e2b45f', glyph: '⧗' },
  { id: 'decor-globe', name: 'Desk globe', cat: 'decor', slot: 'deskL', price: 110, blurb: 'Spins slowly.', swatch: '#5b7fa6', glyph: '◍' },
  { id: 'decor-books', name: 'Book stack', cat: 'decor', slot: 'deskR', price: 55, blurb: 'Five you mean to read.', swatch: '#8d6fb0', glyph: '▤' },
  { id: 'decor-lavalamp', name: 'Glow lamp', cat: 'decor', slot: 'deskL', price: 150, blurb: 'Slow drifting light.', swatch: '#d98fa6', glyph: '◉' },
  { id: 'decor-terrarium', name: 'Moss terrarium', cat: 'decor', slot: 'deskR', price: 130, blurb: 'A forest in a jar.', swatch: '#6a9c78', glyph: '◒' },

  // Decor — floor
  { id: 'decor-teacup', name: 'Chipped teacup', cat: 'decor', slot: 'deskR', price: 15, blurb: 'Empty. It’s the thought.', swatch: '#f4f1de', glyph: '🍵' },
  { id: 'decor-pebbles', name: 'Three river stones', cat: 'decor', slot: 'deskL', price: 18, blurb: 'Smooth, cool, pointless. Perfect.', swatch: '#9aa3ad', glyph: '⬭' },
  { id: 'decor-pencils', name: 'Jar of pencils', cat: 'decor', slot: 'deskL', price: 20, blurb: 'Eleven. Two are sharp.', swatch: '#e2b45f', glyph: '✎' },
  { id: 'decor-postcard', name: 'Pinned postcard', cat: 'decor', slot: 'wall', price: 25, blurb: 'From somewhere you haven’t been yet.', swatch: '#93b4e6', glyph: '✉' },
  { id: 'decor-cushion', name: 'Floor cushion', cat: 'decor', slot: 'floorL', price: 60, blurb: 'You can sit on it. So can your companion.', swatch: '#8d6fb0', glyph: '◉' },
  { id: 'decor-catbasket', name: 'Wicker basket', cat: 'decor', slot: 'floorL', price: 75, blurb: 'A companion-sized place to nap.', swatch: '#c9a36a', glyph: '◡' },
  { id: 'decor-recordplayer', name: 'Record player', cat: 'decor', slot: 'floorL', price: 220, blurb: 'Click it to put a record on: crackle and a slow tune.', swatch: '#7c4a55', glyph: '💿' },
  { id: 'decor-monstera', name: 'Monstera', cat: 'decor', slot: 'floorL', price: 90, blurb: 'Big friendly leaves.', swatch: '#5e9c76', glyph: '♣' },
  { id: 'decor-fern', name: 'Hanging fern stand', cat: 'decor', slot: 'floorR', price: 80, blurb: 'Sways a little.', swatch: '#81b29a', glyph: '❦' },
  { id: 'decor-floorlamp', name: 'Paper floor lamp', cat: 'decor', slot: 'floorL', price: 140, blurb: 'A warm column of light. Click it to switch it on or off.', swatch: '#f2cc8f', glyph: '▯' },
  { id: 'decor-beanbag', name: 'Beanbag', cat: 'decor', slot: 'floorR', price: 120, blurb: 'For breaks. You can sit in it; so can your companion.', swatch: '#e07a5f', glyph: '⬬' },
  { id: 'decor-cattree', name: 'Climbing perch', cat: 'decor', slot: 'floorR', price: 170, blurb: 'Your companion climbs it, and naps at the top.', swatch: '#b39a7c', glyph: '♜' },
  { id: 'decor-telescope', name: 'Brass telescope', cat: 'decor', slot: 'floorL', price: 260, blurb: 'Points at your constellation. Look through it to open your sky.', swatch: '#caa45d', glyph: '⟋', minLevel: 4 },

  // Decor — wall
  { id: 'decor-moonphases', name: 'Moon phases', cat: 'decor', slot: 'wall', price: 75, blurb: 'Eight small moons.', swatch: '#e8e3da', glyph: '◐' },
  { id: 'decor-mountains', name: 'Mountain print', cat: 'decor', slot: 'wall', price: 95, blurb: 'Blue ridgelines.', swatch: '#5b7fa6', glyph: '⛰' },
  { id: 'decor-corkboard', name: 'Corkboard', cat: 'decor', slot: 'wall', price: 60, blurb: 'Pinned notes and string.', swatch: '#c9a36a', glyph: '▦' },
  { id: 'decor-starchart', name: 'Star chart', cat: 'decor', slot: 'wall', price: 160, blurb: 'Gold on midnight.', swatch: '#3d405b', glyph: '✧' },

  // Decor — rugs
  { id: 'decor-rug-moss', name: 'Moss rug', cat: 'decor', slot: 'rug', price: 0, blurb: 'Round and green.', swatch: '#6a9c78', glyph: '◯' },
  { id: 'decor-rug-sunset', name: 'Sunset rug', cat: 'decor', slot: 'rug', price: 100, blurb: 'Woven stripes.', swatch: '#e07a5f', glyph: '▭' },
  { id: 'decor-rug-star', name: 'Starfall rug', cat: 'decor', slot: 'rug', price: 150, blurb: 'Midnight with stars.', swatch: '#3d405b', glyph: '✶' },

  // Decor — overhead
  { id: 'decor-fairylights', name: 'Fairy lights', cat: 'decor', slot: 'ceiling', price: 85, blurb: 'A warm string along the wall.', swatch: '#f5d08a', glyph: '⁘' },
  { id: 'decor-lanterns', name: 'Paper lanterns', cat: 'decor', slot: 'ceiling', price: 150, blurb: 'Three floating glows.', swatch: '#f5a94e', glyph: '◎' },
  { id: 'decor-hangplants', name: 'Hanging planters', cat: 'decor', slot: 'ceiling', price: 120, blurb: 'Trailing ivy.', swatch: '#81b29a', glyph: '❧' },

  // Themes
  { id: 'theme-classic', name: 'As built', cat: 'theme', price: 0, blurb: "Each room's own colours.", swatch: '#6b4a3a', glyph: '▣' },
  { id: 'theme-sage', name: 'Sage & cream', cat: 'theme', price: 120, blurb: 'Soft green walls, pale floor.', swatch: '#9db59a', glyph: '▣' },
  { id: 'theme-rose', name: 'Dusk rose', cat: 'theme', price: 120, blurb: 'Warm pink plaster.', swatch: '#d7a39c', glyph: '▣' },
  { id: 'theme-ink', name: 'Ink & brass', cat: 'theme', price: 180, blurb: 'Deep blue with gold trim.', swatch: '#2f3a5c', glyph: '▣' },
];

export const ITEM_BY_ID: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

export const STARTER_ITEMS = ITEMS.filter((i) => i.price === 0).map((i) => i.id);

export interface EnvInfo {
  id: EnvId;
  name: string;
  blurb: string;
  minLevel: number;
  sounds: Record<string, number>;
  growth: string;
}

export const ENVS: EnvInfo[] = [
  {
    id: 'library',
    name: 'The Midnight Library',
    blurb: 'Tall windows, rain, and shelves that fill as you study.',
    minLevel: 1,
    sounds: { rain: 0.55, music: 0.3, pages: 0.15 },
    growth: 'Every completed session adds a book to the shelves.',
  },
  {
    id: 'cabin',
    name: 'The Mountain Cabin',
    blurb: 'A fireplace, snowfall, and a view of the ridge.',
    minLevel: 2,
    sounds: { fire: 0.55, wind: 0.25, music: 0.25 },
    growth: 'Every completed session stacks a log by the fire.',
  },
  {
    id: 'observatory',
    name: 'The Floating Observatory',
    blurb: 'Above the clouds, under your own constellation.',
    minLevel: 4,
    sounds: { wind: 0.2, music: 0.4, brown: 0.15 },
    growth: 'Every completed session lights a star in the dome.',
  },
];

export const ENV_BY_ID: Record<EnvId, EnvInfo> = Object.fromEntries(ENVS.map((e) => [e.id, e])) as Record<EnvId, EnvInfo>;
