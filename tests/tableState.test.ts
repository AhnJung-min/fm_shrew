import { describe, expect, it } from 'vitest'
import type { ColumnInfo } from '../src/shared/types'
import { anchorOf, restoreTop, sameColumns, scopeTable, tableMemory, topFor, type TableMemory } from '../src/renderer/src/lib/table/tableState'

const ROW = 36
const uidsOf = (count: number, from = 1000): number[] => Array.from({ length: count }, (_, i) => from + i)

const column = (header: string): ColumnInfo => ({ header, field: header, group: 'info', short: header, label: header, isAttr: false, numeric: false })

describe('anchorOf와 topFor: 보던 자리를 선수 번호로', () => {
  it('맨 위 줄의 선수와 그 줄이 가려진 만큼을 읽는다', () => {
    const uids = uidsOf(50)
    expect(anchorOf(0, ROW, uids)).toEqual({ uid: 1000, offset: 0 })
    expect(anchorOf(ROW * 10, ROW, uids)).toEqual({ uid: 1010, offset: 0 })
    expect(anchorOf(ROW * 10 + 14, ROW, uids)).toEqual({ uid: 1010, offset: 14 })
  })

  it('줄이 없으면 null이고, 스크롤이 끝을 넘어도 마지막 줄로 읽는다', () => {
    expect(anchorOf(100, ROW, [])).toBeNull()
    expect(anchorOf(ROW * 999, ROW, uidsOf(5))?.uid).toBe(1004)
  })

  it('순서가 바뀌어도 맨 위 줄의 선수로 되돌아간다', () => {
    const before = uidsOf(60)
    const anchor = anchorOf(ROW * 20 + 9, ROW, before)
    // 게임에서 값을 다시 받아 순서가 섞였다
    const after = [...before].reverse()
    const top = topFor(anchor, ROW, after, ROW * 20 + 9)
    expect(after[Math.floor(top / ROW)]).toBe(1020)
    expect(top % ROW).toBe(9)
  })

  it('순서가 그대로면 같은 위치다', () => {
    const uids = uidsOf(60)
    const top = ROW * 33 + 5
    expect(topFor(anchorOf(top, ROW, uids), ROW, uids, 0)).toBe(top)
  })

  it('그 선수가 목록에 없으면 가까운 자리(지금 위치)로 가되 목록 끝을 넘지 않는다', () => {
    const anchor = { uid: 9999, offset: 4 }
    expect(topFor(anchor, ROW, uidsOf(100), ROW * 30)).toBe(ROW * 30)
    expect(topFor(anchor, ROW, uidsOf(10), ROW * 30)).toBe(ROW * 9)
    expect(topFor(anchor, ROW, [], ROW * 30)).toBe(0)
  })

  it('기억이 없으면(null) 지금 위치를 그대로 쓴다', () => {
    expect(topFor(null, ROW, uidsOf(100), 200)).toBe(200)
    expect(topFor(null, ROW, uidsOf(3), 200)).toBe(ROW * 2)
  })

  it('줄 높이가 바뀌어도(촘촘하게/넉넉하게) 같은 선수가 맨 위에 온다', () => {
    const uids = uidsOf(80)
    const anchor = anchorOf(ROW * 12, ROW, uids)
    expect(topFor(anchor, 44, uids, 0)).toBe(44 * 12)
  })

  it('300줄에서 anchorOf와 topFor가 1ms 안이다(되풀이해서 한 번의 값을 잰다)', () => {
    const uids = uidsOf(300)
    const runs = 2000
    const start = performance.now()
    for (let i = 0; i < runs; i++) {
      const anchor = anchorOf((i % 290) * ROW + 3, ROW, uids)
      topFor(anchor, ROW, uids, 0)
    }
    const each = (performance.now() - start) / runs
    expect(each).toBeLessThan(1)
  })
})

