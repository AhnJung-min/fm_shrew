/**
 * 대시보드 맨 위의 계산(lib/dashboardHero.ts): 구단 현황 띠의 값과 줄인 순위표의 줄.
 */
import { describe, expect, it } from 'vitest'
import type { SeasonMatch, SeasonResult, SeasonTableRow } from '@shared/season'
import { heroStats, matchDay, standingWindow } from '../src/renderer/src/lib/dashboardHero'
import { mockSeason } from '../src/renderer/src/lib/mockWorld'

const row = (position: number, points: number, mine = false): SeasonTableRow => ({
  position,
  teamId: position,
  name: `팀${position}`,
  clubUid: null,
  played: 24,
  won: 0,
  drawn: 0,
  lost: 0,
  goalsFor: 0,
  goalsAgainst: 0,
  goalDiff: 0,
  points,
  mine
})
const match = (over: Partial<SeasonMatch>): SeasonMatch => ({
  date: { year: 2026, month: 7, day: 5 },
  time: null,
  opponentId: 9,
  opponent: '금강 타운',
  clubUid: null,
  home: true,
  league: true,
  round: null,
  played: false,
  goalsFor: null,
  goalsAgainst: null,
  result: null,
  ...over
})
const season = (over: Partial<SeasonResult>): SeasonResult => ({ ok: true, recent: [], upcoming: [], ...over })

describe('heroStats: 구단 현황 띠의 값', () => {
  it('경기 기록이 없으면 모두 null이다(없는 사실을 만들지 않는다)', () => {
    expect(heroStats(null)).toEqual({ standing: null, form: null, next: null })
    expect(heroStats(season({}))).toEqual({ standing: null, form: null, next: null })
  })

  it('리그 순위: 내 팀의 순위와 경기 수, 승점, 그리고 1위와의 승점 차', () => {
    const stats = heroStats(season({ table: [row(1, 55), row(2, 53, true), row(3, 50)] }))
    expect(stats.standing).toEqual({ position: 2, played: 24, points: 53, teams: 3, note: '1위와 승점 2점 차' })
  })

  it('1위면 2위와의 차를 적고, 승점이 같으면 같다고 적는다', () => {
    expect(heroStats(season({ table: [row(1, 55, true), row(2, 53)] })).standing?.note).toBe('2위와 승점 2점 차')
    expect(heroStats(season({ table: [row(1, 55, true), row(2, 55)] })).standing?.note).toBe('2위와 승점이 같음')
    expect(heroStats(season({ table: [row(1, 55), row(2, 55, true)] })).standing?.note).toBe('1위와 승점이 같음')
    expect(heroStats(season({ table: [row(1, 55, true)] })).standing?.note).toBe('')
  })

  it('순위표에 내 팀이 없거나 아직 경기를 하지 않았으면 순위를 적지 않는다', () => {
    expect(heroStats(season({ table: [row(1, 55), row(2, 53)] })).standing).toBeNull()
    expect(heroStats(season({ table: [{ ...row(1, 0, true), played: 0 }] })).standing).toBeNull()
  })

  it('최근 경기: 오래된 것이 앞(받은 차례의 반대)이고, 결과를 모르는 경기는 뺀다', () => {
    const recent = [
      match({ played: true, result: 'win', goalsFor: 2, goalsAgainst: 0 }),
      match({ played: true, result: null }),
      match({ played: true, result: 'draw', goalsFor: 1, goalsAgainst: 1 }),
      match({ played: true, result: 'loss', goalsFor: 0, goalsAgainst: 2 })
    ]
    expect(heroStats(season({ recent })).form?.results).toEqual(['loss', 'draw', 'win'])
  })

  it('득점과 실점은 결과를 아는 모든 경기의 점수를 알 때만 더한다', () => {
    const known = [match({ played: true, result: 'win', goalsFor: 2, goalsAgainst: 0 }), match({ played: true, result: 'draw', goalsFor: 1, goalsAgainst: 1 })]
    expect(heroStats(season({ recent: known })).form).toMatchObject({ goalsFor: 3, goalsAgainst: 1 })
    const partly = [...known, match({ played: true, result: 'loss' })]
    expect(heroStats(season({ recent: partly })).form).toMatchObject({ goalsFor: null, goalsAgainst: null })
    expect(heroStats(season({ recent: [match({ played: true, result: null })] })).form).toBeNull()
  })

  it('다음 경기: 가장 가까운 경기의 상대, 날짜와 요일, 홈인지, 리그 밖 대회인지', () => {
    const stats = heroStats(season({ upcoming: [match({}), match({ opponent: '다음다음' })] }))
    expect(stats.next).toEqual({ opponent: '금강 타운', when: '7월 5일(일)', home: true, other: false })
    expect(heroStats(season({ upcoming: [match({ opponent: '', home: false, league: false })] })).next).toEqual({ opponent: '이름을 모르는 팀', when: '7월 5일(일)', home: false, other: true })
  })

  it('요일은 날짜에서 구한다', () => {
    expect(matchDay({ year: 2026, month: 7, day: 5 })).toBe('7월 5일(일)')
    expect(matchDay({ year: 2026, month: 7, day: 6 })).toBe('7월 6일(월)')
    expect(matchDay({ year: 2024, month: 2, day: 29 })).toBe('2월 29일(목)')
  })

  it('미리보기의 지어낸 경기 기록에서도 세 값이 모두 나온다', () => {
    const stats = heroStats(mockSeason(false))
    expect(stats.standing?.position).toBeGreaterThan(0)
    expect(stats.form?.results.length).toBeGreaterThan(0)
    expect(stats.next?.opponent.length).toBeGreaterThan(0)
  })
})

describe('standingWindow: 줄인 순위표의 줄', () => {
  const table = (size: number, mine: number): SeasonTableRow[] => Array.from({ length: size }, (_, at) => row(at + 1, 60 - at, at + 1 === mine))
  const positions = (rows: SeasonTableRow[]): number[] => rows.map((each) => each.position)

  it('표가 보일 줄 수 이하면 모두 보인다', () => {
    expect(positions(standingWindow(table(4, 2), 6))).toEqual([1, 2, 3, 4])
    expect(positions(standingWindow(table(6, 6), 6))).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('내 팀이 위쪽이면 위에서부터, 아래쪽이면 아래 끝에 맞춘다', () => {
    expect(positions(standingWindow(table(20, 1), 6))).toEqual([1, 2, 3, 4, 5, 6])
    expect(positions(standingWindow(table(20, 2), 6))).toEqual([1, 2, 3, 4, 5, 6])
    expect(positions(standingWindow(table(20, 20), 6))).toEqual([15, 16, 17, 18, 19, 20])
    expect(positions(standingWindow(table(20, 19), 6))).toEqual([15, 16, 17, 18, 19, 20])
  })

  it('가운데면 내 팀 위로 두 줄, 아래로 세 줄을 보인다', () => {
    expect(positions(standingWindow(table(20, 10), 6))).toEqual([8, 9, 10, 11, 12, 13])
  })

  it('어느 자리든 내 팀 줄이 들어 있고 줄 수가 맞는다', () => {
    for (let mine = 1; mine <= 20; mine++) {
      const shown = standingWindow(table(20, mine), 6)
      expect(shown).toHaveLength(6)
      expect(shown.some((each) => each.mine)).toBe(true)
    }
  })

  it('내 팀이 표에 없으면 위에서부터 보인다', () => {
    expect(positions(standingWindow(table(20, 0), 6))).toEqual([1, 2, 3, 4, 5, 6])
  })
})
