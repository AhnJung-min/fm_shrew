/**
 * 영입 후보 '추천 순서' 보기의 계산(lib/targetsList.ts): 자리 카드, 머리 문장, 한 줄 평가, 강점, 나이 막대.
 */
import { describe, expect, it } from 'vitest'
import { keyAttributesOf } from '@shared/keyAttributes'
import { K } from '@shared/ledger'
import { analyseTactic } from '@shared/tactic'
import { CATEGORY_LABEL, type CandidateBench, type CandidateRow } from '@shared/world'
import { mockCandidates, mockSquad } from '../src/renderer/src/lib/mockWorld'
import { slotCandidateQuery } from '../src/renderer/src/lib/tacticsBoard'
import {
  AGE_MIN,
  AGE_NO_LIMIT,
  ageFromSlider,
  ageSliderValue,
  ageWord,
  betterCount,
  candidateStrengths,
  LIST_FIRST,
  LIST_STEP,
  SLOT_CARDS,
  slotCards,
  starterWord,
  targetsHead,
  verdictOf
} from '../src/renderer/src/lib/targetsList'

const squad = mockSquad(false)
const analysis = analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, formation: '4-2-3-1', slotRoles: {}, roleWeights: {} })!
const groups = analysis.groupsByNeed
const result = mockCandidates(slotCandidateQuery(analysis.byNeed[0], analysis.tactic, { formation: '4-2-3-1', slotRoles: {} }), false)
/** 가장 급한 자리의 주요 능력치(옛 14역할이라 그 역할 하나의 것) */
const keys = keyAttributesOf(analysis.byNeed[0].group.roleId, {})
const row = (over: Partial<CandidateRow> = {}): CandidateRow => ({ ...result.rows[0], ...over })

/** 비용 부담 항목만 원하는 값으로 바꾼 추천 점수 */
const withCost = (base: CandidateRow, cost: { points: number; max: number; counted?: boolean; assumed?: boolean }): CandidateRow['recommend'] => ({
  ...base.recommend,
  realism: { low: false, reasons: [] },
  components: base.recommend.components.map((each) => (each.id === 'cost' ? { ...each, counted: true, assumed: false, ...cost } : each))
})

describe('slotCards: 왼쪽의 자리 카드', () => {
  it('보강이 급한 순으로 SLOT_CARDS개를 보이고, 나머지 수를 알려 준다', () => {
    const { cards, more } = slotCards(groups, groups[0].id, false)
    expect(cards).toHaveLength(SLOT_CARDS)
    expect(cards.map((card) => card.id)).toEqual(groups.slice(0, SLOT_CARDS).map((group) => group.id))
    expect(more).toBe(groups.length - SLOT_CARDS)
    expect(cards.map((card) => card.need)).toEqual([...cards.map((card) => card.need)].sort((a, b) => b - a))
  })

  it('지금 보는 자리만 picked이고, 자리 저장소에 넣을 순번은 묶음의 첫 자리다', () => {
    const { cards } = slotCards(groups, groups[1].id, false)
    expect(cards.filter((card) => card.picked).map((card) => card.id)).toEqual([groups[1].id])
    expect(cards[1].index).toBe(groups[1].slots[0])
    expect(cards[1].label).toBe(groups[1].label)
    expect(cards[1].levelLabel).toBe(groups[1].levelLabel)
  })

  it('보는 자리가 처음 카드들 밖에 있으면 끝에 덧붙인다(고른 자리가 접힌 목록에 숨지 않는다)', () => {
    const last = groups[groups.length - 1]
    const { cards, more } = slotCards(groups, last.id, false)
    expect(cards).toHaveLength(SLOT_CARDS + 1)
    expect(cards[SLOT_CARDS].id).toBe(last.id)
    expect(cards[SLOT_CARDS].picked).toBe(true)
    expect(more).toBe(groups.length - SLOT_CARDS - 1)
  })

  it('모두 펴면 모든 자리가 급한 순으로 보이고 남은 것이 없다', () => {
    const { cards, more } = slotCards(groups, groups[0].id, true)
    expect(cards.map((card) => card.id)).toEqual(groups.map((group) => group.id))
    expect(more).toBe(0)
  })

  it('고른 자리가 없으면(역할로 직접 찾는 중) picked인 카드가 없다', () => {
    const { cards } = slotCards(groups, null, false)
    expect(cards).toHaveLength(SLOT_CARDS)
    expect(cards.some((card) => card.picked)).toBe(false)
  })
})

