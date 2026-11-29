import { describe, expect, it } from 'vitest'
import { gridMove } from '../src/renderer/src/lib/table/gridKeys'

describe('gridMove: 표 키보드의 지금 줄 옮기기', () => {
  it('↓ ↑: 한 줄씩 옮긴다', () => {
    expect(gridMove(3, 'ArrowDown', 10, 5)).toEqual({ cursor: 4 })
    expect(gridMove(3, 'ArrowUp', 10, 5)).toEqual({ cursor: 2 })
  })

  it('끝에서 멈춘다: 마지막 줄에서 ↓, 첫 줄에서 ↑는 그대로(돌아서 가지 않는다)', () => {
    expect(gridMove(9, 'ArrowDown', 10, 5)).toEqual({ cursor: 9 })
    expect(gridMove(0, 'ArrowUp', 10, 5)).toEqual({ cursor: 0 })
    expect(gridMove(8, 'PageDown', 10, 5)).toEqual({ cursor: 9 })
    expect(gridMove(2, 'PageUp', 10, 5)).toEqual({ cursor: 0 })
  })

  it('지금 줄이 아직 없으면 첫 줄에서 시작한다', () => {
    expect(gridMove(null, 'ArrowDown', 10, 5)).toEqual({ cursor: 0 })
    expect(gridMove(null, 'ArrowUp', 10, 5)).toEqual({ cursor: 0 })
    expect(gridMove(null, 'PageDown', 10, 5)).toEqual({ cursor: 4 })
    expect(gridMove(null, 'Home', 10, 5)).toEqual({ cursor: 0 })
    expect(gridMove(null, 'End', 10, 5)).toEqual({ cursor: 9 })
  })

  it('PageDown·PageUp: 한 화면(보이는 줄 수)만큼 넘긴다', () => {
    expect(gridMove(0, 'PageDown', 100, 12)).toEqual({ cursor: 12 })
    expect(gridMove(30, 'PageDown', 100, 12)).toEqual({ cursor: 42 })
    expect(gridMove(30, 'PageUp', 100, 12)).toEqual({ cursor: 18 })
    // 한 화면이 0줄이어도 한 줄은 넘긴다
    expect(gridMove(5, 'PageDown', 100, 0)).toEqual({ cursor: 6 })
  })

  it('Home, End: 처음과 끝 줄', () => {
    expect(gridMove(5, 'Home', 10, 5)).toEqual({ cursor: 0 })
    expect(gridMove(5, 'End', 10, 5)).toEqual({ cursor: 9 })
  })

  it('Enter는 지금 줄을 연다(open), 지금 줄이 없으면 처리하지 않는다', () => {
    expect(gridMove(4, 'Enter', 10, 5)).toEqual({ cursor: 4, open: true })
    expect(gridMove(null, 'Enter', 10, 5)).toBeNull()
  })

  it('Esc는 닫는다(close). 지금 줄은 그대로다', () => {
    expect(gridMove(4, 'Escape', 10, 5)).toEqual({ cursor: 4, close: true })
    expect(gridMove(null, 'Escape', 10, 5)).toEqual({ cursor: null, close: true })
  })

  it('Space와 ←→와 글자는 비워 둔다(null: 브라우저가 하던 대로)', () => {
    for (const key of [' ', 'Space', 'ArrowLeft', 'ArrowRight', 'a', 'Tab', 'Shift', 'F5']) expect(gridMove(4, key, 10, 5), key).toBeNull()
  })

  it('빈 표: 옮기는 글쇠도 Enter도 처리하지 않고(null), Esc만 닫는다', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', 'Enter']) expect(gridMove(null, key, 0, 5), key).toBeNull()
    expect(gridMove(null, 'Escape', 0, 5)).toEqual({ cursor: null, close: true })
  })

  it('줄이 줄어 지금 줄이 줄 수 밖이면 끝 줄로 본다', () => {
    expect(gridMove(50, 'ArrowUp', 10, 5)).toEqual({ cursor: 8 })
    expect(gridMove(50, 'Enter', 10, 5)).toEqual({ cursor: 9, open: true })
  })

  it('줄이 하나뿐인 표', () => {
    expect(gridMove(null, 'ArrowDown', 1, 5)).toEqual({ cursor: 0 })
    expect(gridMove(0, 'ArrowDown', 1, 5)).toEqual({ cursor: 0 })
    expect(gridMove(0, 'End', 1, 5)).toEqual({ cursor: 0 })
  })
})
