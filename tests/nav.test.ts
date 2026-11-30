import { afterEach, describe, expect, it, vi } from 'vitest'
import { initialRoute, navStep, ROUTES, routeOfHash, type NavAction, type NavState, type Route } from '../src/renderer/src/lib/nav'

/** 칸 한 줄로 만든 차례. at을 안 주면 마지막 칸이다 */
const state = (routes: Array<Route | [Route, number | null]>, at?: number): NavState => {
  const entries = routes.map((each) => (Array.isArray(each) ? { route: each[0], player: each[1] } : { route: each, player: null }))
  return { entries, at: at ?? entries.length - 1 }
}
const run = (start: NavState, ...actions: NavAction[]): NavState => actions.reduce(navStep, start)
const go = (route: Route): NavAction => ({ type: 'go', route })
const player = (uid: number | null, jump: boolean): NavAction => ({ type: 'player', uid, jump })
const BACK: NavAction = { type: 'back' }
const FORWARD: NavAction = { type: 'forward' }
const routesOf = (s: NavState): Route[] => s.entries.map((entry) => entry.route)

describe('nav: 화면 쌓기', () => {
  it('다른 화면으로 가면 새 칸이 쌓이고 그 칸이 지금 칸이다(선수는 없음)', () => {
    const next = run(state(['dashboard']), go('squad'))
    expect(routesOf(next)).toEqual(['dashboard', 'squad'])
    expect(next.at).toBe(1)
    expect(next.entries[1].player).toBeNull()
  })

  it('같은 화면으로 가면 쌓지 않는다(받은 값을 그대로 돌려준다)', () => {
    const start = state(['dashboard', 'squad'])
    expect(navStep(start, go('squad'))).toBe(start)
  })

  it('50칸이 상한이다. 넘으면 가장 오래된 칸부터 버리고 지금 칸은 마지막이다', () => {
    const order: Route[] = ['squad', 'targets']
    let next = state(['dashboard'])
    for (let i = 0; i < 60; i++) next = navStep(next, go(order[i % 2]))
    expect(next.entries).toHaveLength(50)
    expect(next.at).toBe(49)
    // 처음 칸(대시보드)과 이동 60번으로 61칸이 쌓였으니 앞의 11칸(대시보드와 이동 10번)이 버려졌다: 첫 칸은 이동 11번째(i=10, squad)다
    expect(next.entries[0].route).toBe(order[10 % 2])
    expect(next.entries[49].route).toBe(order[59 % 2])
  })

  it('50칸에서도 뒤로는 49번까지 갈 수 있다', () => {
    const order: Route[] = ['squad', 'targets']
    let next = state(['dashboard'])
    for (let i = 0; i < 60; i++) next = navStep(next, go(order[i % 2]))
    for (let i = 0; i < 100; i++) next = navStep(next, BACK)
    expect(next.at).toBe(0)
  })
})

describe('nav: 뒤로와 앞으로', () => {
  it('뒤로 갔다가 앞으로 가면 원래 칸이다', () => {
    const start = state(['dashboard', 'squad', 'targets'])
    const back = run(start, BACK)
    expect(back.at).toBe(1)
    expect(routesOf(back)).toEqual(['dashboard', 'squad', 'targets'])
    expect(run(back, FORWARD).at).toBe(2)
  })

  it('처음 칸에서 뒤로, 마지막 칸에서 앞으로는 그대로다', () => {
    const first = state(['dashboard', 'squad'], 0)
    expect(navStep(first, BACK)).toBe(first)
    const last = state(['dashboard', 'squad'])
    expect(navStep(last, FORWARD)).toBe(last)
    const single = state(['dashboard'])
    expect(navStep(single, BACK)).toBe(single)
    expect(navStep(single, FORWARD)).toBe(single)
  })

  it('뒤로 간 뒤 새로 가면 앞쪽 기록을 버린다', () => {
    const start = state(['dashboard', 'squad', 'targets'])
    const next = run(start, BACK, BACK, go('editor'))
    expect(routesOf(next)).toEqual(['dashboard', 'editor'])
    expect(next.at).toBe(1)
    expect(navStep(next, FORWARD)).toBe(next)
  })

  it('뒤로 가서 지금 화면을 다시 눌러도 앞쪽 기록이 남는다', () => {
    const back = run(state(['dashboard', 'squad', 'targets']), BACK)
    expect(navStep(back, go('squad'))).toBe(back)
    expect(back.entries).toHaveLength(3)
  })

  it('두 번 옮긴 뒤 뒤로 두 번이면 처음 화면(대시보드)이다', () => {
    const next = run(state(['dashboard']), go('squad'), go('targets'), BACK, BACK)
    expect(next.entries[next.at].route).toBe('dashboard')
    expect(next.at).toBe(0)
  })

  it('뒤로 간 칸의 선수가 그대로 있다', () => {
    const start = state([['squad', 7], ['targets', null]])
    const back = run(start, BACK)
    expect(back.entries[back.at]).toEqual({ route: 'squad', player: 7 })
  })
})

