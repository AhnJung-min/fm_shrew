import type { PointerEvent } from 'react'
import { splitName } from '@/lib/table/nameText'

/**
 * 표의 이름 칸(모양은 styles/table.css의 .name-cell). 칸이 좁아 넘치면 선수를 가려내는 성(마지막 낱말)을 다 보이고 앞쪽(이름)을 줄인다('Ém… Vaubrunel-Castagnère').
 * 성 하나가 칸보다 길면 그 끝을 줄인다(그때 앞 이름은 폭 0이 되고, 띄움도 함께 사라져 글이 다른 줄과 같은 왼쪽 끝에서 시작한다).
 * 줄었을 때만 마우스를 올리면 온 이름이 풍선으로 뜬다(줄지 않은 이름에는 풍선이 없다).
 * 어디를 줄일지는 lib/table/nameText.ts의 splitName이 정한다.
 */
export function NameCell(props: { name: string }) {
  const { head, tail } = splitName(props.name)
  return (
    <span className="name-cell" onPointerOver={tipIfCut}>
      {head && (
        <>
          <span className="name-cell-head">{head}</span>
          <span className="name-cell-gap" aria-hidden="true" />{' '}
        </>
      )}
      <span className="name-cell-tail">{tail}</span>
    </span>
  )
}

/**
 * 마우스가 올랐을 때 줄어든 이름인지 재서 풍선(data-tip)을 달거나 거둔다. 풍선 층은 같은 사건을 문서에서 받으므로
 * (React는 그보다 안쪽에서 먼저 받는다) 같은 사건 안에서 풍선 글이 이미 있다.
 */
function tipIfCut(event: PointerEvent<HTMLElement>): void {
  const cell = event.currentTarget
  const cut = Array.from(cell.children).some((part) => part.scrollWidth > part.clientWidth + 0.5)
  if (cut) cell.setAttribute('data-tip', cell.textContent ?? '')
  else cell.removeAttribute('data-tip')
}
