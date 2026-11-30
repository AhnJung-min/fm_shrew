import { ArrowDown, ArrowUp } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { FIELDS, GROUP_LABEL } from '@shared/fields'
import { isGoalkeeper } from '@shared/playerView'
import { parsePositions } from '@shared/positions'
import type { ColumnInfo, Density, PlayerRow } from '@shared/types'
import { NameCell } from '@/components/table/NameCell'
import { attrBand, attrText, attrTitle, plainText, UNKNOWN_SHORT, UNKNOWN_WORD } from '@/lib/format'
import { sceneParam } from '@/lib/preview'
import { gridMove } from '@/lib/table/gridKeys'
import { pinLayout } from '@/lib/table/pinLayout'
import { anchorOf, restoreTop, sameColumns, tableMemory, topFor, type TableId } from '@/lib/table/tableState'
import '@/styles/ui.css'

export type { TableId }

export interface SortState {
  header: string
  dir: 'asc' | 'desc'
}

export interface PlayerTableProps {
  /** 표를 가르는 이름. 같은 이름의 표는 화면을 옮겼다 와도 보던 자리를 되살린다 */
  id: TableId
  /** 낭독 이름('영입 후보 표') */
  label: string
  columns: ColumnInfo[]
  /** row.idx는 선수 고유 번호다(이름은 바꾸지 않는다) */
  rows: PlayerRow[]
  density: Density
  /** 이름 다음에 고정할 대표 점수 열(header). 표가 좁으면 고정을 풀고 이름만 고정한다 */
  pin?: { score?: string }
  sort: SortState | null
  onSort: (sort: SortState | null) => void
  /** 사용자가 정렬이나 조건을 바꿨을 때만 바뀌는 열쇠. 바뀌면 맨 위로 간다 */
  resetKey: string
  /** 선수 정보 창이 열려 있는 선수(열린 줄) */
  openUid: number | null
  /** 줄을 누르거나 지금 줄에서 Enter */
  onOpen: (uid: number) => void
  /** 열린 줄을 다시 누르거나 Esc */
  onClose: () => void
  /** 화살표로 지금 줄을 옮겼다(창이 열려 있으면 그 줄로 따라 바꾸는 것은 부르는 쪽 몫) */
  onCursor?: (uid: number) => void
  /** 칸을 직접 그리고 싶을 때(점수 칸, 엠블럼 등). null이나 undefined를 돌려주면 기본 모양으로 그린다 */
  renderCell?: (col: ColumnInfo, row: PlayerRow) => ReactNode | null | undefined
}

const ROW_HEIGHT: Record<Density, number> = { compact: 36, comfortable: 44 }
const OVERSCAN = 10
/** 붙은 머리글의 높이(묶음 띠 28 + 열 이름 38). 재 보기 전의 값이다 */
const HEAD_HEIGHT = 66
/** 폭이 이만큼보다 좁은 칸에는 '정보 없음' 대신 줄임말을 쓴다 */
const NARROW_CELL = 88
/** 미리보기 장면 ?scene=scroll-right로 미는 거리 */
const SCENE_SCROLL = 600

/** 금액이 든 열(몸값, 주급) */
const MONEY_FIELDS: ReadonlySet<string> = new Set(['value', 'wage'])

/** 골키퍼 능력치 열(필드 선수에게는 해당 없는 칸이라 비운다) */
const KEEPER_FIELDS: ReadonlySet<string> = new Set(FIELDS.filter((field) => field.isAttr && field.group === 'goalkeeping').map((field) => field.id))

function columnWidth(col: ColumnInfo, rows: PlayerRow[]): number {
  if (col.width) return col.width
  if (col.isAttr) return 48
  // 글자 수로 어림한다. 한글은 영문보다 넓다.
  const sample = rows.slice(0, 40).map((row) => row.cells[col.header]?.raw ?? '')
  const longest = Math.max(col.short.length * 1.6, ...sample.map(textUnits))
  return Math.round(Math.min(190, Math.max(col.numeric ? 58 : 72, longest * 7.4 + 22)))
}

