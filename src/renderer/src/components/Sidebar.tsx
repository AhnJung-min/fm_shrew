import { ClubLogo } from '@/components/ClubLogo'
import { ConnectionButton } from '@/components/shell/ConnectionButton'
import { SearchField } from '@/components/shell/SearchField'
import { Tag } from '@/components/ui/Tag'
import { Archive, LayoutDashboard, PanelLeftClose, PanelLeftOpen, PencilRuler, Scale, Settings as SettingsIcon, UserSearch, Users, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { APP_NAME } from '@shared/appInfo'
import type { LinkStatus } from '@shared/game'
import { onAction } from '@/lib/actions'
import { useEditorState } from '@/lib/editorStore'
import { KEYMAP } from '@/lib/keymap'
import { readPref, writePref } from '@/lib/localPref'
import type { Route } from '@/lib/nav'
import { sceneParam } from '@/lib/preview'

/** 화면 id의 타입은 lib/nav.ts가 정한다. 옛 import가 그대로 돌도록 여기서도 다시 내보낸다 */
export type { Route } from '@/lib/nav'

interface MenuEntry {
  id: Route
  label: string
  /** 이 화면에서 하는 일(메뉴 이름 풍선에 보인다. 메뉴 아래에 한 줄로 두지 않는다) */
  hint: string
  icon: LucideIcon
}

/**
 * 메뉴 세 묶음(묶음 이름은 적지 않고 구분선만 둔다): 판단(대시보드·스쿼드·영입 후보) / 도구(선수 비교·에디터·백업) / 설정.
 * '시작'은 메뉴에 없다. 연결 화면은 아래의 연결 단추가 연다(id는 'home' 그대로).
 */
const GROUPS: MenuEntry[][] = [
  [
    { id: 'dashboard', label: '대시보드', hint: '구단 현황과 할 일', icon: LayoutDashboard },
    { id: 'squad', label: '스쿼드', hint: '내 팀 선수 능력치와 뎁스', icon: Users },
    { id: 'targets', label: '영입 후보', hint: '모든 구단에서 선수 찾기', icon: UserSearch }
  ],
  [
    { id: 'compare', label: '선수 비교', hint: '최대 3명 나란히 보기', icon: Scale },
    { id: 'editor', label: '에디터', hint: '능력치를 고쳐 게임에 넣기', icon: PencilRuler },
    { id: 'backups', label: '백업', hint: '세이브 사본과 되돌리기', icon: Archive }
  ],
  [{ id: 'settings', label: '설정', hint: '화면 색과 글자 크기, AI 키, 역할 가중치', icon: SettingsIcon }]
]

/**
 * 로고: 전술판의 한 수. 선수(O)에서 출발한 패스(노란 화살표)가 공격수(X)에게 닿는다.
 * 분필 선만 쓰고 패스 화살표만 노랑이다. 구단이나 FM의 상표를 쓰지 않는다. 24px 이상에서 쓴다.
 */
export function BrandMark(props: { size?: number }) {
  const size = props.size ?? 32
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="none" aria-hidden="true">
      <rect width="256" height="256" rx="56" fill="var(--raised)" />
      <g transform="translate(37 34) scale(0.72)" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="currentColor" strokeWidth="26">
          <circle cx="58" cy="198" r="30" />
          <path d="M172 32L224 84M224 32L172 84" />
        </g>
        <path d="M97 160Q138 154 144 132" stroke="var(--gold)" strokeWidth="22" />
        <path d="M154 102L128 130L160 140Z" fill="var(--gold)" stroke="var(--gold)" strokeWidth="5" />
      </g>
    </svg>
  )
}

/** 사이드바가 저절로 접히는 창 너비(CSS 픽셀). 이 너비 이하에서는 아이콘만 보이는 56px 폭이다 */
const NARROW_QUERY = '(max-width: 900px)'

/** 지금 창이 좁아서 사이드바가 저절로 접혀야 하는가(창 크기와 글자 크기 배율에 따라 바뀐다) */
function useNarrow(): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const query = window.matchMedia(NARROW_QUERY)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return useSyncExternalStore(subscribe, () => window.matchMedia(NARROW_QUERY).matches)
}

const COLLAPSED_KEY = 'fmb.sidebar.collapsed'
const parseCollapsed = (raw: string): boolean | undefined => (raw === '1' ? true : raw === '0' ? false : undefined)