describe('starterWord: 카드의 둘째 줄', () => {
  it('주전 이름과 화면에 보이는 적합도를 적는다', () => {
    expect(starterWord({ starter: { name: '가나다', score: 63.2, ca: 140, shownScore: 64.4 }, backup: null })).toBe('주전 가나다 64점')
    expect(starterWord({ starter: { name: '가나다', score: 63.6, ca: 140 }, backup: null })).toBe('주전 가나다 64점')
  })

  it('주전이 없으면 주전 없음', () => {
    expect(starterWord({ starter: null, backup: null })).toBe('주전 없음')
  })
})

describe('betterCount: 지금 주전보다 나은 선수 수', () => {
  it('화면에 보이는 주전 대비(소수 한 자리)가 0보다 큰 줄만 센다', () => {
    expect(betterCount([{ gapEff: 3.2 }, { gapEff: 0.06 }, { gapEff: 0.04 }, { gapEff: 0 }, { gapEff: -1 }, { gapEff: null }])).toBe(2)
  })
})

describe('targetsHead: 오른쪽 맨 위의 두 줄', () => {
  const bench: CandidateBench = { starter: { name: '가나다', score: 63.6, ca: 140, shownScore: 64.2 }, backup: null }
  const base = { subject: '수비형 미드', category: 'starter' as const, matched: 6, shown: 6, better: 5, bench, groupSlots: 1, search: '' }

  it('제목은 자리와 유형과 조건에 맞는 선수 수다', () => {
    expect(targetsHead(base).title).toBe('수비형 미드 즉시 전력 6명')
    expect(targetsHead({ ...base, category: 'all', matched: 16 }).title).toBe('수비형 미드 후보 16명')
    expect(targetsHead({ ...base, category: 'rotation' }).title).toBe(`수비형 미드 ${CATEGORY_LABEL.rotation} 6명`)
    expect(targetsHead({ ...base, category: 'free', matched: 1 }).title).toBe('수비형 미드 자유 계약 후보 1명')
    expect(targetsHead({ ...base, matched: 1234 }).title).toBe('수비형 미드 즉시 전력 1,234명')
  })

  it('문장은 견주는 주전과 그보다 나은 선수 수다', () => {
    expect(targetsHead(base).line).toBe('지금 주전 가나다(적합도 64)보다 나은 선수가 5명 있습니다.')
    expect(targetsHead({ ...base, better: 0 }).line).toBe('지금 주전 가나다(적합도 64)보다 나은 선수는 없습니다.')
  })

  it('같은 포지션·역할의 자리가 여럿이면 가장 약한 주전과 견준다고 적는다', () => {
    expect(targetsHead({ ...base, groupSlots: 2 }).line).toBe('가장 약한 주전 가나다(적합도 64)보다 나은 선수가 5명 있습니다.')
  })

  it('줄이 잘려 왔으면 어디까지 센 것인지 적는다', () => {
    expect(targetsHead({ ...base, matched: 412, shown: 300, better: 120 }).line).toBe('추천 순서로 위에서 300명 가운데 지금 주전 가나다(적합도 64)보다 나은 선수가 120명 있습니다.')
  })

  it('주전이 없으면 견줄 기준이 없다고 적고, 후보가 없으면 견주는 주전만 적는다', () => {
    expect(targetsHead({ ...base, bench: { starter: null, backup: null } }).line).toBe('내 팀에 이 자리 주전이 없어 견줄 기준이 없습니다.')
    expect(targetsHead({ ...base, matched: 0, shown: 0, better: 0 }).line).toBe('지금 주전 가나다(적합도 64)과 견줍니다.')
  })

  it('이름으로 찾는 중이면 제목이 이름이 맞는 선수 수다', () => {
    expect(targetsHead({ ...base, search: ' 가 ', matched: 3 }).title).toBe('이름이 맞는 선수 3명')
  })
})

