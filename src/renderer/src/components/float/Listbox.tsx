import { Check } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type ToggleEvent } from 'react'
import { listStep, placeFloating } from '@/lib/floating'
import { hideLayer, isLayerOpen, prepareLayer, showLayer, supportsPopover } from './layer'
import '@/styles/float.css'

export interface ListOption<T extends string> {
  value: T
  label: string
  /** 이름 옆의 보충 글 */
  detail?: ReactNode
  /** 오른쪽 끝의 표지(Tag 같은 것) */
  tag?: ReactNode
  /** 고를 수 없는 칸(글쇠로 옮길 때 건너뛴다) */
  disabled?: boolean
}

/** 목록에서 listStep이 다루는 글쇠 */
const LIST_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '])

/** 첫 번째로 고를 수 있는 칸(없으면 -1) */
const firstEnabled = <T extends string>(options: readonly ListOption<T>[]): number => options.findIndex((option) => !option.disabled)

/**
 * 하나를 고르는 펼침 목록(맨 위 층 popover="auto": 바깥을 누르면 닫히고 Esc로 닫힌다). 누르는 단추의 모양은 button이 정한다.
 * 열면 목록에 초점이 가고(↑ ↓ Home End로 옮기고 Enter나 스페이스로 고른다), 닫으면 단추로 돌아간다. 고르지 못하는 칸(disabled)은 건너뛴다.
 * 단추를 다시 누르면 닫힌다(popovertarget이 알아서 한다: 바깥 누르기로 닫힌 뒤 같은 눌림이 다시 여는 일이 없다).
 * width는 목록의 최소 폭(px)이다. 없으면 단추 폭이다.
 */
export function Listbox<T extends string>(props: {
  label: string
  value: T
  options: readonly ListOption<T>[]
  onChange(value: T): void
  button: ReactNode
  width?: number
  className?: string
}) {
  const { label, value, options, onChange, button, width, className } = props
  const id = useId()
  const listRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const selected = options.findIndex((option) => option.value === value)

  useEffect(() => {
    if (listRef.current) prepareLayer(listRef.current)
  }, [])

  /** 열리거나 닫히면 우리 상태를 맞춘다. 열릴 때는 지금 고른 칸(없으면 첫 칸)을 가리킨다 */
  const syncOpen = (next: boolean): void => {
    setOpen(next)
    if (next) setActive(selected >= 0 && !options[selected].disabled ? selected : firstEnabled(options))
  }

  // 열렸으면 단추 아래(자리가 없으면 위)에 놓고 목록에 초점을 준다
  useLayoutEffect(() => {
    const list = listRef.current
    const trigger = triggerRef.current
    if (!open || !list || !trigger) return
    const anchor = trigger.getBoundingClientRect()
    list.style.minWidth = `${width ?? Math.round(anchor.width)}px`
    const place = placeFloating(
      { x: anchor.x, y: anchor.y, width: anchor.width, height: anchor.height },
      { width: list.offsetWidth, height: list.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      'bottom',
      4
    )
    // 단추의 왼쪽 끝에 맞추되 화면 밖으로 나가지 않게 한다(가운데 맞춤은 위아래로 붙는 말풍선의 것이다)
    const left = Math.min(Math.max(anchor.x, 8), Math.max(8, window.innerWidth - 8 - list.offsetWidth))
    list.style.left = `${Math.round(left)}px`
    list.style.top = `${place.y}px`
    list.focus({ preventScroll: true })
  }, [open, width])

  /** 닫고 단추로 돌아간다 */
  const close = (): void => {
    if (listRef.current) hideLayer(listRef.current)
    if (!supportsPopover()) setOpen(false)
    triggerRef.current?.focus()
  }

  const pick = (index: number): void => {
    const option = options[index]
    if (!option || option.disabled) return
    onChange(option.value)
    close()
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    // Esc는 브라우저가 닫는다(popover를 못 쓰는 브라우저만 직접). Tab은 닫고 초점이 다음으로 넘어가게 둔다
    if (event.key === 'Escape' && !supportsPopover()) {
      event.preventDefault()
      close()
      return
    }
    if (event.key === 'Tab') {
      if (listRef.current) hideLayer(listRef.current)
      if (!supportsPopover()) setOpen(false)
      return
    }
    if (!LIST_KEYS.has(event.key)) return
    event.preventDefault()
    const step = listStep({ open: true, active }, event.key, options.length)
    if (step.pick !== undefined) {
      pick(step.pick)
      return
    }
    // 고르지 못하는 칸은 건너뛴다(가던 방향으로. 그쪽에 고를 수 있는 칸이 없으면 그대로)
    const dir = event.key === 'ArrowUp' || event.key === 'End' ? -1 : 1
    let next = step.active
    while (next >= 0 && next < options.length && options[next].disabled) next += dir
    setActive(next >= 0 && next < options.length ? next : active)
  }

  /** 화살표로도 연다. Enter와 스페이스는 단추를 누른 것으로 쳐서 브라우저가 연다 */
  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    const list = listRef.current
    if (!list || isLayerOpen(list) || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
    event.preventDefault()
    showLayer(list)
    if (!supportsPopover()) syncOpen(true)
  }

  // popover를 쓸 수 없는 브라우저에서는 단추가 직접 열고 닫는다(바깥을 누르면 닫는 것도 직접)
  const onTriggerClick = (): void => {
    const list = listRef.current
    if (supportsPopover() || !list) return
    if (isLayerOpen(list)) {
      hideLayer(list)
      setOpen(false)
    } else {
      showLayer(list)
      syncOpen(true)
    }
  }
  useEffect(() => {
    if (supportsPopover() || !open) return
    const onDown = (event: PointerEvent): void => {
      const list = listRef.current
      const inside = (node: HTMLElement | null): boolean => node?.contains(event.target as Node) === true
      if (list && !inside(list) && !inside(triggerRef.current)) {
        hideLayer(list)
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [open])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={['btn', 'float-list-trigger', className].filter(Boolean).join(' ')}
        popoverTarget={id}
        popoverTargetAction="toggle"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={onTriggerClick}
        onKeyDown={onTriggerKeyDown}
      >
        {button}
      </button>
      <div
        ref={listRef}
        id={id}
        popover="auto"
        role="listbox"
        aria-label={label}
        tabIndex={-1}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        className="float-list"
        onToggle={(event: ToggleEvent<HTMLDivElement>) => syncOpen(event.newState === 'open')}
        onKeyDown={onListKeyDown}
      >
        {options.map((option, index) => (
          <div
            key={option.value}
            id={`${id}-${index}`}
            role="option"
            aria-selected={option.value === value}
            aria-disabled={option.disabled || undefined}
            data-active={index === active}
            className="float-opt"
            onPointerMove={() => {
              if (!option.disabled && active !== index) setActive(index)
            }}
            onClick={() => pick(index)}
          >
            <span className="float-opt-mark" aria-hidden="true">
              {option.value === value && <Check size={15} />}
            </span>
            <span className="float-opt-label">{option.label}</span>
            {option.detail !== undefined && <span className="float-opt-detail">{option.detail}</span>}
            {option.tag}
          </div>
        ))}
      </div>
    </>
  )
}
