import { describe, expect, it } from 'vitest'
import type { CellValue } from '../src/shared/types'
import type { PlayerProfile } from '../src/shared/world'
import { termTip } from '../src/renderer/src/lib/glossary'
import type { PlayerSeed } from '../src/renderer/src/lib/playerPanel'
import { attributesFromCells, bestRoleBasis, buildDrawerView, cellsOfAttributes, HIDDEN_BAND_WORD, isGoalkeeperPosition, notableHidden, seedDate, strengthsAndWeaknesses, targetBasis } from '../src/renderer/src/lib/playerSummary'

/** 값 하나인 칸 */
const cell = (num: number): CellValue => ({ raw: String(num), num })
/** 범위로 나온 칸(가운데 값이 num) */
const ranged = (low: number, high: number): CellValue => ({ raw: `${low}-${high}`, num: (low + high) / 2, range: [low, high] })
const cells = (values: Record<string, number>): Record<string, CellValue> => Object.fromEntries(Object.entries(values).map(([id, value]) => [id, cell(value)]))

const CB_CORE = ['marking', 'tackling', 'heading', 'positioning', 'jumping', 'strength']

describe('strengthsAndWeaknesses: 기준 역할의 핵심 능력치에서 강점 셋, 약점 셋', () => {
  it('강점은 11 이상을 높은 순으로 셋까지, 약점은 10 이하를 낮은 순으로 셋까지', () => {
    const found = strengthsAndWeaknesses(cells({ marking: 17, tackling: 16, heading: 15, positioning: 12, jumping: 8, strength: 6 }), CB_CORE)
    expect(found.strengths.map((point) => [point.id, point.value])).toEqual([
      ['marking', 17],
      ['tackling', 16],
      ['heading', 15]
    ])
    expect(found.weaknesses.map((point) => [point.id, point.value])).toEqual([
      ['strength', 6],
      ['jumping', 8]
    ])
  })

  it('이름은 게임의 능력치 이름이다', () => {
    const found = strengthsAndWeaknesses(cells({ marking: 17, jumping: 8 }), CB_CORE)
    expect(found.strengths[0].label).toBe('일대일 마크')
    expect(found.weaknesses[0].label).toBe('점프 거리')
  })

  it('경계: 11은 강점이고 10은 약점이다', () => {
    const found = strengthsAndWeaknesses(cells({ marking: 11, tackling: 10 }), ['marking', 'tackling'])
    expect(found.strengths.map((point) => point.id)).toEqual(['marking'])
    expect(found.weaknesses.map((point) => point.id)).toEqual(['tackling'])
  })

  it('값이 같으면 게임 화면 순서(기술 → 정신 → 신체 → 골키퍼)다', () => {
    // 일대일 마크·태클·헤더(기술), 수비 위치 선정(정신), 몸싸움(신체)
    const found = strengthsAndWeaknesses(cells({ strength: 15, positioning: 15, tackling: 15, heading: 15, marking: 15 }), ['strength', 'positioning', 'tackling', 'heading', 'marking'])
    expect(found.strengths.map((point) => point.id)).toEqual(['heading', 'marking', 'tackling'])
    const weak = strengthsAndWeaknesses(cells({ strength: 5, positioning: 5, tackling: 5, heading: 5 }), ['strength', 'positioning', 'tackling', 'heading'])
    expect(weak.weaknesses.map((point) => point.id)).toEqual(['heading', 'tackling', 'positioning'])
  })

  it('약점이 없으면 빈 목록이고, 강점이 없어도 빈 목록이다', () => {
    const strong = strengthsAndWeaknesses(cells({ marking: 14, tackling: 12 }), ['marking', 'tackling'])
    expect(strong.weaknesses).toEqual([])
    expect(strong.strengths).toHaveLength(2)
    const weak = strengthsAndWeaknesses(cells({ marking: 4, tackling: 9 }), ['marking', 'tackling'])
    expect(weak.strengths).toEqual([])
    expect(weak.weaknesses.map((point) => point.id)).toEqual(['marking', 'tackling'])
  })

  it('범위로 나온 값은 가운데 값으로 세고 ranged로 표시한다. 가운데 값이 11 아래면 칩이 회색이라 약점 쪽이다', () => {
    const found = strengthsAndWeaknesses({ marking: ranged(12, 15), tackling: ranged(9, 12), heading: cell(14) }, ['marking', 'tackling', 'heading'])
    expect(found.strengths.map((point) => [point.id, point.value, point.ranged])).toEqual([
      ['heading', 14, false],
      ['marking', 13.5, true]
    ])
    expect(found.weaknesses.map((point) => [point.id, point.value, point.ranged])).toEqual([['tackling', 10.5, true]])
  })

  it('값을 모르는 능력치는 건너뛰고, 같은 id가 겹쳐 와도 한 번만 센다', () => {
    const found = strengthsAndWeaknesses({ marking: cell(16), tackling: { raw: '', num: null } }, ['marking', 'tackling', 'heading', 'marking'])
    expect(found.strengths.map((point) => point.id)).toEqual(['marking'])
    expect(found.weaknesses).toEqual([])
  })

  it('셋까지만 센다(두 번째 인자 다음의 개수로 바꿀 수 있다)', () => {
    const many = cells({ marking: 18, tackling: 17, heading: 16, positioning: 15, jumping: 14, strength: 13 })
    expect(strengthsAndWeaknesses(many, CB_CORE).strengths).toHaveLength(3)
    expect(strengthsAndWeaknesses(many, CB_CORE, 5).strengths).toHaveLength(5)
  })
})

