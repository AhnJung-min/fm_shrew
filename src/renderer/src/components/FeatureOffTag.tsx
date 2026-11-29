import { josa } from '@shared/korean'
import type { PluginGate } from '@shared/pluginGates'
import { Tag } from '@/components/ui/Tag'
import { runAction } from '@/lib/actions'

/**
 * 플러그인이 낮아 꺼진 기능의 자리에 두는 표지(C-24). 기능을 지우지 않고 그 자리에서 까닭을 말한다.
 * 중립 태그 하나('플러그인을 바꾸면 보입니다')와 '바꾸는 법'(누르면 연결 화면이 열린다)이 전부이고, 새 색은 쓰지 않는다.
 * 버전 숫자는 뜻을 알기 어려워 태그에 적지 않고 풍선에만 둔다(숫자는 shared/pluginGates.ts의 표에서 온 gate가 가진다).
 * gate: 이 기능이 켜지는 버전과 기능 이름, installed: 게임에 올라가 있는 플러그인 버전(모르면 빈 글자)
 */
export function FeatureOffTag(props: { gate: PluginGate; installed: string }) {
  const { gate, installed } = props
  const tip = `${gate.feature}${josa(gate.feature, '은/는')} 게임 안 플러그인 ${gate.version} 이상에서 켜집니다. 지금 올라가 있는 플러그인은 ${installed || '정보 없음'}입니다.`
  return (
    <span className="feature-off">
      <Tag tone="neutral" tip={tip}>
        플러그인을 바꾸면 보입니다
      </Tag>
      <button type="button" className="feature-off-how" onClick={() => runAction('connect.open')}>
        바꾸는 법
      </button>
    </span>
  )
}
