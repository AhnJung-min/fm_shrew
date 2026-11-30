import { Minus, Plus } from 'lucide-react'
import { EditNumber, type EditNumberProps } from '@/components/EditNumber'

/**
 * 숫자 칸 하나와 양옆의 −, + 단추(에디터). 단추는 마우스로 1씩 고치는 길이고, 숫자 칸은 지금처럼 직접 적거나 위·아래 화살표로 고친다.
 * 단추는 Tab 차례에 넣지 않는다(능력치가 서른 개가 넘어 칸마다 세 번씩 멈추면 키보드로 지나가기 어렵다. 키보드는 숫자 칸의 화살표가 같은 일을 한다).
 * 끝값에서는 그쪽 단추가 꺼진다.
 */
export function Stepper(props: EditNumberProps) {
  const { label, value, min, max, disabled, onChange, big } = props
  return (
    <span className={big ? 'ed-step big' : 'ed-step'}>
      <button type="button" className="ed-step-btn" tabIndex={-1} aria-label={`${label} 1 내리기`} disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus size={big ? 18 : 14} aria-hidden="true" />
      </button>
      <EditNumber {...props} />
      <button type="button" className="ed-step-btn" tabIndex={-1} aria-label={`${label} 1 올리기`} disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus size={big ? 18 : 14} aria-hidden="true" />
      </button>
    </span>
  )
}
