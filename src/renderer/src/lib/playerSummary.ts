/**
 * 선수 정보 창의 요약 글을 만드는 순수 함수들(디자인 적용 1차, C-02·C-05).
 * 창 부품(PlayerDrawer)은 엔진을 모른다: 기준 역할과 비교 값은 여는 쪽이 계산해 basis로 넘기고, 여기서는 그 값으로 글만 만든다.
 *
 * - strengthsAndWeaknesses: 기준 역할의 핵심 능력치 가운데 강점(11 이상) 셋과 약점(10 이하) 셋
 * - notableHidden: 숨은 능력치 가운데 '나쁨'이나 '매우 좋음'인 것
 * - targetBasis: 영입 후보에서 연 창의 기준 한 줄('중앙 수비 기준: 오면 주전감, 지금 주전 ○○보다 3.0점 높음')
 * - bestRoleBasis: 그 밖의 화면의 기준 한 줄('가장 맞는 역할: 중앙 수비수, 적합도 82')
 * - buildDrawerView: 먼저 그릴 값(seed)과 게임에 물은 답(profile)을 창이 그릴 한 꼴로(모르는 값은 '정보 없음'과 '없음'을 가른다)
 *
 * 화면 글에 '표준편차'와 기호 σ를 쓰지 않는다(풍선의 '보통 차이'도 쉬운 말로).
 */
import { FIELD_BY_ID, FIELDS } from '@shared/fields'
import { moneyRange } from '@shared/numberFormat'
import { footSummary, formatDate, growthRoom, HIDDEN_HELP, hiddenBand } from '@shared/playerView'
import type { CellValue } from '@shared/types'
import type { CandidateCategory, PlayerProfile, ProfileAttribute, SaveAttributeId } from '@shared/world'
import { attrBand } from './format'
import { termTip } from './glossary'
import type { DrawerBasis, PlayerSeed } from './playerPanel'

/** 능력치 한 칸: 값이 범위(스카우트 정보 부족)로 나온 것이면 value는 가운데 값이고 ranged가 참이다 */
export interface AttrPoint {
  id: string
  label: string
  value: number
  ranged: boolean
}

/** 게임 화면 순서(기술 → 정신 → 신체 → 골키퍼)에서 능력치의 자리 */
const SCREEN_ORDER = new Map(FIELDS.filter((field) => field.isAttr).map((field, index) => [field.id, index]))
const screenAt = (id: string): number => SCREEN_ORDER.get(id) ?? Number.MAX_SAFE_INTEGER

/** 칩이 초록이나 노랑(11 이상)인가. 능력치 칩의 단계(attrBand)와 같은 뜻이라 색과 글이 어긋나지 않는다 */
const isStrong = (value: number): boolean => ['a3', 'a4'].includes(attrBand(value))

/**
 * 기준 역할의 핵심 능력치(core) 가운데 강점과 약점. 강점은 11 이상을 높은 순으로 셋까지, 약점은 10 이하를 낮은 순으로 셋까지이고,
 * 값이 같으면 게임 화면 순서다. 없으면 빈 목록이다(화면은 '뚜렷한 약점 없음'이라고 적는다). 값을 모르는 능력치는 건너뛴다.
 * cells는 능력치 id → 칸이다. 범위로 나온 칸(range가 있는 칸)은 가운데 값(num)으로 세고 ranged로 표시한다.
 * (가운데 값이 10.5처럼 11 아래이면 칩이 회색이므로 약점 쪽이다.)
 */
export function strengthsAndWeaknesses(cells: Record<string, CellValue>, core: readonly string[], count = 3): { strengths: AttrPoint[]; weaknesses: AttrPoint[] } {
  const points: AttrPoint[] = []
  for (const id of new Set(core)) {
    const cell = cells[id]
    if (!cell || cell.num === null) continue
    points.push({ id, label: FIELD_BY_ID[id]?.label ?? id, value: cell.num, ranged: cell.range !== undefined })
  }
  const strengths = points
    .filter((point) => isStrong(point.value))
    .sort((a, b) => b.value - a.value || screenAt(a.id) - screenAt(b.id))
    .slice(0, count)
  const weaknesses = points
    .filter((point) => !isStrong(point.value))
    .sort((a, b) => a.value - b.value || screenAt(a.id) - screenAt(b.id))
    .slice(0, count)
  return { strengths, weaknesses }
}

/** 숨은 능력치 단계의 말(낮을수록 좋은 능력치는 값을 뒤집은 단계) */
export const HIDDEN_BAND_WORD: Readonly<Record<'a1' | 'a2' | 'a3' | 'a4', string>> = { a1: '나쁨', a2: '보통', a3: '좋음', a4: '매우 좋음' }

