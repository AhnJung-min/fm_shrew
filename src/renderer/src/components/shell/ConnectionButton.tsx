import { ChevronRight, CircleCheck, CirclePause, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { LinkStatus } from '@shared/game'
import { useLinkView, type LinkView } from '@/lib/linkState'

const STATUS_ICON: Record<Exclude<LinkView['icon'], 'dot'>, LucideIcon> = { check: CircleCheck, pause: CirclePause, alert: TriangleAlert }

/** 상태의 아이콘(확인 표시, 멈춤, 세모 경고, 점). 색만으로 알리지 않도록 늘 모양이 함께 있다 */
function StatusMark(props: { icon: LinkView['icon']; size: number }) {
  if (props.icon === 'dot') return <span className="conn-dot" aria-hidden="true" />
  const Icon = STATUS_ICON[props.icon]
  return <Icon size={props.size} aria-hidden="true" />
}

/**
 * 사이드바 아래의 연결 단추(C-18). 머리에 '연결'과 오른쪽 꺾쇠, 아래에 linkViewOf의 말(title)과 설명(detail).
 * 누르면 언제나 연결 화면이 열린다(안에 다른 단추를 두지 않는다). 낭독 이름은 '연결 화면 열기'에 지금 상태를 붙인 것이다.
 * 접힌 사이드바(와 900px 이하)에서는 상태 아이콘만 보이고, 말은 풍선(data-tip)으로 뜬다.
 * 말과 색은 lib/linkState.ts의 linkViewOf 하나가 정한다: 초록은 연결됨에만, 주황은 옛 플러그인에만(세모 아이콘과 함께), 나머지는 중립색이다.
 * current: 연결 화면이 열려 있는가(메뉴의 고른 화면처럼 표시한다. 연결 화면은 메뉴에 없어서 이 단추가 그 자리다).
 */
export function ConnectionButton(props: { link: LinkStatus; collapsed: boolean; current?: boolean; onOpen(): void }) {
  const { link, collapsed, current, onOpen } = props
  const view = useLinkView(link)
  const name = `연결 화면 열기, ${view.label}`
  if (collapsed) {
    return (
      <button
        type="button"
        className="conn conn-collapsed"
        data-tone={view.tone}
        data-kind={view.kind}
        aria-label={name}
        aria-current={current ? 'page' : undefined}
        data-tip={`${view.title}: ${view.detail}`}
        data-tip-side="right"
        onClick={onOpen}
      >
        <StatusMark icon={view.icon} size={20} />
      </button>
    )
  }
  return (
    <button type="button" className="conn" data-tone={view.tone} data-kind={view.kind} aria-label={name} aria-current={current ? 'page' : undefined} onClick={onOpen}>
      <span className="conn-head">
        <span>연결</span>
        <ChevronRight size={16} aria-hidden="true" />
      </span>
      <span className="conn-title">
        <StatusMark icon={view.icon} size={16} />
        <span className="conn-title-text">{view.title}</span>
      </span>
      <span className="conn-detail">{view.detail}</span>
    </button>
  )
}
