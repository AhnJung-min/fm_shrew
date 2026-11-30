/**
 * 화면이 전술을 읽고 그리는 계산(lib/tacticView.ts): 주 전술 고르기, 국면별 경기장 배치, 비교 기준이 준비됐는지, 역할 목록과 '게임에서 확인 전' 표시.
 */
import { describe, expect, it } from 'vitest'
import { FM26_CATALOG } from '@shared/catalogFm26'
import { keyAttributesOf } from '@shared/keyAttributes'
import { FALLBACK_NORM, type RoleNorms } from '@shared/norms'
import { LEGACY_CATALOG } from '@shared/roleCatalog'
import { ROLES } from '@shared/roles'
import { analyseTactic } from '@shared/tactic'
import { layoutRows, PRESET_IDS, presetTactic, profileOf, type Tactic, type TacticSet } from '@shared/tacticModel'
import { mockSquad } from '../src/renderer/src/lib/mockWorld'
import {
  boardRows,
  boardViewOf,
  changedFromPreset,
  normsReady,
  referenceRoleGroups,
  referenceRoleOf,
  roleKeyAttributes,
  roleOptions,
  roleOptionText,
  shareText,
  splitKeys,
  tacticContextOf,
  tacticSignature,
  withBoardRole
} from '../src/renderer/src/lib/tacticView'
import { previewSettings } from './helpers/previewSettings'

const squad = mockSquad(false)
const SAVE = 'C:\\saves\\가온 시티 2025.fm'

/** 전술의 자리마다 기준 분포를 준 것(세이브에서 구한 것처럼) */
const normsOf = (tactic: Tactic): RoleNorms => Object.fromEntries(tactic.slots.map((_, index) => [FM26_CATALOG.normKey(profileOf(tactic, index)), FALLBACK_NORM]))
const analyse = (tactic: Tactic, norms: RoleNorms = normsOf(tactic)) =>
  analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, tactic, catalog: FM26_CATALOG, roleWeights: {}, norms })!

/** 오른쪽 공격 자리가 공 미소유 시에는 오른쪽 미드 칸으로 내려오는 4-2-3-1 */
function droppingWinger(): Tactic {
  const base = presetTactic('4-2-3-1', FM26_CATALOG, 'user:drop')
  const slots = base.slots.map((slot) =>
    slot.ip.cell.line === 'AM' && slot.ip.cell.lane === 'R' ? { ...slot, oop: { cell: { line: 'M' as const, lane: 'R' as const }, roleId: FM26_CATALOG.defaultRole('MR', 'oop', 'MR') } } : slot
  )
  return { ...base, source: 'user', slots }
}

describe('tacticContextOf: 화면이 쓰는 주 전술', () => {
  it('옛 14역할이면 옛 설정(포메이션과 자리별 역할)에서 만든 전술 하나다', () => {
    const ctx = tacticContextOf(previewSettings({ formation: '4-4-2', slotRoles: { '4-4-2:0': 'tm' } }), SAVE)
    expect(ctx.legacy).toBe(true)
    expect(ctx.catalog.id).toBe('legacy14')
    expect(ctx.tactic.id).toBe('legacy:4-4-2')
    expect(ctx.tactic.slots[0].ip.roleId).toBe('tm')
    expect(ctx.set.tactics).toHaveLength(1)
  })

  it('FM26이고 저장한 전술이 없으면 옛 포메이션의 프리셋이다', () => {
    const ctx = tacticContextOf(previewSettings({ catalog: 'fm26', formation: '4-3-3' }), SAVE)
    expect(ctx.legacy).toBe(false)
    expect(ctx.tactic.preset).toBe('4-3-3')
    expect(ctx.tactic.source).toBe('preset')
    expect(ctx.saveKey).toBe('가온 시티 2025.fm')
  })

  it('그 세이브의 묶음이 있으면 그 묶음의 주 전술이고, 다른 세이브에는 걸리지 않는다', () => {
    const first = presetTactic('4-4-2', FM26_CATALOG, 'user:a')
    const second = presetTactic('3-5-2', FM26_CATALOG, 'user:b')
    const set: TacticSet = { catalog: 'fm26', tactics: [first, second], mainId: 'user:b' }
    const settings = previewSettings({ catalog: 'fm26', tactics: { '가온 시티 2025.fm': set } })
    expect(tacticContextOf(settings, SAVE).tactic.id).toBe('user:b')
    expect(tacticContextOf(settings, 'C:\\saves\\다른 세이브.fm').tactic.source).toBe('preset')
    // 적용한 세이브가 없으면 세이브 열쇠가 없다
    expect(tacticContextOf(settings, '').saveKey).toBeNull()
    expect(tacticContextOf(settings, null).saveKey).toBeNull()
  })
})