/** 글쇠 표에서 읽은 접기 글쇠의 모양('Ctrl+B') */
const TOGGLE_KEYS = KEYMAP.find((binding) => binding.action === 'sidebar.toggle')?.keys ?? 'Ctrl+B'

/**
 * 접힘: 고른 것은 이 PC에 기억하고(fmb.sidebar.collapsed) 다시 켜도 그대로다. 미리보기 ?collapsed는 처음 한 번 접힌 채로 시작하게만 하고 기억하지 않는다
 * (사진을 찍을 때 다음 장면으로 새어 나가지 않게). 창이 좁으면(900px 이하) 고른 것과 상관없이 접힌다.
 */
function useCollapsed(): { collapsed: boolean; narrow: boolean; toggle(): void } {
  const narrow = useNarrow()
  const [chosen, setChosen] = useState<boolean>(() => sceneParam('collapsed') !== null || readPref(COLLAPSED_KEY, parseCollapsed, false))
  const latest = useRef({ chosen, narrow })
  latest.current = { chosen, narrow }
  const toggle = useCallback(() => {
    // 좁은 창에서는 눈에 보이는 바뀜이 없으니 기억한 것도 건드리지 않는다
    if (latest.current.narrow) return
    const next = !latest.current.chosen
    latest.current.chosen = next
    writePref(COLLAPSED_KEY, next ? '1' : '0')
    setChosen(next)
  }, [])
  // Ctrl+B와 단추가 같은 동작이다
  useEffect(() => onAction('sidebar.toggle', toggle), [toggle])
  return { collapsed: chosen || narrow, narrow, toggle }
}

export function Sidebar(props: { route: Route; onNavigate: (route: Route) => void; link: LinkStatus }) {
  const { route, onNavigate, link } = props
  const { data } = link
  const { collapsed, narrow, toggle } = useCollapsed()
  /** 에디터에서 고쳐 두고 아직 게임에 넣지 않은 선수 수 */
  const edited = useEditorState().pending.size
  const toggleName = collapsed ? '메뉴 펴기' : '메뉴 접기'

  return (
    <aside className={collapsed ? 'sidebar collapsed' : 'sidebar'}>
      <div className="brand">
        <BrandMark size={34} />
        <span className="brand-name">{APP_NAME}</span>
        {!narrow && (
          <button type="button" className="sidebar-toggle" aria-label={toggleName} aria-expanded={!collapsed} data-tip={`${toggleName} (${TOGGLE_KEYS})`} data-tip-side="right" onClick={toggle}>
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
          </button>
        )}
      </div>
      {data.club && (
        <div className={collapsed ? 'sidebar-club sidebar-club-mini' : 'sidebar-club'} data-tip={collapsed ? data.club : '적용한 세이브의 내 구단'} data-tip-side="right">
          <ClubLogo uid={data.clubUid} size={28} />
          {!collapsed && <span>{data.club}</span>}
        </div>
      )}
      <SearchField collapsed={collapsed} />

      <nav className="nav" aria-label="화면">
        {GROUPS.map((group, index) => (
          <div key={group[0].id} className="nav-group">
            {index > 0 && <div className="nav-divider" role="separator" />}
            {group.map((entry) => {
              const Icon = entry.icon
              const marked = entry.id === 'editor' && edited > 0
              // 화면 낭독이 읽는 이름: 글자가 숨는 접힌 모양에서도, 에디터의 '고침 N' 표지가 이름에서 빠지지 않는다
              const name = marked ? `${entry.label}, 고침 ${edited}명, 게임에 아직 넣지 않음` : entry.label
              return (
                <button
                  key={entry.id}
                  type="button"
                  className="nav-item"
                  data-route={entry.id}
                  aria-current={entry.id === route ? 'page' : undefined}
                  aria-label={name}
                  data-tip={`${entry.label}: ${entry.hint}`}
                  data-tip-side="right"
                  onClick={() => onNavigate(entry.id)}
                >
                  <Icon size={19} aria-hidden="true" />
                  <span className="nav-label">{entry.label}</span>
                  {marked && (
                    <Tag tone="edited" className="nav-mark" tip={`게임에 아직 넣지 않은 고친 선수 ${edited}명`}>
                      <span className="nav-mark-text">고침 {edited}</span>
                    </Tag>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      <ConnectionButton link={link} collapsed={collapsed} current={route === 'home'} onOpen={() => onNavigate('home')} />
    </aside>
  )
}
