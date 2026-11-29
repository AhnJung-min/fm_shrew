import { Search } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactElement } from 'react'
import type { EditorListItem } from '@shared/world'
import { api } from '@/api'
import { Dialog } from '@/components/float/Dialog'
import type { Route } from '@/components/Sidebar'
import { EmptyState } from '@/components/ui/EmptyState'
import { onAction, runAction } from '@/lib/actions'
import { listStep } from '@/lib/floating'
import { playerPanel, seedFromListItem, useRecentPlayers, type PlayerSeed } from '@/lib/playerPanel'
import { sceneParam } from '@/lib/preview'
import '@/styles/search.css'

/** 치고 나서 이만큼(밀리초) 기다렸다가 물어본다. 글자마다 물어보지 않고 마지막 글의 답만 쓴다 */
const SEARCH_DELAY = 120

/**
 * 마지막으로 받은 답. 치기 전(또는 글이 비면)은 idle이고 최근 선수를 보인다.
 * text는 그 답을 만든 글(앞뒤 공백을 뺀 것)이다. 지금 친 글과 다르면 아직 지금 글의 답이 오지 않은 것이다(0.12초를 기다리는 사이, 또는 답을 기다리는 사이).
 */
type Answer = { text: string } & ({ kind: 'idle' } | { kind: 'items'; items: EditorListItem[] } | { kind: 'nosave'; message: string } | { kind: 'error' })

/** 목록의 한 줄: 번호, 이름, 창이 먼저 그릴 값. item은 결과에서 온 줄(나이·포지션·소속·능력을 칸으로 나눠 적는다), 없으면 최근 선수(설명 한 줄) */
interface Row {
  uid: number
  name: string
  seed: PlayerSeed
  item?: EditorListItem
  meta?: string
}

/**
 * 선수 찾기 창: Ctrl+K와 사이드바 찾기 칸(동작 'search.open')으로 열린다. 선수만 찾는다.
 * 치는 대로 0.12초 기다려 에디터 목록과 같은 창구(api.editorList)에 묻고 마지막 글의 답만 쓴다. 이름은 띄어쓰기·악센트·대소문자를 가리지 않고
 * 한글은 초성으로도 찾으며, 숫자만 4자리 이상 치면 선수 고유 번호로 찾는다(맞추는 법은 src/shared/nameSearch.ts).
 * ↑↓로 고르고 Enter로 열면 지금 화면 위에 그 선수의 정보 창이 열린다(playerPanel.open, from 'search'). 치기 전에는 이번 실행에서 본 선수 다섯 명을 보인다.
 * 장면 열쇠 ?find=글(미리보기에서만): 그 글이 든 찾기 창으로 시작한다.
 */
export function SearchDialog(props: { route: Route }): ReactElement | null {
  const { route } = props
  const [start] = useState(() => sceneParam('find'))
  const [open, setOpen] = useState(start !== null)
  /** 열릴 때의 처음 글: 장면 열쇠의 글은 처음 한 번만이고, 다음부터는 빈 글로 연다 */
  const first = useRef(start ?? '')
  useEffect(
    () =>
      onAction('search.open', () => {
        first.current = ''
        setOpen(true)
      }),
    []
  )
  if (!open) return null
  return (
    <Dialog open label="선수 찾기" size="l" className="srch-dialog" onClose={() => setOpen(false)}>
      <SearchBody route={route} initial={first.current} onDone={() => setOpen(false)} />
    </Dialog>
  )
}

