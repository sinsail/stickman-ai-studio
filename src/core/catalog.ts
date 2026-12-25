/**
 * The visual vocabulary of the studio. This file is the single source of truth:
 * the renderer draws these, the director prompt lists these, and the validator checks against these.
 */
export const COLORS = {
  ink: '#1B1B1F', paper: '#FFFDF7', white: '#FFFFFF', gray: '#B9BCC4',
  orange: '#FF6B2C', blue: '#2F80ED', yellow: '#FFC533', green: '#22B573',
  red: '#EB3B4B', purple: '#8B5CF6', pink: '#FF7AB6', teal: '#14B8A6',
} as const;
export type ColorName = keyof typeof COLORS;
export const COLOR_NAMES = Object.keys(COLORS) as ColorName[];
export const color = (c?: string, fallback: ColorName = 'orange'): string =>
  c && c in COLORS ? COLORS[c as ColorName] : c && /^#[0-9a-f]{6}$/i.test(c) ? c : COLORS[fallback];

export const EXPRESSIONS = [
  'neutral', 'happy', 'excited', 'surprised', 'shocked', 'confused', 'thinking', 'sad', 'crying', 'angry',
  'scared', 'smug', 'laughing', 'bored', 'sleepy', 'determined', 'love', 'dizzy', 'skeptical', 'embarrassed',
] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export const EMOTIONS = ['neutral', 'excited', 'curious', 'dramatic', 'playful', 'serious', 'warm', 'whisper', 'urgent', 'sarcastic'] as const;
export type Emotion = (typeof EMOTIONS)[number];

