/**
 * 전술 편집기의 초안 상태와 동작(A-02, A-03, 2단계 U9의 순수 부분)의 시험.
 * 실제 FM26 카탈로그(자료 89역할, 칸 종류 목록)와 프리셋 5개로 본다. 전술 이름은 모두 지어낸 것이다.
 * 점수 계산은 건드리지 않는다(이 모듈은 전술 자료만 고친다).
 */
import { describe, expect, it } from 'vitest'
import { createFm26Catalog, FM26_CATALOG, type Fm26Data } from '../src/shared/catalogFm26'
import raw from '../src/shared/data/fm26-roles.json'
import { TACTIC_NAME_MAX, TACTICS_PER_SAVE } from '../src/shared/limits'
import { migrateSettings } from '../src/shared/migration'
import { LEGACY_CATALOG, withCustomRoles, type CustomRole } from '../src/shared/roleCatalog'
import {
  canonicalOrder,
  cellPosition,
  currentSet,
  legacyTactic,
  presetTactic,
  PRESET_IDS,
  removeTactic,
  slotKindOf,
  validateTactic,
  validateTacticSet,
  type Cell,
  type Lane,
  type Line,
  type Tactic,
  type TacticSet
} from '../src/shared/tacticModel'
import type { Settings } from '../src/shared/types'
import {
  canUndo,
  checkDraft,
  chooseRole,
  draftFromCopy,
  draftFromPreset,
  draftFromTactic,
  finalTactic,
  freeCells,
  isDirty,
  isKeeperSlot,
  lineupOf,
  moveSlot,
  roleOptions,
  saveDraft,
  setName,
  setShare,
  SHARE_STEP,
  swapSlots,
  undo,
  UNDO_LIMIT,
  uniqueTacticId,
  type EditResult,
  type TacticDraft
} from '../src/renderer/src/lib/tacticEdit'

const catalog = FM26_CATALOG
const PHASES = ['ip', 'oop'] as const
/** 올바른 전술의 선수 구성: 자리 11 = 골키퍼 1 + 필드 10(두 국면 모두) */
const FULL = { slots: 11, ip: { keepers: 1, outfield: 10 }, oop: { keepers: 1, outfield: 10 } }

const cell = (line: Line, lane: Lane): Cell => ({ line, lane })
const text = (found: Cell): string => `${found.line}/${found.lane}`

/** 깊게 얼린다: 고치는 함수가 입력을 바꾸면 TypeError로 걸린다 */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

/** 전술을 복사해 고친다(시험용) */
function mutated(tactic: Tactic, edit: (copy: Tactic) => void): Tactic {
  const copy = structuredClone(tactic)
  edit(copy)
  return copy
}

const start = (presetId = '4-2-3-1', id = 'user:t1'): TacticDraft => draftFromPreset(presetId, catalog, id)

/** 받아들여진 동작: 까닭 없이 바뀌었고, 바뀐 초안을 돌려준다 */
function accepted(result: EditResult): TacticDraft {
  expect(result.reason).toBeUndefined()
  expect(result.changed).toBe(true)
  expect(result.draft.history.length).toBeGreaterThan(0)
  return result.draft
}

/** 거절된 동작: 받은 초안 그대로(같은 객체)이고 까닭이 있다 */
function expectRefused(result: EditResult, before: TacticDraft, reason?: string | RegExp): void {
  expect(result.changed).toBe(false)
  expect(result.draft).toBe(before)
  expect(result.adjustments).toEqual([])
  if (reason instanceof RegExp) expect(result.reason).toMatch(reason)
  else if (reason !== undefined) expect(result.reason).toContain(reason)
  else expect(result.reason).toBeTruthy()
}

/** 바뀐 것이 없는 동작: 받은 초안 그대로이고 까닭도 없다 */
function expectUnchanged(result: EditResult, before: TacticDraft): void {
  expect(result.changed).toBe(false)
  expect(result.draft).toBe(before)
  expect(result.reason).toBeUndefined()
  expect(result.adjustments).toEqual([])
}

const setOf = (ids: string[], presets: string[] = PRESET_IDS.slice(), mainId?: string): TacticSet => ({
  catalog: 'fm26',
  tactics: ids.map((id, at) => presetTactic(presets[at % presets.length], catalog, id)),
  mainId: mainId ?? ids[0]
})

const settingsOf = (patch: Partial<Settings> = {}): Settings => ({
  saveDir: 'C:\\세이브',
  activeSave: '',
  saveTeams: {},
  density: 'compact',
  theme: 'blue',
  formation: '4-2-3-1',
  slotRoles: {},
  roleWeights: {},
  talkModel: 'claude-sonnet-5-5',
  talkEffort: 'medium',
  talkStats: { requests: 0, inputTokens: 0, outputTokens: 0 },
  matchPairs: [],
  keepRunning: true,
  backupEnabled: true,
  backupKeep: 3,
  ...patch
})

/** 시험용 난수(같은 씨앗이면 같은 수열) */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('초안 시작: 프리셋, 저장된 전술 그대로, 복사', () => {
  it('프리셋에서 시작하면 presetTactic 그대로이고, 아직 고치지 않았으며 되돌릴 것도 없다. 5개 모두 저장할 수 있는 모습이다', () => {
    for (const id of PRESET_IDS) {
      const draft = draftFromPreset(id, catalog, 'user:p1')
      expect(draft.tactic, id).toEqual(presetTactic(id, catalog, 'user:p1'))
      expect(draft.tactic.source).toBe('preset')
      expect(draft.initial).toBe(draft.tactic)
      expect(draft.history).toEqual([])
      expect(isDirty(draft)).toBe(false)
      expect(canUndo(draft)).toBe(false)
      expect(checkDraft(draft, catalog)).toMatchObject({ canSave: true, blocking: [], notes: [], lineup: FULL, mode: null })
    }
    // 모르는 프리셋은 presetTactic처럼 맨 앞(4-2-3-1)이다
    expect(draftFromPreset('없는 프리셋', catalog, 'x').tactic.preset).toBe('4-2-3-1')
  })

  it('저장된 전술을 번호 그대로 열면 복사본을 고치고, 원래 전술(얼린 것)은 그대로다', () => {
    const saved = deepFreeze({ ...presetTactic('4-4-2', catalog, 'a'), name: '촘촘한 수비', sharePct: 40, source: 'user' as const })
    const draft = draftFromTactic(saved)
    expect(draft.tactic).toEqual(saved)
    expect(draft.tactic).not.toBe(saved)
    expect(draft.tactic.slots).not.toBe(saved.slots)
    expect(draft.tactic.slots[0].ip.cell).not.toBe(saved.slots[0].ip.cell)
    expect(isDirty(draft)).toBe(false)
    const edited = accepted(moveSlot(accepted(setShare(draft, 70)), catalog, 'ip', 2, cell('AM', 'C')))
    expect(edited.tactic.slots[2].ip.cell).toEqual(cell('AM', 'C'))
    expect(edited.tactic.id).toBe('a')
    expect(saved.sharePct).toBe(40)
    expect(saved.slots[2].ip.cell).toEqual(cell('M', 'L'))
  })

  it('복사는 새 번호와 이름("<이름> 복사")으로 시작하고, 출처와 시작 프리셋은 그대로이며, 원래 전술과 객체를 나눠 쓰지 않는다', () => {
    const saved = deepFreeze({ ...presetTactic('3-5-2', catalog, 'a'), name: '촘촘한 수비', sharePct: 40, source: 'user' as const })
    const copy = draftFromCopy(saved, 'user:b')
    expect(copy.tactic).toMatchObject({ id: 'user:b', name: '촘촘한 수비 복사', preset: '3-5-2', sharePct: 40, source: 'user', catalog: 'fm26' })
    expect(copy.tactic.slots).toEqual(saved.slots)
    expect(copy.tactic.slots[0]).not.toBe(saved.slots[0])
    expect(isDirty(copy)).toBe(false)
    expect(checkDraft(copy, catalog).canSave).toBe(true)
    // 이름을 주면 그것을(앞뒤 공백을 떼고)
    expect(draftFromCopy(saved, 'user:c', '  역습 전술  ').tactic.name).toBe('역습 전술')
    // 이름이 비어 있으면 "<이름> 복사"로 돌아간다
    expect(draftFromCopy(saved, 'user:c', '   ').tactic.name).toBe('촘촘한 수비 복사')
    // 이름이 길면 이름을 줄여서 "복사"가 남게 하고, 복사 이름도 한도 안이다
    const long = { ...saved, name: '가'.repeat(TACTIC_NAME_MAX) }
    const copied = draftFromCopy(long, 'user:d').tactic.name
    expect(Array.from(copied)).toHaveLength(TACTIC_NAME_MAX)
    expect(copied.endsWith(' 복사')).toBe(true)
    expect(validateTactic(draftFromCopy(long, 'user:d').tactic, catalog)).toEqual([])
    expect(Array.from(draftFromCopy(saved, 'user:e', '나'.repeat(TACTIC_NAME_MAX + 9)).tactic.name)).toHaveLength(TACTIC_NAME_MAX)
    expect(draftFromCopy({ ...saved, name: '' }, 'user:f').tactic.name).toBe('복사')
    // 복사를 고쳐도 원래 전술은 그대로
    accepted(setShare(copy, 95))
    expect(saved.sharePct).toBe(40)
  })

  it('초안은 순수한 자료라서 JSON으로 쓰고 읽어도 같고, 읽은 것으로 이어서 고치고 저장할 수 있다(화면이 사라져도 남겨 둘 수 있다)', () => {
    let draft = start('4-3-3')
    draft = accepted(moveSlot(draft, catalog, 'oop', 1, cell('M', 'L')))
    draft = accepted(setShare(draft, 35))
    const revived = JSON.parse(JSON.stringify(draft)) as TacticDraft
    expect(revived).toEqual(draft)
    expect(isDirty(revived)).toBe(true)
    expect(revived.history).toHaveLength(2)
    const more = accepted(setName(revived, '낮은 블록'))
    expect(undo(undo(undo(more))).tactic).toEqual(draft.initial)
    expect(saveDraft(more, catalog, setOf(['a'])).ok).toBe(true)
  })

  it('uniqueTacticId: user:<stamp>, 이미 있으면 -2, -3을 붙인다(시계도 난수도 쓰지 않는다)', () => {
    const set: TacticSet = { catalog: 'fm26', tactics: [presetTactic('4-4-2', catalog, 'user:k1'), presetTactic('4-4-2', catalog, 'user:k1-2'), presetTactic('4-4-2', catalog, 'x')], mainId: 'x' }
    expect(uniqueTacticId(set, 'k0')).toBe('user:k0')
    expect(uniqueTacticId(set, 123)).toBe('user:123')
    expect(uniqueTacticId(set, 'k1')).toBe('user:k1-3')
    expect(uniqueTacticId(set, 'k1')).toBe(uniqueTacticId(set, 'k1'))
  })
})

