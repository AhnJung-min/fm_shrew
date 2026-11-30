/**
 * 화면과 선수의 차례(C-65). 뒤로(Alt+←, 마우스 옆 단추, 화면 머리의 뒤로 단추)와 앞으로가 이 차례를 따라 움직인다.
 * 위쪽 메뉴 줄의 탭, 연결 단추, 찾기 창, 목록의 선수 링크가 모두 같은 차례에 쌓는다.
 *
 * 차례는 칸(NavEntry)의 줄이다. 칸 하나는 '어느 화면, 그 화면에서 열린 선수'다.
 * - 다른 화면으로 가면 새 칸이 쌓인다(같은 화면이면 쌓지 않는다). 뒤로 간 뒤 새로 가면 앞쪽 기록을 버린다. 50칸까지 기억한다.
 * - 선수는 두 가지로 바뀐다. 찾기 창이나 목록의 링크로 다른 선수에게 넘어가면(jump) 새 칸이 쌓여서 뒤로 가면 앞 선수가 다시 보이고,
 *   같은 화면의 표에서 줄을 옮기거나 창을 닫는 것은(jump가 아님) 지금 칸의 선수만 바꾼다.
 *
 * 순수한 함수(navStep)가 규칙을 정하고(tests/nav.test.ts), 아래의 nav가 그것을 화면 밖의 작은 저장소로 감싼다.
 * 화면을 옮겨도, 게임이 3분마다 값을 다시 보내도 차례는 그대로다.
 */
import { useSyncExternalStore } from 'react'

export type Route = 'dashboard' | 'home' | 'tactics' | 'squad' | 'targets' | 'compare' | 'editor' | 'backups' | 'settings'

/** 화면 id의 목록. 'home'은 보이는 이름만 '연결'이고 id는 그대로다(#home 주소와 FMB_SMOKE_ROUTE가 그대로 돈다) */
export const ROUTES: readonly Route[] = ['dashboard', 'home', 'tactics', 'squad', 'targets', 'compare', 'editor', 'backups', 'settings']

export interface NavEntry {
  route: Route
  /** 그 화면에서 열린 선수의 고유 번호. 없으면 null */
  player: number | null
}

export interface NavState {
  entries: NavEntry[]
  /** 지금 칸의 자리(entries의 번호) */
  at: number
}

export type NavAction =
  | { type: 'go'; route: Route }
  /** jump: 찾기 창이나 목록 링크로 다른 선수에게 넘어감(쌓음). 아니면 지금 칸만 바꿈 */
  | { type: 'player'; uid: number | null; jump: boolean }
  | { type: 'back' }
  | { type: 'forward' }
  /** 다른 세이브를 적용했다: 칸마다 열려 있던 선수를 비운다(같은 번호가 다른 사람을 가리킬 수 있다). 화면의 차례는 그대로다 */
  | { type: 'forget' }

/** 기억하는 칸의 수. 넘으면 가장 오래된 칸부터 버린다 */
const MAX_ENTRIES = 50

/** 지금 칸 뒤에 새 칸을 쌓는다. 뒤로 가 있었다면 앞쪽 기록은 버린다 */
function push(state: NavState, entry: NavEntry): NavState {
  const entries = [...state.entries.slice(0, state.at + 1), entry].slice(-MAX_ENTRIES)
  return { entries, at: entries.length - 1 }
}

/**
 * 규칙 하나. 아무것도 바뀌지 않으면 받은 state를 그대로 돌려준다(같은 값이라 화면이 다시 그려지지 않는다).
 * - go: 지금과 같은 화면이면 그대로, 다르면 새 칸(선수 없음).
 * - player: 지금 칸의 선수와 같으면 그대로. jump이고 선수가 있으면 같은 화면에 새 칸(그 선수). 그 밖에는 지금 칸의 선수만 바꾼다(null은 창을 닫은 것).
 * - back, forward: 칸 하나를 옮긴다. 끝에서는 그대로다.
 */
