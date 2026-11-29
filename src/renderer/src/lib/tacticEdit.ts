import { withJosa } from '@shared/korean'
import { SHARE_SCALE, TACTIC_NAME_MAX, TACTICS_PER_SAVE } from '@shared/limits'
import type { Evidence, RoleCatalog } from '@shared/roleCatalog'
import type { Phase } from '@shared/slotProfile'
import {
  blockingProblems,
  canonicalOrder,
  cellPosition,
  isBlocking,
  presetTactic,
  slotKindOf,
  validateTactic,
  validateTacticSet,
  type Cell,
  type Lane,
  type Line,
  type Tactic,
  type TacticProblem,
  type TacticSet,
  type TacticSlot
} from '@shared/tacticModel'

/**
 * 전술 편집기의 초안 상태와 동작(A-02, A-03). 화면도 React도 모르는 순수 모듈이고, 편집기(TacticEditor)가 이것으로 초안을 들고 고친다.
 * 모든 함수는 받은 값을 바꾸지 않고 새 값을 돌려준다(바뀐 곳만 새로 만들고 나머지는 같은 객체를 나눠 쓴다).
 *
 * 초안 = 고치는 중인 전술 + 시작할 때의 전술 + 되돌리기 목록. 시작은 프리셋(draftFromPreset), 저장된 전술 그대로(draftFromTactic),
 * 저장된 전술의 복사(draftFromCopy, 새 번호)다. 게임에서 가져온 전술도 draftFromTactic으로 연다.
 * 고치는 동작과 검사·저장은 초안(TacticDraft)을 받고, 읽기만 하는 도우미(roleOptions, freeCells, lineupOf, isKeeperSlot)는 전술(draft.tactic)을 받는다.
 *
 * 고치는 동작은 국면(공 소유 시, 공 미소유 시)마다 따로 돈다. 한 국면을 고쳐도 다른 국면은 그대로다.
 * - 자리를 더하거나 빼지 않는다. 자리 수는 늘 11이다. 골키퍼 자리는 두 국면 모두 골키퍼 칸에 고정이고, 다른 자리가 골키퍼 칸에 들어올 수도 없다.
 * - 자리는 같은 국면의 빈 칸으로 옮기거나(moveSlot), 다른 자리와 칸을 맞바꾼다(swapSlots). 겹치는 칸으로는 옮기지 못한다.
 * - 역할은 그 칸 종류·국면에서 고를 수 있는 목록(카탈로그의 choicesAt)에서만 고른다(chooseRole).
 *   칸이 바뀐 자리(옮긴 자리, 맞바꾼 자리, 같은 줄의 가운데 칸 수가 달라져 칸 종류가 바뀐 자리)의 역할이 새 칸의 목록에 없으면
 *   그 칸의 기본 역할로 바꾸고 무엇을 바꿨는지 알린다(adjustments). 칸 종류가 그대로인 자리의 역할은 건드리지 않는다.
 * - 거절한 동작은 받은 초안을 그대로(같은 객체) 돌려주고 까닭을 reason에 적는다. 이미 그 값이라 바뀌는 것이 없으면 reason 없이 그대로 돌려준다.
 * - 되돌리기: 바뀐 동작마다 이전 전술을 UNDO_LIMIT개까지 남긴다(거절·변화 없음은 남기지 않는다).
 * - 이 동작들로 고칠 수 없는 초안이 있다. 자리를 더하고 빼는 동작도, 골키퍼 칸에 들고 나는 동작도, 번호·출처·시작 프리셋·카탈로그를 바꾸는 동작도 없기 때문이다.
 *   골키퍼 칸이 없거나 둘이거나, 국면마다 골키퍼 자리가 다르거나, 자리 수가 11이 아닌 초안(코드 goalkeeper, slotCount)은 게임에서 가져온 전술에서만 온다
 *   (currentSet은 이런 전술이 든 저장 묶음을 쓰지 않는다). 번호·출처·시작 프리셋·카탈로그가 틀린 초안(코드 id, source, preset, catalog)은 손으로 고친 설정에서 온다.
 *   checkDraft의 blocking에 이 여섯 코드 가운데 하나가 있으면 화면은 자리를 가리키며 고치라고 하지 말고 프리셋에서 다시 시작하기(draftFromPreset)를 권한다.
 *
 * 검사(checkDraft)와 저장(saveDraft)
 * - 저장은 막는 문제가 하나도 없을 때만이다. 필드 10 + 골키퍼 1(A-02)은 validateTactic이 지키고(자리 11개, 국면마다 골키퍼 칸 하나, 골키퍼 자리는 두 국면 모두
 *   골키퍼 칸), 세이브마다 전술 3개(A-03)는 validateTacticSet이 지킨다. 막는 까닭은 번호·국면이 붙은 자료(TacticProblem)로 돌려주어 화면이 그 자리에 보인다.
 *   게임에서 확인 전인 칸의 알림(level 'note')은 막지 않고 notes에 따로 둔다.
 * - 저장할 전술은 finalTactic이 만든다: 이름 앞뒤 공백을 떼고, 고쳤으면 출처를 user로 하고 canonicalOrder로 자리를 다시 놓는다.
 *   고치지 않았으면 출처도 자리 순서도 그대로다(출처와 상관없이. 자리 순서가 배정의 동점 처리 순서라서 고치지 않고 저장해도 전술이 바뀌면 안 된다).
 *   고치는 동안에는 자리 번호가 바뀌지 않는다. 저장소(tacticsSave)는 자리 순서를 정하지 않으므로 이 순서가 저장된 순서다.
 * - 묶음에 이미 3개가 있으면 새 전술(4번째)은 저장할 수 없다(저장된 전술을 고치는 것은 된다). 바꿀 전술을 지우려면 화면이 removeTactic(묶음, 번호)으로
 *   먼저 지운 묶음을 saveDraft에 준다.
 *
 * 숫자: 비중 0~100(SHARE_SCALE), 이름 길이(TACTIC_NAME_MAX), 전술 3개(TACTICS_PER_SAVE)는 shared/limits.ts의 구조 상수다.
 * 아래 두 값(비중 눈금 5, 되돌리기 개수)은 화면 편의 값이라 점수와 상관없다.
 *
 * 편집기가 쓰는 모양(시계도 난수도 이 모듈 밖에서 준다):
 *   const set = currentSet(settings, saveKey, catalog)
 *   let draft = base ? draftFromTactic(base) : draftFromPreset(presetId, catalog, uniqueTacticId(set, Date.now()))
 *   const result = moveSlot(draft, catalog, 'oop', index, cell)   // 다른 동작도 같은 꼴이다. draft = result.draft, 거절한 까닭은 result.reason, 함께 바꾼 것은 result.adjustments
 *   const check = checkDraft(draft, catalog, set)                // check.canSave, check.blocking(자리·국면이 붙은 까닭), check.notes
 *   const saved = saveDraft(draft, catalog, set)                 // saved.ok이면 api.tacticsSave(saveKey, saved.set)
 * 초안은 JSON으로 쓰고 읽을 수 있는 순수한 자료라서 화면이 사라져도 남겨 둘 수 있다.
 */