/** Character verbs. hold: runs until the character's next action. dur: natural length of a one-shot (seconds). */
export const CHARACTER_ACTIONS: Record<string, { hold?: boolean; dur?: number; face: Expression; doc: string; move?: boolean }> = {
  idle: { hold: true, face: 'neutral', doc: 'stand and breathe' },
  talk: { hold: true, face: 'happy', doc: 'gesture while talking' },
  explain: { hold: true, face: 'happy', doc: 'present with open hands' },
  think: { hold: true, face: 'thinking', doc: 'hand on chin' },
  walk: { move: true, face: 'happy', doc: 'walk to x (needs "to")' },
  run: { move: true, face: 'determined', doc: 'run to x (needs "to")' },
  sneak: { move: true, face: 'smug', doc: 'tiptoe to x (needs "to")' },
  exit: { move: true, face: 'neutral', doc: 'run off screen; "to": "left" or "right"' },
  point: { hold: true, face: 'excited', doc: 'point at "to" (an id)' },
  look: { dur: 0, face: 'neutral', doc: 'turn the eyes to "to" (an id, up, down, left, right, camera)' },
  jump: { dur: 0.95, face: 'excited', doc: 'jump on the spot' },
  surprised: { dur: 1.6, face: 'surprised', doc: 'recoil, arms fly out' },
  shock: { dur: 2.2, face: 'shocked', doc: 'hands on cheeks, trembling' },
  laugh: { dur: 2.4, face: 'laughing', doc: 'belly laugh' },
  celebrate: { dur: 2.6, face: 'excited', doc: 'jump with arms up' },
  dance: { hold: true, face: 'happy', doc: 'goofy dance' },
  wave: { dur: 1.8, face: 'happy', doc: 'wave hello' },
  shrug: { dur: 1.8, face: 'confused', doc: 'shrug' },
  scratch: { dur: 2.2, face: 'confused', doc: 'scratch head' },
  facepalm: { dur: 2.2, face: 'embarrassed', doc: 'facepalm' },
  panic: { hold: true, face: 'scared', doc: 'flail arms' },
  cry: { hold: true, face: 'crying', doc: 'sob' },
  angry: { hold: true, face: 'angry', doc: 'stomp, fists' },
  scared: { hold: true, face: 'scared', doc: 'crouch and tremble' },
  type: { hold: true, face: 'determined', doc: 'type on a keyboard / work with hands' },
  push: { hold: true, face: 'determined', doc: 'push something heavy' },
  pull: { hold: true, face: 'determined', doc: 'pull something heavy' },
  lift: { hold: true, face: 'determined', doc: 'hold something above the head' },
  carry: { hold: true, face: 'determined', doc: 'hold something in front' },
  throw: { dur: 0.9, face: 'determined', doc: 'throwing motion' },
  kick: { dur: 0.8, face: 'determined', doc: 'kick' },
  sit: { hold: true, face: 'neutral', doc: 'sit on a stool' },
  sleep: { hold: true, face: 'sleepy', doc: 'doze off sitting, Zzz' },
  fall: { dur: 2.2, face: 'dizzy', doc: 'fall flat, then get up' },
  nod: { dur: 1.1, face: 'happy', doc: 'nod yes' },
  shakehead: { dur: 1.3, face: 'skeptical', doc: 'shake head no' },
  clap: { dur: 2, face: 'happy', doc: 'applaud' },
  flex: { dur: 2, face: 'smug', doc: 'flex muscles' },
  bow: { dur: 1.6, face: 'happy', doc: 'take a bow' },
  stomp: { dur: 1.2, face: 'angry', doc: 'stomp' },
  dab: { dur: 1.4, face: 'smug', doc: 'dab' },
};
/** Verbs that change a character without being a body pose. */
export const CHARACTER_MODIFIERS: Record<string, string> = {
  express: 'change face only; "expression"',
  emote: 'comic symbol over the head; "text": one of ! ? !! sweat stars hearts anger zzz idea music sparkle dots',
  say: 'speech bubble; "text" (max 9 words), "style": speech | thought | shout',
  costume: 'change outfit; "text": one of the costumes, or none',
  face: 'turn body; "to": left | right | an id',
};
export const PROP_ACTIONS: Record<string, string> = {
  appear: 'enter the scene; "style": pop | drop | rise | slide-left | slide-right | fade',
  hide: 'leave with a pop',
  move: 'travel to "to" (x number, or an id); optional "y"; "style": "arc" to fly',
  transform: 'morph into another prop type; "into": type; optional "text" label, "color"',
  grow: 'scale by "amount" (e.g. 1.6)',
  shrink: 'scale by "amount" (e.g. 0.5)',
  shake: 'shake for "dur"', spin: 'spin once', bounce: 'bounce', wobble: 'keep wobbling', float: 'hover continuously',
  glow: 'glowing halo in "color"', explode: 'burst into bits', pulse: 'heartbeat pulse',
  fill: 'fill level to "amount" 0..1 (battery, jar, gauge, thermometer, progress)',
  count: 'group size changes to "amount"', label: 'change its label to "text"',
  attach: 'stick to a character\'s hand; "to": character id', drop: 'let go, falls to the ground',
  cross: 'big red X over it', check: 'big green tick over it',
};
export const DIAGRAM_ACTIONS: Record<string, string> = {
  highlight: 'emphasise item number "amount" (1-based)', update: 'change item number "amount" to value "value"', hide: 'remove',
};
export const CAMERA_ACTIONS: Record<string, string> = {
  zoom: 'move in on "to" (an id or x) at "amount" 1.1-2.4', pan: 'slide to "to"', follow: 'track character "to"',
  reset: 'full stage view', punch: 'sudden snap zoom on "to" (comic emphasis)', shake: 'impact shake',
};

