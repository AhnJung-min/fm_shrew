import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FIELDS } from '../src/shared/fields'
import { K, withLedger } from '../src/shared/ledger'
import {
  capTierByRealism,
  componentHelp,
  COMPONENT_LABEL,
  COMPONENT_ORDER,
  recommend,
  tierRanker,
  type Realism,
  type RecommendContext,
  type RecommendInput,
  type Traits
} from '../src/shared/recommend'
import { analyseTactic, NEED_FACTOR_HELP, NEED_FACTOR_LABEL, type TacticInput } from '../src/shared/tactic'
import type { CellValue, ColumnInfo, PlayerRow } from '../src/shared/types'
import type { CandidateCategory } from '../src/shared/world'
import {
  biggestLoss,
  formulaLine,
  lossLine,
  markEstimates,
  needRows,
  pointsText,
  recommendFormula,
  recommendRows,
  recommendTierLine,
  starterPenaltyNote,
  unknownLine,
  UNKNOWN_ROW_WORD,
  type BreakdownRow
} from '../src/renderer/src/lib/breakdown'

const CATEGORIES: CandidateCategory[] = ['all', 'starter', 'rotation', 'prospect', 'free']

/** 같은 순번이면 늘 같은 값이 나오는 난수 */
function rng(seed: number): () => number {
  let state = seed * 2654435761
  return () => {
    state = (state ^ (state << 13)) >>> 0
    state = (state ^ (state >>> 17)) >>> 0
    state = (state ^ (state << 5)) >>> 0
    return state / 0xffffffff
  }
}

const row = (patch: Partial<BreakdownRow> = {}): BreakdownRow => ({ id: 'x', label: '항목', points: 5, max: 10, note: '', state: 'counted', ...patch })

// ---------- 추천 점수 쪽 입력(recommend.test의 도우미와 같은 꼴) ----------

const goodTraits: Traits = { consistency: 14, injuryProneness: 6, importantMatches: 14, naturalFitness: 12, determination: 14, dirtiness: 6 }
const noTraits: Traits = { consistency: null, injuryProneness: null, importantMatches: null, naturalFitness: null, determination: null, dirtiness: null }

const input = (patch: Partial<RecommendInput> = {}): RecommendInput => ({
  category: 'all',
  goalkeeper: false,
  roleScore: 70,
  roleRating: 20,
  age: 26,
  ca: 130,
  pa: 135,
  value: 8_000_000,
  wage: 40_000,
  contractEnd: 2028 * 1000 + 181,
  squadStatus: 4,
  hasClub: true,
  traits: goodTraits,
  ...patch
})

const money = { medianWage: 40_000, topWage: 150_000, medianValue: 8_000_000, topValue: 45_000_000 }
const context = (patch: Partial<RecommendContext> = {}): RecommendContext => ({
  starter: { name: '가온', score: 66, ca: 125, age: 27 },
  backup: { score: 58 },
  today: { year: 2026, day: 181 },
  money,
  ...patch
})

describe('biggestLoss: 점수를 가장 많이 깎은 줄', () => {
  it('셈한 줄 가운데 만점에서 가장 많이 모자란 줄을 고른다(받은 점수가 낮은 줄이 아니라 모자란 점수가 큰 줄)', () => {
    const rows = [row({ id: 'a', points: 8, max: 10 }), row({ id: 'b', points: 3, max: 14 }), row({ id: 'c', points: 20, max: 30 })]
    expect(biggestLoss(rows)?.id).toBe('b')
    // 받은 점수가 가장 낮은 줄(a: 8, c: 20 가운데 a)이 아니라 만점이 큰 줄이 더 많이 깎였을 수 있다
    expect(biggestLoss([row({ id: 'small', points: 1, max: 2 }), row({ id: 'big', points: 20, max: 40 })])?.id).toBe('big')
  })

  it('동점이면 앞의 줄이다(소수 오차로 앞뒤가 갈리지 않는다)', () => {
    expect(biggestLoss([row({ id: 'a', points: 5, max: 10 }), row({ id: 'b', points: 10, max: 15 })])?.id).toBe('a')
    // 11.2 - 0.1과 14.1 - 3은 둘 다 11.1이지만 부동소수로는 11.099999999999998과 11.1이다
    expect(biggestLoss([row({ id: 'a', points: 0.1, max: 11.2 }), row({ id: 'b', points: 3, max: 14.1 })])?.id).toBe('a')
  })

  it('셈하지 않은 줄과 모르는 값을 보통으로 본 줄은 가리지 않는다(몰라서 채운 값을 깎은 항목으로 말하지 않는다)', () => {
    const rows = [row({ id: 'skipped', points: 0, max: 30, state: 'skipped' }), row({ id: 'unknown', points: 5, max: 10, state: 'unknown' }), row({ id: 'counted', points: 8, max: 10 })]
    expect(biggestLoss(rows)?.id).toBe('counted')
  })

  it('깎인 줄이 없으면 null이다(줄이 없을 때, 셈한 줄이 없을 때, 모두 만점일 때)', () => {
    expect(biggestLoss([])).toBeNull()
    expect(biggestLoss([row({ state: 'unknown' }), row({ state: 'skipped' })])).toBeNull()
    expect(biggestLoss([row({ points: 10, max: 10 }), row({ points: 4, max: 4 })])).toBeNull()
  })
})