describe('칸 옮기기: 한 국면만 바뀌고 다른 국면은 그대로다', () => {
  it('공 미소유 시에 옮기면 공 소유 시는 모든 자리가 그대로이고, 옮긴 자리 말고는 공 미소유 시도 그대로다', () => {
    const before = start('4-2-3-1')
    const target = cell('M', 'L')
    const result = moveSlot(before, catalog, 'oop', 1, target)
    const after = accepted(result)
    // 받은 칸 객체를 초안에 그대로 넣지 않는다(부른 쪽이 그 객체를 고쳐도 초안이 바뀌지 않게)
    expect(after.tactic.slots[1].oop.cell).not.toBe(target)
    target.lane = 'R'
    expect(after.tactic.slots[1].oop.cell).toEqual(cell('M', 'L'))
    expect(after.tactic.slots).toHaveLength(11)
    expect(after.tactic.slots.map((slot) => slot.ip)).toEqual(before.tactic.slots.map((slot) => slot.ip))
    after.tactic.slots.forEach((slot, index) => {
      if (index !== 1) expect(slot.oop, `자리 ${index}`).toEqual(before.tactic.slots[index].oop)
    })
    expect(after.tactic.slots[1].oop.cell).toEqual(cell('M', 'L'))
    // 새 칸(왼쪽 미드)에서 고를 수 없는 역할(윙어)은 그 칸의 기본 역할로 바뀌고 알린다
    expect(result.draft.tactic.slots[1].oop.roleId).toBe(catalog.defaultRole('ML', 'oop', 'ML'))
    expect(result.adjustments).toHaveLength(1)
    expect(result.adjustments[0]).toContain('2번째 자리의 공 미소유 시 역할 윙어는 새 칸에서 고를 수 없어 와이드 미드필더로 바꿨습니다.')
    expect(validateTactic(after.tactic, catalog)).toEqual([])
    // 자리 순서(번호)는 고치는 동안 그대로다
    expect(after.tactic.slots.map((slot) => slot.ip.cell)).toEqual(before.tactic.slots.map((slot) => slot.ip.cell))
  })

  it('공 소유 시에 옮기면 공 미소유 시는 모든 자리가 그대로이다', () => {
    const before = start('4-3-3')
    const after = accepted(moveSlot(before, catalog, 'ip', 3, cell('AM', 'C')))
    expect(after.tactic.slots[3].ip.cell).toEqual(cell('AM', 'C'))
    expect(after.tactic.slots.map((slot) => slot.oop)).toEqual(before.tactic.slots.map((slot) => slot.oop))
    after.tactic.slots.forEach((slot, index) => {
      if (index !== 3) expect(slot.ip.cell, `자리 ${index}`).toEqual(before.tactic.slots[index].ip.cell)
    })
    // 두 국면의 칸이 달라졌다
    expect(after.tactic.slots[3].ip.cell).not.toEqual(after.tactic.slots[3].oop.cell)
    expect(validateTactic(after.tactic, catalog)).toEqual([])
  })

  it('칸 종류가 그대로면 역할도 그대로이고, 새 칸 종류의 목록에도 있는 역할은 칸 종류가 바뀌어도 그대로다', () => {
    // 4-2-3-1의 최전방 하나가 칸만 옮긴다: ST.single → ST.single
    const picked = accepted(chooseRole(start('4-2-3-1'), catalog, 'ip', 0, 'ip.Poacher'))
    const moved = moveSlot(picked, catalog, 'ip', 0, cell('ST', 'CL'))
    expect(moved.changed).toBe(true)
    expect(moved.adjustments).toEqual([])
    expect(moved.draft.tactic.slots[0].ip.roleId).toBe('ip.Poacher')
    // 4-3-3의 중앙 미드(MC.pair)의 공격형 미드필더가 공격형 미드 칸(AMC.single)으로 가도 그 칸의 목록에 있다
    const attacking = accepted(chooseRole(start('4-3-3'), catalog, 'ip', 3, 'ip.AttackingMidfielder'))
    const up = moveSlot(attacking, catalog, 'ip', 3, cell('AM', 'C'))
    expect(up.changed).toBe(true)
    expect(up.adjustments).toEqual([])
    expect(up.draft.tactic.slots[3].ip.roleId).toBe('ip.AttackingMidfielder')
    expect(slotKindOf(up.draft.tactic, 3, 'ip')).toBe('AMC.single')
  })

  it('같은 줄의 가운데 칸 수가 달라져 칸 종류가 바뀐 이웃 자리도 새 목록에 맞춘다(가운데 수비 셋 → 둘)', () => {
    const before = start('3-5-2')
    expect([7, 8, 9].map((index) => slotKindOf(before.tactic, index, 'ip'))).toEqual(['DC.trio.side', 'DC.trio.centre', 'DC.trio.side'])
    // 바깥 가운데 수비에 와이드 센터백(DC.trio.side의 목록에만 있다)을 놓고 한가운데 수비를 공격형 미드 칸으로 보낸다
    const wide = accepted(chooseRole(before, catalog, 'ip', 7, 'ip.WideCentreBack'))
    expect(validateTactic(wide.tactic, catalog)).toEqual([])
    const result = moveSlot(wide, catalog, 'ip', 8, cell('AM', 'C'))
    const after = accepted(result)
    expect([7, 9].map((index) => slotKindOf(after.tactic, index, 'ip'))).toEqual(['DC.pair', 'DC.pair'])
    // 와이드 센터백은 DC.pair의 목록에 없어 센터백이 되고, 한가운데 수비였던 자리는 새 칸(AMC.single)의 기본 역할이 된다
    expect(after.tactic.slots[7].ip.roleId).toBe('ip.CentralDefender')
    expect(after.tactic.slots[8].ip.roleId).toBe('ip.AttackingMidfielder')
    expect(after.tactic.slots[9].ip.roleId).toBe('ip.CentralDefender')
    expect(result.adjustments).toHaveLength(2)
    // 칸을 옮기지 않은 이웃 자리(8번째)는 "새 칸"이 아니라 같은 줄의 자리 수가 바뀐 탓이라고 알린다
    expect(result.adjustments[0]).toBe('같은 줄의 가운데 자리 수가 바뀌어 8번째 자리의 공 소유 시 역할 와이드 센터백은 이 칸에서 고를 수 없게 되어 센터백으로 바꿨습니다.')
    expect(after.tactic.slots[7].ip.cell).toEqual(before.tactic.slots[7].ip.cell)
    // 칸을 옮긴 자리(9번째)는 새 칸에서 고를 수 없다고 알린다
    expect(result.adjustments[1]).toBe('9번째 자리의 공 소유 시 역할 센터백은 새 칸에서 고를 수 없어 공격형 미드필더로 바꿨습니다.')
    expect(validateTactic(after.tactic, catalog)).toEqual([])
    // 공 미소유 시는 그대로(그 국면의 칸 수는 변하지 않았다)
    expect(after.tactic.slots.map((slot) => slot.oop)).toEqual(before.tactic.slots.map((slot) => slot.oop))
  })

  it('이웃 자리 알림은 줄에 들어가는 쪽에서도 같다(가운데 수비 둘 → 셋): 옮기지 않은 자리는 같은 줄 탓, 옮긴 자리는 새 칸 탓으로 알린다', () => {
    const before = start('4-2-3-1')
    expect([7, 8].map((index) => slotKindOf(before.tactic, index, 'ip'))).toEqual(['DC.pair', 'DC.pair'])
    // 전진형 센터백(DC.pair의 목록에만 있다)을 8번째에 놓고, 최전방 하나를 수비 줄 한가운데로 보낸다
    const libero = accepted(chooseRole(before, catalog, 'ip', 7, 'ip.Libero'))
    const result = moveSlot(libero, catalog, 'ip', 0, cell('D', 'C'))
    const after = accepted(result)
    expect([7, 0, 8].map((index) => slotKindOf(after.tactic, index, 'ip'))).toEqual(['DC.trio.side', 'DC.trio.centre', 'DC.trio.side'])
    expect(after.tactic.slots[7].ip.roleId).toBe(catalog.defaultRole('DC', 'ip', 'DC.trio.side'))
    expect(after.tactic.slots[7].ip.cell).toEqual(before.tactic.slots[7].ip.cell)
    expect(result.adjustments).toEqual([
      '1번째 자리의 공 소유 시 역할 센터 포워드는 새 칸에서 고를 수 없어 센터백으로 바꿨습니다.',
      '같은 줄의 가운데 자리 수가 바뀌어 8번째 자리의 공 소유 시 역할 전진형 센터백은 이 칸에서 고를 수 없게 되어 센터백으로 바꿨습니다.'
    ])
    expect(validateTactic(after.tactic, catalog)).toEqual([])
  })

  it('거절: 다른 자리가 있는 칸, 골키퍼 자리, 골키퍼 칸, 없는 칸, 없는 자리·국면. 거절하면 초안은 그대로(같은 객체)이다', () => {
    const draft = start('4-2-3-1')
    expectRefused(moveSlot(draft, catalog, 'ip', 0, cell('AM', 'C')), draft, '이미 다른 자리가 있는 칸')
    expectRefused(moveSlot(draft, catalog, 'oop', 4, cell('DM', 'CR')), draft, '이미 다른 자리가 있는 칸')
    // 골키퍼는 어디로도 옮길 수 없고, 다른 자리는 골키퍼 칸에 들어갈 수 없다
    expectRefused(moveSlot(draft, catalog, 'ip', 10, cell('D', 'C')), draft, '골키퍼는 골키퍼 칸에서 옮길 수 없습니다')
    expectRefused(moveSlot(draft, catalog, 'oop', 10, cell('M', 'C')), draft, '골키퍼는 골키퍼 칸에서 옮길 수 없습니다')
    expectRefused(moveSlot(draft, catalog, 'ip', 0, cell('GK', 'C')), draft, '골키퍼 칸에는 골키퍼만')
    // 없는 칸(최전방 줄에는 L·R 칸이 없다, 줄이나 칸 이름이 틀림, 칸이 아님)
    for (const nowhere of [cell('ST', 'L'), cell('ST', 'R'), cell('GK', 'L'), cell('X' as Line, 'C'), cell('M', 'X' as Lane), undefined as never, null as never]) {
      expectRefused(moveSlot(draft, catalog, 'ip', 0, nowhere), draft, '그런 칸은 없습니다')
    }
    // 없는 자리, 이상한 국면
    for (const index of [-1, 11, 1.5, Number.NaN, '3' as never]) expectRefused(moveSlot(draft, catalog, 'ip', index, cell('M', 'C')), draft, '없는 자리입니다')
    expectRefused(moveSlot(draft, catalog, 'both' as never, 0, cell('M', 'C')), draft, '없는 자리입니다')
    // 자기 칸으로 옮기는 것은 거절이 아니라 바뀌는 것이 없는 동작이다
    expectUnchanged(moveSlot(draft, catalog, 'ip', 0, cell('ST', 'C')), draft)
    expectUnchanged(moveSlot(draft, catalog, 'ip', 10, cell('GK', 'C')), draft)
  })

  it('freeCells: 올바른 칸 가운데 골키퍼 칸과 다른 자리가 있는 칸을 뺀 빈 칸, 위 → 아래·왼쪽 → 오른쪽', () => {
    const draft = start('4-2-3-1')
    const free = freeCells(draft.tactic, 'ip').map(text)
    expect(free).toEqual(['ST/CL', 'ST/CR', 'AM/CL', 'AM/CR', 'M/L', 'M/CL', 'M/C', 'M/CR', 'M/R', 'DM/L', 'DM/C', 'DM/R', 'D/C'])
    for (const found of freeCells(draft.tactic, 'oop')) expect(cellPosition(found)).not.toBeNull()
    expect(freeCells(draft.tactic, 'both' as never)).toEqual([])
    // 옮기면 빈 칸이 바뀐다: 떠난 칸이 비고 들어간 칸이 찬다
    const moved = accepted(moveSlot(draft, catalog, 'ip', 0, cell('M', 'C')))
    expect(freeCells(moved.tactic, 'ip').map(text)).toContain('ST/C')
    expect(freeCells(moved.tactic, 'ip').map(text)).not.toContain('M/C')
    // 공 미소유 시의 빈 칸은 그대로다
    expect(freeCells(moved.tactic, 'oop')).toEqual(freeCells(draft.tactic, 'oop'))
    // 11자리가 차 있으므로 24칸 가운데 빈 칸은 13개다(골키퍼 칸은 찼고 빈 칸으로 세지 않는다)
    expect(freeCells(draft.tactic, 'ip')).toHaveLength(13)
    expect(isKeeperSlot(draft.tactic, 'ip', 10)).toBe(true)
    expect(isKeeperSlot(draft.tactic, 'oop', 10)).toBe(true)
    expect(isKeeperSlot(draft.tactic, 'ip', 0)).toBe(false)
    expect(isKeeperSlot(draft.tactic, 'ip', 99)).toBe(false)
  })
})

