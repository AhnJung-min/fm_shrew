import { useEffect, useRef, type RefObject } from 'react'

/**
 * 찾기 창이나 목록에서 연 선수 정보 창이 Esc와 Tab에 바로 답하게 한다. Esc는 창 안에 초점이 있을 때만 듣기 때문이다.
 * enabled일 때 창이 열리면(또는 다른 선수로 넘어가면) 초점을 창으로 옮기고, 창이 사라질 때 초점이 창과 함께 사라졌으면 연 곳으로 돌려준다.
 * 표에서 연 창은 enabled가 아니다(표에서 화살표로 줄을 계속 옮겨야 하므로 초점을 빼앗지 않는다).
 */
export function usePanelFocus(ref: RefObject<HTMLElement | null>, enabled: boolean, uid: number | null): void {
  /** 처음 초점을 옮기기 전에 초점이 있던 곳 */
  const opener = useRef<Element | null>(null)

  useEffect(() => {
    const element = ref.current
    if (!enabled || !element || uid === null) return
    if (!element.contains(document.activeElement)) {
      opener.current = document.activeElement
      element.focus({ preventScroll: true })
    }
  }, [ref, enabled, uid])

  useEffect(() => {
    const element = ref.current
    return () => {
      const from = opener.current
      if (!(from instanceof HTMLElement) || !from.isConnected) return
      // 창과 함께 초점이 사라졌으면(초점이 문서 몸통으로 돌아갔으면) 연 곳으로 돌려준다. 다른 곳을 일부러 눌렀다면 그대로 둔다
      if (document.activeElement === document.body || (element !== null && element.contains(document.activeElement))) from.focus({ preventScroll: true })
    }
  }, [ref])
}
