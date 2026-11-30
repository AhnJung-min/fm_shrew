/**
 * 영입 후보 화면의 '추천 순서' 보기(줄 카드)에 쓰는 계산만 모은 곳: 왼쪽의 자리 카드, 머리 문장, 후보 한 명의 한 줄 평가와 강점, 더 보기.
 * 화면(components/TargetsSide.tsx, TargetsList.tsx)은 여기서 받은 값을 그리기만 한다.
 * 숫자는 영입 후보 표와 같은 값이다: 추천 점수, 주전 대비(gapEff), 유형. 여기서 새로 계산하는 점수는 없다.
 */
import { keyAttributesOf } from '@shared/keyAttributes'
import { K } from '@shared/ledger'
import type { NeedLevelId, SlotGroup } from '@shared/tactic'
import type { CellValue, Settings } from '@shared/types'
import { CATEGORY_LABEL, SAVE_ATTRIBUTE_ORDER, type CandidateBench, type CandidateCategory, type CandidateRow } from '@shared/world'
import { strengthsAndWeaknesses, type AttrPoint } from './playerSummary'

/** 처음 보여 주는 자리 카드 수(보강이 급한 순). 나머지는 '자리 더 보기'로 편다 */
export const SLOT_CARDS = 3
/** 처음 보여 주는 후보 수(가장 추천하는 선수 한 명과 그다음 다섯 명) */
export const LIST_FIRST = 6
/** '더 보기'를 누를 때마다 더 보여 주는 후보 수 */
export const LIST_STEP = 10

/** 주전 대비 차이를 화면에 보이는 자리(소수 한 자리)로 맞춘 값. 문장과 숫자가 어긋나지 않게 판정도 이 값으로 한다 */
const shownGap = (gap: number | null): number | null => (gap === null || !Number.isFinite(gap) ? null : Math.round(gap * 10) / 10)

// ---------- 자리 카드 ----------

export interface SlotCard {
  /** 자리 묶음의 id(같은 포지션·역할의 자리는 한 묶음이다) */
  id: string
  /** 묶음의 첫 자리 순번(자리 저장소에 넣는 값) */
  index: number
  /** '중앙 수비 (2자리)' */
  label: string
  roleLabel: string
  need: number
  level: NeedLevelId
  levelLabel: string
  /** '주전 가나다 64점'. 주전이 없으면 '주전 없음' */
  starter: string
  /** 지금 이 자리의 후보를 보고 있는가 */
  picked: boolean
}

/** 카드의 둘째 줄: 견주는 주전과 그 적합도(화면에 보이는 값). 자리가 여럿인 묶음은 그 가운데 가장 약한 주전이다 */
export function starterWord(bench: CandidateBench): string {
  const { starter } = bench
  if (!starter) return '주전 없음'
  return `주전 ${starter.name ?? ''} ${Math.round(starter.shownScore ?? starter.score)}점`.replace(/\s+/g, ' ')
}

/**
 * 왼쪽 '어느 자리를 보강할까요?'의 카드들. 보강이 급한 순으로 SLOT_CARDS개를 보이고, 지금 보는 자리가 그 밖에 있으면 끝에 덧붙인다
 * (고른 자리가 접힌 목록 안에 숨지 않게). all이면 모두 보인다. more는 아직 보이지 않는 자리 수다.
 */
export function slotCards(groupsByNeed: readonly SlotGroup[], pickedId: string | null, all: boolean): { cards: SlotCard[]; more: number } {
  const head = all ? groupsByNeed : groupsByNeed.slice(0, SLOT_CARDS)
  const picked = pickedId === null ? undefined : groupsByNeed.find((group) => group.id === pickedId)
  const shown = picked && !head.includes(picked) ? [...head, picked] : [...head]
  return {
    cards: shown.map((group) => ({
      id: group.id,
      index: group.slots[0],
      label: group.label,
      roleLabel: group.roleLabel,
      need: group.need,
      level: group.level,
      levelLabel: group.levelLabel,
      starter: starterWord(group.bench),
      picked: group.id === pickedId
    })),
    more: groupsByNeed.length - shown.length
  }
}

// ---------- 머리 문장 ----------

/** 제목에 적는 유형의 말: '수비형 미드필더 후보 16명', '수비형 미드필더 즉시 전력 6명' */
const KIND_WORD: Record<CandidateCategory, string> = {
  all: '후보',
  starter: CATEGORY_LABEL.starter,
  rotation: CATEGORY_LABEL.rotation,
  prospect: CATEGORY_LABEL.prospect,
  free: `${CATEGORY_LABEL.free} 후보`
}

