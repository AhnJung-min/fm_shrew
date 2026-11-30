import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createNav, navStep, type NavState, type Route } from '../src/renderer/src/lib/nav'
import { connectPanelHistory, createRequestMemory, isJumpOpen, requestForEntry } from '../src/renderer/src/lib/panelHistory'
import { playerPanel, type PanelRequest } from '../src/renderer/src/lib/playerPanel'

const start = (route: Route = 'dashboard'): NavState => ({ entries: [{ route, player: null }], at: 0 })
const playersOf = (state: NavState): Array<number | null> => state.entries.map((entry) => entry.player)
const routesOf = (state: NavState): Route[] => state.entries.map((entry) => entry.route)
const shown = (route: Route): PanelRequest | undefined => playerPanel.get().byRoute[route]

describe('panelHistory: requestForEntry', () => {
  it('선수가 있는 칸은 그 선수를 from "history"로 여는 요청이다', () => {
    expect(requestForEntry({ route: 'dashboard', player: 1005 })).toEqual({ uid: 1005, from: 'history' })
  })

  it('선수가 없는 칸은 null이다(그 화면의 창을 닫는다)', () => {
    expect(requestForEntry({ route: 'targets', player: null })).toBeNull()
  })

  it('처음 연 요청을 기억해 두었으면 먼저 그릴 값과 기준 한 줄을 그대로 쓰고 from만 history로 바꾼다', () => {
    const seed = { name: '한도윤', age: 24 }
    const basis = { line: '중앙 수비 기준: 오면 주전감', core: ['marking'], support: ['pace'] }
    const first: PanelRequest = { uid: 1028, seed, basis, from: 'table', canEdit: true }
    expect(requestForEntry({ route: 'targets', player: 1028 }, first)).toEqual({ uid: 1028, seed, basis, from: 'history', canEdit: true })
  })

  it('기억해 둔 요청이 다른 선수의 것이면 쓰지 않는다', () => {
    const other: PanelRequest = { uid: 1006, seed: { name: '서건우' }, from: 'table' }
    expect(requestForEntry({ route: 'targets', player: 1028 }, other)).toEqual({ uid: 1028, from: 'history' })
  })

  it('기억한 요청을 바꾸지 않는다(되살린 요청은 새 값이다)', () => {
    const first: PanelRequest = { uid: 1028, from: 'table' }
    const restored = requestForEntry({ route: 'targets', player: 1028 }, first)
    expect(restored).not.toBe(first)
    expect(first.from).toBe('table')
  })
})

describe('panelHistory: 열어 본 요청 기억', () => {
  it('(화면, 선수)마다 기억하고, 한도를 넘으면 가장 오래 안 쓴 것부터 버린다', () => {
    const memory = createRequestMemory(2)
    memory.remember('targets', { uid: 1, from: 'table' })
    memory.remember('squad', { uid: 2, from: 'table' })
    memory.remember('targets', { uid: 1, from: 'table', canEdit: true })
    memory.remember('dashboard', { uid: 3, from: 'list' })
    expect(memory.size).toBe(2)
    expect(memory.recall('squad', 2)).toBeUndefined()
    expect(memory.recall('targets', 1)?.canEdit).toBe(true)
    expect(memory.recall('dashboard', 3)?.uid).toBe(3)
  })

  it('같은 번호라도 화면이 다르면 따로다', () => {
    const memory = createRequestMemory(5)
    memory.remember('targets', { uid: 7, from: 'table', canEdit: true })
    expect(memory.recall('squad', 7)).toBeUndefined()
  })
})

describe('panelHistory: 찾기와 목록으로 넘어가기는 쌓이고 표의 줄은 쌓이지 않는다', () => {
  it('isJumpOpen은 찾기 창과 목록만 센다', () => {
    expect(isJumpOpen({ uid: 1, from: 'search' })).toBe(true)
    expect(isJumpOpen({ uid: 1, from: 'list' })).toBe(true)
    expect(isJumpOpen({ uid: 1, from: 'table' })).toBe(false)
    expect(isJumpOpen({ uid: 1, from: 'history' })).toBe(false)
  })
})

