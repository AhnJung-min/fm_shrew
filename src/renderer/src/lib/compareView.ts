/**
 * 선수 비교 화면의 계산만 모은 곳: '한눈에 보기'의 영역 막대와 한 문장, '능력치 하나하나'의 줄, 사실 표.
 * 화면(screens/Compare.tsx)은 여기서 받은 값을 그리기만 한다. 선수는 담은 차례 그대로이고(첫째 파랑, 둘째 호박색, 셋째 흰색) 세 명까지다.
 */
import { GROUP_LABEL } from '@shared/fields'
import { josa } from '@shared/korean'
import { formatPounds } from '@shared/playerView'
import type { ProfileAxis } from '@shared/profile'
import type { CellValue, ColumnGroup, ColumnInfo, PlayerRow } from '@shared/types'
import { attrText } from './format'

/** 영역(관련 능력치의 평균, 1~20)이 이만큼 앞서면 그 선수가 '낫다'고 말한다. 그보다 작은 차이는 비슷한 것으로 본다 */
export const AREA_EDGE = 1
/** 능력치 하나의 차이(가장 높은 값 - 가장 낮은 값)가 이 이상이면 이름을 굵게 보인다 */
export const ATTR_EDGE = 3
/** 능력치 눈금의 최댓값(막대와 점의 자리를 정한다) */
export const ATTR_MAX = 20

// ---------- 한눈에 보기: 영역 ----------

export interface AreaRow {
  id: string
  label: string
  /** 선수마다의 값(담은 차례). 그 영역의 능력치를 하나도 모르면 null */
  values: Array<number | null>
  /** 이 영역에서 AREA_EDGE 이상 앞선 선수의 차례. 혼자이거나, 차이가 작거나, 값을 모르는 선수가 있으면 null */
  lead: number | null
}

/** 영역마다 선수들의 값과 앞선 선수. profiles는 선수마다 profileOf가 준 값(축의 차례)이다 */
export function areaRows(axes: readonly ProfileAxis[], profiles: ReadonlyArray<ReadonlyArray<number | null>>): AreaRow[] {
  return axes.map((axis, at) => {
    const values = profiles.map((profile) => profile[at] ?? null)
    return { id: axis.id, label: axis.label, values, lead: leadOf(values, AREA_EDGE) }
  })
}

/** 가장 높은 값이 둘째보다 edge 이상 높으면 그 선수의 차례. 값이 둘 미만이거나 모르는 값이 있으면 null */
function leadOf(values: ReadonlyArray<number | null>, edge: number): number | null {
  if (values.length < 2 || values.some((value) => value === null)) return null
  const known = values as number[]
  const top = Math.max(...known)
  const at = known.indexOf(top)
  const second = Math.max(...known.filter((_, index) => index !== at))
  return top - second >= edge ? at : null
}

/** 낱말들을 '수비와 공중', '수비, 공중, 신체'로 잇는다(둘은 조사로, 셋부터는 쉼표로) */
function listWords(words: readonly string[]): string {
  if (words.length === 2) return `${words[0]}${josa(words[0], '과/와')} ${words[1]}`
  return words.join(', ')
}

/**
 * '한눈에 보기'의 한 문장: 영역마다 앞선 선수를 모아 말한다.
 * - '수비와 공중은 가나다 쪽이, 창의와 정신은 라마바 쪽이 낫습니다.' 이름 뒤에는 늘 '쪽이'를 붙여서 이름의 받침(로마자 이름 포함)을 가리지 않는다.
 * - 한 선수만 앞선 영역이 있으면 '…은 가나다 쪽이 낫고, 나머지는 비슷합니다.', 그 선수가 모든 영역에서 앞서면 '모든 영역에서 가나다 쪽이 낫습니다.'
 * - 앞선 영역이 하나도 없으면 비슷하다고 적는다. 한 명만 담겼으면 한 명 더 넣으라고 적는다.
 */