describe('restoreTop: 정렬이나 조건이 바뀌면 맨 위', () => {
  const memory = (patch: Partial<TableMemory> = {}): TableMemory => ({ anchor: { uid: 1020, offset: 6 }, left: 0, cursor: null, resetKey: 'a', ...patch })

  it('열쇠가 같으면 기억한 선수의 자리', () => {
    expect(restoreTop(memory(), 'a', ROW, uidsOf(60), 0)).toBe(ROW * 20 + 6)
  })

  it('열쇠가 바뀌면 맨 위(0)', () => {
    expect(restoreTop(memory(), 'b', ROW, uidsOf(60), 500)).toBe(0)
  })

  it('처음(기억이 비어 열쇠가 다르다)에도 맨 위', () => {
    expect(restoreTop({ anchor: null, left: 0, cursor: null, resetKey: '' }, 'a', ROW, uidsOf(60), 0)).toBe(0)
  })
})

describe('sameColumns: 열 이름으로 견준다', () => {
  it('이름이 같은 새 열 배열은 같은 열이다(참조가 달라도)', () => {
    const a = [column('이름'), column('나이'), column('포지션')]
    const b = [column('이름'), column('나이'), column('포지션')]
    expect(a).not.toBe(b)
    expect(sameColumns(a, b)).toBe(true)
    expect(sameColumns(a, a)).toBe(true)
  })

  it('이름이나 순서나 개수가 다르면 다른 열이다', () => {
    const a = [column('이름'), column('나이')]
    expect(sameColumns(a, [column('이름'), column('포지션')])).toBe(false)
    expect(sameColumns(a, [column('나이'), column('이름')])).toBe(false)
    expect(sameColumns(a, [column('이름')])).toBe(false)
    expect(sameColumns([], [])).toBe(true)
  })
})

describe('tableMemory: 표마다 하나, 화면을 옮겨도 남는다', () => {
  it('처음에는 빈 기억이고, 고친 것만 바뀌며, 표끼리 섞이지 않는다', () => {
    expect(tableMemory.get('squad')).toEqual({ anchor: null, left: 0, cursor: null, resetKey: '' })
    tableMemory.set('squad', { left: 240, cursor: 1004 })
    tableMemory.set('squad', { anchor: { uid: 1004, offset: 2 } })
    expect(tableMemory.get('squad')).toEqual({ anchor: { uid: 1004, offset: 2 }, left: 240, cursor: 1004, resetKey: '' })
    expect(tableMemory.get('targets')).toEqual({ anchor: null, left: 0, cursor: null, resetKey: '' })
  })
})

describe('scopeTable: 다른 세이브를 적용하면 보던 자리를 비운다', () => {
  it('처음 받는 경로는 비우지 않고, 같은 경로는 그대로, 다른 경로는 비운다(번호가 다른 사람을 가리킬 수 있다)', () => {
    tableMemory.set('targets', { left: 120, cursor: 1100, anchor: { uid: 1100, offset: 4 }, resetKey: 'k' })
    scopeTable('targets', 'a.fm')
    expect(tableMemory.get('targets').cursor).toBe(1100)
    scopeTable('targets', 'a.fm')
    expect(tableMemory.get('targets').anchor).toEqual({ uid: 1100, offset: 4 })
    scopeTable('targets', 'b.fm')
    expect(tableMemory.get('targets')).toEqual({ anchor: null, left: 0, cursor: null, resetKey: '' })
  })

  it('경로가 비어 있으면(아직 읽는 중) 아무것도 하지 않고, 표끼리 섞이지 않는다', () => {
    tableMemory.set('targets', { cursor: 1101 })
    tableMemory.set('squad', { cursor: 1002 })
    scopeTable('targets', '')
    expect(tableMemory.get('targets').cursor).toBe(1101)
    scopeTable('targets', 'c.fm')
    expect(tableMemory.get('targets').cursor).toBeNull()
    expect(tableMemory.get('squad').cursor).toBe(1002)
  })
})
