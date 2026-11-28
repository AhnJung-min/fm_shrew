/**
 * 떠 있는 것(풍선, 펼침 목록, 창)의 계산. 순수 함수라 시험에서 그대로 부르고, DOM을 만지는 것은 hasOpenLayer 한 줄뿐이다.
 * 그리는 일은 components/float/ 의 TooltipLayer, Listbox, Dialog가 한다(맨 위 층: popover와 dialog).
 */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export type Side = 'top' | 'bottom' | 'left' | 'right'

/** 붙는 칸과 떠 있는 것 사이의 틈, 화면 가장자리에서 띄우는 거리(px) */
const DEFAULT_GAP = 8
const DEFAULT_MARGIN = 8

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

/** value를 low와 high 사이로. high가 low보다 작으면(떠 있는 것이 화면보다 큼) low에 붙인다 */
const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), Math.max(low, high))

/**
 * 떠 있는 것이 붙을 자리(왼쪽 위 모서리). 원하는 쪽(prefer)에 자리가 없으면 반대쪽에 붙이고, 둘 다 없으면 더 넓은 쪽에 붙인다.
 * 위아래에 붙일 때는 칸의 가운데에 맞추고, 왼쪽·오른쪽에 붙일 때는 칸의 세로 가운데에 맞춘다.
 * 어느 쪽이든 화면(viewport) 가장자리에서 margin만큼 안쪽에 둔다(작은 화면에서도 밖으로 나가지 않는다).
 */
export function placeFloating(
  anchor: Rect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  prefer: Side,
  gap: number = DEFAULT_GAP,
  margin: number = DEFAULT_MARGIN
): { x: number; y: number; side: Side } {
  const room: Record<Side, number> = {
    top: anchor.y - gap - margin,
    bottom: viewport.height - margin - gap - (anchor.y + anchor.height),
    left: anchor.x - gap - margin,
    right: viewport.width - margin - gap - (anchor.x + anchor.width)
  }
  const need = (side: Side): number => (side === 'top' || side === 'bottom' ? size.height : size.width)
  let side = prefer
  if (room[prefer] < need(prefer)) {
    const other = OPPOSITE[prefer]
    if (room[other] >= need(other) || room[other] > room[prefer]) side = other
  }

  let x: number
  let y: number
  if (side === 'top' || side === 'bottom') {
    x = anchor.x + anchor.width / 2 - size.width / 2
    y = side === 'top' ? anchor.y - gap - size.height : anchor.y + anchor.height + gap
  } else {
    y = anchor.y + anchor.height / 2 - size.height / 2
    x = side === 'left' ? anchor.x - gap - size.width : anchor.x + anchor.width + gap
  }
  x = clamp(x, margin, viewport.width - margin - size.width)
  y = clamp(y, margin, viewport.height - margin - size.height)
  return { x: Math.round(x), y: Math.round(y), side }
}

// ---------- 풍선(마우스를 올리거나 초점이 닿으면 뜨는 한 줄 설명)의 때 ----------

/** 0.3초 뒤에 뜬다. 뜨고 나서(닫힌 뒤 포함) 0.5초 안에 옆 칸에 올리면 기다리지 않고 바로 뜬다. 칸에서 벗어나 0.1초 안에 풍선 위로 옮기면 남는다 */
export const TIP_TIMING = { open: 300, warm: 500, close: 100 } as const

export type TipEvent =
  | { type: 'pointer' | 'focus'; key: string }
  | { type: 'leave' | 'blur' }
  | { type: 'bubbleEnter' | 'bubbleLeave' }
  | { type: 'escape' }
  | { type: 'tick' }

/**
 * 풍선의 상태.
 * - open: 지금 떠 있는 칸의 열쇠(없으면 null)
 * - pending: 마우스나 초점이 지금 얹혀 있는 칸. 아직 안 떴으면 뜨기를 기다리는 칸이다. null이면 칸에서 벗어났다
 * - since: pending이 정해진 때(칸에서 벗어났으면 벗어난 때). 풍선 위에 머무는 동안은 무한대(닫는 때가 없다)
 * - warmUntil: 이 때까지는 새 칸에 올리면 기다리지 않고 바로 뜬다
 */
export interface TipState {
  open: string | null
  pending: string | null
  since: number
  warmUntil: number
}

export const TIP_IDLE: TipState = { open: null, pending: null, since: 0, warmUntil: 0 }

