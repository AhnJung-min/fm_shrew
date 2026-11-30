/**
 * 선수 이름 맞추기(디자인 적용 1차, C-35·X-03). 본체의 editorList와 미리보기 목업이 같은 함수를 쓰는 순수 함수들이다.
 *
 * - 대소문자, 띄어쓰기, 하이픈, 점, 따옴표, 악센트(é, ü, ø…)를 가리지 않는다: '한 지후' = '한지후', 'Müller' = 'muller'.
 * - 한글은 초성으로도 찾는다: 'ㅎㅈㅎ' → '한지후'. 치는 중인 끝 자음('한ㅈ')도 받는다(한글 입력기는 아직 다 못 친 다음 글자의 첫 자음을 홀로 보여 준다).
 * - 한글 입력기가 치는 중에 보여 주는 덜 된 음절('한지'를 치는 중의 '핝', '서준'을 치는 중의 '서주', '권'을 치는 중의 '궈')은 이름의 음절과 맞지 않는다.
 *   음절로 맞는 이름이 하나도 없을 때만 글쇠 순서(자모)로 다시 맞춘다: '핝'의 글쇠는 ㅎㅏㄴㅈ이라 '한지후'(ㅎㅏㄴㅈㅣㅎㅜ)의 앞부분이다. 그래서 치는 중에 결과가 빈 채로 깜빡이지 않는다.
 * - 숫자만 4자리 이상이면 선수 고유 번호다(번호로 찾는 일은 부르는 쪽이 먼저 한다).
 * - 이름의 앞부분이 맞는 선수가 가운데에서 맞는 선수보다 먼저이고, 같은 무리에서는 힘(현재 능력)이 센 선수가 먼저다.
 *
 * 이름 10만 개의 색인은 세이브마다 한 번만 만든다(nameIndexFor). 맞추기는 색인의 글자만 훑어서 한 번에 몇 밀리초 안에 끝난다.
 * 이 파일의 맨 위에는 숫자 상수를 두지 않는다(tests/ledger.test.ts). 개수 상한은 인자로 받는다.
 */

