import { describe, expect, it } from 'vitest'
import { hasOpenLayer, listStep, placeFloating, TIP_IDLE, TIP_TIMING, tipDeadline, tipStep, type Rect, type TipEvent, type TipState } from '../src/renderer/src/lib/floating'

const VIEW = { width: 1000, height: 800 }
const BUBBLE = { width: 120, height: 40 }
const cell = (x: number, y: number, width = 80, height = 30): Rect => ({ x, y, width, height })

describe('floating: placeFloating(붙을 자리)', () => {
  it('원하는 쪽(위)에 자리가 있으면 칸 가운데 위에 붙는다', () => {
    expect(placeFloating(cell(100, 200), BUBBLE, VIEW, 'top')).toEqual({ x: 80, y: 152, side: 'top' })
    expect(placeFloating(cell(100, 200), BUBBLE, VIEW, 'bottom')).toEqual({ x: 80, y: 238, side: 'bottom' })
  })

  it('위에 자리가 없으면 아래에 붙는다(그 반대도 같다)', () => {
    expect(placeFloating(cell(100, 20), BUBBLE, VIEW, 'top')).toEqual({ x: 80, y: 58, side: 'bottom' })
    expect(placeFloating(cell(100, 760), BUBBLE, VIEW, 'bottom')).toEqual({ x: 80, y: 712, side: 'top' })
  })

  it('오른쪽 끝에서는 안으로 당기고, 왼쪽 끝에서도 margin 안에 둔다', () => {
    expect(placeFloating(cell(960, 200, 30, 30), BUBBLE, VIEW, 'top').x).toBe(1000 - 8 - 120)
    expect(placeFloating(cell(2, 200, 30, 30), BUBBLE, VIEW, 'top').x).toBe(8)
  })

  it('왼쪽·오른쪽에 붙을 때는 칸의 세로 가운데에 맞춘다. 오른쪽에 자리가 없으면 왼쪽에 붙는다', () => {
    const sidebarItem = cell(0, 300, 236, 52)
    expect(placeFloating(sidebarItem, { width: 160, height: 40 }, VIEW, 'right')).toEqual({ x: 244, y: 306, side: 'right' })
    expect(placeFloating(cell(900, 300, 90, 40), { width: 160, height: 40 }, VIEW, 'right')).toEqual({ x: 732, y: 300, side: 'left' })
  })

  it('작은 화면에서도 margin 안을 벗어나지 않는다', () => {
    const small = { width: 200, height: 100 }
    const result = placeFloating(cell(10, 10, 20, 20), BUBBLE, small, 'top')
    expect(result.side).toBe('bottom')
    expect(result.x).toBeGreaterThanOrEqual(8)
    expect(result.y).toBeGreaterThanOrEqual(8)
    expect(result.x + BUBBLE.width).toBeLessThanOrEqual(200 - 8)
    expect(result.y + BUBBLE.height).toBeLessThanOrEqual(100 - 8)
  })

  it('화면보다 큰 것은 margin에 붙인다', () => {
    const result = placeFloating(cell(50, 50), { width: 500, height: 500 }, { width: 300, height: 300 }, 'top')
    expect(result.x).toBe(8)
    expect(result.y).toBe(8)
  })

  it('위아래 둘 다 모자라면 더 넓은 쪽에 붙인다', () => {
    // 높이 120인 화면: 칸 위에는 24, 아래에는 34가 남아 둘 다 40을 못 담는다. 아래가 더 넓으니 아래에 붙이고, margin 안(맨 아래 72)으로 당긴다
    const result = placeFloating(cell(100, 40, 80, 30), BUBBLE, { width: 1000, height: 120 }, 'top')
    expect(result.side).toBe('bottom')
    expect(result.y).toBe(72)
  })

  it('gap과 margin을 바꿀 수 있다', () => {
    expect(placeFloating(cell(100, 200), BUBBLE, VIEW, 'top', 20)).toEqual({ x: 80, y: 140, side: 'top' })
    expect(placeFloating(cell(2, 200, 30, 30), BUBBLE, VIEW, 'top', 8, 24).x).toBe(24)
  })
})

