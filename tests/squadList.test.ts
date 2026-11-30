/**
 * 스쿼드 '선수 목록' 보기의 계산(lib/squadList.ts): 줄 카드의 값, 요약 네 칸, 걸러 보기와 정렬, 줄 묶음.
 */
import { describe, expect, it } from 'vitest'
import { bestRoleOf } from '@shared/depth'
import { analyseTactic } from '@shared/tactic'
import { mockSquad } from '../src/renderer/src/lib/mockWorld'
import { arrangeSquadList, buildSquadList, contractLeft, groupByLine, GROWTH_MIN, SQUAD_SORTS, squadSummary, type SquadListItem } from '../src/renderer/src/lib/squadList'

const squad = mockSquad(false)
const analysis = analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, formation: '4-2-3-1', slotRoles: {}, roleWeights: {} })!
const items = buildSquadList(squad, {}, analysis)

const item = (over: Partial<SquadListItem>): SquadListItem => ({
  uid: 1,
  name: '가',
  age: 25,
  position: 'D (C)',
  line: 'def',
  best: { roleId: 'cb', label: '중앙 수비수', score: 70, uncertain: false },
  starter: false,
  weak: false,
  strengths: [],
  ca: 150,
  pa: 150,
  grows: false,
  contractEnd: null,
  daysLeft: null,
  soon: false,
  ...over
})

describe('buildSquadList: 선수 한 명의 줄 카드 값', () => {
  it('스쿼드 표의 선수마다 한 줄이고 차례가 같다', () => {
    expect(items).toHaveLength(squad.rows.length)
    expect(items.map((each) => each.uid)).toEqual(squad.rows.map((row) => row.idx))
    expect(items.map((each) => each.name)).toEqual(squad.rows.map((row) => row.name))
  })

  it('적합도와 역할은 스쿼드 표의 적합도 칸과 같은 계산(가장 맞는 역할)이다', () => {
    for (const [at, each] of items.entries()) {
      const best = bestRoleOf(squad.rows[at], squad.columns, {})
      expect(each.best).toEqual(best)
    }
    expect(items.some((each) => each.best !== null)).toBe(true)
  })

  it('주전은 전술 분석의 주전과 같고(열한 명), 약한 자리의 주전만 weak이다', () => {
    const starters = analysis.slots.flatMap((each) => (each.slot.starter ? [each.slot.starter.idx] : []))
    expect(items.filter((each) => each.starter).map((each) => each.uid).sort()).toEqual([...starters].sort())
    const weak = analysis.slots.filter((each) => each.slot.starter && each.slot.weak).map((each) => each.slot.starter!.idx)
    expect(items.filter((each) => each.weak).map((each) => each.uid).sort()).toEqual([...weak].sort())
    for (const each of items) if (each.weak) expect(each.starter).toBe(true)
  })

  it('강점은 셋까지이고, 11 이상인 값이 높은 순으로 놓인다', () => {
    for (const each of items) {
      expect(each.strengths.length).toBeLessThanOrEqual(3)
      for (const point of each.strengths) expect(point.value).toBeGreaterThanOrEqual(11)
      const values = each.strengths.map((point) => point.value)
      expect([...values].sort((a, b) => b - a)).toEqual(values)
    }
    expect(items.some((each) => each.strengths.length === 3)).toBe(true)
  })

  it('줄 묶음은 뛸 수 있는 자리가 든 첫 묶음이다(골키퍼, 수비, 미드필더, 공격 순)', () => {
    const lineOf = (position: string): string | null => items.find((each) => each.position === position)?.line ?? null
    expect(lineOf('GK')).toBe('gk')
    for (const each of items) {
      if (each.position.startsWith('GK')) expect(each.line).toBe('gk')
      if (each.position.startsWith('D ')) expect(each.line).toBe('def')
      if (each.position.startsWith('ST')) expect(each.line).toBe('att')
    }
    expect(items.every((each) => each.line !== null)).toBe(true)
  })

  it('성장 여지: 23세 이하이고 잠재 능력이 현재 능력보다 10 이상 높을 때만', () => {
    expect(GROWTH_MIN).toBe(10)
    for (const each of items) {
      const expected = each.age !== null && each.age <= 23 && each.ca !== null && each.pa !== null && each.pa - each.ca >= 10
      expect(each.grows, each.name).toBe(expected)
    }
  })

  it('계약: 남은 일수는 오늘부터 만료일까지이고, 12개월 안(0~365일)이면 soon이다', () => {
    for (const each of items) {
      if (each.daysLeft === null) expect(each.soon).toBe(false)
      else expect(each.soon).toBe(each.daysLeft >= 0 && each.daysLeft <= 365)
    }
    expect(items.some((each) => each.soon)).toBe(true)
    expect(items.some((each) => each.daysLeft !== null && !each.soon)).toBe(true)
  })

  it('읽지 못한 자료와 전술 분석이 없을 때: 빈 목록, 주전 표시 없음', () => {
    expect(buildSquadList(mockSquad(true), {}, null)).toEqual([])
    const plain = buildSquadList(squad, {}, null)
    expect(plain).toHaveLength(squad.rows.length)
    expect(plain.some((each) => each.starter || each.weak)).toBe(false)
  })
})

