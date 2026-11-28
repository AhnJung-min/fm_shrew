import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { placeFloating, tipDeadline, tipStep, TIP_IDLE, type Side, type TipEvent, type TipState } from '@/lib/floating'
import { sceneParam } from '@/lib/preview'
import { hideLayer, placeAt, prepareLayer, showLayer, visualSize } from './layer'
import '@/styles/float.css'

/** 풍선 글을 가진 요소: 비지 않은 data-tip이 있는 가장 가까운 조상(또는 자기 자신) */
const TIP_SELECTOR = '[data-tip]:not([data-tip=""])'
const SIDES: readonly string[] = ['top', 'bottom', 'left', 'right']

interface Shown {
  target: HTMLElement
  text: string
  side: Side
}

/** 풍선이 붙고 싶은 쪽: data-tip-side가 있으면 그것, 없으면 위 */
function sideOf(target: HTMLElement): Side {
  const wanted = target.getAttribute('data-tip-side') ?? ''
  return SIDES.includes(wanted) ? (wanted as Side) : 'top'
}

function tipTarget(node: EventTarget | null): HTMLElement | null {
  return node instanceof Element ? node.closest<HTMLElement>(TIP_SELECTOR) : null
}

/** 지금 떠 있는 풍선을 닫는 함수(층이 그려져 있을 때만 있다). 창이 열릴 때 부른다 */
let closeActive: (() => void) | null = null

/** 맨 위 층의 차례는 연 차례라서, 창이 열리면 떠 있던 풍선은 창 뒤에 남지 않게 먼저 닫는다 */
export function closeTip(): void {
  closeActive?.()
}

/**
 * 화면 전체에 풍선 하나. [data-tip] 요소에 마우스를 올리거나(0.3초 뒤) 키보드 초점이 닿으면(바로) 맨 위 층(popover="manual")으로 띄운다.
 * 풍선이 떠 있는 동안 그 요소의 aria-describedby가 풍선을 가리킨다. Esc로 닫히고, 풍선 위로 마우스를 옮기면 남는다.
 * 누르거나 스크롤하거나 창이 초점을 잃어도 닫힌다.
 * 쓰는 쪽은 <th data-tip="속력">속</th>처럼 data-tip만 단다(title은 지운다: 두 풍선이 겹치지 않게). 선택: data-tip-side="bottom"
 * 때는 lib/floating.ts의 tipStep이 정한다(이 부품은 사건을 넣고 결과를 그리기만 한다).
 */
