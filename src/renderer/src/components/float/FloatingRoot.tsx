import '@/styles/float.css'
import { ConfirmHost } from './Dialog'
import { TooltipLayer } from './TooltipLayer'

/**
 * 떠 있는 층의 뿌리. main.tsx가 <App/> 옆에 한 번 그린다: 화면 전체의 풍선 하나(TooltipLayer)와 확인창을 받는 자리(ConfirmHost).
 * 풍선, 펼침 목록, 창은 브라우저의 맨 위 층(popover, dialog)에 뜨므로 이 부품이 DOM의 어디에 있든 화면 맨 위에 보인다.
 */
export function FloatingRoot() {
  return (
    <>
      <TooltipLayer />
      <ConfirmHost />
    </>
  )
}
