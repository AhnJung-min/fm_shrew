/**
 * 표 키보드(C-11)의 순수한 몫. 표 틀에 초점이 있을 때 글쇠 하나가 지금 줄(cursor, 0부터 센 순번)을 어떻게 옮기는지만 정한다.
 *  ↑↓ 한 줄, PageUp/PageDown 한 화면, Home/End 처음과 끝, Enter 열기, Esc 닫기. Space와 그 밖의 글쇠는 비워 둔다(null: 브라우저가 하던 대로).
 *  ←→는 칸 이동을 기대하게 하지 않으려고 비워 두고, 브라우저가 표를 가로로 민다.
 * 끝에서는 멈춘다(돌아서 처음으로 가지 않는다). 지금 줄이 아직 없으면(null) 첫 줄에서 시작한다.
 */

export interface GridMove {
  /** 옮긴 뒤의 지금 줄. 줄이 하나도 없으면 null */
  cursor: number | null
  /** Enter: 지금 줄을 연다 */
  open?: true
  /** Esc: 열린 창을 닫는다 */
  close?: true
}

/**
 * @param cursor 지금 줄의 순번(없으면 null)
 * @param key KeyboardEvent.key
 * @param count 줄 수
 * @param page 한 화면에 보이는 줄 수(PageUp/PageDown이 넘기는 줄 수)
 * @returns 이 표가 처리하는 글쇠면 옮긴 결과, 아니면 null
 */
export function gridMove(cursor: number | null, key: string, count: number, page: number): GridMove | null {
  const last = count - 1
  // 지금 줄이 줄 수 밖이면(줄이 줄었다) 끝 줄로 본다
  const at = cursor === null ? null : Math.min(Math.max(0, cursor), Math.max(0, last))
  if (key === 'Escape') return { cursor: count > 0 ? at : null, close: true }
  if (count <= 0) return null
  // 지금 줄이 없을 때의 아래·위 화살표와 Page는 첫 줄 앞에서 한 걸음 옮기는 것으로 본다
  const from = at ?? -1
  const step = Math.max(1, Math.floor(page))
  const clamp = (value: number): number => Math.min(last, Math.max(0, value))
  switch (key) {
    case 'ArrowDown':
      return { cursor: clamp(from + 1) }
    case 'ArrowUp':
      return { cursor: clamp(from - 1) }
    case 'PageDown':
      return { cursor: clamp(from + step) }
    case 'PageUp':
      return { cursor: clamp(from - step) }
    case 'Home':
      return { cursor: 0 }
    case 'End':
      return { cursor: last }
    case 'Enter':
      // 열 줄이 아직 없으면 열지 않는다
      return at === null ? null : { cursor: at, open: true }
    default:
      return null
  }
}