export function TooltipLayer() {
  const id = useId()
  const bubbleRef = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  /** 풍선을 놓을 때 잰 칸의 자리(그 뒤 칸이 움직였는지 보려고) */
  const anchorRect = useRef<DOMRect | null>(null)

  // 사건 듣기: 상태 기계는 이 안의 지역 변수이고, 바뀐 결과만 shown으로 내보낸다
  useEffect(() => {
    const bubble = bubbleRef.current
    if (!bubble) return
    prepareLayer(bubble)
    let state: TipState = TIP_IDLE
    let timer: ReturnType<typeof setTimeout> | undefined
    let counter = 0
    const keys = new WeakMap<HTMLElement, string>()
    const elements = new Map<string, HTMLElement>()
    const keyOf = (element: HTMLElement): string => {
      let key = keys.get(element)
      if (key === undefined) {
        key = `tip-${++counter}`
        keys.set(element, key)
      }
      elements.set(key, element)
      return key
    }

    const dispatch = (event: TipEvent): void => {
      const before = state.open
      state = tipStep(state, event, performance.now())
      if (state.open !== before) {
        const target = state.open === null ? undefined : elements.get(state.open)
        const text = target?.getAttribute('data-tip') ?? ''
        if (state.open !== null && (!target || !target.isConnected || !text)) {
          // 띄울 수 없는 칸(사라졌거나 글이 없다)이면 열지 않은 것으로 되돌린다
          state = tipStep(state, { type: 'escape' }, performance.now())
          setShown(null)
        } else {
          setShown(target && state.open !== null ? { target, text, side: sideOf(target) } : null)
        }
      }
      // 이제 쓰이지 않는 칸은 잊는다(표가 다시 그려지며 사라진 칸을 붙들고 있지 않게)
      for (const key of [...elements.keys()]) if (key !== state.open && key !== state.pending) elements.delete(key)
      clearTimeout(timer)
      const at = tipDeadline(state)
      if (at !== null) timer = setTimeout(() => dispatch({ type: 'tick' }), Math.max(0, at - performance.now()))
    }
    closeActive = () => dispatch({ type: 'escape' })

    const onOver = (event: PointerEvent): void => {
      if (event.pointerType !== 'mouse') return
      const target = tipTarget(event.target)
      if (target) {
        // 같은 칸 안에서 옮겨 온 것은 새로 올린 것이 아니다(Esc로 닫은 풍선이 칸 안에서 움직이면 다시 뜨지 않게)
        if (tipTarget(event.relatedTarget) === target) return
        const key = keyOf(target)
        if (state.pending !== key) dispatch({ type: 'pointer', key })
        return
      }
      if (bubble.contains(event.target as Node)) dispatch({ type: 'bubbleEnter' })
    }
    const onOut = (event: PointerEvent): void => {
      if (event.pointerType !== 'mouse') return
      const from = tipTarget(event.target)
      if (from) {
        // 같은 칸 안에서 옮기는 것은 벗어난 것이 아니다
        if (tipTarget(event.relatedTarget) !== from) dispatch({ type: 'leave' })
        return
      }
      const to = event.relatedTarget
      if (bubble.contains(event.target as Node) && !(to instanceof Node && bubble.contains(to))) dispatch({ type: 'bubbleLeave' })
    }
    const onFocusIn = (event: FocusEvent): void => {
      const target = tipTarget(event.target)
      // 마우스로 눌러 생긴 초점에는 띄우지 않는다(키보드로 닿았을 때만)
      if (target?.matches(':focus-visible')) dispatch({ type: 'focus', key: keyOf(target) })
    }
    const onFocusOut = (event: FocusEvent): void => {
      if (tipTarget(event.target)) dispatch({ type: 'blur' })
    }
    const dismiss = (): void => {
      if (state.open !== null || state.pending !== null) dispatch({ type: 'escape' })
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      // 풍선이 떠 있을 때의 Esc는 풍선만 닫는다(그 아래의 창이나 선수 정보 창은 다음 Esc가 닫는다)
      if (event.key !== 'Escape' || state.open === null) return
      dispatch({ type: 'escape' })
      event.preventDefault()
      event.stopPropagation()
    }
    const onPointerDown = (event: PointerEvent): void => {
      if (!bubble.contains(event.target as Node)) dismiss()
    }

    // 떠 있는 풍선의 칸이 사라졌거나 글이 없어지면(표가 다시 그려질 때) 닫고, 칸이 움직였거나 크기가 바뀌었으면(창 크기를 바꿈) 다시 놓는다
    const watch = setInterval(() => {
      if (state.open === null) return
      const target = elements.get(state.open)
      if (!target || !target.isConnected || !target.getAttribute('data-tip')) {
        dispatch({ type: 'escape' })
        return
      }
      const rect = target.getBoundingClientRect()
      const last = anchorRect.current
      if (last && [rect.x - last.x, rect.y - last.y, rect.width - last.width, rect.height - last.height].some((gap) => Math.abs(gap) > 0.5)) {
        setShown((current) => (current ? { ...current } : current))
      }
    }, 400)

    // 미리보기 장면 ?scene=tip: 표 머리가 그려지고 그 자리가 가만히 있으면 첫 머리 칸의 풍선을 띄운다(사진용)
    let scene: ReturnType<typeof setInterval> | undefined
    if (sceneParam('scene') === 'tip') {
      const until = performance.now() + 10_000
      let seen = ''
      let steady = 0
      scene = setInterval(() => {
        const head = document.querySelector<HTMLElement>(`thead th${TIP_SELECTOR}`)
        if (head) {
          const rect = head.getBoundingClientRect()
          const now = `${rect.x},${rect.y},${rect.width},${rect.height}`
          steady = now === seen ? steady + 1 : 0
          seen = now
          if (steady >= 3) {
            clearInterval(scene)
            dispatch({ type: 'focus', key: keyOf(head) })
            return
          }
        }
        if (performance.now() > until) clearInterval(scene)
      }, 100)
    }

    document.addEventListener('pointerover', onOver)
    document.addEventListener('pointerout', onOut)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('scroll', dismiss, { capture: true, passive: true })
    window.addEventListener('blur', dismiss)
    return () => {
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('pointerout', onOut)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('scroll', dismiss, { capture: true })
      window.removeEventListener('blur', dismiss)
      clearTimeout(timer)
      clearInterval(watch)
      clearInterval(scene)
      closeActive = null
      setShown(null)
    }
  }, [])

  // 풍선을 띄우고 붙을 자리에 놓는다. 떠 있는 동안 그 칸의 aria-describedby가 풍선을 가리킨다
  useLayoutEffect(() => {
    const bubble = bubbleRef.current
    if (!bubble) return
    if (!shown) {
      anchorRect.current = null
      hideLayer(bubble)
      return
    }
    showLayer(bubble)
    const anchor = shown.target.getBoundingClientRect()
    anchorRect.current = anchor
    const place = placeFloating(
      { x: anchor.x, y: anchor.y, width: anchor.width, height: anchor.height },
      visualSize(bubble),
      { width: window.innerWidth, height: window.innerHeight },
      shown.side
    )
    placeAt(bubble, place.x, place.y)
    bubble.dataset.side = place.side

    const { target } = shown
    const before = target.getAttribute('aria-describedby')
    const tokens = (before ?? '').split(/\s+/).filter(Boolean)
    if (!tokens.includes(id)) target.setAttribute('aria-describedby', [...tokens, id].join(' '))
    return () => {
      const rest = (target.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((token) => token && token !== id)
      if (rest.length > 0) target.setAttribute('aria-describedby', rest.join(' '))
      else target.removeAttribute('aria-describedby')
    }
  }, [shown, id])

  return (
    <div ref={bubbleRef} id={id} role="tooltip" popover="manual" className="float-tip">
      {shown?.text}
    </div>
  )
}