describe('squadSummary: 맨 위 요약 네 칸', () => {
  it('선수 수와 평균 나이(소수 한 자리), 12개월 안에 끝나는 계약 수, 성장 여지 수', () => {
    const summary = squadSummary(items, analysis)
    expect(summary.count).toBe(items.length)
    const ages = items.map((each) => each.age!).filter((age) => age !== null)
    expect(summary.averageAge).toBe(Math.round((ages.reduce((a, b) => a + b, 0) / ages.length) * 10) / 10)
    expect(summary.soon).toBe(items.filter((each) => each.soon).length)
    expect(summary.growth).toBe(items.filter((each) => each.grows).length)
  })

  it('주전의 평균 적합도는 전술 분석의 값이다(전술판의 분석과 같은 수)', () => {
    expect(squadSummary(items, analysis).starters).toEqual({ count: 11, fit: analysis.fitAverage })
    expect(squadSummary(items, null).starters).toBeNull()
  })

  it('나이를 아는 선수가 없으면 평균 나이는 null이다', () => {
    expect(squadSummary([item({ age: null })], null).averageAge).toBeNull()
    expect(squadSummary([], null)).toEqual({ count: 0, averageAge: null, starters: null, soon: 0, growth: 0 })
  })
})

describe('arrangeSquadList: 걸러 보기와 정렬', () => {
  const a = item({ uid: 1, name: '가', age: 30, pa: 150, daysLeft: 400, best: { roleId: 'cb', label: '중앙 수비수', score: 60, uncertain: false } })
  const b = item({ uid: 2, name: '나', age: 20, pa: 180, daysLeft: 100, soon: true, grows: true, line: 'mid', best: { roleId: 'cm', label: '중앙 미드필더', score: 80, uncertain: false } })
  const c = item({ uid: 3, name: '다', age: null, pa: null, daysLeft: null, best: null, line: 'att' })
  const all = [a, b, c]
  const uids = (list: SquadListItem[]): number[] => list.map((each) => each.uid)

  it('정렬: 적합도 높은 순, 잠재 능력 높은 순, 나이 어린 순, 계약 만료 빠른 순, 이름 순', () => {
    expect(uids(arrangeSquadList(all, { filter: 'all', sort: 'fit', line: 'all' }))).toEqual([2, 1, 3])
    expect(uids(arrangeSquadList(all, { filter: 'all', sort: 'potential', line: 'all' }))).toEqual([2, 1, 3])
    expect(uids(arrangeSquadList(all, { filter: 'all', sort: 'age', line: 'all' }))).toEqual([2, 1, 3])
    expect(uids(arrangeSquadList(all, { filter: 'all', sort: 'contract', line: 'all' }))).toEqual([2, 1, 3])
    expect(uids(arrangeSquadList([c, b, a], { filter: 'all', sort: 'name', line: 'all' }))).toEqual([1, 2, 3])
  })

  it('값을 모르는 선수는 어느 정렬에서든 뒤로 간다', () => {
    for (const { value } of SQUAD_SORTS.filter((each) => each.value !== 'name')) {
      expect(uids(arrangeSquadList([c, a, b], { filter: 'all', sort: value, line: 'all' })).at(-1), value).toBe(3)
    }
  })

  it('값이 같으면 이름 순이다', () => {
    const same = [item({ uid: 9, name: '하' }), item({ uid: 8, name: '가' })]
    expect(uids(arrangeSquadList(same, { filter: 'all', sort: 'fit', line: 'all' }))).toEqual([8, 9])
  })

  it('걸러 보기: 계약이 12개월 안에 끝나는 선수만, 성장 여지가 있는 선수만', () => {
    expect(uids(arrangeSquadList(all, { filter: 'soon', sort: 'fit', line: 'all' }))).toEqual([2])
    expect(uids(arrangeSquadList(all, { filter: 'growth', sort: 'fit', line: 'all' }))).toEqual([2])
    expect(uids(arrangeSquadList(all, { filter: 'all', sort: 'fit', line: 'mid' }))).toEqual([2])
    expect(uids(arrangeSquadList(all, { filter: 'soon', sort: 'fit', line: 'def' }))).toEqual([])
  })

  it('받은 목록을 건드리지 않는다', () => {
    const list = [c, a, b]
    arrangeSquadList(list, { filter: 'all', sort: 'fit', line: 'all' })
    expect(uids(list)).toEqual([3, 1, 2])
  })

  it('정렬 이름은 다섯이고 첫째가 적합도 높은 순이다', () => {
    expect(SQUAD_SORTS.map((each) => each.label)).toEqual(['적합도 높은 순', '잠재 능력 높은 순', '나이 어린 순', '계약 만료 빠른 순', '이름 순'])
  })
})

