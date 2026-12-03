// Pixel art for the animals that visit (world/animals.ts). Each faces right; the world mirrors it.
// '.' = transparent; other characters index the palette. Feet sit on the last row.

/** Same shape as pixel/effects.ts Bitmap (kept here so the Node tools can import this file). */
export interface Bitmap {
  rows: string[];
  palette: Record<string, string>;
}

const OUT = '#3a2a35';

export const SPECIES = ['dog', 'cat', 'pigeon', 'penguin', 'squirrel'] as const;
export type Species = (typeof SPECIES)[number];
export type AnimalPose = 'walk1' | 'walk2' | 'sit' | 'sleep' | 'act';

const DOG_PAL = { o: OUT, T: '#d9a35a', D: '#a8743a', W: '#f6e7c1', E: OUT, N: OUT, R: '#d94a3a', Y: '#f2c94c', P: '#e8707f' };
const dogTop = [
  '............oo....',
  '...........oDDo...',
  '..........oTTTTo..',
  '..........oTETWToo',
  '..o.......oTTTWWNo',
  '.oTo.....ooTTTTPo.',
  '.oTTooooooRYRRoo..',
  '..oTTTTTTTTTTTo...',
  '..oTTTTTTTTWWTo...',
];
const DOG: Record<AnimalPose, string[]> = {
  // Near legs (T) and far legs (D) swap between spread and tucked.
  // Legs grow out from under the body: striding (near legs T apart), then tucked together.
  walk1: [...dogTop, '..oTooDo..oDooTo..', '.oTo..oDooDo..oTo.', '.ooo...oooo...ooo.'],
  walk2: [...dogTop, '...oTDo....oDTo...', '...oTDo....oDTo...', '...oooo....oooo...'],
  sit: [
    '............oo....',
    '...........oDDo...',
    '..........oTTTTo..',
    '..........oTETWToo',
    '..........oTTTWWNo',
    '.........ooTTTTPo.',
    '........oTRYRRoo..',
    '..oo...oTTTTTTo...',
    '.oTTo.oTTTTTWWo...',
    '..oTTTTTTTTTWWo...',
    '...oTTTTTTTTTTo...',
    '...oDDTTTTToTTo...',
    '...ooooooooooooo..',
  ],
  sleep: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..oo..............',
    '.oTTo.......oo....',
    '..oTTooooooDDoo...',
    '..oTTTTTTTTTTTTo..',
    '..oTTTTTTTTToETNo.',
    '..oDDTTTTTTTTTTo..',
    '..ooooooooooooo...',
  ],
  // Bark / bite: mouth open.
  act: [
    '............oo....',
    '...........oDDo...',
    '..........oTTTTo..',
    '..........oTETWToo',
    '..o.......oTTTWWNo',
    '.oTo.....ooTTToo..',
    '.oTTooooooRYRoPPo.',
    '..oTTTTTTTTTTTooo.',
    '..oTTTTTTTTWWTo...',
    '...oTDo....oDTo...',
    '...oTDo....oDTo...',
    '...oooo....oooo...',
  ],
};

const CAT_PAL = { o: OUT, G: '#8c8aa0', L: '#b9b7c9', E: '#9ad46a', P: '#e8a5a0', W: '#f6f1e9' };
const catTop = [
  '..........o..o.',
  '.........oGooGo',
  '.oo......oGGGGo',
  'oGo......oEGEGo',
  'oGo......oGPGGo',
  '.oGo....ooGWGo.',
  '..oGooooGGGGo..',
  '...oGGLGLGGGo..',
];
const CAT: Record<AnimalPose, string[]> = {
  walk1: [...catTop, '...oGo.oGooGo..', '...oo...oo.oo..'],
  walk2: [...catTop, '....oGoGo..oGo.', '....oo.oo...oo.'],
  sit: [
    '..........o..o.',
    '.........oGooGo',
    '.........oGGGGo',
    '.........oEGEGo',
    '.........oGPGGo',
    '.........oGWGo.',
    '........oGGGGo.',
    '..ooo..oGGLGGo.',
    '.oGGGooGGGLGGo.',
    '..oooGGGGGGGGo.',
    '.....ooooooooo.',
  ],
  sleep: [
    '...............',
    '...............',
    '...............',
    '...............',
    '...............',
    '...............',
    '.......o..o....',
    '..oooooGooGo...',
    '.oGGLGGGGGGGo..',
    '.oGGGGGGoGoGo..',
    '..ooooooooooo..',
  ],
  // Hiss: back up, tail up.
  act: [
    '.o........o..o.',
    'oGo......oGooGo',
    'oGo......oGGGGo',
    'oGo.oooooEGEGGo',
    '.oGoGGGGGGPGGo.',
    '..oGGLGLGGWWo..',
    '..oGGGGGGGGGo..',
    '..oGo.....oGo..',
    '..oGo.....oGo..',
    '..oo......oo...',
  ],
};