describe('notableHidden: 숨은 능력치 가운데 나쁨과 매우 좋음만', () => {
  const hidden = [
    { id: 'consistency', label: '일관성', value: 18 },
    { id: 'importantMatches', label: '큰 경기', value: 10 },
    { id: 'injuryProneness', label: '부상 빈도', value: 17 },
    { id: 'versatility', label: '다재다능', value: 3 },
    { id: 'dirtiness', label: '비매너 플레이', value: 2 }
  ]

  it('낮을수록 좋은 능력치(부상 빈도, 비매너 플레이)는 값을 뒤집어 읽는다', () => {
    expect(notableHidden(hidden)).toEqual([
      { label: '일관성', value: 18, word: '매우 좋음' },
      { label: '부상 빈도', value: 17, word: '나쁨' },
      { label: '다재다능', value: 3, word: '나쁨' },
      { label: '비매너 플레이', value: 2, word: '매우 좋음' }
    ])
  })

  it('보통이나 좋음뿐이면 빈 목록이다(줄을 두지 않는다)', () => {
    expect(
      notableHidden([
        { id: 'consistency', label: '일관성', value: 12 },
        { id: 'injuryProneness', label: '부상 빈도', value: 9 },
        { id: 'dirtiness', label: '비매너 플레이', value: 14 }
      ])
    ).toEqual([])
    expect(notableHidden([])).toEqual([])
  })

  it('단계 낱말은 창의 숨은 능력치 목록과 같다', () => {
    expect(HIDDEN_BAND_WORD).toEqual({ a1: '나쁨', a2: '보통', a3: '좋음', a4: '매우 좋음' })
  })
})