describe('자리 바꾸기: 두 자리가 한 국면의 칸을 맞바꾼다', () => {
  it('칸만 맞바꾸고 역할은 각자 가지고 간다. 새 칸에서 고를 수 없는 역할은 기본 역할이 되고 알린다. 다른 국면은 그대로다', () => {
    const before = start('4-2-3-1')
    // 공 소유 시에 좌우 공격수가 서로 칸을 바꿔도 역할은 둘 다 그 칸에서 고를 수 있어 그대로다
    const sides = swapSlots(before, catalog, 'ip', 1, 3)
    const swapped = accepted(sides)
    expect(sides.adjustments).toEqual([])
    expect(swapped.tactic.slots[1].ip).toEqual({ cell: cell('AM', 'R'), roleId: before.tactic.slots[1].ip.roleId })
    expect(swapped.tactic.slots[3].ip).toEqual({ cell: cell('AM', 'L'), roleId: before.tactic.slots[3].ip.roleId })
    expect(swapped.tactic.slots.map((slot) => slot.oop)).toEqual(before.tactic.slots.map((slot) => slot.oop))
    expect(validateTactic(swapped.tactic, catalog)).toEqual([])
    // 공 미소유 시에 왼쪽 공격수와 수비형 미드 하나가 칸을 바꾸면 둘 다 새 칸의 기본 역할로 바뀐다
    const result = swapSlots(before, catalog, 'oop', 1, 4)
    const mixed = accepted(result)
    expect(mixed.tactic.slots[1].oop).toEqual({ cell: cell('DM', 'CL'), roleId: catalog.defaultRole('DM', 'oop', 'DM.pair') })
    expect(mixed.tactic.slots[4].oop).toEqual({ cell: cell('AM', 'L'), roleId: catalog.defaultRole('AML', 'oop', 'AML') })
    expect(result.adjustments).toHaveLength(2)
    expect(mixed.tactic.slots.map((slot) => slot.ip)).toEqual(before.tactic.slots.map((slot) => slot.ip))
    expect(validateTactic(mixed.tactic, catalog)).toEqual([])
    // 되돌리기 한 번이면 바꾸기 전이다
    expect(undo(mixed).tactic).toBe(before.tactic)
  })

  it('거절: 골키퍼 자리가 끼어 있음, 칸이 올바르지 않은 자리, 없는 자리. 같은 자리끼리나 같은 칸끼리는 바뀌는 것이 없다', () => {
    const draft = start('4-2-3-1')
    expectRefused(swapSlots(draft, catalog, 'ip', 10, 0), draft, '골키퍼는 다른 자리와 바꿀 수 없습니다')
    expectRefused(swapSlots(draft, catalog, 'oop', 3, 10), draft, '골키퍼는 다른 자리와 바꿀 수 없습니다')
    expectRefused(swapSlots(draft, catalog, 'ip', 0, 11), draft, '없는 자리입니다')
    expectRefused(swapSlots(draft, catalog, 'ip', -1, 2), draft, '없는 자리입니다')
    expectRefused(swapSlots(draft, catalog, 'x' as never, 0, 2), draft, '없는 자리입니다')
    expectUnchanged(swapSlots(draft, catalog, 'ip', 2, 2), draft)
    expectUnchanged(swapSlots(draft, catalog, 'oop', 10, 10), draft) // 골키퍼를 자기 자신과 바꾸는 것도 바뀌는 것이 없다
    const broken = draftFromTactic(mutated(draft.tactic, (copy) => (copy.slots[0].ip.cell = cell('ST', 'L'))))
    expectRefused(swapSlots(broken, catalog, 'ip', 0, 1), broken, '칸이 올바르지 않은 자리')
    // 같은 칸을 쓰는 두 자리(겹침)를 바꿔도 바뀌는 것이 없다
    const overlapping = draftFromTactic(mutated(draft.tactic, (copy) => (copy.slots[1].ip.cell = cell('ST', 'C'))))
    expectUnchanged(swapSlots(overlapping, catalog, 'ip', 0, 1), overlapping)
  })
})

