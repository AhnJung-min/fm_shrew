/**
 * 스쿼드의 '선수 목록' 보기에 쓰는 계산만 모은 곳: 선수 한 명을 한 줄 카드로 보여 줄 값(적합도와 가장 맞는 역할, 강점 셋, 성장 여지, 계약),
 * 맨 위 요약 네 칸, 줄 묶음(골키퍼, 수비, 미드필더, 공격), 정렬과 걸러 보기. 화면(components/SquadList.tsx)은 받은 값을 그리기만 한다.
 * 숫자는 스쿼드 표와 전술판이 쓰는 계산(bestRolesOf, analyseTactic, 12개월 안의 정의)을 그대로 쓴다.
 */
import { firstTeamPlayers } from '@shared/dashboard'
import { bestRolesOf, type BestRole } from '@shared/depth'
import { playsInGroup, POSITION_GROUPS, type PositionGroup } from '@shared/keyAttributes'
import { K } from '@shared/ledger'
import { LEGACY_CATALOG, type RoleCatalog } from '@shared/roleCatalog'
import { daysBetween, isContractSoon, type TacticAnalysis, type Ymd } from '@shared/tactic'
import type { Settings, SquadResult } from '@shared/types'
import { seedFromRow } from './playerPanel'
import { strengthsAndWeaknesses, type AttrPoint } from './playerSummary'
import { roleKeyAttributes } from './tacticView'

/** '성장 여지' 표지를 붙이는 잠재 능력과 현재 능력의 차이(이 이상). 나이는 스쿼드 진단의 성장 여지 카드와 같은 23세 이하다 */
export const GROWTH_MIN = 10

export type LineId = PositionGroup['id']

export interface SquadListItem {
  uid: number
  name: string
  age: number | null
  /** 게임 표기("D (RC), WB (R)") */
  position: string
  /** 줄 묶음: 뛸 수 있는 자리가 든 첫 묶음(골키퍼, 수비, 미드필더, 공격 순). 포지션을 모르면 null */
  line: LineId | null
  /** 가장 맞는 역할과 그 적합도(스쿼드 표의 적합도 칸과 같은 값). 능력치가 없으면 null */
  best: BestRole | null
  /** 지금 전술의 주전인가 */
  starter: boolean
  /** 약한 자리의 주전인가(전술판이 붉게 보이는 자리) */
  weak: boolean
  /** 가장 맞는 역할의 핵심 능력치 가운데 강점(11 이상, 높은 순으로 셋까지) */
  strengths: AttrPoint[]
  ca: number | null
  pa: number | null
  /** 23세 이하이고 잠재 능력이 현재 능력보다 GROWTH_MIN 이상 높다 */
  grows: boolean
  contractEnd: Ymd | null
  /** 오늘부터 계약 만료일까지 남은 일수. 만료일이나 오늘을 모르면 null */
  daysLeft: number | null
  /** 12개월 안에 계약이 끝난다(대시보드, 스쿼드 진단과 같은 정의) */
  soon: boolean
}

/**
 * 선수마다 한 줄 카드의 값을 만든다. 차례는 스쿼드 표가 받은 차례 그대로다.
 * 가장 맞는 역할은 쓰는 역할 목록(catalog. 주지 않으면 옛 14역할)의 공 소유 시 역할 가운데 고른다.
 */
export function buildSquadList(snapshot: SquadResult, weights: Settings['roleWeights'], analysis: TacticAnalysis | null, catalog: RoleCatalog = LEGACY_CATALOG): SquadListItem[] {
  if (!snapshot.ok) return []
  const starters = new Map<number, boolean>()
  for (const each of analysis?.slots ?? []) {
    const starter = each.slot.starter
    if (starter) starters.set(starter.idx, each.slot.weak)
  }
  const players = firstTeamPlayers(snapshot.rows, snapshot.columns)
  return snapshot.rows.map((row, at) => {
    const player = players[at]
    const best = bestRolesOf(row, snapshot.columns, { catalog, overrides: weights }).ip
    const core = best ? roleKeyAttributes(catalog, best.roleId, weights).filter((key) => key.core).map((key) => key.id) : []
    const strengths = best ? strengthsAndWeaknesses(seedFromRow(row, snapshot.columns).cells ?? {}, core).strengths : []
    const daysLeft = snapshot.today && player.contractEnd ? daysBetween(snapshot.today, player.contractEnd) : null
    const line = POSITION_GROUPS.find((group) => playsInGroup(player.position, group))?.id ?? null
    return {
      uid: row.idx,
      name: row.name,
      age: player.age,
      position: player.position,
      line,
      best,
      starter: starters.has(row.idx),
      weak: starters.get(row.idx) === true,
      strengths,
      ca: player.ca,
      pa: player.pa,
      grows: player.age !== null && player.age <= K.ROOM_CARD_MAX_AGE && player.ca !== null && player.pa !== null && player.pa - player.ca >= GROWTH_MIN,
      contractEnd: player.contractEnd,
      daysLeft,
      soon: daysLeft !== null && isContractSoon(daysLeft)
    }
  })
}

