import { BookOpen, FolderOpen, HardDrive, ListChecks, MessageSquare, Monitor, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { APP_NAME } from '@shared/appInfo'
import type { AppStatus, Density, Settings as SettingsData, ThemeId, UiScale } from '@shared/types'
import { api } from '@/api'
import { RecordsSettings } from '@/components/RecordsSettings'
import { RoleTools } from '@/components/RoleTools'
import { RoleWeights } from '@/components/RoleWeights'
import { PageHead } from '@/components/shell/PageHead'
import { TalkSettings } from '@/components/TalkSettings'
import { OptionCards, type OptionCard } from '@/components/ui/OptionCards'
import { Toggle } from '@/components/ui/Toggle'
import { GLOSSARY, SIX_TERMS, type Term } from '@/lib/glossary'
import '@/styles/app-settings.css'

/** 견본의 줄 셋(화면 색과 줄 간격의 견본이 함께 쓴다) */
const Lines = (props: { kind: string }): ReactNode => (
  <span className="opt-lines" data-kind={props.kind}>
    <i />
    <i />
    <i />
  </span>
)

const THEMES: readonly OptionCard<ThemeId>[] = [
  { value: 'blue', label: '어두운 블루', preview: <Lines kind="blue" /> },
  { value: 'black', label: '블랙', preview: <Lines kind="black" /> }
]

/** 글자 크기 세 단계. 값은 본체가 창 배율로 거는 값이다(keymap.ts의 UI_SCALES와 같은 순서). 견본은 그 배율로 키운 글자다 */
const SCALES: readonly OptionCard<UiScale>[] = (
  [
    [1, '보통'],
    [1.1, '크게 110%'],
    [1.25, '아주 크게 125%']
  ] as const
).map(([value, label]) => ({
  value,
  label,
  preview: (
    <span className="opt-scale" style={{ fontSize: `${Math.round(14 * value * 10) / 10}px` }}>
      가나다 <span className="attr-chip a4">17</span>
    </span>
  )
}))

const DENSITIES: readonly OptionCard<Density>[] = [
  { value: 'compact', label: '촘촘하게', preview: <Lines kind="compact" /> },
  { value: 'comfortable', label: '넉넉하게', preview: <Lines kind="comfortable" /> }
]

/** 용어 풀이의 차례: 여섯 낱말을 먼저 보이고, 나머지는 낱말 사전에 적힌 차례대로 잇는다 */
const GLOSSARY_ORDER: readonly Term[] = [...SIX_TERMS.map((id) => GLOSSARY[id]), ...Object.values(GLOSSARY).filter((term) => !SIX_TERMS.includes(term.id))]

/** 설정의 구역들(왼쪽 차례와 오른쪽 구역의 순서) */
const SECTIONS: ReadonlyArray<{ id: string; title: string; sub: string; lead: string; icon: LucideIcon }> = [
  { id: 'app', title: '화면', sub: '색, 글자 크기, 줄 간격', lead: '보기 편한 색과 글자 크기를 고르세요. 고르면 바로 바뀝니다.', icon: Monitor },
  { id: 'talk', title: '게임 안 직접 답변', sub: 'AI 키와 모델', lead: '게임 안 직접 답변에 쓰는 AI 키와 모델을 정합니다.', icon: MessageSquare },
  { id: 'weights', title: '역할 가중치', sub: '적합도 계산에 쓰는 값', lead: '역할마다 어느 능력치를 얼마나 중요하게 볼지 정합니다. 적합도가 이 값으로 계산됩니다.', icon: SlidersHorizontal },
  { id: 'records', title: '기록', sub: '경기와 시즌 기록', lead: '앱이 세이브마다 쌓아 둔 기록입니다.', icon: ListChecks },
  { id: 'glossary', title: '용어 풀이', sub: '앱에서 쓰는 말', lead: '화면에 나오는 낱말의 뜻입니다. 공 소유 시와 공 미소유 시 같은 말은 게임 한국어판과 같은 낱말을 씁니다.', icon: BookOpen },
  { id: 'data', title: '데이터 위치', sub: '설정과 사본이 있는 곳', lead: '설정과 세이브 사본은 이 PC의 아래 폴더에만 저장됩니다.', icon: HardDrive }
]

/** 구역의 위쪽이 이만큼(화면 위에서 px) 안으로 들어오면 그 구역을 보고 있는 것으로 친다 */
const VIEW_LINE = 120

/** 구역 하나: 제목, 한 줄 설명, 내용 */
function Section(props: { id: string; className?: string; children: ReactNode }) {
  const section = SECTIONS.find((each) => each.id === props.id)!
  return (
    <section id={`set-${section.id}`} className={['set-sec', props.className].filter(Boolean).join(' ')} aria-labelledby={`set-${section.id}-title`}>
      <h2 className="set-sec-title" id={`set-${section.id}-title`}>
        {section.title}
      </h2>
      <p className="set-sec-lead">{section.lead}</p>
      {props.children}
    </section>
  )
}

/**
 * 설정. 왼쪽은 구역의 차례(누르면 그 구역으로 내려가고, 지금 보고 있는 구역이 고른 모양이 된다),
 * 오른쪽은 구역들이 차례로 놓인다: 화면(색, 글자 크기, 줄 간격은 견본이 있는 카드로 고른다), 게임 안 직접 답변, 역할 가중치, 기록, 용어 풀이, 데이터 위치.
 */
export function Settings(props: {
  status: AppStatus | null
  settings: SettingsData
  onChange: (patch: Partial<SettingsData>) => Promise<void>
}) {
  const { status, settings, onChange } = props
  const bodyRef = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(SECTIONS[0].id)

  // 지금 보고 있는 구역: 위쪽이 화면 위의 VIEW_LINE 안으로 들어온 마지막 구역. 맨 아래까지 내렸으면 마지막 구역이다(짧은 구역은 줄에 닿지 못한다)
  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const onScroll = (): void => {
      const top = body.getBoundingClientRect().top
      let found = SECTIONS[0].id
      for (const section of SECTIONS) {
        const node = document.getElementById(`set-${section.id}`)
        if (node && node.getBoundingClientRect().top - top <= VIEW_LINE) found = section.id
      }
      if (body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 2) found = SECTIONS[SECTIONS.length - 1].id
      setCurrent(found)
    }
    body.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => body.removeEventListener('scroll', onScroll)
  }, [])

  const jump = (id: string): void => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(`set-${id}`)?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
  }

  return (
    <>
      <PageHead>
        <h1>설정</h1>
        <span className="page-sub">화면 색과 글자 크기, 게임 안 직접 답변에 쓰는 AI 키, 역할 가중치를 정합니다.</span>
      </PageHead>
      <div className="page-body" ref={bodyRef}>
        <div className="set-page">
          <nav className="set-nav" aria-label="설정의 구역">
            {SECTIONS.map((section) => (
              <button key={section.id} type="button" className="set-nav-item" aria-current={current === section.id ? 'true' : undefined} onClick={() => jump(section.id)}>
                <section.icon size={20} aria-hidden="true" />
                <span className="set-nav-text">
                  <span className="set-nav-title">{section.title}</span>
                  <span className="set-nav-sub">{section.sub}</span>
                </span>
              </button>
            ))}
          </nav>

          <div className="set-main settings">
            <Section id="app">
              <div className="app-set">
                <div className="app-set-row">
                  <div className="app-set-text">
                    <span className="app-set-label">화면 색</span>
                    <p className="app-set-hint">어두운 바탕 두 가지 가운데 고릅니다.</p>
                  </div>
                  <OptionCards label="화면 색" options={THEMES} value={settings.theme} onChange={(theme) => void onChange({ theme })} />
                </div>
                <div className="app-set-row">
                  <div className="app-set-text">
                    <span className="app-set-label">글자 크기</span>
                    <p className="app-set-hint">글자와 화면이 함께 커지고, 표에 보이는 줄과 칸은 줄어듭니다. Ctrl과 +, −, 0으로도 바꿉니다.</p>
                  </div>
                  <OptionCards label="글자 크기" options={SCALES} value={settings.uiScale ?? 1} onChange={(uiScale) => void onChange({ uiScale })} />
                </div>
                <div className="app-set-row">
                  <div className="app-set-text">
                    <span className="app-set-label">표 줄 간격</span>
                    <p className="app-set-hint">선수 표의 줄 높이입니다.</p>
                  </div>
                  <OptionCards label="표 줄 간격" options={DENSITIES} value={settings.density} onChange={(density) => void onChange({ density })} />
                </div>
                <div className="app-set-row app-set-row-toggle">
                  <Toggle
                    label="창을 닫아도 알림 영역에 남기기"
                    checked={settings.keepRunning}
                    onChange={(keepRunning) => void onChange({ keepRunning })}
                    hint="게임 안 직접 답변과 세이브 백업은 앱이 켜져 있어야 동작합니다. 끌 때는 알림 영역의 아이콘을 오른쪽 클릭해 “종료”를 누릅니다."
                  />
                </div>
              </div>
            </Section>

            <Section id="talk">
              <div className="set-card">
                <TalkSettings settings={settings} onChange={onChange} />
              </div>
            </Section>

            <Section id="weights">
              <div className="set-card">
                <RoleWeights settings={settings} onChange={onChange} />
              </div>
              <div className="set-card">
                <RoleTools />
              </div>
            </Section>

            <Section id="records">
              <div className="set-card">
                <RecordsSettings />
              </div>
            </Section>

            <Section id="glossary" className="gloss-panel">
              <div className="set-card">
                <dl className="gloss">
                  {GLOSSARY_ORDER.map((term) => (
                    <div className="gloss-item" key={term.id}>
                      <dt className="gloss-word">{term.word}</dt>
                      <dd className="gloss-text">
                        <p className="gloss-short">{term.short}</p>
                        {term.long && (
                          <details className="gloss-more">
                            <summary>자세히</summary>
                            <p>{term.long}</p>
                          </details>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Section>

            <Section id="data">
              <div className="set-card">
                <ul className="folder-list">
                  <li>
                    <span className="path">{status?.dataDir}</span>
                    <button className="btn ghost icon" onClick={() => status && void api.openPath(status.dataDir)} aria-label="데이터 폴더 열기" data-tip="폴더 열기">
                      <FolderOpen size={16} />
                    </button>
                  </li>
                </ul>
                <p className="set-version num">
                  {APP_NAME} {status?.version}
                </p>
              </div>
            </Section>
          </div>
        </div>
      </div>
    </>
  )
}