/** 사건을 차례로 넣고 마지막 상태를 돌려준다. 각 사건은 [때, 사건] */
function run(...steps: Array<[number, TipEvent]>): TipState {
  return steps.reduce((state, [at, event]) => tipStep(state, event, at), TIP_IDLE)
}
const tick = (at: number): [number, TipEvent] => [at, { type: 'tick' }]
const pointer = (at: number, key: string): [number, TipEvent] => [at, { type: 'pointer', key }]
const leave = (at: number): [number, TipEvent] => [at, { type: 'leave' }]

describe('floating: tipStep(풍선의 때)', () => {
  it('때는 0.3초 지연, 0.5초 안 옆 칸, 0.1초 말미다', () => {
    expect(TIP_TIMING).toEqual({ open: 300, warm: 500, close: 100 })
  })

  it('칸에 올리고 0.3초가 지나야 뜬다(0.299초에는 안 뜬다)', () => {
    expect(run(pointer(1000, 'a'), tick(1299)).open).toBeNull()
    expect(run(pointer(1000, 'a'), tick(1300)).open).toBe('a')
    // 올리자마자는 뜨지 않고, 기다리는 칸으로 적힌다
    const waiting = run(pointer(1000, 'a'))
    expect(waiting).toMatchObject({ open: null, pending: 'a' })
  })

  it('0.3초가 되기 전에 칸에서 벗어나면 뜨지 않는다', () => {
    const state = run(pointer(1000, 'a'), leave(1200), tick(1400), tick(2000))
    expect(state.open).toBeNull()
    expect(state.pending).toBeNull()
  })

  it('뜬 칸에서 벗어나 0.1초가 지나면 닫힌다(그 전에는 남는다)', () => {
    const base = run(pointer(0, 'a'), tick(300), leave(1000))
    expect(tipStep(base, { type: 'tick' }, 1099).open).toBe('a')
    const closed = tipStep(base, { type: 'tick' }, 1100)
    expect(closed.open).toBeNull()
    expect(closed.warmUntil).toBe(1100 + TIP_TIMING.warm)
  })

  it('뜬 칸에서 벗어났다가 0.1초 안에 돌아오면 그대로 남는다', () => {
    const state = run(pointer(0, 'a'), tick(300), leave(1000), pointer(1050, 'a'), tick(1200), tick(5000))
    expect(state.open).toBe('a')
    expect(state.pending).toBe('a')
  })

  it('다른 풍선이 떠 있는 동안 옆 칸에 올리면 기다리지 않고 바로 바뀐다', () => {
    const state = run(pointer(0, 'a'), tick(300), leave(1000), pointer(1001, 'b'))
    expect(state.open).toBe('b')
    expect(state.pending).toBe('b')
  })

  it('닫힌 뒤 0.5초 안에 옆 칸에 올려도 바로 뜬다. 0.5초가 지나면 다시 0.3초를 기다린다', () => {
    const closed = run(pointer(0, 'a'), tick(300), leave(1000), tick(1100))
    expect(tipStep(closed, { type: 'pointer', key: 'b' }, 1599).open).toBe('b')
    const late = tipStep(closed, { type: 'pointer', key: 'b' }, 1601)
    expect(late.open).toBeNull()
    expect(late.pending).toBe('b')
    expect(tipStep(late, { type: 'tick' }, 1900).open).toBeNull()
    expect(tipStep(late, { type: 'tick' }, 1901).open).toBe('b')
  })

  it('Esc는 풍선을 닫고, 그 뒤 새로 올려도 옆 칸 덤은 없다', () => {
    const closed = run(pointer(0, 'a'), tick(300), [320, { type: 'escape' }])
    expect(closed).toMatchObject({ open: null, pending: null, warmUntil: 0 })
    // 마우스가 같은 칸에 그대로 있으면 사건이 없어 다시 뜨지 않는다. 벗어났다 새로 올리면 다시 0.3초를 기다린다
    const again = tipStep(closed, { type: 'pointer', key: 'a' }, 330)
    expect(again.open).toBeNull()
    expect(tipStep(again, { type: 'tick' }, 629).open).toBeNull()
    expect(tipStep(again, { type: 'tick' }, 630).open).toBe('a')
  })

  it('풍선 위에 머무는 동안은 닫히지 않고, 벗어나면 0.1초 뒤 닫힌다', () => {
    const held = run(pointer(0, 'a'), tick(300), leave(1000), [1050, { type: 'bubbleEnter' }], tick(1200), tick(60_000))
    expect(held.open).toBe('a')
    const left = tipStep(held, { type: 'bubbleLeave' }, 61_000)
    expect(tipStep(left, { type: 'tick' }, 61_099).open).toBe('a')
    expect(tipStep(left, { type: 'tick' }, 61_100).open).toBeNull()
  })

  it('풍선 위에 있다가 원래 칸으로 돌아오면 칸에 얹힌 상태로 남는다', () => {
    const held = run(pointer(0, 'a'), tick(300), leave(1000), [1050, { type: 'bubbleEnter' }], [1500, { type: 'bubbleLeave' }], pointer(1520, 'a'))
    expect(held).toMatchObject({ open: 'a', pending: 'a' })
    expect(tipStep(held, { type: 'tick' }, 9000).open).toBe('a')
  })

  it('키보드 초점은 기다리지 않고 바로 뜬다', () => {
    const state = run([500, { type: 'focus', key: 'k' }])
    expect(state).toMatchObject({ open: 'k', pending: 'k' })
    // 초점이 떠나면 0.1초 뒤 닫힌다
    const gone = tipStep(state, { type: 'blur' }, 900)
    expect(tipStep(gone, { type: 'tick' }, 999).open).toBe('k')
    expect(tipStep(gone, { type: 'tick' }, 1000).open).toBeNull()
  })

  it('풍선이 없을 때 풍선 위 사건과 벗어남은 아무것도 바꾸지 않는다', () => {
    expect(tipStep(TIP_IDLE, { type: 'bubbleEnter' }, 5)).toEqual(TIP_IDLE)
    expect(tipStep(TIP_IDLE, { type: 'bubbleLeave' }, 5)).toEqual(TIP_IDLE)
    expect(tipStep(TIP_IDLE, { type: 'tick' }, 5)).toEqual(TIP_IDLE)
    expect(tipStep(TIP_IDLE, { type: 'leave' }, 5)).toEqual(TIP_IDLE)
  })

  it('tipDeadline: 다음에 tick을 보낼 때를 알려 준다', () => {
    expect(tipDeadline(TIP_IDLE)).toBeNull()
    expect(tipDeadline(run(pointer(1000, 'a')))).toBe(1300)
    expect(tipDeadline(run(pointer(0, 'a'), tick(300)))).toBeNull()
    expect(tipDeadline(run(pointer(0, 'a'), tick(300), leave(1000)))).toBe(1100)
    expect(tipDeadline(run(pointer(0, 'a'), tick(300), leave(1000), [1010, { type: 'bubbleEnter' }]))).toBeNull()
  })
})

