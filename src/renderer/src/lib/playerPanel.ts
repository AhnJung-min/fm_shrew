/**
 * 화면마다 열린 선수(디자인 적용 1차, C-16·C-19)와 이번 실행에서 본 선수 다섯 명, 받아 둔 선수 정보를 쥐는 화면 밖 작은 저장소.
 * 상태가 화면 안에 없어서, 화면을 옮겼다 돌아와도 그 화면의 선수 정보 창이 그대로이고, 게임이 3분마다 값을 다시 보내도 닫히지 않는다.
 *
 * - 선수는 고유 번호(uid) 하나로 가리킨다. 표의 줄, 찾기 창, 뒤로 가기, 대시보드 목록이 모두 playerPanel.open(route, { uid, … })로 연다.
 * - 창이 놓일 자리는 둘이다: 표가 있는 화면은 표 옆(DrawerDock)이고, 그 밖의 화면은 오른쪽에 얹는다(PlayerPanelHost).
 *   Dock이 붙어 있는 동안(registerDock)은 Host가 그 화면에서 비킨다.
 * - 이 파일은 화면을 모른다(React 부품을 가져오지 않는다. 훅 셋만 React의 useSyncExternalStore를 쓴다). 순수 부분(panelStep, seedFromRow, createProfileCache)은 시험에서 그대로 부른다.
 */
import { useSyncExternalStore } from 'react'
import type { Route } from '@/components/Sidebar'
import type { CellValue, ColumnInfo, PlayerRow } from '@shared/types'
import type { EditorListItem, PlayerProfile } from '@shared/world'

/** 창을 먼저 그리는 데 쓰는, 열 줄에 이미 있는 값(깜빡임을 막는다). 게임에 물은 답이 오면 그 값으로 바뀐다 */
export interface PlayerSeed {
  name: string
  position?: string
  age?: number | null
  club?: string
  /** 현재 능력, 잠재 능력(최대 200) */
  ca?: number | null
  pa?: number | null
  /** 표 한 줄의 칸: 항목 id(능력치는 attr의 id) → 값. 능력치와 범위로 나온 값(range)을 먼저 그릴 때 쓴다 */
  cells?: Record<string, CellValue>
}

/**
 * 큰 숫자 아래 기준 한 줄(C-05)과 그 역할의 능력치. 창 부품은 엔진을 모른다: 여는 쪽이 계산해 넘긴다(playerSummary의 targetBasis, bestRoleBasis가 글을 만든다).
 * core는 강점·약점(C-02)과 굵은 이름(C-04)이 따르는 핵심 능력치의 id, support는 도움 능력치의 id다.
 */
export interface DrawerBasis {
  /** 예: '중앙 수비 기준: 오면 주전감, 지금 주전 선수 가나다보다 3.0점 높음' */
  line: string
  /** 그 줄의 풍선: '이 역할에서 선수들 사이의 보통 차이는 약 4점' */
  tip?: string
  core: readonly string[]
  support: readonly string[]
}

/** 어디서 열었는가: table 표의 줄, list 대시보드 같은 목록의 줄, search 찾기 창, history 뒤로·앞으로 가기 */
export type OpenedFrom = 'table' | 'list' | 'search' | 'history'

export interface PanelRequest {
  uid: number
  seed?: PlayerSeed
  basis?: DrawerBasis
  from: OpenedFrom
  /** 아래 단추 줄에 '비교에 담기'를 둘 것인가(비교에 담는 길은 여는 쪽 화면이 안다) */
  canCompare?: boolean
  /** 아래 단추 줄에 '에디터에서 열기'를 둘 것인가 */
  canEdit?: boolean
}

/** 찾기 창이 치기 전에 보여 주는 이번 실행에서 본 선수. meta는 '중앙 수비수, 24세, 한강 유나이티드' 꼴의 한 줄 */
export interface RecentPlayer {
  uid: number
  name: string
  meta: string
}

export interface PanelState {
  byRoute: Partial<Record<Route, PanelRequest>>
  /** 이번 실행에서 본 선수(최근 것이 앞, 겹치지 않게, RECENT_MAX명까지) */
  recent: RecentPlayer[]
  /** 화면마다 붙어 있는 DrawerDock의 수 */
  docks: Partial<Record<Route, number>>
}

export type PanelAction =
  | { type: 'open'; route: Route; request: PanelRequest }
  | { type: 'close'; route: Route }
  | { type: 'seen'; player: RecentPlayer }
  | { type: 'dock'; route: Route; delta: 1 | -1 }

/** 찾기 창이 치기 전에 보여 주는 최근 선수의 수 */
export const RECENT_MAX = 5

/** 받아 두는 선수 정보의 수(같은 줄을 다시 열거나 되돌아올 때 바로 그린다) */
export const PROFILE_KEEP = 20

export const EMPTY_PANEL: PanelState = { byRoute: {}, recent: [], docks: {} }

