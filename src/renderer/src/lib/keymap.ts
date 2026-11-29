import { useEffect } from 'react'
import type { UiScale } from '@shared/types'
import { runAction, type ActionId } from './actions'

/**
 * 글쇠 표 하나와, 그것을 듣는 처리기 하나(useGlobalKeys)다. 단축키는 이 표에만 있고, 부품은 동작 이름(actions.ts)만 듣는다.
 * 3단계 설정의 '단축키' 구역은 이 표를 그대로 보인다.
 *
 * 글자 글쇠는 입력 글자(event.key)가 아니라 자판 자리(event.code)로 듣는다. 한글 입력 상태에서 Ctrl+K를 눌러도
 * key는 'ㅏ'로 오지만 code는 늘 'KeyK'라서 같은 글쇠로 들린다.
 * Escape는 표에 넣지 않는다: 창(dialog)과 펼침 목록(popover)은 브라우저가 닫고, 표와 선수 정보 창은 제 안에 초점이 있을 때만 듣는다.
 */

export interface KeyBinding {
  /** 이 글쇠가 알리는 동작 */
  action: ActionId
  /** 자판 자리(event.code). 하나라도 맞으면 된다(위쪽 숫자 줄과 숫자판) */
  codes: readonly string[]
  /** 이 글쇠를 함께 눌러야 하는가. 적지 않으면 누르지 않아야 맞다(Ctrl+Alt인 AltGr 글자와 섞이지 않게) */
  ctrl?: boolean
  alt?: boolean
  /** 적지 않으면 Shift를 눌렀든 안 눌렀든 맞다(Ctrl+= 대신 Ctrl+Shift+=인 '+'도 크게) */
  shift?: boolean
  /** 글을 쓰는 칸(입력 칸, 글 상자)에 초점이 있을 때도 듣는가 */
  inText: boolean
  /** 하는 일(설정의 단축키 목록에 보이는 글) */
  label: string
  /** 글쇠의 모양(설정의 단축키 목록에 보이는 글) */
  keys: string
}

export const KEYMAP: readonly KeyBinding[] = [
  { action: 'search.open', codes: ['KeyK'], ctrl: true, inText: true, label: '선수 찾기', keys: 'Ctrl+K' },
  { action: 'zoom.in', codes: ['Equal', 'NumpadAdd'], ctrl: true, inText: true, label: '글자 크게', keys: 'Ctrl+=' },
  { action: 'zoom.out', codes: ['Minus', 'NumpadSubtract'], ctrl: true, inText: true, label: '글자 작게', keys: 'Ctrl+-' },
  { action: 'zoom.reset', codes: ['Digit0', 'Numpad0'], ctrl: true, inText: true, label: '글자 크기 보통', keys: 'Ctrl+0' },
  { action: 'sidebar.toggle', codes: ['KeyB'], ctrl: true, inText: false, label: '메뉴 접고 펴기', keys: 'Ctrl+B' },
  { action: 'nav.back', codes: ['ArrowLeft'], alt: true, inText: false, label: '뒤로', keys: 'Alt+←' },
  { action: 'nav.forward', codes: ['ArrowRight'], alt: true, inText: false, label: '앞으로', keys: 'Alt+→' }
]

/** 마우스 옆 단추(MouseEvent.button): 3은 뒤로, 4는 앞으로 */
export const POINTER_MAP: Readonly<Record<number, ActionId>> = { 3: 'nav.back', 4: 'nav.forward' }

/** matchKey가 읽는 글쇠 이벤트의 칸(KeyboardEvent의 일부라 시험에서는 이 모양의 객체를 준다) */
export interface KeyLike {
  code: string
  key: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
  isComposing: boolean
}

/**
 * 글쇠 하나가 표의 어느 줄에 맞는지. 맞는 줄이 없으면 null.
 * 한글 같은 글자를 조합하는 중이면 늘 null이다(조합을 끝내려는 글쇠가 단축키로 들리지 않게).
 * inText는 지금 초점이 글을 쓰는 칸에 있는가다: 그때는 inText 줄만 듣는다.
 */