const PIGEON_PAL = { o: OUT, G: '#8a95a8', D: '#5f6a80', N: '#6fa89a', E: '#e8782e', B: '#2f2b3a', F: '#e8707f' };
const PIGEON: Record<AnimalPose, string[]> = {
  walk1: ['....oo.', '...oGBo', '...oNGEo'.slice(0, 7), 'ooooNGo', 'oDGGGGo', '.oDGGo.', '..oFo..', '..oo...'],
  walk2: ['....oo.', '...oGBo', '...oNGo', 'ooooNGo', 'oDGGGGo', '.oDGGo.', '..o.Fo.', '....oo.'],
  sit: ['.......', '....oo.', '...oGBo', 'ooooNGo', 'oDGGGGo', 'oDDGGGo', '.ooooo.', '.......'],
  sleep: ['.......', '.......', '....oo.', 'ooooGBo', 'oDGGGGo', 'oDDGGGo', '.ooooo.', '.......'],
  // Pecking: head down.
  act: ['.......', '.......', 'oooo...', 'oDGGoo.', 'oDGGNGo', '.oDGGBo', '..oFoEo', '..oo...'],
};
const PIGEON_FLY = ['oo...oo', 'oGo.oGo', '.oGoGo.', '.oNGBEo', '.oDGGo.', '..ooo..'];

const PENGUIN_PAL = { o: OUT, K: '#2f2b3a', W: '#f6f1e9', Y: '#f2a33a', E: OUT, R: '#d94a3a' };
const PENGUIN: Record<AnimalPose, string[]> = {
  walk1: ['..ooo..', '.oKKKo.', 'oKWEWKo', 'oKWWWYo', 'oKRRRKo', 'KKWWWKK', 'oKWWWKo', 'oKWWWKo', '.oKWKo.', '.oYoYo.', 'oYo..o.'],
  walk2: ['..ooo..', '.oKKKo.', 'oKWEWKo', 'oKWWWYo', 'oKRRRKo', 'KKWWWKK', 'oKWWWKo', 'oKWWWKo', '.oKWKo.', '.oYoYo.', '.o..oYo'],
  sit: ['.......', '..ooo..', '.oKKKo.', 'oKWEWKo', 'oKWWWYo', 'oKRRRKo', 'KKWWWKK', 'oKWWWKo', 'oKWWWKo', '.oKKKo.', '.oYYYo.'],
  sleep: ['.......', '.......', '.......', '.......', '.......', '...........', 'ooooooooooo', 'oKKKKKKKWWo'.slice(0, 11), 'KWWWWWWKKEY', 'oKRRRKKKKKo', '.ooooooooo.'],
  // Belly slide (lying down).
  act: ['...........', '...........', '...........', '...........', '...........', '...........', '...........', '.ooooooooo.', 'oKKKKKKKKEo', 'oWWWWWWRKKY', '.ooooooooo.'],
};

