/**
 * 표의 보던 자리(C-19). 위치(픽셀)가 아니라 맨 위 줄의 선수 고유 번호로 기억한다:
 * 게임에서 값을 다시 받아 줄의 순서가 바뀌어도, 화면을 옮겼다 돌아와도, 보던 선수가 맨 위에 그대로 있다.
 * 작은 저장소(tableMemory)는 앱을 켜 둔 동안만 산다(화면 밖. 앱을 끄면 사라진다).
 */
import type { ColumnInfo } from '@shared/types'

/** 표를 가르는 이름. 같은 이름의 표는 화면을 옮겼다 와도 같은 자리를 되살린다 */
export type TableId = 'squad' | 'targets'

export interface TableMemory {
  /** 맨 위에 보이던 줄의 선수와, 그 줄이 맨 위 선에서 얼마나 위로 가려져 있었는지(px) */
  anchor: { uid: number; offset: number } | null
  /** 가로로 민 거리 */
  left: number
  /** 키보드로 옮긴 지금 줄의 선수 고유 번호 */
  cursor: number | null
  /** 이 기억이 만들어진 정렬·조건의 열쇠. 바뀌면(사용자가 정렬이나 조건을 바꿨다) 기억하던 자리를 버리고 맨 위로 간다 */
  resetKey: string
}

/** 스크롤 위치에서 맨 위 줄의 선수를 읽는다. 줄이 없으면 null */
export function anchorOf(scrollTop: number, rowHeight: number, uids: readonly number[]): TableMemory['anchor'] {
  if (uids.length === 0 || !(rowHeight > 0)) return null
  const top = Math.max(0, scrollTop)
  const index = Math.min(uids.length - 1, Math.floor(top / rowHeight))
  return { uid: uids[index], offset: Math.max(0, top - index * rowHeight) }
}

/**
 * 기억해 둔 선수를 다시 맨 위에 놓는 스크롤 위치. 순서가 바뀌었어도 그 선수의 새 자리를 찾는다.
 * 그 선수가 목록에 없으면(걸러졌다) 가까운 자리 = fallback(지금 위치)을 목록 끝 안으로 맞춘 값이다.
 */
export function topFor(anchor: TableMemory['anchor'], rowHeight: number, uids: readonly number[], fallback: number): number {
  const near = Math.min(Math.max(0, fallback), Math.max(0, (uids.length - 1) * rowHeight))
  if (!anchor || uids.length === 0) return near
  const index = uids.indexOf(anchor.uid)
  return index < 0 ? near : index * rowHeight + anchor.offset
}

/** 정렬이나 조건이 바뀌었으면 맨 위(0), 아니면 기억해 둔 선수의 자리. 처음 그릴 때와 줄이 바뀔 때 쓴다 */
export function restoreTop(memory: TableMemory, resetKey: string, rowHeight: number, uids: readonly number[], fallback: number): number {
  if (memory.resetKey !== resetKey) return 0
  return topFor(memory.anchor, rowHeight, uids, fallback)
}

/** 열 이름 목록이 같은가(배열 참조가 아니라). 게임에서 값을 다시 받아 같은 열이 새 배열로 와도 같은 열이다 */
export function sameColumns(a: readonly ColumnInfo[], b: readonly ColumnInfo[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i].header !== b[i].header) return false
  return true
}

const fresh = (): TableMemory => ({ anchor: null, left: 0, cursor: null, resetKey: '' })

const memories = new Map<TableId, TableMemory>()

function getMemory(id: TableId): TableMemory {
  let memory = memories.get(id)
  if (!memory) memories.set(id, (memory = fresh()))
  return memory
}

/** 표마다 하나. 앱을 켜 둔 동안만 산다 */
export const tableMemory: { get(id: TableId): TableMemory; set(id: TableId, patch: Partial<TableMemory>): void } = {
  get: getMemory,
  set: (id, patch) => void memories.set(id, { ...getMemory(id), ...patch })
}
