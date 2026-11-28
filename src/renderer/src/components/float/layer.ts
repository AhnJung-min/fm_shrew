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

/**
 * 문서 전체에 걸린 CSS zoom(없으면 1). 앱의 글자 크기는 창 배율(setZoomFactor)이라 늘 1이고, 미리보기만 html에 CSS zoom을 걸어 흉내 낸다.
 * 그때 getBoundingClientRect가 주는 값은 화면에 보이는 크기이고 left·top은 zoom이 곱해져 쓰이므로, 놓을 때 나누어 준다.
 */
function rootZoom(): number {
  const zoom = Number.parseFloat(getComputedStyle(document.documentElement).zoom)
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1
}

/** 맨 위 층 요소가 화면에 보이는 크기(px) */
export function visualSize(element: HTMLElement): { width: number; height: number } {
  const rect = element.getBoundingClientRect()
  return { width: rect.width, height: rect.height }
}

/** 맨 위 층 요소를 화면에 보이는 좌표(x, y)에 놓는다 */
export function placeAt(element: HTMLElement, x: number, y: number): void {
  const zoom = rootZoom()
  element.style.left = `${x / zoom}px`
  element.style.top = `${y / zoom}px`
}

/** 처음 그릴 때 한 번: popover가 없으면 감춰 둔다(popover가 있으면 브라우저가 닫힌 채로 둔다) */
export function prepareLayer(element: HTMLElement): void {
  if (!supportsPopover()) {
    element.hidden = true
    element.classList.add('float-fallback')
  }
}
