/**
 * 전술판 화면의 계산(lib/tacticsBoard.ts): 경기장에서 자리를 놓는 가로 위치, 옆 패널에 보일 자리, 그 자리의 영입 후보를 묻는 조건, 후보 줄의 돈.
 */
import { describe, expect, it } from 'vitest'
import { FM26_CATALOG } from '@shared/catalogFm26'
import { FORMATIONS } from '@shared/depth'
import { analyseTactic } from '@shared/tactic'
import { presetTactic } from '@shared/tacticModel'
import { CATEGORY_LABEL, type CandidateRow } from '@shared/world'
import { mockCandidates, mockSquad } from '../src/renderer/src/lib/mockWorld'
import { slotScopeOf } from '../src/renderer/src/lib/slotStore'
import { BOARD_CANDIDATES, BOARD_MINE, candidateClub, candidateMoney, fitKind, lanesOf, shownSlot, slotCandidateQuery, slotQueryOf, tierKind } from '../src/renderer/src/lib/tacticsBoard'

const squad = mockSquad(false)
const analysisOf = (formation: string) => analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, formation, slotRoles: {}, roleWeights: {} })!

describe('lanesOf: 한 줄의 자리를 놓는 가로 위치', () => {
  it('혼자인 자리(최전방, 골키퍼)는 한가운데다', () => {
    expect(lanesOf(['ST'])).toEqual([50])
    expect(lanesOf(['GK'])).toEqual([50])
  })

  it('포백: 측면 수비는 바깥에, 중앙 수비 둘은 그 사이에 좌우 대칭으로', () => {
    const lanes = lanesOf(['DL', 'DC', 'DC', 'DR'])
    expect(lanes).toEqual([11, 37, 63, 89])
  })

  it('측면 공격 둘과 공격형 미드 하나: 11, 50, 89', () => {
    expect(lanesOf(['AML', 'AMC', 'AMR'])).toEqual([11, 50, 89])
  })

  it('측면이 없는 줄(투톱, 스리백)은 가운데 자리를 더 넓게 편다', () => {
    expect(lanesOf(['ST', 'ST'])).toEqual([34, 66])
    expect(lanesOf(['DC', 'DC', 'DC'])).toEqual([24, 50, 76])
    expect(lanesOf(['DM', 'DM'])).toEqual([34, 66])
  })

  it('윙백 둘 사이의 수비형 미드, 측면 미드 둘 사이의 중앙 미드 둘', () => {
    expect(lanesOf(['WBL', 'DM', 'WBR'])).toEqual([11, 50, 89])
    expect(lanesOf(['ML', 'MC', 'MC', 'MR'])).toEqual([11, 37, 63, 89])
  })

  it('앱의 모든 포메이션: 줄 안에서 왼쪽에서 오른쪽으로 늘고, 이웃한 자리는 자리 폭(약 17%)보다 넓게 떨어지고, 0~100 안에 있다', () => {
    for (const formation of FORMATIONS) {
      for (const row of formation.rows) {
        const lanes = lanesOf(row)
        expect(lanes).toHaveLength(row.length)
        for (const x of lanes) {
          expect(x).toBeGreaterThanOrEqual(8)
          expect(x).toBeLessThanOrEqual(92)
        }
        for (let at = 1; at < lanes.length; at++) expect(lanes[at] - lanes[at - 1], `${formation.id} ${row.join(',')}`).toBeGreaterThanOrEqual(18)
      }
    }
  })

  it('줄은 좌우 대칭이다(왼쪽 끝과 오른쪽 끝이 한가운데에서 같은 거리)', () => {
    for (const formation of FORMATIONS) {
      for (const row of formation.rows) {
        const lanes = lanesOf(row)
        for (let at = 0; at < lanes.length; at++) expect(lanes[at] + lanes[lanes.length - 1 - at]).toBeCloseTo(100, 5)
      }
    }
  })
})