export const PROP_TYPES: Record<string, string> = {
  box: 'cardboard package', truck: 'delivery truck', car: 'car', rocket: 'rocket', plane: 'paper plane', bike: 'bicycle', boat: 'boat',
  computer: 'desktop computer (label shows on screen)', laptop: 'laptop', phone: 'smartphone (label on screen)', server: 'server rack', chip: 'computer chip', robot: 'friendly robot', camera: 'camera', tv: 'television',
  datablock: 'glowing data cube', token: 'word tile (label is the word)', card: 'plain card (label)', sign: 'wooden sign (label)', document: 'document', book: 'book', books: 'stack of books', envelope: 'letter', map: 'map', chart: 'chart on an easel', calendar: 'calendar', newspaper: 'newspaper',
  brain: 'brain', bulb: 'light bulb', gear: 'gear', magnifier: 'magnifying glass', key: 'key', lock: 'padlock', shield: 'shield', magnet: 'magnet', puzzle: 'puzzle piece', target: 'archery target', trophy: 'trophy', medal: 'medal', crown: 'crown', flag: 'flag',
  coin: 'coin', money: 'cash stack', moneybag: 'money bag', piggybank: 'piggy bank', bank: 'bank building', shop: 'shop', house: 'house', factory: 'factory', skyscraper: 'office tower', castle: 'castle',
  clock: 'clock', hourglass: 'hourglass', battery: 'battery (fillable)', plug: 'power plug', jar: 'glass jar (empty unless you set fill 0..1)', gauge: 'dial gauge (fillable)', thermometer: 'thermometer (fillable)', progress: 'progress bar (fillable)', scale: 'balance scale', machine: 'mystery machine with a funnel (label)', button: 'big red button (label)', lever: 'switch lever',
  cloud: 'cloud', sun: 'sun', moon: 'moon', star: 'star', planet: 'planet', earth: 'the Earth', tree: 'tree', plant: 'sprout in a pot', flower: 'flower', mountain: 'mountain', fire: 'fire', drop: 'water drop', bolt: 'lightning bolt', snowflake: 'snowflake', rock: 'boulder', wave: 'ocean wave',
  heart: 'heart', skull: 'skull', bomb: 'bomb', virus: 'virus', cell: 'living cell', dna: 'DNA helix', atom: 'atom', pill: 'pill', flask: 'lab flask', microscope: 'microscope', bug: 'bug',
  apple: 'apple', pizza: 'pizza', burger: 'burger', cake: 'cake', coffee: 'coffee cup', banana: 'banana', chef_pot: 'cooking pot', cat: 'cat', dog: 'dog', fish: 'fish', bird: 'bird', duck: 'rubber duck',
  ball: 'ball', dice: 'dice', gift: 'gift', balloon: 'balloon', umbrella: 'umbrella', hammer: 'hammer', wrench: 'wrench', megaphone: 'megaphone', guitar: 'guitar', door: 'door', ladder: 'ladder', desk: 'desk', chair: 'chair', bed: 'bed', wall: 'brick wall', bridge: 'bridge', stairs: 'stairs', bin: 'trash bin', cart: 'shopping cart', bucket: 'bucket',
  question: 'big question mark', exclaim: 'big exclamation mark', arrow: 'big arrow', cross: 'red X', check: 'green tick', bubble: 'chat bubble (label)', eye: 'eye', speaker: 'loudspeaker', link: 'chain link',
  custom: 'your own drawing: supply "shapes"',
};
export const DIAGRAM_TYPES: Record<string, string> = {
  bars: 'bar chart; items: label + value', line: 'line chart; items: label + value', donut: 'share of a whole; items: label + value',
  flow: 'steps joined by arrows; items: label (optional icon = prop type)', cycle: 'loop of steps; items: label',
  network: 'neural network with travelling signals; items: labels of the outputs (optional)', layers: 'stacked layers; items: label, bottom first',
  versus: 'two sides compared; exactly 2 items: label, note, icon', timeline: 'dates in order; items: label, note',
  checklist: 'ticks appear one at a time; items: label (value 0 = cross)', tokens: 'a sentence as word tiles; items: label = word',
  probabilities: 'ranked guesses; items: label + value (percent)', grid: 'matrix of cells; items: optional labels', counter: 'one giant number counting up; items: 1 item, value, label = unit',
  equation: 'pieces joined with symbols; items: label; use "+", "=", "x" as their own items',
};
export const BACKGROUNDS = [
  'plain', 'paper', 'room', 'office', 'classroom', 'lab', 'datacenter', 'city', 'street', 'park', 'mountains', 'beach', 'desert', 'space',
  'stage', 'kitchen', 'library', 'factory', 'mind', 'night', 'shop', 'underwater', 'burst',
] as const;
export const TEXT_STYLES = ['title', 'label', 'stat', 'stamp', 'marker', 'strike', 'note'] as const;
export const TEXT_POSITIONS = ['top', 'top-left', 'top-right', 'center', 'left', 'right'] as const;
export const TRANSITIONS = ['cut', 'wipe', 'iris', 'whip', 'paper', 'ink', 'stripes', 'zoom', 'doors'] as const;
export const EMOTES = ['!', '?', '!!', 'sweat', 'stars', 'hearts', 'anger', 'zzz', 'idea', 'music', 'sparkle', 'dots'] as const;
export const COSTUMES = ['none', 'engineer', 'chef', 'detective', 'king', 'astronaut', 'scientist', 'graduate', 'wizard', 'pirate', 'party', 'headphones', 'cowboy', 'police', 'superhero'] as const;
export const PURPOSES = ['hook', 'setup', 'curiosity', 'story', 'explanation', 'interrupt', 'payoff', 'ending'] as const;
export const MOODS = ['playful', 'curious', 'tense', 'upbeat', 'calm', 'epic', 'mysterious'] as const;
export const SFX = [
  'pop', 'whoosh', 'swish', 'boing', 'ding', 'thud', 'click', 'typing', 'slide_up', 'slide_down', 'zap', 'sparkle', 'drumroll', 'fail',
  'scratch', 'crash', 'tick', 'heartbeat', 'coin', 'magic', 'alarm', 'riser', 'boom', 'footstep', 'buzzer', 'applause', 'bubble', 'squeak', 'gasp', 'explosion', 'snap', 'engine',
] as const;