describe('floating: listStep(펼침 목록의 글쇠)', () => {
  const closed = { open: false, active: 2 }
  const open = (active: number) => ({ open: true, active })

  it('닫혀 있을 때 ↓ ↑ Enter 스페이스로 열고, 지금 고른 칸을 가리킨다', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', ' ']) expect(listStep(closed, key, 5), key).toEqual({ open: true, active: 2 })
    expect(listStep(closed, 'a', 5)).toEqual({ open: false, active: 2 })
    expect(listStep(closed, 'Escape', 5)).toEqual({ open: false, active: 2 })
  })

  it('↓ ↑는 한 칸씩 옮기고 끝에서 멈춘다', () => {
    expect(listStep(open(1), 'ArrowDown', 5)).toEqual({ open: true, active: 2 })
    expect(listStep(open(4), 'ArrowDown', 5)).toEqual({ open: true, active: 4 })
    expect(listStep(open(3), 'ArrowUp', 5)).toEqual({ open: true, active: 2 })
    expect(listStep(open(0), 'ArrowUp', 5)).toEqual({ open: true, active: 0 })
  })

  it('Home은 맨 위, End는 맨 아래', () => {
    expect(listStep(open(3), 'Home', 5)).toEqual({ open: true, active: 0 })
    expect(listStep(open(1), 'End', 5)).toEqual({ open: true, active: 4 })
  })

  it('Enter와 스페이스는 가리키는 칸을 고르고 닫는다', () => {
    expect(listStep(open(3), 'Enter', 5)).toEqual({ open: false, active: 3, pick: 3 })
    expect(listStep(open(0), ' ', 5)).toEqual({ open: false, active: 0, pick: 0 })
  })

  it('Esc와 Tab은 고르지 않고 닫는다. 다른 글쇠는 그대로 둔다', () => {
    expect(listStep(open(3), 'Escape', 5)).toEqual({ open: false, active: 3 })
    expect(listStep(open(3), 'Tab', 5)).toEqual({ open: false, active: 3 })
    expect(listStep(open(3), 'x', 5)).toEqual({ open: true, active: 3 })
  })

  it('빈 목록: 가리키는 칸이 없고(-1) 아무것도 고르지 못한다', () => {
    expect(listStep(closed, 'ArrowDown', 0)).toEqual({ open: true, active: -1 })
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) expect(listStep(open(0), key, 0), key).toEqual({ open: true, active: -1 })
    const enter = listStep(open(0), 'Enter', 0)
    expect(enter).toEqual({ open: false, active: -1 })
    expect(enter).not.toHaveProperty('pick')
  })

  it('목록이 줄어 가리키던 칸이 밖에 있으면 끝 칸으로 당긴다. 아무 칸도 안 가리키던 때는 ↓가 맨 위, ↑가 맨 아래', () => {
    expect(listStep(open(9), 'Enter', 3)).toEqual({ open: false, active: 2, pick: 2 })
    expect(listStep(open(-1), 'ArrowDown', 3)).toEqual({ open: true, active: 0 })
    expect(listStep(open(-1), 'ArrowUp', 3)).toEqual({ open: true, active: 2 })
  })
})

describe('floating: hasOpenLayer', () => {
  const docWith = (open: { dialog?: boolean; popover?: boolean }, popoverSupported = true): Pick<Document, 'querySelector'> => ({
    querySelector: ((selector: string) => {
      if (selector.includes(':popover-open') && !popoverSupported) throw new SyntaxError('unsupported selector')
      const hit = (selector.includes('dialog[open]') && open.dialog) || (selector.includes(':popover-open') && open.popover)
      return hit ? ({} as Element) : null
    }) as Document['querySelector']
  })

  it('열린 창이나 떠 있는 풍선·목록이 하나라도 있으면 참', () => {
    expect(hasOpenLayer(docWith({ dialog: true }))).toBe(true)
    expect(hasOpenLayer(docWith({ popover: true }))).toBe(true)
    expect(hasOpenLayer(docWith({}))).toBe(false)
  })

  it(':popover-open을 모르는 브라우저에서는 열린 창만 본다', () => {
    expect(hasOpenLayer(docWith({ dialog: true }, false))).toBe(true)
    expect(hasOpenLayer(docWith({ popover: true }, false))).toBe(false)
  })
})
