/**
 * 화면이 전술을 읽고 그리는 데 쓰는 계산만 모은 곳(React 없음). 모든 화면이 여기서 같은 주 전술과 같은 역할 목록을 받는다:
 * 같은 선수는 어느 화면에서나 같은 점수이고, 한 화면에서 바꾼 전술이 다른 화면에도 그대로 걸린다.
 *
 * - 전술 맥락(tacticContextOf): 쓰는 역할 목록(카탈로그), 그 세이브의 전술 묶음, 주 전술.
 * - 경기장 배치(boardRows): 공 소유 시·공 미소유 시 보기마다 자리를 어느 줄 어느 위치에 놓을지와 자리 상자의 글.
 * - 역할 고르기(roleOptions, referenceRoleGroups): 그 칸·국면에서 고를 수 있는 역할과 '게임에서 확인 전' 표시.
 * - 비교 기준이 준비됐는지(normsReady), 공 소유 시 비중 글(shareText), 주요 능력치(roleKeyAttributes).
 */
import { activeCatalog } from '@shared/catalogs'
import { POSITION_GROUPS, profileKeyAttributes, type KeyAttribute } from '@shared/keyAttributes'
import { SHARE_SCALE } from '@shared/limits'
import type { RoleCatalog, RoleOverrides } from '@shared/roleCatalog'
import type { PositionKey } from '@shared/roles'
import { shareLabel, type Phase, type SlotProfile } from '@shared/slotProfile'
import { POSITION_LABEL, type SlotAnalysis, type TacticAnalysis } from '@shared/tactic'
import {
  cellPosition,
  currentSet,
  layoutRows,
  presetTactic,
  PRESET_IDS,
  saveKeyOf,
  sharePctOf,
  slotKindOf,
  withSlotRole,
  type Cell,
  type Lane,
  type Tactic,
  type TacticSet
} from '@shared/tacticModel'
import type { Settings } from '@shared/types'
import { slotScopeOf } from './slotStore'
import { lanesOf } from './tacticsBoard'

// ---------- 전술 맥락 ----------

/** 화면이 쓰는 전술 맥락: 쓰는 역할 목록, 이 세이브의 전술 묶음, 주 전술 */
export interface TacticContext {
  catalog: RoleCatalog
  /** 옛 14역할 목록을 쓰는가. 두 국면이 같아서 국면 고르기와 공 미소유 시 역할을 보이지 않는다 */
  legacy: boolean
  /** 세이브 파일 이름(전술 묶음을 저장하는 열쇠). 적용한 세이브가 없으면 null */
  saveKey: string | null
  set: TacticSet
  /** 주 전술: 대시보드, 전술판, 스쿼드, 영입 후보가 모두 이 전술로 계산한다 */
  tactic: Tactic
  /** 주 전술이 바뀌면 달라지는 글자(자료를 다시 청할 때를 안다) */
  signature: string
  /** 자리 번호가 뜻을 갖는 범위(자리 저장소의 참조에 적는다. 전술이나 포메이션이 바뀌면 달라진다) */
  slotScope: string
}

const cellKey = (cell: Cell): string => `${cell.line}.${cell.lane}`

/** 전술의 자리·역할·비중이 하나라도 바뀌면 달라지는 글자. 이름은 넣지 않는다(이름만 바꾼 것으로 점수가 달라지지 않는다) */
export function tacticSignature(tactic: Tactic): string {
  const slots = tactic.slots.map((slot) => `${cellKey(slot.ip.cell)}=${slot.ip.roleId}/${cellKey(slot.oop.cell)}=${slot.oop.roleId}`)
  return [tactic.id, tactic.catalog, sharePctOf(tactic), ...slots].join('|')
}

/** 설정과 적용한 세이브의 경로에서 전술 맥락을 만든다. 본체(주 전술을 쓰는 대시보드·기준 분포)와 같은 함수(currentSet)를 쓴다 */
export function tacticContextOf(settings: Settings, savePath: string | null | undefined): TacticContext {
  const catalog = activeCatalog(settings)
  const saveKey = saveKeyOf(savePath)
  const set = currentSet(settings, saveKey, catalog)
  const tactic = set.tactics.find((each) => each.id === set.mainId) ?? set.tactics[0]
  return { catalog, legacy: catalog.id === 'legacy14', saveKey, set, tactic, signature: tacticSignature(tactic), slotScope: slotScopeOf(tactic) }
}

