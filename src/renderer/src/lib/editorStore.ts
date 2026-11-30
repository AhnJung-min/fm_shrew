import { useSyncExternalStore } from 'react'
import { EDITOR_FIELD_LABEL, type EditorApplyReport, type EditorField, type EditorPlayerResult } from '@shared/connect'
import type { EditorEdit, EditorPlayer } from '@shared/world'
import { formatTime } from './format'

/**
 * 에디터에서 고치는 중인 값을 담아 두는 곳(A-15). 화면(Editor)이 사라져도 남아서, 다른 화면에 갔다 와도 고친 값이 그대로다.
 * "게임에 반영"으로 들어간 선수나 사용자가 버린 선수만 비워진다. 앱을 끄면 사라진다(화면 안에서만 산다).
 */

/** 고치는 중인 값. 능력치는 저장값(1~100) 그대로 들고 있다 */
export interface Draft {
  ca: number
  pa: number
  positions: number[]
  attributes: number[]
}

/** 한 선수의 원래 값(고치기 시작할 때의 값)과 고치는 중인 값 */
export interface PendingEntry {
  player: EditorPlayer
  draft: Draft
}

/** 가장 최근에 게임에 반영한 일(C-25). 반영한 뒤 "게임에서 저장했는가"를 따라가는 한 줄의 바탕이다 */
export interface LastApply {
  /** 반영한 때(ISO) */
  at: string
  /** 값이 하나라도 들어간 선수 수 */
  players: number
  /** 들어간 칸 수(항목마다 고친 칸을 센다: 현재·잠재 능력은 한 칸씩, 포지션과 능력치는 고친 만큼) */
  cells: number
  /** 어느 세이브에서 고친 것인가. 다른 세이브를 적용하면 이 줄은 비워진다 */
  savePath: string
}

export interface EditorState {
  /** 선수 고유 번호 → 고치는 중인 것 */
  pending: ReadonlyMap<number, PendingEntry>
  /** 가장 최근 "게임에 반영"의 선수·항목별 결과. 없으면 null */
  report: EditorApplyReport | null
  /** 가장 최근에 값이 들어간 "게임에 반영". 아직 반영한 적이 없으면 null. 고친 값을 모두 버려도 남는다(게임에 들어간 것은 그대로다) */
  lastApply: LastApply | null
  /** 이 세이브(경로)의 선수들에 대한 수정이다. 다른 세이브를 적용하면 비운다 */
  scope: string
}

const sameList = (a: number[], b: number[]): boolean => a.length === b.length && a.every((value, i) => value === b[i])

/** 두 목록에서 값이 다른 자리의 수(길이가 다르면 모자란 자리도 다른 것으로 센다) */
function differing(a: readonly number[], b: readonly number[]): number {
  let count = 0
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) count++
  return count
}

/** 항목마다 고친 칸 수 */
function cellsByField(player: EditorPlayer, draft: Draft): Record<EditorField, number> {
  return {
    ca: draft.ca !== player.ca ? 1 : 0,
    pa: draft.pa !== player.pa ? 1 : 0,
    positions: differing(draft.positions, player.positions),
    attributes: differing(draft.attributes, player.attributes)
  }
}

export const draftOf = (player: EditorPlayer): Draft => ({
  ca: player.ca,
  pa: player.pa,
  positions: [...player.positions],
  attributes: [...player.attributes]
})

export function isChanged(player: EditorPlayer, draft: Draft): boolean {
  return draft.ca !== player.ca || draft.pa !== player.pa || !sameList(draft.positions, player.positions) || !sameList(draft.attributes, player.attributes)
}

/** 고친 항목만 담은 보낼 값 */
export function toEdit(player: EditorPlayer, draft: Draft): EditorEdit {
  const edit: EditorEdit = { uid: player.uid }
  if (draft.ca !== player.ca) edit.ca = draft.ca
  if (draft.pa !== player.pa) edit.pa = draft.pa
  if (!sameList(draft.positions, player.positions)) edit.positions = draft.positions
  if (!sameList(draft.attributes, player.attributes)) edit.attributes = draft.attributes
  return edit
}

