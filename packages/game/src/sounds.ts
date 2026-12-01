/**
 * IPA learning content: one chapter per General American sound that the scorer can tell apart.
 * `phone` is the sound as the scorer writes it (normalized espeak, see `normalizePhone`), so
 * /ɔ/ shares the /ɑ/ chapter and stressed /ɝ/ shares the /ɚ/ chapter.
 *
 * `sounds.golden.test.ts` checks every word, pair and sentence against the real phonemizer.
 */

export type SoundLandId = 'pop' | 'hum' | 'hiss' | 'vowel' | 'glide'

/** A word with the target sound and a near-identical word with another sound. */
export type MinimalPair = readonly [target: string, other: string]

export interface SoundVariant {
  /** Another symbol learners meet for (nearly) this sound. */
  ipa: string
  example: string
  accent: 'british' | 'american'
}

export interface Sound {
  /** Stable id used in routes and saved progress. Never rename a shipped id. */
  id: string
  phone: string
  /** Symbol shown to the learner. */
  ipa: string
  example: string
  land: SoundLandId
  variants: readonly SoundVariant[]
  /** Ear training. */
  pairs: readonly MinimalPair[]
  /** Said one at a time. */
  words: readonly string[]
  /** The final challenge: a sentence packed with the sound. */
  sentence: string
}

type Entry = Omit<Sound, 'land' | 'phone' | 'variants'> & {
  phone?: string
  variants?: readonly SoundVariant[]
}

const POP: Entry[] = [
  {
    id: 'p',
    ipa: 'p',
    example: 'pen',
    pairs: [
      ['pen', 'Ben'],
      ['pat', 'bat'],
      ['pea', 'bee'],
      ['cap', 'cab'],
    ],
    words: ['pen', 'apple', 'happy', 'stop', 'paper'],
    sentence: 'Please put the pink pen in the paper cup.',
  },
  {
    id: 'b',
    ipa: 'b',
    example: 'bed',
    pairs: [
      ['bat', 'pat'],
      ['bin', 'pin'],
      ['bear', 'pear'],
      ['back', 'pack'],
    ],
    words: ['big', 'baby', 'job', 'table', 'about'],
    sentence: 'Bob bought a big blue bag.',
  },
  {
    id: 't',
    ipa: 't',
    example: 'ten',
    pairs: [
      ['ten', 'den'],
      ['tie', 'die'],
      ['town', 'down'],
      ['seat', 'seed'],
    ],
    words: ['ten', 'stop', 'cat', 'time', 'hotel'],
    sentence: 'Tom took two tickets to town.',
  },
  {
    id: 'd',
    ipa: 'd',
    example: 'dog',
    pairs: [
      ['door', 'tore'],
      ['dime', 'time'],
      ['bad', 'bat'],
      ['dry', 'try'],
    ],
    words: ['dog', 'dinner', 'today', 'bread', 'window'],
    sentence: 'Dad did the dishes after dinner.',
  },
  {
    id: 'k',
    ipa: 'k',
    example: 'cat',
    pairs: [
      ['coat', 'goat'],
      ['came', 'game'],
      ['class', 'glass'],
      ['back', 'bag'],
    ],
    words: ['cat', 'key', 'school', 'back', 'kitchen'],
    sentence: 'Kate can cook a quick cake.',
  },
  {
    id: 'g',
    phone: 'ɡ',
    ipa: 'ɡ',
    example: 'go',
    pairs: [
      ['gold', 'cold'],
      ['gap', 'cap'],
      ['bag', 'back'],
      ['goat', 'coat'],
    ],
    words: ['go', 'green', 'again', 'big', 'tiger'],
    sentence: 'The girl got a big green bag.',
  },
]

