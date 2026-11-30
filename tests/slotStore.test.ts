import { describe, expect, it, vi } from 'vitest'
import { createCompareStore, MAX_COMPARE } from '../src/renderer/src/lib/compareStore'
import { createSlotStore, resolveSlot, slotScopeOf, type SlotChoice } from '../src/renderer/src/lib/slotStore'

/** 분석의 자리 묶음 모양만 갖춘 지어낸 자료: 같은 포지션·역할의 자리는 한 묶음이고 slots가 그 자리 번호들이다 */
const group = (id: string, slots: number[]) => ({ id, slots })
const GROUPS = [group('keeper', [0]), group('centre-back', [1, 2]), group('wing', [3]), group('striker', [4])]
/** 보강 필요도가 높은 순 */
const BY_NEED = [GROUPS[1], GROUPS[3], GROUPS[2], GROUPS[0]]
/** 자리 범위(전술 번호와 포메이션. 포메이션을 바꾸면 달라진다) */
const FORMATION = slotScopeOf({ id: 'legacy:4-2-3-1', preset: '4-2-3-1' })

const slot = (index: number, scope = FORMATION): SlotChoice => ({ kind: 'slot', ref: { scope, index } })

describe('slotStore: resolveSlot', () => {
  it('auto는 가장 급한 자리 묶음이고 낡은 것이 아니다', () => {
    expect(resolveSlot({ kind: 'auto' }, GROUPS, BY_NEED, FORMATION)).toEqual({ group: GROUPS[1], stale: false })
  })

  it('slot은 그 번호가 든 묶음이다(같은 포지션의 둘째 자리 번호도 같은 묶음)', () => {
    expect(resolveSlot(slot(3), GROUPS, BY_NEED, FORMATION)).toEqual({ group: GROUPS[2], stale: false })
    expect(resolveSlot(slot(2), GROUPS, BY_NEED, FORMATION).group).toBe(GROUPS[1])
    expect(resolveSlot(slot(1), GROUPS, BY_NEED, FORMATION).stale).toBe(false)
  })

  it('포메이션이 바뀐 참조는 가장 급한 자리를 열고 stale로 알린다(같은 번호가 다른 포지션을 가리키지 않는다)', () => {
    expect(resolveSlot(slot(3, '4-4-2'), GROUPS, BY_NEED, FORMATION)).toEqual({ group: GROUPS[1], stale: true })
  })

  it('그 번호의 자리가 없어도 가장 급한 자리와 stale이다', () => {
    expect(resolveSlot(slot(9), GROUPS, BY_NEED, FORMATION)).toEqual({ group: GROUPS[1], stale: true })
  })

  it('manual은 묶음이 없고(역할을 따로 고른다) 낡은 것이 아니다', () => {
    expect(resolveSlot({ kind: 'manual' }, GROUPS, BY_NEED, FORMATION)).toEqual({ group: null, stale: false })
  })

  it('자리 묶음이 하나도 없으면 묶음은 null이다', () => {
    expect(resolveSlot({ kind: 'auto' }, [], [], FORMATION)).toEqual({ group: null, stale: false })
    expect(resolveSlot(slot(1), [], [], FORMATION)).toEqual({ group: null, stale: true })
  })
})