/** 비중을 고르는 눈금(5씩). 전술은 0~100의 어떤 정수든 받지만(validateTactic) 편집기는 이 눈금으로만 바꾼다 */
export const SHARE_STEP = 5
/** 되돌리기로 남기는 이전 전술의 수. 넘으면 가장 오래된 것부터 잊는다 */
export const UNDO_LIMIT = 50

const PHASES: readonly Phase[] = ['ip', 'oop']
/** 화면 글의 국면 이름(게임 한국어판 그대로) */
const PHASE_NAME: Record<Phase, string> = { ip: '공 소유 시', oop: '공 미소유 시' }
/** 칸 격자의 차례: 줄은 위(공격)에서 아래(골키퍼)로, 줄 안은 왼쪽에서 오른쪽으로 */
const GRID_LINES: readonly Line[] = ['ST', 'AM', 'M', 'DM', 'D', 'GK']
const GRID_LANES: readonly Lane[] = ['L', 'CL', 'C', 'CR', 'R']
/** 묶음 검사(validateTacticSet)가 알리는 문제 가운데 편집기가 막는 데 쓰는 것(전술 하나의 문제는 validateTactic으로 따로 본다) */
const SET_LEVEL_CODES: ReadonlySet<string> = new Set(['tacticCount', 'duplicateId', 'mainId'])