function SearchBody(props: { route: Route; initial: string; onDone(): void }) {
  const { route, initial, onDone } = props
  const [query, setQuery] = useState(initial)
  const [answer, setAnswer] = useState<Answer>({ kind: 'idle', text: '' })
  const [active, setActive] = useState(0)
  const recent = useRecentPlayers()
  const listId = useId()
  /** 물어볼 때마다 올라가는 번호: 늦게 온 앞 글의 답은 버린다 */
  const asked = useRef(0)
  /** 지금 글의 답이 오기 전에 Enter를 쳤다: 답이 오면 그 첫 줄을 연다(앞 글의 답에서 다른 선수를 열지 않는다) */
  const wantFirst = useRef(false)

  useEffect(() => {
    const mine = ++asked.current
    const text = query.trim()
    if (text === '') {
      setAnswer({ kind: 'idle', text: '' })
      return
    }
    const timer = setTimeout(() => {
      api
        .editorList(text)
        .then((result) => {
          if (mine === asked.current) setAnswer(result.ok ? { kind: 'items', items: result.items, text } : { kind: 'nosave', message: result.message ?? '', text })
        })
        .catch(() => {
          if (mine === asked.current) setAnswer({ kind: 'error', text })
        })
    }, SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [query])

  const rows: Row[] =
    answer.kind === 'items'
      ? answer.items.map((item) => ({ uid: item.uid, name: item.name, seed: seedFromListItem(item), item }))
      : answer.kind === 'idle'
        ? recent.map((each) => ({ uid: each.uid, name: each.name, seed: { name: each.name }, meta: each.meta }))
        : []

  /** 보이는 답이 지금 친 글의 답이 아니다(앞 글의 답이 남아 있다) */
  const waiting = answer.text !== query.trim()

  const pick = (row: Row | undefined): void => {
    if (!row) return
    playerPanel.open(route, { uid: row.uid, seed: row.seed, from: 'search' })
    onDone()
  }

  // 줄이 바뀌면(새 답) 맨 위 줄이 고른 줄이다. 답을 기다리며 친 Enter가 있으면 지금 글의 답이 왔을 때 그 첫 줄을 연다
  useEffect(() => {
    setActive(0)
    if (!wantFirst.current || waiting) return
    wantFirst.current = false
    pick(rows[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 새 답이 올 때만 본다(pick과 rows는 그 답에서 나온다)
  }, [answer])
  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, listId])

  const showRecent = answer.kind === 'idle' && rows.length > 0
  return (
    <div className="srch">
      <div className="srch-field">
        <Search size={18} aria-hidden="true" />
        <input
          className="srch-input"
          type="text"
          role="combobox"
          aria-label="선수 찾기"
          aria-expanded={rows.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={rows.length > 0 ? `${listId}-${active}` : undefined}
          placeholder="이름, 초성(예: ㅎㅈㅎ), 고유 번호로 찾기"
          autoComplete="off"
          spellCheck={false}
          data-dialog-first=""
          value={query}
          onChange={(event) => {
            // 글을 더 고치면 기다리던 Enter는 버린다(그 글의 답이 아니므로)
            wantFirst.current = false
            setQuery(event.target.value)
          }}
          onKeyDown={(event) => {
            // 한글을 조합하는 중의 글쇠(조합을 끝내는 Enter, 후보를 고르는 화살표)는 입력기의 것이다
            if (event.nativeEvent.isComposing || event.key === 'Process') return
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setActive(listStep({ open: true, active }, event.key, rows.length).active)
            } else if (event.key === 'Enter') {
              event.preventDefault()
              // 0.12초를 기다리는 사이에는 보이는 줄이 앞 글의 답이다. 그 줄을 열지 않고 지금 글의 답이 오면 그 첫 줄을 연다
              if (!waiting) pick(rows[active])
              else if (query.trim() !== '') wantFirst.current = true
            }
          }}
        />
      </div>

      <p className="ui-sr" role="status">
        {answer.kind === 'items' ? `${answer.items.length}명을 찾았습니다` : ''}
      </p>

      {answer.kind === 'nosave' && (
        <EmptyState
          reason="first"
          compact
          title="세이브를 먼저 적용해 주세요"
          body={answer.message || undefined}
          action={{
            label: '세이브 고르기',
            onClick: () => {
              onDone()
              runAction('connect.open')
            }
          }}
        />
      )}
      {answer.kind === 'error' && <EmptyState reason="problem" compact title="선수를 찾지 못했습니다" body="이름을 다시 치면 한 번 더 찾습니다." />}
      {answer.kind === 'items' && rows.length === 0 && <EmptyState reason="filtered" compact title="찾는 선수가 없습니다" body="이름 일부나 초성(예: ㅎㅈㅎ), 선수 고유 번호로 찾을 수 있습니다." />}
      {answer.kind === 'idle' && rows.length === 0 && <p className="srch-note">이름 일부나 초성(예: ㅎㅈㅎ), 선수 고유 번호를 치면 찾습니다. 이번 실행에서 본 선수가 여기에 나옵니다.</p>}

      {rows.length > 0 && (
        <>
          <p className="srch-head">{showRecent ? '최근에 본 선수' : `검색 결과 ${rows.length}명`}</p>
          {!showRecent && (
            <p className="srch-cols" aria-hidden="true">
              <span>이름</span>
              <span>나이</span>
              <span>포지션</span>
              <span>소속</span>
              <span>현재 / 잠재 능력</span>
            </p>
          )}
          <ul className="srch-list" id={listId} role="listbox" aria-label={showRecent ? '최근에 본 선수' : '찾은 선수'}>
            {rows.map((row, index) => (
              <li
                key={row.uid}
                id={`${listId}-${index}`}
                className="srch-row"
                role="option"
                aria-selected={index === active}
                data-active={index === active ? 'true' : undefined}
                data-uid={row.uid}
                onMouseMove={() => active !== index && setActive(index)}
                onClick={() => pick(row)}
              >
                <span className="srch-name">{row.name}</span>
                {row.item ? (
                  <>
                    <span className="srch-age num">{row.item.age === null ? '' : `${row.item.age}세`}</span>
                    <span className="srch-pos">{row.item.position}</span>
                    <span className="srch-club">{row.item.club}</span>
                    <span className="srch-ability num">
                      <b>{row.item.ca}</b> / {row.item.pa}
                    </span>
                  </>
                ) : (
                  <span className="srch-meta">{row.meta}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="srch-hint">↑↓로 고르고 Enter로 엽니다. Esc로 닫습니다.</p>
    </div>
  )
}