/** 한 걸음. 바뀔 것이 없으면 같은 객체를 돌려준다(화면이 쓸데없이 다시 그려지지 않게) */
export function panelStep(state: PanelState, action: PanelAction): PanelState {
  switch (action.type) {
    case 'open':
      return { ...state, byRoute: { ...state.byRoute, [action.route]: action.request } }
    case 'close': {
      if (!(action.route in state.byRoute)) return state
      const byRoute = { ...state.byRoute }
      delete byRoute[action.route]
      return { ...state, byRoute }
    }
    case 'seen': {
      const recent = [action.player, ...state.recent.filter((each) => each.uid !== action.player.uid)].slice(0, RECENT_MAX)
      return { ...state, recent }
    }
    case 'dock': {
      const count = (state.docks[action.route] ?? 0) + action.delta
      if (count <= 0 && !(action.route in state.docks)) return state
      const docks = { ...state.docks }
      if (count > 0) docks[action.route] = count
      else delete docks[action.route]
      return { ...state, docks }
    }
  }
}

/** 최근 선수 한 줄에 쓰는 설명: 포지션, 나이, 구단을 쉼표로 이은 글(빈 칸은 건너뛴다) */
export function metaOf(seed: Pick<PlayerSeed, 'position' | 'age' | 'club'>): string {
  return [seed.position, seed.age !== undefined && seed.age !== null ? `${seed.age}세` : '', seed.club].filter(Boolean).join(', ')
}

let state: PanelState = EMPTY_PANEL
const listeners = new Set<() => void>()
const jumpers = new Set<(route: Route, uid: number) => void>()

function commit(next: PanelState): void {
  if (next === state) return
  state = next
  for (const listener of [...listeners]) listener()
}

