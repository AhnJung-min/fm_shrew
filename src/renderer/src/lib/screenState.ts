/**
 * 화면 밖 작은 저장소(앱을 켜 둔 동안만 산다. editorStore와 같은 방식). 스쿼드와 영입 후보가 고른 보기·조건·정렬·열린 선수를
 * 화면(React 부품) 밖에 두어서, 다른 화면에 갔다 와도, 게임이 3분마다 값을 다시 보내도 그대로다.
 * 다른 세이브를 적용하면 선수 번호가 다른 사람을 가리킬 수 있어 각 화면이 scope(세이브 경로)로 비운다.
 * 이 저장소들은 그 화면 하나만 읽으므로 화면이 들어올 때 늦게 비워도 된다. 여러 화면이 함께 읽는 저장소(자리 slotStore, 비교 compareStore, 화면의 차례 nav,
 * 열린 선수 playerPanel)는 그러면 그 화면에 들어가기 전까지 다른 화면이 지난 세이브의 값을 보므로, App이 세이브가 바뀌는 자리에서 한꺼번에 비운다.
 * 열린 선수는 이 저장소가 아니라 playerPanel이 화면마다 쥐고, 보강할 자리는 slotStore가 스쿼드와 영입 후보에 걸쳐 쥔다.
 * 앱을 다시 켤 때도 남아야 하는 취향(포지션별 보기)만 이 PC에 기억한다(localPref, 지금 있는 열쇠 그대로 읽는다).
 */
import { useSyncExternalStore } from 'react'
import { POSITION_GROUPS } from '@shared/keyAttributes'
import type { ColumnGroup } from '@shared/types'
import type { CandidateCategory } from '@shared/world'
import type { SortState } from '@/components/PlayerTable'
import { readPref } from './localPref'
import { sceneParam } from './preview'
import type { SquadFilter, SquadSort } from './squadList'
import { hiddenGroupsOf, readSquadView } from './viewPresets'

export interface ScreenStore<T extends object> {
  get(): T
  set(patch: Partial<T>): void
  /** 처음 값으로 되돌린다 */
  reset(): void
  /**
   * 적용한 세이브가 바뀌었을 때. 다른 세이브면 처음 값으로 되돌린다. 경로가 비어 있으면(아직 읽는 중) 아무것도 하지 않고,
   * 처음 받는 경로는 비우지 않고 기억만 한다(미리보기 장면 열쇠로 정한 처음 값을 지우지 않는다).
   */
  scope(savePath: string): void
  subscribe(fn: () => void): () => void
}

/** fresh: 되돌릴 때의 처음 값(기본은 initial 그대로). 이 PC에 기억한 취향처럼 되돌릴 때마다 새로 읽어야 하는 값이 있을 때 준다 */
export function createScreenStore<T extends object>(initial: T, fresh: () => T = () => initial): ScreenStore<T> {
  let state = initial
  let savePath = ''
  const listeners = new Set<() => void>()
  const notify = (): void => listeners.forEach((listener) => listener())
  return {
    get: () => state,
    set(patch) {
      const keys = Object.keys(patch) as Array<keyof T>
      // 바뀐 것이 없으면 알리지 않는다(같은 값을 다시 넣어도 화면이 다시 그려지지 않게)
      if (keys.every((key) => Object.is(state[key], patch[key]))) return
      state = { ...state, ...patch }
      notify()
    },
    reset() {
      state = fresh()
      notify()
    },
    scope(path) {
      if (path === '' || path === savePath) return
      const first = savePath === ''
      savePath = path
      if (!first) {
        state = fresh()
        notify()
      }
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    }
  }
}

/** 저장소의 값과 고치는 함수. 저장소가 바뀌면 다시 그린다 */
export function useScreen<T extends object>(store: ScreenStore<T>): [T, (patch: Partial<T>) => void] {
  const state = useSyncExternalStore(store.subscribe, store.get)
  return [state, store.set]
}

