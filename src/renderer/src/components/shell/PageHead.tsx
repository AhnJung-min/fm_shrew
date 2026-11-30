import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { nav, useNav } from '@/lib/nav'

/**
 * 화면 머리의 뒤로 단추(C-65). 화면 제목 왼쪽에 놓인다. 갈 곳이 없으면 꺼진 모양이다.
 * 꺼진 단추도 마우스를 올리면 풍선이 뜨도록 disabled 대신 aria-disabled를 쓰고, 꺼져 있는 동안은 Tab에서 건너뛴다.
 * Alt+←와 마우스 옆 단추도 같은 차례(lib/nav.ts)를 뒤로 간다.
 */
function BackButton() {
  const { canBack } = useNav()
  return (
    <button
      type="button"
      className="page-back"
      aria-label="뒤로"
      aria-disabled={!canBack}
      tabIndex={canBack ? 0 : -1}
      data-tip="뒤로"
      data-tip-side="bottom"
      onClick={() => {
        if (canBack) nav.back()
      }}
    >
      <ArrowLeft size={18} aria-hidden="true" />
    </button>
  )
}

/**
 * 화면 머리: 맨 앞에 뒤로 단추, 제목(h1)과 한 줄 설명, 조작과 주 단추.
 * 모든 화면이 자기 머리를 이 틀로 그린다(머리마다 단추 자리를 따로 맞추지 않게).
 */
export function PageHead(props: { children: ReactNode; className?: string }) {
  return (
    <header className={['page-head', props.className].filter(Boolean).join(' ')}>
      <BackButton />
      {props.children}
    </header>
  )
}