/**
 * 숨은 능력치 가운데 '나쁨'이나 '매우 좋음' 단계인 것(낮을수록 좋은 능력치도 같은 뜻으로). 순서는 받은 순서 그대로다.
 * 이름과 단계 낱말은 창의 숨은 능력치 목록과 같다.
 */
export function notableHidden(hidden: PlayerProfile['hidden']): Array<{ label: string; value: number; word: string }> {
  const found: Array<{ label: string; value: number; word: string }> = []
  for (const each of hidden) {
    const band = hiddenBand(each.value, HIDDEN_HELP[each.id as SaveAttributeId]?.higherIsBetter ?? true)
    if (band === 'a1' || band === 'a4') found.push({ label: each.label, value: each.value, word: HIDDEN_BAND_WORD[band] })
  }
  return found
}

/** 이 선수가 어느 유형에 드는지를 말로: 즉시 전력, 로테이션 자원, (유망주만) 유망주. 어느 유형에도 들지 않으면 null */
function verdictOf(categories: readonly CandidateCategory[]): string | null {
  if (categories.includes('starter')) return '오면 주전감'
  if (categories.includes('rotation')) return '오면 로테이션 자원'
  if (categories.includes('prospect')) return '크면 주전감'
  return null
}

/**
 * 영입 후보에서 연 선수 정보 창의 기준 한 줄과 풍선.
 * - 한 줄: '중앙 수비 기준: 오면 주전감, 지금 주전 가나다보다 3.0점 높음'. 어느 유형에도 들지 않으면 '중앙 수비 기준: 지금 주전과 견주면 가나다보다 3.0점 낮음'.
 *   지금 주전이 없으면 견줄 말을 빼고('견줄 주전 없음'), 차이가 소수 한 자리로 0이면 '가나다 수준'이라고 적는다.
 * - 풍선: '이 역할에서 선수들 사이의 보통 차이는 약 4점'(spread는 앱이 이미 구해 둔 이 역할의 점수 폭). 모르면 풍선이 없다.
 * gapEff는 표의 '주전 대비' 칸과 같은 값이어야 한다(창에서 따로 계산하면 숫자가 어긋난다).
 */
export function targetBasis(input: {
  roleLabel: string
  categories: CandidateCategory[]
  gapEff: number | null
  starterName: string | null
  spread: number | null
  core: string[]
  support: string[]
}): DrawerBasis {
  const { roleLabel, categories, gapEff, starterName, spread } = input
  const verdict = verdictOf(categories)
  const head = `${roleLabel} 기준`
  let line: string
  if (starterName === null) {
    line = `${head}: ${verdict ?? '견줄 주전 없음'}`
  } else {
    // 표의 '주전 대비'처럼 소수 한 자리로 보이는 차이. 그 자리에서 0이면 같은 수준이라고 적는다
    const gap = gapEff === null || !Number.isFinite(gapEff) ? null : Math.round(gapEff * 10) / 10
    const against = gap === null ? starterName : gap === 0 ? `${starterName} 수준` : `${starterName}보다 ${Math.abs(gap).toFixed(1)}점 ${gap > 0 ? '높음' : '낮음'}`
    line = verdict === null ? `${head}: 지금 주전과 견주면 ${against}` : `${head}: ${verdict}, 지금 주전 ${against}`
  }
  const tip = spread !== null && Number.isFinite(spread) && spread > 0 ? `이 역할에서 선수들 사이의 보통 차이는 약 ${Math.max(1, Math.round(spread))}점` : undefined
  return { line, tip, core: [...input.core], support: [...input.support] }
}

/**
 * 영입 후보가 아닌 곳(스쿼드, 대시보드, 찾기)에서 연 창의 기준 한 줄: '가장 맞는 역할: 중앙 수비수, 적합도 82'.
 * 적합도가 범위로 나온 능력치에서 계산된 어림값이면 estimate를 참으로 주고, 한 줄 끝에 '(추정)'이 붙는다.
 */
export function bestRoleBasis(input: { roleLabel: string; score: number; estimate: boolean; core: string[]; support: string[] }): DrawerBasis {
  const { roleLabel, score, estimate } = input
  return {
    line: `가장 맞는 역할: ${roleLabel}, 적합도 ${Math.round(score)}${estimate ? '(추정)' : ''}`,
    tip: estimate ? `${termTip('fit')} ${termTip('estimate')}` : termTip('fit'),
    core: [...input.core],
    support: [...input.support]
  }
}

/** 위치 글(게임 표기 'GK', 'D (RC), WB (R)')이 골키퍼인가. 골키퍼는 기술 대신 골키퍼 능력치가 보인다 */
export function isGoalkeeperPosition(position: string | undefined): boolean {
  return position !== undefined && /\bGK\b/.test(position)
}