const SQUIRREL_PAL = { o: OUT, B: '#b8642a', L: '#e09a5a', E: OUT, A: '#7a4a2c', C: '#c98b4b' };
const SQUIRREL: Record<AnimalPose, string[]> = {
  walk1: ['.oo.......', 'oBBo...oo.', 'oBLBo.oBBo', 'oBLBooBEBo', '.oBBoBBBBo', '..oBBBLBo.', '..oBBBLo..', '..oBoBo...', '..oo.oo...'],
  walk2: ['.oo.......', 'oBBo...oo.', 'oBLBo.oBBo', 'oBLBooBEBo', '.oBBoBBBBo', '..oBBBLBo.', '..oBBBLo..', '...oBoBo..', '...oo.oo..'],
  sit: ['.oo....oo.', 'oBBo..oBBo', 'oBLBooBEBo', 'oBLBooBBBo', '.oBBoBLACo', '..oBBBLAo.', '..oBBBLo..', '..oBBBo...', '..ooooo...'],
  sleep: ['..........', '..........', '..........', '..........', '.ooo......', 'oBBBo.oo..', 'oBLLBoBBo.', 'oBLBBBEBBo', '.ooooooooo'],
  act: ['.oo....oo.', 'oBBo..oBBo', 'oBLBooBEBo', 'oBLBooBBBo', '.oBBoBLACo', '..oBBBLAo.', '..oBBBLo..', '..oBBBo...', '..ooooo...'],
};

const PALETTES: Record<Species, Record<string, string>> = {
  dog: DOG_PAL,
  cat: CAT_PAL,
  pigeon: PIGEON_PAL,
  penguin: PENGUIN_PAL,
  squirrel: SQUIRREL_PAL,
};
const ART: Record<Species, Record<AnimalPose, string[]>> = { dog: DOG, cat: CAT, pigeon: PIGEON, penguin: PENGUIN, squirrel: SQUIRREL };

export function animalBitmap(species: Species, pose: AnimalPose, flying = false): Bitmap {
  return { rows: flying && species === 'pigeon' ? PIGEON_FLY : ART[species][pose], palette: PALETTES[species] };
}

/** Extra bits: a bone to feed the dog, fish for the cat, a mango (cravings), a ring, cake, baby things. */
export const PROPS = {
  bone: { rows: ['oo...oo', 'oWooooWo'.slice(0, 7), '.oWWWWo', 'oWooooW'.slice(0, 7), 'oo...oo'], palette: { o: OUT, W: '#f6f1e9' } },
  fish: { rows: ['..ooo..o', '.oBBBooB', 'oEBBBBBo', '.oBBBooB', '..ooo..o'], palette: { o: OUT, B: '#9fd0d8', E: OUT } },
  mango: { rows: ['...G.', '.oooo', 'oYYOo', 'oYOOo', 'oOOOo', '.ooo.'], palette: { o: OUT, Y: '#f8d86a', O: '#f2a33a', G: '#6d8a6f' } },
  ring: { rows: ['.D.', 'oDo', 'Y.Y', 'oYo'], palette: { o: '#b8901a', D: '#bfe8ff', Y: '#f2c94c' } },
  // A bouquet: the suitor brings it.
  flowers: {
    rows: ['.R.P.', 'RYRPY', '.RGP.', 'oGGGo', '.oGo.', '.oGo.', '..o..'],
    palette: { o: OUT, R: '#e8707f', P: '#f4a8c0', Y: '#f2c94c', G: '#6d8a6f' },
  },
  cake: {
    rows: ['...R...', '...Y...', '.oWWWo.', '.oPPPo.', 'oWWWWWo', 'oPPPPPo', 'oWWWWWo', 'ooooooo'],
    palette: { o: OUT, W: '#fbf6ee', P: '#f4a8c0', R: '#e04848', Y: '#f2c94c' },
  },
  bundle: {
    rows: ['.ooooo.', 'oWWWWWo', 'oWSSSWo', 'oWSESWo', 'oWSSSWo', 'oWWWWWo', '.oWWWo.', '..ooo..'],
    palette: { o: OUT, W: '#fbf6ee', S: '#f5c9a6', E: OUT },
  },
  stork: {
    rows: [
      '......ooo.....',
      '.....oWWWoYYY.',
      '.....oWEWo....',
      'oo...oWWo.....',
      'oWWooWWWWo....',
      '.oWWWWWWWWo...',
      '..oKKWWWWWo...',
      '....oooooo....',
      '......Y.Y.....',
    ],
    palette: { o: OUT, W: '#fbf6ee', E: OUT, Y: '#f2a33a', K: '#2f2b3a' },
  },
  lantern: {
    rows: ['..o..', '.oYo.', 'oRYRo', 'oYYYo', 'oRYRo', 'oYYYo', '.oYo.', '..o..'],
    palette: { o: OUT, Y: '#f8d86a', R: '#d94a3a' },
  },
  balloon: { rows: ['.ooo.', 'oBBBo', 'oBWBo', 'oBBBo', '.oBo.', '..o..'], palette: { o: OUT, B: '#5b9fe0', W: '#cfe6ff' } },
  seeds: { rows: ['Y.y.Y.y', '.y.Y.y.', 'y.Y.y.Y'], palette: { Y: '#d9b25a', y: '#a8843a' } },
  nut: { rows: ['.oo.', 'oCCo', 'oBBo', 'oBBo', '.oo.'], palette: { o: OUT, C: '#7a4a2c', B: '#c98b4b' } },
  bottle: { rows: ['.ooo.', '.oNo.', 'oWWWo', 'oWBWo', 'oWBWo', 'oWWWo', '.ooo.'], palette: { o: OUT, N: '#e8a87c', W: '#f6f1e9', B: '#9fd0d8' } },
  coin: { rows: ['.ooo.', 'oYYYo', 'oYDYo', 'oYYYo', '.ooo.'], palette: { o: '#8a6a10', Y: '#f2c94c', D: '#b8901a' } },
  book: { rows: ['oooooo', 'oRRRRo', 'oRWWRo', 'oRRRRo', 'oooooo'], palette: { o: OUT, R: '#5b9fe0', W: '#f6f1e9' } },
  gamepad: { rows: ['.oooooo.', 'oGGGGGGo', 'oGWGGRGo', 'oGGGGGGo', '.oo..oo.'], palette: { o: OUT, G: '#3a3f55', W: '#f6f1e9', R: '#e8707f' } },
  ball: { rows: ['.ooo.', 'oYWYo', 'oYYYo', 'oWYYo', '.ooo.'], palette: { o: OUT, Y: '#c8e04a', W: '#f6f1e9' } },
  yarn: { rows: ['.ooo..', 'oRWRo.', 'oRRWo.', 'oWRRoo', '.ooo.o'], palette: { o: OUT, R: '#e8707f', W: '#f4a8c0' } },
  splash: { rows: ['B..B..B', '.B.B.B.', 'BBBBBBB', '.B.B.B.'], palette: { B: '#7fb8f0' } },
} satisfies Record<string, Bitmap>;
export type PropId = keyof typeof PROPS;