describe('lossLine와 pointsText: 접힌 줄의 한마디', () => {
  it('점수를 가장 많이 깎은 항목: 이름 받은 점수 / 만점', () => {
    expect(lossLine(row({ label: '비용 부담', points: 3, max: 14 }))).toBe('점수를 가장 많이 깎은 항목: 비용 부담 3 / 14')
    expect(lossLine(row({ label: '비용 부담', points: 3.4, max: 14 }))).toBe('점수를 가장 많이 깎은 항목: 비용 부담 3.4 / 14')
  })

  it('깎은 줄이 없으면 빈 글자다', () => {
    expect(lossLine(null)).toBe('')
  })

  it('점수 칸은 정수면 정수로, 소수가 있으면 소수 첫째 자리까지, 만점이 소수면 점수도 소수 첫째 자리까지 쓴다', () => {
    expect(pointsText({ points: 44, max: 50 })).toBe('44 / 50')
    expect(pointsText({ points: 3.4, max: 14 })).toBe('3.4 / 14')
    expect(pointsText({ points: 12, max: 12.5 })).toBe('12.0 / 12.5')
    expect(pointsText({ points: 8.5, max: 9.4 })).toBe('8.5 / 9.4')
  })
})

describe('formulaLine: 보정까지 넣은 합계식', () => {
  it('항목 합 × 보정 = 합계(보정이 1이 아니면 곱셈을 적는다)', () => {
    expect(formulaLine({ base: 78, factors: [{ label: '숙련 보정', value: 0.9 }], total: 70.2 })).toBe('항목 합 78.0 × 숙련 보정 0.9 = 70.2')
    expect(formulaLine({ base: 78, factors: [{ label: '숙련 보정', value: 0.55 }], total: 42.9 })).toBe('항목 합 78.0 × 숙련 보정 0.55 = 42.9')
  })

  it('보정이 1이면 곱셈을 적지 않는다', () => {
    const text = formulaLine({ base: 78, factors: [{ label: '숙련 보정', value: 1 }], total: 78 })
    expect(text).toBe('항목 합 78.0 = 78.0')
    expect(text).not.toContain('×')
    expect(formulaLine({ base: 78, factors: [], total: 78 })).not.toContain('×')
  })

  it('보정이 여럿이면 1이 아닌 것만 차례로 곱한다', () => {
    expect(
      formulaLine({
        base: 80,
        factors: [
          { label: '가', value: 0.5 },
          { label: '나', value: 1 },
          { label: '다', value: 0.8 }
        ],
        total: 32
      })
    ).toBe('항목 합 80.0 × 가 0.5 × 다 0.8 = 32.0')
  })
})

describe('recommendFormula: 항목 합 × 보정 = 총점', () => {
  it('base, gate, total이 Recommendation과 같고 round1(base × gate) = total이다(여러 입력)', () => {
    const random = rng(41)
    let gated = 0
    let plain = 0
    for (let i = 0; i < 300; i++) {
      const category = CATEGORIES[i % CATEGORIES.length]
      const reco = recommend(
        input({
          category,
          roleScore: 35 + random() * 60,
          // 숙련 1~20: 10 미만이면 곱셈 보정이 걸린다
          roleRating: 1 + Math.floor(random() * 20),
          age: 17 + Math.floor(random() * 20),
          ca: 90 + Math.floor(random() * 90),
          pa: 100 + Math.floor(random() * 90),
          wage: random() < 0.15 ? null : Math.round(10_000 + random() * 200_000)
        }),
        context({ need: random() < 0.5 ? null : Math.round(random() * 100) })
      )
      const formula = recommendFormula(reco)
      expect(formula.base).toBe(reco.base)
      expect(formula.factors).toEqual([{ label: '숙련 보정', value: reco.gate }])
      expect(formula.total).toBe(reco.total)
      expect(Math.round(formula.base * formula.factors[0].value * 10) / 10).toBe(formula.total)
      const text = formulaLine(formula)
      expect(text.endsWith(`= ${reco.total.toFixed(1)}`), text).toBe(true)
      expect(text.startsWith(`항목 합 ${reco.base.toFixed(1)}`), text).toBe(true)
      expect(text.includes('×'), text).toBe(reco.gate < 1)
      if (reco.gate < 1) gated++
      else plain++
    }
    // 보정이 걸린 입력과 안 걸린 입력이 모두 있어야 위 단언이 두 길을 다 본 것이다
    expect(gated).toBeGreaterThan(30)
    expect(plain).toBeGreaterThan(30)
  })
})