const NO_SLOT = '없는 자리입니다.'
const NO_CELL = '그런 칸은 없습니다.'
const KEEPER_FIXED = '골키퍼는 골키퍼 칸에서 옮길 수 없습니다.'
const KEEPER_SWAP = '골키퍼는 다른 자리와 바꿀 수 없습니다.'
const KEEPER_CELL = '골키퍼 칸에는 골키퍼만 놓을 수 있습니다.'
const OCCUPIED = '이미 다른 자리가 있는 칸입니다. 빈 칸으로 옮기거나 그 자리와 맞바꿔 주세요.'
const BAD_CELL = '칸이 올바르지 않은 자리는 바꿀 수 없습니다. 빈 칸으로 옮겨 주세요.'
const NAME_EMPTY = '전술 이름을 비워 둘 수 없습니다.'
const NAME_LONG = `전술 이름은 ${TACTIC_NAME_MAX}글자까지 쓸 수 있습니다.`
const SHARE_BAD = `공 소유 시 비중은 0부터 ${SHARE_SCALE}까지 ${SHARE_STEP}씩 고를 수 있습니다.`
const LIMIT_TEXT = `전술은 세이브마다 ${TACTICS_PER_SAVE}개까지 저장할 수 있습니다. 저장된 전술 하나를 먼저 지워 주세요.`

// ---------- 타입 ----------

/** 편집기의 초안: 고치는 중인 전술, 시작할 때의 전술, 되돌리기 목록 */
export interface TacticDraft {
  /** 고치는 중인 전술. 고치는 동안 자리 순서(번호)는 그대로다 */
  tactic: Tactic
  /** 시작할 때의 전술(고쳤는지 가를 때 쓴다) */
  initial: Tactic
  /** 이전 전술들. 가장 최근 것이 맨 끝이고, UNDO_LIMIT개까지다 */
  history: Tactic[]
}

/** 고치는 동작 하나의 결과 */
export interface EditResult {
  /** 고친 뒤의 초안. 거절했거나 바뀐 것이 없으면 받은 초안 그대로(같은 객체) */
  draft: TacticDraft
  /** 실제로 바뀌었는가 */
  changed: boolean
  /** 거절한 까닭(화면에 그대로 보일 수 있는 글). 거절하지 않았으면 없다 */
  reason?: string
  /** 규칙에 따라 함께 바꾼 것(예: 새 칸에서 고를 수 없는 역할을 기본 역할로 바꿈). 화면이 알리는 글 */
  adjustments: string[]
}

/** 역할 고르기 목록의 한 줄 */
export interface RoleOption {
  roleId: string
  label: string
  short?: string
  /** 이 칸 종류의 목록에서 이 역할의 근거(카탈로그 그대로) */
  evidence: Evidence
  /** 게임에서 확인 전(근거가 inferred·unknown)인가. 화면이 "게임에서 확인 전"을 붙인다. 근거가 app(옛 14역할)·user(사용자 역할)인 것은 확인할 게임 자료가 없어 아니다 */
  unconfirmed: boolean
  /** 지금 이 자리의 역할인가 */
  current: boolean
}

export interface PhaseLineup {
  keepers: number
  outfield: number
}
/** 선수 구성: 자리 수와 국면마다 골키퍼 칸·필드 칸의 수(올바르지 않은 칸은 세지 않는다). 올바른 전술은 11 = 골키퍼 1 + 필드 10이다 */
export interface Lineup {
  slots: number
  ip: PhaseLineup
  oop: PhaseLineup
}

export interface DraftCheck {
  /** 저장을 막는 문제(자리 번호와 국면이 붙어 있다). 비어 있어야 저장할 수 있다 */
  blocking: TacticProblem[]
  /** 막지 않고 알리는 것(게임에서 확인 전인 칸의 역할 등) */
  notes: TacticProblem[]
  lineup: Lineup
  /** 묶음을 주었을 때만: 같은 번호의 전술을 바꾸면 'replace', 새 전술로 더하면 'add' */
  mode: 'replace' | 'add' | null
  canSave: boolean
}

export interface SaveResult {
  ok: boolean
  /** 저장할 묶음(ok일 때만). 이것을 tacticsSave로 보낸다 */
  set?: TacticSet
  /** 묶음에 넣은 전술(ok일 때만). finalTactic과 같다 */
  tactic?: Tactic
  mode: 'replace' | 'add'
  /** 막은 까닭(ok가 아닐 때) */
  problems: TacticProblem[]
}

// ---------- 안쪽 도우미 ----------

