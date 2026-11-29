import { useEffect, type ReactElement } from 'react'
import { RoutePanel, type PanelActions } from '@/components/drawer/RoutePanel'
import type { Route } from '@/components/Sidebar'
import { playerPanel, useHasDock, usePanel, type DrawerBasis } from '@/lib/playerPanel'
import { bestRoleBasis, targetBasis } from '@/lib/playerSummary'
import { sceneParam } from '@/lib/preview'
import '@/styles/player.css'

/** 미리보기의 장면 ?open=번호는 처음 한 번만 연다(화면을 옮겨도 다시 열지 않는다) */
let sceneHandled = false

/** 장면 ?basis에서 쓰는 지어낸 역할(중앙 수비)의 핵심·도움 능력치 */
const SAMPLE_CORE = ['marking', 'tackling', 'heading', 'positioning', 'jumping', 'strength']
const SAMPLE_SUPPORT = ['anticipation', 'concentration', 'decisions', 'pace', 'passing']

/**
 * 장면 ?basis(영입 후보에서 연 꼴) 또는 ?basis=role(그 밖의 화면 꼴): 기준 한 줄과 강점·약점, 굵은 이름이 든 창을 미리보기에서 본다.
 * 기준을 넘기는 쪽(스쿼드, 영입 후보)은 다음 물결의 몫이라서, 그때까지 이 길이 없으면 그 줄들을 화면으로 볼 수 없다. 역할과 선수 이름은 지어낸 것이다.
 */
function sampleBasis(kind: string): DrawerBasis {
  return kind === 'role'
    ? bestRoleBasis({ roleLabel: '중앙 수비수', score: 82, estimate: false, core: [...SAMPLE_CORE], support: [...SAMPLE_SUPPORT] })
    : targetBasis({ roleLabel: '중앙 수비', categories: ['starter'], gapEff: 3, starterName: '서태윤', spread: 4, core: [...SAMPLE_CORE], support: [...SAMPLE_SUPPORT] })
}

function openFromScene(route: Route): void {
  if (sceneHandled) return
  sceneHandled = true
  const raw = sceneParam('open')
  if (raw === null) return
  const uid = Number(raw)
  // 고유 번호로 여는 창: 표를 거치지 않으므로 먼저 그릴 값 없이 번호만 넘긴다
  const basis = sceneParam('basis')
  if (Number.isSafeInteger(uid) && uid >= 0) playerPanel.open(route, { uid, basis: basis === null ? undefined : sampleBasis(basis), from: 'search' })
}

/**
 * 붙는 자리(DrawerDock)가 없는 화면(대시보드, 설정 같은)에서 오른쪽에 얹어 여는 선수 정보 창의 자리. App이 한 번 그린다.
 * 지금 화면에 열린 선수가 있을 때만 그리고, 그 화면에 붙는 자리가 있으면 스스로 비킨다(창이 한 화면에 하나만 보이게).
 * 흐름 위에 얹히므로 이름 붙은 겹침 값(--z-overlay)과 떠 있는 것의 그림자(--shadow-float)를 쓴다.
 * 장면 열쇠(미리보기에서만, 앱에서는 늘 아무 일도 없다): ?open=번호는 그 번호의 선수 정보 창을 처음 한 번 연다.
 * ?basis(또는 ?basis=role)를 함께 주면 기준 한 줄과 강점·약점, 굵은 이름이 든 창으로 연다.
 * actions는 창 아래 단추 줄에 더할 단추(예: 비교에 담기)를 여는 쪽이 만든다(DrawerDock과 같다).
 */
export function PlayerPanelHost(props: { route: Route; dataKey: string; actions?: PanelActions }): ReactElement | null {
  const { route } = props
  const request = usePanel(route)
  const hasDock = useHasDock(route)
  useEffect(() => openFromScene(route), [route])
  if (hasDock || !request) return null
  return (
    <div className="pl-host">
      <RoutePanel {...props} />
    </div>
  )
}
