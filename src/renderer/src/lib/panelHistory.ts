/**
 * 선수 차례와 선수 정보 창을 잇는다(디자인 적용 1차, C-65·C-16). 화면의 차례(lib/nav.ts)는 칸마다 '어느 화면, 그 화면에서 열린 선수'를 기억하고,
 * 선수 정보 창(lib/playerPanel.ts)은 화면마다 열린 선수를 기억한다. 이 둘이 어긋나지 않게 한다:
 *
 * - 찾기 창이나 목록의 선수 링크로 다른 선수에게 넘어가면(playerPanel.onJump) 새 칸이 쌓인다. 뒤로 가면 앞에 본 선수가 다시 열린다.
 * - 같은 화면의 표에서 줄을 열고 옮기고 닫는 것은 지금 칸의 선수만 바꾼다(칸이 쌓이지 않는다).
 * - 뒤로·앞으로로 칸이 옮겨 가면 그 칸의 선수를 그 화면의 창으로 되살린다(from 'history'). 칸에 선수가 없으면 그 화면의 창을 닫는다.
 *   창을 처음 연 요청(먼저 그릴 값과 기준 한 줄)을 기억해 두었다가 되살릴 때 그대로 쓴다.
 * - 다른 화면으로 가면 새 칸이 쌓이는데, 그 화면에 이미 열린 창이 있으면(화면마다 열린 선수는 화면을 옮겨도 그대로다) 칸이 그 선수를 쥔다.
 *
 * requestForEntry와 기억 틀(createRequestMemory)은 순수하고, connectPanelHistory가 둘을 실제 저장소(nav, playerPanel)에 잇는다.
 */
import { nav as appNav, type NavEntry, type Nav, type Route } from './nav'
import { playerPanel as appPanel, type PanelRequest, type PanelState } from './playerPanel'

/**
 * 뒤로·앞으로 간 칸을 선수 정보 창이 여는 요청으로 바꾼다. 선수가 있는 칸은 { uid, from: 'history' }, 없으면 null.
 * remembered가 그 선수의 처음 요청이면 그 요청의 먼저 그릴 값(seed)과 기준 한 줄(basis) 같은 것을 그대로 쓰되 from만 'history'로 한다
 * (되살릴 때 큰 숫자와 기준 한 줄이 깜빡이지 않게).
 */
export function requestForEntry(entry: NavEntry, remembered?: PanelRequest | null): PanelRequest | null {
  if (entry.player === null) return null
  if (remembered && remembered.uid === entry.player) return { ...remembered, from: 'history' }
  return { uid: entry.player, from: 'history' }
}

/** 열어 본 요청을 (화면, 선수)마다 조금 기억하는 틀. 가장 오래 안 쓴 것부터 버린다 */
export function createRequestMemory(limit: number) {
  const entries = new Map<string, PanelRequest>()
  const keyOf = (route: Route, uid: number): string => `${route}:${uid}`
  return {
    remember(route: Route, request: PanelRequest): void {
      const key = keyOf(route, request.uid)
      entries.delete(key)
      entries.set(key, request)
      while (entries.size > limit) entries.delete(entries.keys().next().value as string)
    },
    recall(route: Route, uid: number): PanelRequest | undefined {
      return entries.get(keyOf(route, uid))
    },
    get size(): number {
      return entries.size
    }
  }
}

/** 기억해 두는 요청의 수 */
export const REQUEST_KEEP = 20

/** 이 열기는 새 선수에게 '넘어간' 것인가(찾기 창, 목록의 링크). 표의 줄을 옮기는 것과 뒤로 가기는 아니다 */
export function isJumpOpen(request: PanelRequest): boolean {
  return request.from === 'search' || request.from === 'list'
}

/** 잇는 데 쓰는 선수 정보 창의 부분(playerPanel이 그대로 맞는다. 시험은 같은 꼴로 따로 만든다) */
export interface PanelLike {
  get(): PanelState
  open(route: Route, request: PanelRequest): void
  close(route: Route): void
  subscribe(listener: () => void): () => void
  onJump(listener: (route: Route, uid: number) => void): () => void
}

/**
 * 선수 차례와 선수 정보 창을 잇는다. 돌려주는 함수를 부르면 끊는다. App이 한 번 부른다.
 * 둘 사이에서 서로 되받아 다시 바꾸는 고리가 생기지 않는 것은 세 자리 덕분이다.
 * 첫째, nav.player는 지금 칸과 같은 선수를 다시 적어도 알리지 않는다(navStep이 같은 상태를 돌려준다).
 * 둘째, applyEntry는 칸의 선수가 이미 열려 있으면 다시 열지 않는다(open?.uid === entry.player).
 * 셋째, 이미 닫힌 창을 닫는 것은 playerPanel.close가 알리지 않는다.
 * playerPanel.open은 같은 선수를 다시 열어도 늘 새 요청으로 알리므로 이 고리를 막아 주지 않는다. 이 틀을 넓힐 때는 이 세 자리가 그대로인지 본다.
 */
export function connectPanelHistory(navStore: Nav = appNav, panel: PanelLike = appPanel): () => void {
  const memory = createRequestMemory(REQUEST_KEEP)

  /** 지금 칸이 가리키는 화면 */
  const currentRoute = (): Route => {
    const state = navStore.get()
    return state.entries[state.at].route
  }

  // 창이 바뀔 때: 열어 본 요청을 기억하고, 지금 화면의 창을 지금 칸에 적는다
  const stopPanel = panel.subscribe(() => {
    const byRoute = panel.get().byRoute
    for (const route of Object.keys(byRoute) as Route[]) {
      const request = byRoute[route]
      if (request) memory.remember(route, request)
    }
    const request = byRoute[currentRoute()] ?? null
    // 찾기 창과 목록에서 넘어간 것은 곧이어 오는 onJump가 새 칸으로 쌓는다(여기서 지금 칸에 먼저 적으면 쌓이지 않는다)
    if (request && isJumpOpen(request)) return
    navStore.player(request?.uid ?? null, false)
  })

  const stopJump = panel.onJump((route, uid) => {
    if (route === currentRoute()) navStore.player(uid, true)
  })

  /** 칸이 옮겨 간 뒤: 그 칸의 선수를 그 화면의 창으로 되살린다 */
  const applyEntry = (entry: NavEntry): void => {
    const open = panel.get().byRoute[entry.route] ?? null
    if (entry.player === null) {
      if (open) panel.close(entry.route)
      return
    }
    if (open?.uid === entry.player) return
    const request = requestForEntry(entry, memory.recall(entry.route, entry.player))
    if (request) panel.open(entry.route, request)
  }

  const stopNav = navStore.subscribe((action) => {
    const state = navStore.get()
    const entry = state.entries[state.at]
    if (action.type === 'back' || action.type === 'forward') {
      applyEntry(entry)
    } else if (action.type === 'go' && entry.player === null) {
      // 다른 화면으로 갔다: 그 화면에 이미 열린 창이 있으면 새 칸이 그 선수를 쥔다
      const open = panel.get().byRoute[entry.route]
      if (open) navStore.player(open.uid, false)
    }
  })

  return () => {
    stopPanel()
    stopJump()
    stopNav()
  }
}