const sameCell = (a: Cell | undefined, b: Cell | undefined): boolean => a?.line === b?.line && a?.lane === b?.lane
const isKeeperCell = (cell: Cell | undefined): boolean => !!cell && cellPosition(cell) === 'GK'
const labelOf = (catalog: RoleCatalog, roleId: string): string => catalog.role(roleId)?.label ?? String(roleId)

/** 국면과 번호가 올바르고 그 국면의 칸이 있는 자리. 아니면 null */
function slotAt(tactic: Tactic, phase: Phase, index: number): TacticSlot | null {
  if (phase !== 'ip' && phase !== 'oop') return null
  if (!Number.isInteger(index) || index < 0) return null
  const slot = tactic.slots?.[index]
  return slot?.[phase]?.cell ? slot : null
}

function withSpot(slot: TacticSlot, phase: Phase, spot: { cell: Cell; roleId: string }): TacticSlot {
  return phase === 'ip' ? { ...slot, ip: spot } : { ...slot, oop: spot }
}

function withSlot(tactic: Tactic, index: number, slot: TacticSlot): Tactic {
  const slots = tactic.slots.slice()
  slots[index] = slot
  return { ...tactic, slots }
}

/** 글자 수는 코드 포인트로 센다(validateTactic과 같다) */
const fitName = (text: string): string => Array.from(text.trim()).slice(0, TACTIC_NAME_MAX).join('').trim()

const COPY_SUFFIX = ' 복사'
/** "<이름> 복사". 이름이 길면 이름을 줄여서 "복사"가 남게 한다(한도 안에서) */
const copyName = (name: string): string => {
  const room = TACTIC_NAME_MAX - Array.from(COPY_SUFFIX).length
  return `${Array.from(name.trim()).slice(0, room).join('').trimEnd()}${COPY_SUFFIX}`.trim()
}

/** 칸·역할·비중·이름만 견준다(출처는 보지 않는다. 출처는 저장할 때 정한다) */
function shapeOf(tactic: Tactic): string[] {
  return (Array.isArray(tactic.slots) ? tactic.slots : []).flatMap((slot) => PHASES.map((phase) => `${slot?.[phase]?.cell?.line}/${slot?.[phase]?.cell?.lane}/${slot?.[phase]?.roleId}`))
}
function sameContent(a: Tactic, b: Tactic): boolean {
  if (a === b) return true
  if (a.id !== b.id || a.name !== b.name || a.preset !== b.preset || a.sharePct !== b.sharePct || a.catalog !== b.catalog) return false
  const x = shapeOf(a)
  const y = shapeOf(b)
  return x.length === y.length && x.every((text, at) => text === y[at])
}

const unchanged = (draft: TacticDraft): EditResult => ({ draft, changed: false, adjustments: [] })
const rejected = (draft: TacticDraft, reason: string): EditResult => ({ draft, changed: false, reason, adjustments: [] })

/** 바뀐 전술을 초안에 넣는다: 이전 전술을 되돌리기 목록 끝에 남기고 UNDO_LIMIT개까지만 둔다 */
function commit(draft: TacticDraft, tactic: Tactic, adjustments: string[] = []): EditResult {
  return { draft: { ...draft, tactic, history: [...draft.history, draft.tactic].slice(-UNDO_LIMIT) }, changed: true, adjustments }
}

/** 근거가 게임에서 확인 전인가(전술 추천 탐색이 세는 것과 같다: inferred, unknown) */
export function isUnconfirmedEvidence(evidence: Evidence): boolean {
  return evidence === 'inferred' || evidence === 'unknown'
}

// ---------- 시작 ----------

/** 저장된 값과 나눠 쓰지 않게 복사하고 이름 앞뒤 공백을 뗀다 */
function begin(tactic: Tactic): TacticDraft {
  const own = structuredClone(tactic)
  if (typeof own.name === 'string') own.name = own.name.trim()
  return { tactic: own, initial: own, history: [] }
}

/** 프리셋(포메이션)에서 시작한다. 번호는 묶음에 없는 것을 준다(uniqueTacticId). 모르는 프리셋은 맨 앞(4-2-3-1)이다 */
export function draftFromPreset(presetId: string, catalog: RoleCatalog, id: string): TacticDraft {
  return begin(presetTactic(presetId, catalog, id))
}

