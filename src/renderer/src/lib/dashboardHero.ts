/**
 * 대시보드 맨 위의 계산만 모은 곳: 구단 현황 띠에 적을 값(리그 순위, 최근 경기, 다음 경기)과 줄여 보이는 순위표의 줄.
 * 경기 기록(shared/season.ts의 SeasonResult)만 받는 순수 함수라 화면 없이 시험한다.
 */
import type { SeasonDate, SeasonMatch, SeasonResult, SeasonTableRow } from '@shared/season'

export type FormResult = 'win' | 'draw' | 'loss'

export interface HeroStats {
  /** 리그 순위. 순위표가 없거나 내 팀이 아직 경기를 하지 않았으면 null */
  standing: { position: number; played: number; points: number; teams: number; note: string } | null
  /** 최근에 끝난 경기의 결과. 오래된 것이 앞이다(왼쪽에서 오른쪽으로 읽는다). 득점·실점은 모든 경기의 점수를 알 때만 */
  form: { results: FormResult[]; goalsFor: number | null; goalsAgainst: number | null } | null
  /** 다음 경기 */
  next: { opponent: string; when: string; home: boolean; other: boolean } | null
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']

/** "7월 5일(일)" */
export function matchDay(date: SeasonDate): string {
  return `${date.month}월 ${date.day}일(${WEEKDAY[new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()]})`
}

/** 순위 옆에 적는 한마디: 1위와의 승점 차(1위면 2위와의 차) */
function standingNote(table: SeasonTableRow[], mine: SeasonTableRow): string {
  if (mine.position === 1) {
    const second = table[1]
    if (!second) return ''
    const lead = mine.points - second.points
    return lead > 0 ? `2위와 승점 ${lead}점 차` : '2위와 승점이 같음'
  }
  const behind = table[0].points - mine.points
  return behind > 0 ? `1위와 승점 ${behind}점 차` : '1위와 승점이 같음'
}

/** 구단 현황 띠에 적을 값. 읽지 못한 것은 null이다(없는 사실을 만들지 않는다) */
export function heroStats(season: SeasonResult | null): HeroStats {
  if (!season) return { standing: null, form: null, next: null }
  const table = season.table ?? null
  const mine = table?.find((row) => row.mine) ?? null
  const standing = table && mine && mine.played > 0 ? { position: mine.position, played: mine.played, points: mine.points, teams: table.length, note: standingNote(table, mine) } : null

  const played = season.recent.filter((match): match is SeasonMatch & { result: FormResult } => match.result !== null)
  const scored = played.every((match) => match.goalsFor !== null && match.goalsAgainst !== null)
  const form =
    played.length > 0
      ? {
          // recent는 가장 최근 것이 먼저다. 띠에서는 오래된 것부터 놓는다
          results: played.map((match) => match.result).reverse(),
          goalsFor: scored ? played.reduce((sum, match) => sum + match.goalsFor!, 0) : null,
          goalsAgainst: scored ? played.reduce((sum, match) => sum + match.goalsAgainst!, 0) : null
        }
      : null

  const coming = season.upcoming[0] ?? null
  const next = coming ? { opponent: coming.opponent || '이름을 모르는 팀', when: matchDay(coming.date), home: coming.home, other: !coming.league } : null
  return { standing, form, next }
}

/**
 * 줄여 보이는 순위표의 줄: 내 팀이 보이게 size줄을 고른다. 표가 size줄 이하면 모두, 아니면 내 팀을 가운데쯤에 두고 위아래 끝에서는 끝에 맞춘다.
 * 내 팀이 없으면 위에서부터 size줄이다.
 */
export function standingWindow(table: readonly SeasonTableRow[], size: number): SeasonTableRow[] {
  if (table.length <= size) return [...table]
  const at = table.findIndex((row) => row.mine)
  if (at < 0) return table.slice(0, size)
  const start = Math.min(Math.max(0, at - Math.floor((size - 1) / 2)), table.length - size)
  return table.slice(start, start + size)
}
