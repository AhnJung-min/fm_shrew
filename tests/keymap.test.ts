import { describe, expect, it, vi } from 'vitest'
import { onAction, runAction, type ActionId } from '../src/renderer/src/lib/actions'
import { isTextTarget, KEYMAP, matchKey, nextScale, POINTER_MAP, UI_SCALES, type KeyLike } from '../src/renderer/src/lib/keymap'

/** 글쇠 이벤트 하나(기본은 아무 글쇠도 아닌 것) */
const key = (patch: Partial<KeyLike>): KeyLike => ({ code: 'KeyA', key: 'a', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, isComposing: false, ...patch })
const ctrl = (code: string, extra: Partial<KeyLike> = {}): KeyLike => key({ code, ctrlKey: true, ...extra })

describe('keymap: 글쇠를 자판 자리로 듣는다', () => {
  it('Ctrl+K는 찾기다. 한글 입력 상태(key가 ㅏ)에서도 같다', () => {
    expect(matchKey(ctrl('KeyK', { key: 'k' }), false)?.action).toBe('search.open')
    expect(matchKey(ctrl('KeyK', { key: 'ㅏ' }), false)?.action).toBe('search.open')
    expect(matchKey(ctrl('KeyK', { key: 'ㅏ' }), true)?.action).toBe('search.open')
  })

  it('조합 중(isComposing, 또는 key가 Process)이면 어떤 글쇠도 듣지 않는다', () => {
    expect(matchKey(ctrl('KeyK', { isComposing: true }), false)).toBeNull()
    expect(matchKey(ctrl('Equal', { isComposing: true }), true)).toBeNull()
    expect(matchKey(ctrl('KeyK', { key: 'Process' }), false)).toBeNull()
  })

  it('글 칸 안에서는 Ctrl+B와 Alt+←·→를 듣지 않고, Ctrl+K, Ctrl+=, Ctrl+-, Ctrl+0은 듣는다', () => {
    expect(matchKey(ctrl('KeyB'), true)).toBeNull()
    expect(matchKey(key({ code: 'ArrowLeft', altKey: true }), true)).toBeNull()
    expect(matchKey(key({ code: 'ArrowRight', altKey: true }), true)).toBeNull()
    expect(matchKey(ctrl('KeyK'), true)?.action).toBe('search.open')
    expect(matchKey(ctrl('Equal'), true)?.action).toBe('zoom.in')
    expect(matchKey(ctrl('Minus'), true)?.action).toBe('zoom.out')
    expect(matchKey(ctrl('Digit0'), true)?.action).toBe('zoom.reset')
    // 글 칸 밖에서는 모두 듣는다
    expect(matchKey(ctrl('KeyB'), false)?.action).toBe('sidebar.toggle')
    expect(matchKey(key({ code: 'ArrowLeft', altKey: true }), false)?.action).toBe('nav.back')
    expect(matchKey(key({ code: 'ArrowRight', altKey: true }), false)?.action).toBe('nav.forward')
  })

  it('숫자판의 + − 0도 글자 크기다', () => {
    expect(matchKey(ctrl('NumpadAdd', { key: '+' }), false)?.action).toBe('zoom.in')
    expect(matchKey(ctrl('NumpadSubtract', { key: '-' }), false)?.action).toBe('zoom.out')
    expect(matchKey(ctrl('Numpad0', { key: '0' }), false)?.action).toBe('zoom.reset')
  })

  it('Ctrl+Shift+=(+ 글자)도 크게다. 다른 줄은 Shift를 따지지 않는다', () => {
    expect(matchKey(ctrl('Equal', { key: '+', shiftKey: true }), false)?.action).toBe('zoom.in')
    expect(matchKey(ctrl('KeyK', { shiftKey: true }), false)?.action).toBe('search.open')
  })

  it('글쇠를 함께 누르지 않았거나 엉뚱한 글쇠를 더 누르면 듣지 않는다', () => {
    expect(matchKey(key({ code: 'KeyK' }), false)).toBeNull()
    expect(matchKey(key({ code: 'Equal' }), false)).toBeNull()
    expect(matchKey(key({ code: 'ArrowLeft' }), false)).toBeNull()
    // Ctrl+Alt(AltGr로 글자를 치는 자판)는 단축키가 아니다
    expect(matchKey(key({ code: 'KeyK', ctrlKey: true, altKey: true }), false)).toBeNull()
    expect(matchKey(key({ code: 'ArrowLeft', altKey: true, ctrlKey: true }), false)).toBeNull()
    // Meta(Windows 글쇠)를 함께 누르면 듣지 않는다
    expect(matchKey(ctrl('KeyK', { metaKey: true }), false)).toBeNull()
    expect(matchKey(ctrl('KeyJ'), false)).toBeNull()
  })

  it('표의 짜임새: 같은 글쇠가 두 동작에 걸리지 않고, 값이 없는 동작만 오른다', () => {
    const seen = new Set<string>()
    for (const binding of KEYMAP) {
      expect(binding.codes.length, binding.action).toBeGreaterThan(0)
      expect(binding.label.length, binding.action).toBeGreaterThan(0)
      expect(binding.keys.length, binding.action).toBeGreaterThan(0)
      expect(binding.action, '값을 받는 동작은 글쇠로 알릴 수 없다').not.toBe('editor.open')
      for (const code of binding.codes) {
        const id = `${code}|${binding.ctrl === true}|${binding.alt === true}`
        expect(seen.has(id), `${binding.keys}(${code})가 두 번 적혀 있다`).toBe(false)
        seen.add(id)
      }
    }
    // Escape는 표에 없다(창과 펼침 목록은 브라우저가 닫는다)
    expect(KEYMAP.flatMap((binding) => binding.codes)).not.toContain('Escape')
  })

  it('마우스 옆 단추: 3은 뒤로, 4는 앞으로(그 밖의 단추는 아무 동작도 아니다)', () => {
    expect(POINTER_MAP[3]).toBe('nav.back')
    expect(POINTER_MAP[4]).toBe('nav.forward')
    for (const button of [0, 1, 2, 5]) expect(POINTER_MAP[button]).toBeUndefined()
  })
})