export function navStep(state: NavState, action: NavAction): NavState {
  const current = state.entries[state.at]
  switch (action.type) {
    case 'go':
      return current.route === action.route ? state : push(state, { route: action.route, player: null })
    case 'player': {
      if (current.player === action.uid) return state
      if (action.jump && action.uid !== null) return push(state, { route: current.route, player: action.uid })
      const entries = state.entries.slice()
      entries[state.at] = { route: current.route, player: action.uid }
      return { entries, at: state.at }
    }
    case 'back':
      return state.at > 0 ? { entries: state.entries, at: state.at - 1 } : state
    case 'forward':
      return state.at < state.entries.length - 1 ? { entries: state.entries, at: state.at + 1 } : state
    case 'forget': {
      if (state.entries.every((entry) => entry.player === null)) return state
      return { entries: state.entries.map((entry) => (entry.player === null ? entry : { route: entry.route, player: null })), at: state.at }
    }
  }
}

/** 주소의 '#화면이름'이 아는 화면이면 그 화면, 아니면 null */
export function routeOfHash(hash: string): Route | null {
  const name = hash.replace(/^#/, '')
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : null
}

/** 앱을 처음 열 때(와 주소의 #이 바뀔 때)의 화면: '#화면이름'이 맞으면 그 화면, 아니면 대시보드 */
export function initialRoute(hash: string): Route {
  return routeOfHash(hash) ?? 'dashboard'
}

/**
 * 화면 밖의 작은 저장소. 화면 이동은 모두 여기로 한다.
 * createNav는 저장소 하나를 만든다(앱은 아래의 nav 하나를 쓰고, 시험은 따로 만들어 쓴다).
 */
export function createNav(initial: NavState) {
  let state = initial
  /** 지금 적용한 세이브의 경로(scope가 기억한다) */
  let savePath = ''
  const listeners = new Set<NavListener>()

  function apply(action: NavAction): void {
    const before = state
    const next = navStep(before, action)
    if (next === before) return
    state = next
    for (const listener of [...listeners]) listener(action, before)
  }

  return {
    get(): NavState {
      return state
    },
    go(route: Route): void {
      apply({ type: 'go', route })
    },
    back(): void {
      apply({ type: 'back' })
    },
    forward(): void {
      apply({ type: 'forward' })
    },
    /** 선수를 열었다(jump: 찾기 창이나 목록 링크로 다른 선수에게 넘어감). uid가 null이면 창을 닫은 것이다 */
    player(uid: number | null, jump: boolean): void {
      apply({ type: 'player', uid, jump })
    },
    /**
     * 적용한 세이브가 바뀌었을 때(App이 editorStore.scope 옆에서 부른다). 다른 세이브면 칸마다 열려 있던 선수를 비운다:
     * 뒤로 가기가 지난 세이브의 선수 번호로 창을 열면 다른 사람이 뜰 수 있다. 경로가 비어 있으면(아직 읽는 중) 아무것도 하지 않고, 처음 받는 경로는 기억만 한다.
     */
    scope(path: string): void {
      if (path === '' || path === savePath) return
      const first = savePath === ''
      savePath = path
      if (!first) apply({ type: 'forget' })
    },
    /** 차례가 바뀔 때마다 부른다. 무엇이 일어났는지(action)와 바뀌기 전의 차례(before)도 받는다(받지 않아도 된다) */
    subscribe(listener: NavListener): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

/** 차례를 듣는 함수: 일어난 일과 바뀌기 전의 차례를 받는다(선수 차례와 선수 정보 창을 잇는 쪽이 쓴다) */
export type NavListener = (action: NavAction, before: NavState) => void

export type Nav = ReturnType<typeof createNav>

export const nav: Nav = createNav({ entries: [{ route: initialRoute(typeof location === 'undefined' ? '' : location.hash), player: null }], at: 0 })

export interface NavView {
  route: Route
  player: number | null
  canBack: boolean
  canForward: boolean
}

/** 같은 state에는 같은 객체를 돌려준다(useSyncExternalStore가 값이 그대로인 줄 알아보게) */
let view: { source: NavState; value: NavView } | null = null

function snapshot(): NavView {
  const state = nav.get()
  if (view === null || view.source !== state) {
    const entry = state.entries[state.at]
    view = { source: state, value: { route: entry.route, player: entry.player, canBack: state.at > 0, canForward: state.at < state.entries.length - 1 } }
  }
  return view.value
}

/** 지금 화면과 열린 선수, 뒤로·앞으로 갈 곳이 있는지. 차례가 바뀌면 다시 그려진다 */
export function useNav(): NavView {
  return useSyncExternalStore(nav.subscribe, snapshot)
}