const HUM: Entry[] = [
  {
    id: 'm',
    ipa: 'm',
    example: 'map',
    pairs: [
      ['map', 'nap'],
      ['mine', 'nine'],
      ['might', 'night'],
      ['some', 'sun'],
    ],
    words: ['map', 'summer', 'home', 'money', 'time'],
    sentence: 'My mom made some warm milk.',
  },
  {
    id: 'n',
    ipa: 'n',
    example: 'net',
    pairs: [
      ['night', 'might'],
      ['net', 'met'],
      ['nice', 'mice'],
      ['sun', 'some'],
    ],
    words: ['net', 'nine', 'dinner', 'sun', 'funny'],
    sentence: 'Nine new nurses came in at noon.',
  },
  {
    id: 'ng',
    phone: 'ŋ',
    ipa: 'ŋ',
    example: 'sing',
    pairs: [
      ['sing', 'sin'],
      ['thing', 'thin'],
      ['wing', 'win'],
      ['rang', 'ran'],
    ],
    words: ['sing', 'long', 'ring', 'morning', 'singer'],
    sentence: 'The young singer is singing a long song.',
  },
  {
    id: 'h',
    ipa: 'h',
    example: 'hat',
    pairs: [
      ['hat', 'at'],
      ['heat', 'eat'],
      ['hair', 'air'],
      ['hold', 'old'],
    ],
    words: ['hat', 'house', 'ahead', 'happy', 'behind'],
    sentence: 'Harry has a house on a high hill.',
  },
  {
    id: 'w',
    ipa: 'w',
    example: 'wet',
    pairs: [
      ['wet', 'vet'],
      ['west', 'vest'],
      ['wine', 'vine'],
      ['wail', 'veil'],
    ],
    words: ['wet', 'window', 'away', 'queen', 'sweet'],
    sentence: 'We will wash the windows on Wednesday.',
  },
  {
    id: 'y',
    phone: 'j',
    ipa: 'j',
    example: 'yes',
    pairs: [
      ['yet', 'jet'],
      ['yolk', 'joke'],
      ['year', 'ear'],
      ['yam', 'jam'],
    ],
    words: ['yes', 'yellow', 'you', 'music', 'young'],
    sentence: 'Did you use your yellow cup yesterday?',
  },
  {
    id: 'l',
    ipa: 'l',
    example: 'leaf',
    pairs: [
      ['light', 'right'],
      ['lock', 'rock'],
      ['glass', 'grass'],
      ['collect', 'correct'],
    ],
    words: ['leaf', 'light', 'yellow', 'family', 'hello'],
    sentence: 'Lucy likes the little yellow lamp.',
  },
  {
    id: 'r',
    phone: 'ɹ',
    ipa: 'ɹ',
    example: 'red',
    pairs: [
      ['right', 'light'],
      ['read', 'lead'],
      ['rice', 'lice'],
      ['fry', 'fly'],
    ],
    words: ['red', 'run', 'sorry', 'green', 'tree'],
    sentence: 'Rita ran around the green tree.',
  },
]

const HISS: Entry[] = [
  {
    id: 'f',
    ipa: 'f',
    example: 'fan',
    pairs: [
      ['fan', 'van'],
      ['fine', 'vine'],
      ['leaf', 'leave'],
      ['fast', 'vast'],
    ],
    words: ['fan', 'coffee', 'leaf', 'phone', 'after'],
    sentence: 'Five friends found a funny frog.',
  },
  {
    id: 'v',
    ipa: 'v',
    example: 'van',
    pairs: [
      ['van', 'fan'],
      ['very', 'berry'],
      ['vest', 'best'],
      ['save', 'safe'],
    ],
    words: ['van', 'very', 'seven', 'love', 'river'],
    sentence: 'Victor drove a van to the village.',
  },
  {
    id: 's',
    ipa: 's',
    example: 'see',
    pairs: [
      ['sip', 'zip'],
      ['sue', 'zoo'],
      ['price', 'prize'],
      ['sea', 'she'],
    ],
    words: ['see', 'sister', 'bus', 'city', 'class'],
    sentence: 'Sam sat outside in the summer sun.',
  },
  {
    id: 'z',
    ipa: 'z',
    example: 'zoo',
    pairs: [
      ['zoo', 'sue'],
      ['zip', 'sip'],
      ['eyes', 'ice'],
      ['buzz', 'bus'],
    ],
    words: ['zoo', 'busy', 'nose', 'easy', 'lazy'],
    sentence: 'The lazy zebras are dozing at the zoo.',
  },
  {
    id: 'sh',
    phone: 'ʃ',
    ipa: 'ʃ',
    example: 'ship',
    pairs: [
      ['she', 'see'],
      ['ship', 'sip'],
      ['shoe', 'chew'],
      ['wash', 'watch'],
    ],
    words: ['ship', 'shoe', 'fish', 'nation', 'wash'],
    sentence: 'She should wash the shirts in the shop.',
  },
  {
    id: 'zh',
    phone: 'ʒ',
    ipa: 'ʒ',
    example: 'measure',
    pairs: [
      ['beige', 'base'],
      ['version', 'virgin'],
      ['leisure', 'ledger'],
    ],
    words: ['measure', 'vision', 'usual', 'treasure', 'beige'],
    sentence: 'Watching television is usually a casual pleasure.',
  },
  {
    id: 'ch',
    phone: 'tʃ',
    ipa: 'tʃ',
    example: 'chair',
    pairs: [
      ['chair', 'share'],
      ['cheap', 'sheep'],
      ['watch', 'wash'],
      ['chin', 'gin'],
    ],
    words: ['chair', 'cheese', 'teacher', 'watch', 'lunch'],
    sentence: 'The children chose cheese for lunch.',
  },
  {
    id: 'j',
    phone: 'dʒ',
    ipa: 'dʒ',
    example: 'judge',
    pairs: [
      ['gin', 'chin'],
      ['jeep', 'cheap'],
      ['joke', 'choke'],
      ['badge', 'batch'],
    ],
    words: ['judge', 'jam', 'orange', 'bridge', 'magic'],
    sentence: 'George just enjoys orange juice.',
  },
  {
    id: 'th',
    phone: 'θ',
    ipa: 'θ',
    example: 'think',
    pairs: [
      ['think', 'sink'],
      ['thank', 'tank'],
      ['three', 'tree'],
      ['mouth', 'mouse'],
    ],
    words: ['think', 'three', 'bath', 'nothing', 'mouth'],
    sentence: 'I think three things are worth a thought.',
  },
  {
    id: 'dh',
    phone: 'ð',
    ipa: 'ð',
    example: 'this',
    pairs: [
      ['they', 'day'],
      ['then', 'den'],
      ['those', 'doze'],
      ['breathe', 'breed'],
    ],
    words: ['this', 'mother', 'they', 'breathe', 'weather'],
    sentence: 'Their mother and father are over there.',
  },
]