export interface SquadScreen {
  /** 보기 방식: 선수 목록(줄 카드, 처음 값), 표, 뎁스 차트 */
  view: 'list' | 'table' | 'depth'
  /** 선수 목록의 정렬과 걸러 보기(요약 칸을 눌러 고른다) */
  listSort: SquadSort
  listFilter: SquadFilter
  /** 포지션별 보기: 'all' 또는 POSITION_GROUPS의 id */
  positionView: string
  query: string
  insightsOpen: boolean
  /** 가린 열 묶음. 스쿼드의 열 보기(능력치, 계약, 모든 열)가 정하고 화면을 옮겨도 그대로다(고른 보기는 이 PC에도 기억한다: viewPresets) */
  hiddenGroups: ColumnGroup[]
  sort: SortState | null
}

export interface TargetsScreen {
  /** 보기 방식: 추천 순서(줄 카드, 처음 값), 표 */
  view: 'list' | 'table'
  category: CandidateCategory
  /** 나이 상한(글자 그대로. 비면 상한 없음) */
  maxAge: string
  onlyEligible: boolean
  includeUnknownClub: boolean
  expiringSoon: boolean
  search: string
  /** 보강할 자리가 없을 때 직접 고른 역할 */
  roleId: string
  sort: SortState | null
}

/** "포지션별 보기"를 이 PC에 기억해 두는 이름(지금 있는 열쇠 그대로) */
export const POSITION_VIEW_KEY = 'fmb.squad.positionView'

const readPositionView = (): string => readPref(POSITION_VIEW_KEY, (raw) => (POSITION_GROUPS.some((group) => group.id === raw) ? raw : undefined), 'all')

/** 미리보기 장면 ?pick=번호: 그 선수의 창을 연 채로 시작한다(앱에서는 늘 null). 화면이 자료를 받은 뒤 한 번 연다 */
export function scenePickedUid(): number | null {
  const uid = Number(sceneParam('pick'))
  return Number.isInteger(uid) && uid > 0 ? uid : null
}

/** 미리보기 장면 ?scene=conditions: 영입 후보의 조건 몇 개를 켠 채로 시작한다(앱에서는 늘 아무것도 없다) */
function sceneConditions(): Partial<TargetsScreen> {
  return sceneParam('scene') === 'conditions' ? { maxAge: '28', includeUnknownClub: true, expiringSoon: true } : {}
}

/** 미리보기 장면 ?view=list·table·depth: 스쿼드의 보기 방식. 없으면 선수 목록이다(전술판은 위쪽 메뉴의 제 화면이다) */
function pickedView(): SquadScreen['view'] {
  const view = sceneParam('view')
  return view === 'depth' || view === 'table' ? view : 'list'
}

/** 미리보기 장면 ?view=table: 영입 후보도 표 보기로 연다(스쿼드와 같은 열쇠). 없으면 추천 순서다 */
function pickedTargetsView(): TargetsScreen['view'] {
  return sceneParam('view') === 'table' ? 'table' : 'list'
}

const squadFresh = (): SquadScreen => ({
  view: 'list',
  listSort: 'fit',
  listFilter: 'all',
  positionView: readPositionView(),
  query: '',
  insightsOpen: false,
  hiddenGroups: hiddenGroupsOf(readSquadView()),
  sort: null
})
const targetsFresh = (): TargetsScreen => ({
  view: 'list',
  category: 'starter',
  maxAge: '',
  onlyEligible: true,
  includeUnknownClub: false,
  expiringSoon: false,
  search: '',
  roleId: 'cb',
  sort: null
})

export const squadScreen: ScreenStore<SquadScreen> = createScreenStore({ ...squadFresh(), view: pickedView() }, squadFresh)
export const targetsScreen: ScreenStore<TargetsScreen> = createScreenStore({ ...targetsFresh(), view: pickedTargetsView(), ...sceneConditions() }, targetsFresh)
