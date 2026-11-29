import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProfileCache, EMPTY_PANEL, metaOf, PROFILE_DELAY, PROFILE_KEEP, panelStep, playerPanel, RECENT_MAX, scheduleProfile, seedFromListItem, seedFromRow, type PanelRequest, type PanelState, type RecentPlayer } from '../src/renderer/src/lib/playerPanel'
import type { CellValue, ColumnInfo, PlayerRow } from '../src/shared/types'
import type { PlayerProfile } from '../src/shared/world'

const request = (uid: number, patch: Partial<PanelRequest> = {}): PanelRequest => ({ uid, from: 'table', ...patch })
const person = (uid: number): RecentPlayer => ({ uid, name: `선수${uid}`, meta: '' })

describe('panelStep: 화면마다 열린 선수', () => {
  it('화면마다 따로 열린다: 한 화면의 창을 닫아도 다른 화면의 창은 그대로다', () => {
    let state: PanelState = EMPTY_PANEL
    state = panelStep(state, { type: 'open', route: 'dashboard', request: request(1001) })
    state = panelStep(state, { type: 'open', route: 'squad', request: request(1002) })
    expect(state.byRoute.dashboard?.uid).toBe(1001)
    expect(state.byRoute.squad?.uid).toBe(1002)
    state = panelStep(state, { type: 'close', route: 'dashboard' })
    expect(state.byRoute.dashboard).toBeUndefined()
    expect(state.byRoute.squad?.uid).toBe(1002)
  })

  it('같은 화면에서 다시 열면 그 화면의 창이 새 선수로 바뀐다', () => {
    let state = panelStep(EMPTY_PANEL, { type: 'open', route: 'targets', request: request(1001) })
    state = panelStep(state, { type: 'open', route: 'targets', request: request(1005, { from: 'search' }) })
    expect(state.byRoute.targets).toEqual({ uid: 1005, from: 'search' })
  })

  it('열려 있지 않은 창을 닫으면 같은 상태를 돌려준다(쓸데없이 다시 그려지지 않는다)', () => {
    expect(panelStep(EMPTY_PANEL, { type: 'close', route: 'squad' })).toBe(EMPTY_PANEL)
  })

  it('받은 상태를 고치지 않는다', () => {
    const before: PanelState = { byRoute: { squad: request(1) }, recent: [person(1)], docks: { squad: 1 } }
    const frozen = JSON.stringify(before)
    panelStep(before, { type: 'open', route: 'squad', request: request(2) })
    panelStep(before, { type: 'close', route: 'squad' })
    panelStep(before, { type: 'seen', player: person(2) })
    panelStep(before, { type: 'dock', route: 'squad', delta: 1 })
    expect(JSON.stringify(before)).toBe(frozen)
  })

  it('최근 선수: 최근 것이 앞이고 겹치지 않으며 다섯 명까지다', () => {
    expect(RECENT_MAX).toBe(5)
    let state: PanelState = EMPTY_PANEL
    for (const uid of [1, 2, 3, 4, 5, 6, 7]) state = panelStep(state, { type: 'seen', player: person(uid) })
    expect(state.recent.map((each) => each.uid)).toEqual([7, 6, 5, 4, 3])
    // 본 선수를 다시 보면 맨 앞으로 오고 겹치지 않는다
    state = panelStep(state, { type: 'seen', player: person(5) })
    expect(state.recent.map((each) => each.uid)).toEqual([5, 7, 6, 4, 3])
    // 다섯 명 안에 있는 선수를 다시 봐도 다섯 명을 넘지 않는다
    state = panelStep(state, { type: 'seen', player: person(3) })
    expect(state.recent).toHaveLength(5)
    expect(state.recent[0].uid).toBe(3)
  })

  it('붙은 자리(Dock)의 수: 둘 붙이면 둘을 뗄 때까지 남고, 없는데 떼면 그대로다', () => {
    let state = panelStep(EMPTY_PANEL, { type: 'dock', route: 'squad', delta: 1 })
    state = panelStep(state, { type: 'dock', route: 'squad', delta: 1 })
    expect(state.docks.squad).toBe(2)
    state = panelStep(state, { type: 'dock', route: 'squad', delta: -1 })
    expect(state.docks.squad).toBe(1)
    state = panelStep(state, { type: 'dock', route: 'squad', delta: -1 })
    expect(state.docks.squad).toBeUndefined()
    expect(panelStep(state, { type: 'dock', route: 'squad', delta: -1 })).toBe(state)
  })
})

