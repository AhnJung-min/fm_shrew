import { Search } from 'lucide-react'
import { runAction } from '@/lib/actions'
import { KEYMAP } from '@/lib/keymap'

/** 찾기의 글쇠 모양('Ctrl+K'). 글쇠 표(keymap.ts)에서 읽어 한 곳에서만 정한다 */
const SEARCH_KEYS = KEYMAP.find((binding) => binding.action === 'search.open')?.keys ?? 'Ctrl+K'

/**
 * 위쪽 메뉴 줄의 선수 찾기 칸(C-35). 입력 칸처럼 보이지만 누르는 단추이고, 누르면 찾기 창을 연다(runAction('search.open'). 창은 그것을 듣는 쪽이 연다).
 * 창이 좁으면 CSS가 이름과 글쇠를 숨기고 돋보기만 남긴다(이름과 글쇠는 풍선으로 뜬다).
 */
export function SearchField() {
  return (
    <button type="button" className="side-search" aria-label="선수 찾기" aria-keyshortcuts="Control+K" data-tip={`선수 찾기 (${SEARCH_KEYS})`} data-tip-side="bottom" onClick={() => runAction('search.open')}>
      <Search size={16} aria-hidden="true" />
      <span className="side-search-text">선수 찾기</span>
      <kbd className="side-search-keys">{SEARCH_KEYS}</kbd>
    </button>
  )
}