/** 한글 음절(가~힣)과 한글 자모(ㄱ~ㅣ)가 아닌 글자의 덩어리 */
const NOT_HANGUL = /[^가-힣ㄱ-ㅣ]+/g
const HAS_HANGUL = /[가-힣]/
/** 한글 음절이나 자모가 하나라도 든 글 */
const HAS_JAMO = /[가-힣ㄱ-ㅣ]/
const ASCII_ONLY = /^[\u0000-\u007f]*$/
/** NFKD로 갈라진 악센트 부호(결합 부호) */
const MARKS = /[̀-ͯ]/g
/** 낱말 사이의 구분: 띄어쓰기, 하이픈과 줄표, 점, 쉼표, 밑줄, 작은따옴표·큰따옴표·곱은 따옴표·억음 부호, 가운뎃점. 맞출 때 모두 뺀다 */
const SEPARATORS = /[\s\-‐-―._,'"‘’“”`´·]+/g
/** 분해로는 악센트가 떨어지지 않는 글자를 쉬운 글자로(ø → o, ß → ss) */
const LETTERS: Readonly<Record<string, string>> = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ħ: 'h', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i' }
const SPECIAL = /[øłđðþħßæœı]/g

/** 한글 음절은 (초성 19 × 중성 21 × 종성 28)로 이어져 있다. 초성 하나가 거느리는 음절 수는 중성 수 × 종성 수다 */
const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
const FINALS = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'
const PER_INITIAL = MEDIALS.length * FINALS.length
const HANGUL_FIRST = '가'.charCodeAt(0)
const HANGUL_LAST = '힣'.charCodeAt(0)
/** 겹모음과 겹받침을 입력기에서 누르는 글쇠 둘로 가른 것('ㅘ' → 'ㅗㅏ', 'ㄵ' → 'ㄴㅈ') */
const COMPOUND: Readonly<Record<string, string>> = {
  'ㅘ': 'ㅗㅏ',
  'ㅙ': 'ㅗㅐ',
  'ㅚ': 'ㅗㅣ',
  'ㅝ': 'ㅜㅓ',
  'ㅞ': 'ㅜㅔ',
  'ㅟ': 'ㅜㅣ',
  'ㅢ': 'ㅡㅣ',
  'ㄳ': 'ㄱㅅ',
  'ㄵ': 'ㄴㅈ',
  'ㄶ': 'ㄴㅎ',
  'ㄺ': 'ㄹㄱ',
  'ㄻ': 'ㄹㅁ',
  'ㄼ': 'ㄹㅂ',
  'ㄽ': 'ㄹㅅ',
  'ㄾ': 'ㄹㅌ',
  'ㄿ': 'ㄹㅍ',
  'ㅀ': 'ㄹㅎ',
  'ㅄ': 'ㅂㅅ'
}

/** 질의의 모양: 숫자만 4자리 이상, 홀로 선 자음 글자만, 끝에 홀로 선 자음이 붙은 글 */
const DIGITS = /^\d{4,}$/
const ONLY_CONSONANTS = /^[ㄱ-ㅎ]+$/
const CONSONANT = /[ㄱ-ㅎ]/

/** 한글이 섞이지 않은 덩어리: 소문자로, 악센트를 떼고, 구분을 뺀다 */
function foldPlain(run: string): string {
  let text = run.toLowerCase()
  if (!ASCII_ONLY.test(text)) text = text.normalize('NFKD').replace(MARKS, '').replace(SPECIAL, (letter) => LETTERS[letter] ?? letter)
  return text.replace(SEPARATORS, '')
}

/**
 * 이름을 맞추기 좋은 꼴로: 소문자, 악센트 빼기(NFKD 뒤 결합 부호를 떼고, ø·ł·đ·ß·æ·œ·ı는 표로), 띄어쓰기·하이픈·점·따옴표 빼기.
 * 한글 음절과 자모는 그대로 둔다(NFKD가 음절을 자모로 쪼개지 않게 한글이 아닌 덩어리에만 건다).
 */
export function foldName(text: string): string {
  if (ASCII_ONLY.test(text)) return foldPlain(text)
  return text.replace(NOT_HANGUL, foldPlain)
}

/** 이미 foldName을 거친 글의 초성: 한글 음절은 그 음절의 첫 자음으로, 나머지 글자는 그대로. 글자 하나씩 foldName 꼴과 자리가 같다 */
function initialsOfFolded(folded: string): string {
  if (!HAS_HANGUL.test(folded)) return folded
  let out = ''
  for (let i = 0; i < folded.length; i++) {
    const code = folded.charCodeAt(i)
    out += code >= HANGUL_FIRST && code <= HANGUL_LAST ? CHOSEONG[Math.floor((code - HANGUL_FIRST) / PER_INITIAL)] : folded[i]
  }
  return out
}

/** 한글 음절 → 초성('한지후' → 'ㅎㅈㅎ'). 나머지 글자는 foldName 꼴이다('Müller' → 'muller') */
export function choseongOf(text: string): string {
  return initialsOfFolded(foldName(text))
}

/**
 * 이미 foldName을 거친 글을 한글 입력기에서 누르는 글쇠 순서(자모)로: 한글 음절은 초성·중성·종성으로 풀고 겹모음·겹받침은 글쇠 둘로 가른다.
 * '한지후' → 'ㅎㅏㄴㅈㅣㅎㅜ', '권' → 'ㄱㅜㅓㄴ'. 입력기가 치는 중에 보여 주는 덜 된 음절('핝', '서주', '궈')의 글쇠는 늘 이름의 글쇠 앞부분이다. 다른 글자는 그대로다.
 */
export function keystrokesOf(folded: string): string {
  if (!HAS_JAMO.test(folded)) return folded
  let out = ''
  for (let i = 0; i < folded.length; i++) {
    const code = folded.charCodeAt(i)
    if (code >= HANGUL_FIRST && code <= HANGUL_LAST) {
      const offset = code - HANGUL_FIRST
      const medial = MEDIALS[Math.floor(offset / FINALS.length) % MEDIALS.length]
      const final = FINALS[offset % FINALS.length]
      out += CHOSEONG[Math.floor(offset / PER_INITIAL)] + (COMPOUND[medial] ?? medial) + (offset % FINALS.length === 0 ? '' : (COMPOUND[final] ?? final))
    } else {
      out += COMPOUND[folded[i]] ?? folded[i]
    }
  }
  return out
}

/**
 * 이름마다 foldName 꼴과 초성 꼴. 두 글은 늘 같은 길이이고 글자 자리가 같다.
 * keys는 이름마다 글쇠 순서(keystrokesOf)다. 음절로 맞는 이름이 없을 때만 쓰므로 처음 필요할 때 한 번 만든다.
 */
export interface NameIndex {
  folded: string[]
  choseong: string[]
  keys?: string[]
}

function keysOf(index: NameIndex): string[] {
  return (index.keys ??= index.folded.map((text) => keystrokesOf(text)))
}

export function buildNameIndex(names: ArrayLike<string>): NameIndex {
  const count = names.length
  const folded: string[] = new Array(count)
  const choseong: string[] = new Array(count)
  for (let k = 0; k < count; k++) {
    const text = foldName(names[k] ?? '')
    folded[k] = text
    choseong[k] = initialsOfFolded(text)
  }
  return { folded, choseong }
}

const INDEXES = new WeakMap<object, NameIndex>()

/**
 * owner(세이브를 읽은 결과 하나)마다 색인을 한 번만 만든다. 세이브를 다시 읽으면 새 owner라서 새 색인이 된다.
 * 같은 owner에 이름 목록의 길이가 달라져 오면 다시 만든다.
 */
export function nameIndexFor(owner: object, names: ArrayLike<string>): NameIndex {
  const cached = INDEXES.get(owner)
  if (cached && cached.folded.length === names.length) return cached
  const built = buildNameIndex(names)
  INDEXES.set(owner, built)
  return built
}

/**
 * 질의: 고유 번호 하나, 또는 글.
 * folded는 foldName을 거친 글이다. choseongOnly는 홀로 선 자음 글자만 친 것('ㅎㅈㅎ')이라 초성 꼴에서 맞춘다.
 * tail은 치는 중인 끝 자음이다: '한ㅈ'은 folded '한', tail 'ㅈ'이고, '한' 바로 다음 글자의 초성이 ㅈ인 이름에 맞는다.
 */
export type NameQuery = { kind: 'uid'; uid: number } | { kind: 'text'; folded: string; choseongOnly: boolean; tail: string | null }

/** 친 글을 질의로. 빈 글(또는 구분만 있는 글)은 null이다. 숫자만 4자리 이상이면 고유 번호다 */
export function parseNameQuery(raw: string): NameQuery | null {
  const text = raw.trim()
  if (text === '') return null
  if (DIGITS.test(text)) {
    const uid = Number(text)
    if (Number.isSafeInteger(uid)) return { kind: 'uid', uid }
  }
  const folded = foldName(text)
  if (folded === '') return null
  if (ONLY_CONSONANTS.test(folded)) return { kind: 'text', folded, choseongOnly: true, tail: null }
  const last = folded.slice(-1)
  if (folded.length > 1 && CONSONANT.test(last)) return { kind: 'text', folded: folded.slice(0, -1), choseongOnly: false, tail: last }
  return { kind: 'text', folded, choseongOnly: false, tail: null }
}

/**
 * k번째 이름이 질의에 맞는가. 0 아님, 1 가운데에서 맞음, 2 앞부분부터 맞음.
 * 고유 번호 질의는 이름으로 맞추지 않는다(0): 번호로 찾는 일은 부르는 쪽이 먼저 한다.
 */
export function matchName(index: NameIndex, k: number, query: NameQuery): 0 | 1 | 2 {
  if (query.kind !== 'text') return 0
  if (query.choseongOnly) {
    const at = index.choseong[k].indexOf(query.folded)
    return at < 0 ? 0 : at === 0 ? 2 : 1
  }
  const folded = index.folded[k]
  if (query.tail === null) {
    const at = folded.indexOf(query.folded)
    return at < 0 ? 0 : at === 0 ? 2 : 1
  }
  // 치는 중인 끝 자음: 맞은 글 바로 다음 글자의 초성이 그 자음이어야 한다. 가장 앞에서 맞는 자리가 가장 좋다
  const initials = index.choseong[k]
  for (let at = folded.indexOf(query.folded); at >= 0; at = folded.indexOf(query.folded, at + 1)) {
    if (initials[at + query.folded.length] === query.tail) return at === 0 ? 2 : 1
  }
  return 0
}

/**
 * 음절로 맞는 이름이 없을 때 쓰는 글쇠 순서 질의(한글 입력기가 보여 주는 덜 된 음절을 받는다). 한글이 없는 질의와 초성만 친 질의는 null이다.
 * 치는 중인 끝 자음(tail)도 글쇠 하나라서 그대로 이어 붙인다.
 */
function keysQuery(query: NameQuery): string | null {
  if (query.kind !== 'text' || query.choseongOnly) return null
  const typed = query.folded + (query.tail ?? '')
  return HAS_JAMO.test(typed) ? keystrokesOf(typed) : null
}

/** 글쇠 순서로 k번째 이름이 맞는가. 0 아님, 1 가운데에서 맞음, 2 앞부분부터 맞음. 한글이 없는 질의와 초성만 친 질의는 0이다 */
export function matchKeys(index: NameIndex, k: number, query: NameQuery): 0 | 1 | 2 {
  const wanted = keysQuery(query)
  return wanted === null ? 0 : gradeAt(keysOf(index)[k].indexOf(wanted))
}

/** indexOf의 결과(자리)를 등급으로: -1이면 0, 맨 앞이면 2, 그 밖에는 1 */
const gradeAt = (at: number): 0 | 1 | 2 => (at < 0 ? 0 : at === 0 ? 2 : 1)

interface Pick {
  k: number
  power: number
}

/** a가 b보다 앞서야 하는가: 힘이 세면 앞, 힘이 같으면 번호가 작은 쪽 */
const ahead = (a: Pick, b: Pick): boolean => a.power > b.power || (a.power === b.power && a.k < b.k)

/** 정렬된 list(길이 limit 이하)에 item을 제 자리에 넣고 넘치면 맨 뒤를 버린다 */
function keepBest(list: Pick[], item: Pick, limit: number): void {
  if (list.length >= limit && !ahead(item, list[list.length - 1])) return
  let at = list.length
  while (at > 0 && ahead(item, list[at - 1])) at--
  list.splice(at, 0, item)
  if (list.length > limit) list.pop()
}

/** grade(k)가 0이 아닌 이름의 번호를, 앞부분 → 가운데 순으로 같은 무리는 힘이 센 순으로 limit개까지 */
function collect(count: number, grade: (k: number) => 0 | 1 | 2, strength: (k: number) => number, limit: number): number[] {
  const front: Pick[] = []
  const middle: Pick[] = []
  for (let k = 0; k < count; k++) {
    const level = grade(k)
    if (level === 0) continue
    const power = strength(k)
    if (!Number.isFinite(power)) continue
    keepBest(level === 2 ? front : middle, { k, power }, limit)
  }
  return [...front, ...middle].slice(0, limit).map((pick) => pick.k)
}

/**
 * 질의에 맞는 이름의 번호(k)를 순서대로 limit개까지. 앞부분부터 맞는 선수가 먼저, 가운데에서 맞는 선수가 그다음이고,
 * 같은 무리 안에서는 strength(k)가 큰(현재 능력이 높은) 선수가 먼저다(같으면 번호 순).
 * strength가 유한하지 않은 수(NaN, -Infinity)를 돌려주면 그 선수는 뺀다(쓰지 않는 자리 따위). 고유 번호 질의는 빈 목록이다.
 * 음절로 맞는 이름이 하나도 없으면 글쇠 순서로 한 번 더 맞춘다(matchKeys): 한글 입력기가 치는 중에 보여 주는 덜 된 음절('핝', '서주')도 빈 결과가 되지 않게 한다.
 */
export function rankNames(index: NameIndex, query: NameQuery, strength: (k: number) => number, limit: number): number[] {
  if (query.kind !== 'text' || !(limit > 0)) return []
  const count = index.folded.length
  const found = collect(count, (k) => matchName(index, k, query), strength, limit)
  const wanted = found.length > 0 ? null : keysQuery(query)
  if (wanted === null) return found
  const keys = keysOf(index)
  return collect(count, (k) => gradeAt(keys[k].indexOf(wanted)), strength, limit)
}