describe('playerPanel: 화면 밖 저장소', () => {
  beforeEach(() => playerPanel.reset())

  it('화면마다 따로 열리고 닫힌다', () => {
    playerPanel.open('dashboard', request(1001, { from: 'search' }))
    playerPanel.open('settings', request(1002))
    expect(playerPanel.get().byRoute.dashboard?.uid).toBe(1001)
    expect(playerPanel.get().byRoute.settings?.uid).toBe(1002)
    expect(playerPanel.get().byRoute.squad).toBeUndefined()
    playerPanel.close('dashboard')
    expect(playerPanel.get().byRoute.dashboard).toBeUndefined()
    expect(playerPanel.get().byRoute.settings?.uid).toBe(1002)
  })

  it('열 때마다 새 요청이다: 같은 요청 값을 다시 넘겨도 다른 객체로 적힌다(창이 열기 요청마다 초점을 한 번 가져가므로)', () => {
    const same = request(1001, { from: 'history' })
    playerPanel.open('dashboard', same)
    const first = playerPanel.get().byRoute.dashboard
    playerPanel.open('dashboard', same)
    const second = playerPanel.get().byRoute.dashboard
    expect(first).toEqual(same)
    expect(second).toEqual(same)
    expect(second).not.toBe(first)
    expect(first).not.toBe(same)
  })

  it('최근 5명: 최근 것이 앞이고 겹치지 않는다', () => {
    for (const uid of [1, 2, 3, 4, 5, 6]) playerPanel.seen(person(uid))
    expect(playerPanel.get().recent.map((each) => each.uid)).toEqual([6, 5, 4, 3, 2])
    playerPanel.seen({ uid: 4, name: '선수4', meta: '바뀐 설명' })
    expect(playerPanel.get().recent.map((each) => each.uid)).toEqual([4, 6, 5, 3, 2])
    expect(playerPanel.get().recent[0].meta).toBe('바뀐 설명')
  })

  it('먼저 그릴 값(seed)이 있는 창을 열면 그 선수가 최근 선수에도 적힌다(포지션, 나이, 구단을 쉼표로)', () => {
    playerPanel.open('dashboard', request(1030, { from: 'search', seed: { name: '한지후', position: 'D (C)', age: 24, club: '한강 유나이티드' } }))
    expect(playerPanel.get().recent).toEqual([{ uid: 1030, name: '한지후', meta: 'D (C), 24세, 한강 유나이티드' }])
    // seed가 없으면 이름을 모르므로 적지 않는다
    playerPanel.open('dashboard', request(1031, { from: 'search' }))
    expect(playerPanel.get().recent.map((each) => each.uid)).toEqual([1030])
  })

  it('이미 맨 앞에 같은 글로 있는 선수를 다시 적으면 알리지 않는다', () => {
    let notified = 0
    playerPanel.seen(person(7))
    const stop = playerPanel.subscribe(() => notified++)
    playerPanel.seen(person(7))
    expect(notified).toBe(0)
    playerPanel.seen(person(8))
    expect(notified).toBe(1)
    stop()
  })

  it('search와 list로 열면 onJump를 부르고, table과 history로 열면 부르지 않는다', () => {
    const jumps: Array<[string, number]> = []
    const stop = playerPanel.onJump((route, uid) => jumps.push([route, uid]))
    playerPanel.open('dashboard', request(1, { from: 'search' }))
    playerPanel.open('squad', request(2, { from: 'list' }))
    playerPanel.open('squad', request(3, { from: 'table' }))
    playerPanel.open('targets', request(4, { from: 'history' }))
    expect(jumps).toEqual([
      ['dashboard', 1],
      ['squad', 2]
    ])
    stop()
    playerPanel.open('dashboard', request(5, { from: 'search' }))
    expect(jumps).toHaveLength(2)
  })

  it('registerDock 뒤에는 hasDock이 참이고, 떼면 거짓이다. 뗀 함수를 두 번 불러도 한 번만 센다', () => {
    expect(playerPanel.hasDock('squad')).toBe(false)
    const first = playerPanel.registerDock('squad')
    expect(playerPanel.hasDock('squad')).toBe(true)
    expect(playerPanel.hasDock('targets')).toBe(false)
    const second = playerPanel.registerDock('squad')
    first()
    first()
    // 둘 가운데 하나만 뗐으므로 아직 붙어 있다
    expect(playerPanel.hasDock('squad')).toBe(true)
    second()
    expect(playerPanel.hasDock('squad')).toBe(false)
  })

  it('바뀔 때만 알린다: 열기, 닫기, 붙이기는 알리고, 열려 있지 않은 창을 닫는 것은 알리지 않는다', () => {
    let notified = 0
    const stop = playerPanel.subscribe(() => notified++)
    playerPanel.close('squad')
    expect(notified).toBe(0)
    playerPanel.open('squad', request(1))
    expect(notified).toBe(1)
    playerPanel.close('squad')
    expect(notified).toBe(2)
    const detach = playerPanel.registerDock('squad')
    expect(notified).toBe(3)
    detach()
    expect(notified).toBe(4)
    stop()
    playerPanel.open('squad', request(2))
    expect(notified).toBe(4)
  })

  it('reset은 열린 창과 최근 선수를 비우되, 붙어 있는 Dock은 그대로 둔다', () => {
    playerPanel.open('squad', request(1, { seed: { name: '가' } }))
    const detach = playerPanel.registerDock('targets')
    playerPanel.reset()
    expect(playerPanel.get().byRoute).toEqual({})
    expect(playerPanel.get().recent).toEqual([])
    expect(playerPanel.hasDock('targets')).toBe(true)
    detach()
    expect(playerPanel.hasDock('targets')).toBe(false)
  })
})

