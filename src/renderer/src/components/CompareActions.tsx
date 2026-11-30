import type { PanelActions } from '@/components/drawer/RoutePanel'
import { compareStore, MAX_COMPARE, useCompare } from '@/lib/compareStore'
import { nav } from '@/lib/nav'

/** 선수 정보 창 아래 단추 줄의 '비교에 담기'(와 담은 선수가 있으면 '비교 보기'). 담은 목록은 어느 화면에서 열어도 같다(compareStore) */
function CompareButtons(props: { uid: number }) {
  const { uid } = props
  const uids = useCompare()
  const included = uids.includes(uid)
  const full = uids.length >= MAX_COMPARE
  return (
    <>
      {!included && full ? (
        <span data-tip="비교는 세 명까지 담을 수 있습니다">
          <button type="button" className="btn" disabled>
            비교에 담기
          </button>
        </span>
      ) : (
        <button type="button" className="btn" onClick={() => compareStore.toggle(uid)}>
          {included ? '비교에서 빼기' : '비교에 담기'}
        </button>
      )}
      {uids.length > 0 && (
        <button type="button" className="btn ghost" onClick={() => nav.go('compare')}>
          비교 보기 ({uids.length}명)
        </button>
      )}
    </>
  )
}

/**
 * DrawerDock와 PlayerPanelHost의 actions로 넘기는 함수. 창을 연 요청이 canCompare를 참으로 줬을 때만(내 팀 선수) 비교 단추를 둔다.
 * 비교 화면은 내 팀 선수만 비교하므로, 영입 후보와 찾기 창에서 연 선수에는 두지 않는다.
 */
export const compareActions: PanelActions = (uid, request) => (request.canCompare ? <CompareButtons uid={uid} /> : null)