describe('역할 고르기: 그 칸 종류·국면의 목록에서만', () => {
  it('모든 프리셋의 모든 자리·국면에서 목록은 카탈로그의 그 칸 종류·국면 목록 그대로이고, 국면과 포지션이 맞다', () => {
    let checked = 0
    for (const id of PRESET_IDS) {
      const tactic = presetTactic(id, catalog, 'p')
      tactic.slots.forEach((slot, index) => {
        for (const phase of PHASES) {
          const position = cellPosition(slot[phase].cell)!
          const where = `${id} 자리 ${index} ${phase}`
          const options = roleOptions(tactic, catalog, phase, index)
          expect(options.map((option) => option.roleId), where).toEqual(catalog.choicesAt(position, phase, slotKindOf(tactic, index, phase)).map((choice) => choice.roleId))
          expect(options.length, where).toBeGreaterThan(0)
          for (const option of options) {
            const role = catalog.role(option.roleId)!
            expect(role.phase, where).toBe(phase)
            expect(option.roleId.startsWith(`${phase}.`), where).toBe(true)
            expect(role.positions, where).toContain(position)
            // 골키퍼 칸에는 골키퍼 역할만, 필드 칸에는 필드 역할만
            expect(role.goalkeeper, where).toBe(position === 'GK')
            expect(option.label, where).toBe(role.label)
          }
          // 지금 역할이 목록에 하나 있고 current로 표시된다
          expect(options.filter((option) => option.current).map((option) => option.roleId), where).toEqual([slot[phase].roleId])
          checked++
        }
      })
    }
    expect(checked).toBe(PRESET_IDS.length * 11 * 2)
  })

  it('칸 종류마다 목록이 다르다: 가운데 수비 둘(DC.pair)에는 전진형 센터백이 있고 와이드 센터백이 없으며, 가운데 수비 셋의 바깥(DC.trio.side)은 반대다', () => {
    const pair = roleOptions(presetTactic('4-2-3-1', catalog), catalog, 'ip', 7).map((option) => option.roleId)
    expect(pair).toContain('ip.Libero')
    expect(pair).not.toContain('ip.WideCentreBack')
    const trio = roleOptions(presetTactic('3-5-2', catalog), catalog, 'ip', 7).map((option) => option.roleId)
    expect(trio).toContain('ip.WideCentreBack')
    expect(trio).not.toContain('ip.Libero')
    // 공 미소유 시 목록에는 공 소유 시 역할이 없다
    const oop = roleOptions(presetTactic('4-2-3-1', catalog), catalog, 'oop', 7).map((option) => option.roleId)
    expect(oop.every((roleId) => roleId.startsWith('oop.'))).toBe(true)
    // 골키퍼 칸은 골키퍼 역할 셋뿐
    expect(roleOptions(presetTactic('4-2-3-1', catalog), catalog, 'ip', 10).map((option) => option.roleId)).toEqual(['ip.Goalkeeper', 'ip.BallPlayingGoalkeeper', 'ip.NoNonsenseGoalkeeper'])
  })

  it('칸을 옮겨 칸 종류가 바뀌면 목록도 새 칸 종류의 것이다', () => {
    const before = start('4-4-2')
    expect(slotKindOf(before.tactic, 3, 'ip')).toBe('MC.pair')
    // 중앙 미드 둘 가운데 하나가 빠지면 남은 하나는 MC.single이 된다
    const after = accepted(moveSlot(before, catalog, 'ip', 4, cell('AM', 'C')))
    expect(slotKindOf(after.tactic, 3, 'ip')).toBe('MC.single')
    expect(roleOptions(after.tactic, catalog, 'ip', 3).map((option) => option.roleId)).toEqual(catalog.choicesAt('MC', 'ip', 'MC.single').map((choice) => choice.roleId))
    expect(roleOptions(after.tactic, catalog, 'ip', 4).map((option) => option.roleId)).toEqual(catalog.choicesAt('AMC', 'ip', 'AMC.single').map((choice) => choice.roleId))
    // 올바르지 않은 칸이나 없는 자리는 빈 목록이다
    expect(roleOptions(after.tactic, catalog, 'ip', 99)).toEqual([])
    expect(roleOptions(mutated(after.tactic, (copy) => (copy.slots[0].ip.cell = cell('ST', 'L'))), catalog, 'ip', 0)).toEqual([])
  })

  it('근거가 game이 아닌 역할은 "확인 전"으로 표시한다(카탈로그의 근거를 그대로 싣는다). 옛 14역할(app)과 사용자 역할(user)은 확인 전이 아니다', () => {
    const pair = roleOptions(presetTactic('4-2-3-1', catalog), catalog, 'ip', 7)
    expect(pair.every((option) => option.evidence === 'game' && !option.unconfirmed)).toBe(true)
    const trio = roleOptions(presetTactic('3-5-2', catalog), catalog, 'ip', 7)
    expect(trio.every((option) => option.evidence === 'inferred' && option.unconfirmed)).toBe(true)
    // 이름으로 짠 초안(unknown)도 확인 전이다
    const data = raw as unknown as Fm26Data
    const unknown = createFm26Catalog({ ...data, slotKinds: { ...data.slotKinds, 'DC.trio.side': data.slotKinds['DC.trio.side'].map((entry) => ({ ...entry, evidence: 'unknown' as const })) } })
    expect(roleOptions(presetTactic('3-5-2', unknown), unknown, 'ip', 7).every((option) => option.evidence === 'unknown' && option.unconfirmed)).toBe(true)
    // 근거는 카탈로그가 준 것과 같다
    for (const option of trio) expect(option.evidence).toBe(catalog.choicesAt('DC', 'ip', 'DC.trio.side').find((choice) => choice.roleId === option.roleId)!.evidence)
    // 사용자 역할: 목록에 더해지고 확인 전 표시는 없다
    const mine: CustomRole = { id: 'user.지어낸역할', phase: 'ip', name: '지어낸 역할', positions: ['DC'], weights: { passing: 4 } }
    const withMine = withCustomRoles(catalog, [mine])
    const found = roleOptions(presetTactic('3-5-2', withMine), withMine, 'ip', 7).find((option) => option.roleId === mine.id)!
    expect(found).toMatchObject({ label: '지어낸 역할', evidence: 'user', unconfirmed: false, current: false })
    // 옛 14역할은 근거가 app이다
    const legacy = roleOptions(presetTactic('4-4-2', LEGACY_CATALOG), LEGACY_CATALOG, 'ip', 3)
    expect(legacy.length).toBeGreaterThan(1)
    expect(legacy.every((option) => option.evidence === 'app' && !option.unconfirmed)).toBe(true)
  })

  it('목록에 있는 역할은 받고, 다른 국면·다른 포지션·다른 칸 종류·없는 역할은 거절한다(초안은 그대로)', () => {
    const draft = start('4-2-3-1')
    // 받는다: 가운데 수비 둘에서 전진형 센터백, 골키퍼 칸에서 골키퍼 역할
    const libero = chooseRole(draft, catalog, 'ip', 7, 'ip.Libero')
    expect(libero.draft.tactic.slots[7].ip.roleId).toBe('ip.Libero')
    expect(accepted(libero).tactic.slots[7].oop).toEqual(draft.tactic.slots[7].oop)
    expect(accepted(chooseRole(draft, catalog, 'ip', 10, 'ip.BallPlayingGoalkeeper')).tactic.slots[10].ip.roleId).toBe('ip.BallPlayingGoalkeeper')
    expect(accepted(chooseRole(draft, catalog, 'oop', 7, 'oop.OPStoppingCentreBack')).tactic.slots[7].oop.roleId).toBe('oop.OPStoppingCentreBack')
    // 거절한다
    expectRefused(chooseRole(draft, catalog, 'ip', 7, 'oop.OPCentreBack'), draft, '고를 수 없습니다') // 다른 국면
    expectRefused(chooseRole(draft, catalog, 'oop', 7, 'ip.CentralDefender'), draft, '고를 수 없습니다')
    expectRefused(chooseRole(draft, catalog, 'ip', 7, 'ip.Winger'), draft, '윙어를 고를 수 없습니다') // 다른 포지션
    expectRefused(chooseRole(draft, catalog, 'ip', 7, 'ip.WideCentreBack'), draft, '고를 수 없습니다') // 가운데 수비 셋의 바깥 칸에만 있는 역할
    expectRefused(chooseRole(draft, catalog, 'ip', 7, 'ip.Goalkeeper'), draft, '고를 수 없습니다') // 골키퍼 역할을 필드 칸에
    expectRefused(chooseRole(draft, catalog, 'ip', 10, 'ip.CentralDefender'), draft, '고를 수 없습니다') // 필드 역할을 골키퍼 칸에
    expectRefused(chooseRole(draft, catalog, 'ip', 7, 'ip.없는역할'), draft, '고를 수 없습니다')
    expectRefused(chooseRole(draft, catalog, 'ip', 99, 'ip.CentralDefender'), draft, '없는 자리입니다')
    expectRefused(chooseRole(draft, catalog, 'ip', 7, undefined as never), draft, '고를 수 없습니다')
    // 지금 역할을 다시 고르면 바뀌는 것이 없다
    expectUnchanged(chooseRole(draft, catalog, 'ip', 7, draft.tactic.slots[7].ip.roleId), draft)
    // 역할을 고른 자리는 검사를 통과한다
    expect(validateTactic(libero.draft.tactic, catalog)).toEqual([])
  })
})

describe('비중과 이름', () => {
  it('비중: 0과 100은 받고 101과 7은 거절한다. 0부터 100까지 5씩만 받는다', () => {
    const draft = start()
    expect(SHARE_STEP).toBe(5)
    expect(draft.tactic.sharePct).toBeNull()
    for (const share of [0, 100]) expect(accepted(setShare(draft, share)).tactic.sharePct).toBe(share)
    for (let share = 0; share <= 100; share += SHARE_STEP) {
      const result = setShare(draft, share)
      expect(result.reason, `${share}`).toBeUndefined()
      expect(result.draft.tactic.sharePct, `${share}`).toBe(share)
    }
    for (const share of [101, 7, -5, -1, 105, 62, 2.5, 60.0001, Number.NaN, Number.POSITIVE_INFINITY, '60' as never, undefined as never]) {
      expectRefused(setShare(draft, share), draft, '5씩 고를 수 있습니다')
    }
    // 같은 값이면 바뀌는 것이 없고, null은 대장의 기본값을 따른다는 뜻으로 받는다
    const sixty = accepted(setShare(draft, 60))
    expectUnchanged(setShare(sixty, 60), sixty)
    expect(accepted(setShare(sixty, null)).tactic.sharePct).toBeNull()
    expectUnchanged(setShare(draft, null), draft)
    // -0은 0으로 둔다(저장했다 읽은 값과 같게)
    expect(Object.is(accepted(setShare(draft, -0)).tactic.sharePct, 0)).toBe(true)
    // 받은 비중은 전술 검사를 통과한다
    for (const share of [0, 5, 60, 100]) expect(validateTactic(accepted(setShare(draft, share)).tactic, catalog)).toEqual([])
  })

  it('이름: 앞뒤 공백을 떼고, 비었거나 40글자를 넘으면 거절한다. 받은 이름은 전술 검사를 통과한다', () => {
    const draft = start()
    const renamed = accepted(setName(draft, '  빠른 역습  '))
    expect(renamed.tactic.name).toBe('빠른 역습')
    expect(validateTactic(renamed.tactic, catalog)).toEqual([])
    for (const empty of ['', '   ', '\n\t', undefined as never, 7 as never]) expectRefused(setName(draft, empty), draft, '비워 둘 수 없습니다')
    expect(accepted(setName(draft, '가'.repeat(TACTIC_NAME_MAX))).tactic.name).toHaveLength(TACTIC_NAME_MAX)
    expectRefused(setName(draft, '가'.repeat(TACTIC_NAME_MAX + 1)), draft, `${TACTIC_NAME_MAX}글자까지`)
    // 앞뒤 공백은 글자 수에 넣지 않는다
    expect(accepted(setName(draft, ` ${'가'.repeat(TACTIC_NAME_MAX)} `)).tactic.name).toHaveLength(TACTIC_NAME_MAX)
    // 글자 수는 코드 포인트로 센다(validateTactic과 같다)
    const emoji = '🙂'.repeat(TACTIC_NAME_MAX)
    expect(validateTactic(accepted(setName(draft, emoji)).tactic, catalog)).toEqual([])
    expectRefused(setName(draft, `${emoji}🙂`), draft, `${TACTIC_NAME_MAX}글자까지`)
    // 이미 그 이름이면 바뀌는 것이 없다(공백만 다른 것도)
    expectUnchanged(setName(renamed, '빠른 역습'), renamed)
    expectUnchanged(setName(renamed, ' 빠른 역습 '), renamed)
  })
})

