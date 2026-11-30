/**
 * 표의 '보기': 준비된 열 묶음 셋을 붙은 단추로 고른다(디자인 적용 1차, C-06). 열을 하나씩 켜고 끄는 대신 쓰임새에 이름을 붙인 묶음을 한 번에 바꾼다.
 * 이름과 점수 열은 어느 보기에서나 그대로다. 고른 보기는 표마다 이 PC에 기억한다(localPref).
 *
 * - 영입 후보: 요약(지금 열 순서 앞부분, 능력치 열 없음) / 능력치(고른 자리 역할의 핵심·도움 능력치) / 모든 열(게임 화면 순서 전체).
 * - 스쿼드: 능력치(기술·정신·신체) / 계약(주급과 계약 열) / 모든 열.
 *
 * 영입 후보의 열 목록(요약의 앞 순서)도 여기 있다: 사용자가 직접 "가격이랑 주급, 현재 구단이 먼저 보였으면" 하고 정한 순서라
 * 시험(tests/viewPresets.test.ts)이 진짜 열 목록으로 그 순서를 지킨다.
 */
import { FIELDS } from '@shared/fields'
import type { KeyAttribute } from '@shared/keyAttributes'
import { WON_RATE_TEXT } from '@shared/playerView'
import { TERM_HELP } from '@shared/recommend'
import type { ColumnGroup, ColumnInfo } from '@shared/types'
import { SAVE_ATTRIBUTE_ORDER } from '@shared/world'
import type { SegmentOption } from '@/components/ui/Segmented'
import { termTip } from './glossary'
import { readPref, writePref } from './localPref'

export type TargetsView = 'summary' | 'attributes' | 'all'
export type SquadView = 'attributes' | 'contract' | 'all'

/** 영입 후보의 보기 단추(붙은 단추. '전체'는 유형 칩 쪽에 있어서 이쪽은 '모든 열'이다) */
export const TARGETS_VIEW_OPTIONS: readonly SegmentOption<TargetsView>[] = [
  { value: 'summary', label: '요약', tip: '이름과 추천 점수 뒤에 소속 구단, 몸값, 주급과 기본 정보를 봅니다.' },
  { value: 'attributes', label: '능력치', tip: '고른 자리 역할의 핵심과 도움 능력치만 점수 바로 뒤에 봅니다. 역할 가중치는 설정에서 고칩니다.' },
  { value: 'all', label: '모든 열', tip: '모든 능력치를 게임 화면 순서로 봅니다.' }
]

export const SQUAD_VIEW_OPTIONS: readonly SegmentOption<SquadView>[] = [
  { value: 'attributes', label: '능력치', tip: '기술, 정신, 신체 능력치를 봅니다.' },
  { value: 'contract', label: '계약', tip: '주급과 계약 만료 같은 계약 열을 봅니다.' },
  { value: 'all', label: '모든 열', tip: '골키퍼 능력치와 계약 열까지 모든 열을 봅니다.' }
]

// ---------- 영입 후보의 열 목록 ----------

const info = (header: string, field: string, label: string, numeric: boolean): ColumnInfo => ({
  header, field, group: 'info', short: header, label, isAttr: false, numeric
})

