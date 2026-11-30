/**
 * 전술 편집 화면의 상태를 화면 밖에서 쥐는 작은 저장소. 고치던 초안은 저장하거나 버릴 때까지 남는다:
 * 다른 화면에 갔다 와도, 게임이 3분마다 값을 다시 보내도 그대로다. 다른 세이브를 적용하면 버린다(전술 묶음은 세이브마다 따로다).
 * 초안을 고치는 계산은 lib/tacticEdit.ts(순수)가 하고, 여기는 그 초안과 화면의 고른 것(국면, 자리, 알림)을 쥐기만 한다.
 */
import { useSyncExternalStore } from 'react'
import type { Phase } from '@shared/slotProfile'
import { removeTactic, setMainTactic, type Tactic, type TacticSet } from '@shared/tacticModel'
import { TACTICS_PER_SAVE } from '@shared/limits'
import type { RoleCatalog } from '@shared/roleCatalog'
import { checkDraft, saveDraft, UNDO_LIMIT, type DraftCheck, type TacticDraft } from './tacticEdit'

/** 마지막 동작의 알림: 거절한 까닭(rejected), 규칙에 따라 함께 바꾼 것(adjusted), 그 밖의 안내(info) */
export interface EditorNotice {
  kind: 'rejected' | 'adjusted' | 'info'
  lines: string[]
}

export interface EditorSession {
  draft: TacticDraft
  /** 이 초안을 저장할 세이브의 경로(다른 세이브를 적용하면 초안을 버린다). 세이브가 없으면 빈 글자 */
  savePath: string
  /** 고치는 국면 */
  phase: Phase
  /** 고른 자리의 번호. 없으면 null */
  selected: number | null
  /** 묶음이 꽉 찼을 때 새 전술을 넣으려고 지울 전술의 번호. 없으면 null */
  replaceId: string | null
  /** 저장한 뒤 이 전술을 주 전술로 쓰는가(새 전술을 만들 때) */
  makeMain: boolean
  notice: EditorNotice | null
  /** 게임에서 가져왔을 때의 글과 문제 목록. 가져오지 않았으면 null */
  imported: { message: string; problems: string[] } | null
}

/** 새 편집을 시작하는 상태. 묶음이 꽉 찼는데 새 전술이면 주 전술이 아닌 첫 전술을 바꿀 전술로 잡아 둔다(화면에서 바꿀 수 있다) */
export function newSession(draft: TacticDraft, savePath: string, set: TacticSet, options: { makeMain?: boolean; phase?: Phase } = {}): EditorSession {
  const isNew = !set.tactics.some((tactic) => tactic.id === draft.tactic.id)
  const full = set.tactics.length >= TACTICS_PER_SAVE
  const replaceId = isNew && full ? (set.tactics.find((tactic) => tactic.id !== set.mainId) ?? set.tactics[0]).id : null
  return { draft, savePath, phase: options.phase ?? 'ip', selected: null, replaceId, makeMain: options.makeMain ?? isNew, notice: null, imported: null }
}

/** 초안을 통째로 다른 전술로 바꾼다(프리셋에서 다시 시작, 게임에서 가져오기). 번호는 그대로 두고, 되돌리기로 돌아갈 수 있게 이전 전술을 남긴다 */
export function replaceDraft(draft: TacticDraft, tactic: Tactic): TacticDraft {
  const next: Tactic = { ...structuredClone(tactic), id: draft.tactic.id }
  return { tactic: next, initial: draft.initial, history: [...draft.history, draft.tactic].slice(-UNDO_LIMIT) }
}

/** 저장할 묶음의 바탕: 바꿀 전술을 골랐으면 그 전술을 뺀 묶음 */
export function baseSetOf(session: EditorSession, set: TacticSet): TacticSet {
  return session.replaceId !== null && session.replaceId !== session.draft.tactic.id ? removeTactic(set, session.replaceId) : set
}

/** 지금 초안을 저장할 수 있는가와 막는 까닭(바꿀 전술을 뺀 묶음으로 본다) */
export function sessionCheck(session: EditorSession, catalog: RoleCatalog, set: TacticSet): DraftCheck {
  return checkDraft(session.draft, catalog, baseSetOf(session, set))
}

/**
 * 저장할 묶음을 만든다. 막는 문제가 있으면 null. 새 전술을 주 전술로 쓰기로 했거나, 지운 전술이 주 전술이었으면 새 전술이 주 전술이 된다.
 */
export function sessionSaveSet(session: EditorSession, catalog: RoleCatalog, set: TacticSet): { set: TacticSet; tactic: Tactic } | null {
  const saved = saveDraft(session.draft, catalog, baseSetOf(session, set))
  if (!saved.ok || !saved.set || !saved.tactic) return null
  const replacedMain = session.replaceId !== null && set.mainId === session.replaceId
  const next = session.makeMain || replacedMain ? setMainTactic(saved.set, saved.tactic.id) : saved.set
  return { set: next, tactic: saved.tactic }
}

/** 저장소 하나를 만든다(앱은 아래의 tacticDraftStore 하나를 쓰고, 시험은 따로 만들어 쓴다) */
export function createDraftStore() {
  let session: EditorSession | null = null
  const listeners = new Set<() => void>()
  const notify = (): void => listeners.forEach((listener) => listener())
  return {
    get: (): EditorSession | null => session,
    open(next: EditorSession): void {
      session = next
      notify()
    },
    /** 지금 편집 상태를 고친다. 편집 중이 아니면 아무 일도 없다 */
    patch(change: Partial<EditorSession>): void {
      if (!session) return
      session = { ...session, ...change }
      notify()
    },
    close(): void {
      if (!session) return
      session = null
      notify()
    },
    /** 적용한 세이브가 바뀌었을 때: 다른 세이브의 초안이면 버린다(경로가 비어 있으면, 아직 읽는 중이라 아무것도 하지 않는다) */
    scope(savePath: string): void {
      if (savePath === '' || !session || session.savePath === savePath) return
      session = null
      notify()
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

export const tacticDraftStore = createDraftStore()

/** 지금 편집 상태(편집 중이 아니면 null). 바뀔 때만 다시 그려진다 */
export function useEditorSession(): EditorSession | null {
  return useSyncExternalStore(tacticDraftStore.subscribe, tacticDraftStore.get)
}