describe('되돌리기', () => {
  it('바뀐 동작마다 이전 전술이 남고, 되돌리면 바로 앞 초안이 돌아온다(여러 번이면 시작할 때까지)', () => {
    const states: TacticDraft[] = [start('4-3-3')]
    const steps: Array<(draft: TacticDraft) => EditResult> = [
      (draft) => moveSlot(draft, catalog, 'oop', 1, cell('M', 'L')),
      (draft) => chooseRole(draft, catalog, 'ip', 0, 'ip.TargetMan'),
      (draft) => setShare(draft, 70),
      (draft) => swapSlots(draft, catalog, 'ip', 3, 4),
      (draft) => setName(draft, '측면 압박')
    ]
    for (const step of steps) states.push(accepted(step(states[states.length - 1])))
    expect(states[5].history.map((tactic) => tactic)).toEqual(states.slice(0, 5).map((draft) => draft.tactic))
    // 되돌릴 때마다 바로 앞의 전술이 같은 객체로 돌아오고, 시작할 때의 전술(initial)은 그대로다
    let draft = states[5]
    for (let at = 4; at >= 0; at--) {
      expect(canUndo(draft)).toBe(true)
      draft = undo(draft)
      expect(draft.tactic).toBe(states[at].tactic)
      expect(draft.history).toEqual(states[at].history)
      expect(draft.initial).toBe(states[0].initial)
    }
    expect(canUndo(draft)).toBe(false)
    expect(isDirty(draft)).toBe(false)
    // 더 되돌릴 것이 없으면 받은 초안 그대로다
    expect(undo(draft)).toBe(draft)
  })

  it('거절한 동작과 바뀌는 것이 없는 동작은 되돌리기 목록에 남지 않는다', () => {
    const draft = start()
    expect(moveSlot(draft, catalog, 'ip', 10, cell('D', 'C')).draft.history).toEqual([])
    expect(setShare(draft, 7).draft.history).toEqual([])
    expect(setName(draft, '').draft.history).toEqual([])
    expect(chooseRole(draft, catalog, 'ip', 7, 'ip.Winger').draft.history).toEqual([])
    expect(setShare(draft, null).draft.history).toEqual([])
    expect(canUndo(draft)).toBe(false)
  })

  it('남기는 개수에 한도가 있다: 한도를 넘으면 가장 오래된 것부터 잊는다', () => {
    const states: Tactic[] = []
    let draft = start()
    states.push(draft.tactic)
    for (let step = 1; step <= UNDO_LIMIT + 5; step++) {
      draft = accepted(setShare(draft, (step % 21) * SHARE_STEP))
      states.push(draft.tactic)
      expect(draft.history.length).toBeLessThanOrEqual(UNDO_LIMIT)
    }
    expect(draft.history).toHaveLength(UNDO_LIMIT)
    for (let count = 0; count < UNDO_LIMIT; count++) draft = undo(draft)
    expect(canUndo(draft)).toBe(false)
    // 더 이상 못 가는 가장 오래된 모습은 5번째 동작 뒤의 전술이다(그 앞 다섯은 잊었다)
    expect(draft.tactic).toBe(states[5])
    expect(draft.initial).toBe(states[0])
    expect(isDirty(draft)).toBe(true)
  })

  it('고쳤는지(isDirty)는 시작할 때와 내용을 견준다: 고쳤다가 같아지면 아니고, 되돌리면 아니다', () => {
    const draft = start('3-4-3')
    expect(isDirty(draft)).toBe(false)
    const shared = accepted(setShare(draft, 70))
    expect(isDirty(shared)).toBe(true)
    expect(isDirty(accepted(setShare(shared, null)))).toBe(false)
    expect(isDirty(undo(shared))).toBe(false)
    expect(isDirty(accepted(setName(draft, '측면 압박')))).toBe(true)
    expect(isDirty(accepted(moveSlot(draft, catalog, 'oop', 0, cell('M', 'L'))))).toBe(true)
    // 칸을 옮겼다가 제자리로 보내도 같다
    const away = accepted(moveSlot(draft, catalog, 'ip', 1, cell('M', 'C')))
    const back = accepted(moveSlot(away, catalog, 'ip', 1, cell('ST', 'C')))
    expect(isDirty(away)).toBe(true)
    expect(isDirty(back)).toBe(false)
    expect(back.tactic.slots[1].ip.cell).toEqual(draft.tactic.slots[1].ip.cell)
  })
})

describe('검사: 필드 10 + 골키퍼 1(A-02)', () => {
  const base = presetTactic('4-2-3-1', catalog, 'user:bad')
  const extra = { ip: { cell: cell('ST', 'CL'), roleId: 'ip.CentreForward' }, oop: { cell: cell('ST', 'CL'), roleId: 'oop.OPCentreForward' } }
  const good = setOf(['a'])
  const shapes: Array<{ name: string; tactic: Tactic; lineup: ReturnType<typeof lineupOf>; codes: string[] }> = [
    {
      name: '자리 10개(필드 9 + 골키퍼 1)',
      tactic: { ...base, slots: base.slots.slice(1) },
      lineup: { slots: 10, ip: { keepers: 1, outfield: 9 }, oop: { keepers: 1, outfield: 9 } },
      codes: ['slotCount']
    },
    {
      name: '자리 12개(필드 11 + 골키퍼 1)',
      tactic: { ...base, slots: [...base.slots, extra] },
      lineup: { slots: 12, ip: { keepers: 1, outfield: 11 }, oop: { keepers: 1, outfield: 11 } },
      codes: ['slotCount']
    },
    {
      name: '골키퍼 칸이 둘(공 소유 시)',
      tactic: mutated(base, (copy) => (copy.slots[0].ip.cell = cell('GK', 'C'))),
      lineup: { slots: 11, ip: { keepers: 2, outfield: 9 }, oop: { keepers: 1, outfield: 10 } },
      codes: ['goalkeeper', 'overlap']
    },
    {
      name: '골키퍼 칸이 없음(필드 11)',
      tactic: mutated(base, (copy) => {
        copy.slots[10].ip.cell = cell('ST', 'CL')
        copy.slots[10].oop.cell = cell('ST', 'CL')
      }),
      lineup: { slots: 11, ip: { keepers: 0, outfield: 11 }, oop: { keepers: 0, outfield: 11 } },
      codes: ['goalkeeper']
    },
    {
      name: '골키퍼 자리가 두 국면에서 다름(국면마다 골키퍼 칸은 하나씩)',
      tactic: mutated(base, (copy) => {
        const keeper = copy.slots[10].oop
        copy.slots[10].oop = copy.slots[7].oop
        copy.slots[7].oop = keeper
      }),
      lineup: FULL,
      codes: ['goalkeeper']
    }
  ]

  it('필드 10 + 골키퍼 1이 아니면 저장할 수 없다: 막는 까닭이 자료로 나오고 저장은 묶음을 주지 않는다', () => {
    for (const shape of shapes) {
      expect(lineupOf(shape.tactic), shape.name).toEqual(shape.lineup)
      const draft = draftFromTactic(shape.tactic)
      const check = checkDraft(draft, catalog, good)
      expect(check.canSave, shape.name).toBe(false)
      expect(check.mode, shape.name).toBe('add')
      expect(check.blocking.map((problem) => problem.code), shape.name).toEqual(expect.arrayContaining(shape.codes))
      for (const problem of check.blocking) expect(problem.message.length, shape.name).toBeGreaterThan(0)
      expect(checkDraft(draft, catalog).canSave, `묶음 없이도 ${shape.name}`).toBe(false)
      const saved = saveDraft(draft, catalog, good)
      expect(saved.ok, shape.name).toBe(false)
      expect(saved.set, shape.name).toBeUndefined()
      expect(saved.tactic, shape.name).toBeUndefined()
      expect(saved.problems.map((problem) => problem.code), shape.name).toEqual(expect.arrayContaining(shape.codes))
    }
    // 올바른 구성은 11 = 골키퍼 1 + 필드 10이고 저장할 수 있다
    expect(lineupOf(base)).toEqual(FULL)
    expect(checkDraft(draftFromTactic(base), catalog, good).canSave).toBe(true)
  })

  it('막는 문제에는 자리 번호와 국면이 붙어 화면이 그 자리에 보일 수 있다', () => {
    const check = checkDraft(draftFromTactic(shapes[2].tactic), catalog)
    const keeper = check.blocking.find((problem) => problem.code === 'goalkeeper')!
    expect(keeper.phase).toBe('ip')
    const overlap = check.blocking.find((problem) => problem.code === 'overlap')!
    expect(overlap).toMatchObject({ phase: 'ip', index: 10 })
    expect(overlap.message).toContain('11번째 자리')
  })

  it('편집기의 동작으로는 선수 구성이 깨지지 않는다: 자리는 늘거나 줄지 않고 골키퍼는 두 국면 모두 골키퍼 칸에 그대로다', () => {
    let draft = start('3-5-2')
    const keeper = 10
    const attempts: Array<(current: TacticDraft) => EditResult> = [
      (current) => moveSlot(current, catalog, 'ip', keeper, cell('M', 'C')),
      (current) => moveSlot(current, catalog, 'oop', keeper, cell('M', 'C')),
      (current) => moveSlot(current, catalog, 'ip', 0, cell('GK', 'C')),
      (current) => moveSlot(current, catalog, 'oop', 5, cell('GK', 'C')),
      (current) => swapSlots(current, catalog, 'ip', keeper, 2),
      (current) => swapSlots(current, catalog, 'oop', 4, keeper)
    ]
    for (const attempt of attempts) {
      const result = attempt(draft)
      expect(result.changed).toBe(false)
      expect(result.reason).toBeTruthy()
      draft = result.draft
    }
    expect(draft).toEqual(start('3-5-2'))
    expect(lineupOf(draft.tactic)).toEqual(FULL)
  })

  it('편집기의 동작으로는 고칠 수 없는 초안이 있다: 골키퍼 칸이 없거나 둘이거나 국면마다 골키퍼 자리가 다르거나 자리 수가 11이 아니면 어떤 동작을 거듭해도 그 까닭이 남는다(화면은 프리셋에서 다시 시작하기를 권한다)', () => {
    const random = seeded(2024)
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
    const grid: Cell[] = (['ST', 'AM', 'M', 'DM', 'D', 'GK'] as const).flatMap((line) => (['L', 'CL', 'C', 'CR', 'R'] as const).map((lane) => cell(line, lane)))
    let changes = 0
    for (const shape of shapes) {
      const stuck = shape.codes.filter((code) => code === 'goalkeeper' || code === 'slotCount')
      expect(stuck.length, shape.name).toBeGreaterThan(0)
      let draft = draftFromTactic(shape.tactic)
      for (let step = 0; step < 150; step++) {
        const phase = pick(PHASES)
        const count = draft.tactic.slots.length
        const index = Math.floor(random() * count)
        const kind = Math.floor(random() * 4)
        let result: EditResult
        if (kind === 0) result = moveSlot(draft, catalog, phase, index, pick(grid))
        else if (kind === 1) result = swapSlots(draft, catalog, phase, index, Math.floor(random() * count))
        else if (kind === 2) result = chooseRole(draft, catalog, phase, index, pick([...roleOptions(draft.tactic, catalog, phase, index).map((option) => option.roleId), 'ip.없는역할']))
        else result = setShare(draft, pick([null, 0, 50, 100]))
        if (result.changed) changes++
        draft = result.draft
        const check = checkDraft(draft, catalog)
        expect(check.canSave, `${shape.name} ${step}번째`).toBe(false)
        expect(check.blocking.map((problem) => problem.code), `${shape.name} ${step}번째`).toEqual(expect.arrayContaining(stuck))
      }
    }
    // 시험이 실제로 동작을 여러 번 받아들였는지 센다(거절만 하다 끝나면 아무것도 보여 주지 못한다)
    expect(changes).toBeGreaterThan(100)
  })
})

