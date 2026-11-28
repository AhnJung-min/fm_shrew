import { useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react'
import { closeTip } from './TooltipLayer'
import '@/styles/float.css'

/** 초점을 받을 수 있는 요소(창 안에서 Tab을 가둘 때와 처음 초점을 줄 때 쓴다) */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusablesIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.getClientRects().length > 0)
}

/**
 * 모달 창(<dialog>.showModal): 뒤가 눌리지 않고, Esc나 바깥(어두운 뒤)을 누르면 닫히고(onClose), 초점이 창 안에 갇히고,
 * 닫으면 연 요소로 초점이 돌아간다. 열릴 때 떠 있던 풍선은 닫는다. React의 StrictMode가 효과를 두 번 돌려도 두 번 열지 않는다.
 * onClose는 창이 닫히려 할 때 부른다. 닫는 것은 부모가 open을 거짓으로 바꾸어서 한다.
 * initialFocus: 'first'는 처음 초점을 받을 곳(data-dialog-first 또는 autofocus, 없으면 첫 초점 요소), 'cancel'은 data-dialog-cancel이 붙은 단추.
 * label은 낭독이 읽는 창 이름이고, title은 눈에 보이는 제목이다.
 */
export function Dialog(props: {
  open: boolean
  label: string
  title?: ReactNode
  onClose(): void
  children: ReactNode
  size?: 's' | 'm' | 'l'
  initialFocus?: 'first' | 'cancel'
  className?: string
}) {
  const { open, label, title, onClose, children, size = 'm', initialFocus = 'first', className } = props
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  // 이벤트 처리기가 가장 새 값을 읽게 한다(그린 뒤에 갱신한다)
  const latest = useRef({ open, onClose })
  useLayoutEffect(() => {
    latest.current = { open, onClose }
  })

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || !open) return
    // 열기 전에 초점이 있던 요소(닫을 때 돌려준다)
    const opener = document.activeElement
    if (!dialog.open) {
      closeTip()
      dialog.showModal()
      const focusables = focusablesIn(dialog)
      const wanted =
        initialFocus === 'cancel'
          ? dialog.querySelector<HTMLElement>('[data-dialog-cancel]')
          : (dialog.querySelector<HTMLElement>('[data-dialog-first], [autofocus]') ?? focusables[0])
      wanted?.focus()
    }
    // 부모가 open을 거짓으로 바꾸거나 창이 사라지면, 그리고 StrictMode가 효과를 다시 돌리면(그때는 곧 다시 열린다) 닫고 연 요소로 돌아간다
    return () => {
      if (dialog.open) dialog.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [open, initialFocus])

  // Tab이 창 밖(브라우저 상단이나 뒤 문서)으로 나가지 않게 처음과 끝을 이어 준다
  const trap = (event: KeyboardEvent<HTMLDialogElement>): void => {
    if (event.key !== 'Tab') return
    const dialog = ref.current
    if (!dialog) return
    const focusables = focusablesIn(dialog)
    if (focusables.length === 0) {
      event.preventDefault()
      return
    }
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const here = document.activeElement
    if (event.shiftKey && (here === first || !dialog.contains(here))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (here === last || !dialog.contains(here))) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label={label}
      aria-labelledby={title ? titleId : undefined}
      className={['float-dialog', `float-dialog-${size}`, className].filter(Boolean).join(' ')}
      // Esc: 브라우저가 닫기 전에 부모에게 묻는다(부모가 open을 거짓으로 바꿔야 닫힌다)
      onCancel={(event) => {
        event.preventDefault()
        latest.current.onClose()
      }}
      // Esc를 연달아 누르면 브라우저가 cancel 없이 닫기도 한다: 부모가 아직 열려 있다고 보면 알린다.
      // 이 효과가 스스로 닫은 뒤 다시 연 경우(StrictMode)에는 close 사건이 늦게 오므로, 지금 열려 있으면 무시한다
      onClose={() => {
        if (latest.current.open && !ref.current?.open) latest.current.onClose()
      }}
      // 어두운 뒤를 누르면(창 요소 자신이 눌린다) 닫기를 청한다
      onClick={(event) => {
        if (event.target === ref.current) latest.current.onClose()
      }}
      onKeyDown={trap}
    >
      <div className="float-dialog-panel">
        {title && (
          <h2 id={titleId} className="float-dialog-title">
            {title}
          </h2>
        )}
        {children}
      </div>
    </dialog>
  )
}