/** 선수 하나의 고친 값을 넣는다. 원래 값과 같아졌으면 그 선수는 뺀다 */
export function withDraft(state: EditorState, player: EditorPlayer, draft: Draft): EditorState {
  const pending = new Map(state.pending)
  // 처음 고칠 때의 원래 값을 계속 쓴다(고치는 중에 게임에서 다시 읽은 값으로 바뀌지 않게)
  const original = state.pending.get(player.uid)?.player ?? player
  if (isChanged(original, draft)) pending.set(player.uid, { player: original, draft })
  else pending.delete(player.uid)
  return { ...state, pending }
}

/** 한 선수의 고친 값을 버린다 */
export function withoutPlayer(state: EditorState, uid: number): EditorState {
  if (!state.pending.has(uid)) return state
  const pending = new Map(state.pending)
  pending.delete(uid)
  return { ...state, pending }
}

/** 모든 고친 값을 버린다(결과 안내도 비운다). 이미 게임에 들어간 것은 그대로라서 lastApply는 남는다 */
export const cleared = (state: EditorState): EditorState => ({ ...state, pending: new Map(), report: null })

/**
 * "게임에 반영"의 결과를 받아들인다. 모두 들어간 선수만 비우고, 일부만 들어갔거나 실패했거나 보내지 못한 선수는 그대로 둬서
 * 다시 반영하거나 버릴 수 있게 한다. 값이 하나라도 들어갔으면 그 일(몇 명, 몇 칸, 언제)을 lastApply에 적는다.
 * at은 반영한 때(ISO)이고, 주지 않으면 지금이다.
 */
export function afterApply(state: EditorState, report: EditorApplyReport, at: string = new Date().toISOString()): EditorState {
  const pending = new Map(state.pending)
  let players = 0
  let cells = 0
  for (const result of report.players ?? []) {
    const entry = state.pending.get(result.uid)
    if (result.written.length > 0) {
      players++
      if (entry) {
        const byField = cellsByField(entry.player, entry.draft)
        cells += result.written.reduce((sum, field) => sum + (byField[field] ?? 0), 0)
      }
    }
    if (result.status === 'written') pending.delete(result.uid)
  }
  const lastApply: LastApply | null = players > 0 ? { at, players, cells, savePath: state.scope } : state.lastApply
  return { ...state, pending, report, lastApply }
}

/** 보낼 값들 */
export function editsOf(state: EditorState): EditorEdit[] {
  return [...state.pending.values()].map((entry) => toEdit(entry.player, entry.draft))
}

/**
 * 반영 단추에 적는 개수(C-25): 고친 선수 수와 고친 칸 수. '게임에 반영 3명, 12칸'
 * 칸은 고친 숫자 칸이다: 현재·잠재 능력은 한 칸씩, 포지션 숙련도와 능력치는 원래 값과 달라진 만큼.
 */
export function pendingCounts(state: EditorState): { players: number; cells: number } {
  let cells = 0
  for (const entry of state.pending.values()) cells += entryCells(entry)
  return { players: state.pending.size, cells }
}

/** 선수 한 명의 고친 칸 수(목록의 '고침 3칸' 표지와 아래 띠의 선수별 칸 수). 세는 법은 pendingCounts와 같다 */
export function entryCells(entry: PendingEntry): number {
  const byField = cellsByField(entry.player, entry.draft)
  return byField.ca + byField.pa + byField.positions + byField.attributes
}

/** 아래 띠의 둘째 줄에 이름을 적는 선수 수. 더 많으면 '외 N명'으로 줄인다 */
export const PENDING_NAMES = 3

/**
 * 아래 띠의 두 줄. 고친 값이 없으면 null(띠에 반영할 것이 없다).
 * - 첫 줄: '고친 값 3칸이 아직 게임에 반영되지 않았습니다'. 선수가 둘 이상이면 '선수 3명의 고친 값 12칸이 …'.
 * - 둘째 줄: 선수마다 '이름 3칸'을 고친 차례로, PENDING_NAMES명까지 적고 나머지는 '외 N명'.
 */
export function pendingLines(state: EditorState): { title: string; detail: string } | null {
  const { players, cells } = pendingCounts(state)
  if (players === 0) return null
  const entries = [...state.pending.values()]
  const named = entries.slice(0, PENDING_NAMES).map((entry) => `${entry.player.name} ${entryCells(entry)}칸`)
  const rest = entries.length - named.length
  return {
    title: `${players > 1 ? `선수 ${players}명의 ` : ''}고친 값 ${cells}칸이 아직 게임에 반영되지 않았습니다`,
    detail: rest > 0 ? `${named.join(', ')} 외 ${rest}명` : named.join(', ')
  }
}