describe('검사: 막는 문제와 알림', () => {
  it('가져온 전술처럼 목록 밖 역할이 있는 초안: 포지션에 안 맞거나 확인한 칸의 목록에 없으면 막고, 확인 전 칸의 목록에 없으면 알리기만 한다. 고르면 풀린다', () => {
    // 4-2-3-1의 가운데 수비 둘(DC.pair, 게임에서 확인)에 와이드 센터백: 막는다
    const wide = draftFromTactic(mutated(presetTactic('4-2-3-1', catalog, 'g1'), (copy) => (copy.slots[7].ip.roleId = 'ip.WideCentreBack')))
    const blocked = checkDraft(wide, catalog)
    expect(blocked.canSave).toBe(false)
    expect(blocked.blocking).toEqual([expect.objectContaining({ code: 'roleChoice', index: 7, phase: 'ip' })])
    expect(blocked.notes).toEqual([])
    // 같은 초안에서 목록의 역할을 고르면 풀린다
    const fixed = accepted(chooseRole(wide, catalog, 'ip', 7, 'ip.CentralDefender'))
    expect(checkDraft(fixed, catalog)).toMatchObject({ canSave: true, blocking: [], notes: [] })
    // 3-5-2의 가운데 수비 바깥(DC.trio.side, 확인 전)에 전진형 센터백: 막지 않고 알린다
    const libero = draftFromTactic(mutated(presetTactic('3-5-2', catalog, 'g2'), (copy) => (copy.slots[7].ip.roleId = 'ip.Libero')))
    const noted = checkDraft(libero, catalog)
    expect(noted.canSave).toBe(true)
    expect(noted.blocking).toEqual([])
    expect(noted.notes).toEqual([expect.objectContaining({ code: 'roleUnconfirmed', level: 'note', index: 7, phase: 'ip' })])
    // 다른 포지션의 역할은 어느 칸이든 막는다
    const winger = draftFromTactic(mutated(presetTactic('3-5-2', catalog, 'g3'), (copy) => (copy.slots[7].oop.roleId = 'oop.OPWinger')))
    expect(checkDraft(winger, catalog).blocking.map((problem) => [problem.code, problem.index, problem.phase])).toEqual([['roleChoice', 7, 'oop']])
    // 게임에서 가져온 목록 밖 역할(알림만 있는 것)은 칸 종류가 그대로인 자리에 있으면 같은 국면에서 다른 자리를 옮겨도 건드리지 않는다
    const kept = moveSlot(libero, catalog, 'ip', 0, cell('AM', 'C'))
    expect(kept.changed).toBe(true)
    expect(slotKindOf(kept.draft.tactic, 7, 'ip')).toBe('DC.trio.side')
    expect(kept.draft.tactic.slots[7].ip.roleId).toBe('ip.Libero')
    expect(kept.adjustments).toHaveLength(1)
    expect(kept.adjustments[0]).toContain('1번째 자리의 공 소유 시 역할')
    expect(checkDraft(kept.draft, catalog).notes).toEqual([expect.objectContaining({ code: 'roleUnconfirmed', index: 7, phase: 'ip' })])
    // 칸 종류가 바뀌어 새 목록에 들어오면 알림도 사라진다: 가운데 수비 하나가 빠지면 남은 둘이 DC.pair가 되고 그 목록에는 전진형 센터백이 있다(역할은 그대로)
    const pair = moveSlot(libero, catalog, 'ip', 8, cell('AM', 'C'))
    expect(slotKindOf(pair.draft.tactic, 7, 'ip')).toBe('DC.pair')
    expect(pair.draft.tactic.slots[7].ip.roleId).toBe('ip.Libero')
    expect(checkDraft(pair.draft, catalog)).toMatchObject({ canSave: true, notes: [] })
  })

  it('골키퍼 칸이 비어 있는 초안에서도 골키퍼 칸은 빈 칸으로 내놓지 않고, 필드 자리를 받지 않는다', () => {
    const noKeeper = draftFromTactic(
      mutated(presetTactic('4-2-3-1', catalog, 'g6'), (copy) => {
        copy.slots[10].ip.cell = cell('ST', 'CL')
        copy.slots[10].oop.cell = cell('ST', 'CL')
      })
    )
    expect(lineupOf(noKeeper.tactic).ip.keepers).toBe(0)
    for (const phase of PHASES) {
      expect(freeCells(noKeeper.tactic, phase).map(text)).not.toContain('GK/C')
      expectRefused(moveSlot(noKeeper, catalog, phase, 0, cell('GK', 'C')), noKeeper, '골키퍼 칸에는 골키퍼만')
    }
    expect(checkDraft(noKeeper, catalog).canSave).toBe(false)
  })

  it('이름이 비었거나 카탈로그가 다르면 막는다. 이름을 고르면 풀린다', () => {
    const nameless = draftFromTactic({ ...presetTactic('4-4-2', catalog, 'g4'), name: '   ' })
    expect(checkDraft(nameless, catalog).blocking.map((problem) => problem.code)).toEqual(['name'])
    expect(nameless.tactic.name).toBe('')
    expect(checkDraft(accepted(setName(nameless, '촘촘한 수비')), catalog).canSave).toBe(true)
    expect(checkDraft(draftFromPreset('4-4-2', LEGACY_CATALOG, 'g5'), catalog).blocking.map((problem) => problem.code)).toContain('catalog')
  })
})

