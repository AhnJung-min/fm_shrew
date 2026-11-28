import { FolderOpen } from 'lucide-react'
import type { AppStatus, Density, Settings as SettingsData, ThemeId, UiScale } from '@shared/types'
import { api } from '@/api'
import { RecordsSettings } from '@/components/RecordsSettings'
import { RoleWeights } from '@/components/RoleWeights'
import { PageHead } from '@/components/shell/PageHead'
import { TalkSettings } from '@/components/TalkSettings'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import { Toggle } from '@/components/ui/Toggle'
import '@/styles/app-settings.css'

const THEMES: readonly SegmentOption<ThemeId>[] = [
  { value: 'blue', label: '어두운 블루' },
  { value: 'black', label: '블랙' }
]

/** 글자 크기 세 단계. 값은 본체가 창 배율로 거는 값이다(keymap.ts의 UI_SCALES와 같은 순서) */
const SCALES: readonly SegmentOption<UiScale>[] = [
  { value: 1, label: '보통' },
  { value: 1.1, label: '크게 110%' },
  { value: 1.25, label: '아주 크게 125%' }
]

const DENSITIES: readonly SegmentOption<Density>[] = [
  { value: 'compact', label: '촘촘하게' },
  { value: 'comfortable', label: '넉넉하게' }
]

export function Settings(props: {
  status: AppStatus | null
  settings: SettingsData
  onChange: (patch: Partial<SettingsData>) => Promise<void>
}) {
  const { status, settings, onChange } = props

  return (
    <>
      <PageHead>
        <h1>설정</h1>
        <span className="page-sub">화면 색과 글자 크기, 게임 안 직접 답변에 쓰는 AI 키, 역할 가중치를 정합니다.</span>
      </PageHead>
      <div className="page-body">
        <div className="settings">
          <section className="panel">
            <div className="panel-head">
              <h2>앱</h2>
            </div>
            <div className="panel-body app-set">
              <div className="app-set-row">
                <span className="app-set-label">화면 색</span>
                <div className="app-set-control">
                  <Segmented label="화면 색" options={THEMES} value={settings.theme} onChange={(theme) => void onChange({ theme })} />
                </div>
              </div>
              <div className="app-set-row">
                <span className="app-set-label">글자 크기</span>
                <div className="app-set-control">
                  <Segmented label="글자 크기" options={SCALES} value={settings.uiScale ?? 1} onChange={(uiScale) => void onChange({ uiScale })} />
                </div>
                <p className="app-set-hint">글자와 화면이 함께 커지고, 표에 보이는 줄과 칸은 줄어듭니다.</p>
              </div>
              <div className="app-set-row">
                <span className="app-set-label">표 줄 간격</span>
                <div className="app-set-control">
                  <Segmented label="표 줄 간격" options={DENSITIES} value={settings.density} onChange={(density) => void onChange({ density })} />
                </div>
              </div>
              <div className="app-set-row app-set-row-toggle">
                <Toggle
                  label="항상 위에 두기"
                  checked={settings.alwaysOnTop === true}
                  onChange={(alwaysOnTop) => void onChange({ alwaysOnTop })}
                  hint="게임이 전용 전체 화면이면 가려집니다. 창 모드나 테두리 없는 창 모드에서는 게임 위에 보입니다."
                />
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
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>게임 안 직접 답변</h2>
            </div>
            <div className="panel-body">
              <TalkSettings settings={settings} onChange={onChange} />
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>역할 가중치</h2>
            </div>
            <div className="panel-body">
              <RoleWeights settings={settings} onChange={onChange} />
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>기록</h2>
            </div>
            <div className="panel-body">
              <RecordsSettings />
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>데이터 위치</h2>
            </div>
            <div className="panel-body">
              <p className="muted" style={{ marginBottom: 8 }}>
                설정과 세이브 사본은 이 PC의 아래 폴더에만 저장됩니다.
              </p>
              <ul className="folder-list">
                <li>
                  <span className="path">{status?.dataDir}</span>
                  <button
                    className="btn ghost icon"
                    onClick={() => status && void api.openPath(status.dataDir)}
                    aria-label="데이터 폴더 열기"
                    title="폴더 열기"
                  >
                    <FolderOpen size={16} />
                  </button>
                </li>
              </ul>
              <p className="faint num" style={{ marginTop: 12 }}>
                FM 보좌관 {status?.version}
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  )
}