describe('panelHistory: 선수 차례와 선수 정보 창을 잇는다', () => {
  let stop: (() => void) | null = null
  beforeEach(() => playerPanel.reset())
  afterEach(() => {
    stop?.()
    stop = null
    playerPanel.reset()
  })
  const connect = (state: NavState = start()) => {
    const nav = createNav(state)
    stop = connectPanelHistory(nav, playerPanel)
    return nav
  }

  it('찾기 창으로 다른 선수에게 넘어가면 칸이 쌓이고, 뒤로 가면 앞에 본 선수의 창이 다시 열린다(찾기 → 다른 선수 → 뒤로 → 앞 선수)', () => {
    const nav = connect()
    playerPanel.open('dashboard', { uid: 1005, seed: { name: '차로운' }, from: 'search' })
    playerPanel.open('dashboard', { uid: 1006, seed: { name: '서건우' }, from: 'search' })
    expect(playersOf(nav.get())).toEqual([null, 1005, 1006])
    expect(nav.get().at).toBe(2)

    nav.back()
    expect(shown('dashboard')?.uid).toBe(1005)
    expect(shown('dashboard')?.from).toBe('history')
    // 처음 연 요청의 먼저 그릴 값을 되살린다(큰 숫자가 깜빡이지 않는다)
    expect(shown('dashboard')?.seed?.name).toBe('차로운')
    expect(nav.get().at).toBe(1)

    nav.back()
    expect(shown('dashboard')).toBeUndefined()
    expect(nav.get().at).toBe(0)
  })

  it('앞으로 가면 뒤로 가기 전의 선수가 다시 열린다', () => {
    const nav = connect()
    playerPanel.open('dashboard', { uid: 1005, from: 'list' })
    playerPanel.open('dashboard', { uid: 1006, from: 'list' })
    nav.back()
    nav.back()
    nav.forward()
    expect(shown('dashboard')?.uid).toBe(1005)
    nav.forward()
    expect(shown('dashboard')?.uid).toBe(1006)
  })

  it('같은 선수를 다시 열어도 칸이 더 쌓이지 않는다', () => {
    const nav = connect()
    playerPanel.open('dashboard', { uid: 1005, from: 'search' })
    playerPanel.open('dashboard', { uid: 1005, from: 'search' })
    expect(playersOf(nav.get())).toEqual([null, 1005])
  })

  it('표의 줄을 열고 옮기고 닫는 것은 지금 칸의 선수만 바꾼다(칸이 쌓이지 않는다)', () => {
    const nav = connect(start('targets'))
    playerPanel.open('targets', { uid: 1028, from: 'table' })
    expect(playersOf(nav.get())).toEqual([1028])
    playerPanel.open('targets', { uid: 1112, from: 'table' })
    expect(playersOf(nav.get())).toEqual([1112])
    playerPanel.close('targets')
    expect(playersOf(nav.get())).toEqual([null])
    expect(nav.get().entries).toHaveLength(1)
  })

  it('다른 화면으로 갔다 뒤로 오면 그 화면의 창이 그대로다(화면마다 열린 선수)', () => {
    const nav = connect(start('targets'))
    playerPanel.open('targets', { uid: 1028, seed: { name: '도하람' }, basis: { line: '기준 한 줄', core: [], support: [] }, from: 'table' })
    nav.go('squad')
    expect(routesOf(nav.get())).toEqual(['targets', 'squad'])
    expect(playersOf(nav.get())).toEqual([1028, null])
    nav.back()
    expect(shown('targets')?.uid).toBe(1028)
    // 창은 닫히지도 다시 열리지도 않았다(처음 요청 그대로)
    expect(shown('targets')?.from).toBe('table')
    expect(shown('targets')?.basis?.line).toBe('기준 한 줄')
  })

  it('이미 창이 열린 화면으로 가면 새 칸이 그 선수를 쥔다', () => {
    const nav = connect(start('squad'))
    playerPanel.open('squad', { uid: 1003, from: 'table' })
    nav.go('targets')
    nav.go('squad')
    expect(playersOf(nav.get())).toEqual([1003, null, 1003])
  })

  it('다른 화면에 선수가 열려 있으면 뒤로 가서 그 칸의 창을 되살린다(전술판 → 영입 후보 → 뒤로는 그 화면 그대로)', () => {
    const nav = connect(start('squad'))
    playerPanel.open('squad', { uid: 1003, seed: { name: '진태윤' }, from: 'table' })
    nav.go('targets')
    playerPanel.open('targets', { uid: 1028, from: 'search' })
    expect(playersOf(nav.get())).toEqual([1003, null, 1028])
    nav.back()
    // 찾기로 넘어간 칸(영입 후보의 1028)에서 한 칸 뒤: 선수 없는 영입 후보 칸이라 그 화면의 창이 닫힌다
    expect(nav.get().entries[nav.get().at]).toEqual({ route: 'targets', player: null })
    expect(shown('targets')).toBeUndefined()
    nav.back()
    expect(nav.get().entries[nav.get().at].route).toBe('squad')
    expect(shown('squad')?.uid).toBe(1003)
  })

  it('찾아서 연 선수 뒤에 표의 줄을 열어도(지금 칸만 바뀜) 뒤로 가면 찾기 앞의 칸이다', () => {
    const nav = connect(start('targets'))
    playerPanel.open('targets', { uid: 1028, seed: { name: '류하람' }, from: 'table' })
    playerPanel.open('targets', { uid: 1005, from: 'search' })
    playerPanel.open('targets', { uid: 1112, from: 'table' })
    expect(playersOf(nav.get())).toEqual([1028, 1112])
    nav.back()
    expect(shown('targets')?.uid).toBe(1028)
    expect(shown('targets')?.seed?.name).toBe('류하람')
  })

  it('다른 세이브를 적용하면(scope) 칸마다 열려 있던 선수가 비워지고, 뒤로 가도 지난 세이브의 선수가 열리지 않는다', () => {
    const nav = connect()
    nav.scope('C:/saves/a.fm')
    playerPanel.open('dashboard', { uid: 1005, from: 'search' })
    playerPanel.open('dashboard', { uid: 1006, from: 'search' })
    nav.scope('C:/saves/b.fm')
    playerPanel.reset()
    expect(playersOf(nav.get())).toEqual([null, null, null])
    nav.back()
    expect(shown('dashboard')).toBeUndefined()
    expect(nav.get().at).toBe(1)
  })

  it('끊으면 더는 잇지 않는다', () => {
    const nav = connect()
    stop?.()
    stop = null
    playerPanel.open('dashboard', { uid: 1005, from: 'search' })
    expect(playersOf(nav.get())).toEqual([null])
  })
})

