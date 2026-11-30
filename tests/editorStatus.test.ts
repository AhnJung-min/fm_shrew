/**
 * 에디터의 반영 개수와 저장 상태 한 줄(디자인 적용 1차, C-25)의 시험.
 * - pendingCounts: 단추에 적는 '게임에 반영 3명, 12칸'의 3명과 12칸
 * - saveStatusLine: 반영한 뒤 단추 옆의 중립색 한 줄(반영 전 없음, 저장 전, 저장 뒤, 저장 시각 모름, 다시 반영하면 처음 꼴)
 * - lastApply: 가장 최근에 값이 들어간 반영(몇 명, 몇 칸, 언제, 어느 세이브)
 * - playerResultLine: 반영 결과 줄에서 가운뎃점을 쓰지 않는다(C-23)
 * 선수 이름은 모두 지어낸 것이다.
 */
import { describe, expect, it } from 'vitest'
import type { EditorApplyReport, EditorPlayerResult } from '../src/shared/connect'
import type { EditorPlayer } from '../src/shared/world'
import {
  createEditorStore,
  draftOf,
  EMPTY_EDITOR,
  pendingCounts,
  playerResultLine,
  saveStatusLine,
  type Draft,
  type LastApply
} from '../src/renderer/src/lib/editorStore'
import { formatTime } from '../src/renderer/src/lib/format'

const player = (uid: number): EditorPlayer => ({
  uid,
  name: `가상선수${uid}`,
  age: 24,
  position: 'DC',
  club: '가상구단',
  ca: 120,
  pa: 140,
  positions: Array.from({ length: 15 }, () => 5),
  attributes: Array.from({ length: 54 }, () => 50),
  source: 'game'
})

/** 원래 값에서 고칠 곳만 바꾼 값 */
const edited = (p: EditorPlayer, change: (draft: Draft) => void): Draft => {
  const draft = draftOf(p)
  change(draft)
  return draft
}

/** 세 명, 12칸: 첫째는 현재 능력 1칸과 능력치 3칸, 둘째는 잠재 능력 1칸과 포지션 2칸, 셋째는 능력치 5칸 */
function threePlayers() {
  const store = createEditorStore()
  const [a, b, c] = [player(1), player(2), player(3)]
  store.setDraft(a, edited(a, (d) => {
    d.ca = 130
    d.attributes[0] = 60
    d.attributes[1] = 60
    d.attributes[2] = 60
  }))
  store.setDraft(b, edited(b, (d) => {
    d.pa = 150
    d.positions[0] = 9
    d.positions[1] = 9
  }))
  store.setDraft(c, edited(c, (d) => {
    for (let i = 10; i < 15; i++) d.attributes[i] = 70
  }))
  return { store, a, b, c }
}

const written = (uid: number, fields: EditorPlayerResult['written']): EditorPlayerResult => ({ uid, name: `가상선수${uid}`, status: 'written', written: fields, failed: [] })
const report = (players: EditorPlayerResult[]): EditorApplyReport => ({ ok: players.every((each) => each.status === 'written'), message: '결과', players })

describe('pendingCounts: 단추에 적는 개수', () => {
  it('고친 것이 없으면 0명 0칸이다', () => {
    expect(pendingCounts(EMPTY_EDITOR)).toEqual({ players: 0, cells: 0 })
  })

  it('세 명을 고쳤으면 3명이고, 고친 칸을 모두 센다(12칸)', () => {
    const { store } = threePlayers()
    expect(pendingCounts(store.get())).toEqual({ players: 3, cells: 12 })
  })

  it('현재 능력과 잠재 능력은 한 칸씩 센다', () => {
    const store = createEditorStore()
    const p = player(1)
    store.setDraft(p, edited(p, (d) => {
      d.ca = 121
      d.pa = 141
    }))
    expect(pendingCounts(store.get())).toEqual({ players: 1, cells: 2 })
  })

  it('원래 값으로 돌려놓은 칸은 세지 않는다', () => {
    const store = createEditorStore()
    const p = player(1)
    store.setDraft(p, edited(p, (d) => {
      d.attributes[4] = 77
      d.attributes[5] = 77
    }))
    store.setDraft(p, edited(p, (d) => {
      d.attributes[4] = 77
    }))
    expect(pendingCounts(store.get())).toEqual({ players: 1, cells: 1 })
  })

  it('원래 값으로 모두 돌려놓은 선수는 명수에서도 빠진다', () => {
    const { store, a } = threePlayers()
    store.setDraft(a, draftOf(a))
    expect(pendingCounts(store.get())).toEqual({ players: 2, cells: 8 })
  })

  it('선수 하나를 되돌리거나 모두 버리면 개수도 따라 줄어든다', () => {
    const { store } = threePlayers()
    store.revert(3)
    expect(pendingCounts(store.get())).toEqual({ players: 2, cells: 7 })
    store.discardAll()
    expect(pendingCounts(store.get())).toEqual({ players: 0, cells: 0 })
  })
})