describe('verdictOf: 후보의 한 줄 평가', () => {
  const plain = (over: Partial<CandidateRow>): CandidateRow => {
    const base = row({ club: '한강 유나이티드', ...over })
    // 비용은 내 팀 중간과 최고 사이(덧붙이는 말이 없는 값)로 둔다
    return { ...base, recommend: withCost(base, { points: 5, max: 10 }) }
  }

  it('즉시 전력: 차이가 이 역할의 보통 차이 이상이면 확실히 낫다, 0보다 크면 낫다, 그 밖은 비슷하다', () => {
    expect(verdictOf(plain({ categories: ['starter'], gapEff: 4.0 }), 4)).toMatchObject({ lead: '지금 주전보다 확실히 낫습니다.', tone: 'good' })
    expect(verdictOf(plain({ categories: ['starter'], gapEff: 3.9 }), 4)).toMatchObject({ lead: '지금 주전보다 낫습니다.', tone: 'good' })
    expect(verdictOf(plain({ categories: ['starter'], gapEff: 0.04 }), 4)).toMatchObject({ lead: '지금 주전과 비슷합니다.', tone: 'even' })
    expect(verdictOf(plain({ categories: ['starter'], gapEff: -0.6 }), 4)).toMatchObject({ lead: '지금 주전과 비슷합니다.', tone: 'even' })
  })

  it('보통 차이를 모르면 확실히라고 하지 않는다', () => {
    expect(verdictOf(plain({ categories: ['starter'], gapEff: 20 }), null).lead).toBe('지금 주전보다 낫습니다.')
  })

  it('견줄 주전이 없는 즉시 전력은 주전감이다', () => {
    expect(verdictOf(plain({ categories: ['starter'], gapEff: null }), 4).lead).toBe('오면 바로 주전감입니다.')
  })

  it('로테이션 자원, 유망주, 유형 밖', () => {
    expect(verdictOf(plain({ categories: ['rotation'], gapEff: -3 }), 4)).toMatchObject({ lead: '주전에는 못 미치지만 번갈아 쓸 만합니다.', tone: 'even' })
    expect(verdictOf(plain({ categories: ['prospect'], gapEff: -8 }), 4)).toMatchObject({ lead: '아직은 모자라지만 크면 주전감입니다.', tone: 'even' })
    expect(verdictOf(plain({ categories: [], gapEff: -8 }), 4)).toMatchObject({ lead: '지금 주전에 못 미칩니다.', tone: 'low' })
    expect(verdictOf(plain({ categories: [], gapEff: 2 }), 4)).toMatchObject({ lead: '주전보다 낫지만 이 유형의 자격에는 들지 않습니다.', tone: 'even' })
  })

  it('즉시 전력이면서 유망주이기도 하면 즉시 전력의 말을 쓴다', () => {
    expect(verdictOf(plain({ categories: ['starter', 'prospect'], gapEff: 1 }), 4).lead).toBe('지금 주전보다 낫습니다.')
  })

  it('소속이 없는 선수는 이적료가 들지 않는다고 덧붙인다', () => {
    expect(verdictOf(plain({ club: CATEGORY_LABEL.free, categories: ['starter', 'free'], gapEff: 1 }), 4).extra).toBe('이적료가 들지 않습니다.')
  })

  it('비용 부담이 내 팀 중간 수준 이상으로 가벼우면 값이 싼 편, 내 팀 최고 수준 이하로 무거우면 값이 비싼 편, 그 사이는 덧붙이지 않는다', () => {
    const base = row({ club: '한강 유나이티드', categories: ['starter'], gapEff: 1 })
    const at = (fit: number) => verdictOf({ ...base, recommend: withCost(base, { points: fit * 10, max: 10 }) }, 4).extra
    expect(at(K.COST_AT_MEDIAN)).toBe('값이 싼 편입니다.')
    expect(at(K.COST_AT_MEDIAN - 0.01)).toBeNull()
    expect(at(K.COST_AT_TOP + 0.01)).toBeNull()
    expect(at(K.COST_AT_TOP)).toBe('값이 비싼 편입니다.')
  })

  it('비용을 몰라 보통으로 봤거나 이 유형에서 셈하지 않는 줄에는 값을 말하지 않는다', () => {
    const base = row({ club: '한강 유나이티드', categories: ['starter'], gapEff: 1 })
    expect(verdictOf({ ...base, recommend: withCost(base, { points: 10, max: 10, assumed: true }) }, 4).extra).toBeNull()
    expect(verdictOf({ ...base, recommend: withCost(base, { points: 0, max: 0, counted: false }) }, 4).extra).toBeNull()
  })

  it('영입 현실성이 낮다는 것은 줄에 적지 않는다(표에도 표지를 달지 않는다)', () => {
    const base = row({ club: '한강 유나이티드', categories: ['starter'], gapEff: 1 })
    const low = { ...base, recommend: { ...withCost(base, { points: 5, max: 10 }), realism: { low: true, reasons: ['핵심 선수'] } } }
    const said = verdictOf(low, 4)
    expect(said.extra).toBeNull()
    expect(said.lead).not.toMatch(/어려/)
  })
})