describe('tacticSignature: 전술이 바뀌었는지 아는 글자', () => {
  const tactic = presetTactic('4-2-3-1', FM26_CATALOG)

  it('역할이나 칸, 비중이 바뀌면 달라진다', () => {
    const base = tacticSignature(tactic)
    const set: TacticSet = { catalog: 'fm26', tactics: [tactic], mainId: tactic.id }
    const role = FM26_CATALOG.choicesAt('DC', 'ip', 'DC.pair')[1].roleId
    expect(tacticSignature(withBoardRole(set, tactic.id, 7, 'ip', role).tactics[0])).not.toBe(base)
    expect(tacticSignature({ ...tactic, sharePct: 70 })).not.toBe(base)
    expect(tacticSignature(droppingWinger())).not.toBe(base)
  })

  it('이름만 바꾼 것으로는 달라지지 않는다(점수가 달라지지 않는다)', () => {
    expect(tacticSignature({ ...tactic, name: '내 전술' })).toBe(tacticSignature(tactic))
  })
})

describe('boardRows: 국면별 경기장 배치', () => {
  it('프리셋 다섯의 배치가 칸에서 그대로 나온다(3-4-3은 공격 줄이 둘)', () => {
    for (const id of PRESET_IDS) {
      const tactic = presetTactic(id, FM26_CATALOG)
      const rows = boardRows(analyse(tactic), 'ip')
      expect(rows.map((row) => row.map((spot) => spot.slot.slot.index)), id).toEqual(layoutRows(tactic, 'ip'))
      expect(rows.flat()).toHaveLength(11)
      // 줄 안은 왼쪽에서 오른쪽으로 놓인다
      for (const row of rows) expect(row.map((spot) => spot.x)).toEqual([...row.map((spot) => spot.x)].sort((a, b) => a - b))
    }
    const rows343 = boardRows(analyse(presetTactic('3-4-3', FM26_CATALOG)), 'ip')
    expect(rows343[0].map((spot) => spot.position)).toEqual(['ST'])
    expect(rows343[1].map((spot) => spot.position)).toEqual(['AML', 'AMR'])
  })

  it('옛 전술은 옛 포메이션의 줄 그대로다(3-4-3은 측면 공격과 최전방이 한 줄)', () => {
    const analysis = analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, formation: '3-4-3', slotRoles: {}, roleWeights: {} })!
    const rows = boardRows(analysis, 'ip')
    expect(rows[0].map((spot) => spot.position)).toEqual(['AML', 'ST', 'AMR'])
    // 옛 14역할은 두 국면이 같아 어느 보기든 같은 배치다
    expect(boardRows(analysis, 'oop')).toEqual(rows)
    expect(rows.flat().every((spot) => spot.moved === null)).toBe(true)
  })

  it('공 미소유 시 보기는 자리를 그 국면의 칸에 놓고 그 국면의 포지션 이름과 역할을 적는다', () => {
    const analysis = analyse(droppingWinger())
    const ip = boardRows(analysis, 'ip').flat()
    const oop = boardRows(analysis, 'oop').flat()
    const winger = analysis.slots.find((slot) => slot.slot.position === 'AMR')!
    const inIp = ip.find((spot) => spot.slot === winger)!
    const inOop = oop.find((spot) => spot.slot === winger)!
    expect(inIp.position).toBe('AMR')
    expect(inIp.label).toBe('오른쪽 공격')
    expect(inIp.roleLabel).toBe(winger.roleLabel)
    expect(inIp.moved).toBe('공 미소유 시에는 오른쪽 미드 자리')
    expect(inOop.position).toBe('MR')
    expect(inOop.label).toBe('오른쪽 미드')
    expect(inOop.roleLabel).toBe(winger.oopRoleLabel)
    expect(inOop.moved).toBe('공 소유 시에는 오른쪽 공격 자리')
    // 칸이 같은 자리에는 그 말이 없다
    expect(ip.filter((spot) => spot.moved !== null)).toHaveLength(1)
  })

  it('보기를 바꿔도 적합도와 보강 필요도는 같은 값이다(같은 자리 분석을 가리킨다)', () => {
    const analysis = analyse(droppingWinger())
    const byIndex = (view: 'ip' | 'oop') => new Map(boardRows(analysis, view).flat().map((spot) => [spot.slot.slot.index, spot.slot]))
    const ip = byIndex('ip')
    const oop = byIndex('oop')
    expect(oop.size).toBe(11)
    for (const [index, slot] of ip) {
      expect(oop.get(index)).toBe(slot)
      expect(oop.get(index)!.need).toBe(slot.need)
      expect(oop.get(index)!.starterScore).toBe(slot.starterScore)
    }
  })

  it('같은 포지션의 자리가 둘 이상이면 번호를 붙인다', () => {
    const rows = boardRows(analyse(presetTactic('4-2-3-1', FM26_CATALOG)), 'ip').flat()
    expect(rows.filter((spot) => spot.position === 'DC').map((spot) => spot.label)).toEqual(['중앙 수비 1', '중앙 수비 2'])
    expect(rows.find((spot) => spot.position === 'GK')!.label).toBe('골키퍼')
  })

  it('가운데 칸이 고르지 않게 놓인 줄은 칸 그대로 그린다', () => {
    const base = presetTactic('4-2-3-1', FM26_CATALOG, 'user:lopsided')
    // 수비형 미드 둘(CL, CR)을 CL과 C로 옮긴다
    const slots = base.slots.map((slot) => (slot.ip.cell.line === 'DM' && slot.ip.cell.lane === 'CR' ? { ...slot, ip: { ...slot.ip, cell: { line: 'DM' as const, lane: 'C' as const } } } : slot))
    const rows = boardRows(analyse({ ...base, source: 'user', slots }), 'ip')
    const dm = rows.find((row) => row.some((spot) => spot.position === 'DM'))!
    expect(dm.map((spot) => spot.x)).toEqual([31, 50])
  })
})