/**
 * 표 한 줄의 칸(능력치 id → 칸)에서 선수 정보 창에 보이는 능력치를 모은다. 기술 → 정신 → 신체(골키퍼는 골키퍼 → 정신 → 신체) 순이고,
 * 값(num)이 있는 능력치만 든다. 게임에 물은 답이 오기 전에 창을 먼저 그릴 때 쓴다.
 */
export function attributesFromCells(cells: Record<string, CellValue>, goalkeeper: boolean): ProfileAttribute[] {
  const skip = goalkeeper ? 'technical' : 'goalkeeping'
  const rank = (group: string): number => (group === 'technical' || group === 'goalkeeping' ? 0 : group === 'mental' ? 1 : 2)
  return FIELDS.filter((field) => field.isAttr && field.group !== skip)
    .flatMap((field) => {
      const num = cells[field.id]?.num
      return num === null || num === undefined ? [] : [{ id: field.id, label: field.label, group: field.group as ProfileAttribute['group'], value: num }]
    })
    .sort((a, b) => rank(a.group) - rank(b.group))
}

/** 능력치 목록을 능력치 id → 칸으로. 범위로 나온 능력치(ranges에 range가 있는 칸)는 그 칸을 그대로 쓰고, 나머지는 값 하나인 칸이다 */
export function cellsOfAttributes(attributes: readonly ProfileAttribute[], ranges?: Record<string, CellValue>): Record<string, CellValue> {
  const cells: Record<string, CellValue> = {}
  for (const attribute of attributes) {
    const ranged = ranges?.[attribute.id]
    cells[attribute.id] = ranged?.range ? ranged : { raw: String(attribute.value), num: attribute.value }
  }
  return cells
}

// ---------- 창이 그릴 것: 먼저 그릴 값(seed)과 게임에 물은 답(profile)을 한 꼴로 ----------

/** 소속이 없는 선수의 구단 이름(본체가 이 글자를 준다: worldService의 clubName) */
export const FREE_AGENT = '자유 계약'

/** 값 하나를 화면에 어떻게 보일지: 글, 또는 모르는 값의 낱말(정보 없음, 없음) */
export type Shown = { kind: 'text'; text: string } | { kind: 'unknown' } | { kind: 'none' }

const text = (value: string): Shown => ({ kind: 'text', text: value })

/**
 * 표 줄의 날짜 글('2027.6.30')을 게임에 물은 답이 온 뒤와 같은 꼴('2027년 6월 30일')로 쓴다.
 * 먼저 그린 값과 받은 값의 글 모양이 같아야 답이 올 때 글이 바뀌며 깜빡이지 않는다. 그 꼴이 아니면 줄의 글 그대로 둔다.
 */
export function seedDate(raw: string): string {
  const found = /^(\d{4})\.(\d{1,2})\.(\d{1,2})$/.exec(raw.trim())
  return found ? formatDate({ year: Number(found[1]), month: Number(found[2]), day: Number(found[3]) }) : raw
}
const UNKNOWN: Shown = { kind: 'unknown' }
const NONE: Shown = { kind: 'none' }

/** 몸값·주급·계약 만료 세 칸의 한 칸 */
export interface CostCell {
  id: 'value' | 'wage' | 'contractEnd'
  label: string
  shown: Shown
}

/** 나머지 기본 정보의 한 칸. club은 엠블럼이 붙어 부품이 따로 그린다 */
export interface InfoRow {
  id: 'age' | 'birth' | 'nation' | 'club' | 'status' | 'foot' | 'weakFoot' | 'growth'
  label: string
  shown: Shown
}

export interface DrawerView {
  name: string
  position: string | undefined
  age: number | null
  /** 머리 줄에 쓰는 소속(모르면 없다). 소속이 없으면 '자유 계약' */
  club: string | undefined
  clubUid: number | null
  loanedTo: string | undefined
  /** 현재 능력, 잠재 능력(최대 200). 모르면 null */
  ca: number | null
  pa: number | null
  attributes: ProfileAttribute[]
  /** 능력치 id → 칸. 범위로 나온 능력치는 그 칸 그대로(range가 있다) */
  cells: Record<string, CellValue>
  /** 몸값·주급·계약 만료. 게임에 물은 답이 오기 전에는 표 줄에 있는 것만 든다(없으면 빈 목록) */
  cost: CostCell[]
  moneyFrom: 'game' | 'save' | null
  info: InfoRow[]
  /** 포지션 숙련도 15개와 숨은 능력치는 게임에 물은 답에만 있다 */
  positions: number[] | null
  hidden: PlayerProfile['hidden'] | null
  /** 세이브의 값을 보여 줄 때의 안내(게임의 지금 값이면 null) */
  sourceNote: string | null
  /** 게임에 물은 답이 왔는가 */
  loaded: boolean
}