describe('keymap: nextScale(글자 크기 세 단계)', () => {
  it('1 → 1.1 → 1.25에서 멈춘다', () => {
    expect(nextScale(1, 'in')).toBe(1.1)
    expect(nextScale(1.1, 'in')).toBe(1.25)
    expect(nextScale(1.25, 'in')).toBe(1.25)
    // 아직 설정에 없으면 보통(1)에서 시작한다
    expect(nextScale(undefined, 'in')).toBe(1.1)
  })

  it('작게는 1 아래로 가지 않는다', () => {
    expect(nextScale(1.25, 'out')).toBe(1.1)
    expect(nextScale(1.1, 'out')).toBe(1)
    expect(nextScale(1, 'out')).toBe(1)
    expect(nextScale(undefined, 'out')).toBe(1)
  })

  it('보통(reset)은 어디서든 1이다', () => {
    for (const from of [undefined, ...UI_SCALES]) expect(nextScale(from, 'reset')).toBe(1)
  })

  it('세 번 크게 누르면 1.25에서 멈추고, 세 번 작게 누르면 1이다', () => {
    let scale = nextScale(undefined, 'in')
    scale = nextScale(scale, 'in')
    scale = nextScale(scale, 'in')
    expect(scale).toBe(1.25)
    for (let i = 0; i < 3; i++) scale = nextScale(scale, 'out')
    expect(scale).toBe(1)
  })

  it('손으로 고친 엉뚱한 값은 가장 가까운 단계로 본다(3단계를 벗어나지 않는다)', () => {
    expect(nextScale(5 as never, 'out')).toBe(1.1)
    expect(nextScale(0.5 as never, 'in')).toBe(1.1)
    expect(nextScale(Number.NaN as never, 'in')).toBe(1.1)
    expect(nextScale(1.2 as never, 'in')).toBe(1.25)
  })
})