describe('normsReady: 비교 기준이 준비됐는가', () => {
  const tactic = presetTactic('4-2-3-1', FM26_CATALOG)

  it('분석이 없으면 없음, 자리마다 기준이 있으면 준비됨', () => {
    expect(normsReady(null)).toBe('none')
    expect(normsReady(analyse(tactic))).toBe('ready')
  })

  it('한 자리라도 기준을 받지 못했으면 대신 값이다', () => {
    const norms = normsOf(tactic)
    delete norms[FM26_CATALOG.normKey(profileOf(tactic, 0))]
    expect(normsReady(analyse(tactic, norms))).toBe('fallback')
    expect(normsReady(analyse(tactic, {}))).toBe('fallback')
  })
})

describe('roleOptions: 그 칸·국면에서 고를 수 있는 역할', () => {
  const tactic = presetTactic('4-2-3-1', FM26_CATALOG)
  const indexOf = (position: string): number => tactic.slots.findIndex((_, index) => profileOf(tactic, index).ip.position === position)

  it('국면마다 그 국면의 역할만 나온다', () => {
    const ip = roleOptions(FM26_CATALOG, tactic, indexOf('DC'), 'ip')
    const oop = roleOptions(FM26_CATALOG, tactic, indexOf('DC'), 'oop')
    expect(ip.length).toBeGreaterThan(1)
    expect(oop.length).toBeGreaterThan(1)
    expect(ip.every((option) => FM26_CATALOG.role(option.roleId)?.phase === 'ip')).toBe(true)
    expect(oop.every((option) => FM26_CATALOG.role(option.roleId)?.phase === 'oop')).toBe(true)
    expect(ip.some((option) => option.roleId === tactic.slots[indexOf('DC')].ip.roleId)).toBe(true)
  })

  it('게임에서 확인한 칸에는 표시가 없고, 확인하지 못한 칸의 역할에는 확인 전 표시가 붙는다', () => {
    expect(roleOptions(FM26_CATALOG, tactic, indexOf('DC'), 'ip').some((option) => option.unconfirmed)).toBe(false)
    const unconfirmed = roleOptions(FM26_CATALOG, tactic, indexOf('AMC'), 'ip')
    expect(unconfirmed.every((option) => option.unconfirmed)).toBe(true)
    expect(roleOptionText(unconfirmed[0])).toMatch(/\(확인 전\)$/)
    expect(roleOptionText(roleOptions(FM26_CATALOG, tactic, indexOf('DC'), 'ip')[0])).not.toMatch(/확인 전/)
  })

  it('지금 고른 역할이 목록에 없으면 맨 뒤에 붙여 고르기 칸이 그 값을 보인다', () => {
    const at = indexOf('DM')
    const outside = FM26_CATALOG.roles.find((role) => role.phase === 'ip' && role.positions.includes('DM') && !FM26_CATALOG.choicesAt('DM', 'ip', 'DM.pair').some((choice) => choice.roleId === role.id))
    if (!outside) return
    const slots = tactic.slots.map((slot, index) => (index === at ? { ...slot, ip: { ...slot.ip, roleId: outside.id } } : slot))
    const options = roleOptions(FM26_CATALOG, { ...tactic, slots }, at, 'ip')
    expect(options[options.length - 1]).toMatchObject({ roleId: outside.id, unconfirmed: true })
  })

  it('옛 14역할은 그 포지션의 역할이고 표시가 없다', () => {
    const legacy = tacticContextOf(previewSettings(), SAVE)
    const options = roleOptions(legacy.catalog, legacy.tactic, 0, 'ip')
    expect(options.length).toBeGreaterThan(0)
    expect(options.every((option) => !option.unconfirmed && !option.custom)).toBe(true)
  })
})