describe('recommendRows: 항목 여섯 줄', () => {
  it('유형의 가중치 순서대로 여섯 줄이고 점수, 만점, 설명, 풍선 글이 Recommendation 그대로다', () => {
    for (const category of CATEGORIES) {
      const reco = recommend(input({ category }), context())
      const rows = recommendRows(reco, category)
      expect(rows.map((each) => each.id)).toEqual(COMPONENT_ORDER)
      for (const each of rows) {
        const source = reco.components.find((component) => component.id === each.id)!
        expect(each.label).toBe(COMPONENT_LABEL[source.id])
        expect(each.points).toBe(source.points)
        expect(each.max).toBe(source.max)
        expect(each.note).toBe(source.note)
        expect(each.help).toBe(componentHelp(source.id, category))
        expect(each.state, `${category} ${each.id}`).toBe('counted')
      }
    }
  })

  it('몰라서 보통으로 본 항목은 unknown이다: 나이, 비용(내 팀 수준을 모를 때), 신뢰성(숨은 능력치를 모를 때)', () => {
    const reco = recommend(input({ age: null, traits: noTraits }), context({ money: null }))
    const rows = recommendRows(reco, 'all')
    expect(rows.filter((each) => each.state === 'unknown').map((each) => each.id)).toEqual(['age', 'cost', 'reliability'])
    for (const each of rows.filter((entry) => entry.state === 'unknown')) {
      // 보통(0.5)으로 본 점수는 만점의 절반이다
      expect(each.points).toBeCloseTo(each.max * K.UNKNOWN_FIT, 1)
    }
    // 모르는 줄 때문에 접힌 줄의 한마디가 그 줄을 가리키지 않는다
    expect(['age', 'cost', 'reliability']).not.toContain(biggestLoss(rows)?.id)
  })

  it('유형에서 셈하지 않는 항목은 skipped이고 합계에서 빠진다', () => {
    const weights = { ...K.RECOMMEND_WEIGHTS, all: { ...K.RECOMMEND_WEIGHTS.all, immediate: 52, maturity: 0 } }
    const rows = withLedger({ RECOMMEND_WEIGHTS: weights }, () => recommendRows(recommend(input(), context()), 'all'))
    const maturity = rows.find((each) => each.id === 'maturity')!
    expect(maturity.state).toBe('skipped')
    expect(maturity.max).toBe(0)
    expect(rows.filter((each) => each.state === 'skipped')).toHaveLength(1)
  })
})

describe('markEstimates: 어림한 값으로 셈한 줄의 추정 표지', () => {
  const expectedWage = (): number => 30_000

  it('자유 계약 선수의 비용 줄은 기대 주급으로 어림했으므로 추정이다(그 밖의 줄은 아니다)', () => {
    const reco = recommend(input({ hasClub: false, wage: null }), context({ expectedWage }))
    const rows = markEstimates(recommendRows(reco, 'free'), { freeAgent: true, wage: null })
    expect(rows.filter((each) => each.estimate).map((each) => each.id)).toEqual(['cost'])
    // 합계와 점수는 그대로다(표지만 더한다)
    expect(rows.map((each) => each.points)).toEqual(recommendRows(reco, 'free').map((each) => each.points))
  })

  it('기대 주급을 구하지 못해 보통으로 본 비용 줄은 추정이 아니라 정보 없음이다', () => {
    const reco = recommend(input({ hasClub: false, wage: null }), context())
    const rows = markEstimates(recommendRows(reco, 'free'), { freeAgent: true, wage: null })
    expect(rows.find((each) => each.id === 'cost')!.state).toBe('unknown')
    expect(rows.some((each) => each.estimate)).toBe(false)
  })

  it('세이브에 주급이 적힌 선수와 소속이 있는 선수는 표지를 달지 않는다', () => {
    const reco = recommend(input({ hasClub: false, wage: 25_000 }), context({ expectedWage }))
    expect(markEstimates(recommendRows(reco, 'free'), { freeAgent: true, wage: 25_000 }).some((each) => each.estimate)).toBe(false)
    const club = recommend(input({ hasClub: true }), context({ expectedWage }))
    expect(markEstimates(recommendRows(club, 'all'), { freeAgent: false, wage: null }).some((each) => each.estimate)).toBe(false)
  })

  it('받은 줄을 바꾸지 않는다(새 배열과 새 줄만 만든다)', () => {
    const reco = recommend(input({ hasClub: false, wage: null }), context({ expectedWage }))
    const before = recommendRows(reco, 'free')
    const snapshot = JSON.stringify(before)
    markEstimates(before, { freeAgent: true, wage: null })
    expect(JSON.stringify(before)).toBe(snapshot)
  })
})