export function matchKey(event: KeyLike, inText: boolean): KeyBinding | null {
  if (event.isComposing || event.key === 'Process' || event.metaKey) return null
  for (const binding of KEYMAP) {
    if (!binding.codes.includes(event.code)) continue
    if (event.ctrlKey !== (binding.ctrl === true) || event.altKey !== (binding.alt === true)) continue
    if (binding.shift !== undefined && event.shiftKey !== binding.shift) continue
    if (inText && !binding.inText) continue
    return binding
  }
  return null
}

/** 글자 크기 세 단계(보통, 크게, 아주 크게). 설정 화면의 고르기와 같은 순서다 */
export const UI_SCALES: readonly UiScale[] = [1, 1.1, 1.25]

/** 글자 크기를 한 단계 바꾼다: 1 → 1.1 → 1.25에서 멈추고, 1 아래로 가지 않는다. reset은 1 */
export function nextScale(current: UiScale | undefined, step: 'in' | 'out' | 'reset'): UiScale {
  if (step === 'reset') return 1
  const value = typeof current === 'number' && Number.isFinite(current) ? current : 1
  // 모르는 값(손으로 고친 설정)은 가장 가까운 단계로 본다
  let index = 0
  UI_SCALES.forEach((scale, i) => {
    if (Math.abs(scale - value) < Math.abs(UI_SCALES[index] - value)) index = i
  })
  const next = step === 'in' ? Math.min(UI_SCALES.length - 1, index + 1) : Math.max(0, index - 1)
  return UI_SCALES[next]
}

/** 글을 쓰는 칸인가(입력 칸의 글자 종류, 글 상자, 직접 고치는 영역). 시험에서는 이 모양의 객체를 준다 */
export function isTextTarget(target: unknown): boolean {
  const el = target as { tagName?: string; type?: string; isContentEditable?: boolean } | null
  if (!el || typeof el !== 'object') return false
  if (el.isContentEditable === true) return true
  const tag = String(el.tagName ?? '').toUpperCase()
  if (tag === 'TEXTAREA') return true
  // 체크, 라디오, 단추 같은 입력은 글을 쓰는 칸이 아니다
  return tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(String(el.type ?? 'text').toLowerCase())
}

/** 동작 가운데 값 없이 알리는 것들(글쇠 표에 오를 수 있는 것) */
type PlainAction = Exclude<ActionId, 'editor.open'>

/** 모달 창(확인창, 찾기 창)이 떠 있는가. 그동안은 글자 크기 말고는 듣지 않는다(확인창 위에 찾기 창이 또 열리지 않게) */
function modalOpen(): boolean {
  return document.querySelector('dialog[open]') !== null
}

/**
 * 앱이 한 번 부른다. window의 keydown(글쇠 표)과 mouseup(마우스 옆 단추 3·4)을 듣고 동작을 알린다.
 * 듣는 곳이 있어 처리했을 때만 브라우저의 기본 동작(예: Alt+←의 뒤로 가기)을 막는다. 꾹 눌러 반복되는 글쇠는 한 번만 센다.
 */
export function useGlobalKeys(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const binding = matchKey(event, isTextTarget(event.target))
      if (!binding) return
      if (modalOpen() && !binding.action.startsWith('zoom.')) return
      if (event.repeat) {
        event.preventDefault()
        return
      }
      if (runAction(binding.action as PlainAction)) event.preventDefault()
    }
    const onMouseUp = (event: MouseEvent): void => {
      const action = POINTER_MAP[event.button]
      if (!action || modalOpen()) return
      // 옆 단추는 초점이 글 칸에 있어도 화면을 바꾼다. 칸이 화면과 함께 지워지면 그 뒤의 blur는 React가 이미 떼어 낸 뒤라
      // 칸의 끝맺음(범위 밖 값을 끝값으로 맞춤)이 돌지 않아, 치는 중이던 앞자리 값('25'를 치다 남은 '2')이 고친 값으로 남는다.
      // 그래서 화면을 바꾸기 전에 글 칸을 먼저 놓아 끝맺음이 지금 돌게 한다(시나리오 E keys-side-button-settles)
      const active = document.activeElement
      if (active instanceof HTMLElement && isTextTarget(active)) active.blur()
      if (runAction(action as PlainAction)) event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [])
}
