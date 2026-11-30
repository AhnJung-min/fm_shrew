import { Info, X } from 'lucide-react'
import { useState } from 'react'
import { readPref, writePref } from '@/lib/localPref'

/**
 * 메뉴가 바뀐 것을 한 번만 알리는 줄의 기억 열쇠(이 PC에 '닫았음'을 적는다).
 * 메뉴를 또 크게 바꾸면 번호를 올려 다시 한 번 보이게 한다.
 */
export const MENU_NOTICE_KEY = 'fmb.notice.menu-v2'

const parseClosed = (raw: string): boolean | undefined => (raw === '1' ? true : raw === '0' ? false : undefined)

/**
 * 대시보드 위에 한 번만 보이는, 닫을 수 있는 한 줄(C-09). 개편이 나간 뒤 처음 여는 사람이 옮겨진 메뉴를 찾아 헤매지 않게 한다(v1은 '시작'이 연결 단추로 간 것, v2는 왼쪽 메뉴가 위쪽 탭으로 간 것).
 * 닫으면 이 PC에 기억하고 다시 보이지 않는다(기억을 못 하는 환경에서는 이번 실행 동안만 닫힌다).
 */
export function MenuNotice() {
  const [closed, setClosed] = useState(() => readPref(MENU_NOTICE_KEY, parseClosed, false))
  if (closed) return null
  const close = (): void => {
    writePref(MENU_NOTICE_KEY, '1')
    setClosed(true)
  }
  return (
    <div className="menu-notice" role="status">
      <Info size={16} aria-hidden="true" />
      <p className="menu-notice-text">메뉴를 위쪽으로 옮겼습니다. 연결 상태는 오른쪽 위에 있습니다.</p>
      <button type="button" className="menu-notice-close" aria-label="알림 닫기" data-tip="닫기" onClick={close}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