/** 받은 줄 가운데 지금 주전보다 나은 선수 수(화면에 보이는 주전 대비가 0보다 큰 줄) */
export function betterCount(rows: ReadonlyArray<Pick<CandidateRow, 'gapEff'>>): number {
  return rows.filter((row) => (shownGap(row.gapEff) ?? 0) > 0).length
}

export interface TargetsHead {
  /** '수비형 미드필더 후보 16명' */
  title: string
  /** '지금 주전 가나다(적합도 64)보다 나은 선수가 5명 있습니다.' */
  line: string
}

/**
 * 오른쪽 맨 위의 두 줄. 제목은 보는 자리(또는 역할)와 유형, 그리고 조건에 맞는 선수 수다. 이름으로 찾는 중이면 이름이 맞는 선수 수를 적는다.
 * 문장은 견주는 주전과, 받은 줄 가운데 그 주전보다 나은 선수가 몇 명인지다. 줄이 잘려 왔으면(matched가 shown보다 크다) 어디까지 센 것인지 적는다.
 */
export function targetsHead(input: {
  /** 자리 묶음 이름('중앙 수비 (2자리)') 또는 직접 고른 역할 이름 */
  subject: string
  category: CandidateCategory
  /** 조건에 맞는 선수 수 */
  matched: number
  /** 받은 줄 수 */
  shown: number
  /** 받은 줄 가운데 지금 주전보다 나은 선수 수(betterCount) */
  better: number
  bench: CandidateBench
  /** 같은 포지션·역할의 자리 수(둘 이상이면 가장 약한 주전과 견준다) */
  groupSlots: number
  search: string
}): TargetsHead {
  const { subject, category, matched, shown, better, bench, groupSlots, search } = input
  const count = `${matched.toLocaleString()}명`
  const title = search.trim() ? `이름이 맞는 선수 ${count}` : `${subject} ${KIND_WORD[category]} ${count}`
  const { starter } = bench
  if (!starter) return { title, line: '내 팀에 이 자리 주전이 없어 견줄 기준이 없습니다.' }
  const who = `${groupSlots > 1 ? '가장 약한 주전' : '지금 주전'} ${starter.name ?? ''}(적합도 ${Math.round(starter.shownScore ?? starter.score)})`.replace(/\s+\(/, '(')
  if (matched === 0) return { title, line: `${who}과 견줍니다.` }
  const scope = matched > shown ? `추천 순서로 위에서 ${shown.toLocaleString()}명 가운데 ` : ''
  return { title, line: better > 0 ? `${scope}${who}보다 나은 선수가 ${better.toLocaleString()}명 있습니다.` : `${scope}${who}보다 나은 선수는 없습니다.` }
}

// ---------- 한 줄 평가 ----------

export interface Verdict {
  /** 이 선수가 오면 어떤가를 한 문장으로('지금 주전보다 확실히 낫습니다.') */
  lead: string
  /** 데려오는 데 드는 것을 한 문장으로('이적료가 들지 않습니다.'). 덧붙일 말이 없으면 null */
  extra: string | null
  /** 문장의 결: 주전보다 나음(good), 비슷하거나 번갈아 쓸 만함(even), 못 미침(low) */
  tone: 'good' | 'even' | 'low'
}

/**
 * 후보 한 명의 한 줄 평가. 표의 유형(즉시 전력, 로테이션 자원, 유망주)과 '주전 대비' 숫자를 말로 옮긴 것이라 새 판정은 없다.
 * - 즉시 전력: 차이가 이 역할의 보통 차이(sigma) 이상이면 '확실히 낫습니다', 0보다 크면 '낫습니다', 그 밖(주전 수준)은 '비슷합니다'.
 * - 로테이션 자원: 주전에는 못 미치지만 번갈아 쓸 만하다. 유망주만: 크면 주전감이다. 어느 유형에도 들지 않으면 못 미친다고 적는다.
 * 덧붙이는 말은 하나만: 소속이 없으면 이적료가 없다는 것, 그 밖에는 비용 부담 항목이 내 팀 중간 수준(K.COST_AT_MEDIAN) 이상으로 가벼우면
 * '값이 싼 편', 내 팀 최고 수준(K.COST_AT_TOP) 이하로 무거우면 '값이 비싼 편'이다. 비용을 몰라 보통으로 본 줄에는 적지 않는다.
 * 영입 현실성이 낮다는 것은 줄에 적지 않는다(표에도 표지를 달지 않기로 했다. 점수 풀이를 펴면 등급이 내려간 까닭으로 보인다).
 */
export function verdictOf(row: Pick<CandidateRow, 'categories' | 'gapEff' | 'club' | 'recommend'>, sigma: number | null): Verdict {
  const gap = shownGap(row.gapEff)
  const has = (category: CandidateCategory): boolean => row.categories.includes(category)
  let lead: string
  let tone: Verdict['tone']
  if (has('starter')) {
    if (gap === null) {
      lead = '오면 바로 주전감입니다.'
      tone = 'good'
    } else if (sigma !== null && sigma > 0 && gap >= sigma) {
      lead = '지금 주전보다 확실히 낫습니다.'
      tone = 'good'
    } else if (gap > 0) {
      lead = '지금 주전보다 낫습니다.'
      tone = 'good'
    } else {
      lead = '지금 주전과 비슷합니다.'
      tone = 'even'
    }
  } else if (has('rotation')) {
    lead = '주전에는 못 미치지만 번갈아 쓸 만합니다.'
    tone = 'even'
  } else if (has('prospect')) {
    lead = '아직은 모자라지만 크면 주전감입니다.'
    tone = 'even'
  } else {
    lead = gap !== null && gap > 0 ? '주전보다 낫지만 이 유형의 자격에는 들지 않습니다.' : '지금 주전에 못 미칩니다.'
    tone = gap !== null && gap > 0 ? 'even' : 'low'
  }

  let extra: string | null = null
  const cost = row.recommend.components.find((each) => each.id === 'cost')
  if (row.club === CATEGORY_LABEL.free) extra = '이적료가 들지 않습니다.'
  else if (cost && cost.counted && !cost.assumed && cost.max > 0) {
    const fit = cost.points / cost.max
    if (fit >= K.COST_AT_MEDIAN) extra = '값이 싼 편입니다.'
    else if (fit <= K.COST_AT_TOP) extra = '값이 비싼 편입니다.'
  }
  return { lead, extra, tone }
}

// ---------- 강점 ----------

/**
 * 후보의 강점: 고른 역할의 핵심 능력치 가운데 11 이상을 높은 순으로 셋까지(선수 정보 창, 스쿼드의 선수 목록과 같은 함수).
 * 후보의 능력치는 세이브 순서(SAVE_ATTRIBUTE_ORDER)의 수 목록이라 능력치 이름으로 옮겨서 넘긴다.
 */
export function candidateStrengths(row: Pick<CandidateRow, 'attributes'>, roleId: string, weights: Settings['roleWeights'], count = 3): AttrPoint[] {
  const cells: Record<string, CellValue> = {}
  SAVE_ATTRIBUTE_ORDER.forEach((id, at) => {
    const value = row.attributes[at]
    if (typeof value === 'number' && Number.isFinite(value)) cells[id] = { raw: String(value), num: value }
  })
  const core = keyAttributesOf(roleId, weights)
    .filter((key) => key.core)
    .map((key) => key.id)
  return strengthsAndWeaknesses(cells, core, count).strengths
}

// ---------- 나이 조건 ----------

/** 나이 막대의 범위(표 보기의 나이 칸과 같은 15~45세). 맨 오른쪽 끝(AGE_NO_LIMIT)은 '제한 없음'이다 */
export const AGE_MIN = 15
export const AGE_NO_LIMIT = 46

/** 저장된 나이 상한(글자, 비면 제한 없음)을 막대의 값으로. 범위를 벗어난 값은 끝에 붙인다 */
export function ageSliderValue(maxAge: string): number {
  const age = Number(maxAge)
  if (maxAge === '' || !Number.isFinite(age) || age <= 0) return AGE_NO_LIMIT
  return Math.min(AGE_NO_LIMIT - 1, Math.max(AGE_MIN, Math.round(age)))
}

/** 막대의 값을 저장할 나이 상한(글자)으로. 맨 오른쪽 끝은 제한 없음('') */
export function ageFromSlider(value: number): string {
  return value >= AGE_NO_LIMIT ? '' : String(Math.max(AGE_MIN, Math.round(value)))
}

/** 나이 조건을 말로: '28세 이하', 제한이 없으면 '제한 없음' */
export function ageWord(maxAge: string): string {
  const age = Number(maxAge)
  return maxAge === '' || !Number.isFinite(age) || age <= 0 ? '제한 없음' : `${Math.round(age)}세 이하`
}