describe('targetBasis: 영입 후보에서 연 창의 기준 한 줄', () => {
  const base = { roleLabel: '중앙 수비', categories: ['starter'] as const, gapEff: 3.04, starterName: '가나다', spread: 4.2, core: ['marking', 'tackling'], support: ['pace'] }
  const make = (patch: Partial<Parameters<typeof targetBasis>[0]> = {}) => targetBasis({ ...base, categories: [...base.categories], ...patch })

  it("즉시 전력은 '오면 주전감'이고 표의 주전 대비와 같은 소수 한 자리 차이를 적는다", () => {
    const basis = make()
    expect(basis.line).toBe('중앙 수비 기준: 오면 주전감, 지금 주전 가나다보다 3.0점 높음')
    expect(basis.tip).toBe('이 역할에서 선수들 사이의 보통 차이는 약 4점')
    expect(basis.core).toEqual(['marking', 'tackling'])
    expect(basis.support).toEqual(['pace'])
  })

  it("로테이션 자원은 '오면 로테이션 자원', 차이가 마이너스면 '낮음'이다", () => {
    expect(make({ categories: ['rotation'], gapEff: -1.26 }).line).toBe('중앙 수비 기준: 오면 로테이션 자원, 지금 주전 가나다보다 1.3점 낮음')
  })

  it("유망주만이면 '크면 주전감'이다. 자유 계약이 함께 붙어도 같다", () => {
    expect(make({ categories: ['prospect'], gapEff: -4 }).line).toBe('중앙 수비 기준: 크면 주전감, 지금 주전 가나다보다 4.0점 낮음')
    expect(make({ categories: ['prospect', 'free'] }).line).toContain('크면 주전감')
  })

  it('즉시 전력이 로테이션과 유망주보다 앞이고, 로테이션이 유망주보다 앞이다', () => {
    expect(make({ categories: ['prospect', 'starter'] }).line).toContain('오면 주전감')
    expect(make({ categories: ['prospect', 'rotation'] }).line).toContain('오면 로테이션 자원')
    expect(make({ categories: ['all', 'rotation'] }).line).toContain('오면 로테이션 자원')
  })

  it("어느 유형에도 들지 않으면 '지금 주전과 견주면'이다", () => {
    expect(make({ categories: [], gapEff: -3 }).line).toBe('중앙 수비 기준: 지금 주전과 견주면 가나다보다 3.0점 낮음')
    expect(make({ categories: ['all'], gapEff: 0.5 }).line).toBe('중앙 수비 기준: 지금 주전과 견주면 가나다보다 0.5점 높음')
  })

  it("지금 주전이 없으면 견줄 말을 빼고, 유형도 없으면 '견줄 주전 없음'이라고 적는다", () => {
    expect(make({ starterName: null, gapEff: null }).line).toBe('중앙 수비 기준: 오면 주전감')
    expect(make({ starterName: null, gapEff: null, categories: [] }).line).toBe('중앙 수비 기준: 견줄 주전 없음')
  })

  it("차이가 소수 한 자리에서 0이면 '수준'이라고 적고, 차이를 모르면 주전 이름만 적는다", () => {
    expect(make({ gapEff: 0.04 }).line).toBe('중앙 수비 기준: 오면 주전감, 지금 주전 가나다 수준')
    expect(make({ gapEff: -0.04 }).line).toBe('중앙 수비 기준: 오면 주전감, 지금 주전 가나다 수준')
    expect(make({ gapEff: null }).line).toBe('중앙 수비 기준: 오면 주전감, 지금 주전 가나다')
    expect(make({ gapEff: Number.NaN }).line).toBe('중앙 수비 기준: 오면 주전감, 지금 주전 가나다')
  })

  it('보통 차이의 풍선: 모르거나 0이면 풍선이 없고, 1점 아래로 줄어도 약 1점이다', () => {
    expect(make({ spread: null }).tip).toBeUndefined()
    expect(make({ spread: 0 }).tip).toBeUndefined()
    expect(make({ spread: Number.NaN }).tip).toBeUndefined()
    expect(make({ spread: 0.2 }).tip).toBe('이 역할에서 선수들 사이의 보통 차이는 약 1점')
    expect(make({ spread: 7.6 }).tip).toBe('이 역할에서 선수들 사이의 보통 차이는 약 8점')
  })

  it("화면에 '표준편차'나 기호 σ를 쓰지 않는다", () => {
    for (const basis of [make(), make({ categories: [], spread: 6 }), make({ starterName: null, gapEff: null })]) {
      expect(`${basis.line} ${basis.tip ?? ''}`).not.toMatch(/표준\s*편차|σ/)
    }
  })

  it('받은 핵심·도움 능력치 목록을 복사해 돌려준다(여는 쪽이 나중에 고쳐도 창이 바뀌지 않는다)', () => {
    const core = ['marking']
    const basis = make({ core })
    core.push('tackling')
    expect(basis.core).toEqual(['marking'])
  })
})

describe('bestRoleBasis: 그 밖의 화면의 기준 한 줄', () => {
  it("'가장 맞는 역할: 중앙 수비수, 적합도 82'", () => {
    const basis = bestRoleBasis({ roleLabel: '중앙 수비수', score: 81.6, estimate: false, core: ['marking'], support: ['pace'] })
    expect(basis.line).toBe('가장 맞는 역할: 중앙 수비수, 적합도 82')
    expect(basis.tip).toBe(termTip('fit'))
    expect(basis.core).toEqual(['marking'])
    expect(basis.support).toEqual(['pace'])
  })

  it('범위로 나온 능력치에서 어림한 적합도면 끝에 (추정)이 붙고 풍선이 추정의 뜻을 더한다', () => {
    const basis = bestRoleBasis({ roleLabel: '중앙 수비수', score: 74.2, estimate: true, core: [], support: [] })
    expect(basis.line).toBe('가장 맞는 역할: 중앙 수비수, 적합도 74(추정)')
    expect(basis.tip).toBe(`${termTip('fit')} ${termTip('estimate')}`)
  })

  it("'표준편차'나 기호 σ가 없다", () => {
    const basis = bestRoleBasis({ roleLabel: '골키퍼', score: 60, estimate: true, core: [], support: [] })
    expect(`${basis.line} ${basis.tip}`).not.toMatch(/표준\s*편차|σ/)
  })
})