const VOWEL: Entry[] = [
  {
    id: 'fleece',
    phone: 'i',
    ipa: 'i',
    example: 'see',
    pairs: [
      ['sheep', 'ship'],
      ['seat', 'sit'],
      ['feel', 'fill'],
      ['leave', 'live'],
    ],
    words: ['see', 'green', 'sheep', 'team', 'key'],
    sentence: 'Please see the three green trees.',
  },
  {
    id: 'kit',
    phone: 'ɪ',
    ipa: 'ɪ',
    example: 'sit',
    pairs: [
      ['ship', 'sheep'],
      ['sit', 'seat'],
      ['fill', 'feel'],
      ['hit', 'heat'],
    ],
    words: ['sit', 'ship', 'fish', 'big', 'window'],
    sentence: 'This little pig is sitting still.',
  },
  {
    id: 'dress',
    phone: 'ɛ',
    ipa: 'ɛ',
    example: 'bed',
    pairs: [
      ['bed', 'bad'],
      ['men', 'man'],
      ['pen', 'pan'],
      ['pet', 'pat'],
    ],
    words: ['bed', 'red', 'ten', 'head', 'friend'],
    sentence: 'Ten friends slept in seven red beds.',
  },
  {
    id: 'trap',
    phone: 'æ',
    ipa: 'æ',
    example: 'cat',
    pairs: [
      ['bad', 'bed'],
      ['man', 'men'],
      ['cat', 'cut'],
      ['hat', 'hut'],
    ],
    words: ['cat', 'hat', 'apple', 'black', 'family'],
    sentence: 'That black cat sat on my hat.',
  },
  {
    id: 'lot',
    phone: 'ɑ',
    ipa: 'ɑ',
    example: 'hot',
    variants: [
      { ipa: 'ɔ', example: 'law', accent: 'american' },
      { ipa: 'ɒ', example: 'hot', accent: 'british' },
    ],
    pairs: [
      ['hot', 'hut'],
      ['lock', 'luck'],
      ['cop', 'cap'],
      ['not', 'nut'],
    ],
    words: ['hot', 'father', 'stop', 'box', 'clock'],
    sentence: 'Bob stopped the clock in the box.',
  },
  {
    id: 'strut',
    phone: 'ʌ',
    ipa: 'ʌ',
    example: 'cup',
    pairs: [
      ['cup', 'cap'],
      ['luck', 'lock'],
      ['hut', 'hot'],
      ['bug', 'bag'],
    ],
    words: ['cup', 'sun', 'love', 'mother', 'money'],
    sentence: 'My brother loves the summer sun.',
  },
  {
    id: 'comma',
    phone: 'ə',
    ipa: 'ə',
    example: 'about',
    pairs: [
      ['support', 'sport'],
      ['police', 'please'],
      ['alive', 'olive'],
    ],
    words: ['about', 'sofa', 'banana', 'ago', 'lemon'],
    sentence: 'The banana is on the sofa again.',
  },
  {
    id: 'foot',
    phone: 'ʊ',
    ipa: 'ʊ',
    example: 'book',
    pairs: [
      ['full', 'fool'],
      ['pull', 'pool'],
      ['look', 'Luke'],
      ['soot', 'suit'],
    ],
    words: ['book', 'good', 'foot', 'look', 'sugar'],
    sentence: 'The cook took a good look at the book.',
  },
  {
    id: 'goose',
    phone: 'u',
    ipa: 'u',
    example: 'food',
    pairs: [
      ['fool', 'full'],
      ['pool', 'pull'],
      ['suit', 'soot'],
      ['Luke', 'look'],
    ],
    words: ['food', 'blue', 'shoe', 'moon', 'school'],
    sentence: 'We threw the blue shoes in the school pool.',
  },
  {
    id: 'nurse',
    phone: 'ɚ',
    ipa: 'ɚ',
    example: 'teacher',
    variants: [{ ipa: 'ɝ', example: 'bird', accent: 'american' }],
    pairs: [
      ['bird', 'bud'],
      ['hurt', 'hut'],
      ['turn', 'ton'],
      ['firm', 'farm'],
    ],
    words: ['bird', 'teacher', 'girl', 'work', 'nurse'],
    sentence: 'The nurse heard the bird early on Thursday.',
  },
]