describe('seedFromRow와 metaOf', () => {
  const column = (header: string, field: string | null, isAttr = false): ColumnInfo => ({ header, field, group: isAttr ? 'technical' : 'info', short: header, label: header, isAttr, numeric: true })
  const text = (raw: string): CellValue => ({ raw, num: null })
  const num = (value: number): CellValue => ({ raw: String(value), num: value })
  const columns: ColumnInfo[] = [
    column('이름', 'name'),
    column('포지션', 'position'),
    column('나이', 'age'),
    column('소속 구단', 'club'),
    column('현재 능력', 'ability'),
    column('잠재 능력', 'potential'),
    column('일대일 마크', 'marking', true),
    column('내가 만든 열', null)
  ]
  const row: PlayerRow = {
    idx: 1030,
    name: '한지후',
    cells: {
      이름: text('한지후'),
      포지션: text('D (C)'),
      나이: num(24),
      '소속 구단': text('한강 유나이티드'),
      '현재 능력': num(144),
      '잠재 능력': num(160),
      '일대일 마크': { raw: '12-15', num: 13.5, range: [12, 15] },
      '내가 만든 열': text('메모')
    }
  }

  it('줄의 값을 창이 먼저 그릴 값으로 바꾼다. 칸은 열 이름이 아니라 항목 id로 담긴다', () => {
    const seed = seedFromRow(row, columns)
    expect(seed).toMatchObject({ name: '한지후', position: 'D (C)', age: 24, club: '한강 유나이티드', ca: 144, pa: 160 })
    expect(seed.cells?.marking.range).toEqual([12, 15])
    expect(seed.cells?.position.raw).toBe('D (C)')
    // 항목 id가 없는 열은 담지 않는다
    expect(Object.keys(seed.cells ?? {})).not.toContain('내가 만든 열')
    expect(Object.keys(seed.cells ?? {})).not.toContain('메모')
  })

  it('없는 칸은 비어 있는 값으로 둔다(모르는 값을 지어내지 않는다)', () => {
    const seed = seedFromRow({ idx: 1, name: '가', cells: {} }, columns)
    expect(seed).toMatchObject({ name: '가', position: undefined, age: null, club: undefined, ca: null, pa: null })
    expect(seed.cells).toEqual({})
    expect(seedFromRow({ idx: 1, name: '가', cells: { '소속 구단': text('') } }, columns).club).toBeUndefined()
  })

  it('찾기 창의 결과 한 줄을 먼저 그릴 값으로: 이름, 포지션, 나이, 소속, 현재·잠재 능력(빈 글은 없는 값으로)', () => {
    expect(seedFromListItem({ uid: 1005, name: '차로운', age: 20, position: 'M (C)', club: '가온 시티', ca: 174, pa: 197 })).toEqual({
      name: '차로운',
      position: 'M (C)',
      age: 20,
      club: '가온 시티',
      ca: 174,
      pa: 197
    })
    expect(seedFromListItem({ uid: 1, name: '가', age: null, position: '', club: '', ca: 100, pa: 120 })).toEqual({ name: '가', position: undefined, age: null, club: undefined, ca: 100, pa: 120 })
  })

  it('최근 선수의 설명: 포지션, 나이, 구단을 쉼표로 잇고 빈 칸은 건너뛴다', () => {
    expect(metaOf({ position: 'D (C)', age: 24, club: '한강 유나이티드' })).toBe('D (C), 24세, 한강 유나이티드')
    expect(metaOf({ age: 24 })).toBe('24세')
    expect(metaOf({ position: '', age: null, club: undefined })).toBe('')
  })
})