describe('표 한 줄의 칸으로 능력치를 먼저 모으기', () => {
  it('골키퍼는 골키퍼 → 정신 → 신체, 필드 선수는 기술 → 정신 → 신체 순이고 값이 있는 것만 든다', () => {
    const values = cells({ marking: 12, aggression: 9, pace: 14, handling: 16, reflexes: 15 })
    expect(attributesFromCells(values, false).map((each) => [each.id, each.group, each.value])).toEqual([
      ['marking', 'technical', 12],
      ['aggression', 'mental', 9],
      ['pace', 'physical', 14]
    ])
    expect(attributesFromCells(values, true).map((each) => each.id)).toEqual(['handling', 'reflexes', 'aggression', 'pace'])
    expect(attributesFromCells({}, false)).toEqual([])
  })

  it('범위로 나온 칸은 가운데 값으로 들고, cellsOfAttributes가 그 칸을 그대로 되돌려 준다', () => {
    const attributes = attributesFromCells({ marking: ranged(12, 15), tackling: cell(8) }, false)
    expect(attributes.find((each) => each.id === 'marking')?.value).toBe(13.5)
    const back = cellsOfAttributes(attributes, { marking: ranged(12, 15) })
    expect(back.marking.range).toEqual([12, 15])
    expect(back.tackling).toEqual({ raw: '8', num: 8 })
  })

  it('골키퍼인지는 위치 글의 GK로 가린다', () => {
    expect(isGoalkeeperPosition('GK')).toBe(true)
    expect(isGoalkeeperPosition('D (RC), WB (R)')).toBe(false)
    expect(isGoalkeeperPosition(undefined)).toBe(false)
  })
})