/**
 * 반영한 뒤 단추 옆에 남기는 중립색 한 줄(C-25). 게임에서 저장해야 값이 남으므로, 저장했는지를 따라간다.
 * - 아직 반영한 적이 없으면 null(줄을 그리지 않는다).
 * - 반영한 뒤 게임이 저장하지 않았거나 저장한 때를 알 수 없으면 '게임에 반영했습니다. 아직 게임에서 저장하지 않았습니다'.
 * - 적용한 세이브의 저장 시각(savedAt)이 반영한 때보다 늦으면 '게임이 저장했습니다(저장한 때)'.
 * 다시 반영하면 반영한 때가 새로워져 처음 꼴로 돌아간다.
 */
export function saveStatusLine(last: LastApply | null, savedAt: string | null): string | null {
  if (last === null) return null
  const saved = savedAt === null ? Number.NaN : Date.parse(savedAt)
  const applied = Date.parse(last.at)
  if (savedAt !== null && Number.isFinite(saved) && Number.isFinite(applied) && saved > applied) return `게임이 저장했습니다(${formatTime(savedAt)})`
  return '게임에 반영했습니다. 아직 게임에서 저장하지 않았습니다'
}

/** 항목 이름들을 쉼표로 이은 글: '현재 능력, 능력치' */
const fieldNames = (fields: readonly EditorField[]): string => fields.map((field) => EDITOR_FIELD_LABEL[field]).join(', ')

/**
 * 반영 결과 안내에서 선수 한 명의 줄(C-23): 가운뎃점으로 잇지 않고 문장으로 쓴다.
 * 모두 들어갔으면 그 한 마디, 일부만 들어갔거나 실패했으면 들어간 항목과 들어가지 않은 항목을 각각 한 문장으로 적는다.
 */
export function playerResultLine(result: EditorPlayerResult): string {
  if (result.status === 'skipped') return '보내지 않았습니다. 게임의 값 그대로입니다.'
  if (result.status === 'written') return '모두 반영했습니다.'
  const written = result.written.length > 0 ? `반영한 항목은 ${fieldNames(result.written)}입니다.` : '반영한 항목은 없습니다.'
  const failed = result.failed.length > 0 ? ` 반영하지 못한 항목은 ${fieldNames(result.failed)}입니다.` : ''
  return `${written}${failed}`
}

/**
 * 적용한 세이브가 바뀌었을 때. 다른 세이브면(경로가 다르면) 선수 번호가 다른 사람을 가리킬 수 있어 비운다.
 * 경로가 비어 있으면(아직 읽는 중) 아무것도 하지 않는다.
 */
export function inScope(state: EditorState, path: string): EditorState {
  if (path === '' || path === state.scope) return state
  if (state.scope !== '') return { ...cleared(state), lastApply: null, scope: path }
  // 세이브 경로를 알기 전에 반영한 일이 있으면 지금 정해진 세이브에서 한 것으로 본다
  const lastApply = state.lastApply && state.lastApply.savePath === '' ? { ...state.lastApply, savePath: path } : state.lastApply
  return { ...state, lastApply, scope: path }
}

export const EMPTY_EDITOR: EditorState = { pending: new Map(), report: null, lastApply: null, scope: '' }

/** 상태를 들고 있다가 바뀌면 구독자에게 알린다(React 밖에서도 쓸 수 있게 따로 만든다) */
export function createEditorStore(initial: EditorState = EMPTY_EDITOR) {
  let state = initial
  const listeners = new Set<() => void>()
  const set = (next: EditorState): void => {
    if (next === state) return
    state = next
    listeners.forEach((listener) => listener())
  }
  return {
    get: (): EditorState => state,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setDraft: (player: EditorPlayer, draft: Draft): void => set(withDraft(state, player, draft)),
    revert: (uid: number): void => set(withoutPlayer(state, uid)),
    discardAll: (): void => set(cleared(state)),
    applied: (report: EditorApplyReport, at?: string): void => set(afterApply(state, report, at)),
    dismissReport: (): void => set({ ...state, report: null }),
    scope: (path: string): void => set(inScope(state, path))
  }
}

/** 앱 전체에서 하나. Editor 화면과 위쪽 메뉴 줄(에디터 탭의 고침 표지)이 같이 쓴다 */
export const editorStore = createEditorStore()

export function useEditorState(): EditorState {
  return useSyncExternalStore(editorStore.subscribe, editorStore.get)
}