describe('createProfileCache: 받은 선수 정보 20명을 기억한다', () => {
  const profile = (uid: number): PlayerProfile => ({ uid }) as PlayerProfile

  it('20명까지 기억하고 넘치면 가장 오래 쓰지 않은 것부터 버린다', () => {
    expect(PROFILE_KEEP).toBe(20)
    const cache = createProfileCache(PROFILE_KEEP)
    cache.use('세이브 A')
    for (let uid = 1; uid <= 25; uid++) cache.set(uid, profile(uid), '세이브 A')
    expect(cache.size).toBe(20)
    expect(cache.get(5)).toBeUndefined()
    expect(cache.get(6)?.uid).toBe(6)
    expect(cache.get(25)?.uid).toBe(25)
  })

  it('꺼내 본 선수는 가장 최근에 쓴 것으로 쳐서 늦게 버린다', () => {
    const cache = createProfileCache(3)
    cache.use('A')
    for (const uid of [1, 2, 3]) cache.set(uid, profile(uid), 'A')
    cache.get(1)
    cache.set(4, profile(4), 'A')
    expect(cache.get(2)).toBeUndefined()
    expect(cache.get(1)?.uid).toBe(1)
    expect(cache.get(3)?.uid).toBe(3)
    expect(cache.get(4)?.uid).toBe(4)
  })

  it('같은 선수를 다시 적으면 새 정보로 바뀌고 한 명으로 센다', () => {
    const cache = createProfileCache(3)
    cache.use('A')
    cache.set(1, profile(1), 'A')
    const next = { ...profile(1), ca: 150 } as PlayerProfile
    cache.set(1, next, 'A')
    expect(cache.size).toBe(1)
    expect(cache.get(1)).toBe(next)
  })

  it('열쇠(dataKey)가 바뀌면 모두 비운다. 같은 열쇠를 다시 줘도 비우지 않는다', () => {
    const cache = createProfileCache(5)
    cache.use('세이브 A')
    cache.set(1, profile(1), '세이브 A')
    cache.use('세이브 A')
    expect(cache.get(1)?.uid).toBe(1)
    cache.use('세이브 A, 새로 받은 값')
    expect(cache.size).toBe(0)
    expect(cache.get(1)).toBeUndefined()
  })

  it('늦게 온 옛 답(옛 열쇠로 청한 정보)은 버린다', () => {
    const cache = createProfileCache(5)
    cache.use('옛')
    cache.use('새')
    cache.set(1, profile(1), '옛')
    expect(cache.size).toBe(0)
    cache.set(2, profile(2), '새')
    expect(cache.get(2)?.uid).toBe(2)
  })

  it('clear는 모두 비운다', () => {
    const cache = createProfileCache(5)
    cache.use('A')
    cache.set(1, profile(1), 'A')
    cache.clear()
    expect(cache.size).toBe(0)
  })
})

