/**
 * 점수 풀이(ScoreBreakdown)가 쓰는 순수 계산(디자인 적용 1차, C-07·C-15). 화면 부품은 이 함수들이 만든 줄과 문장을 그리기만 한다.
 *
 * - 풀이는 같은 네 칸 줄(항목 이름, 중립색 막대, 받은 점수 / 만점, 한 줄 설명)로 쓴다. 추천 점수(항목 여섯)와 보강 필요도(항목 넷)가 이 줄을 같이 쓴다.
 * - 줄의 상태: counted(값으로 셈함), unknown(값을 몰라 보통으로 봄: 빗금 막대와 '정보 없음, 보통으로 봄'), skipped(이 유형에서는 셈하지 않음).
 * - 합계는 곱하는 보정까지 넣은 식으로 적어 표의 총점과 같게 한다('항목 합 78.0 × 숙련 보정 0.9 = 70.2').
 * - 이 파일의 글은 어려운 통계 말을 쓰지 않는다(점수 차이를 재는 눈금 같은 말은 '계산 방법' 창 안에만 있다).
 *
 * 이 파일의 맨 위에는 숫자 상수를 두지 않는다(조정 상수는 대장 K에 있다).
 */
import { K } from '@shared/ledger'
import { people, pointsOf } from '@shared/numberFormat'
import { componentHelp, type Realism, type Recommendation, type RecommendTierId } from '@shared/recommend'
import { NEED_FACTOR_HELP, type SlotAnalysis } from '@shared/tactic'
import type { CandidateCategory } from '@shared/world'

/** 풀이의 한 줄. points와 max는 소수 첫째 자리까지 맞춘 값이다 */
export interface BreakdownRow {
  id: string
  label: string
  points: number
  max: number
  note: string
  state: 'counted' | 'unknown' | 'skipped'
  /** 항목 이름에 올리면 뜨는 풍선 글(없을 수 있다) */
  help?: string
  /** 앱이 어림한 값으로 셈한 줄이면 참(설명 앞에 중립색 '추정' 태그가 붙는다). 값을 몰라 보통으로 본 줄(unknown)은 추정이 아니라 '정보 없음'이다 */
  estimate?: boolean
}

/** 합계식: 항목 합 × 보정 … = 합계. 값이 1인 보정은 식에 적지 않는다 */
export interface BreakdownFormula {
  base: number
  factors: Array<{ label: string; value: number }>
  total: number
}

/** 모르는 값을 보통으로 본 줄의 말(빗금 막대 옆에 적는다) */
export const UNKNOWN_ROW_WORD = '정보 없음, 보통으로 봄'

/** 셈하지 않은 줄의 점수 칸 */
export const SKIPPED_ROW_WORD = '제외'

/** 점수 칸의 글: '44 / 50'. 점수나 만점에 소수가 있으면 소수 첫째 자리까지('3.4 / 14', '12.0 / 12.5') */
export function pointsText(row: Pick<BreakdownRow, 'points' | 'max'>): string {
  return pointsOf(row.points, row.max, Number.isInteger(row.points) && Number.isInteger(row.max) ? 0 : 1)
}

/** 만점에서 모자란 점수를 0.1 단위의 정수로(같은 값이 소수 오차로 갈리지 않게) */
const lossOf = (row: BreakdownRow): number => Math.round((row.max - row.points) * 10)

/**
 * 셈한 줄 가운데 만점에서 가장 많이 모자란 줄. 동점이면 앞의 줄.
 * 값을 몰라 보통으로 본 줄과 셈하지 않은 줄은 가리지 않는다(몰라서 채운 값을 '깎은 항목'으로 말하지 않는다). 깎인 줄이 없으면 null.
 */
export function biggestLoss(rows: readonly BreakdownRow[]): BreakdownRow | null {
  let best: BreakdownRow | null = null
  let bestLoss = 0
  for (const row of rows) {
    if (row.state !== 'counted') continue
    const loss = lossOf(row)
    if (loss > bestLoss) {
      best = row
      bestLoss = loss
    }
  }
  return best
}