describe('unknownLine: 모르는 몫 한 문장', () => {
  it('모르는 줄이 없으면 null이다', () => {
    expect(unknownLine([row(), row({ state: 'skipped', points: 0, max: 0 })])).toBeNull()
  })

  it('보통으로 본 항목 이름과 그 점수가 항목 점수의 합 가운데 얼마인지 적는다', () => {
    const rows = [
      row({ id: 'a', label: '즉시 전력', points: 30, max: 40 }),
      row({ id: 'b', label: '비용 부담', points: 7, max: 14, state: 'unknown' }),
      row({ id: 'c', label: '신뢰성', points: 6, max: 12, state: 'unknown' }),
      row({ id: 'd', label: '성숙 시 전력', points: 0, max: 0, state: 'skipped' })
    ]
    expect(unknownLine(rows)).toBe('정보가 없어 보통으로 본 항목은 비용 부담, 신뢰성이고, 항목 점수의 합 43.0점 가운데 13.0점이 그 몫입니다.')
  })

  it('실제 입력에서도 모르는 점수의 합이 항목 점수의 합 안에 든다', () => {
    const reco = recommend(input({ traits: noTraits }), context())
    const rows = recommendRows(reco, 'all')
    const line = unknownLine(rows, reco.base)!
    const guessed = rows.filter((each) => each.state === 'unknown').reduce((sum, each) => sum + each.points, 0)
    expect(line).toContain(`${reco.base.toFixed(1)}점 가운데 ${guessed.toFixed(1)}점`)
    expect(line).toContain('신뢰성')
  })

  it('합을 넘기면 줄을 다시 더하지 않고 그 값을 적는다(안 넘기면 줄 점수를 더한다)', () => {
    const rows = [row({ id: 'a', label: '즉시 전력', points: 30, max: 40 }), row({ id: 'b', label: '비용 부담', points: 7, max: 14, state: 'unknown' })]
    expect(unknownLine(rows)).toContain('항목 점수의 합 37.0점 가운데 7.0점')
    // 줄 점수는 하나씩 반올림된 값이라 다시 더하면 반올림 전 합과 0.1점 어긋날 수 있다. 합계를 아는 쪽이 그 값을 넘긴다
    expect(unknownLine(rows, 37.1)).toContain('항목 점수의 합 37.1점 가운데 7.0점')
  })

  it('추천 점수 풀이에서는 문장 속 항목 점수의 합이 바로 위 합계식의 항목 합(reco.base)과 같다(0.1점도 어긋나지 않는다)', () => {
    const random = rng(23)
    let withUnknown = 0
    let drifted = 0
    for (let i = 0; i < 400; i++) {
      const category = CATEGORIES[i % CATEGORIES.length]
      const reco = recommend(
        input({
          category,
          roleScore: 35 + random() * 60,
          roleRating: 1 + Math.floor(random() * 20),
          age: random() < 0.3 ? null : 17 + Math.floor(random() * 20),
          ca: 90 + Math.floor(random() * 90),
          pa: 100 + Math.floor(random() * 90),
          wage: random() < 0.15 ? null : Math.round(10_000 + random() * 200_000),
          traits: random() < 0.4 ? noTraits : goodTraits
        }),
        context({ need: random() < 0.5 ? null : Math.round(random() * 100) })
      )
      const rows = recommendRows(reco, category)
      const line = unknownLine(rows, reco.base)
      if (line === null) continue
      withUnknown++
      const formula = formulaLine(recommendFormula(reco))
      expect(formula.startsWith(`항목 합 ${reco.base.toFixed(1)}`), formula).toBe(true)
      expect(line, line).toContain(`항목 점수의 합 ${reco.base.toFixed(1)}점 가운데`)
      // 줄 점수를 다시 더하면 어긋나는 입력이 실제로 있어야, 위 단언이 합을 넘기는 길을 본 것이다
      const readded = rows.filter((each) => each.state !== 'skipped').reduce((sum, each) => sum + each.points, 0)
      if (Math.abs(readded - reco.base) > 0.05) {
        drifted++
        expect(unknownLine(rows), '합을 안 넘기면 합계식과 다른 값이 적힌다').not.toBe(line)
      }
    }
    expect(withUnknown).toBeGreaterThan(100)
    expect(drifted).toBeGreaterThan(10)
  })

  it('보강 필요도 풀이에서는 문장 속 항목 점수의 합이 그 자리의 필요도(slot.need)다', () => {
    const analysis = analysisOf(squad({ end: null }))
    const starters = analysis.slots.filter((each) => each.slot.starter)
    expect(starters.length).toBeGreaterThan(5)
    for (const slot of starters) {
      const line = unknownLine(needRows(slot), slot.need)
      expect(line, `${slot.label}: 계약 만료일을 모르는 주전의 풀이에는 모르는 몫 문장이 있다`).not.toBeNull()
      expect(line).toContain(`항목 점수의 합 ${slot.need.toFixed(1)}점 가운데`)
    }
  })

  it('부르는 쪽(영입 후보 풀이, 전술판의 자리 풀이)이 풀이의 합계를 넘긴다', () => {
    // 미리보기 자료에는 모르는 값이 없어 화면 시나리오로는 이 문장이 보이지 않는다. 합을 안 넘기면 줄을 다시 더한 값이 적혀 합계식과 0.1점 어긋난다
    const base = join(__dirname, '..', 'src', 'renderer', 'src', 'components')
    expect(readFileSync(join(base, 'RecommendPanel.tsx'), 'utf8')).toContain('unknownLine(rows, reco.base)')
    expect(readFileSync(join(base, 'TacticPanel.tsx'), 'utf8')).toContain('unknownLine(rows, slot.need)')
  })

  it("모르는 값의 말은 '정보 없음'이다", () => {
    expect(UNKNOWN_ROW_WORD).toContain('정보 없음')
    expect(UNKNOWN_ROW_WORD).toContain('보통으로 봄')
  })
})