// ---------- 경기장 배치 ----------

/** 경기장이 보여 주는 국면. 옛 14역할 목록에서는 두 국면이 같아 고르지 않는다 */
export type BoardView = Phase

export const BOARD_VIEW_LABEL: Record<BoardView, string> = { ip: '공 소유 시', oop: '공 미소유 시' }

export const BOARD_VIEW_OPTIONS: ReadonlyArray<{ value: BoardView; label: string; tip: string }> = [
  { value: 'ip', label: BOARD_VIEW_LABEL.ip, tip: '우리 팀이 공을 가졌을 때의 자리와 역할을 봅니다.' },
  { value: 'oop', label: BOARD_VIEW_LABEL.oop, tip: '상대가 공을 가졌을 때의 자리와 역할을 봅니다.' }
]

/** 글자로 온 보기 값을 고른다(이 PC에 기억해 둔 값을 읽을 때). 모르는 값이면 공 소유 시 */
export function boardViewOf(raw: string | null | undefined): BoardView {
  return raw === 'oop' ? 'oop' : 'ip'
}

/** 경기장에 놓는 자리 하나 */
export interface BoardSpot {
  slot: SlotAnalysis
  /** 이 보기에서의 포지션(자리를 놓는 곳) */
  position: PositionKey
  /** 가로 위치(경기장 폭의 %, 자리 가운데) */
  x: number
  /** 자리 이름("중앙 수비 1"). 이 보기의 포지션으로 짓는다 */
  label: string
  /** 이 보기의 역할 이름 */
  roleLabel: string
  /** 다른 국면에서 다른 칸으로 가는 자리이면 그 말("공 미소유 시에는 오른쪽 미드 자리"). 같은 칸이면 null */
  moved: string | null
}

/** 칸의 가로 위치(경기장 폭의 %). 가운데 칸이 고르지 않게 놓인 줄(직접 만든 전술)을 칸 그대로 그릴 때 쓴다 */
const LANE_X: Record<Lane, number> = { L: 11, CL: 31, C: 50, CR: 69, R: 89 }
const CENTRE: readonly Lane[] = ['CL', 'C', 'CR']

/** 가운데 칸이 고르게 놓였는가: 하나면 가운데, 둘이면 양옆, 셋이면 모두. 이런 줄은 보기 좋은 간격(lanesOf)으로 편다 */
function regularCentre(lanes: readonly Lane[]): boolean {
  const centre = lanes.filter((lane) => CENTRE.includes(lane))
  if (centre.length === 1) return centre[0] === 'C'
  if (centre.length === 2) return centre[0] === 'CL' && centre[1] === 'CR'
  return true
}

/**
 * 경기장의 줄들(위 = 공격 → 아래 = 골키퍼). 줄 안은 왼쪽 → 오른쪽.
 * 옛 전술(옛 14역할)은 옛 포메이션의 줄 그대로다(3-4-3은 측면 공격과 최전방이 한 줄). 그 밖의 전술은 고른 국면의 칸 배치에서 나온다:
 * 공 미소유 시 보기에서는 자리가 공 미소유 시 칸에 놓이고 그 국면의 포지션 이름과 역할을 적는다.
 * 숫자(적합도, 보강 필요도)는 어느 보기에서나 같은 값이다(자리의 두 국면을 함께 본 값이라 보기에 따라 달라지지 않는다).
 */