/** 접힌 줄에 보이는 말: '점수를 가장 많이 깎은 항목: 비용 부담 3 / 14'. 깎인 줄이 없으면 빈 글자 */
export function lossLine(row: BreakdownRow | null): string {
  return row ? `점수를 가장 많이 깎은 항목: ${row.label} ${pointsText(row)}` : ''
}

/** 보정 값의 글: 소수 둘째 자리까지(0.9, 0.55) */
const factorText = (value: number): string => String(Math.round(value * 100) / 100)

/** 합계식 한 줄: '항목 합 78.0 × 숙련 보정 0.9 = 70.2'. 보정이 1이면 곱셈을 적지 않는다('항목 합 78.0 = 78.0') */
export function formulaLine(formula: BreakdownFormula): string {
  const steps = formula.factors.filter((each) => each.value !== 1).map((each) => ` × ${each.label} ${factorText(each.value)}`)
  return `항목 합 ${formula.base.toFixed(1)}${steps.join('')} = ${formula.total.toFixed(1)}`
}

/**
 * 합계에 든 모르는 몫을 한 문장으로. 모르는 값을 보통으로 본 줄이 없으면 null.
 * sum은 '항목 점수의 합'이다. 줄 점수는 하나씩 반올림해 둔 값이라 줄을 다시 더하면 합계식의 '항목 합'과 0.1점 어긋날 수 있으므로,
 * 풀이의 합계(추천 점수의 항목 합, 보강 필요도)를 아는 쪽은 그 값을 넘긴다. 안 넘기면 줄 점수를 더한다.
 */
export function unknownLine(rows: readonly BreakdownRow[], sum?: number): string | null {
  const unknown = rows.filter((row) => row.state === 'unknown')
  if (unknown.length === 0) return null
  const add = (list: readonly BreakdownRow[]): number => list.reduce((total, row) => total + Math.round(row.points * 10), 0) / 10
  const all = sum ?? add(rows.filter((row) => row.state !== 'skipped'))
  return `정보가 없어 보통으로 본 항목은 ${unknown.map((row) => row.label).join(', ')}이고, 항목 점수의 합 ${all.toFixed(1)}점 가운데 ${add(unknown).toFixed(1)}점이 그 몫입니다.`
}

/** 추천 점수의 항목 여섯 줄 */
export function recommendRows(reco: Recommendation, category: CandidateCategory): BreakdownRow[] {
  return reco.components.map((each) => ({
    id: each.id,
    label: each.label,
    points: each.points,
    max: each.max,
    note: each.note,
    state: !each.counted ? 'skipped' : each.assumed ? 'unknown' : 'counted',
    help: componentHelp(each.id, category)
  }))
}

/**
 * 앱이 어림한 값으로 셈한 줄에 '추정' 표지를 단다. 자유 계약 선수는 세이브에 주급이 적혀 있지 않아 같은 리그의 기대 주급으로 어림하므로,
 * 그 어림이 셈에 든 비용 줄이 추정이다(기대 주급을 구하지 못해 보통으로 본 줄은 unknown이라 추정이 아니다).
 */
export function markEstimates(rows: BreakdownRow[], candidate: { freeAgent: boolean; wage: number | null }): BreakdownRow[] {
  if (!candidate.freeAgent || candidate.wage !== null) return rows
  return rows.map((row) => (row.id === 'cost' && row.state === 'counted' ? { ...row, estimate: true } : row))
}

/** 추천 점수의 합계식: 항목 합에 숙련이 낮은 자리의 보정을 곱한 값이 총점이다(보정이 1이면 식에 적히지 않는다) */
export function recommendFormula(reco: Recommendation): BreakdownFormula {
  return { base: reco.base, factors: [{ label: '숙련 보정', value: reco.gate }], total: reco.total }
}

/** 점수 비율을 백분율 정수로 */
const percentOf = (share: number): number => Math.round(share * 100)