export const NAME = info('이름', 'name', '이름', false)
export const KIND: ColumnInfo = { ...info('유형', 'candidateKind', '이 선수가 드는 유형(즉시 전력, 로테이션 자원, 유망주, 자유 계약)', false), width: 170 }
/** 이름 다음에 고정하는 대표 점수 칸: 굵은 숫자와 등급 태그(막대 없음)라 좁다. 머리 풍선은 낱말 사전의 한 문장이다 */
export const RECO: ColumnInfo = { ...info('추천 점수', 'recommend', TERM_HELP.recommend, true), width: 104, hint: termTip('recommend') }
export const SCORE: ColumnInfo = { ...info('적합도', 'roleScore', TERM_HELP.fit, true), hint: termTip('fit') }
export const GAP = info(
  '주전 대비',
  'starterGap',
  '이 자리(역할) 내 주전과의 차이. 포지션 숙련과 나이를 감안한 비교 점수로 잰 값이라, 점수 풀이의 “주전보다 ○점 높습니다”와 같은 기준입니다. 칸에 마우스를 올리면 화면에 보이는 적합도끼리의 차이도 보입니다.',
  true
)
export const AGE = info('나이', 'age', '나이', true)
export const POSITION = info('포지션', 'position', '포지션', false)
export const CLUB: ColumnInfo = { ...info('소속 구단', 'club', '소속 구단. 임대 중이면 원 소속 구단(이적료를 받는 쪽)입니다', false), width: 220 }
// 너비를 고정한다: 열 너비는 앞쪽 줄의 글자 수로 어림하는데, 게임이 범위로 적어 주는 몸값("170~185억 원")은 나중에 도착해 더 길어서 잘렸다
export const VALUE: ColumnInfo = {
  ...info(
    '몸값',
    'value',
    `게임이 보여 주는 몸값(스카우트하지 않은 선수는 범위가 넓습니다). 게임에 묻기 전이나 FM이 꺼져 있을 때는 세이브에 적힌 기준 몸값을 원화로 바꾼 값(${WON_RATE_TEXT})`,
    true
  ),
  width: 156
}
export const WAGE: ColumnInfo = { ...info('주급', 'wage', `지금 받는 주급. 게임에 묻기 전이나 FM이 꺼져 있을 때는 세이브에 적힌 값을 원화로 바꾼 값(${WON_RATE_TEXT})`, true), width: 116 }
export const STATUS = info('입지', 'squadStatus', '계약에 적힌 팀 내 입지(구단이 약속한 역할)', false)
export const CONTRACT = info('계약 만료', 'contractEnd', '계약이 끝나는 날', true)
export const NATION = info('국적', 'nation', '국적', false)
export const ABILITY = info('현재 능력', 'ability', '현재 능력 (1~200)', true)
export const POTENTIAL = info('잠재 능력', 'potential', '잠재 능력 (1~200)', true)

/** 게임 화면에 보이는 능력치 열들: 기술 → 정신 → 신체 → 골키퍼 */
export const ATTRIBUTE_COLUMNS: Array<{ column: ColumnInfo; index: number }> = FIELDS.filter((field) => field.isAttr).map((field) => ({
  column: { header: field.label, field: field.id, group: field.group, short: field.short, label: field.label, isAttr: true, numeric: true },
  index: SAVE_ATTRIBUTE_ORDER.indexOf(field.id as (typeof SAVE_ATTRIBUTE_ORDER)[number])
}))

/** 이름·추천 점수 다음에 데려오는 데 드는 것(소속 구단, 몸값, 주급)을 먼저 보여 준다(사용자 요청) */
const LEAD: ColumnInfo[] = [NAME, RECO, CLUB, VALUE, WAGE, KIND, SCORE, GAP]
const TRAIL: ColumnInfo[] = [AGE, POSITION, CONTRACT, STATUS, NATION, ABILITY, POTENTIAL]

/** 모든 열: 게임 화면 순서 전체 */
export const TARGET_COLUMNS: ColumnInfo[] = [...LEAD, ...TRAIL, ...ATTRIBUTE_COLUMNS.map((each) => each.column)]

const ATTRIBUTE_BY_ID = new Map(ATTRIBUTE_COLUMNS.map((each) => [each.column.field, each.column]))

/**
 * '능력치' 보기의 열: 고른 자리(또는 역할)에서 가중치가 걸린 능력치(핵심 → 도움, 무거운 것부터)를 점수 열 바로 뒤에 놓는다.
 * 주요 능력치는 부르는 쪽이 고른다: 자리면 두 국면의 역할을 함께 본 것(profileKeyAttributes), 역할만 고르면 그 역할 하나의 것이다.
 * 능력치 열이 30개 넘게 이어지면 표를 옆으로 한참 밀어야 하고 어느 것이 이 자리에 중요한지 보이지 않았다.
 */
export function targetKeyColumns(keyAttributes: readonly KeyAttribute[]): ColumnInfo[] {
  const keys: ColumnInfo[] = []
  for (const key of keyAttributes) {
    const column = ATTRIBUTE_BY_ID.get(key.id)
    if (column) {
      keys.push({
        ...column,
        group: key.core ? 'key' : 'support',
        hint: `${column.label}: 이 역할의 ${key.core ? '핵심' : '도움'} 능력치(가중치 ${key.weight})`
      })
    }
  }
  return [...LEAD, ...keys, ...TRAIL]
}

