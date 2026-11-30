import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { extrasOf } from '@shared/connect'
import { NO_DATA, NO_GAME, type LinkStatus } from '@shared/game'
import type { AppStatus, Settings as SettingsData } from '@shared/types'
import { api } from './api'
import { compareActions } from './components/CompareActions'
import { MigrationNotice } from './components/MigrationNotice'
import { PlayerPanelHost } from './components/drawer/PlayerPanelHost'
import { SearchDialog } from './components/search/SearchDialog'
import { SaveProblem } from './components/SaveProblem'
import { TopBar } from './components/shell/TopBar'
import { onAction } from './lib/actions'
import { compareStore, useCompare } from './lib/compareStore'
import { editorStore } from './lib/editorStore'
import { nextScale, useGlobalKeys } from './lib/keymap'
import { initialRoute, nav, useNav, type Route } from './lib/nav'
import { connectPanelHistory } from './lib/panelHistory'
import { playerPanel } from './lib/playerPanel'
import { isPreview } from './lib/preview'
import { settingsBus, useSettings } from './lib/settingsBus'
import { sceneSlot, slotStore } from './lib/slotStore'
import { tacticDraftStore } from './lib/tacticDraftStore'
import { tacticContextOf } from './lib/tacticView'
import { Backups } from './screens/Backups'
import { Compare } from './screens/Compare'
import { Dashboard } from './screens/Dashboard'
import { Editor } from './screens/Editor'
import { Home } from './screens/Home'
import { Settings } from './screens/Settings'
import { Squad } from './screens/Squad'
import { Tactics } from './screens/Tactics'
import { Targets } from './screens/Targets'

/**
 * 적용한 세이브나 게임에서 받은 값이 바뀌면 달라지는 글자.
 * 화면들은 이것이 바뀔 때 자료를 다시 청한다.
 */
function dataKeyOf(link: LinkStatus): string {
  const { save, liveAt, hasTeam, namesStage } = link.data
  const { check, teamNote } = extrasOf(link)
  return `${save?.path ?? ''}|${save?.savedAt ?? ''}|${liveAt ?? ''}|${hasTeam}|${namesStage}|${check.ok}|${teamNote}`
}