/** 저장된 전술(또는 게임에서 가져온 전술)을 번호 그대로 연다. 저장하면 묶음 안의 같은 번호 전술을 바꾼다(묶음에 없으면 새 전술이다) */
export function draftFromTactic(tactic: Tactic): TacticDraft {
  return begin(tactic)
}

/**
 * 저장된 전술을 새 번호로 복사해 시작한다. 이름을 주지 않으면 "<이름> 복사"다(이름 길이 한도 안에서). 출처와 시작 프리셋은 그대로다.
 * 번호는 묶음에 없는 것을 줘야 한다(uniqueTacticId). 묶음에 있는 번호를 주면 저장할 때 그 전술을 바꾸게 된다.
 */
export function draftFromCopy(tactic: Tactic, id: string, name?: string): TacticDraft {
  const given = typeof name === 'string' ? fitName(name) : ''
  return begin({ ...tactic, id, name: given || copyName(tactic.name) })
}

/**
 * 묶음에 없는 새 전술 번호: `user:<stamp>`, 이미 있으면 뒤에 -2, -3을 붙인다.
 * stamp는 부르는 쪽이 준다(예: 지금 시각). 이 모듈은 시계도 난수도 모르기 때문이다. 전술을 지우고 새로 만들어도 번호가 겹치지 않게 시각을 주는 것이 좋다.
 */