describe('shownSlot: 옆 패널에 보일 자리', () => {
  const analysis = analysisOf('4-2-3-1')

  it('가장 급한 자리를 따라갈 때(auto)와 직접 고르기(manual)는 보강이 가장 급한 자리다', () => {
    expect(shownSlot(analysis, { kind: 'auto' })).toBe(analysis.byNeed[0])
    expect(shownSlot(analysis, { kind: 'manual' })).toBe(analysis.byNeed[0])
  })

  it('고른 자리가 지금 전술의 자리이면 그 자리다', () => {
    for (const each of analysis.slots) {
      expect(shownSlot(analysis, { kind: 'slot', ref: { scope: slotScopeOf(analysis.tactic), index: each.slot.index } })).toBe(each)
    }
  })

  it('다른 전술에서 고른 자리(낡은 참조)는 가장 급한 자리로 돌아간다', () => {
    expect(shownSlot(analysis, { kind: 'slot', ref: { scope: slotScopeOf({ id: 'legacy:4-4-2', preset: '4-4-2' }), index: 3 } })).toBe(analysis.byNeed[0])
  })

  it('FM26 전술은 포메이션을 바꿔도 전술 번호가 그대로라, 포메이션까지 든 자리 범위로 낡은 참조를 가린다', () => {
    const before = presetTactic('4-2-3-1', FM26_CATALOG)
    // 같은 번호의 전술이 4-4-2로 바뀌었다(전술판에서 포메이션을 바꾼 것)
    const after = presetTactic('4-4-2', FM26_CATALOG, before.id)
    expect(after.id).toBe(before.id)
    expect(slotScopeOf(after)).not.toBe(slotScopeOf(before))
    const fm26 = analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, tactic: after, catalog: FM26_CATALOG, roleWeights: {} })!
    expect(shownSlot(fm26, { kind: 'slot', ref: { scope: slotScopeOf(before), index: 3 } })).toBe(fm26.byNeed[0])
    expect(shownSlot(fm26, { kind: 'slot', ref: { scope: slotScopeOf(after), index: 3 } })).toBe(fm26.slots[3])
  })

  it('그 번호의 자리가 없으면 가장 급한 자리로 돌아간다', () => {
    expect(shownSlot(analysis, { kind: 'slot', ref: { scope: slotScopeOf(analysis.tactic), index: 99 } })).toBe(analysis.byNeed[0])
  })
})

describe('slotCandidateQuery: 그 자리의 영입 후보를 묻는 조건', () => {
  const analysis = analysisOf('4-2-3-1')
  const settings = { formation: '4-2-3-1', slotRoles: { '4-2-3-1:0': 'target' } }

  it('그 자리 묶음의 역할로, 즉시 전력만, 그 자리를 뛸 수 있는 선수만 묻는다', () => {
    const slot = analysis.byNeed[0]
    const query = slotCandidateQuery(slot, analysis.tactic, settings)
    expect(query.roleId).toBe(slot.group.roleId)
    expect(query.category).toBe('starter')
    expect(query.onlyEligible).toBe(true)
    expect(query.includeUnknownClub).toBe(false)
    expect(query.maxAge).toBeNull()
    expect(query.expiringWithinMonths).toBeNull()
    expect(query.search).toBe('')
  })

  it('옛 전술의 자리는 포메이션과 자리별 역할, 자리 번호로 가리킨다(영입 후보 화면과 같은 꼴)', () => {
    const slot = analysis.slots[4]
    expect(slotCandidateQuery(slot, analysis.tactic, settings).slot).toEqual({ formation: '4-2-3-1', slotRoles: settings.slotRoles, index: slot.slot.index })
  })

  it('FM26 전술의 자리는 전술과 자리 번호로 가리킨다', () => {
    const tactic = presetTactic('4-3-3', FM26_CATALOG)
    const fm26 = analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, tactic, catalog: FM26_CATALOG, roleWeights: {} })!
    expect(slotCandidateQuery(fm26.slots[2], tactic, settings).slot).toEqual({ tactic, index: 2 })
    expect(slotQueryOf(tactic, settings, 5)).toEqual({ tactic, index: 5 })
  })

  it('미리보기의 지어낸 후보로 물으면 줄이 추천 점수가 높은 순으로 온다', () => {
    const result = mockCandidates(slotCandidateQuery(analysis.byNeed[0], analysis.tactic, settings), false)
    expect(result.ok).toBe(true)
    const totals = result.rows.map((row) => row.recommend.total)
    expect(totals.length).toBeGreaterThan(0)
    expect([...totals].sort((a, b) => b - a)).toEqual(totals)
  })
})