const canvasCache = new Map<string, HTMLCanvasElement>();

export function artCanvas(key: string, bmp: Bitmap): HTMLCanvasElement {
  const hit = canvasCache.get(key);
  if (hit) return hit;
  const h = bmp.rows.length;
  const w = Math.max(...bmp.rows.map((r) => r.length));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  bmp.rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const color = bmp.palette[ch];
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  canvasCache.set(key, c);
  return c;
}

/** A real little baby (held in their arms): face, a tuft of hair, a onesie. Calm, crying or asleep. */
export type BabyMood = 'calm' | 'cry' | 'sleep';

export function babyBitmap(kind: 'boy' | 'girl', mood: BabyMood, skin: string, hair: string): Bitmap {
  const eyes = mood === 'calm' ? '.oSESSSSESo.' : '.oScSSSScSo.';
  const mouth = mood === 'cry' ? '.oSSSMMSSSo.' : mood === 'sleep' ? '.oSSSSSSSSo.' : '.oSSSmmSSSo.';
  const cheeks = mood === 'cry' ? '.oRTSSSSTRo.' : '.oRSSSSSSRo.';
  const bow = kind === 'girl';
  return {
    rows: [
      bow ? '...PPoPP....' : '....oooo....',
      bow ? '...oPHPHo...' : '...oHHHHo...',
      '..oSHSSHSo..',
      '.oSSSSSSSSo.',
      eyes,
      cheeks,
      mouth,
      '..oSSSSSSo..',
      '.oBBBBBBBBo.',
      'oSBBBBBBBBSo',
      '.oBBBWWBBBo.',
      '.oBBBBBBBBo.',
      '..oBBo.oBBo.',
      '..ooo...ooo.',
    ],
    palette: {
      o: '#3a2a35', H: hair, S: skin, E: '#2f2b3a', c: '#7a5a5a', R: '#f4a8a8', m: '#c8606a', M: '#8a3a4a',
      T: '#9fd0f0', B: bow ? '#f4a8c0' : '#9fc4e8', W: '#fbf6ee', P: '#e8707f',
    },
  };
}