describe('recommendTierLine: 등급 한 문장과 내려간 까닭', () => {
  const none: Realism = { low: false, reasons: [] }

  it('대장의 누적 비율(5%, 20%, 50%)과 자격 후보 수를 쓴다', () => {
    const { line, downgrade } = recommendTierLine({ qualified: 412, tier: 'good', realism: none, total: 80 })
    expect(line).toContain('자격 후보 412명 가운데')
    expect(line).toContain('상위 5%까지 강력 추천')
    expect(line).toContain('20%까지 추천')
    expect(line).toContain('50%까지 고려')
    expect(downgrade).toEqual([])
  })

  it('비율을 대장에서 읽는다(값을 바꾸면 문장이 따라간다)', () => {
    const { line } = withLedger({ TIER_CUMULATIVE_SHARE: [0.1, 0.3, 0.6] }, () => recommendTierLine({ qualified: 20, tier: 'top', realism: none, total: 90 }))
    expect(line).toContain('상위 10%까지 강력 추천')
    expect(line).toContain('30%까지 추천')
    expect(line).toContain('60%까지 고려')
  })

  it('자격 후보 수를 모르면 그 말을 빼고 천 단위 쉼표를 쓴다', () => {
    expect(recommendTierLine({ qualified: null, tier: 'good', realism: none, total: 80 }).line).not.toContain('자격 후보')
    expect(recommendTierLine({ qualified: 1234, tier: 'good', realism: none, total: 80 }).line).toContain('자격 후보 1,234명 가운데')
  })

  it('영입 현실성이 낮아 고려까지로 제한된 선수는 그 까닭(낮은 이유 문장)을 적는다', () => {
    const realism: Realism = { low: true, reasons: ['주급이 내 팀 최고 주급의 1.4배입니다', '다른 구단(가온 시티)과 계약을 마쳤습니다'] }
    const { downgrade } = recommendTierLine({ qualified: 300, tier: 'maybe', realism, total: 82 })
    expect(downgrade).toHaveLength(1)
    expect(downgrade[0]).toContain('영입 현실성이 낮아')
    expect(downgrade[0]).toContain('고려까지만')
    expect(downgrade[0]).toContain('주급이 내 팀 최고 주급의 1.4배입니다.')
    expect(downgrade[0]).toContain('다른 구단(가온 시티)과 계약을 마쳤습니다.')
  })

  it('현실성이 낮지 않으면, 또 추천 이상이면 그 까닭을 적지 않는다', () => {
    expect(recommendTierLine({ qualified: 300, tier: 'maybe', realism: none, total: 82 }).downgrade).toEqual([])
    // 추천 이상은 현실성이 낮을 수 없다(등급이 고려로 제한된다). 입력이 어긋나도 까닭을 지어내지 않는다
    expect(recommendTierLine({ qualified: 300, tier: 'good', realism: { low: true, reasons: ['x'] }, total: 82 }).downgrade).toEqual([])
  })

  it('점수가 하한에 못 미쳐 보류인 선수는 그 하한을 대장에서 읽어 적는다', () => {
    const low = recommendTierLine({ qualified: 300, tier: 'low', realism: none, total: 55 })
    expect(low.downgrade).toEqual([`점수가 ${K.TIER_MIN_TOTAL}점에 못 미쳐 순위와 상관없이 보류입니다.`])
    expect(low.downgrade[0]).toContain('60점')
    const changed = withLedger({ TIER_MIN_TOTAL: 70 }, () => recommendTierLine({ qualified: 300, tier: 'low', realism: none, total: 65 }))
    expect(changed.downgrade[0]).toContain('70점')
    // 하한을 넘으면 점수 때문에 보류가 된 것이 아니다
    expect(recommendTierLine({ qualified: 300, tier: 'low', realism: none, total: 60 }).downgrade).toEqual([])
  })

  it('현실성이 낮고 점수도 낮으면 까닭이 둘이다', () => {
    const { downgrade } = recommendTierLine({ qualified: 300, tier: 'low', realism: { low: true, reasons: ['소속 팀의 핵심 선수입니다'] }, total: 51 })
    expect(downgrade).toHaveLength(2)
  })

  it('유형 밖 선수는 등급을 매기지 않았다고 말하고 까닭은 없다', () => {
    const { line, downgrade } = recommendTierLine({ qualified: 300, tier: 'outside', realism: none, total: 40 })
    expect(line).toContain('등급을 매기지 않았습니다')
    expect(downgrade).toEqual([])
  })

  it('실제 추천 결과의 현실성과 등급을 거치면 까닭이 맞게 나온다(주급이 내 팀 최고의 1.3배 이상이면 고려까지)', () => {
    const rich = recommend(input({ wage: 250_000, roleScore: 90 }), context())
    expect(rich.realism.low).toBe(true)
    const ranker = tierRanker([{ total: 99, low: false }, { total: rich.total, low: true }])
    const tier = capTierByRealism(ranker(rich.total, true), rich.realism)
    expect(tier).toBe('maybe')
    const { downgrade } = recommendTierLine({ qualified: 2, tier, realism: rich.realism, total: rich.total })
    expect(downgrade).toHaveLength(1)
    expect(downgrade[0]).toContain(rich.realism.reasons[0])
  })
})