export function boardRows(analysis: TacticAnalysis, view: BoardView): BoardSpot[][] {
  const { tactic } = analysis
  if (tactic.source === 'legacy') {
    return analysis.formation.rows.map((_, rowIndex) => {
      const slots = analysis.slots.filter((each) => each.slot.row === rowIndex)
      const xs = lanesOf(slots.map((each) => each.slot.position))
      return slots.map((slot, at): BoardSpot => ({ slot, position: slot.slot.position, x: xs[at], label: slot.label, roleLabel: slot.roleLabel, moved: null }))
    })
  }
  const positionOf = (slot: SlotAnalysis): PositionKey => (view === 'oop' ? slot.slot.oopPosition : slot.slot.position)
  // 같은 포지션의 자리가 둘 이상이면 번호를 붙인다(전술의 자리 순서대로. 공 소유 시 보기에서는 분석의 이름과 같다)
  const total = new Map<PositionKey, number>()
  for (const slot of analysis.slots) total.set(positionOf(slot), (total.get(positionOf(slot)) ?? 0) + 1)
  const seen = new Map<PositionKey, number>()
  const labelOf = new Map<number, string>()
  for (const slot of analysis.slots) {
    const position = positionOf(slot)
    const nth = (seen.get(position) ?? 0) + 1
    seen.set(position, nth)
    labelOf.set(slot.slot.index, (total.get(position) ?? 1) > 1 ? `${POSITION_LABEL[position]} ${nth}` : POSITION_LABEL[position])
  }
  return layoutRows(tactic, view).map((indexes) => {
    const slots = indexes.map((index) => analysis.slots[index]).filter((slot): slot is SlotAnalysis => slot !== undefined)
    const lanes = slots.map((slot) => tactic.slots[slot.slot.index][view].cell.lane)
    const xs = regularCentre(lanes) ? lanesOf(slots.map(positionOf)) : lanes.map((lane) => LANE_X[lane])
    return slots.map((slot, at): BoardSpot => {
      const differs = slot.slot.oopPosition !== slot.slot.position
      const moved = !differs ? null : view === 'ip' ? `공 미소유 시에는 ${slot.oopPositionLabel} 자리` : `공 소유 시에는 ${slot.positionLabel} 자리`
      return {
        slot,
        position: positionOf(slot),
        x: xs[at],
        label: labelOf.get(slot.slot.index) ?? slot.label,
        roleLabel: view === 'oop' ? slot.oopRoleLabel : slot.roleLabel,
        moved
      }
    })
  })
}

// ---------- 비교 기준(기준 분포)이 준비됐는가 ----------

/** 없음(분석이 없다), 대신 값(일부 자리가 고정 기준으로 계산됐다: 아직 받는 중이거나 미리보기), 준비됨 */
export type NormsState = 'none' | 'fallback' | 'ready'

export function normsReady(analysis: TacticAnalysis | null): NormsState {
  if (!analysis) return 'none'
  return analysis.slots.some((slot) => slot.normSource === 'fallback') ? 'fallback' : 'ready'
}

// ---------- 공 소유 시 비중 ----------

/** 전술판 위에 적는 비중 글. 전술에 비중을 적지 않았으면(기본값) assumed가 참이다 */
export function shareText(tactic: Tactic): { text: string; assumed: boolean } {
  return { text: shareLabel(sharePctOf(tactic)), assumed: tactic.sharePct === null }
}

// ---------- 역할 고르기 ----------

export interface RoleOption {
  roleId: string
  label: string
  /** 이 칸에서 고를 수 있는지 게임에서 아직 확인하지 못한 역할(짐작하거나 이름으로 짠 목록) */
  unconfirmed: boolean
  /** 사용자가 만든 역할 */
  custom: boolean
}

/** 목록 끝에 붙이는 표시 */
export const UNCONFIRMED_WORD = '확인 전'
export const UNCONFIRMED_TIP = '이 칸에서 고를 수 있는 역할인지 게임에서 아직 확인하지 못했습니다. 게임의 역할 목록과 다를 수 있습니다.'

/**
 * 그 자리의 한 국면에서 고를 수 있는 역할(그 칸 종류·국면의 목록). 지금 고른 역할이 목록에 없으면(확인 전인 칸에 다른 역할을 둔 전술) 맨 뒤에 붙여
 * 고르기 칸이 지금 값을 보일 수 있게 한다.
 */
export function roleOptions(catalog: RoleCatalog, tactic: Tactic, index: number, phase: Phase): RoleOption[] {
  const spot = tactic.slots[index]?.[phase]
  const position = spot ? cellPosition(spot.cell) : null
  if (!spot || !position) return []
  const options = catalog.choicesAt(position, phase, slotKindOf(tactic, index, phase)).map(
    (choice): RoleOption => ({
      roleId: choice.roleId,
      label: catalog.role(choice.roleId)?.label ?? choice.roleId,
      unconfirmed: choice.evidence === 'inferred' || choice.evidence === 'unknown',
      custom: choice.evidence === 'user'
    })
  )
  if (!options.some((option) => option.roleId === spot.roleId)) {
    options.push({ roleId: spot.roleId, label: catalog.role(spot.roleId)?.label ?? spot.roleId, unconfirmed: true, custom: false })
  }
  return options
}

/** 고르기 칸에 적는 역할 이름: 확인 전이면 뒤에 표시를 붙인다 */
export function roleOptionText(option: RoleOption): string {
  return option.unconfirmed ? `${option.label} (확인 전)` : option.custom ? `${option.label} (사용자 역할)` : option.label
}