describe('scheduleProfile: 0.15초 늦춰 청하고 마지막 선수의 답만 쓴다', () => {
  const profile = (uid: number): PlayerProfile => ({ uid }) as PlayerProfile

  /** 청한 선수 번호를 적어 두고, 답은 시험이 직접 푸는 가짜 창구 */
  function makeLoad() {
    const asked: number[] = []
    const waiting = new Map<number, { resolve(value: PlayerProfile | null): void; reject(error: Error): void }>()
    const load = (uid: number): Promise<PlayerProfile | null> => {
      asked.push(uid)
      return new Promise((resolve, reject) => waiting.set(uid, { resolve, reject }))
    }
    return { asked, waiting, load }
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('0.15초가 지나기 전에는 청하지 않고, 지나면 한 번 청한다', async () => {
    expect(PROFILE_DELAY).toBe(150)
    const { asked, waiting, load } = makeLoad()
    const results: Array<PlayerProfile | null> = []
    scheduleProfile({ uid: 1001, key: 'A', cache: undefined, load, onResult: (value) => results.push(value) })
    vi.advanceTimersByTime(PROFILE_DELAY - 1)
    expect(asked).toEqual([])
    vi.advanceTimersByTime(1)
    expect(asked).toEqual([1001])
    waiting.get(1001)?.resolve(profile(1001))
    await vi.advanceTimersByTimeAsync(0)
    expect(results.map((each) => each?.uid)).toEqual([1001])
  })

  it('줄을 빠르게 다섯 번 넘겨도(앞의 것을 그만두고 다시 청해도) 청하는 것은 마지막 선수 하나다', () => {
    const { asked, load } = makeLoad()
    let stop: () => void = () => undefined
    for (const uid of [1001, 1002, 1003, 1004, 1005]) {
      stop()
      stop = scheduleProfile({ uid, key: 'A', cache: undefined, load, onResult: () => undefined })
      vi.advanceTimersByTime(40)
    }
    expect(asked).toEqual([])
    vi.advanceTimersByTime(PROFILE_DELAY)
    expect(asked).toEqual([1005])
  })

  it('청하기 전에 그만두면 한 번도 청하지 않는다', () => {
    const { asked, load } = makeLoad()
    const stop = scheduleProfile({ uid: 1001, key: 'A', cache: undefined, load, onResult: () => undefined })
    vi.advanceTimersByTime(PROFILE_DELAY - 1)
    stop()
    vi.advanceTimersByTime(1000)
    expect(asked).toEqual([])
  })

  it('이미 청한 뒤에 그만두면 답이 와도 화면에 알리지 않는다. 그래도 받은 정보는 저장소에 적는다', async () => {
    const { waiting, load } = makeLoad()
    const cache = createProfileCache(PROFILE_KEEP)
    cache.use('A')
    const results: Array<PlayerProfile | null> = []
    const stop = scheduleProfile({ uid: 1001, key: 'A', cache, load, onResult: (value) => results.push(value) })
    vi.advanceTimersByTime(PROFILE_DELAY)
    stop()
    waiting.get(1001)?.resolve(profile(1001))
    await vi.advanceTimersByTimeAsync(0)
    expect(results).toEqual([])
    expect(cache.get(1001)?.uid).toBe(1001)
  })

  it('답을 기다리는 사이 열쇠가 바뀌면(세이브가 바뀜) 옛 답은 저장소에 적히지 않는다', async () => {
    const { waiting, load } = makeLoad()
    const cache = createProfileCache(PROFILE_KEEP)
    cache.use('옛 세이브')
    scheduleProfile({ uid: 1001, key: '옛 세이브', cache, load, onResult: () => undefined })
    vi.advanceTimersByTime(PROFILE_DELAY)
    cache.use('새 세이브')
    waiting.get(1001)?.resolve(profile(1001))
    await vi.advanceTimersByTimeAsync(0)
    expect(cache.size).toBe(0)
  })

  it('못 받으면(오류, 빈 답) null로 알리고, 빈 답은 저장소에 적지 않는다', async () => {
    const { waiting, load } = makeLoad()
    const cache = createProfileCache(PROFILE_KEEP)
    cache.use('A')
    const results: Array<PlayerProfile | null> = []
    scheduleProfile({ uid: 1001, key: 'A', cache, load, onResult: (value) => results.push(value) })
    scheduleProfile({ uid: 1002, key: 'A', cache, load, onResult: (value) => results.push(value) })
    vi.advanceTimersByTime(PROFILE_DELAY)
    waiting.get(1001)?.reject(new Error('게임이 대답하지 않습니다'))
    waiting.get(1002)?.resolve(null)
    await vi.advanceTimersByTimeAsync(0)
    expect(results).toEqual([null, null])
    expect(cache.size).toBe(0)
  })

  it('열쇠가 없으면(옛 부름) 저장소를 쓰지 않는다', async () => {
    const { waiting, load } = makeLoad()
    const cache = createProfileCache(PROFILE_KEEP)
    cache.use('A')
    scheduleProfile({ uid: 1001, key: undefined, cache, load, onResult: () => undefined })
    vi.advanceTimersByTime(PROFILE_DELAY)
    waiting.get(1001)?.resolve(profile(1001))
    await vi.advanceTimersByTimeAsync(0)
    expect(cache.size).toBe(0)
  })
})