/**
 * 등급 한 문장과, 등급이 내려간 까닭. 등급은 점수의 절대값이 아니라 자격 후보 안의 순위로 매긴다(대장의 누적 비율).
 * 까닭은 두 가지다: 영입 현실성이 낮아 고려까지만 받는 경우(낮은 까닭을 함께 적는다)와 점수가 하한에 못 미쳐 보류인 경우.
 * 유형 밖 선수는 등급을 매기지 않는다.
 */
export function recommendTierLine(input: { qualified: number | null; tier: RecommendTierId; realism: Realism; total: number }): { line: string; downgrade: string[] } {
  const { qualified, tier, realism, total } = input
  if (tier === 'outside') {
    return { line: '이 유형의 자격이 없어 이름으로 찾아 보여 드린 선수라 등급을 매기지 않았습니다. 점수는 참고용입니다.', downgrade: [] }
  }
  const [top, good, maybe] = K.TIER_CUMULATIVE_SHARE.map(percentOf)
  const pool = qualified === null ? '' : `자격 후보 ${people(qualified)} 가운데 `
  const line = `${pool}상위 ${top}%까지 강력 추천, ${good}%까지 추천, ${maybe}%까지 고려이고 나머지는 보류입니다.`
  const downgrade: string[] = []
  // 현실성이 낮으면 점수 순위가 높아도 고려까지만 받는다. 이미 추천 이상일 수 없는 등급(고려, 보류)에서만 까닭으로 적는다
  if (realism.low && (tier === 'maybe' || tier === 'low')) {
    downgrade.push(`영입 현실성이 낮아 등급은 고려까지만 받을 수 있습니다. ${realism.reasons.map((reason) => `${reason}.`).join(' ')}`.trim())
  }
  if (total < K.TIER_MIN_TOTAL) {
    downgrade.push(`점수가 ${K.TIER_MIN_TOTAL}점에 못 미쳐 순위와 상관없이 보류입니다.`)
  }
  return { line, downgrade }
}

/** 보강 필요도의 항목 네 줄(주전이 없는 자리는 따지지 않은 항목이 '제외'로 나온다). 몰라서 보통 위험으로 계산한 항목은 'unknown'이다 */
export function needRows(slot: SlotAnalysis): BreakdownRow[] {
  return slot.factors.map((factor) => ({
    id: factor.id,
    label: factor.label,
    points: factor.points,
    max: factor.max,
    note: factor.note,
    state: !factor.counted ? 'skipped' : factor.assumed ? 'unknown' : 'counted',
    help: NEED_FACTOR_HELP[factor.id]
  }))
}

/**
 * 주전 적합도 풀이 안의 숙련 감점 한 토막: '(포지션 숙련 15에 따라 1.6점 빼면 71.8점)'. 두 국면의 숙련이 다르면 두 숙련을 함께 적는다:
 * '(포지션 숙련(공 소유 시 15, 공 미소유 시 12)에 따라 1.6점 빼면 71.8점)'. 국면 이름은 게임 낱말 그대로이고, 숫자 뒤에 조사를 붙이지 않는다(숫자에 따라 조사가 달라지지 않게).
 * 뺀 점수가 없거나 숙련을 모르면 빈 글자다.
 */
export function starterPenaltyNote(slot: Pick<SlotAnalysis, 'starterScore' | 'starterEff' | 'starterRating' | 'starterOopRating'>): string {
  const { starterScore: shown, starterEff: effective, starterRating: rating, starterOopRating: oopRating } = slot
  if (shown === null || effective === null || rating === null || shown - effective <= 0.05) return ''
  const mixed = oopRating !== null && oopRating !== rating
  const basis = mixed ? `포지션 숙련(공 소유 시 ${rating}, 공 미소유 시 ${oopRating})에 따라` : `포지션 숙련 ${rating}에 따라`
  return `(${basis} ${(shown - effective).toFixed(1)}점 빼면 ${effective.toFixed(1)}점)`
}