export const playerPanel = {
  /**
   * 그 화면에 선수 한 명의 창을 연다(그 화면에 열려 있던 창은 이 선수로 바뀐다). seed가 있으면 이번 실행에서 본 선수에도 적는다.
   * 찾기 창(search)과 목록(list)에서 연 것은 새 선수에게 '넘어간' 것이라 onJump로 알린다(표의 줄을 옮기는 것은 알리지 않는다).
   */
  open(route: Route, request: PanelRequest): void {
    // 열 때마다 새 요청 값으로 적는다. 창은 열기 요청 하나에 초점을 한 번만 가져가므로(RoutePanel), 이미 쓴 값을 다시 넘겨도(뒤로 가기) 새로 연 것으로 센다
    let next = panelStep(state, { type: 'open', route, request: { ...request } })
    if (request.seed) next = panelStep(next, { type: 'seen', player: { uid: request.uid, name: request.seed.name, meta: metaOf(request.seed) } })
    commit(next)
    if (request.from === 'search' || request.from === 'list') for (const jumped of [...jumpers]) jumped(route, request.uid)
  },
  close(route: Route): void {
    commit(panelStep(state, { type: 'close', route }))
  },
  /** 이번 실행에서 본 선수로 적는다(최근 것이 앞, 겹치지 않게 다섯 명까지) */
  seen(player: RecentPlayer): void {
    const at = state.recent.findIndex((each) => each.uid === player.uid)
    // 이미 맨 앞에 같은 글로 있으면 아무것도 바꾸지 않는다(창이 그려질 때마다 불러도 다시 그리게 하지 않는다)
    if (at === 0 && state.recent[0].name === player.name && state.recent[0].meta === player.meta) return
    commit(panelStep(state, { type: 'seen', player }))
  },
  /**
   * DrawerDock가 붙을 때 부른다. 붙은 곳이 있는 동안 그 화면에서는 Host가 비킨다. 돌려주는 함수를 부르면 떼어 낸다(여러 번 불러도 한 번만 센다).
   */
  registerDock(route: Route): () => void {
    commit(panelStep(state, { type: 'dock', route, delta: 1 }))
    let attached = true
    return () => {
      if (!attached) return
      attached = false
      commit(panelStep(state, { type: 'dock', route, delta: -1 }))
    }
  },
  hasDock(route: Route): boolean {
    return (state.docks[route] ?? 0) > 0
  },
  get(): PanelState {
    return state
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  /** 찾기 창이나 목록으로 다른 선수에게 넘어갈 때 알린다(선수 차례에 쌓는 쪽이 듣는다) */
  onJump(listener: (route: Route, uid: number) => void): () => void {
    jumpers.add(listener)
    return () => {
      jumpers.delete(listener)
    }
  },
  /** 모두 비운다: 다른 세이브를 적용하면 지난 세이브의 선수 번호가 다른 사람을 가리킬 수 있다. 붙어 있는 Dock의 수는 그대로 둔다 */
  reset(): void {
    commit({ ...EMPTY_PANEL, docks: state.docks })
  }
}

/** 그 화면에 열려 있는 창(없으면 null). 바뀔 때만 다시 그려진다 */
export function usePanel(route: Route): PanelRequest | null {
  return useSyncExternalStore(playerPanel.subscribe, () => playerPanel.get().byRoute[route] ?? null)
}

/** 그 화면에 DrawerDock가 붙어 있는가(PlayerPanelHost가 비킬지 정한다) */
export function useHasDock(route: Route): boolean {
  return useSyncExternalStore(playerPanel.subscribe, () => playerPanel.hasDock(route))
}

/** 이번 실행에서 본 선수(최근 것이 앞) */
export function useRecentPlayers(): readonly RecentPlayer[] {
  return useSyncExternalStore(playerPanel.subscribe, () => playerPanel.get().recent)
}

/**
 * 표의 줄 하나를 창이 먼저 그릴 값으로. 칸은 열의 항목 id(field)로 바꿔 담는다(열 이름이 파일마다 달라도 같은 열쇠로 읽도록).
 * 항목 id가 없는 열은 담지 않는다.
 */
export function seedFromRow(row: PlayerRow, columns: ColumnInfo[]): PlayerSeed {
  const cells: Record<string, CellValue> = {}
  for (const column of columns) {
    const cell = row.cells[column.header]
    if (column.field && cell) cells[column.field] = cell
  }
  const text = (field: string): string | undefined => cells[field]?.raw || undefined
  const number = (field: string): number | null => cells[field]?.num ?? null
  return { name: row.name, position: text('position'), age: number('age'), club: text('club'), ca: number('ability'), pa: number('potential'), cells }
}

// ---------- 받아 둔 선수 정보 ----------

export interface ProfileCache {
  /** 지금 쓰는 열쇠(dataKey)를 정한다. 열쇠가 바뀌면(다른 세이브, 3분마다 새로 받은 값) 받아 둔 것을 모두 비운다 */
  use(key: string): void
  /** 받아 둔 정보(없으면 undefined). 꺼낸 것은 가장 최근에 쓴 것으로 친다 */
  get(uid: number): PlayerProfile | undefined
  /** 받은 정보를 적는다. 그 정보를 청한 때의 열쇠가 지금 열쇠가 아니면(늦게 온 옛 답) 버린다. limit을 넘기면 가장 오래 쓰지 않은 것부터 버린다 */
  set(uid: number, profile: PlayerProfile, key: string): void
  clear(): void
  readonly size: number
}

/** 선수 정보를 limit명까지 기억하는 작은 저장소(가장 오래 쓰지 않은 것부터 버린다) */
export function createProfileCache(limit: number): ProfileCache {
  const entries = new Map<number, PlayerProfile>()
  let current = ''
  return {
    use(key) {
      if (key === current) return
      current = key
      entries.clear()
    },
    get(uid) {
      const found = entries.get(uid)
      if (found === undefined) return undefined
      entries.delete(uid)
      entries.set(uid, found)
      return found
    },
    set(uid, profile, key) {
      if (key !== current) return
      entries.delete(uid)
      entries.set(uid, profile)
      while (entries.size > limit) entries.delete(entries.keys().next().value as number)
    },
    clear() {
      entries.clear()
    },
    get size() {
      return entries.size
    }
  }
}

/** 창들이 함께 쓰는 선수 정보 저장소(세이브나 게임 값이 바뀌면 dataKey가 바뀌어 비워진다) */
export const profileCache: ProfileCache = createProfileCache(PROFILE_KEEP)

/** 찾기 창의 결과 한 줄(에디터 목록과 같은 꼴)을 창이 먼저 그릴 값으로: 이름, 포지션, 나이, 소속, 현재·잠재 능력 */
export function seedFromListItem(item: EditorListItem): PlayerSeed {
  return { name: item.name, position: item.position || undefined, age: item.age, club: item.club || undefined, ca: item.ca, pa: item.pa }
}

// ---------- 선수 정보를 청하는 때 ----------

/** 선수 정보를 청하기 전에 기다리는 시간(밀리초). 줄을 빠르게 넘길 때 요청이 쌓이지 않게 한다(C-16: 0.15~0.2초) */
export const PROFILE_DELAY = 150

export interface ProfileJob {
  uid: number
  /** 지금의 dataKey. 받은 정보를 cache에 적을 때 쓴다. 없으면 cache를 쓰지 않는다 */
  key: string | undefined
  cache: ProfileCache | undefined
  load(uid: number): Promise<PlayerProfile | null>
  /** 이 선수의 답을 알린다(받지 못했으면 null). 돌려준 함수로 그만두면 알리지 않는다 */
  onResult(profile: PlayerProfile | null): void
  delay?: number
}

/**
 * uid의 선수 정보를 delay 뒤에 청한다. 돌려주는 함수를 부르면 그만둔다:
 * 아직 청하기 전이면 청하지 않고(줄을 빠르게 넘기면 마지막 선수만 청한다), 이미 청했으면 답이 와도 알리지 않는다
 * (마지막 선수의 답만 화면에 쓴다). 그만둔 뒤에 온 답도 받은 정보이므로 cache에는 적는다(다시 돌아오면 바로 그린다).
 */
export function scheduleProfile(job: ProfileJob): () => void {
  let stopped = false
  const timer = setTimeout(() => {
    job.load(job.uid).then(
      (profile) => {
        if (profile && job.cache && job.key !== undefined) job.cache.set(job.uid, profile, job.key)
        if (!stopped) job.onResult(profile)
      },
      () => {
        if (!stopped) job.onResult(null)
      }
    )
  }, job.delay ?? PROFILE_DELAY)
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
