/**
 * 전술 편집 화면의 상태 저장소(lib/tacticDraftStore.ts): 편집을 시작하는 상태, 초안을 통째로 바꾸기, 저장할 묶음 만들기(바꿀 전술, 주 전술), 세이브가 바뀌면 버리기.
 */
import { describe, expect, it, vi } from 'vitest'
import { FM26_CATALOG } from '@shared/catalogFm26'
import { TACTICS_PER_SAVE } from '@shared/limits'
import { presetTactic, validateTacticSet, type TacticSet } from '@shared/tacticModel'
import { createDraftStore, newSession, replaceDraft, sessionCheck, sessionSaveSet } from '../src/renderer/src/lib/tacticDraftStore'
import { chooseRole, draftFromCopy, draftFromTactic, isDirty, undo } from '../src/renderer/src/lib/tacticEdit'

const SAVE = 'C:\\saves\\가온 시티 2025.fm'
const tacticOf = (preset: string, id: string) => presetTactic(preset, FM26_CATALOG, id)
const setOf = (...ids: string[]): TacticSet => ({ catalog: 'fm26', tactics: ids.map((id, at) => tacticOf(['4-2-3-1', '4-3-3', '4-4-2'][at % 3], id)), mainId: ids[0] })
/** 그 자리의 공 소유 시 역할을 목록의 다른 역할로 바꾼 초안 */
const edited = (draft: ReturnType<typeof draftFromTactic>, index = 7) => {
  const slot = draft.tactic.slots[index]
  const other = FM26_CATALOG.roles.find((role) => role.phase === 'ip' && role.id !== slot.ip.roleId && FM26_CATALOG.choicesAt('DC', 'ip', 'DC.pair').some((choice) => choice.roleId === role.id))!
  return chooseRole(draft, FM26_CATALOG, 'ip', index, other.id).draft
}

describe('newSession: 편집을 시작하는 상태', () => {
  it('저장된 전술을 고칠 때는 바꿀 전술이 없고 주 전술을 건드리지 않는다', () => {
    const set = setOf('a', 'b')
    const session = newSession(draftFromTactic(set.tactics[1]), SAVE, set)
    expect(session).toMatchObject({ savePath: SAVE, phase: 'ip', selected: null, replaceId: null, makeMain: false, notice: null, imported: null })
  })

  it('새 전술은 저장하면 주 전술로 쓰고, 묶음에 자리가 있으면 바꿀 전술이 없다', () => {
    const set = setOf('a', 'b')
    const session = newSession(draftFromCopy(set.tactics[0], 'new'), SAVE, set)
    expect(session.makeMain).toBe(true)
    expect(session.replaceId).toBeNull()
  })

  it('묶음이 꽉 찼으면 주 전술이 아닌 첫 전술을 바꿀 전술로 잡아 둔다', () => {
    const set = setOf('a', 'b', 'c')
    expect(set.tactics).toHaveLength(TACTICS_PER_SAVE)
    expect(newSession(draftFromCopy(set.tactics[0], 'new'), SAVE, set).replaceId).toBe('b')
    expect(newSession(draftFromCopy(set.tactics[0], 'new'), SAVE, { ...set, mainId: 'b' }).replaceId).toBe('a')
    // 저장된 전술을 고칠 때는 꽉 차 있어도 바꿀 전술이 없다
    expect(newSession(draftFromTactic(set.tactics[2]), SAVE, set).replaceId).toBeNull()
  })
})

describe('replaceDraft: 초안을 통째로 바꾸기', () => {
  it('번호는 그대로이고, 되돌리면 이전 전술로 돌아간다', () => {
    const draft = draftFromTactic(tacticOf('4-2-3-1', 'mine'))
    const next = replaceDraft(draft, tacticOf('4-4-2', 'other'))
    expect(next.tactic.id).toBe('mine')
    expect(next.tactic.preset).toBe('4-4-2')
    expect(isDirty(next)).toBe(true)
    expect(undo(next).tactic).toEqual(draft.tactic)
  })
})