/** The recurring cast. Designs never change between videos; only costumes do. */
export const CAST: Record<string, { name: string; accent: string; voice: string; build: { head: number; body: number; limb: number }; look: string; doc: string }> = {
  stix: { name: 'Stix', accent: '#FF6B2C', voice: 'host', build: { head: 1, body: 1, limb: 1 }, look: 'scarf', doc: 'the host. Curious, dramatic, gets into trouble. Orange scarf.' },
  pip: { name: 'Pip', accent: '#2F80ED', voice: 'kid', build: { head: 1.06, body: 0.72, limb: 0.74 }, look: 'cap', doc: 'small kid with a blue cap. Asks what the viewer is thinking.' },
  noodle: { name: 'Dr. Noodle', accent: '#8B5CF6', voice: 'professor', build: { head: 1, body: 1.02, limb: 1.05 }, look: 'professor', doc: 'wild-haired expert with glasses and a bow tie.' },
  boss: { name: 'The Boss', accent: '#EB3B4B', voice: 'boss', build: { head: 1.08, body: 1.12, limb: 1 }, look: 'tie', doc: 'impatient boss with a moustache and a red tie.' },
  bit: { name: 'Bit', accent: '#14B8A6', voice: 'robot', build: { head: 1, body: 0.86, limb: 0.86 }, look: 'robot', doc: 'square-headed robot. Stands in for computers and AI.' },
  vex: { name: 'Vex', accent: '#7A1FA2', voice: 'villain', build: { head: 0.96, body: 1.08, limb: 1.14 }, look: 'villain', doc: 'top-hat villain. Stands in for the problem.' },
  nana: { name: 'Nana', accent: '#FF7AB6', voice: 'nana', build: { head: 1, body: 0.86, limb: 0.82 }, look: 'bun', doc: 'grandma with a bun and glasses. Blunt common sense.' },
  zoe: { name: 'Zoe', accent: '#22B573', voice: 'friend', build: { head: 1, body: 0.95, limb: 0.96 }, look: 'ponytail', doc: 'quick, sceptical friend with a ponytail.' },
};