/** 창 안의 글 한 단락 */
export function DialogText(props: { children: ReactNode }) {
  return <p className="float-dialog-text">{props.children}</p>
}

// ---------- 확인창(window.confirm 대신) ----------

export interface ConfirmOptions {
  /** 한 줄 제목 */
  title: string
  /** 본문. 글이면 줄마다 한 단락으로 그린다 */
  body?: ReactNode
  /** 확인 단추의 이름: 누르면 일어날 일('사본 지우기', '되돌리기') */
  confirm: string
  /** 취소 단추의 이름. 없으면 '취소' */
  cancel?: string
  /** 되돌릴 수 없거나 지우는 일이면 참: 처음 초점이 취소 단추라서 Enter를 눌러도 지워지지 않는다 */
  danger?: boolean
}

interface Pending {
  id: number
  options: ConfirmOptions
  resolve(ok: boolean): void
}

let queue: readonly Pending[] = []
let nextId = 0
let hosts = 0
const listeners = new Set<() => void>()
const emit = (): void => listeners.forEach((listener) => listener())
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const snapshot = (): readonly Pending[] => queue

/**
 * window.confirm 대신 쓰는 확인창. 눌린 결과(확인 true, 취소·Esc·바깥 누르기 false)로 풀리는 약속을 돌려준다.
 * 여러 개를 연달아 부르면 하나씩 차례로 띄운다. 확인창을 받는 곳(ConfirmHost)이 없으면 아무 일도 하지 않은 것으로 false를 준다.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  if (hosts === 0) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    queue = [...queue, { id: ++nextId, options, resolve }]
    emit()
  })
}

function answer(ok: boolean): void {
  const [head, ...rest] = queue
  if (!head) return
  queue = rest
  emit()
  head.resolve(ok)
}

/** 맨 위 층에 확인창 하나를 띄우는 자리(FloatingRoot가 그린다) */
export function ConfirmHost() {
  const items = useSyncExternalStore(subscribe, snapshot)
  useEffect(() => {
    hosts++
    return () => {
      hosts--
      // 받는 곳이 사라지면 기다리던 확인창은 취소로 끝낸다
      if (hosts === 0) while (queue.length > 0) answer(false)
    }
  }, [])

  const head = items[0]
  if (!head) return null
  const { options } = head
  const { title, body, confirm, cancel = '취소', danger = false } = options
  return (
    <Dialog key={head.id} open label={title} title={title} size="s" initialFocus={danger ? 'cancel' : 'first'} onClose={() => answer(false)}>
      {typeof body === 'string'
        ? body
            .split('\n')
            .filter(Boolean)
            .map((line, index) => <DialogText key={index}>{line}</DialogText>)
        : body}
      <div className="float-dialog-actions">
        {/* 위험한 일은 취소가 으뜸 단추(처음 초점)이고, 지우는 단추는 테두리 단추다. 그 밖에는 확인이 으뜸 단추이고 처음 초점을 받는다 */}
        <button type="button" className={danger ? 'btn primary' : 'btn'} data-dialog-cancel onClick={() => answer(false)}>
          {cancel}
        </button>
        <button type="button" className={danger ? 'btn danger' : 'btn primary'} data-dialog-first={danger ? undefined : ''} onClick={() => answer(true)}>
          {confirm}
        </button>
      </div>
    </Dialog>
  )
}