describe('groupByLine: 줄 묶음', () => {
  it('골키퍼, 수비, 미드필더, 공격 순이고 빈 묶음은 뺀다', () => {
    const groups = groupByLine(items)
    expect(groups.map((group) => group.label)).toEqual(['골키퍼', '수비', '미드필더', '공격'])
    expect(groups.reduce((sum, group) => sum + group.items.length, 0)).toBe(items.length)
    expect(groupByLine(items.filter((each) => each.line !== 'mid')).map((group) => group.id)).toEqual(['gk', 'def', 'att'])
  })

  it('묶음 안의 차례는 받은 차례 그대로이고, 포지션을 모르는 선수는 맨 끝 묶음이다', () => {
    const list = [item({ uid: 1, line: 'def' }), item({ uid: 2, line: null }), item({ uid: 3, line: 'def' }), item({ uid: 4, line: 'gk' })]
    const groups = groupByLine(list)
    expect(groups.map((group) => [group.id, group.items.map((each) => each.uid)])).toEqual([
      ['gk', [4]],
      ['def', [1, 3]],
      ['unknown', [2]]
    ])
    expect(groups.at(-1)?.label).toBe('포지션 정보 없음')
  })
})

describe('contractLeft: 계약까지 남은 기간', () => {
  it('한 달 미만은 일, 그 뒤는 개월, 지났으면 이미 끝남', () => {
    expect(contractLeft(-1)).toBe('이미 끝남')
    expect(contractLeft(0)).toBe('0일 남음')
    expect(contractLeft(30)).toBe('30일 남음')
    expect(contractLeft(31)).toBe('1개월 남음')
    expect(contractLeft(365)).toBe('12개월 남음')
  })
})