export function App() {
  /** 지금 화면은 화면 밖의 차례(lib/nav.ts)가 정한다. 처음 화면은 대시보드(주소의 #화면이름이 있으면 그 화면)다 */
  const { route } = useNav()
  const navigate = useCallback((next: Route): void => nav.go(next), [])
  const [status, setStatus] = useState<AppStatus | null>(null)
  /** 설정은 화면 전체가 하나로 본다(settingsBus). 본체가 바꾼 설정도 여기로 들어온다 */
  const settings = useSettings()
  const [link, setLink] = useState<LinkStatus>({ game: NO_GAME, data: NO_DATA, busy: false })
  /** 연결 상태를 처음 받았는가. 받기 전에는 '적용한 세이브 없음'으로 잘못 그리지 않게(처음 실행 안내가 잠깐 보이지 않게) 화면을 비워 둔다 */
  const [linked, setLinked] = useState(false)
  /** 선수 비교에 담은 선수들(고유 번호). 화면 밖 저장소(compareStore)가 쥐어서 선수 정보 창의 '비교에 담기'가 어느 화면에서나 같은 목록에 담는다 */
  const compare = useCompare()
  /** 선수 정보 창의 '에디터에서 열기'로 에디터가 열 선수 */
  const [editorUid, setEditorUid] = useState<number | null>(null)
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const stopSettings = settingsBus.start()
    void api.getStatus().then(setStatus)
    void api
      .linkStatus()
      .then(setLink)
      .catch(() => undefined)
      .finally(() => setLinked(true))
    const stopLink = api.onLinkChanged((next) => {
      setLink(next)
      setLinked(true)
    })
    return () => {
      stopSettings()
      stopLink()
    }
  }, [])

  // 글쇠(Ctrl+K, Ctrl+=, Alt+←…)와 마우스 옆 단추를 듣고 동작 이름으로 알린다
  useGlobalKeys()
  // 글자 크기: Ctrl+=, Ctrl+-, Ctrl+0이 세 단계 안에서 바꾼다. 본체가 창 배율을 걸고, 알림으로 설정이 되돌아온다
  useEffect(() => {
    const step = (kind: 'in' | 'out' | 'reset') => () => void settingsBus.update({ uiScale: nextScale(settingsBus.get()?.uiScale, kind) })
    const stops = [onAction('zoom.in', step('in')), onAction('zoom.out', step('out')), onAction('zoom.reset', step('reset'))]
    return () => stops.forEach((stop) => stop())
  }, [])

  useEffect(() => {
    if (!settings) return
    document.documentElement.dataset.density = settings.density
    document.documentElement.dataset.theme = settings.theme
    // 미리보기에는 본체가 없어 창 배율(setZoomFactor)을 쓸 수 없다. 화면 전체의 CSS zoom으로 비슷하게만 보인다(앱에서는 쓰지 않는다)
    if (isPreview()) document.documentElement.style.zoom = String(settings.uiScale ?? 1)
  }, [settings])

  // 화면 차례: 뒤로(Alt+←, 마우스 옆 단추, 머리의 뒤로 단추)와 앞으로, 그리고 연결 화면 열기(연결 단추, 꺼진 기능 태그의 '바꾸는 법')를 듣는다.
  // 주소의 #화면이름이 바뀌면(미리보기에서 주소를 직접 바꿀 때) 그 화면으로 간다.
  // 선수 정보 창의 '에디터에서 열기'(editor.open)는 그 선수를 에디터로 넘기고 에디터 화면으로 간다
  useEffect(() => {
    const onHash = (): void => nav.go(initialRoute(location.hash))
    window.addEventListener('hashchange', onHash)
    const stops = [
      onAction('nav.back', nav.back),
      onAction('nav.forward', nav.forward),
      onAction('connect.open', () => nav.go('home')),
      onAction('editor.open', (uid) => {
        setEditorUid(uid)
        nav.go('editor')
      })
    ]
    return () => {
      window.removeEventListener('hashchange', onHash)
      stops.forEach((stop) => stop())
    }
  }, [])

  // 선수 차례와 선수 정보 창을 잇는다: 찾기·목록으로 넘어간 선수는 차례에 쌓이고, 뒤로 가면 그 칸의 선수 창이 다시 열린다
  useEffect(() => connectPanelHistory(), [])

  // 다른 세이브를 적용하면 지난 세이브의 선수 번호와 자리 번호가 다른 사람·다른 자리를 가리킬 수 있어서, 여러 화면이 함께 읽는 저장소를
  // 모두 여기서 한꺼번에 비운다(화면이 들어올 때 늦게 비우면 그 화면에 들어가기 전까지 다른 화면이 지난 세이브의 값을 본다).
  // 비교 목록, 자리 고름, 화면의 차례(칸마다 열린 선수), 열린 선수 정보 창, 에디터에서 고쳐 둔 값. 처음 받는 경로는 기억만 한다(scope)
  const savePath = link.data.save?.path ?? ''
  const lastSave = useRef('')
  useEffect(() => {
    editorStore.scope(savePath)
    compareStore.scope(savePath)
    slotStore.scope(savePath)
    tacticDraftStore.scope(savePath)
    nav.scope(savePath)
    if (savePath === '') return
    if (lastSave.current !== '' && lastSave.current !== savePath) playerPanel.reset()
    lastSave.current = savePath
  }, [savePath])

  // 미리보기 장면 ?slot=번호: 그 자리를 고른 채로 시작한다(설정을 받은 뒤 한 번. 앱에서는 늘 아무 일도 없다)
  const sceneSlotDone = useRef(false)
  const settingsReady = settings !== null
  useEffect(() => {
    if (sceneSlotDone.current || !settingsReady) return
    sceneSlotDone.current = true
    const index = sceneSlot()
    const current = settingsBus.get()
    if (index !== null && current) slotStore.set({ kind: 'slot', ref: { scope: tacticContextOf(current, savePath).slotScope, index } })
    // 처음 한 번만 본다(미리보기는 세이브가 처음부터 적용돼 있다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsReady])

  /** 주 전술의 자리 범위: 전술판과 대시보드의 자리 연결(전술판에서 보기, 이 자리 후보 모두 보기)은 늘 주 전술의 자리를 가리킨다 */
  const mainSlotScope = useMemo(() => (settings ? tacticContextOf(settings, savePath).slotScope : ''), [settings, savePath])

  // 키보드로 화면을 옮긴 뒤 초점이 문서 몸통으로 떨어져 있으면(옮기기 전의 단추나 표가 사라졌다) 화면 본문으로 돌려놓는다:
  // 그래야 다음 Tab이 새 화면에서 시작하고 화면 낭독도 화면이 바뀐 것을 안다. 새 화면이 스스로 초점을 가져갔으면(표 틀 등) 건드리지 않는다
  // (개발 판의 StrictMode는 효과를 두 번 돌리므로, 처음 화면인가가 아니라 지난번과 화면이 달라졌는가로 가른다)
  const shownRoute = useRef(route)
  useEffect(() => {
    if (shownRoute.current === route) return
    shownRoute.current = route
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement
      if (!active || active === document.body) mainRef.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [route])

  const changeSettings = useCallback(async (patch: Partial<SettingsData>): Promise<void> => {
    await settingsBus.update(patch)
    setStatus(await api.getStatus())
  }, [])

  if (!settings || !linked) return null
  const dataKey = dataKeyOf(link)
  // 세이브 형식 점검에 걸리면 점수가 나오는 화면을 막는다(백업·설정·에디터·시작은 그대로)
  const { check } = extrasOf(link)
  const blockedTitle = check.ok ? null : ({ dashboard: '대시보드', tactics: '전술판', squad: '스쿼드', targets: '영입 후보', compare: '선수 비교' } as Partial<Record<Route, string>>)[route]

  /**
   * 전술판의 '이 자리 후보 모두 보기'와 대시보드의 '목록 열기': 그 자리를 자리 저장소에 두고 영입 후보로 간다(전술판과 영입 후보가 같은 자리를 본다).
   * 자리 번호는 주 전술의 것이다(전술판과 대시보드는 늘 주 전술로 계산한다)
   */
  const findTargets = (slot: { index: number }): void => {
    slotStore.set({ kind: 'slot', ref: { scope: mainSlotScope, index: slot.index } })
    navigate('targets')
  }

  /** 대시보드의 '전술판에서 보기': 그 자리를 자리 저장소에 두고 전술판으로 간다 */
  const openTactics = (slot: { index: number }): void => {
    slotStore.set({ kind: 'slot', ref: { scope: mainSlotScope, index: slot.index } })
    navigate('tactics')
  }

  return (
    <div className="app">
      <TopBar route={route} onNavigate={navigate} link={link} />
      {/* 설정을 새 역할 체계로 옮겼을 때 한 번 보이는 알림(확인하면 다시 뜨지 않는다) */}
      <MigrationNotice settings={settings} />
      <main className="main" ref={mainRef} tabIndex={-1} style={{ outline: 'none' }}>
        {blockedTitle && <SaveProblem title={blockedTitle} check={check} onConnect={() => navigate('home')} />}
        {!blockedTitle && route === 'dashboard' && (
          <Dashboard
            dataKey={dataKey}
            link={link}
            settings={settings}
            onConnect={() => navigate('home')}
            onGoSquad={() => navigate('squad')}
            onFindTargets={findTargets}
            onOpenTactics={openTactics}
          />
        )}
        {route === 'home' && <Home status={status} link={link} onNavigate={navigate} />}
        {!blockedTitle && route === 'tactics' && (
          <Tactics dataKey={dataKey} link={link} settings={settings} onSettings={(patch) => void changeSettings(patch)} onConnect={() => navigate('home')} onFindTargets={findTargets} />
        )}
        {!blockedTitle && route === 'squad' && (
          <Squad dataKey={dataKey} link={link} settings={settings} onSettings={(patch) => void changeSettings(patch)} onConnect={() => navigate('home')} />
        )}
        {!blockedTitle && route === 'targets' && <Targets dataKey={dataKey} link={link} settings={settings} onConnect={() => navigate('home')} />}
        {!blockedTitle && route === 'compare' && (
          <Compare dataKey={dataKey} idxs={compare} onIdxs={compareStore.set} settings={settings} onGoSquad={() => navigate('squad')} link={link} />
        )}
        {route === 'editor' && (
          <Editor dataKey={dataKey} link={link} openUid={editorUid} onOpened={() => setEditorUid(null)} onGoHome={() => navigate('home')} />
        )}
        {route === 'backups' && <Backups settings={settings} onChange={changeSettings} />}
        {route === 'settings' && <Settings status={status} settings={settings} onChange={changeSettings} />}
      </main>
      {/* 붙는 자리가 없는 화면에서 오른쪽에 얹는 선수 정보 창, 그리고 Ctrl+K·메뉴 줄의 찾기 칸으로 열리는 선수 찾기 창 */}
      <PlayerPanelHost route={route} dataKey={dataKey} actions={compareActions} />
      <SearchDialog route={route} />
    </div>
  )
}