/**
 * 영입 후보 표의 열. all은 모든 열(TARGET_COLUMNS), key는 고른 역할의 '능력치' 열(targetKeyColumns)이다.
 * 요약은 모든 열에서 능력치 열만 뺀 것이라 지금 열 순서의 앞부분(이름, 추천 점수, 소속 구단, 몸값, 주급, 유형, 적합도, 주전 대비 …)이 그대로다.
 */
export function targetsColumns(view: TargetsView, input: { all: ColumnInfo[]; key: ColumnInfo[] }): ColumnInfo[] {
  if (view === 'attributes') return input.key
  if (view === 'all') return input.all
  return input.all.filter((column) => !column.isAttr)
}

// ---------- 스쿼드의 열 보기 ----------

/** 보기마다 가리는 열 묶음. 이름 열은 어느 보기에서나 남는다 */
const SQUAD_HIDDEN: Record<SquadView, readonly ColumnGroup[]> = {
  attributes: ['goalkeeping', 'contract'],
  contract: ['technical', 'mental', 'physical', 'goalkeeping', 'key', 'support'],
  all: []
}

/** 그 보기가 가리는 열 묶음(스쿼드 화면 저장소의 hiddenGroups가 이 목록으로 시작한다) */
export function hiddenGroupsOf(view: SquadView): ColumnGroup[] {
  return [...SQUAD_HIDDEN[view]]
}

/** 가린 열 묶음이 어느 보기와 같은지(어느 것과도 다르면 null) */
export function squadViewOf(hidden: readonly ColumnGroup[]): SquadView | null {
  const set = new Set(hidden)
  for (const view of ['attributes', 'contract', 'all'] as const) {
    const wanted = SQUAD_HIDDEN[view]
    if (wanted.length === set.size && wanted.every((group) => set.has(group))) return view
  }
  return null
}

/** 스쿼드 표의 열: 그 보기가 가리는 묶음을 뺀다(이름 열은 늘 남는다). 포지션별 보기의 핵심·도움 열(key, support)도 묶음으로 센다 */
export function squadColumns(view: SquadView, columns: ColumnInfo[]): ColumnInfo[] {
  const hidden = new Set<ColumnGroup>(SQUAD_HIDDEN[view])
  return columns.filter((column) => column.field === 'name' || !hidden.has(column.group))
}

// ---------- 고른 보기를 이 PC에 기억한다 ----------

export const TARGETS_VIEW_KEY = 'fmb.targets.view'
export const SQUAD_VIEW_KEY = 'fmb.squad.view'
/** 보기가 대신하게 된 옛 체크 상자('이 역할의 주요 능력치만')의 열쇠. 한 번 옮겨 읽고 지운다 */
export const LEGACY_KEY_ONLY_KEY = 'fmb.targets.keyOnly'

const parseTargetsView = (raw: string): TargetsView | undefined => (raw === 'summary' || raw === 'attributes' || raw === 'all' ? raw : undefined)
const parseSquadView = (raw: string): SquadView | undefined => (raw === 'attributes' || raw === 'contract' || raw === 'all' ? raw : undefined)

export function writeTargetsView(view: TargetsView): void {
  writePref(TARGETS_VIEW_KEY, view)
}

export function writeSquadView(view: SquadView): void {
  writePref(SQUAD_VIEW_KEY, view)
}

/**
 * 기억해 둔 영입 후보의 보기. 기억이 없으면 옛 체크 상자의 값을 옮겨 읽고(껐으면 모든 열, 켰으면 능력치) 옛 열쇠를 지운다.
 * 둘 다 없으면 요약이다(처음 보이는 보기).
 */
export function readTargetsView(): TargetsView {
  const saved = readPref<TargetsView | null>(TARGETS_VIEW_KEY, parseTargetsView, null)
  if (saved !== null) return saved
  const legacy = readPref<TargetsView | null>(LEGACY_KEY_ONLY_KEY, (raw) => (raw === 'false' ? 'all' : raw === 'true' ? 'attributes' : undefined), null)
  if (legacy === null) return 'summary'
  writeTargetsView(legacy)
  writePref(LEGACY_KEY_ONLY_KEY, null)
  return legacy
}

/** 기억해 둔 스쿼드의 열 보기. 기억이 없으면 능력치(예전의 처음 모양: 골키퍼 능력치와 계약 열은 접어 둔다) */
export function readSquadView(): SquadView {
  return readPref<SquadView>(SQUAD_VIEW_KEY, parseSquadView, 'attributes')
}
