/**
 * 전술판 화면(위쪽 메뉴의 '전술판')의 계산만 모은 곳: 경기장에서 자리를 놓을 가로 위치, 옆 패널에 보일 자리, 그 자리의 영입 후보를 묻는 조건,
 * 후보 줄에 적을 돈과 차이. 화면(components/TacticsBoard.tsx, SlotPanel.tsx)은 여기서 받은 값을 그리기만 한다.
 */
import { formatPounds, shortRange } from '@shared/playerView'
import type { RecommendTierId } from '@shared/recommend'
import type { PositionKey } from '@shared/roles'
import type { SlotAnalysis, TacticAnalysis } from '@shared/tactic'
import type { Tactic } from '@shared/tacticModel'
import type { Settings } from '@shared/types'
import { CATEGORY_LABEL, type CandidateQuery, type CandidateRow, type CandidateSlotQuery, type PlayerMarket } from '@shared/world'
import { slotScopeOf, type SlotChoice } from './slotStore'

/** 옆 패널이 보여 주는 영입 후보 수 */
export const BOARD_CANDIDATES = 5
/** 옆 패널이 먼저 보여 주는 내 선수 수: 이 자리의 주전과 가장 맞는 다른 선수 하나(더 있으면 '더 보기'로 편다) */
export const BOARD_MINE = 2

/** 측면 자리의 가로 위치(경기장 폭의 %, 자리 가운데) */
const LEFT = 11
const RIGHT = 89

const isLeft = (key: PositionKey): boolean => key !== 'GK' && key.endsWith('L')
const isRight = (key: PositionKey): boolean => key.endsWith('R')

/**
 * 한 줄의 자리들을 경기장 폭의 몇 %에 놓을지(자리 가운데 기준, 줄의 차례 그대로 돌려준다).
 * 측면 포지션(왼쪽·오른쪽 수비, 윙백, 측면 미드, 측면 공격)은 바깥 줄에 놓고, 가운데 포지션은 그 사이에 고르게 놓는다.
 * 측면이 없는 줄(투톱, 스리백)은 가운데 자리들을 더 넓게 편다.
 */
export function lanesOf(row: readonly PositionKey[]): number[] {
  const central = row.filter((key) => !isLeft(key) && !isRight(key)).length
  const hasSide = central < row.length
  // 가운데 자리들이 차지하는 폭: 측면이 있으면 좁게, 없으면 넓게
  const span = central <= 1 ? 0 : hasSide ? (central === 2 ? 26 : 40) : central === 2 ? 32 : central === 3 ? 52 : 72
  let at = 0
  let lefts = 0
  let rights = 0
  return row.map((key) => {
    if (isLeft(key)) return LEFT + 13 * lefts++
    if (isRight(key)) return RIGHT - 13 * rights++
    const x = central <= 1 ? 50 : 50 - span / 2 + (span / (central - 1)) * at
    at++
    return Math.round(x * 10) / 10
  })
}

/**
 * 옆 패널에 보일 자리. 고른 자리가 있고 지금 전술(같은 포메이션)의 자리이면 그 자리, 아니면(가장 급한 자리를 따라감, 직접 고르기, 낡은 참조) 보강이 가장 급한 자리다.
 * 영입 후보 화면과 같은 저장소(slotStore)를 읽으므로 한쪽에서 고른 자리가 다른 쪽에도 걸린다.
 */
export function shownSlot(analysis: TacticAnalysis, choice: SlotChoice): SlotAnalysis | null {
  if (choice.kind === 'slot' && choice.ref.scope === slotScopeOf(analysis.tactic)) {
    const found = analysis.slots.find((each) => each.slot.index === choice.ref.index)
    if (found) return found
  }
  return analysis.byNeed[0] ?? null
}

/**
 * 후보 찾기에 보내는 자리 물음. 옛 전술(옛 14역할)은 지금까지와 같은 꼴(포메이션과 자리별 역할)로, 그 밖의 전술은 전술과 자리 번호로 묻는다.
 * 전술판, 영입 후보, 대시보드가 이 함수 하나로 물어서 같은 자리는 어디서나 같은 결과다.
 */
export function slotQueryOf(tactic: Tactic, settings: Pick<Settings, 'formation' | 'slotRoles'>, index: number): CandidateSlotQuery {
  return tactic.source === 'legacy' ? { formation: settings.formation, slotRoles: settings.slotRoles, index } : { tactic, index }
}

/** 그 자리의 영입 후보를 묻는 조건: 그 자리를 뛸 수 있는 즉시 전력(주전보다 나은 선수)을 추천 순으로. 대시보드의 영입 추천과 같은 기준이다 */
export function slotCandidateQuery(slot: SlotAnalysis, tactic: Tactic, settings: Pick<Settings, 'formation' | 'slotRoles'>): CandidateQuery {
  return {
    roleId: slot.group.roleId,
    category: 'starter',
    maxAge: null,
    onlyEligible: true,
    includeUnknownClub: false,
    search: '',
    expiringWithinMonths: null,
    slot: slotQueryOf(tactic, settings, slot.slot.index)
  }
}

/** 점수 색 칸의 단계: 강력 추천은 호박색, 추천과 고려는 파랑, 그 밖은 회색 */
export function tierKind(tier: RecommendTierId): 'top' | 'good' | 'rest' {
  return tier === 'top' ? 'top' : tier === 'good' || tier === 'maybe' ? 'good' : 'rest'
}

/**
 * 적합도 색 칸의 단계(내 선수): 80 이상 호박색, 70 이상 파랑, 그 밖은 회색. 약한 자리의 주전은 화면이 따로 붉게 칠한다.
 * 화면에 보이는 숫자(반올림한 정수)로 가른다: 79.8은 80으로 보이므로 80의 색이다(숫자와 색이 어긋나지 않게).
 */
export function fitKind(score: number): 'top' | 'good' | 'rest' {
  const shown = Math.round(score)
  return shown >= 80 ? 'top' : shown >= 70 ? 'good' : 'rest'
}

export interface CandidateMoney {
  /** 이적료 칸의 글. 소속이 없는 선수는 '이적료 없음', 모르면 빈 글자 */
  fee: string
  /** 주급 칸의 글. 모르면 빈 글자 */
  wage: string
}

/**
 * 후보 줄에 적을 이적료와 주급. 게임이 알려 준 값(범위로 올 수 있다)이 먼저이고, 없으면 세이브에 적힌 값을 쓴다(영입 후보 표와 같은 차례).
 * 소속이 없는 선수는 이적료가 들지 않는다.
 */
export function candidateMoney(row: CandidateRow, market: PlayerMarket | undefined): CandidateMoney {
  const free = row.club === CATEGORY_LABEL.free
  const fee = free ? '이적료 없음' : market?.value ? shortRange(market.value) : formatPounds(row.value)
  const wage = market?.wage ? market.wage.replace(/^주급\s*/, '') : formatPounds(row.wage)
  return { fee, wage }
}

/** 후보의 소속 글: 세이브가 모르면 게임이 알려 준 구단, 그것도 없으면 빈 글자 */
export function candidateClub(row: CandidateRow, market: PlayerMarket | undefined): string {
  return row.club || market?.club || ''
}