// ---------- 보강 필요도 쪽: 작은 팀으로 자리 풀이를 만든다 ----------

const ATTRS = FIELDS.filter((field) => field.isAttr)
const info = (header: string, field: string): ColumnInfo => ({ header, field, group: 'info', short: header, label: header, isAttr: false, numeric: field !== 'name' && field !== 'position' })
const COLUMNS: ColumnInfo[] = [
  info('이름', 'name'),
  info('포지션', 'position'),
  info('나이', 'age'),
  info('현재 능력', 'ability'),
  info('잠재 능력', 'potential'),
  info('계약 만료', 'contractEnd'),
  ...ATTRS.map((field): ColumnInfo => ({ header: field.label, field: field.id, group: field.group, short: field.short, label: field.label, isAttr: true, numeric: true }))
]
const num = (value: number): CellValue => ({ raw: String(value), num: value })

let counter = 1
function player(spec: { name: string; position: string; level: number; age?: number; end?: number }): PlayerRow {
  const cells: Record<string, CellValue> = {
    이름: { raw: spec.name, num: null },
    포지션: { raw: spec.position, num: null },
    나이: spec.age === undefined ? { raw: '', num: null } : num(spec.age),
    '현재 능력': num(120),
    '잠재 능력': num(125),
    '계약 만료': spec.end ? num(spec.end) : { raw: '', num: null }
  }
  for (const field of ATTRS) cells[field.label] = num(spec.level)
  // 숙련 숫자가 없는 줄이다: 선수는 포지션 글에 적힌 자리만 뛴다
  return { idx: counter++, name: spec.name, cells }
}

const analysisOf = (rows: PlayerRow[]) => {
  const tactic: TacticInput = { rows, columns: COLUMNS, today: { year: 2026, month: 7, day: 1 }, formation: '4-4-2', slotRoles: {}, roleWeights: {} }
  return analyseTactic(tactic)!
}

/** 4-4-2를 채우는 지어낸 선수들. 계약 만료일(end)과 나이(age)를 일부러 비울 수 있다 */
function squad(patch: { end?: number | null; age?: number | null; skip?: string } = {}): PlayerRow[] {
  const end = patch.end === null ? undefined : (patch.end ?? 20290630)
  const age = patch.age === null ? undefined : (patch.age ?? 26)
  const list = [
    ['골키퍼1', 'GK', 14],
    ['골키퍼2', 'GK', 11],
    ['왼풀백', 'D (L)', 13],
    ['왼풀백후보', 'D (L)', 11],
    ['오른풀백', 'D (R)', 13],
    ['센터백1', 'D (C)', 14],
    ['센터백2', 'D (C)', 13],
    ['센터백3', 'D (C)', 12],
    ['왼미드', 'M (L)', 13],
    ['오른미드', 'M (R)', 13],
    ['중미1', 'M (C)', 14],
    ['중미2', 'M (C)', 13],
    ['공격수1', 'ST (C)', 14],
    ['공격수2', 'ST (C)', 13]
  ] as const
  return list.filter(([name]) => !patch.skip || !name.startsWith(patch.skip)).map(([name, position, level]) => player({ name, position, level, age, end }))
}