describe('withBoardRole, changedFromPreset: 전술판에서 역할 바꾸기', () => {
  const tactic = presetTactic('4-2-3-1', FM26_CATALOG)
  const other = presetTactic('4-4-2', FM26_CATALOG, 'user:other')
  const set: TacticSet = { catalog: 'fm26', tactics: [tactic, other], mainId: tactic.id }
  const role = FM26_CATALOG.choicesAt('DC', 'oop', 'DC.pair')[1].roleId

  it('한 국면의 역할만 바뀌고 다른 국면, 다른 자리, 다른 전술, 자리 순서는 그대로다', () => {
    const next = withBoardRole(set, tactic.id, 7, 'oop', role)
    const changed = next.tactics[0]
    expect(changed.slots[7].oop.roleId).toBe(role)
    expect(changed.slots[7].ip).toEqual(tactic.slots[7].ip)
    expect(changed.slots.filter((_, index) => index !== 7)).toEqual(tactic.slots.filter((_, index) => index !== 7))
    expect(next.tactics[1]).toBe(other)
    expect(changed.source).toBe('user')
    // 입력은 바뀌지 않는다
    expect(set.tactics[0].slots[7].oop.roleId).not.toBe(role)
    expect(set.tactics[0].source).toBe('preset')
  })

  it('없는 전술이면 그대로 돌려준다', () => {
    expect(withBoardRole(set, 'none', 7, 'oop', role)).toBe(set)
  })

  it('프리셋 그대로면 달라지지 않았고, 역할을 바꿨거나 포메이션에서 시작하지 않았으면 달라졌다', () => {
    expect(changedFromPreset(tactic, FM26_CATALOG)).toBe(false)
    expect(changedFromPreset(withBoardRole(set, tactic.id, 7, 'oop', role).tactics[0], FM26_CATALOG)).toBe(true)
    expect(changedFromPreset(droppingWinger(), FM26_CATALOG)).toBe(true)
    expect(changedFromPreset({ ...tactic, preset: null }, FM26_CATALOG)).toBe(true)
  })
})

describe('역할만 고르기', () => {
  it('옛 14역할은 포지션 묶음 넷에 한 번씩 든다', () => {
    const groups = referenceRoleGroups(LEGACY_CATALOG)
    expect(groups.map((group) => group.label)).toEqual(['골키퍼', '수비', '미드필더', '공격'])
    const ids = groups.flatMap((group) => group.roles.map((role) => role.id))
    expect(ids).toHaveLength(ROLES.length)
    expect(new Set(ids).size).toBe(ROLES.length)
  })

  it('FM26은 공 소유 시 역할만 든다', () => {
    const ids = referenceRoleGroups(FM26_CATALOG).flatMap((group) => group.roles.map((role) => role.id))
    expect(ids.length).toBe(FM26_CATALOG.references('ip').length)
    expect(ids.every((id) => FM26_CATALOG.role(id)?.phase === 'ip')).toBe(true)
  })

  it('기억해 둔 역할이 지금 역할 목록에 없으면 목록의 첫 역할로 바꾼다', () => {
    expect(referenceRoleOf(LEGACY_CATALOG, 'cb')).toBe('cb')
    expect(referenceRoleOf(FM26_CATALOG, 'cb')).toBe(FM26_CATALOG.references('ip')[0].roleId)
    const known = FM26_CATALOG.references('ip')[3].roleId
    expect(referenceRoleOf(FM26_CATALOG, known)).toBe(known)
  })

  it('역할 하나의 주요 능력치는 옛 14역할에서 지금 계산과 같다', () => {
    for (const role of ROLES) expect(roleKeyAttributes(LEGACY_CATALOG, role.id, {})).toEqual(keyAttributesOf(role.id, {}))
    const keys = roleKeyAttributes(FM26_CATALOG, FM26_CATALOG.references('ip')[0].roleId, {})
    expect(keys.length).toBeGreaterThan(0)
    const split = splitKeys(keys)
    expect(split.core.length + split.support.length).toBe(keys.length)
  })
})

describe('shareText, boardViewOf', () => {
  it('비중을 적지 않은 전술은 기본값이고 그렇다고 알린다', () => {
    expect(shareText(presetTactic('4-2-3-1', FM26_CATALOG))).toEqual({ text: '공 소유 시 60 : 공 미소유 시 40', assumed: true })
    expect(shareText({ ...presetTactic('4-2-3-1', FM26_CATALOG), sharePct: 75 })).toEqual({ text: '공 소유 시 75 : 공 미소유 시 25', assumed: false })
  })

  it('기억해 둔 보기가 없거나 모르는 값이면 공 소유 시', () => {
    expect(boardViewOf('oop')).toBe('oop')
    expect(boardViewOf('ip')).toBe('ip')
    expect(boardViewOf('both')).toBe('ip')
    expect(boardViewOf(null)).toBe('ip')
  })
})