describe('slotStore: 저장소', () => {
  it('처음은 가장 급한 자리(auto)다', () => {
    expect(createSlotStore().get()).toEqual({ kind: 'auto' })
  })

  it('set은 구독자에게 알리고, 같은 값을 다시 넣으면 알리지 않는다', () => {
    const store = createSlotStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.set(slot(3))
    expect(store.get()).toEqual(slot(3))
    expect(listener).toHaveBeenCalledTimes(1)
    store.set(slot(3))
    store.set({ kind: 'slot', ref: { scope: FORMATION, index: 3 } })
    expect(listener).toHaveBeenCalledTimes(1)
    store.set({ kind: 'manual' })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('받은 값을 복사해 쥔다(밖에서 고쳐도 저장소의 값은 그대로다)', () => {
    const store = createSlotStore()
    const ref = { scope: FORMATION, index: 2 }
    store.set({ kind: 'slot', ref })
    ref.index = 7
    expect(store.get()).toEqual(slot(2))
  })

  it('구독을 풀면 더는 알리지 않는다', () => {
    const store = createSlotStore()
    const listener = vi.fn()
    const off = store.subscribe(listener)
    off()
    store.set({ kind: 'manual' })
    expect(listener).not.toHaveBeenCalled()
  })

  it('scope: 처음 받는 경로는 비우지 않고(장면 열쇠로 정한 처음 값을 지우지 않는다), 같은 경로를 되풀이해도 그대로다', () => {
    const store = createSlotStore(slot(3))
    store.scope('C:/saves/a.fm')
    store.scope('C:/saves/a.fm')
    expect(store.get()).toEqual(slot(3))
  })

  it('scope: 경로가 비어 있으면(아직 읽는 중) 아무것도 하지 않는다', () => {
    const store = createSlotStore()
    store.scope('C:/saves/a.fm')
    store.set(slot(3))
    store.scope('')
    expect(store.get()).toEqual(slot(3))
    store.scope('C:/saves/a.fm')
    expect(store.get()).toEqual(slot(3))
  })

  it('scope: 다른 세이브면 가장 급한 자리로 돌아가고 구독자에게 알린다(자리 번호는 세이브마다 다르다)', () => {
    const store = createSlotStore()
    store.scope('C:/saves/a.fm')
    store.set(slot(3))
    const listener = vi.fn()
    store.subscribe(listener)
    store.scope('C:/saves/b.fm')
    expect(store.get()).toEqual({ kind: 'auto' })
    expect(listener).toHaveBeenCalledTimes(1)
    // 이미 가장 급한 자리면 알리지 않는다
    store.scope('C:/saves/c.fm')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('여러 화면이 함께 쓰는 저장소다: 한 곳에서 바꾸면 다른 곳이 같은 값을 읽는다', () => {
    const store = createSlotStore()
    const squad = vi.fn()
    const targets = vi.fn()
    store.subscribe(squad)
    store.subscribe(targets)
    store.set(slot(4))
    expect(squad).toHaveBeenCalledTimes(1)
    expect(targets).toHaveBeenCalledTimes(1)
    expect(store.get()).toEqual(slot(4))
  })
})

describe('compareStore: 비교에 담은 선수', () => {
  it('담고 빼고, 가득 차면(셋) 더 담지 않는다', () => {
    const store = createCompareStore()
    store.toggle(1000)
    store.toggle(1001)
    store.toggle(1002)
    expect(store.get()).toEqual([1000, 1001, 1002])
    store.toggle(1003)
    expect(store.get()).toHaveLength(MAX_COMPARE)
    store.toggle(1001)
    expect(store.get()).toEqual([1000, 1002])
    store.toggle(1003)
    expect(store.get()).toEqual([1000, 1002, 1003])
  })

  it('set은 겹치는 번호를 한 번만 두고 셋까지만 받고, 같은 목록이면 알리지 않는다', () => {
    const store = createCompareStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.set([1000, 1000, 1001, 1002, 1003])
    expect(store.get()).toEqual([1000, 1001, 1002])
    store.set([1000, 1001, 1002])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('바뀌지 않는 동안 get은 늘 같은 배열이다(화면이 다시 그려지지 않는다)', () => {
    const store = createCompareStore()
    expect(store.get()).toBe(store.get())
    store.toggle(1000)
    const before = store.get()
    store.set([1000])
    expect(store.get()).toBe(before)
  })

  it('scope: 처음 받는 경로는 비우지 않고, 다른 세이브면 비운다', () => {
    const store = createCompareStore()
    store.set([1000, 1001])
    store.scope('C:/saves/a.fm')
    expect(store.get()).toEqual([1000, 1001])
    store.scope('')
    store.scope('C:/saves/a.fm')
    expect(store.get()).toEqual([1000, 1001])
    const listener = vi.fn()
    store.subscribe(listener)
    store.scope('C:/saves/b.fm')
    expect(store.get()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