describe('후보 줄의 값', () => {
  const row = (over: Partial<CandidateRow>): CandidateRow => ({ ...mockCandidates(slotCandidateQuery(analysisOf('4-2-3-1').byNeed[0], analysisOf('4-2-3-1').tactic, { formation: '4-2-3-1', slotRoles: {} }), false).rows[0], ...over })

  it('소속이 없는 선수는 이적료가 없다', () => {
    expect(candidateMoney(row({ club: CATEGORY_LABEL.free, value: 5_000_000 }), undefined).fee).toBe('이적료 없음')
    expect(candidateMoney(row({ club: CATEGORY_LABEL.free }), { uid: 1, value: '10억 원 - 20억 원' }).fee).toBe('이적료 없음')
  })

  it('게임이 알려 준 몸값(범위)이 세이브의 값보다 먼저다', () => {
    const money = candidateMoney(row({ club: '한강 유나이티드', value: 1_000_000, wage: 10_000 }), { uid: 1, value: '136억 원 - 179억 원', wage: '주급 4.7억 원' })
    expect(money.fee).toBe('136~179억 원')
    expect(money.wage).toBe('4.7억 원')
  })

  it('게임 값이 없으면 세이브에 적힌 값을 쓰고, 그것도 없으면 빈 글자다(화면이 정보 없음으로 적는다)', () => {
    const known = candidateMoney(row({ club: '한강 유나이티드', value: 1_000_000, wage: 10_000 }), undefined)
    expect(known.fee).not.toBe('')
    expect(known.wage).not.toBe('')
    expect(candidateMoney(row({ club: '한강 유나이티드', value: null, wage: null }), undefined)).toEqual({ fee: '', wage: '' })
  })

  it('소속 글: 세이브가 모르면 게임이 알려 준 구단, 둘 다 없으면 빈 글자', () => {
    expect(candidateClub(row({ club: '한강 유나이티드' }), { uid: 1, club: '다른 구단' })).toBe('한강 유나이티드')
    expect(candidateClub(row({ club: '' }), { uid: 1, club: '서천 애슬레틱' })).toBe('서천 애슬레틱')
    expect(candidateClub(row({ club: '' }), undefined)).toBe('')
  })
})

describe('색 칸의 단계', () => {
  it('추천 등급: 강력 추천은 가장 높은 단계, 추천과 고려는 가운데, 그 밖은 낮은 단계', () => {
    expect(tierKind('top')).toBe('top')
    expect(tierKind('good')).toBe('good')
    expect(tierKind('maybe')).toBe('good')
    expect(tierKind('low')).toBe('rest')
    expect(tierKind('outside')).toBe('rest')
  })

  it('적합도: 80 이상, 70 이상, 그 아래. 화면에 보이는 숫자(반올림)로 가른다', () => {
    expect(fitKind(80)).toBe('top')
    expect(fitKind(79.5)).toBe('top')
    expect(fitKind(79.4)).toBe('good')
    expect(fitKind(70)).toBe('good')
    expect(fitKind(69.5)).toBe('good')
    expect(fitKind(69.4)).toBe('rest')
  })

  it('옆 패널이 보여 주는 수: 내 선수 2명(주전과 한 명 더), 영입 후보 5명', () => {
    expect(BOARD_MINE).toBe(2)
    expect(BOARD_CANDIDATES).toBe(5)
  })
})