describe('saveStatusLine: 반영한 뒤 단추 옆 한 줄', () => {
  const last = (at: string): LastApply => ({ at, players: 3, cells: 12, savePath: 'save-a' })
  const APPLIED = '2026-07-15T03:00:00.000Z'
  const NOT_SAVED = '게임에 반영했습니다. 아직 게임에서 저장하지 않았습니다'

  it('반영한 적이 없으면 줄을 그리지 않는다(null)', () => {
    expect(saveStatusLine(null, null)).toBeNull()
    expect(saveStatusLine(null, '2026-07-15T04:00:00.000Z')).toBeNull()
  })

  it('반영한 뒤 게임이 저장하지 않았으면 아직 저장하지 않았다고 알린다', () => {
    expect(saveStatusLine(last(APPLIED), '2026-07-15T02:00:00.000Z')).toBe(NOT_SAVED)
  })

  it('세이브의 저장 시각을 모르면 저장한 것으로 보지 않는다', () => {
    expect(saveStatusLine(last(APPLIED), null)).toBe(NOT_SAVED)
    expect(saveStatusLine(last(APPLIED), '읽을 수 없는 시각')).toBe(NOT_SAVED)
  })

  it('저장 시각이 반영한 때와 같으면 아직 저장한 것이 아니다(더 늦어야 한다)', () => {
    expect(saveStatusLine(last(APPLIED), APPLIED)).toBe(NOT_SAVED)
  })

  it('게임이 반영한 때보다 늦게 저장하면 저장한 때와 함께 게임이 저장했다고 바뀐다', () => {
    const savedAt = '2026-07-15T03:20:00.000Z'
    const line = saveStatusLine(last(APPLIED), savedAt)
    expect(line).toBe(`게임이 저장했습니다(${formatTime(savedAt)})`)
    expect(line).toMatch(/^게임이 저장했습니다\(.+\)$/)
  })

  it('저장 뒤에 다시 반영하면 처음 꼴로 돌아간다(같은 저장 시각이어도 반영한 때가 더 늦다)', () => {
    const store = createEditorStore()
    const savedAt = '2026-07-15T03:20:00.000Z'
    store.scope('save-a')
    const p = player(1)
    store.setDraft(p, edited(p, (d) => (d.ca = 130)))
    store.applied(report([written(1, ['ca'])]), APPLIED)
    expect(saveStatusLine(store.get().lastApply, savedAt)).toMatch(/^게임이 저장했습니다/)
    store.setDraft(p, edited(p, (d) => (d.ca = 131)))
    store.applied(report([written(1, ['ca'])]), '2026-07-15T03:40:00.000Z')
    expect(saveStatusLine(store.get().lastApply, savedAt)).toBe(NOT_SAVED)
  })

  it('두 말 모두 가운뎃점을 쓰지 않는다', () => {
    expect(NOT_SAVED).not.toContain('·')
    expect(saveStatusLine(last(APPLIED), '2026-07-15T04:00:00.000Z')).not.toContain('·')
  })
})