describe('nav: 다른 세이브를 적용하면 선수를 비운다(forget, scope)', () => {
  it('forget은 칸마다 선수를 비우되 화면의 차례는 그대로다', () => {
    const state: NavState = { entries: [{ route: 'squad', player: 1003 }, { route: 'targets', player: null }, { route: 'targets', player: 1028 }], at: 2 }
    const next = navStep(state, { type: 'forget' })
    expect(playersOf(next)).toEqual([null, null, null])
    expect(routesOf(next)).toEqual(['squad', 'targets', 'targets'])
    expect(next.at).toBe(2)
  })

  it('비울 선수가 없으면 받은 값을 그대로 돌려준다(화면이 다시 그려지지 않는다)', () => {
    const state = start('targets')
    expect(navStep(state, { type: 'forget' })).toBe(state)
  })

  it('scope: 처음 받는 경로는 비우지 않고 기억만 하고, 빈 경로는 무시하고, 다른 세이브일 때만 비운다', () => {
    const nav = createNav({ entries: [{ route: 'squad', player: 1003 }], at: 0 })
    nav.scope('')
    nav.scope('C:/saves/a.fm')
    expect(playersOf(nav.get())).toEqual([1003])
    nav.scope('C:/saves/a.fm')
    expect(playersOf(nav.get())).toEqual([1003])
    nav.scope('C:/saves/b.fm')
    expect(playersOf(nav.get())).toEqual([null])
  })
})