describe('buildDrawerView: 먼저 그릴 값(seed)과 받은 정보(profile)를 한 꼴로', () => {
  const text = (raw: string): CellValue => ({ raw, num: null })

  /** 게임에 물은 답 한 명(모르는 값 없이 채운 것). 시험마다 일부만 바꾼다 */
  const profile = (patch: Partial<PlayerProfile> = {}): PlayerProfile => ({
    uid: 1001,
    name: '서태윤',
    age: 24,
    birth: { year: 2002, month: 3, day: 9 },
    position: 'D (C)',
    positions: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    goalkeeper: false,
    ca: 132,
    pa: 150,
    club: '한강 유나이티드',
    clubUid: 77,
    nation: '대한민국',
    value: '60억 원 - 80억 원',
    wage: '1.2억 원',
    moneyFrom: 'game',
    contractEnd: { year: 2029, month: 6, day: 30 },
    squadStatus: '주전',
    foot: { left: 8, right: 17 },
    attributes: [{ id: 'marking', label: '일대일 마크', group: 'technical', value: 14 }],
    hidden: [{ id: 'consistency', label: '꾸준함', value: 12 }],
    source: 'game',
    ...patch
  })

  const seed = (patch: Partial<PlayerSeed> = {}): PlayerSeed => ({ name: '서태윤', position: 'D (C)', age: 24, club: '한강 유나이티드', ca: 130, pa: 148, cells: {}, ...patch })
  const shownOf = (rows: Array<{ id: string; shown: { kind: string } }>, id: string): { kind: string } | undefined => rows.find((each) => each.id === id)?.shown

  it('답이 오기 전에는 줄에 있는 값으로 그린다: 큰 숫자와 능력치가 바로 있고 답이 있어야 하는 것은 비어 있다', () => {
    const view = buildDrawerView(seed({ cells: { marking: cell(14), tackling: ranged(10, 13), position: text('D (C)') } }), undefined)
    expect(view).toMatchObject({ name: '서태윤', position: 'D (C)', age: 24, club: '한강 유나이티드', ca: 130, pa: 148, loaded: false, positions: null, hidden: null, moneyFrom: null, sourceNote: null })
    expect(view.attributes.map((each) => each.id).sort()).toEqual(['marking', 'tackling'])
    // 범위로 나온 능력치는 칸 그대로(점선 밑줄을 그릴 수 있다)
    expect(view.cells.tackling.range).toEqual([10, 13])
    expect(view.cells.marking).toEqual({ raw: '14', num: 14 })
  })

  it('답이 오기 전에는 모르는 값을 정보 없음이라고 우기지 않는다: 줄에 없는 칸은 두지 않는다', () => {
    const view = buildDrawerView(seed(), undefined)
    expect(view.cost).toEqual([])
    expect(view.info.map((each) => each.id)).toEqual(['age', 'club', 'growth'])
    expect(view.info.some((each) => each.shown.kind === 'unknown')).toBe(false)
  })

  it('답이 오기 전에도 줄에 몸값·주급·계약 만료가 있으면 세 칸을 그린다', () => {
    const view = buildDrawerView(seed({ cells: { value: text('98억 원 - 118억 원'), wage: text('1.2억 원'), contractEnd: text('2029년 6월 30일') } }), null)
    expect(view.cost.map((each) => [each.id, each.shown])).toEqual([
      ['value', { kind: 'text', text: '98~118억 원' }],
      ['wage', { kind: 'text', text: '1.2억 원' }],
      ['contractEnd', { kind: 'text', text: '2029년 6월 30일' }]
    ])
  })

  it('줄에 있는 계약 만료 글(2027.6.30)은 답이 온 뒤와 같은 꼴(2027년 6월 30일)로 그린다(답이 올 때 글 모양이 바뀌지 않게)', () => {
    const early = buildDrawerView(seed({ cells: { contractEnd: text('2029.6.30') } }), undefined)
    const later = buildDrawerView(seed(), profile({ contractEnd: { year: 2029, month: 6, day: 30 } }))
    const of = (view: ReturnType<typeof buildDrawerView>): unknown => view.cost.find((each) => each.id === 'contractEnd')?.shown
    expect(of(early)).toEqual({ kind: 'text', text: '2029년 6월 30일' })
    expect(of(early)).toEqual(of(later))
  })

  it('seedDate: 점으로 이은 날짜만 바꾸고, 그 꼴이 아니면 줄의 글 그대로 둔다', () => {
    expect(seedDate('2027.6.30')).toBe('2027년 6월 30일')
    expect(seedDate(' 2031.12.1 ')).toBe('2031년 12월 1일')
    expect(seedDate('2029년 6월 30일')).toBe('2029년 6월 30일')
    expect(seedDate('2027-06-30')).toBe('2027-06-30')
    expect(seedDate('27.6.30')).toBe('27.6.30')
    expect(seedDate('')).toBe('')
  })

  it('답이 오면 답이 앞선다(이름, 포지션, 능력, 능력치, 구단 엠블럼 번호)', () => {
    const view = buildDrawerView(seed({ name: '옛 이름', ca: 100, pa: 100, cells: { marking: cell(5) } }), profile())
    expect(view).toMatchObject({ name: '서태윤', ca: 132, pa: 150, clubUid: 77, loaded: true })
    expect(view.attributes.map((each) => each.id)).toEqual(['marking'])
    expect(view.cells.marking.num).toBe(14)
    expect(view.positions).toHaveLength(15)
    expect(view.hidden).toHaveLength(1)
  })

  it('능력치가 범위로 나온 줄이면 답이 와도 그 칸의 범위를 그대로 쓴다', () => {
    const view = buildDrawerView(seed({ cells: { marking: ranged(12, 15) } }), profile())
    expect(view.cells.marking.range).toEqual([12, 15])
  })

  it('몸값은 범위 한 꼴(98~118억 원)이고, 값이 있는 세 칸은 글이다', () => {
    const view = buildDrawerView(undefined, profile({ value: '98억 원 - 118억 원' }))
    expect(view.cost).toEqual([
      { id: 'value', label: '몸값', shown: { kind: 'text', text: '98~118억 원' } },
      { id: 'wage', label: '주급', shown: { kind: 'text', text: '1.2억 원' } },
      { id: 'contractEnd', label: '계약 만료', shown: { kind: 'text', text: '2029년 6월 30일' } }
    ])
  })

  it('자유 계약 선수의 주급·계약 만료·입지·소속은 원래 없는 값이라 없음이다', () => {
    const view = buildDrawerView(undefined, profile({ club: '자유 계약', clubUid: null, wage: '', contractEnd: null, squadStatus: '' }))
    expect(view.cost.find((each) => each.id === 'wage')?.shown).toEqual({ kind: 'none' })
    expect(view.cost.find((each) => each.id === 'contractEnd')?.shown).toEqual({ kind: 'none' })
    expect(shownOf(view.info, 'status')).toEqual({ kind: 'none' })
    expect(shownOf(view.info, 'club')).toEqual({ kind: 'none' })
    // 머리 줄에는 게임이 쓰는 말 그대로 '자유 계약'이 남는다
    expect(view.club).toBe('자유 계약')
  })

  it('소속이 있는 선수의 비어 있는 값은 정보 없음이다', () => {
    const view = buildDrawerView(undefined, profile({ value: '', wage: '', contractEnd: null, squadStatus: '', nation: '', birth: null, age: null }))
    for (const id of ['value', 'wage', 'contractEnd']) expect(view.cost.find((each) => each.id === id)?.shown).toEqual({ kind: 'unknown' })
    for (const id of ['status', 'nation', 'birth', 'age']) expect(shownOf(view.info, id)).toEqual({ kind: 'unknown' })
  })

  it('구단을 알아내지 못했으면(빈 글자) 소속은 정보 없음이고 머리 줄에는 소속을 쓰지 않는다', () => {
    const view = buildDrawerView(undefined, profile({ club: '', clubUid: null }))
    expect(shownOf(view.info, 'club')).toEqual({ kind: 'unknown' })
    expect(view.club).toBeUndefined()
  })

  it('임대 중이면 소속 칸에 지금 뛰는 구단을 덧붙인다', () => {
    const view = buildDrawerView(undefined, profile({ loanedTo: '남해 FC' }))
    expect(view.info.find((each) => each.id === 'club')?.shown).toEqual({ kind: 'text', text: '한강 유나이티드 (임대 중: 남해 FC)' })
    expect(view.loanedTo).toBe('남해 FC')
  })

  it('주발과 약발: 한쪽이 강하면 약발이 있고, 양발이면 약발은 없음이다', () => {
    const one = buildDrawerView(undefined, profile({ foot: { left: 8, right: 17 } }))
    expect(one.info.find((each) => each.id === 'foot')?.shown).toEqual({ kind: 'text', text: '오른발 (강함)' })
    expect(one.info.find((each) => each.id === 'weakFoot')?.shown).toEqual({ kind: 'text', text: '왼발 (약함)' })
    const both = buildDrawerView(undefined, profile({ foot: { left: 17, right: 17 } }))
    expect(both.info.find((each) => each.id === 'foot')?.shown).toEqual({ kind: 'text', text: '양발 (양쪽 모두 강함)' })
    expect(shownOf(both.info, 'weakFoot')).toEqual({ kind: 'none' })
  })

  it('성장 여지는 잠재 능력이 현재 능력보다 10 이상 높을 때만 한 칸으로 든다(기본 정보 안)', () => {
    expect(buildDrawerView(undefined, profile({ ca: 132, pa: 150 })).info.find((each) => each.id === 'growth')?.shown).toEqual({ kind: 'text', text: '+18' })
    expect(buildDrawerView(undefined, profile({ ca: 132, pa: 140 })).info.some((each) => each.id === 'growth')).toBe(false)
  })

  it('세이브의 값이면 안내를 싣고, 게임의 지금 값이면 싣지 않는다', () => {
    expect(buildDrawerView(undefined, profile({ source: 'save', sourceNote: '세이브의 값을 보여 줍니다.' })).sourceNote).toBe('세이브의 값을 보여 줍니다.')
    expect(buildDrawerView(undefined, profile({ source: 'game', sourceNote: '쓰지 않는 안내' })).sourceNote).toBeNull()
  })

  it('먼저 그릴 값도 답도 없으면 비어 있는 꼴이다(이름만)', () => {
    const view = buildDrawerView({ name: '가나다' }, undefined)
    expect(view).toMatchObject({ name: '가나다', ca: null, pa: null, attributes: [], cost: [], loaded: false })
    expect(buildDrawerView(undefined, undefined).name).toBe('')
  })

  it("화면에 쓰는 낱말에 '표준편차'나 기호 σ가 없다", () => {
    const view = buildDrawerView(seed(), profile({ club: '자유 계약', wage: '', contractEnd: null }))
    expect(JSON.stringify([view.cost, view.info])).not.toMatch(/표준\s*편차|σ/)
  })
})