function textUnits(text: string): number {
  let units = 0
  for (const ch of text) units += ch.charCodeAt(0) > 0x2e7f ? 1.75 : 1
  return units
}

/** 글자가 칸 폭(안쪽 여백 20px을 뺀)보다 길 것 같은가. 그럴 때만 온 글자를 풍선으로 보인다 */
function mayBeCut(text: string, width: number): boolean {
  return textUnits(text) * 7.4 > width - 20
}

export function sortRows(rows: PlayerRow[], sort: SortState | null): PlayerRow[] {
  if (!sort) return rows
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = a.cells[sort.header]
    const y = b.cells[sort.header]
    const xn = x?.num ?? null
    const yn = y?.num ?? null
    // 값이 없는 선수는 정렬 방향과 무관하게 맨 아래에 둔다
    if (xn === null && yn === null) return sign * (x?.raw ?? '').localeCompare(y?.raw ?? '', 'ko')
    if (xn === null) return 1
    if (yn === null) return -1
    return sign * (xn - yn)
  })
}

/** 미리보기 장면 ?scene=scroll-right는 처음 그린 표 하나만 오른쪽으로 민다 */
let sceneScrollDone = false

/**
 * 화면을 떠날 때 초점이 표 틀에 있었던 표. 뒤로·앞으로(Alt+←, Alt+→)로 화면을 옮기면 표 틀이 사라져 초점이 문서 몸통으로 떨어지는데,
 * 돌아오면 표 틀에 초점을 돌려준다(보던 줄이 되살아나고 ↓와 Enter가 바로 듣는다. 사이드바에서 누르며 옮긴 경우는 초점이 이미 사이드바에 있어 건드리지 않는다).
 */
const refocusOnReturn = new Set<TableId>()

/**
 * 선수 표(스쿼드, 영입 후보 공용). 이름과 대표 점수 두 칸을 앞에 고정하고(표 폭의 45%까지, 넘으면 이름 200 → 150 → 이름만),
 * 줄은 선수 고유 번호로 가리킨다. 보던 자리(맨 위 줄의 선수, 가로 위치, 지금 줄)는 표 밖 작은 저장소가 기억해
 * 게임에서 값을 다시 받아도, 화면을 옮겼다 와도 그대로다.
 * 키보드: Tab은 표 틀 한 곳에 한 번 멈추고, ↑↓ 한 줄, PageUp/PageDown 한 화면, Home/End, Enter 열기, Esc 닫기(role="grid"는 쓰지 않는다).
 * 보이는 줄만 그린다(가상 그리기). 브라우저의 스크롤 위치 보정(overflow-anchor)은 끈다.
 */