describe('저장: 세이브마다 전술 3개(A-03)와 저장 전 자리 놓기', () => {
  it('4번째 전술은 저장할 수 없다: 막는 까닭이 한 줄 나오고 묶음은 만들어지지 않는다', () => {
    const full = setOf(['a', 'b', 'c'])
    expect(full.tactics).toHaveLength(TACTICS_PER_SAVE)
    const fresh = draftFromPreset('3-5-2', catalog, uniqueTacticId(full, 'd'))
    const check = checkDraft(fresh, catalog, full)
    expect(check).toMatchObject({ mode: 'add', canSave: false })
    expect(check.blocking).toEqual([expect.objectContaining({ code: 'tacticCount' })])
    expect(check.blocking[0].message).toContain(`${TACTICS_PER_SAVE}개까지 저장할 수 있습니다`)
    const result = saveDraft(fresh, catalog, full)
    expect(result).toMatchObject({ ok: false, mode: 'add' })
    expect(result.set).toBeUndefined()
    expect(result.problems.map((problem) => problem.code)).toEqual(['tacticCount'])
    // 초안에도 문제가 있으면 둘 다 나온다(한도는 미리 알린다)
    const both = checkDraft(draftFromTactic({ ...fresh.tactic, name: '' }), catalog, full)
    expect(both.blocking.map((problem) => problem.code).sort()).toEqual(['name', 'tacticCount'])
    // 3개가 차 있어도 저장된 전술을 고치는 것은 된다(같은 번호는 바꾸기): 자리는 그대로이고 주 전술도 그대로다
    const editing = accepted(setShare(draftFromTactic(full.tactics[1]), 70))
    expect(checkDraft(editing, catalog, full)).toMatchObject({ mode: 'replace', canSave: true, blocking: [] })
    const replaced = saveDraft(editing, catalog, full)
    expect(replaced.ok).toBe(true)
    expect(replaced.mode).toBe('replace')
    expect(replaced.set!.tactics.map((tactic) => tactic.id)).toEqual(['a', 'b', 'c'])
    expect(replaced.set!.tactics[1].sharePct).toBe(70)
    expect(replaced.set!.tactics[0]).toBe(full.tactics[0])
    expect(replaced.set!.mainId).toBe('a')
    expect(validateTacticSet(replaced.set!, catalog)).toEqual([])
    // 하나를 먼저 지우면(removeTactic) 새 전술을 더할 수 있다: 끝에 더하고 주 전술은 그대로다
    const room = removeTactic(full, 'c')
    expect(checkDraft(fresh, catalog, room)).toMatchObject({ mode: 'add', canSave: true })
    const added = saveDraft(fresh, catalog, room)
    expect(added.ok).toBe(true)
    expect(added.set!.tactics.map((tactic) => tactic.id)).toEqual(['a', 'b', 'user:d'])
    expect(added.set!.mainId).toBe('a')
    expect(validateTacticSet(added.set!, catalog)).toEqual([])
    // 입력 묶음은 그대로다
    expect(full.tactics).toHaveLength(3)
    expect(room.tactics).toHaveLength(2)
  })

  it('묶음이 받아 주지 않는 것도 막고, 검사와 저장의 답이 늘 같다: 주 전술이 묶음에 없음, 다른 카탈로그의 묶음, 다른 전술이 깨진 묶음', () => {
    const draft = start('4-4-2')
    const lostMain: TacticSet = { ...setOf(['a']), mainId: '없는 전술' }
    expect(checkDraft(draft, catalog, lostMain).blocking.map((problem) => problem.code)).toEqual(['mainId'])
    const old: TacticSet = { ...setOf(['a']), catalog: 'legacy14' }
    expect(checkDraft(draft, catalog, old).blocking.map((problem) => problem.code)).toEqual(['catalog'])
    expect(checkDraft(draft, catalog, old).blocking[0].message).toContain('전술 묶음의 역할 목록')
    // 묶음 안의 다른 전술이 깨져 있으면 그 전술의 이름을 붙여 알린다(이 초안은 멀쩡해도 저장이 거절되므로)
    const broken = setOf(['a', 'b'])
    broken.tactics[1] = { ...broken.tactics[1], name: '깨진 전술', slots: broken.tactics[1].slots.slice(1) }
    const others = checkDraft(draft, catalog, broken)
    expect(others.canSave).toBe(false)
    expect(others.blocking.map((problem) => problem.code)).toEqual(['slotCount'])
    expect(others.blocking[0].message.startsWith('“깨진 전술” ')).toBe(true)
    // 깨진 전술과 같은 번호의 멀쩡한 초안은 그 전술을 바꾸는 것이라 그 묶음도 저장할 수 있다
    expect(checkDraft(draftFromTactic(presetTactic('4-3-3', catalog, 'b')), catalog, broken)).toMatchObject({ mode: 'replace', canSave: true, blocking: [] })
    // 검사가 된다고 하면 저장도 되고, 안 된다고 하면 저장도 같은 문제를 돌려준다
    const nameless = draftFromTactic({ ...presetTactic('4-4-2', catalog, 'user:n'), name: '' })
    const full = setOf(['a', 'b', 'c'])
    for (const set of [lostMain, old, broken, full, setOf(['a']), setOf(['a', 'user:t1'])]) {
      for (const each of [draft, nameless]) {
        const check = checkDraft(each, catalog, set)
        const saved = saveDraft(each, catalog, set)
        expect(saved.ok, JSON.stringify(check.blocking.map((problem) => problem.code))).toBe(check.canSave)
        expect(saved.mode).toBe(check.mode)
        if (!check.canSave) {
          expect(saved.problems).toEqual(check.blocking)
          expect(saved.set).toBeUndefined()
        }
      }
    }
  })

  it('다시 늘어놓기가 결정적이다: 자리를 어떻게 섞어 열어도 저장할 순서가 같고, 한 번 더 놓아도 같다', () => {
    for (const id of PRESET_IDS) {
      const original = presetTactic(id, catalog, 'user:o')
      const random = seeded(7)
      const orders: number[][] = [
        original.slots.map((_, at) => at),
        original.slots.map((_, at) => original.slots.length - 1 - at),
        original.slots.map((_, at) => (at + 3) % original.slots.length)
      ]
      for (let round = 0; round < 4; round++) {
        const order = original.slots.map((_, at) => at)
        for (let at = order.length - 1; at > 0; at--) {
          const other = Math.floor(random() * (at + 1))
          ;[order[at], order[other]] = [order[other], order[at]]
        }
        orders.push(order)
      }
      const finals = orders.map((order) => finalTactic(accepted(setShare(draftFromTactic({ ...original, slots: order.map((at) => original.slots[at]) }), 70))))
      for (const found of finals) {
        expect(found, id).toEqual(finals[0])
        expect(canonicalOrder(found), id).toEqual(found)
      }
      expect(finals[0].slots, id).toEqual(canonicalOrder(original).slots)
      expect(finals[0].source).toBe('user')
    }
  })

  it('고치지 않은 프리셋은 옛 FORMATIONS 순서와 출처 그대로 저장하고, 고치면 출처가 user이고 정한 순서로 놓는다(3-4-3은 순서가 달라진다)', () => {
    const draft = start('3-4-3', 'user:u')
    const original = presetTactic('3-4-3', catalog, 'user:u')
    const plain = finalTactic(draft)
    expect(plain).toEqual(original)
    expect(plain.source).toBe('preset')
    expect(plain.slots).not.toEqual(canonicalOrder(original).slots)
    const edited = finalTactic(accepted(setShare(draft, 70)))
    expect(edited).toEqual({ ...canonicalOrder(original), sharePct: 70, source: 'user' })
    expect(edited.slots).not.toEqual(plain.slots)
    // 고쳤다가 되돌려 같아지면 고치지 않은 것과 같다
    expect(finalTactic(accepted(setShare(accepted(setShare(draft, 70)), null)))).toEqual(plain)
    // 저장하는 전술은 초안과 객체를 나눠 쓰지 않고, 이름 앞뒤 공백은 없다(초안을 손으로 만들어 공백이 남아 있어도)
    expect(plain.slots[0]).not.toBe(draft.tactic.slots[0])
    expect(finalTactic(draftFromTactic({ ...original, name: '  손질 전  ' })).name).toBe('손질 전')
    expect(finalTactic({ ...draft, tactic: { ...draft.tactic, name: '  손으로 만든 초안  ' } }).name).toBe('손으로 만든 초안')
    // 게임에서 가져온 전술은 그대로 두면 출처 game이고 이미 놓은 순서다
    const imported = draftFromTactic(canonicalOrder({ ...original, id: 'game:1', preset: null, source: 'game' }))
    expect(finalTactic(imported)).toEqual(imported.tactic)
    expect(finalTactic(imported).source).toBe('game')
  })

  it('고치지 않았으면 출처가 무엇이든 그대로 저장한다: 출처가 user이고 옛 순서인 3-4-3(설정 이전, 전술 추천)도 순서와 묶음이 바뀌지 않는다', () => {
    // 설정 이전: 자리 역할을 고친 적이 있는 옛 3-4-3은 출처가 user이고 자리 순서는 옛 FORMATIONS 그대로다
    const migrated = migrateSettings(settingsOf({ formation: '3-4-3', slotRoles: { '3-4-3:7': 'bpd' } }), { fm26: catalog, legacy: LEGACY_CATALOG, now: new Date('2026-12-01T09:30:00.000Z') })
    const set = migrated.settings.tacticsDefault!
    const kept = set.tactics[0]
    expect(kept).toMatchObject({ preset: '3-4-3', source: 'user' })
    expect(kept.slots.slice(0, 3).map((slot) => text(slot.ip.cell))).toEqual(['AM/L', 'ST/C', 'AM/R'])
    expect(kept.slots).not.toEqual(canonicalOrder(kept).slots)
    const reopened = draftFromTactic(kept)
    expect(isDirty(reopened)).toBe(false)
    expect(finalTactic(reopened)).toEqual(kept)
    const same = saveDraft(reopened, catalog, set)
    expect(same).toMatchObject({ ok: true, mode: 'replace' })
    expect(same.set).toEqual(set)
    expect(same.tactic!.slots.slice(0, 3).map((slot) => text(slot.ip.cell))).toEqual(['AM/L', 'ST/C', 'AM/R'])
    // 고쳤다가 되돌려 같아져도 마찬가지다
    expect(saveDraft(accepted(setShare(accepted(setShare(reopened, 70)), null)), catalog, set).set).toEqual(set)
    // 고치면 출처는 user이고 정한 순서로 놓는다
    const edited = saveDraft(accepted(setShare(reopened, 70)), catalog, set)
    expect(edited.tactic).toEqual({ ...canonicalOrder(kept), sharePct: 70, source: 'user' })
    expect(edited.tactic!.slots.slice(0, 3).map((slot) => text(slot.ip.cell))).toEqual(['ST/C', 'AM/L', 'AM/R'])

    // 전술 추천: tacticSearch가 내는 후보는 프리셋 모양에 출처만 user이고 자리 순서는 옛 그대로다. "이 전술로 편집"(복사)을 그대로 저장해도 같다
    const recommended: Tactic = { ...structuredClone(presetTactic('3-4-3', catalog, 'search:3-4-3')), name: '3-4-3', source: 'user' }
    const room = setOf(['a'])
    const added = saveDraft(draftFromCopy(recommended, uniqueTacticId(room, 'e1'), '추천 3-4-3'), catalog, room)
    expect(added).toMatchObject({ ok: true, mode: 'add' })
    expect(added.tactic).toEqual({ ...recommended, id: 'user:e1', name: '추천 3-4-3' })
    expect(added.tactic!.slots).toEqual(recommended.slots)

    // 어느 출처든, 어느 프리셋이든: 고치지 않으면 그대로이고, 고치면 출처가 user이고 정한 순서다
    for (const id of PRESET_IDS) {
      for (const source of ['legacy', 'preset', 'game', 'user'] as const) {
        const tactic: Tactic = { ...presetTactic(id, catalog, 'user:o'), source }
        expect(finalTactic(draftFromTactic(tactic)), `${id} ${source}`).toEqual(tactic)
        expect(finalTactic(accepted(setShare(draftFromTactic(tactic), 70))), `${id} ${source} 고침`).toEqual({ ...canonicalOrder(tactic), sharePct: 70, source: 'user' })
      }
    }
    // 옛 전술(legacyTactic)도 고치지 않으면 그대로이다
    const old = legacyTactic('3-4-3', {})
    expect(finalTactic(draftFromTactic(old))).toEqual(old)
  })

  it('프리셋 → 고침 → 저장 → 다시 읽기가 같다(저장소처럼 JSON을 거쳐도, 다시 열어 고치지 않고 저장해도)', () => {
    const base = setOf(['a'], ['4-2-3-1'])
    let draft = draftFromPreset('4-3-3', catalog, uniqueTacticId(base, 'r1'))
    draft = accepted(moveSlot(draft, catalog, 'oop', 1, cell('M', 'L')))
    draft = accepted(swapSlots(draft, catalog, 'ip', 3, 5))
    draft = accepted(chooseRole(draft, catalog, 'ip', 0, 'ip.TargetMan'))
    draft = accepted(setShare(draft, 70))
    draft = accepted(setName(draft, '  역습 4-3-3  '))
    const saved = saveDraft(draft, catalog, base)
    expect(saved.ok).toBe(true)
    expect(saved.mode).toBe('add')
    expect(saved.problems).toEqual([])
    expect(saved.tactic).toEqual(finalTactic(draft))
    expect(saved.set!.tactics.map((tactic) => tactic.id)).toEqual(['a', 'user:r1'])
    expect(saved.set!.tactics[1]).toBe(saved.tactic)
    // 저장소: 설정 파일에 JSON으로 쓰고 읽는다
    const stored = JSON.parse(JSON.stringify(saved.set)) as TacticSet
    const readBack = currentSet(settingsOf({ tactics: { 'a.fm': stored } }), 'a.fm', catalog)
    expect(readBack).toEqual(saved.set)
    const tactic = readBack.tactics.find((each) => each.id === 'user:r1')!
    expect(tactic).toEqual(saved.tactic)
    // 읽은 것은 초안에서 이름 공백을 떼고 자리를 정한 순서로 다시 놓은 것이다
    expect(tactic).toEqual(canonicalOrder({ ...draft.tactic, name: '역습 4-3-3', source: 'user' }))
    expect(tactic.preset).toBe('4-3-3')
    expect(tactic.sharePct).toBe(70)
    expect(tactic.slots).toHaveLength(11)
    expect(validateTactic(tactic, catalog)).toEqual([])
    // 다시 열어 고치지 않고 저장해도 같다(다시 놓아도 순서가 그대로라서)
    const reopened = draftFromTactic(tactic)
    expect(isDirty(reopened)).toBe(false)
    const again = saveDraft(reopened, catalog, readBack)
    expect(again).toMatchObject({ ok: true, mode: 'replace' })
    expect(again.set).toEqual(readBack)
    // 복사로 시작해 저장하면 새 번호로 더해지고 원래 전술은 그대로다
    const copy = saveDraft(draftFromCopy(tactic, uniqueTacticId(readBack, 'r2')), catalog, removeTactic(readBack, 'a'))
    expect(copy.ok).toBe(true)
    expect(copy.set!.tactics.map((each) => each.name)).toEqual(['역습 4-3-3', '역습 4-3-3 복사'])
    expect(copy.set!.tactics[0]).toEqual(tactic)
  })

  it('옛 14역할 카탈로그에서도 같은 틀로 돈다(칸을 옮기면 그 칸에서 고를 수 있는 옛 역할로 맞춘다)', () => {
    const legacy = draftFromPreset('4-4-2', LEGACY_CATALOG, 'user:l')
    expect(checkDraft(legacy, LEGACY_CATALOG)).toMatchObject({ canSave: true, notes: [] })
    const result = moveSlot(legacy, LEGACY_CATALOG, 'oop', 3, cell('AM', 'C'))
    const moved = accepted(result)
    expect(moved.tactic.slots[3].oop.cell).toEqual(cell('AM', 'C'))
    expect(validateTactic(moved.tactic, LEGACY_CATALOG)).toEqual([])
    expect(roleOptions(moved.tactic, LEGACY_CATALOG, 'oop', 3).some((option) => option.current)).toBe(true)
    const set: TacticSet = { catalog: 'legacy14', tactics: [presetTactic('4-2-3-1', LEGACY_CATALOG, 'a')], mainId: 'a' }
    expect(saveDraft(moved, LEGACY_CATALOG, set)).toMatchObject({ ok: true, mode: 'add' })
  })
})