export function uniqueTacticId(set: TacticSet, stamp: string | number): string {
  const taken = new Set(set.tactics.map((tactic) => tactic.id))
  const base = `user:${stamp}`
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

// ---------- 읽기 ----------

/** 시작할 때와 다르게 고쳤는가(고쳤다가 되돌려 같아졌으면 아니다) */
export function isDirty(draft: TacticDraft): boolean {
  return !sameContent(draft.tactic, draft.initial)
}

export const canUndo = (draft: TacticDraft): boolean => draft.history.length > 0

/** 이 자리가 그 국면에서 골키퍼 칸에 있는가(골키퍼 자리는 옮기거나 바꿀 수 없다) */
export function isKeeperSlot(tactic: Tactic, phase: Phase, index: number): boolean {
  const slot = slotAt(tactic, phase, index)
  return !!slot && isKeeperCell(slot[phase].cell)
}

/** 그 국면에서 자리를 옮겨 놓을 수 있는 빈 칸(올바른 칸 가운데 골키퍼 칸이 아니고 다른 자리가 없는 것). 위 → 아래, 왼쪽 → 오른쪽 */
export function freeCells(tactic: Tactic, phase: Phase): Cell[] {
  if (phase !== 'ip' && phase !== 'oop') return []
  const cells: Cell[] = []
  for (const line of GRID_LINES) {
    for (const lane of GRID_LANES) {
      const cell: Cell = { line, lane }
      const position = cellPosition(cell)
      if (position === null || position === 'GK') continue
      if (tactic.slots.some((slot) => sameCell(slot?.[phase]?.cell, cell))) continue
      cells.push(cell)
    }
  }
  return cells
}

/**
 * 이 자리의 그 국면에서 고를 수 있는 역할: 그 칸 종류·국면의 목록(카탈로그의 choicesAt) 그대로, 목록 순서대로.
 * 칸이 올바르지 않거나 없는 자리면 빈 목록이다.
 */
export function roleOptions(tactic: Tactic, catalog: RoleCatalog, phase: Phase, index: number): RoleOption[] {
  const slot = slotAt(tactic, phase, index)
  const position = slot ? cellPosition(slot[phase].cell) : null
  if (!slot || !position) return []
  const current = slot[phase].roleId
  return catalog.choicesAt(position, phase, slotKindOf(tactic, index, phase)).map((choice): RoleOption => {
    const role = catalog.role(choice.roleId)
    return {
      roleId: choice.roleId,
      label: role?.label ?? choice.roleId,
      ...(role?.short ? { short: role.short } : {}),
      evidence: choice.evidence,
      unconfirmed: isUnconfirmedEvidence(choice.evidence),
      current: choice.roleId === current
    }
  })
}

/** 선수 구성의 수(올바르지 않은 칸은 세지 않는다). 모양이 틀린 전술에도 죽지 않는다 */
export function lineupOf(tactic: Tactic): Lineup {
  const slots = Array.isArray(tactic.slots) ? tactic.slots : []
  const count = (phase: Phase): PhaseLineup => {
    const found: PhaseLineup = { keepers: 0, outfield: 0 }
    for (const slot of slots) {
      const cell = slot?.[phase]?.cell
      const position = cell ? cellPosition(cell) : null
      if (position === 'GK') found.keepers++
      else if (position !== null) found.outfield++
    }
    return found
  }
  return { slots: slots.length, ip: count('ip'), oop: count('oop') }
}

// ---------- 칸 옮기기와 바꾸기 ----------

/**
 * 칸 종류가 바뀐 자리의 역할을 새 칸의 목록에 맞춘다. 칸 종류(slotKindOf)가 앞과 달라진 자리만 보고, 그 자리의 역할이 새 목록에 있으면 그대로 두고
 * 없으면 그 칸의 기본 역할로 바꾼다. 칸을 옮긴 자리, 맞바꾼 자리뿐 아니라 같은 줄의 가운데 칸 수가 달라져 칸 종류가 바뀐 이웃 자리도 이렇게 본다
 * (예: 가운데 수비 셋이 둘이 되면 DC.trio.side가 DC.pair가 된다). 칸 종류가 그대로인 자리는 역할이 목록 밖이어도(게임에서 가져온 것) 건드리지 않는다.
 */
function refit(before: Tactic, after: Tactic, catalog: RoleCatalog, phase: Phase): { tactic: Tactic; adjustments: string[] } {
  const slots = after.slots.slice()
  const adjustments: string[] = []
  after.slots.forEach((slot, index) => {
    const kind = slotKindOf(after, index, phase)
    if (slotKindOf(before, index, phase) === kind) return
    const position = cellPosition(slot[phase].cell)
    if (!position) return
    const current = slot[phase].roleId
    if (catalog.choicesAt(position, phase, kind).some((choice) => choice.roleId === current)) return
    const fallback = catalog.defaultRole(position, phase, kind)
    if (!fallback || fallback === current) return
    slots[index] = withSpot(slot, phase, { ...slot[phase], roleId: fallback })
    const role = `${index + 1}번째 자리의 ${PHASE_NAME[phase]} 역할 ${withJosa(labelOf(catalog, current), '은/는')}`
    const to = withJosa(labelOf(catalog, fallback), '으로/로')
    // 칸을 옮기지 않은 이웃 자리는 "새 칸"이 아니라 같은 줄의 자리 수가 바뀐 탓이라고 알린다
    adjustments.push(
      sameCell(before.slots[index]?.[phase]?.cell, slot[phase].cell)
        ? `같은 줄의 가운데 자리 수가 바뀌어 ${role} 이 칸에서 고를 수 없게 되어 ${to} 바꿨습니다.`
        : `${role} 새 칸에서 고를 수 없어 ${to} 바꿨습니다.`
    )
  })
  return { tactic: adjustments.length > 0 ? { ...after, slots } : after, adjustments }
}

function commitMoved(draft: TacticDraft, catalog: RoleCatalog, phase: Phase, next: Tactic): EditResult {
  const fitted = refit(draft.tactic, next, catalog, phase)
  return commit(draft, fitted.tactic, fitted.adjustments)
}

/**
 * 자리 하나를 그 국면의 빈 칸으로 옮긴다. 다른 국면은 그대로다.
 * 거절: 없는 자리, 골키퍼 자리(골키퍼 칸에 고정), 없는 칸, 골키퍼 칸(골키퍼만 놓을 수 있다), 다른 자리가 있는 칸(서로 바꾸려면 swapSlots).
 */
export function moveSlot(draft: TacticDraft, catalog: RoleCatalog, phase: Phase, index: number, to: Cell): EditResult {
  const slot = slotAt(draft.tactic, phase, index)
  if (!slot) return rejected(draft, NO_SLOT)
  const here = slot[phase].cell
  if (sameCell(here, to)) return unchanged(draft)
  if (isKeeperCell(here)) return rejected(draft, KEEPER_FIXED)
  const position = to ? cellPosition(to) : null
  if (position === null) return rejected(draft, NO_CELL)
  if (position === 'GK') return rejected(draft, KEEPER_CELL)
  if (draft.tactic.slots.some((other, at) => at !== index && sameCell(other?.[phase]?.cell, to))) return rejected(draft, OCCUPIED)
  const moved = withSlot(draft.tactic, index, withSpot(slot, phase, { ...slot[phase], cell: { line: to.line, lane: to.lane } }))
  return commitMoved(draft, catalog, phase, moved)
}

/**
 * 두 자리가 그 국면의 칸을 맞바꾼다(역할은 각자 가지고 가고, 새 칸에서 고를 수 없으면 기본 역할로 바뀐다). 다른 국면은 그대로다.
 * 거절: 없는 자리, 골키퍼 자리가 끼어 있음, 칸이 올바르지 않은 자리가 끼어 있음. 같은 자리끼리나 같은 칸끼리는 바뀌는 것이 없다.
 */
export function swapSlots(draft: TacticDraft, catalog: RoleCatalog, phase: Phase, a: number, b: number): EditResult {
  const first = slotAt(draft.tactic, phase, a)
  const second = slotAt(draft.tactic, phase, b)
  if (!first || !second) return rejected(draft, NO_SLOT)
  if (a === b) return unchanged(draft)
  const cellA = first[phase].cell
  const cellB = second[phase].cell
  if (isKeeperCell(cellA) || isKeeperCell(cellB)) return rejected(draft, KEEPER_SWAP)
  if (cellPosition(cellA) === null || cellPosition(cellB) === null) return rejected(draft, BAD_CELL)
  if (sameCell(cellA, cellB)) return unchanged(draft)
  let next = withSlot(draft.tactic, a, withSpot(first, phase, { ...first[phase], cell: { line: cellB.line, lane: cellB.lane } }))
  next = withSlot(next, b, withSpot(second, phase, { ...second[phase], cell: { line: cellA.line, lane: cellA.lane } }))
  return commitMoved(draft, catalog, phase, next)
}

// ---------- 역할, 비중, 이름 ----------

/** 자리의 그 국면 역할을 고른다. roleOptions의 목록에 있는 역할만 받는다(다른 국면·다른 포지션·다른 칸 종류의 역할은 거절) */
export function chooseRole(draft: TacticDraft, catalog: RoleCatalog, phase: Phase, index: number, roleId: string): EditResult {
  const slot = slotAt(draft.tactic, phase, index)
  if (!slot) return rejected(draft, NO_SLOT)
  if (slot[phase].roleId === roleId) return unchanged(draft)
  if (!roleOptions(draft.tactic, catalog, phase, index).some((option) => option.roleId === roleId)) {
    return rejected(draft, `이 칸에서는 ${PHASE_NAME[phase]} 역할로 ${withJosa(labelOf(catalog, roleId), '을/를')} 고를 수 없습니다.`)
  }
  return commit(draft, withSlot(draft.tactic, index, withSpot(slot, phase, { ...slot[phase], roleId })))
}

/**
 * 공 소유 시 비중. 0부터 100까지 SHARE_STEP(5)씩만 받는다(0과 100은 받고 101과 7은 거절). null이면 대장의 기본값을 따른다.
 */
export function setShare(draft: TacticDraft, sharePct: number | null): EditResult {
  if (sharePct !== null && !(Number.isInteger(sharePct) && sharePct >= 0 && sharePct <= SHARE_SCALE && sharePct % SHARE_STEP === 0)) return rejected(draft, SHARE_BAD)
  // -0은 0으로 둔다(저장했다 읽은 값과 같게)
  const next = sharePct === null ? null : sharePct + 0
  if (draft.tactic.sharePct === next) return unchanged(draft)
  return commit(draft, { ...draft.tactic, sharePct: next })
}

/** 이름. 앞뒤 공백을 떼고, 비었거나 TACTIC_NAME_MAX(40)글자를 넘으면 거절한다(글자 수는 코드 포인트로 센다) */
export function setName(draft: TacticDraft, name: string): EditResult {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (trimmed.length === 0) return rejected(draft, NAME_EMPTY)
  if (Array.from(trimmed).length > TACTIC_NAME_MAX) return rejected(draft, NAME_LONG)
  if (draft.tactic.name === trimmed) return unchanged(draft)
  return commit(draft, { ...draft.tactic, name: trimmed })
}

/** 바로 앞 동작을 되돌린다. 되돌릴 것이 없으면 받은 초안 그대로다 */
export function undo(draft: TacticDraft): TacticDraft {
  if (draft.history.length === 0) return draft
  return { ...draft, tactic: draft.history[draft.history.length - 1], history: draft.history.slice(0, -1) }
}

// ---------- 검사와 저장 ----------

const placement = (set: TacticSet, id: string): 'replace' | 'add' => (set.tactics.some((tactic) => tactic.id === id) ? 'replace' : 'add')

/** 묶음에 전술을 넣어 본 묶음. 'add'는 3개 한도를 지키지 않고 그대로 더한다(한도는 validateTacticSet이 가린다) */
const placed = (set: TacticSet, tactic: Tactic, mode: 'replace' | 'add'): TacticSet => ({
  ...set,
  tactics: mode === 'replace' ? set.tactics.map((each) => (each.id === tactic.id ? tactic : each)) : [...set.tactics, tactic]
})

/**
 * 지금 초안을 저장할 수 있는지 본다. 문제의 자리 번호는 초안의 자리 번호(고치는 동안 바뀌지 않는다)다.
 * 묶음(set)을 주면 이 전술이 묶음에 들어갈 수 있는지도 본다(validateTacticSet: 같은 번호가 있으면 바꾸기, 없으면 새 전술로 더하기이고, 4번째 전술은 막는다).
 * 이 전술 자신의 문제는 위에서 이미 모았으므로, 이 전술에 문제가 있는 동안에는 묶음이 알리는 것 가운데 묶음 수준의 문제(전술 수, 번호 겹침, 주 전술)만 더한다.
 * 이 전술이 멀쩡하면 묶음이 알리는 것을 모두 더한다(다른 전술의 문제, 묶음의 역할 목록이 다름). 그래서 canSave는 saveDraft가 되는지와 늘 같다.
 */
export function checkDraft(draft: TacticDraft, catalog: RoleCatalog, set?: TacticSet): DraftCheck {
  const found = validateTactic(draft.tactic, catalog)
  const blocking = blockingProblems(found)
  const notes = found.filter((problem) => !isBlocking(problem))
  let mode: DraftCheck['mode'] = null
  if (set) {
    mode = placement(set, draft.tactic.id)
    const ofSet = validateTacticSet(placed(set, draft.tactic, mode), catalog)
    const wanted = blocking.length === 0 ? ofSet : ofSet.filter((problem) => SET_LEVEL_CODES.has(problem.code))
    for (const problem of wanted) blocking.push(problem.code === 'tacticCount' ? { ...problem, message: LIMIT_TEXT } : problem)
  }
  return { blocking, notes, lineup: lineupOf(draft.tactic), mode, canSave: blocking.length === 0 }
}

/**
 * 저장할 전술: 이름 앞뒤 공백을 뗀다. 시작할 때와 다르게 고쳤으면 출처를 user로 바꾸고 자리를 정한 순서(canonicalOrder)로 다시 놓는다.
 * 고치지 않았으면 출처도 자리 순서도 그대로다. 출처가 무엇이든(프리셋, 옛 전술, 게임에서 가져온 것, 설정 이전이나 전술 추천이 옛 FORMATIONS 순서 그대로 만든 user 전술)
 * 자리 순서가 곧 배정의 동점 처리 순서이고 {tacticId, index} 참조의 번호라서, 고치지 않고 저장해도 전술이 바뀌지 않게 한다.
 * 초안과 객체를 나눠 쓰지 않는 복사본이다.
 */
export function finalTactic(draft: TacticDraft): Tactic {
  const tactic: Tactic = { ...structuredClone(draft.tactic), name: draft.tactic.name.trim() }
  if (!isDirty(draft)) return tactic
  return canonicalOrder({ ...tactic, source: 'user' })
}

/**
 * 초안을 묶음에 넣은 새 묶음을 만든다(저장할 묶음. 이것을 tacticsSave로 보낸다). 막는 문제가 있거나 묶음이 받아 주지 않으면 ok가 아니고 묶음도 없다
 * (checkDraft가 된다고 할 때만 저장한다. 본체도 저장할 때 validateTacticSet으로 다시 검사한다).
 * 같은 번호의 전술이 묶음에 있으면 그 자리를 바꾸고(주 전술은 그대로), 없으면 끝에 더한다(주 전술은 그대로, 3개가 차 있으면 거절).
 */
export function saveDraft(draft: TacticDraft, catalog: RoleCatalog, set: TacticSet): SaveResult {
  const check = checkDraft(draft, catalog, set)
  const mode = placement(set, draft.tactic.id)
  if (!check.canSave) return { ok: false, mode, problems: check.blocking }
  const tactic = finalTactic(draft)
  return { ok: true, set: placed(set, tactic, mode), tactic, mode, problems: [] }
}
