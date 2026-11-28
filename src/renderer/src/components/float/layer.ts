/**
 * 맨 위 층(popover)을 켜고 끄는 일을 한 곳에 모은 작은 도구. 풍선(TooltipLayer)과 펼침 목록(Listbox)이 쓴다.
 * 창(Dialog)은 <dialog>.showModal()을 직접 쓴다(그것은 낡은 브라우저에도 있다).
 *
 * Electron 45와 지금의 Edge·Chrome에는 popover가 있다. 없는 브라우저(미리보기를 낡은 브라우저로 볼 때)는 위치를 고정한
 * 상자로 물러선다: hidden으로 감추고 보일 때만 hidden을 푼다(z-index는 float.css의 .float-fallback).
 */

/** popover를 쓸 수 있는가 */
export function supportsPopover(): boolean {
  return typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function'
}

/** 지금 떠 있는가 */
export function isLayerOpen(element: HTMLElement): boolean {
  if (!supportsPopover()) return !element.hidden
  try {
    return element.matches(':popover-open')
  } catch {
    return false
  }
}

export function showLayer(element: HTMLElement): void {
  if (isLayerOpen(element)) return
  if (supportsPopover()) element.showPopover()
  else element.hidden = false
}

export function hideLayer(element: HTMLElement): void {
  if (!isLayerOpen(element)) return
  if (supportsPopover()) element.hidePopover()
  else element.hidden = true
}

/** 처음 그릴 때 한 번: popover가 없으면 감춰 둔다(popover가 있으면 브라우저가 닫힌 채로 둔다) */
export function prepareLayer(element: HTMLElement): void {
  if (!supportsPopover()) {
    element.hidden = true
    element.classList.add('float-fallback')
  }
}
