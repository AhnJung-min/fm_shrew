import { Check } from 'lucide-react'
import type { ReactNode } from 'react'

export interface OptionCard<T extends string | number> {
  value: T
  label: string
  /** 고르면 어떻게 보이는지 작게 보여 주는 견본(장식이라 낭독하지 않는다) */
  preview: ReactNode
}

/**
 * 몇 가지 가운데 하나를 고르는 큰 카드들(설정의 화면 색, 글자 크기, 줄 간격). 카드마다 견본과 이름이 있다.
 * 붙은 단추(Segmented)와 같은 약속이다: role="group"과 이름, 카드는 aria-pressed를 가진 단추, 고른 것을 다시 눌러도 그대로다.
 * 고른 카드는 파란 테두리와 굵은 이름, 오른쪽 위의 체크 표시로 알린다(색만으로 알리지 않는다).
 */
export function OptionCards<T extends string | number>(props: { label: string; options: readonly OptionCard<T>[]; value: T; onChange(value: NoInfer<T>): void }) {
  const { label, options, value, onChange } = props
  return (
    <div className="opt-cards" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          className="opt-card"
          aria-pressed={option.value === value}
          onClick={() => {
            if (option.value !== value) onChange(option.value)
          }}
        >
          <span className="opt-preview" aria-hidden="true">
            {option.preview}
          </span>
          <span className="opt-label">{option.label}</span>
          <span className="opt-check" aria-hidden="true">
            <Check size={14} />
          </span>
        </button>
      ))}
    </div>
  )
}
