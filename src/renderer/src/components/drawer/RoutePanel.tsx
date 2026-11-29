import { PencilRuler } from 'lucide-react'
import { useEffect, useMemo, type ReactNode } from 'react'
import { PlayerDrawer } from '@/components/PlayerDrawer'
import type { Route } from '@/components/Sidebar'
import { runAction } from '@/lib/actions'
import { playerPanel, usePanel, type PanelRequest } from '@/lib/playerPanel'

/** 창 아래 단추 줄에 더할 단추를 여는 쪽이 만든다(예: 비교에 담기). request는 그 창을 연 요청이다 */
export type PanelActions = (uid: number, request: PanelRequest) => ReactNode

/** 초점을 이미 가져간 열기 요청: 화면을 옮겼다 돌아와 창이 다시 그려져도 같은 요청이 초점을 또 가져가지 않게 한다(사이드바에서 키보드로 옮겨 다니는 사람이 자리를 잃지 않게) */
const FOCUS_GIVEN = new WeakSet<PanelRequest>()

/**
 * 그 화면에 열린 선수의 정보 창 하나(표 옆의 DrawerDock과 오른쪽에 얹는 PlayerPanelHost가 함께 쓴다). 열린 선수가 없으면 아무것도 그리지 않는다.
 * 열린 선수는 화면 밖 저장소(playerPanel)에 있어서 화면을 옮겼다 돌아와도, 게임이 3분마다 값을 다시 보내도(dataKey) 닫히지 않는다.
 * 찾기 창이나 목록에서 연 창은 열리면서 초점을 가져가고(Esc와 Tab이 바로 듣는다), 표에서 연 창은 초점을 표에 둔다.
 * 초점은 열기 요청 하나에 한 번만 가져간다. 가져갈지는 요청이 바뀔 때 한 번 정하고, 같은 요청이 다시 그려질 때(게임 값이 새로 올 때, 설정이나 글자 크기를 바꿀 때)는 바꾸지 않는다
 * (바뀌면 글을 쓰던 칸에서 초점이 창으로 넘어온다). 화면을 옮겼다 돌아와 창이 새로 그려져도, 한 부품이 두 화면의 요청 사이를 오가도 이미 가져간 요청은 가져가지 않는다.
 */
export function RoutePanel(props: { route: Route; dataKey: string; actions?: PanelActions }) {
  const { route, dataKey, actions } = props
  const request = usePanel(route)
  /** 이 요청이 열리면서 초점을 가져갈지: 요청마다 한 번 정한다(요청이 바뀔 때만 다시 정하고, 다시 그려질 때는 그대로다) */
  const focusOnOpen = useMemo(() => request !== null && request.from !== 'table' && !FOCUS_GIVEN.has(request), [request])
  useEffect(() => {
    if (request) FOCUS_GIVEN.add(request)
  }, [request])
  if (!request) return null
  const { uid } = request
  const edit = request.canEdit ? (
    <button type="button" className="btn" onClick={() => runAction('editor.open', uid)}>
      <PencilRuler size={15} />
      에디터에서 열기
    </button>
  ) : null
  const more = actions?.(uid, request)
  return (
    <PlayerDrawer
      uid={uid}
      seed={request.seed}
      basis={request.basis}
      dataKey={dataKey}
      focusOnOpen={focusOnOpen}
      focusKey={request}
      onClose={() => playerPanel.close(route)}
      actions={edit || more ? (
        <>
          {edit}
          {more}
        </>
      ) : undefined}
    />
  )
}