describe('keymap: isTextTarget(글을 쓰는 칸인가)', () => {
  it('글 상자, 글자를 받는 입력 칸, 직접 고치는 영역은 글 칸이다', () => {
    expect(isTextTarget({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isTextTarget({ tagName: 'INPUT', type: 'text' })).toBe(true)
    expect(isTextTarget({ tagName: 'INPUT', type: 'search' })).toBe(true)
    expect(isTextTarget({ tagName: 'INPUT', type: 'number' })).toBe(true)
    expect(isTextTarget({ tagName: 'INPUT' })).toBe(true)
    expect(isTextTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true)
  })

  it('단추, 체크, 라디오, 일반 요소, 비어 있는 것은 글 칸이 아니다', () => {
    expect(isTextTarget({ tagName: 'BUTTON' })).toBe(false)
    expect(isTextTarget({ tagName: 'INPUT', type: 'checkbox' })).toBe(false)
    expect(isTextTarget({ tagName: 'INPUT', type: 'radio' })).toBe(false)
    expect(isTextTarget({ tagName: 'DIV' })).toBe(false)
    expect(isTextTarget(null)).toBe(false)
    expect(isTextTarget(undefined)).toBe(false)
    expect(isTextTarget('text')).toBe(false)
  })
})

describe('actions: 동작 버스', () => {
  it('듣는 곳이 없으면 false, 있으면 부르고 true', () => {
    expect(runAction('nav.back')).toBe(false)
    const handler = vi.fn()
    const off = onAction('nav.back', handler)
    expect(runAction('nav.back')).toBe(true)
    expect(handler).toHaveBeenCalledTimes(1)
    off()
    expect(runAction('nav.back')).toBe(false)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('값을 받는 동작은 값을 그대로 넘긴다', () => {
    const handler = vi.fn()
    const off = onAction('editor.open', handler)
    expect(runAction('editor.open', 4321)).toBe(true)
    expect(handler).toHaveBeenCalledExactlyOnceWith(4321)
    off()
  })

  it('여럿이 같은 동작을 들을 수 있고, 하나가 그만둬도 나머지는 계속 듣는다', () => {
    const first = vi.fn()
    const second = vi.fn()
    const offFirst = onAction('search.open', first)
    const offSecond = onAction('search.open', second)
    runAction('search.open')
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 1])
    offFirst()
    runAction('search.open')
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 2])
    offSecond()
    expect(runAction('search.open')).toBe(false)
  })

  it('같은 함수를 두 번 등록해도 해제는 하나씩 된다', () => {
    const handler = vi.fn()
    const offA = onAction('sidebar.toggle', handler)
    const offB = onAction('sidebar.toggle', handler)
    runAction('sidebar.toggle')
    expect(handler).toHaveBeenCalledTimes(2)
    offA()
    runAction('sidebar.toggle')
    expect(handler).toHaveBeenCalledTimes(3)
    offB()
    expect(runAction('sidebar.toggle')).toBe(false)
  })

  it('알리는 도중에 듣기를 그만둬도 이번 알림은 부를 때의 목록으로 돈다', () => {
    const calls: string[] = []
    let offSecond = (): void => undefined
    const offFirst = onAction('zoom.in', () => {
      calls.push('first')
      offSecond()
    })
    offSecond = onAction('zoom.in', () => calls.push('second'))
    runAction('zoom.in')
    expect(calls).toEqual(['first', 'second'])
    // 다음 알림부터는 그만둔 쪽을 부르지 않는다
    runAction('zoom.in')
    expect(calls).toEqual(['first', 'second', 'first'])
    offFirst()
    expect(runAction('zoom.in')).toBe(false)
  })

  it('동작 이름은 계획한 아홉 가지다(타입이 목록과 정확히 맞는지 컴파일 때 본다)', () => {
    const names: Record<ActionId, true> = {
      'search.open': true,
      'nav.back': true,
      'nav.forward': true,
      'sidebar.toggle': true,
      'zoom.in': true,
      'zoom.out': true,
      'zoom.reset': true,
      'editor.open': true,
      'connect.open': true
    }
    expect(Object.keys(names)).toHaveLength(9)
    // 글쇠 표의 동작은 모두 그 안에 있다
    for (const binding of KEYMAP) expect(names[binding.action]).toBe(true)
  })
})
