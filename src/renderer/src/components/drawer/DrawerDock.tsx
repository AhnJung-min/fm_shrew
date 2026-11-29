import { useLayoutEffect, type ReactElement } from 'react'
import { RoutePanel, type PanelActions } from '@/components/drawer/RoutePanel'
import type { Route } from '@/components/Sidebar'
import { playerPanel } from '@/lib/playerPanel'

/**
 * 표가 있는 화면이 `.table-wrap` 안에 두는 선수 정보 창의 자리. 창은 `.table-wrap`의 바로 아래 자식으로 그려진다
 * (CSS의 `.table-wrap > .drawer`가 1180px 이상에서는 표 옆에 붙이고, 그보다 좁으면 오른쪽에 얹는다).
 * 붙는 순간 그 화면에서는 오른쪽에 얹는 창(PlayerPanelHost)이 비킨다(registerDock). 그리기 전에 알려 둘이 한순간도 함께 보이지 않게 한다.
 * actions는 창 아래 단추 줄에 더할 단추(예: 비교에 담기)를 여는 쪽이 만든다.
 */
export function DrawerDock(props: { route: Route; dataKey: string; actions?: PanelActions }): ReactElement | null {
  const { route } = props
  useLayoutEffect(() => playerPanel.registerDock(route), [route])
  return <RoutePanel {...props} />
}