describe('lastApply: 가장 최근에 값이 들어간 반영', () => {
  it('값이 들어간 선수의 명수와 들어간 칸 수, 때, 세이브를 적는다', () => {
    const { store } = threePlayers()
    store.scope('save-a')
    // 첫째는 현재 능력(1칸)과 능력치(3칸), 둘째는 포지션(2칸)만 들어가고 잠재 능력은 못 들어갔다. 셋째는 하나도 못 들어갔다
    store.applied(
      report([
        written(1, ['ca', 'attributes']),
        { uid: 2, name: 'b', status: 'partial', written: ['positions'], failed: ['pa'] },
        { uid: 3, name: 'c', status: 'failed', written: [], failed: ['attributes'] }
      ]),
      '2026-07-15T03:00:00.000Z'
    )
    expect(store.get().lastApply).toEqual({ at: '2026-07-15T03:00:00.000Z', players: 2, cells: 6, savePath: 'save-a' })
  })

  it('모두 들어간 선수는 고친 목록에서 빠지고 lastApply는 남는다', () => {
    const { store } = threePlayers()
    store.scope('save-a')
    store.applied(report([written(1, ['ca', 'attributes']), written(2, ['pa', 'positions']), written(3, ['attributes'])]), '2026-07-15T03:00:00.000Z')
    expect(store.get().pending.size).toBe(0)
    expect(store.get().lastApply).toEqual({ at: '2026-07-15T03:00:00.000Z', players: 3, cells: 12, savePath: 'save-a' })
  })

  it('하나도 못 들어간 반영은 앞의 lastApply를 그대로 둔다', () => {
    const { store } = threePlayers()
    store.scope('save-a')
    store.applied(report([written(1, ['ca', 'attributes'])]), '2026-07-15T03:00:00.000Z')
    const before = store.get().lastApply
    store.applied({ ok: false, message: '실패', players: [{ uid: 2, name: 'b', status: 'failed', written: [], failed: ['pa'] }] }, '2026-07-15T04:00:00.000Z')
    expect(store.get().lastApply).toEqual(before)
  })

  it('고친 값을 모두 버려도 이미 게임에 들어간 일은 남는다', () => {
    const { store } = threePlayers()
    store.scope('save-a')
    store.applied(report([written(1, ['ca', 'attributes'])]), '2026-07-15T03:00:00.000Z')
    store.discardAll()
    expect(store.get().lastApply?.players).toBe(1)
  })

  it('다른 세이브를 적용하면 비워진다', () => {
    const { store } = threePlayers()
    store.scope('save-a')
    store.applied(report([written(1, ['ca'])]), '2026-07-15T03:00:00.000Z')
    store.scope('save-b')
    expect(store.get().lastApply).toBeNull()
  })

  it('세이브 경로를 알기 전에 반영했으면 경로가 정해질 때 그 세이브에서 한 것으로 본다', () => {
    const { store } = threePlayers()
    store.applied(report([written(1, ['ca'])]), '2026-07-15T03:00:00.000Z')
    expect(store.get().lastApply?.savePath).toBe('')
    store.scope('save-a')
    expect(store.get().lastApply?.savePath).toBe('save-a')
  })
})

describe('playerResultLine: 반영 결과 줄은 쉼표와 문장이다', () => {
  const make = (status: EditorPlayerResult['status'], writtenFields: EditorPlayerResult['written'], failed: EditorPlayerResult['failed']): EditorPlayerResult => ({
    uid: 1,
    name: '가상선수1',
    status,
    written: writtenFields,
    failed
  })

  it('모두 들어갔으면 한 마디다', () => {
    expect(playerResultLine(make('written', ['ca'], []))).toBe('모두 반영했습니다.')
  })

  it('보내지 않은 선수는 게임의 값 그대로라고 알린다', () => {
    expect(playerResultLine(make('skipped', [], []))).toBe('보내지 않았습니다. 게임의 값 그대로입니다.')
  })

  it('일부만 들어갔으면 들어간 항목과 못 들어간 항목을 각각 한 문장으로 적고, 항목은 쉼표로 잇는다', () => {
    expect(playerResultLine(make('partial', ['ca', 'attributes'], ['pa', 'positions']))).toBe(
      '반영한 항목은 현재 능력, 능력치입니다. 반영하지 못한 항목은 잠재 능력, 포지션 숙련도입니다.'
    )
  })

  it('하나도 못 들어갔으면 반영한 항목이 없다고 적는다', () => {
    expect(playerResultLine(make('failed', [], ['attributes']))).toBe('반영한 항목은 없습니다. 반영하지 못한 항목은 능력치입니다.')
  })

  it('어느 경우에도 가운뎃점이 없다', () => {
    const all: EditorPlayerResult[] = [
      make('written', ['ca', 'pa'], []),
      make('skipped', [], []),
      make('partial', ['ca', 'pa', 'positions'], ['attributes']),
      make('failed', [], ['ca', 'pa', 'positions', 'attributes'])
    ]
    for (const each of all) expect(playerResultLine(each)).not.toContain('·')
  })
})