describe('받은 값을 바꾸지 않는다', () => {
  it('깊게 얼린 초안·묶음·칸으로 모든 동작을 불러 본다(받은 값은 그대로이고 던지지 않는다)', () => {
    const set = deepFreeze(setOf(['a', 'b']))
    const target = deepFreeze(cell('M', 'L'))
    const stepped = deepFreeze(accepted(setShare(accepted(moveSlot(start('4-2-3-1', 'user:z'), catalog, 'ip', 0, cell('M', 'C'))), 60)))
    const edge = deepFreeze(draftFromTactic(mutated(presetTactic('4-2-3-1', catalog, 'user:edge'), (copy) => (copy.slots[0].ip.roleId = 'ip.WideCentreBack'))))
    const before = structuredClone({ stepped, edge, set, target })
    const results: unknown[] = [
      // 받아들이는 동작
      moveSlot(stepped, catalog, 'oop', 1, target),
      swapSlots(stepped, catalog, 'ip', 1, 3),
      swapSlots(stepped, catalog, 'oop', 1, 4),
      chooseRole(stepped, catalog, 'ip', 7, 'ip.Libero'),
      setShare(stepped, 70),
      setShare(stepped, null),
      setName(stepped, '  측면 압박  '),
      undo(stepped),
      // 거절하는 동작
      moveSlot(stepped, catalog, 'ip', 10, target),
      moveSlot(stepped, catalog, 'ip', 1, cell('AM', 'C')),
      swapSlots(stepped, catalog, 'ip', 10, 1),
      chooseRole(stepped, catalog, 'ip', 7, 'ip.Winger'),
      setShare(stepped, 101),
      setName(stepped, ''),
      // 읽기, 검사, 저장
      checkDraft(stepped, catalog),
      checkDraft(edge, catalog, set),
      saveDraft(stepped, catalog, set),
      saveDraft(edge, catalog, set),
      saveDraft(draftFromTactic(set.tactics[1]), catalog, set),
      finalTactic(stepped),
      finalTactic(edge),
      roleOptions(stepped.tactic, catalog, 'ip', 7),
      freeCells(stepped.tactic, 'oop'),
      lineupOf(stepped.tactic),
      isDirty(stepped),
      canUndo(stepped),
      isKeeperSlot(stepped.tactic, 'ip', 10),
      uniqueTacticId(set, 'k'),
      draftFromCopy(set.tactics[0], 'user:copy'),
      draftFromTactic(set.tactics[0]),
      draftFromPreset('3-4-3', catalog, 'user:p')
    ]
    expect(results).toHaveLength(31)
    expect({ stepped, edge, set, target }).toEqual(before)
    // 돌려받은 전술은 받은 것과 객체를 나눠 쓰지 않아 고쳐 써도 받은 것에 닿지 않는다(복사본을 고치면 얼리지 않은 새 객체라 던지지 않는다)
    const copy = draftFromTactic(set.tactics[0])
    copy.tactic.slots[0].ip.cell.lane = 'R'
    copy.tactic.name = '바꿈'
    expect(set.tactics[0].name).not.toBe('바꿈')
    const final = finalTactic(stepped)
    final.slots[0].ip.cell.lane = 'R'
    expect(stepped.tactic.slots[0].ip.cell.lane).toBe('C')
  })
})

describe('무작위 동작을 여러 번 해도 지켜지는 것', () => {
  /** 고르기 쉬운 이름(모두 지어낸 것, 40글자 이하) */
  const NAMES = ['빠른 역습', '촘촘한 수비', '측면 압박', '낮은 블록', '  앞에서 누르기  ']

  it('자리 11 = 골키퍼 1 + 필드 10, 골키퍼 칸 고정, 검사 통과, 거절하면 그대로, 되돌리기 목록이 모형과 같다(씨앗 여섯, 프리셋 5개를 돌려 가며)', () => {
    let accepted_ = 0
    let idle_ = 0
    let undone = 0
    for (const [seedAt, seed] of [11, 22, 33, 44, 55, 66].entries()) {
      const random = seeded(seed)
      const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
      let draft = draftFromPreset(PRESET_IDS[seedAt % PRESET_IDS.length], catalog, 'user:rand')
      const initial = draft.initial
      const keeper = draft.tactic.slots.findIndex((slot) => cellPosition(slot.ip.cell) === 'GK')
      expect(keeper).toBe(10)
      /** 모형: 되돌리기 목록이 가져야 할 전술들 */
      let model: Tactic[] = []
      for (let step = 0; step < 160; step++) {
        const phase = pick(PHASES)
        const index = Math.floor(random() * 11)
        const kind = Math.floor(random() * 8)
        const before = draft
        let result: EditResult | null = null
        if (kind === 0 || kind === 1) result = moveSlot(draft, catalog, phase, index, pick(freeCells(draft.tactic, phase)))
        else if (kind === 2) result = swapSlots(draft, catalog, phase, index, Math.floor(random() * 11))
        else if (kind === 3) result = chooseRole(draft, catalog, phase, index, pick(roleOptions(draft.tactic, catalog, phase, index).map((option) => option.roleId)))
        else if (kind === 4) result = setShare(draft, pick([null, ...Array.from({ length: 21 }, (_, at) => at * SHARE_STEP)]))
        else if (kind === 5) result = setName(draft, pick(NAMES))
        else if (kind === 6) {
          // 일부러 거절당하거나 바뀌지 않을 동작: 다른 자리가 있는 칸으로 옮기기(골키퍼 포함, 제 칸이면 바뀌는 것이 없다)
          const taken = draft.tactic.slots.map((slot) => slot[phase].cell)
          result = moveSlot(draft, catalog, phase, pick([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), pick(taken))
        } else {
          draft = undo(draft)
          if (model.length > 0) {
            expect(draft.tactic).toBe(model[model.length - 1])
            model = model.slice(0, -1)
            undone++
          } else expect(draft).toBe(before)
        }
        if (result) {
          if (result.changed) {
            expect(result.reason).toBeUndefined()
            expect(result.draft).not.toBe(before)
            model = [...model, before.tactic].slice(-UNDO_LIMIT)
            accepted_++
          } else {
            expect(result.draft).toBe(before)
            if (kind === 6) idle_++
          }
          draft = result.draft
        }
        // 지켜지는 것
        const where = `씨앗 ${seed} ${step}번째`
        expect(draft.history, where).toEqual(model)
        expect(draft.initial, where).toBe(initial)
        expect(lineupOf(draft.tactic), where).toEqual(FULL)
        draft.tactic.slots.forEach((slot, at) => {
          const isKeeper = at === keeper
          for (const each of PHASES) expect(cellPosition(slot[each].cell) === 'GK', `${where} 자리 ${at} ${each}`).toBe(isKeeper)
        })
        expect(draft.tactic.slots[keeper].ip.cell, where).toEqual(cell('GK', 'C'))
        expect(draft.tactic.slots[keeper].oop.cell, where).toEqual(cell('GK', 'C'))
        // 편집기로는 항상 고를 수 있는 역할만 남는다: 검사에 막는 문제도 알림도 없다
        expect(validateTactic(draft.tactic, catalog), where).toEqual([])
        expect(checkDraft(draft, catalog).canSave, where).toBe(true)
        // 놓은 칸은 서로 겹치지 않고, 빈 칸은 그 나머지다
        for (const each of PHASES) {
          const used = new Set(draft.tactic.slots.map((slot) => text(slot[each].cell)))
          expect(used.size, where).toBe(11)
          for (const free of freeCells(draft.tactic, each)) expect(used.has(text(free)), where).toBe(false)
        }
      }
      // 마지막에 저장할 수 있고, 저장한 것이 다시 읽어도 같다
      const set = setOf(['a'], ['4-2-3-1'])
      const saved = saveDraft(draft, catalog, set)
      expect(saved.ok, `씨앗 ${seed}`).toBe(true)
      const readBack = JSON.parse(JSON.stringify(saved.set)) as TacticSet
      expect(readBack).toEqual(saved.set)
      expect(validateTacticSet(readBack, catalog)).toEqual([])
      expect(saved.tactic).toEqual(finalTactic(draft))
    }
    // 시험이 실제로 여러 갈래를 지났는지 센다
    expect(accepted_).toBeGreaterThan(300)
    expect(idle_).toBeGreaterThan(30)
    expect(undone).toBeGreaterThan(20)
  })
})