export interface SquadSummary {
  count: number
  /** 나이를 아는 선수의 평균 나이(소수 한 자리). 아는 선수가 없으면 null */
  averageAge: number | null
  /** 주전 수와 그 적합도(가장 맞는 역할이 아니라 전술의 그 자리 역할)의 평균. 전술을 분석하지 못했으면 null */
  starters: { count: number; fit: number } | null
  /** 12개월 안에 계약이 끝나는 선수 수 */
  soon: number
  /** 성장 여지가 있는 선수 수 */
  growth: number
}

/** 맨 위 요약 네 칸의 값. 주전 평균 적합도는 전술 분석의 값(전술판의 분석과 같은 수)이다 */
export function squadSummary(items: readonly SquadListItem[], analysis: TacticAnalysis | null): SquadSummary {
  const ages = items.flatMap((item) => (item.age === null ? [] : [item.age]))
  const starters = analysis ? analysis.slots.filter((each) => each.slot.starter).length : 0
  return {
    count: items.length,
    averageAge: ages.length > 0 ? Math.round((ages.reduce((sum, age) => sum + age, 0) / ages.length) * 10) / 10 : null,
    starters: analysis && analysis.fitAverage !== null ? { count: starters, fit: analysis.fitAverage } : null,
    soon: items.filter((item) => item.soon).length,
    growth: items.filter((item) => item.grows).length
  }
}

/** 걸러 보기: 모두, 계약이 12개월 안에 끝나는 선수만, 성장 여지가 있는 선수만 */
export type SquadFilter = 'all' | 'soon' | 'growth'
export const SQUAD_FILTERS: readonly SquadFilter[] = ['all', 'soon', 'growth']

export type SquadSort = 'fit' | 'age' | 'potential' | 'contract' | 'name'
export const SQUAD_SORTS: ReadonlyArray<{ value: SquadSort; label: string }> = [
  { value: 'fit', label: '적합도 높은 순' },
  { value: 'potential', label: '잠재 능력 높은 순' },
  { value: 'age', label: '나이 어린 순' },
  { value: 'contract', label: '계약 만료 빠른 순' },
  { value: 'name', label: '이름 순' }
]

const byName = (a: SquadListItem, b: SquadListItem): number => a.name.localeCompare(b.name, 'ko')
/** 값을 모르는 선수는 늘 뒤로 보낸다 */
const known = (pick: (item: SquadListItem) => number | null, order: 1 | -1) => (a: SquadListItem, b: SquadListItem): number => {
  const x = pick(a)
  const y = pick(b)
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
  return (x - y) * order
}
const SORTERS: Record<SquadSort, (a: SquadListItem, b: SquadListItem) => number> = {
  fit: known((item) => item.best?.score ?? null, -1),
  potential: known((item) => item.pa, -1),
  age: known((item) => item.age, 1),
  contract: known((item) => item.daysLeft, 1),
  name: () => 0
}

/** 걸러 낸 뒤 줄 세운다(같으면 이름 순). 받은 목록은 건드리지 않는다 */
export function arrangeSquadList(items: readonly SquadListItem[], options: { filter: SquadFilter; sort: SquadSort; line: LineId | 'all' }): SquadListItem[] {
  const { filter, sort, line } = options
  return items
    .filter((item) => (filter === 'soon' ? item.soon : filter === 'growth' ? item.grows : true))
    .filter((item) => line === 'all' || item.line === line)
    .sort((a, b) => SORTERS[sort](a, b) || byName(a, b))
}

export interface SquadLineGroup {
  /** 묶음 번호. 포지션을 모르는 선수의 묶음은 'unknown' */
  id: LineId | 'unknown'
  label: string
  items: SquadListItem[]
}

/** 줄 묶음으로 나눈다(골키퍼, 수비, 미드필더, 공격 순. 빈 묶음은 빼고, 포지션을 모르는 선수는 맨 끝). 묶음 안의 차례는 받은 차례 그대로다 */
export function groupByLine(items: readonly SquadListItem[]): SquadLineGroup[] {
  const groups: SquadLineGroup[] = POSITION_GROUPS.map((group) => ({ id: group.id, label: group.label, items: items.filter((item) => item.line === group.id) }))
  const unknown = items.filter((item) => item.line === null)
  if (unknown.length > 0) groups.push({ id: 'unknown', label: '포지션 정보 없음', items: unknown })
  return groups.filter((group) => group.items.length > 0)
}

/** 계약까지 남은 기간을 한 줄로: "3개월 남음", "20일 남음", "이미 끝남" */
export function contractLeft(daysLeft: number): string {
  if (daysLeft < 0) return '이미 끝남'
  if (daysLeft < 31) return `${daysLeft}일 남음`
  return `${Math.round(daysLeft / 30.44)}개월 남음`
}