/**
 * 먼저 그릴 값(seed)과 받은 정보(profile)를 창이 그릴 한 꼴로 합친다. 답이 오면 답이 앞서고, 답이 오기 전에는 줄에 있는 값으로 그린다
 * (그래서 '불러오는 중' 글 없이 큰 숫자와 능력치가 바로 보인다). 답이 오지 않았거나 못 받았으면(profile이 undefined나 null) 모르는 값을
 * '정보 없음'이라고 우기지 않고 그 칸을 두지 않는다. 답이 온 뒤에만 '정보 없음'과 '없음'을 가른다: 자유 계약 선수의 주급·계약 만료·입지·소속은
 * 원래 없는 값이라 '없음', 그 밖에 값이 비어 있으면 '정보 없음'이다.
 */
export function buildDrawerView(seed: PlayerSeed | undefined, profile: PlayerProfile | null | undefined): DrawerView {
  const loaded = profile !== null && profile !== undefined
  const seedCells = seed?.cells ?? {}
  const seedText = (id: string): string | undefined => seedCells[id]?.raw || undefined

  const name = loaded ? profile.name : (seed?.name ?? '')
  const position = loaded ? profile.position || undefined : seed?.position || undefined
  const club = loaded ? profile.club || undefined : seed?.club || undefined
  const age = loaded ? profile.age : (seed?.age ?? null)
  const ca = loaded ? profile.ca : (seed?.ca ?? null)
  const pa = loaded ? profile.pa : (seed?.pa ?? null)
  const freeAgent = club === FREE_AGENT
  const attributes = loaded ? profile.attributes : attributesFromCells(seedCells, isGoalkeeperPosition(position))

  let cost: CostCell[]
  if (loaded) {
    cost = [
      { id: 'value', label: '몸값', shown: profile.value ? text(moneyRange(profile.value)) : UNKNOWN },
      { id: 'wage', label: '주급', shown: profile.wage ? text(moneyRange(profile.wage)) : freeAgent ? NONE : UNKNOWN },
      { id: 'contractEnd', label: '계약 만료', shown: profile.contractEnd ? text(formatDate(profile.contractEnd)) : freeAgent ? NONE : UNKNOWN }
    ]
  } else {
    cost = (['value', 'wage', 'contractEnd'] as const).flatMap((id): CostCell[] => {
      const raw = seedText(id)
      return raw ? [{ id, label: FIELD_BY_ID[id].label, shown: text(id === 'contractEnd' ? seedDate(raw) : moneyRange(raw)) }] : []
    })
  }

  const info: InfoRow[] = []
  const add = (id: InfoRow['id'], label: string, shown: Shown | null): void => {
    if (shown) info.push({ id, label, shown })
  }
  if (loaded) {
    const foot = footSummary(profile.foot.left, profile.foot.right)
    const room = growthRoom(profile.ca, profile.pa)
    add('age', '나이', profile.age !== null ? text(`${profile.age}세`) : UNKNOWN)
    add('birth', '생년월일', profile.birth ? text(formatDate(profile.birth)) : UNKNOWN)
    add('nation', '국적', profile.nation ? text(profile.nation) : UNKNOWN)
    add('club', '소속', !profile.club ? UNKNOWN : freeAgent ? NONE : text(`${profile.club}${profile.loanedTo ? ` (임대 중: ${profile.loanedTo})` : ''}`))
    add('status', '계약상 입지', profile.squadStatus ? text(profile.squadStatus) : freeAgent ? NONE : UNKNOWN)
    add('foot', '주발', text(`${foot.main} (${foot.mainNote})`))
    add('weakFoot', '약발', foot.weak ? text(`${foot.weak} (${foot.weakNote})`) : NONE)
    add('growth', '성장 여지', room !== null ? text(`+${room}`) : null)
  } else {
    const nation = seedText('nationality')
    const status = seedText('squadStatus')
    add('age', '나이', age !== null ? text(`${age}세`) : null)
    add('nation', '국적', nation ? text(nation) : null)
    add('club', '소속', club ? (freeAgent ? NONE : text(club)) : null)
    add('status', '계약상 입지', status ? text(status) : null)
    add('growth', '성장 여지', ca !== null && pa !== null && growthRoom(ca, pa) !== null ? text(`+${growthRoom(ca, pa)}`) : null)
  }

  return {
    name,
    position,
    age,
    club,
    clubUid: loaded ? profile.clubUid : null,
    loanedTo: loaded ? profile.loanedTo : undefined,
    ca,
    pa,
    attributes,
    cells: cellsOfAttributes(attributes, seedCells),
    cost,
    moneyFrom: loaded ? profile.moneyFrom : null,
    info,
    positions: loaded ? profile.positions : null,
    hidden: loaded ? profile.hidden : null,
    sourceNote: loaded && profile.source === 'save' ? (profile.sourceNote ?? null) : null,
    loaded
  }
}