describe('needRows: 보강 필요도 항목 네 줄', () => {
  it('자리마다 네 줄이고 이름, 점수, 최대 점수, 설명, 풍선 글이 분석 결과 그대로다', () => {
    const analysis = analysisOf(squad())
    for (const slot of analysis.slots) {
      const rows = needRows(slot)
      expect(rows.map((each) => each.id)).toEqual(['quality', 'depth', 'age', 'contract'])
      expect(rows.map((each) => each.label)).toEqual(Object.values(NEED_FACTOR_LABEL))
      slot.factors.forEach((factor, i) => {
        expect(rows[i].points).toBe(factor.points)
        expect(rows[i].max).toBe(factor.max)
        expect(rows[i].note).toBe(factor.note)
        expect(rows[i].help).toBe(NEED_FACTOR_HELP[factor.id])
        expect(rows[i].state).toBe('counted')
      })
      // 네 줄의 점수를 더하면 필요도다(소수 반올림 오차 안에서)
      expect(Math.abs(rows.reduce((sum, each) => sum + each.points, 0) - slot.need)).toBeLessThan(0.5)
    }
  })

  it('몰라서 보통 위험으로 계산한 항목(assumed)은 unknown이다: 계약 만료일을 모르는 주전', () => {
    const analysis = analysisOf(squad({ end: null }))
    const starterSlot = analysis.slots.find((each) => each.slot.starter && each.slot.position === 'DC')!
    const rows = needRows(starterSlot)
    expect(rows.filter((each) => each.state === 'unknown').map((each) => each.id)).toEqual(['contract'])
    expect(rows.find((each) => each.id === 'contract')!.points).toBeGreaterThan(0)
    expect(unknownLine(rows)).toContain('주전 계약')
  })

  it('나이를 모르는 주전도 unknown이고 접힌 줄의 한마디가 그 줄을 가리키지 않는다', () => {
    const analysis = analysisOf(squad({ age: null }))
    const rows = needRows(analysis.slots.find((each) => each.slot.starter && each.slot.position === 'DC')!)
    expect(rows.find((each) => each.id === 'age')!.state).toBe('unknown')
    expect(biggestLoss(rows)?.id).not.toBe('age')
  })

  it('주전이 없는 자리는 주전 전력 한 줄만 셈하고 나머지 셋은 skipped다', () => {
    const analysis = analysisOf(squad({ skip: '공격수' }))
    const empty = analysis.slots.find((each) => each.slot.position === 'ST')!
    const rows = needRows(empty)
    expect(rows).toHaveLength(4)
    expect(rows.map((each) => each.state)).toEqual(['counted', 'skipped', 'skipped', 'skipped'])
    expect(rows[0].points).toBe(100)
  })
})

describe('starterPenaltyNote: 주전 적합도 풀이 안의 숙련 감점 한 토막', () => {
  const slot = { starterScore: 73.4, starterEff: 71.8, starterRating: 15, starterOopRating: 15 }

  it('숙련이 하나면 숫자 뒤에 조사를 붙이지 않는 꼴이다', () => {
    expect(starterPenaltyNote(slot)).toBe('(포지션 숙련 15에 따라 1.6점 빼면 71.8점)')
    // 15, 16처럼 받침이 다른 숫자에서도 같은 꼴이다
    expect(starterPenaltyNote({ ...slot, starterRating: 16, starterOopRating: 16 })).toBe('(포지션 숙련 16에 따라 1.6점 빼면 71.8점)')
  })

  it('두 국면의 숙련이 다르면 게임 낱말(공 소유 시, 공 미소유 시)로 두 숙련을 함께 적는다', () => {
    expect(starterPenaltyNote({ ...slot, starterOopRating: 12 })).toBe('(포지션 숙련(공 소유 시 15, 공 미소유 시 12)에 따라 1.6점 빼면 71.8점)')
  })

  it('비점유 시 숙련을 모르면(null) 숙련 하나로 적는다', () => {
    expect(starterPenaltyNote({ ...slot, starterOopRating: null })).toBe('(포지션 숙련 15에 따라 1.6점 빼면 71.8점)')
  })

  it('뺀 점수가 없거나(0.05 이하), 점수나 숙련을 모르면 빈 글자다', () => {
    expect(starterPenaltyNote({ ...slot, starterEff: 73.4 })).toBe('')
    expect(starterPenaltyNote({ ...slot, starterEff: 73.36 })).toBe('')
    expect(starterPenaltyNote({ ...slot, starterScore: null })).toBe('')
    expect(starterPenaltyNote({ ...slot, starterEff: null })).toBe('')
    expect(starterPenaltyNote({ ...slot, starterRating: null })).toBe('')
  })

  it("옛 말('점유 시', '점유 시/비점유 시')과 통계 말이 없다", () => {
    const text = starterPenaltyNote({ ...slot, starterOopRating: 9 })
    expect(text).not.toContain('점유 시/')
    expect(text.replace('공 소유 시', '').replace('공 미소유 시', '')).not.toContain('점유')
    for (const banned of ['표준편차', 'σ']) expect(text).not.toContain(banned)
  })
})

