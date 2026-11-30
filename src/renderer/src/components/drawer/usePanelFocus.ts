import { useEffect, useRef, type RefObject } from 'react'

/**
 * 찾기 창이나 목록에서 연 선수 정보 창이 Esc와 Tab에 바로 답하게 한다. Esc는 창 안에 초점이 있을 때만 듣기 때문이다.
 * enabled일 때 창이 열리면(또는 다른 선수로 넘어가면, 또는 같은 선수를 새 요청으로 다시 열면) 초점을 창으로 옮기고,
 * 창이 사라질 때 초점이 창과 함께 사라졌으면 연 곳으로 돌려준다.
 * 표에서 연 창은 enabled가 아니다(표에서 화살표로 줄을 계속 옮겨야 하므로 초점을 빼앗지 않는다). 그래도 사용자가 Tab으로 표에서 창 안으로 들어갔다면
 * 창을 닫을 때(Esc) 초점이 들어온 곳(표)으로 돌아간다.
 *
 * focusKey는 열기 요청 하나를 가리키는 값이다. 같은 선수를 찾기 창이나 목록에서 다시 열면 uid는 그대로여도 새 요청이므로 focusKey가 바뀌고, 그때 초점을 한 번 가져간다.
 * 같은 요청이 다시 그려질 때(게임 값이 새로 올 때, 설정이나 글자 크기를 바꿀 때)는 같은 값이 와서 초점을 또 가져가지 않는다.
 */
export function usePanelFocus(ref: RefObject<HTMLElement | null>, enabled: boolean, uid: number | null, focusKey?: unknown): void {
  /** 초점이 창 안으로 들어오기 전에 있던 곳 */
  const opener = useRef<Element | null>(null)

  useEffect(() => {
    const element = ref.current
    if (!enabled || !element || uid === null) return
    if (!element.contains(document.activeElement)) {
      opener.current = document.activeElement
      element.focus({ preventScroll: true })
    }
  }, [ref, enabled, uid, focusKey])

  useEffect(() => {
    const element = ref.current
    if (!element) return
    // 초점이 밖에서 창 안으로 들어올 때(Tab, 눌러서) 어디서 왔는지 적어 둔다
    const onFocusIn = (event: FocusEvent): void => {
      const from = event.relatedTarget
      if (from instanceof HTMLElement && !element.contains(from)) opener.current = from
    }
    element.addEventListener('focusin', onFocusIn)
    return () => {
      element.removeEventListener('focusin', onFocusIn)
      const from = opener.current
      if (!(from instanceof HTMLElement) || !from.isConnected) return
      // 창과 함께 초점이 사라졌으면(초점이 문서 몸통으로 돌아갔으면) 연 곳으로 돌려준다. 다른 곳을 일부러 눌렀다면 그대로 둔다
      if (document.activeElement === document.body || element.contains(document.activeElement)) from.focus({ preventScroll: true })
    }
  }, [ref])
}