/** 사건 하나를 받아 다음 상태를 준다(now는 밀리초). 키보드 초점은 기다리지 않고 바로 뜬다 */
export function tipStep(state: TipState, event: TipEvent, now: number): TipState {
  const shown = (key: string): TipState => ({ open: key, pending: key, since: now, warmUntil: now + TIP_TIMING.warm })
  switch (event.type) {
    case 'focus':
      return shown(event.key)
    case 'pointer':
      // 떠 있는 칸으로 돌아왔다
      if (state.open === event.key) return { ...state, pending: event.key, since: now }
      // 다른 풍선이 떠 있거나 방금 닫혔으면(옆 칸으로 옮기는 중) 기다리지 않는다
      if (state.open !== null || now < state.warmUntil) return shown(event.key)
      return { ...state, pending: event.key, since: now }
    case 'leave':
    case 'blur':
      return state.open !== null ? { ...state, pending: null, since: now } : { ...state, pending: null }
    case 'bubbleEnter':
      return state.open !== null ? { ...state, pending: null, since: Number.POSITIVE_INFINITY } : state
    case 'bubbleLeave':
      return state.open !== null ? { ...state, pending: null, since: now } : state
    case 'escape':
      return { open: null, pending: null, since: now, warmUntil: 0 }
    case 'tick':
      if (state.open === null) {
        if (state.pending !== null && now - state.since >= TIP_TIMING.open) return shown(state.pending)
        return state
      }
      if (state.pending === null && now - state.since >= TIP_TIMING.close) return { open: null, pending: null, since: now, warmUntil: now + TIP_TIMING.warm }
      return state
  }
}

/** 다음에 'tick'을 보내야 상태가 바뀌는 때(밀리초). 기다릴 것이 없으면 null */
export function tipDeadline(state: TipState): number | null {
  if (state.open === null) return state.pending !== null ? state.since + TIP_TIMING.open : null
  return state.pending === null && Number.isFinite(state.since) ? state.since + TIP_TIMING.close : null
}

// ---------- 펼침 목록의 글쇠 ----------

/**
 * 펼침 목록(Listbox)의 글쇠 한 번. 닫혀 있을 때는 ↑ ↓ Enter 스페이스로 열고,
 * 열려 있을 때는 ↑ ↓로 옮기고(끝에서 멈춘다), Home 맨 위, End 맨 아래, Enter나 스페이스로 고르고(pick), Esc나 Tab으로 닫는다.
 * 빈 목록(count 0)에서는 active가 늘 -1이고 아무것도 고를 수 없다.
 */
export function listStep(state: { open: boolean; active: number }, key: string, count: number): { open: boolean; active: number; pick?: number } {
  const last = count - 1
  // 지금 가리키는 칸(없으면 -1). 목록이 줄어 밖에 있으면 끝으로 당긴다
  const here = count <= 0 ? -1 : state.active < 0 ? -1 : Math.min(state.active, last)
  if (!state.open) {
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') return { open: true, active: count <= 0 ? -1 : Math.max(here, 0) }
    return { open: false, active: here }
  }
  switch (key) {
    case 'ArrowDown':
      return { open: true, active: count <= 0 ? -1 : Math.min(last, here + 1) }
    case 'ArrowUp':
      return { open: true, active: count <= 0 ? -1 : here < 0 ? last : Math.max(0, here - 1) }
    case 'Home':
      return { open: true, active: count <= 0 ? -1 : 0 }
    case 'End':
      return { open: true, active: count <= 0 ? -1 : last }
    case 'Enter':
    case ' ':
      return count <= 0 || here < 0 ? { open: false, active: here } : { open: false, active: here, pick: here }
    case 'Escape':
    case 'Tab':
      return { open: false, active: here }
    default:
      return { open: true, active: here }
  }
}

/**
 * 맨 위 층(창 또는 풍선·목록)이 하나라도 떠 있는가. 표와 선수 정보 창은 Esc를 받을 때 이것이 참이면 제 일을 하지 않는다
 * (그 층이 먼저 닫히는 것이 맞다). :popover-open을 모르는 브라우저에서는 열린 창(dialog)만 본다.
 */
export function hasOpenLayer(doc: Pick<Document, 'querySelector'> = document): boolean {
  try {
    return doc.querySelector('dialog[open], :popover-open') !== null
  } catch {
    try {
      return doc.querySelector('dialog[open]') !== null
    } catch {
      return false
    }
  }
}
