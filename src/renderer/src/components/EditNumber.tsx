import { useEffect, useState } from 'react'
import { parseNumber, stepNumber } from '@/lib/numberInput'

/**
 * 고칠 수 있는 숫자 칸 하나(C-67). 안쪽은 NumberInput과 같은 꼴이다: 숫자만 받는 글자 칸(type="text", inputMode="numeric")이라
 * 칸 위에서 휠을 굴려도 값이 바뀌지 않고 화면이 내려가고, 위·아래 화살표 키로 1씩 바뀐다(끝에서 멈춤). 전각 숫자('１２')도 받는다.
 * 적는 동안에는 범위 안의 값만 바로 알리고, 범위 밖이거나 빈 칸이면 칸을 나갈 때(또는 Enter) 끝값으로 맞춘다. 알아볼 수 없는 글은 이전 값으로 되돌린다.
 * 바뀐 값은 노란 테두리와 "원래 값" 풍선으로 드러낸다. 능력치 단계 색(a1~a4)은 band로 넘긴다.
 */
export interface EditNumberProps {
  label: string
  value: number
  original: number
  min: number
  max: number
  /** 단계 색(a1~a4). 없으면 색을 입히지 않는다 */
  band?: string
  big?: boolean
  id?: string
  disabled?: boolean
  onChange: (value: number) => void
}

export function EditNumber(props: EditNumberProps) {
  const { label, value, original, min, max, band, big, id, disabled, onChange } = props
  const changed = value !== original
  const classes = ['pl-input', 'num', band ?? '', big ? 'big' : '', changed ? 'changed' : ''].filter(Boolean).join(' ')
  const [text, setText] = useState(String(value))

  // 밖에서 값이 바뀌면(화살표, 되돌리기) 칸의 글자도 따라간다. 적는 중인 글이 같은 값이면 그대로 둔다
  useEffect(() => {
    setText((current) => (parseNumber(current, min, max) === value ? current : String(value)))
  }, [value, min, max])

  /** 칸을 나갈 때나 Enter에서: 끝값으로 맞춰 알리고 칸의 글자를 고친다. 빈 칸과 알아볼 수 없는 글은 이전 값으로 되돌린다 */
  const settle = (): void => {
    const parsed = parseNumber(text, min, max)
    if (typeof parsed !== 'number') {
      setText(String(value))
      return
    }
    if (parsed !== value) onChange(parsed)
    setText(String(parsed))
  }

  return (
    <input
      id={id}
      className={classes}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      role="spinbutton"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      data-tip={changed ? `${label}: 원래 값 ${original}` : undefined}
      value={text}
      disabled={disabled}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        setText(event.target.value)
        // 적는 동안에는 범위 안의 값만 바로 알린다(범위 밖은 나갈 때 맞춘다)
        const typed = parseNumber(event.target.value, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY)
        if (typeof typed === 'number' && typed >= min && typed <= max && typed !== value) onChange(typed)
      }}
      onBlur={settle}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          // 지금 칸에 적힌 값에서 시작한다(칸을 비웠으면 빈 칸에서, 알아볼 수 없는 글이면 마지막 값에서)
          const current = parseNumber(text, min, max)
          const next = stepNumber(current === 'invalid' ? value : current, event.key, min, max)
          if (next !== value) onChange(next)
          setText(String(next))
        } else if (event.key === 'Enter') {
          settle()
        }
      }}
    />
  )
}