describe('sessionSaveSet: 저장할 묶음', () => {
  it('저장된 전술을 고쳐 저장하면 그 전술만 바뀌고 주 전술은 그대로다', () => {
    const set = setOf('a', 'b')
    const session = newSession(edited(draftFromTactic(set.tactics[1])), SAVE, set)
    const saved = sessionSaveSet(session, FM26_CATALOG, set)!
    expect(saved.set.mainId).toBe('a')
    expect(saved.set.tactics.map((tactic) => tactic.id)).toEqual(['a', 'b'])
    expect(saved.set.tactics[0]).toBe(set.tactics[0])
    expect(saved.tactic.source).toBe('user')
    expect(validateTacticSet(saved.set, FM26_CATALOG)).toEqual([])
  })

  it('새 전술은 더해지고 주 전술이 된다', () => {
    const set = setOf('a', 'b')
    const session = newSession(draftFromCopy(set.tactics[0], 'new', '새 전술'), SAVE, set)
    const saved = sessionSaveSet(session, FM26_CATALOG, set)!
    expect(saved.set.tactics.map((tactic) => tactic.id)).toEqual(['a', 'b', 'new'])
    expect(saved.set.mainId).toBe('new')
    // 주 전술로 쓰지 않기로 하면 주 전술은 그대로다
    expect(sessionSaveSet({ ...session, makeMain: false }, FM26_CATALOG, set)!.set.mainId).toBe('a')
  })

  it('꽉 찬 묶음에서는 바꿀 전술을 빼고 넣는다. 그 전술이 주 전술이었으면 새 전술이 주 전술을 잇는다', () => {
    const set = setOf('a', 'b', 'c')
    const session = newSession(draftFromCopy(set.tactics[0], 'new'), SAVE, set)
    // 바꿀 전술을 고르기 전(없음)에는 저장할 수 없다
    expect(sessionCheck({ ...session, replaceId: null }, FM26_CATALOG, set).canSave).toBe(false)
    expect(sessionSaveSet({ ...session, replaceId: null }, FM26_CATALOG, set)).toBeNull()
    const saved = sessionSaveSet({ ...session, makeMain: false }, FM26_CATALOG, set)!
    expect(saved.set.tactics.map((tactic) => tactic.id)).toEqual(['a', 'c', 'new'])
    expect(saved.set.mainId).toBe('a')
    const replacedMain = sessionSaveSet({ ...session, makeMain: false, replaceId: 'a' }, FM26_CATALOG, set)!
    expect(replacedMain.set.tactics.map((tactic) => tactic.id)).toEqual(['b', 'c', 'new'])
    expect(replacedMain.set.mainId).toBe('new')
  })
})

describe('저장소', () => {
  it('열고, 고치고, 닫을 때마다 알린다. 편집 중이 아니면 고쳐도 아무 일이 없다', () => {
    const store = createDraftStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.patch({ phase: 'oop' })
    expect(listener).not.toHaveBeenCalled()
    const set = setOf('a')
    store.open(newSession(draftFromTactic(set.tactics[0]), SAVE, set))
    store.patch({ phase: 'oop', selected: 3 })
    expect(store.get()).toMatchObject({ phase: 'oop', selected: 3 })
    store.close()
    expect(store.get()).toBeNull()
    expect(listener).toHaveBeenCalledTimes(3)
    store.close()
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it('다른 세이브를 적용하면 초안을 버리고, 같은 세이브나 빈 경로(읽는 중)에서는 그대로 둔다', () => {
    const store = createDraftStore()
    const set = setOf('a')
    store.open(newSession(draftFromTactic(set.tactics[0]), SAVE, set))
    store.scope('')
    store.scope(SAVE)
    expect(store.get()).not.toBeNull()
    store.scope('C:\\saves\\다른 세이브.fm')
    expect(store.get()).toBeNull()
  })
})
