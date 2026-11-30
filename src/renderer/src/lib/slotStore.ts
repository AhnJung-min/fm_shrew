/**
 * 보강할 자리를 스쿼드와 영입 후보가 함께 쓰는 화면 밖 작은 저장소(디자인 적용 1차, C-62).
 * 한 화면에서 고르면 다른 화면에도 걸린다: 전술판에서 고른 자리가 영입 후보의 맥락 줄에 그대로 이어지고, 영입 후보에서 바꾸면 전술판도 그 자리를 보인다.
 *
 * - 고른 것은 셋 가운데 하나다: 가장 급한 자리(auto), 직접 고르기(manual, 영입 후보에서 역할을 따로 고른다), 자리 하나(slot, 자리 범위와 자리 번호).
 * - 자리 번호는 전술이나 포메이션이 바뀌면 다른 포지션을 가리킬 수 있어서 자리 범위(slotScopeOf: 전술 번호와 그 전술의 포메이션)와 함께 적는다.
 *   낡은 참조(주 전술이 다른 전술로 바뀜, 포메이션을 바꿈, 그 번호의 자리가 없음)는 resolveSlot이 가장 급한 자리를 열고 stale로 알린다(화면이 한 줄로 알린다).
 *   역할만 바꾼 것은 자리 번호가 그대로라 낡은 참조가 아니다.
 * - 앱을 켜 둔 동안만 산다(화면 밖이라 화면을 옮겨도, 게임이 3분마다 값을 다시 보내도 그대로다). 다른 세이브를 적용하면 App이 scope로 비운다:
 *   여러 화면이 함께 읽는 저장소라서 화면이 들어올 때 늦게 비우면 그 화면에 들어가기 전까지 다른 화면이 지난 세이브의 값을 본다.
 */
import { useSyncExternalStore } from 'react'
import { sceneParam } from './preview'

/** 자리 하나: 자리 범위(전술 번호와 포메이션, slotScopeOf)와 그 안의 자리 번호 */
export interface SlotRef {
  scope: string
  index: number
}

/**
 * 자리 번호가 뜻을 갖는 범위: 전술 번호와 그 전술이 놓인 포메이션. 같은 전술이어도 포메이션을 바꾸면 자리가 다시 놓여 같은 번호가 다른 자리를 가리키므로
 * 범위가 달라진다(옛 14역할의 전술 번호는 `legacy:<포메이션>`이라 번호부터 달라진다). 포메이션에서 시작하지 않은 전술은 번호만이다.
 */
export function slotScopeOf(tactic: { id: string; preset: string | null }): string {
  return `${tactic.id}@${tactic.preset ?? ''}`
}

export type SlotChoice = { kind: 'auto' } | { kind: 'manual' } | { kind: 'slot'; ref: SlotRef }

/** 낡은 참조라 가장 급한 자리를 열었을 때 맥락 줄이 한 줄로 알리는 말 */
export const STALE_SLOT_NOTE = '전술이 바뀌어 가장 급한 자리를 열었습니다'

const AUTO: SlotChoice = { kind: 'auto' }
const MANUAL: SlotChoice = { kind: 'manual' }

/** 같은 고름인가(같으면 저장소가 알리지 않아 화면이 다시 그려지지 않는다) */
function sameChoice(a: SlotChoice, b: SlotChoice): boolean {
  if (a.kind !== b.kind) return false
  return a.kind !== 'slot' || (b.kind === 'slot' && a.ref.scope === b.ref.scope && a.ref.index === b.ref.index)
}

/** 저장소 하나를 만든다(앱은 아래의 slotStore 하나를 쓰고, 시험은 따로 만들어 쓴다) */
export function createSlotStore(initial: SlotChoice = AUTO) {
  let choice = initial
  let savePath = ''
  const listeners = new Set<() => void>()
  const notify = (): void => listeners.forEach((listener) => listener())
  return {
    get: (): SlotChoice => choice,
    set(next: SlotChoice): void {
      if (sameChoice(choice, next)) return
      // 받은 값을 그대로 쥐지 않고 복사한다(밖에서 고쳐도 저장소의 값이 바뀌지 않게)
      choice = next.kind === 'slot' ? { kind: 'slot', ref: { ...next.ref } } : next.kind === 'manual' ? MANUAL : AUTO
      notify()
    },
    /**
     * 적용한 세이브가 바뀌었을 때. 다른 세이브면 가장 급한 자리로 되돌린다(자리 번호는 세이브마다 다르다).
     * 경로가 비어 있으면(아직 읽는 중) 아무것도 하지 않고, 처음 받는 경로는 비우지 않고 기억만 한다(미리보기 장면 열쇠로 정한 처음 값을 지우지 않는다).
     */
    scope(path: string): void {
      if (path === '' || path === savePath) return
      const first = savePath === ''
      savePath = path
      if (!first && choice.kind !== 'auto') {
        choice = AUTO
        notify()
      }
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

export type SlotStore = ReturnType<typeof createSlotStore>

export const slotStore: SlotStore = createSlotStore()

/** 지금 고른 자리. 바뀔 때만 다시 그려진다 */
export function useSlotChoice(): SlotChoice {
  return useSyncExternalStore(slotStore.subscribe, slotStore.get)
}

/**
 * 고른 것을 분석의 자리 묶음(같은 포지션·역할의 자리를 한 묶음으로 센다) 하나로 풀어낸다.
 * - auto: 가장 급한 묶음(byNeed의 맨 앞).
 * - manual: 묶음 없음(null). 영입 후보가 역할을 따로 고른다.
 * - slot: 그 범위의 그 번호가 든 묶음. 전술이나 포메이션이 바뀌었거나(scope가 다름) 그 번호의 자리가 없으면 낡은 참조라서
 *   가장 급한 묶음을 돌려주고 stale을 참으로 알린다(고른 값은 그대로 두어 전술을 되돌리면 다시 그 자리다).
 */
export function resolveSlot<G extends { id: string; slots: number[] }>(
  choice: SlotChoice,
  groups: G[],
  byNeed: G[],
  scope: string
): { group: G | null; stale: boolean } {
  if (choice.kind === 'auto') return { group: byNeed[0] ?? null, stale: false }
  if (choice.kind === 'manual') return { group: null, stale: false }
  const found = choice.ref.scope === scope ? groups.find((group) => group.slots.includes(choice.ref.index)) : undefined
  return found ? { group: found, stale: false } : { group: byNeed[0] ?? null, stale: true }
}

/** 미리보기 장면 ?slot=번호: 그 번호의 자리를 고른 채로 시작한다(앱에서는 늘 null). 자리 범위는 App이 주 전술에서 알아 SlotRef로 만든다 */
export function sceneSlot(): number | null {
  const raw = sceneParam('slot')
  if (raw === null || raw === '') return null
  const index = Number(raw)
  return Number.isInteger(index) && index >= 0 ? index : null
}