const GLIDE: Entry[] = [
  {
    id: 'face',
    phone: 'eɪ',
    ipa: 'eɪ',
    example: 'day',
    pairs: [
      ['late', 'let'],
      ['pain', 'pen'],
      ['taste', 'test'],
      ['rake', 'rack'],
    ],
    words: ['day', 'rain', 'name', 'cake', 'eight'],
    sentence: 'They may stay and play a game today.',
  },
  {
    id: 'price',
    phone: 'aɪ',
    ipa: 'aɪ',
    example: 'my',
    pairs: [
      ['buy', 'bay'],
      ['like', 'lake'],
      ['time', 'tame'],
      ['side', 'sad'],
    ],
    words: ['my', 'time', 'five', 'light', 'sky'],
    sentence: 'I like to ride my bike at night.',
  },
  {
    id: 'goat',
    phone: 'oʊ',
    ipa: 'oʊ',
    example: 'go',
    variants: [{ ipa: 'əʊ', example: 'go', accent: 'british' }],
    pairs: [
      ['coat', 'cot'],
      ['boat', 'bought'],
      ['note', 'not'],
      ['hope', 'hop'],
    ],
    words: ['go', 'home', 'boat', 'snow', 'phone'],
    sentence: 'Joe drove home slowly in the snow.',
  },
  {
    id: 'mouth',
    phone: 'aʊ',
    ipa: 'aʊ',
    example: 'now',
    pairs: [
      ['cow', 'car'],
      ['town', 'tone'],
      ['loud', 'load'],
      ['now', 'no'],
    ],
    words: ['now', 'house', 'cow', 'down', 'mouth'],
    sentence: 'The brown cow found a way out of town.',
  },
  {
    id: 'choice',
    phone: 'ɔɪ',
    ipa: 'ɔɪ',
    example: 'boy',
    pairs: [
      ['boy', 'buy'],
      ['toy', 'tie'],
      ['oil', 'aisle'],
      ['voice', 'vice'],
    ],
    words: ['boy', 'toy', 'coin', 'noise', 'enjoy'],
    sentence: 'The boy enjoys his noisy toys.',
  },
]

const build = (land: SoundLandId, entries: Entry[]): Sound[] =>
  entries.map((e) => ({ ...e, land, phone: e.phone ?? e.ipa, variants: e.variants ?? [] }))

/** The world, in the order the islands are visited. Sounds unlock in order within their island. */
export const SOUND_LANDS: readonly { id: SoundLandId; sounds: readonly Sound[] }[] = [
  { id: 'pop', sounds: build('pop', POP) },
  { id: 'hum', sounds: build('hum', HUM) },
  { id: 'hiss', sounds: build('hiss', HISS) },
  { id: 'vowel', sounds: build('vowel', VOWEL) },
  { id: 'glide', sounds: build('glide', GLIDE) },
]

export const SOUNDS: readonly Sound[] = SOUND_LANDS.flatMap((l) => l.sounds)

export const soundById = (id: string): Sound | null => SOUNDS.find((s) => s.id === id) ?? null

export type SoundState = 'locked' | 'current' | 'passed'

/** The first sound of every island is open; each later one opens when the one before is passed. */
export function soundState(id: string, passed: ReadonlySet<string>): SoundState {
  if (passed.has(id)) return 'passed'
  for (const land of SOUND_LANDS) {
    const i = land.sounds.findIndex((s) => s.id === id)
    if (i >= 0) return i === 0 || passed.has(land.sounds[i - 1]!.id) ? 'current' : 'locked'
  }
  return 'locked'
}

/** The sound that must be passed before `id` opens, or null for the first of an island. */
export function previousSound(id: string): Sound | null {
  for (const land of SOUND_LANDS) {
    const i = land.sounds.findIndex((s) => s.id === id)
    if (i >= 0) return land.sounds[i - 1] ?? null
  }
  return null
}

/** The next unpassed sound in world order, starting after `after` and wrapping; null when done. */
export function nextSound(passed: ReadonlySet<string>, after?: string): Sound | null {
  const start = after ? SOUNDS.findIndex((s) => s.id === after) + 1 : 0
  for (let k = 0; k < SOUNDS.length; k++) {
    const s = SOUNDS[(start + k) % SOUNDS.length]!
    if (soundState(s.id, passed) === 'current') return s
  }
  return null
}
