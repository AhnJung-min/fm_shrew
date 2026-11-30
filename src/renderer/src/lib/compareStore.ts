/**
 * 선수 비교에 담은 선수들(고유 번호)을 쥐는 화면 밖 작은 저장소. App 안에 있던 상태를 밖으로 꺼내서, 선수 정보 창의 '비교에 담기'가
 * 어느 화면에서 열어도(스쿼드 표, 대시보드 목록) 같은 목록에 담고, 선수 비교 화면이 그 목록을 그대로 읽는다.
 * 다른 세이브를 적용하면 App이 scope로 비운다(선수 번호가 다른 사람을 가리킬 수 있다).
 */
import { useSyncExternalStore } from 'react'

/**
 * 한 번에 비교하는 선수는 셋까지다. 그림은 두 모양(기준과 보는 선수)이고 셋째 선수의 값은 오른쪽 표가 보여 주므로,
 * 표에서 한눈에 견줄 수 있는 수로 정했다(색을 나눠야 해서 정한 수가 아니다).
 */
export const MAX_COMPARE = 3

const NONE: number[] = []

/** 저장소 하나를 만든다(앱은 아래의 compareStore 하나를 쓰고, 시험은 따로 만들어 쓴다) */
export function createCompareStore(limit: number = MAX_COMPARE) {
  let uids = NONE
  let savePath = ''
  const listeners = new Set<() => void>()
  const commit = (next: number[]): void => {
    uids = next.length === 0 ? NONE : next
    listeners.forEach((listener) => listener())
  }
  return {
    /** 담은 선수들(담은 차례). 바뀌지 않으면 늘 같은 배열이다 */
    get: (): number[] => uids,
    /** 담겨 있으면 빼고, 아니면 담는다. 가득 찼으면 담지 않는다 */
    toggle(uid: number): void {
      if (uids.includes(uid)) commit(uids.filter((each) => each !== uid))
      else if (uids.length < limit) commit([...uids, uid])
    },
    /** 통째로 바꾼다(겹치는 번호는 한 번만, limit명까지) */
    set(next: number[]): void {
      const unique = [...new Set(next)].slice(0, limit)
      if (unique.length === uids.length && unique.every((uid, i) => uid === uids[i])) return
      commit(unique)
    },
    /**
     * 적용한 세이브가 바뀌었을 때. 다른 세이브면 비운다. 경로가 비어 있으면(아직 읽는 중) 아무것도 하지 않고,
     * 처음 받는 경로는 비우지 않고 기억만 한다(미리보기 장면 ?compare=로 담은 선수를 지우지 않는다).
     */
    scope(path: string): void {
      if (path === '' || path === savePath) return
      const first = savePath === ''
      savePath = path
      if (!first && uids.length > 0) commit(NONE)
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

export type CompareStore = ReturnType<typeof createCompareStore>

export const compareStore: CompareStore = createCompareStore()

/** 비교에 담은 선수들. 바뀔 때만 다시 그려진다 */
export function useCompare(): number[] {
  return useSyncExternalStore(compareStore.subscribe, compareStore.get)
}