describe('전술 분석의 자리 풀이', () => {
  it('자리마다 풀이가 새로 시작하도록 자리 번호를 key로 준다(한 자리의 풀이를 접어도 다른 자리를 누르면 펼쳐진 채 열린다)', () => {
    const source = readFileSync(join(__dirname, '..', 'src', 'renderer', 'src', 'components', 'TacticPanel.tsx'), 'utf8')
    expect(source).toContain('<SlotDetail key={focused.slot.index}')
  })
})

describe('화면에 보이는 글에는 어려운 통계 말이 없다', () => {
  const BANNED = ['표준편차', 'σ']

  it('풀이 줄, 합계식, 한마디, 등급 문장에 표준편차와 σ가 없다(그 말은 계산 방법 창 안에만 있다)', () => {
    const random = rng(7)
    const texts: string[] = []
    for (let i = 0; i < 60; i++) {
      const category = CATEGORIES[i % CATEGORIES.length]
      const reco = recommend(input({ category, roleScore: 40 + random() * 55, roleRating: 1 + Math.floor(random() * 20), age: i % 7 === 0 ? null : 17 + Math.floor(random() * 18), traits: i % 5 === 0 ? noTraits : goodTraits }), context({ need: Math.round(random() * 100) }))
      const rows = recommendRows(reco, category)
      texts.push(...rows.flatMap((each) => [each.label, each.note, each.help ?? '']), formulaLine(recommendFormula(reco)), lossLine(biggestLoss(rows)), unknownLine(rows) ?? '')
      const tier = recommendTierLine({ qualified: 100, tier: reco.total < K.TIER_MIN_TOTAL ? 'low' : 'maybe', realism: reco.realism, total: reco.total })
      texts.push(tier.line, ...tier.downgrade, reco.fitNote, reco.gateNote)
    }
    for (const slot of analysisOf(squad()).slots) texts.push(...needRows(slot).flatMap((each) => [each.label, each.note]))
    expect(texts.length).toBeGreaterThan(300)
    for (const text of texts) for (const banned of BANNED) expect(text, `'${banned}'가 든 글: ${text.slice(0, 40)}`).not.toContain(banned)
  })

  it('점수 풀이 부품, 전술판, 설정, 낱말 사전의 코드에는 그 말이 없다(계산 방법 창은 RecommendPanel과 TacticPanel에 있다)', () => {
    const base = join(__dirname, '..', 'src', 'renderer', 'src')
    for (const file of ['components/ScoreBreakdown.tsx', 'components/TacticsBoard.tsx', 'components/SlotPanel.tsx', 'screens/Tactics.tsx', 'screens/Settings.tsx', 'lib/breakdown.ts', 'lib/glossary.ts']) {
      const source = readFileSync(join(base, file), 'utf8')
      for (const banned of BANNED) expect(source, `${file}에 '${banned}'`).not.toContain(banned)
    }
  })

  it('영입 후보와 전술 분석에서는 그 말이 계산 방법 창의 안쪽(RecommendMethod, TacticMethod)에만 있다', () => {
    const base = join(__dirname, '..', 'src', 'renderer', 'src', 'components')
    /** 최상위 함수 하나(바로 앞의 설명 주석까지)를 뺀 나머지 코드 */
    const without = (source: string, name: string): string => {
      const start = source.indexOf(`function ${name}(`)
      expect(start, `${name} 함수가 있다`).toBeGreaterThan(-1)
      const end = source.indexOf('\n}\n', start) + 3
      const comment = source.lastIndexOf('/**', start)
      const gap = comment >= 0 ? source.slice(comment, start) : ''
      const own = gap.trimEnd().endsWith('*/') && gap.indexOf('*/') === gap.trimEnd().length - 2
      return source.slice(0, own ? comment : start) + source.slice(end)
    }
    for (const [file, name] of [['RecommendPanel.tsx', 'RecommendMethod'], ['TacticPanel.tsx', 'TacticMethod']] as const) {
      const source = readFileSync(join(base, file), 'utf8')
      // 창 안쪽에는 그 말이 실제로 있고(점수 차이를 재는 눈금 설명), 그 밖에는 없다
      expect(source.slice(source.indexOf(`function ${name}(`)), `${file}의 ${name}`).toContain('표준편차')
      const outside = without(source, name)
      for (const banned of BANNED) expect(outside, `${file}의 ${name} 밖에 '${banned}'`).not.toContain(banned)
    }
  })

  it('설정의 판 표시 줄은 앱 이름 상수(APP_NAME)를 쓴다(이름을 바꾸는 마지막 단계에 한 곳만 고치게)', () => {
    const source = readFileSync(join(__dirname, '..', 'src', 'renderer', 'src', 'screens', 'Settings.tsx'), 'utf8')
    expect(source).toContain("from '@shared/appInfo'")
    expect(source).toContain('{APP_NAME} {status?.version}')
    expect(source).not.toContain('FM 보좌관')
  })
})
