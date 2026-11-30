import type { ReactNode } from 'react'
import { HelpTip } from '@/components/ui/HelpTip'
import '@/styles/context.css'

/**
 * 맥락 줄(C-62): 화면이 '지금 무엇을 기준으로 보고 있는지'를 한 줄로 말하고, 줄 자체가 그것을 바꾸는 곳이다.
 * '보강할 자리 [중앙 수비 (2자리) ▾] 필요도 28 [보통] 내 팀 주전 가나다 82점, 두 번째 라마다 78점'처럼 이름표(label), 바꾸는 단추(control), 사실들(facts)이 한 줄로 이어진다.
 * 기준은 한 화면에 한 번만 말한다(원칙 3). 넘치면 뒤쪽 사실부터 줄여 끝에 말줄임표를 단다(앞쪽 사실은 줄지 않는다). 줄은 높이 44px 한 줄을 넘지 않는다.
 * help는 이름표 옆 물음표 풍선이다(자리가 넉넉한 이 줄에만 단다).
 */
export function ContextLine(props: { label: string; control: ReactNode; facts: ReactNode[]; help?: string }) {
  const { label, control, facts, help } = props
  return (
    <div className="ctx" role="group" aria-label={label}>
      <span className="ctx-label">{label}</span>
      {help && <HelpTip text={help} label={`${label} 풀이`} />}
      <span className="ctx-control">{control}</span>
      <span className="ctx-facts">
        {facts.map((fact, i) => (
          // 뒤쪽 사실일수록 먼저 줄어든다(flex-shrink가 차례 번호다. 첫 사실은 줄지 않는다)
          <span key={i} className="ctx-fact" style={{ flexShrink: i }} data-tip={typeof fact === 'string' ? fact : undefined}>
            {fact}
          </span>
        ))}
      </span>
    </div>
  )
}

/**
 * 범위로만 아는 값의 점선 밑줄 본보기(C-15): 게임이 범위로 알려 주어 가운데 값으로 계산한 능력치는 점선 밑줄 하나로 알린다.
 * 영입 후보의 조건 줄과 스쿼드의 범례가 같은 본보기를 쓴다.
 */
export function RangeSample() {
  return (
    <span className="ctx-sample">
      <span className="attr-chip a3 ranged" aria-hidden="true">
        12~15
      </span>
      <span>범위로만 아는 값</span>
    </span>
  )
}