export function verdictLine(names: readonly string[], rows: readonly AreaRow[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return `${names[0]} 한 명만 담겨 있습니다. 한 명 더 넣으면 나란히 견줍니다.`
  const byPlayer = names.map((_, who) => rows.filter((row) => row.lead === who).map((row) => row.label))
  const leaders = byPlayer.map((labels, who) => ({ who, labels })).filter((each) => each.labels.length > 0)
  if (leaders.length === 0) return `영역마다 차이가 ${AREA_EDGE}점 안쪽이라 비슷합니다.`
  if (leaders.length === 1) {
    const { who, labels } = leaders[0]
    if (labels.length === rows.length) return `모든 영역에서 ${names[who]} 쪽이 낫습니다.`
    const words = listWords(labels)
    return `${words}${josa(labels[labels.length - 1], '은/는')} ${names[who]} 쪽이 낫고, 나머지는 비슷합니다.`
  }
  const clauses = leaders.map(({ who, labels }) => `${listWords(labels)}${josa(labels[labels.length - 1], '은/는')} ${names[who]} 쪽이`)
  return `${clauses.join(', ')} 낫습니다.`
}

// ---------- 능력치 하나하나 ----------

export interface AttrRow {
  /** 능력치 id(없으면 열 이름) */
  id: string
  label: string
  /** 선수마다의 값(범위로 나온 값은 가운데 값). 모르면 null */
  values: Array<number | null>
  /** 선수마다 보여 줄 글자('13', '11~14', 모르면 줄표) */
  texts: string[]
  /** 선수마다 범위로 나온 값인가 */
  ranged: boolean[]
  /** 혼자 가장 높은 선수의 차례. 한 명뿐이거나 가장 높은 값이 둘 이상이면 null */
  top: number | null
  /** 가장 높은 값과 가장 낮은 값의 차이가 ATTR_EDGE 이상인가(이름을 굵게 보인다) */
  wide: boolean
}

export interface AttrGroup {
  id: ColumnGroup
  label: string
  rows: AttrRow[]
}

/** 능력치 묶음의 차례. 골키퍼끼리 견줄 때는 기술 대신 골키퍼 능력치를, 그 밖에는 골키퍼 능력치를 뺀다 */
const GROUP_ORDER: ColumnGroup[] = ['technical', 'goalkeeping', 'mental', 'physical']

/** 묶음마다 능력치 줄. 줄의 차례는 표가 받은 열 차례(게임 화면 순서)다 */
export function attrGroups(columns: readonly ColumnInfo[], players: readonly PlayerRow[], allGoalkeepers: boolean): AttrGroup[] {
  const groups: AttrGroup[] = []
  for (const group of GROUP_ORDER) {
    if (allGoalkeepers ? group === 'technical' : group === 'goalkeeping') continue
    const cols = columns.filter((col) => col.isAttr && col.group === group)
    if (cols.length === 0) continue
    groups.push({
      id: group,
      label: GROUP_LABEL[group],
      rows: cols.map((col) => attrRow(col, players.map((player) => player.cells[col.header])))
    })
  }
  return groups
}

function attrRow(col: ColumnInfo, cells: ReadonlyArray<CellValue | undefined>): AttrRow {
  const values = cells.map((cell) => cell?.num ?? null)
  const known = values.filter((value): value is number => value !== null)
  const top = known.length > 0 ? Math.max(...known) : null
  const least = known.length > 0 ? Math.min(...known) : null
  const holders = top === null ? [] : values.flatMap((value, at) => (value === top ? [at] : []))
  return {
    id: col.field ?? col.header,
    label: col.label,
    values,
    texts: cells.map((cell) => attrText(cell)),
    ranged: cells.map((cell) => Boolean(cell?.range)),
    top: values.length > 1 && holders.length === 1 ? holders[0] : null,
    wide: values.length > 1 && top !== null && least !== null && top - least >= ATTR_EDGE
  }
}

/** 눈금 위의 자리(%): 값 1~20을 0~100으로. 모르는 값은 null */
export function dotAt(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null
  return Math.round(Math.min(1, Math.max(0, value / ATTR_MAX)) * 1000) / 10
}

// ---------- 사실 표 ----------

export interface FactRow {
  label: string
  /** 선수마다의 글자(모르면 '정보 없음') */
  values: string[]
}

export interface FactPlayer {
  age: number | null
  ca: number | null
  pa: number | null
  wage: number | null
  contractEnd: { year: number; month: number; day: number } | null
}

const NO_INFO = '정보 없음'

/** 사실 표: 현재 능력, 잠재 능력, 나이, 주급, 계약 만료. 선수 모두가 모르는 줄은 뺀다 */
export function factRows(players: readonly FactPlayer[]): FactRow[] {
  const rows: FactRow[] = [
    { label: '현재 능력', values: players.map((player) => (player.ca === null ? NO_INFO : String(player.ca))) },
    { label: '잠재 능력', values: players.map((player) => (player.pa === null ? NO_INFO : String(player.pa))) },
    { label: '나이', values: players.map((player) => (player.age === null ? NO_INFO : `${player.age}세`)) },
    { label: '주급', values: players.map((player) => (player.wage === null ? NO_INFO : formatPounds(player.wage))) },
    { label: '계약 만료', values: players.map((player) => (player.contractEnd ? `${player.contractEnd.year}.${player.contractEnd.month}.${player.contractEnd.day}` : NO_INFO)) }
  ]
  return rows.filter((row) => row.values.some((value) => value !== NO_INFO))
}
