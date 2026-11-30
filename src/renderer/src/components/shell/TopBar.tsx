import { ConnectionButton } from '@/components/shell/ConnectionButton'
import { SearchField } from '@/components/shell/SearchField'
import { Tag } from '@/components/ui/Tag'
import { Archive, LandPlot, LayoutDashboard, PencilRuler, Scale, Settings as SettingsIcon, UserSearch, Users, type LucideIcon } from 'lucide-react'
import { APP_NAME } from '@shared/appInfo'
import type { LinkStatus } from '@shared/game'
import { useEditorState } from '@/lib/editorStore'
import type { Route } from '@/lib/nav'

interface MenuEntry {
  id: Route
  label: string
  /** 이 화면에서 하는 일(메뉴 이름 풍선에 보인다) */
  hint: string
  icon: LucideIcon
}

/**
 * 위쪽 메뉴 줄의 탭. 판단(대시보드·전술판·스쿼드·영입 후보)과 도구(선수 비교·에디터·백업)를 한 줄에 둔다.
 * 설정은 줄 끝의 톱니 단추이고, 연결 화면은 줄 끝의 연결 단추가 연다(id는 'home' 그대로).
 */
const TABS: MenuEntry[] = [
  { id: 'dashboard', label: '대시보드', hint: '구단 현황과 할 일', icon: LayoutDashboard },
  { id: 'tactics', label: '전술판', hint: '자리마다 내 선수와 영입 후보', icon: LandPlot },
  { id: 'squad', label: '스쿼드', hint: '내 팀 선수 능력치와 뎁스', icon: Users },
  { id: 'targets', label: '영입 후보', hint: '모든 구단에서 선수 찾기', icon: UserSearch },
  { id: 'compare', label: '선수 비교', hint: '최대 3명 나란히 보기', icon: Scale },
  { id: 'editor', label: '에디터', hint: '능력치를 고쳐 게임에 반영', icon: PencilRuler },
  { id: 'backups', label: '백업', hint: '세이브 사본과 되돌리기', icon: Archive }
]
const SETTINGS_HINT = '화면 색과 글자 크기, AI 키, 역할 가중치'

/**
 * 로고: 전술판의 한 수. 선수(O)에서 출발한 패스(호박색 화살표)가 공격수(X)에게 닿는다.
 * 분필 선만 쓰고 패스 화살표만 호박색이다. 구단이나 FM의 상표를 쓰지 않는다. 24px 이상에서 쓴다.
 */
export function BrandMark(props: { size?: number }) {
  const size = props.size ?? 32
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 256 256" fill="none" aria-hidden="true">
      <rect width="256" height="256" rx="72" fill="var(--accent)" />
      <g transform="translate(37 34) scale(0.72)" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="var(--accent-ink)" strokeWidth="26">
          <circle cx="58" cy="198" r="30" />
          <path d="M172 32L224 84M224 32L172 84" />
        </g>
        <path d="M97 160Q138 154 144 132" stroke="var(--gold)" strokeWidth="22" />
        <path d="M154 102L128 130L160 140Z" fill="var(--gold)" stroke="var(--gold)" strokeWidth="5" />
      </g>
    </svg>
  )
}

/**
 * 위쪽 메뉴 줄(2026-11-30에 사용자가 고른 배치: 왼쪽 사이드바 대신 위쪽 탭). 왼쪽부터 상표, 화면 탭, 선수 찾기, 연결 단추, 설정.
 * 창이 좁아지면 CSS가 차례로 줄인다: 상표 이름 숨김 → 연결 단추가 아이콘만 → 탭이 아이콘만(이름은 풍선과 낭독 이름이 맡는다).
 * 탭과 설정 단추는 예전 메뉴 항목과 같은 이름(.nav-item, data-route, aria-current)을 쓴다.
 */
export function TopBar(props: { route: Route; onNavigate: (route: Route) => void; link: LinkStatus }) {
  const { route, onNavigate, link } = props
  /** 에디터에서 고쳐 두고 아직 게임에 반영하지 않은 선수 수 */
  const edited = useEditorState().pending.size

  return (
    <header className="topbar">
      <div className="brand">
        <BrandMark size={32} />
        <span className="brand-name">{APP_NAME}</span>
      </div>

      <nav className="nav" aria-label="화면">
        {TABS.map((entry) => {
          const Icon = entry.icon
          const marked = entry.id === 'editor' && edited > 0
          // 화면 낭독이 읽는 이름: 이름이 숨는 좁은 창에서도, 에디터의 '고침 N' 표지가 이름에서 빠지지 않는다
          const name = marked ? `${entry.label}, 고침 ${edited}명, 아직 게임에 반영하지 않음` : entry.label
          return (
            <button
              key={entry.id}
              type="button"
              className="nav-item"
              data-route={entry.id}
              aria-current={entry.id === route ? 'page' : undefined}
              aria-label={name}
              data-tip={`${entry.label}: ${entry.hint}`}
              data-tip-side="bottom"
              onClick={() => onNavigate(entry.id)}
            >
              <Icon className="nav-icon" size={18} aria-hidden="true" />
              <span className="nav-label">{entry.label}</span>
              {marked && (
                <Tag tone="edited" className="nav-mark" tip={`아직 게임에 반영하지 않은 고친 선수 ${edited}명`}>
                  <span className="nav-mark-text">고침 {edited}</span>
                </Tag>
              )}
            </button>
          )
        })}
      </nav>

      <div className="topbar-end">
        <SearchField />
        <ConnectionButton link={link} current={route === 'home'} onOpen={() => onNavigate('home')} />
        <button
          type="button"
          className="nav-item nav-item-icon"
          data-route="settings"
          aria-current={route === 'settings' ? 'page' : undefined}
          aria-label="설정"
          data-tip={`설정: ${SETTINGS_HINT}`}
          data-tip-side="bottom"
          onClick={() => onNavigate('settings')}
        >
          <SettingsIcon size={18} aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}