/** 전술판에서 자리의 한 국면 역할을 바꾼 묶음. 고친 전술은 출처가 사용자(user)가 된다(자리 순서는 그대로 둬서 고른 자리의 번호가 바뀌지 않는다) */
export function withBoardRole(set: TacticSet, tacticId: string, index: number, phase: Phase, roleId: string): TacticSet {
  const next = withSlotRole(set, tacticId, index, phase, roleId)
  if (next === set) return set
  return { ...next, tactics: next.tactics.map((tactic) => (tactic.id === tacticId ? { ...tactic, source: 'user' as const } : tactic)) }
}

/**
 * 이 전술이 시작한 포메이션의 기본에서 달라졌는가(자리를 옮겼거나 역할을 바꿨다). 달라졌으면 포메이션을 바꾸기 전에 물어본다:
 * 포메이션을 바꾸면 자리와 역할이 새 포메이션의 기본으로 다시 놓인다.
 */
export function changedFromPreset(tactic: Tactic, catalog: RoleCatalog): boolean {
  if (tactic.preset === null || !PRESET_IDS.includes(tactic.preset)) return true
  const fresh = presetTactic(tactic.preset, catalog)
  if (fresh.slots.length !== tactic.slots.length) return true
  return tactic.slots.some((slot, index) =>
    (['ip', 'oop'] as const).some((phase) => cellKey(slot[phase].cell) !== cellKey(fresh.slots[index][phase].cell) || slot[phase].roleId !== fresh.slots[index][phase].roleId)
  )
}

// ---------- 역할만 고르기(영입 후보의 '직접 고르기', 역할 가중치) ----------

export interface RoleGroup {
  id: string
  label: string
  roles: Array<{ id: string; label: string }>
}

const groupOfPosition = (position: PositionKey | undefined): string => POSITION_GROUPS.find((group) => position !== undefined && group.positions.includes(position))?.id ?? 'mid'

/**
 * 역할만 골라 찾을 때의 역할 목록(공 소유 시 역할. 옛 14역할은 모두)을 포지션 묶음(골키퍼, 수비, 미드필더, 공격)으로 나눈다.
 * 역할은 처음 적힌 포지션의 묶음에 한 번만 든다.
 */
export function referenceRoleGroups(catalog: RoleCatalog, phase: Phase = 'ip'): RoleGroup[] {
  const groups = POSITION_GROUPS.map((group): RoleGroup => ({ id: group.id, label: group.label, roles: [] }))
  for (const reference of catalog.references(phase)) {
    const group = groups.find((each) => each.id === groupOfPosition(reference.positions[0]))
    group?.roles.push({ id: reference.roleId, label: reference.label })
  }
  return groups.filter((group) => group.roles.length > 0)
}

/** 역할만 고르는 칸의 값. 기억해 둔 역할이 이 역할 목록에 없으면(다른 역할 체계에서 고른 값) 목록의 첫 역할 */
export function referenceRoleOf(catalog: RoleCatalog, roleId: string, phase: Phase = 'ip'): string {
  const references = catalog.references(phase)
  return references.some((reference) => reference.roleId === roleId) ? roleId : (references[0]?.roleId ?? roleId)
}

/** 역할 하나만 본 프로파일(두 국면이 같은 역할, 공 소유 시 비중 100). 포지션은 그 역할의 첫 포지션 */
export function roleProfile(catalog: RoleCatalog, roleId: string): SlotProfile {
  const position: PositionKey = catalog.role(roleId)?.positions[0] ?? 'DC'
  return { ip: { position, roleId }, oop: { position, roleId }, sharePct: SHARE_SCALE }
}

/** 역할 하나의 주요 능력치(무거운 것부터). 어느 역할 목록에서나 같은 함수로 낸다 */
export function roleKeyAttributes(catalog: RoleCatalog, roleId: string, overrides: RoleOverrides): KeyAttribute[] {
  return profileKeyAttributes(catalog, roleProfile(catalog, roleId), overrides)
}

/** 주요 능력치를 선수 정보 창이 받는 꼴(핵심과 도움)로 나눈다 */
export function splitKeys(keys: readonly KeyAttribute[]): { core: string[]; support: string[] } {
  return { core: keys.filter((key) => key.core).map((key) => key.id), support: keys.filter((key) => !key.core).map((key) => key.id) }
}