describe('nav: 선수 칸', () => {
  it('jump가 아니면 지금 칸의 선수만 바꾼다(쌓지 않는다)', () => {
    const next = run(state(['dashboard', 'squad']), player(11, false), player(12, false))
    expect(next.entries).toHaveLength(2)
    expect(next.entries[1]).toEqual({ route: 'squad', player: 12 })
    expect(next.at).toBe(1)
  })

  it('jump이면 같은 화면에 새 칸을 쌓는다. 뒤로 가면 앞 선수가 다시 보인다', () => {
    const open = run(state(['dashboard', 'squad']), player(11, false))
    const jumped = navStep(open, player(22, true))
    expect(jumped.entries).toEqual([
      { route: 'dashboard', player: null },
      { route: 'squad', player: 11 },
      { route: 'squad', player: 22 }
    ])
    const back = navStep(jumped, BACK)
    expect(back.entries[back.at]).toEqual({ route: 'squad', player: 11 })
    const forward = navStep(back, FORWARD)
    expect(forward.entries[forward.at]).toEqual({ route: 'squad', player: 22 })
  })

  it('열린 선수가 없을 때 jump하면 선수 없는 칸 뒤에 쌓는다(뒤로 가면 창이 닫힌다)', () => {
    const next = navStep(state(['dashboard', 'squad']), player(5, true))
    expect(next.entries).toHaveLength(3)
    expect(navStep(next, BACK).entries[1]).toEqual({ route: 'squad', player: null })
  })

  it('같은 선수로 바꾸면 그대로다(jump여도 쌓지 않는다)', () => {
    const open = state([['squad', 9]])
    expect(navStep(open, player(9, false))).toBe(open)
    expect(navStep(open, player(9, true))).toBe(open)
  })

  it('창을 닫으면(null) jump여도 지금 칸의 선수만 비운다', () => {
    const open = state(['dashboard', ['squad', 9]])
    const closed = navStep(open, player(null, true))
    expect(closed.entries).toHaveLength(2)
    expect(closed.entries[1]).toEqual({ route: 'squad', player: null })
  })

  it('뒤로 간 칸에서 jump하면 앞쪽 기록을 버린다', () => {
    const start = state([['squad', 1], ['squad', 2], ['squad', 3]])
    const next = run(start, BACK, BACK, player(4, true))
    expect(next.entries.map((entry) => entry.player)).toEqual([1, 4])
  })

  it('다른 화면으로 가면 새 칸에는 선수가 없다', () => {
    const next = navStep(state([['squad', 9]]), go('targets'))
    expect(next.entries[1]).toEqual({ route: 'targets', player: null })
  })

  it('받은 차례를 고치지 않는다(칸 배열이 새로 만들어진다)', () => {
    const start = state([['squad', 1]])
    const copy = JSON.stringify(start)
    navStep(start, player(2, false))
    navStep(start, player(3, true))
    navStep(start, go('targets'))
    expect(JSON.stringify(start)).toBe(copy)
  })
})

describe('nav: 첫 화면', () => {
  it("'#squad'는 스쿼드, 모든 화면 이름을 알아본다", () => {
    expect(initialRoute('#squad')).toBe('squad')
    for (const route of ROUTES) expect(initialRoute(`#${route}`), route).toBe(route)
  })

  it('모르는 글이나 빈 주소는 대시보드다', () => {
    expect(initialRoute('')).toBe('dashboard')
    expect(initialRoute('#')).toBe('dashboard')
    expect(initialRoute('#nowhere')).toBe('dashboard')
  })

  it('routeOfHash는 모르는 글에 null을 돌려준다', () => {
    expect(routeOfHash('#targets')).toBe('targets')
    expect(routeOfHash('#start')).toBeNull()
    expect(routeOfHash('')).toBeNull()
  })

  it('화면 id 아홉 가지(보이는 이름만 바뀐 home 포함)', () => {
    expect([...ROUTES]).toEqual(['dashboard', 'home', 'tactics', 'squad', 'targets', 'compare', 'editor', 'backups', 'settings'])
  })
})

describe('nav 저장소', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  /** 주소가 정해진 새 모듈 */
  const fresh = async (hash: string) => {
    vi.resetModules()
    vi.stubGlobal('location', { hash })
    return import('../src/renderer/src/lib/nav')
  }

  it('주소의 #화면이름으로 시작하고, 아니면 대시보드로 시작한다', async () => {
    expect((await fresh('#targets')).nav.get().entries[0].route).toBe('targets')
    expect((await fresh('')).nav.get().entries[0].route).toBe('dashboard')
  })

  it('go, back, forward가 저장소를 바꾸고 알린다. 아무것도 안 바뀌면 알리지 않는다', async () => {
    const { nav } = await fresh('')
    const heard = vi.fn()
    const stop = nav.subscribe(heard)
    nav.go('squad')
    expect(heard).toHaveBeenCalledTimes(1)
    nav.go('squad')
    expect(heard).toHaveBeenCalledTimes(1)
    nav.back()
    nav.back()
    expect(heard).toHaveBeenCalledTimes(2)
    nav.forward()
    expect(nav.get().at).toBe(1)
    stop()
    nav.go('targets')
    expect(heard).toHaveBeenCalledTimes(3)
  })

  it('player는 jump 규칙을 따른다', async () => {
    const { nav } = await fresh('#squad')
    nav.player(3, false)
    nav.player(4, true)
    expect(nav.get().entries.map((entry) => entry.player)).toEqual([3, 4])
  })
})