describe('candidateStrengths: 후보의 강점', () => {
  it('고른 역할의 핵심 능력치 가운데 11 이상을 높은 순으로 셋까지', () => {
    const points = candidateStrengths(result.rows[0], keys)
    expect(points.length).toBeGreaterThan(0)
    expect(points.length).toBeLessThanOrEqual(3)
    expect(points.every((point) => point.value >= 11)).toBe(true)
    expect(points.map((point) => point.value)).toEqual([...points.map((point) => point.value)].sort((a, b) => b - a))
  })

  it('능력치가 모두 낮으면 강점이 없다', () => {
    expect(candidateStrengths({ attributes: result.rows[0].attributes.map(() => 5) }, keys)).toEqual([])
  })

  it('능력치를 받지 못한 후보는 강점이 없다', () => {
    expect(candidateStrengths({ attributes: [] }, keys)).toEqual([])
  })
})

describe('나이 막대', () => {
  it('맨 오른쪽 끝은 제한 없음이고, 그 밖은 그 나이 이하다', () => {
    expect(ageFromSlider(AGE_NO_LIMIT)).toBe('')
    expect(ageFromSlider(28)).toBe('28')
    expect(ageFromSlider(AGE_MIN)).toBe(String(AGE_MIN))
    expect(ageFromSlider(3)).toBe(String(AGE_MIN))
  })

  it('저장된 값(글자)을 막대의 값으로: 비면 맨 오른쪽, 범위를 벗어나면 끝에 붙인다', () => {
    expect(ageSliderValue('')).toBe(AGE_NO_LIMIT)
    expect(ageSliderValue('28')).toBe(28)
    expect(ageSliderValue('99')).toBe(AGE_NO_LIMIT - 1)
    expect(ageSliderValue('3')).toBe(AGE_MIN)
    expect(ageSliderValue('글자')).toBe(AGE_NO_LIMIT)
  })

  it('막대의 모든 값은 저장했다 읽어도 같은 자리다', () => {
    for (let value = AGE_MIN; value <= AGE_NO_LIMIT; value++) expect(ageSliderValue(ageFromSlider(value))).toBe(value)
  })

  it('말로: 28세 이하, 제한 없음', () => {
    expect(ageWord('28')).toBe('28세 이하')
    expect(ageWord('')).toBe('제한 없음')
  })
})

describe('더 보기의 크기', () => {
  it('처음에는 가장 추천하는 선수와 다섯 명, 누를 때마다 열 명씩이다', () => {
    expect(LIST_FIRST).toBe(6)
    expect(LIST_STEP).toBe(10)
  })
})