export function PlayerTable(props: PlayerTableProps) {
  const { id, label, columns, rows, density, pin, sort, onSort, resetKey, openUid, onOpen, onClose, onCursor, renderCell } = props
  const scroller = useRef<HTMLDivElement>(null)
  const thead = useRef<HTMLTableSectionElement>(null)
  const rowHeight = ROW_HEIGHT[density]
  const uids = useMemo(() => rows.map((row) => row.idx), [rows])
  const indexOfUid = useMemo(() => new Map(uids.map((uid, index) => [uid, index])), [uids])

  // 처음 그릴 때 기억해 둔 자리에서 시작한다(정렬이나 조건이 바뀌었으면 맨 위)
  const [scrollTop, setScrollTop] = useState(() => restoreTop(tableMemory.get(id), resetKey, rowHeight, uids, 0))
  const [view, setView] = useState({ width: 1000, height: 600, head: HEAD_HEIGHT })
  const [cursor, setCursor] = useState<number | null>(() => (tableMemory.get(id).resetKey === resetKey ? tableMemory.get(id).cursor : null))
  /** 키보드로 다루는 중인가(마우스를 누르면 꺼진다). 지금 줄의 링은 키보드로 다루는 동안 표에 초점이 있을 때만 보인다 */
  const [keys, setKeys] = useState(false)
  const [focused, setFocused] = useState(false)
  const [announce, setAnnounce] = useState('')

  // 화면을 떠날 때 초점이 표 틀 안에 있었는지 적어 둔다(떠나면 표 틀이 사라진다)
  useLayoutEffect(
    () => () => {
      const el = scroller.current
      if (el && el.contains(document.activeElement)) refocusOnReturn.add(id)
      else refocusOnReturn.delete(id)
    },
    [id]
  )

  // 이름 열을 맨 앞에, 그 다음에 대표 점수 열을 고정한다
  const { ordered, scoreCol } = useMemo(() => {
    const nameCol = columns.find((col) => col.field === 'name') ?? columns[0]
    if (!nameCol) return { ordered: [] as ColumnInfo[], scoreCol: null }
    const score = pin?.score ? (columns.find((col) => col.header === pin.score && col !== nameCol) ?? null) : null
    return { ordered: [nameCol, ...(score ? [score] : []), ...columns.filter((col) => col !== nameCol && col !== score)], scoreCol: score }
  }, [columns, pin?.score])

  const scoreWidth = scoreCol ? columnWidth(scoreCol, rows) : null
  const { nameWidth, pinScore } = pinLayout(view.width, scoreWidth)
  const pinCount = pinScore && scoreCol ? 2 : 1
  const widths = useMemo(() => ordered.map((col, i) => (i === 0 ? nameWidth : columnWidth(col, rows))), [ordered, rows, nameWidth])
  const totalWidth = widths.reduce((sum, w) => sum + w, 0)
  /** 고정한 칸들의 폭(묶음 이름이 따라와 붙을 자리) */
  const pinWidth = widths.slice(0, pinCount).reduce((sum, w) => sum + w, 0)

  // 머리 위 묶음 띠(정보/기술/정신/신체…): 같은 묶음이 이어지는 구간을 합친다. 맨 앞 띠는 고정 칸 위다
  const bands = useMemo(() => {
    const spans: Array<{ label: string; span: number }> = [{ label: '', span: pinCount }]
    for (let i = pinCount; i < ordered.length; i++) {
      const name = GROUP_LABEL[ordered[i].group]
      const last = spans[spans.length - 1]
      if (spans.length > 1 && last.label === name) last.span++
      else spans.push({ label: name, span: 1 })
    }
    return spans
  }, [ordered, pinCount])

  const groupStart = (i: number): boolean => i > pinCount && ordered[i].group !== ordered[i - 1].group

  /** 줄의 선수가 골키퍼인가. 모르면 null(모르면 비우지 않는다) */
  const positionHeader = columns.find((col) => col.field === 'position')?.header
  const keeperOf = (row: PlayerRow): boolean | null => {
    if (row.ratings && row.ratings.length > 0) return isGoalkeeper(row.ratings)
    const position = positionHeader ? (row.cells[positionHeader]?.raw ?? '') : ''
    return position === '' ? null : parsePositions(position).includes('GK')
  }

  // 표가 보이는 크기를 재서 그린다(줄 수, 고정 칸의 폭). 서랍이 붙고 떨어져 폭이 바뀌면 고정 칸을 다시 정한다
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = (): void => {
      const next = { width: el.clientWidth, height: el.clientHeight, head: thead.current?.offsetHeight ?? HEAD_HEIGHT }
      setView((before) => (before.width === next.width && before.height === next.height && before.head === next.head ? before : next))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])

  // 처음 그릴 때: 기억한 자리로 되돌아간다(정렬이나 조건이 바뀌었으면 맨 위, 맨 왼쪽)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const memory = tableMemory.get(id)
    if (memory.resetKey !== resetKey) {
      tableMemory.set(id, { anchor: null, left: 0, cursor: null, resetKey })
      el.scrollTo({ top: 0, left: 0 })
    } else {
      el.scrollTo({ top: restoreTop(memory, resetKey, rowHeight, uids, 0), left: memory.left })
    }
    // 초점이 표 틀에 있다가 화면을 떠났으면 돌아와서 표 틀에 초점을 돌려준다(초점이 아직 아무 곳에도 없을 때만: 다른 곳에 이미 초점이 있으면 건드리지 않는다)
    if (refocusOnReturn.delete(id)) {
      const active = document.activeElement
      if (!active || active === document.body || active.classList.contains('main')) el.focus({ preventScroll: true })
    }
    // 미리보기 장면: 처음 그린 표 하나를 오른쪽으로 밀어 둔다(사진용). 개발 판은 이 효과를 두 번 돌리므로 기억에도 적어 둔다
    if (!sceneScrollDone && sceneParam('scene') === 'scroll-right') {
      sceneScrollDone = true
      tableMemory.set(id, { left: SCENE_SCROLL })
      el.scrollLeft = SCENE_SCROLL
    }
    // 처음 그릴 때 한 번만(그 뒤의 바뀜은 아래 효과들이 맡는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 사용자가 정렬이나 조건을 바꿨으면 맨 위로(열쇠가 바뀐 때만)
  const lastKey = useRef(resetKey)
  useLayoutEffect(() => {
    if (lastKey.current === resetKey) return
    lastKey.current = resetKey
    scroller.current?.scrollTo({ top: 0 })
    setScrollTop(0)
    setCursor(null)
    tableMemory.set(id, { anchor: null, cursor: null, resetKey })
  }, [resetKey, id])

  // 줄의 순서가 바뀌었거나(게임에서 값을 다시 받음) 줄 높이가 바뀌었으면, 맨 위에 보이던 선수를 맨 위에 그대로 둔다
  const lastRows = useRef({ uids, rowHeight })
  useLayoutEffect(() => {
    const before = lastRows.current
    lastRows.current = { uids, rowHeight }
    const el = scroller.current
    if (!el || (before.uids === uids && before.rowHeight === rowHeight) || el.scrollTop <= 0) return
    const next = topFor(anchorOf(el.scrollTop, before.rowHeight, before.uids), rowHeight, uids, el.scrollTop)
    if (Math.abs(next - el.scrollTop) >= 1) {
      el.scrollTop = next
      setScrollTop(next)
    }
  }, [uids, rowHeight])

  // 보는 열이 달라졌으면(열 이름 목록이 다르면) 왼쪽 끝으로. 같은 열이 새 배열로 오는 것은 그대로 둔다
  const lastColumns = useRef(columns)
  useLayoutEffect(() => {
    const before = lastColumns.current
    lastColumns.current = columns
    if (before === columns || sameColumns(before, columns)) return
    scroller.current?.scrollTo({ left: 0 })
    tableMemory.set(id, { left: 0 })
  }, [columns, id])

  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN)
  const end = Math.min(rows.length, Math.ceil((scrollTop + view.height) / rowHeight) + OVERSCAN)
  const visible = rows.slice(start, end)
  /** 한 화면에 온전히 보이는 줄 수(PageUp·PageDown이 넘기는 줄 수) */
  const pageRows = Math.max(1, Math.floor((view.height - view.head) / rowHeight))
  const cursorIndex = cursor === null ? -1 : (indexOfUid.get(cursor) ?? -1)
  const ringShown = keys && focused

  const toggleSort = (col: ColumnInfo): void => {
    if (sort?.header !== col.header) {
      // 숫자는 큰 값부터, 글자는 가나다순부터 보는 것이 자연스럽다
      onSort({ header: col.header, dir: col.numeric ? 'desc' : 'asc' })
    } else if ((sort.dir === 'desc') === col.numeric) {
      onSort({ header: col.header, dir: col.numeric ? 'asc' : 'desc' })
    } else {
      onSort(null)
    }
  }

  /** 줄 하나를 붙은 머리글과 가로 스크롤 막대에 가리지 않게 보이는 자리로 민다 */
  const reveal = (index: number): void => {
    const el = scroller.current
    if (!el) return
    const lowest = view.head + (index + 1) * rowHeight - el.clientHeight
    const highest = index * rowHeight
    const next = Math.max(0, Math.min(highest, Math.max(lowest, el.scrollTop)))
    if (next !== el.scrollTop) el.scrollTop = next
    // 표 틀이 바깥 스크롤(영입 후보의 .targets-scroll) 안에서 창 아래로 넘쳐 있으면 바깥도 밀어 표 틀 전체가 보이게 한다(지금 줄이 화면 밖 띠에 머물지 않게)
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const moveCursor = (index: number, notify: boolean): void => {
    const uid = uids[index]
    if (uid === undefined) return
    setCursor(uid)
    tableMemory.set(id, { cursor: uid })
    reveal(index)
    if (notify && uid !== cursor) onCursor?.(uid)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return
    const move = gridMove(cursorIndex < 0 ? null : cursorIndex, event.key, rows.length, pageRows)
    if (!move) return
    if (move.close) {
      // 닫을 창이 없으면 Esc는 다른 곳이 쓰게 둔다
      if (openUid === null) return
      event.preventDefault()
      onClose()
      return
    }
    event.preventDefault()
    setKeys(true)
    if (move.cursor !== null) moveCursor(move.cursor, true)
    if (move.open && move.cursor !== null) onOpen(uids[move.cursor])
  }

  /** 키보드로 처음 닿았을 때: 지금 줄이 보이는 곳에 있으면 그대로, 아니면 맨 위에 보이는 줄에서 시작한다 */
  const settleCursor = (): void => {
    const el = scroller.current
    if (!el || rows.length === 0) return
    const first = Math.min(rows.length - 1, Math.max(0, Math.ceil(el.scrollTop / rowHeight)))
    const last = Math.floor((el.scrollTop + el.clientHeight - view.head) / rowHeight) - 1
    if (cursorIndex >= first && cursorIndex <= last) return
    moveCursor(first, false)
  }

  // 줄을 옮기면 숨은 알림 칸이 '이름, 82점, 강력 추천'을 읽는다(키보드로 다루는 동안만)
  useEffect(() => {
    if (!keys || !focused || cursorIndex < 0) return
    const tr = scroller.current?.querySelector(`tr[data-uid="${cursor}"]`)
    if (!tr) return
    const score = tr.querySelector('.score-cell-value')?.textContent?.trim()
    const word = tr.querySelector('.score-cell .ui-tag, .score-cell-word')?.textContent?.trim()
    setAnnounce([rows[cursorIndex].name, score && score !== '–' ? `${score}점` : '', word ?? ''].filter(Boolean).join(', '))
  }, [keys, focused, cursor, cursorIndex, rows, start, end])

  const clickRow = (uid: number): void => {
    setCursor(uid)
    tableMemory.set(id, { cursor: uid })
    if (uid === openUid) onClose()
    else onOpen(uid)
  }

  /** 이름도 점수 칸도 아닌 보통 칸 */
  const bodyCell = (col: ColumnInfo, i: number, row: PlayerRow, keeper: boolean | null): ReactNode => {
    const cell = row.cells[col.header]
    const edge = groupStart(i) ? 'group-start' : ''
    const pinned = i < pinCount
    const stickyClass = pinned ? `sticky-col pin-score${i === pinCount - 1 ? ' sticky-end' : ''}` : ''
    const narrow = widths[i] < NARROW_CELL
    if (col.isAttr) {
      // 골키퍼 능력치는 필드 선수에게는 해당 없는 칸이라 비운다
      if (col.field && KEEPER_FIELDS.has(col.field) && keeper === false) return <td key={col.header} className={`center ${edge}`} />
      const empty = !cell || cell.raw === ''
      return (
        <td key={col.header} className={`center ${edge}`} data-tip={empty || cell?.range ? attrTitle(col.label, cell) : undefined}>
          <span className={`attr-chip ${attrBand(cell?.num ?? null)} ${cell?.range ? 'ranged' : ''}`}>{attrText(cell, UNKNOWN_SHORT)}</span>
        </td>
      )
    }
    const custom = renderCell?.(col, row)
    const empty = !custom && (!cell || cell.raw === '')
    // 점수 칸은 숫자가 늘 칸의 같은 자리에서 시작하고 낱말이 뒤를 따른다(낱말 길이가 달라도 숫자가 한 줄로 선다)
    // 숫자 칸은 폭 같은 숫자(.num), 금액 칸은 단위가 줄바꿈 없이 붙는다(.money)
    const align = col === scoreCol ? 'score-col' : col.numeric ? `right num${MONEY_FIELDS.has(col.field ?? '') ? ' money' : ''}` : 'text'
    return (
      <td
        key={col.header}
        className={`${align} ${edge} ${stickyClass}`}
        data-tip={!custom && !empty && cell && mayBeCut(cell.raw, widths[i]) ? cell.raw : narrow && empty ? `${col.label}: ${UNKNOWN_WORD}` : undefined}
      >
        {custom ?? (empty ? <span className="cell-empty">{narrow ? UNKNOWN_SHORT : UNKNOWN_WORD}</span> : plainText(cell))}
      </td>
    )
  }

  return (
    <>
      <div
        className="table-scroll"
        ref={scroller}
        role="group"
        aria-label={label}
        tabIndex={0}
        data-keys={ringShown ? 'on' : undefined}
        onScroll={(event) => {
          const el = event.currentTarget
          setScrollTop(el.scrollTop)
          tableMemory.set(id, { anchor: anchorOf(el.scrollTop, rowHeight, uids), left: el.scrollLeft })
        }}
        onKeyDown={onKeyDown}
        onPointerDown={() => setKeys(false)}
        onFocus={(event) => {
          setFocused(true)
          if (event.target === event.currentTarget && event.currentTarget.matches(':focus-visible')) {
            setKeys(true)
            settleCursor()
          }
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
        }}
      >
        <table className="ptable" style={{ width: totalWidth, '--pin-name': `${nameWidth}px`, '--pin-width': `${pinWidth}px` } as CSSProperties}>
          <colgroup>
            {widths.map((width, i) => (
              <col key={ordered[i].header} style={{ width }} />
            ))}
          </colgroup>
          <thead ref={thead}>
            <tr className="band">
              {bands.map((band, i) => (
                <th key={i} colSpan={band.span} className={i === 0 ? 'sticky-col sticky-end' : i > 1 ? 'group-start' : undefined}>
                  {band.label && <span className="band-label">{band.label}</span>}
                </th>
              ))}
            </tr>
            <tr className="heads">
              {ordered.map((col, i) => {
                const active = sort?.header === col.header
                // 이름 열은 값이 숫자처럼 보여도 왼쪽에 맞춘다. 점수 칸은 숫자가 왼쪽에서 시작하므로 머리도 왼쪽이다
                const isScore = col === scoreCol
                const right = col.numeric && i > 0 && !isScore
                const classes = [
                  i < pinCount ? 'sticky-col' : '',
                  i === pinCount - 1 ? 'sticky-end' : '',
                  i === 1 && pinCount === 2 ? 'pin-score' : '',
                  groupStart(i) ? 'group-start' : '',
                  isScore ? 'score-col' : '',
                  right ? 'right' : ''
                ]
                return (
                  <th
                    key={col.header}
                    className={classes.filter(Boolean).join(' ')}
                    data-tip={col.hint ?? col.label}
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    onClick={() => toggleSort(col)}
                  >
                    <span className={`th-inner ${right ? 'right' : ''}`}>
                      {col.short}
                      {active && (sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {start > 0 && (
              <tr aria-hidden="true">
                <td className="pad" colSpan={ordered.length} style={{ height: start * rowHeight }} />
              </tr>
            )}
            {visible.map((row, offset) => {
              const keeper = keeperOf(row)
              const index = start + offset
              return (
                <tr
                  key={row.idx}
                  data-uid={row.idx}
                  className={['row', index % 2 === 1 ? 'zebra' : '', row.idx === openUid ? 'selected' : '', ringShown && index === cursorIndex ? 'current' : ''].filter(Boolean).join(' ')}
                  onClick={() => clickRow(row.idx)}
                >
                  {ordered.map((col, i) => {
                    if (i === 0) {
                      return (
                        <td key={col.header} className={`sticky-col name${pinCount === 1 ? ' sticky-end' : ''}`}>
                          <NameCell name={row.name} />
                        </td>
                      )
                    }
                    return bodyCell(col, i, row, keeper)
                  })}
                </tr>
              )
            })}
            {end < rows.length && (
              <tr aria-hidden="true">
                <td className="pad" colSpan={ordered.length} style={{ height: (rows.length - end) * rowHeight }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="ui-sr" aria-live="polite" aria-atomic="true">
        {announce}
      </div>
    </>
  )
}
