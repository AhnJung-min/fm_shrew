import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { screen, type BrowserWindow } from 'electron'
import type { Settings } from '@shared/types'
import { writeFileAtomic } from './settings'
import { parseSavedWindow, restoreBounds, WINDOW_STATE_VERSION, type RestoredWindow, type SavedWindow, type WorkArea } from './windowState'

/**
 * 메인 창의 자리·크기 기억과, 글자 크기(배율)·항상 위에 설정을 창에 거는 일(Electron을 쓰는 쪽).
 * 자리를 정하는 규칙은 windowState.ts(순수 함수, 시험 있음)에 있다.
 */

/** 창 자리를 적는 파일 이름. settings.json이 아니라 데이터 폴더에 따로 둔다 */
const WINDOW_STATE_FILE = 'window-state.json'
/** 옮기거나 크기를 바꾸는 동안에는 쓰지 않고, 이만큼 멈춘 뒤에 한 번 쓴다(밀리초) */
const SAVE_DELAY_MS = 500
/** 글자 크기는 100% 아래로 내리지 않고, 가장 큰 단계(아주 크게)를 넘지 않는다 */
const MIN_ZOOM = 1
const MAX_ZOOM = 1.25

/** 지금 연결된 모니터들의 작업 영역 */
function workAreas(): WorkArea[] {
  const primaryId = screen.getPrimaryDisplay().id
  return screen.getAllDisplays().map((display) => ({ id: display.id, ...display.workArea, primary: display.id === primaryId }))
}

/** 기억해 둔 창 자리. 파일이 없거나 읽을 수 없거나 깨졌거나 판이 다르면 null */
function readSaved(userData: string): SavedWindow | null {
  try {
    return parseSavedWindow(readFileSync(join(userData, WINDOW_STATE_FILE), 'utf8'))
  } catch {
    return null
  }
}

function restored(userData: string): RestoredWindow {
  return restoreBounds(readSaved(userData), workAreas())
}

/**
 * 창을 만들 때 줄 자리와 크기(BrowserWindow 옵션에 펼쳐 넣는다).
 * 검사용 찍기(smoke)는 저장된 자리에 기대지 않고 늘 같은 크기로 연다.
 */
export function initialWindowBounds(options: { userData: string; smoke: boolean }): RestoredWindow['bounds'] {
  if (options.smoke) return restoreBounds(null, []).bounds
  return restored(options.userData).bounds
}

/** 설정이 정한 창 배율. 100% 아래나 가장 큰 단계 위의 값이 와도(손으로 고친 설정 파일) 그 안으로 잡는다 */
export function zoomFactorOf(settings: Pick<Settings, 'uiScale'>): number {
  const value = settings.uiScale
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) : MIN_ZOOM
}

/**
 * 설정이 바뀌면 창에 건다. before를 주면 바뀐 것만 건다(같은 값을 다시 걸지 않는다).
 * 글자 크기는 화면 배율(setZoomFactor)이라 창이 재는 폭도 함께 바뀐다.
 */
export function applyWindowSettings(win: BrowserWindow, next: Settings, before?: Settings): void {
  if (win.isDestroyed()) return
  if (!before || zoomFactorOf(before) !== zoomFactorOf(next)) win.webContents.setZoomFactor(zoomFactorOf(next))
  if (!before || (before.alwaysOnTop === true) !== (next.alwaysOnTop === true)) win.setAlwaysOnTop(next.alwaysOnTop === true)
}

/**
 * 창을 만든 직후에 한 번 부른다: 설정(배율, 항상 위에)을 걸고, 최대화를 되살리고, 창 자리가 바뀌면 기억한다.
 * settings는 지금 설정을 주는 함수다(페이지를 다시 불러올 때 그때의 배율을 다시 걸려고).
 * smoke(검사용 찍기)면 되살리지도 쓰지도 않는다.
 */
export function attachWindow(win: BrowserWindow, options: { userData: string; smoke: boolean; settings: () => Settings }): void {
  const { userData, smoke, settings } = options
  applyWindowSettings(win, settings())
  // 페이지를 다시 불러오면 배율이 풀릴 수 있어 다 불러온 뒤에 다시 건다
  win.webContents.on('did-finish-load', () => {
    if (!win.isDestroyed()) win.webContents.setZoomFactor(zoomFactorOf(settings()))
  })
  if (smoke) return

  // 숨겨 둔 창을 maximize()하면 그 자리에서 먼저 보이므로, 첫 화면이 그려져 보이기 직전(ready-to-show)에 최대화한다
  if (restored(userData).maximized) win.prependOnceListener('ready-to-show', () => win.maximize())

  const file = join(userData, WINDOW_STATE_FILE)
  let timer: ReturnType<typeof setTimeout> | null = null
  const save = (): void => {
    timer = null
    // 전체 화면의 크기는 기억하지 않는다. 최소화한 창도 최소화하기 전의 자리(getNormalBounds)를 적는다
    if (win.isDestroyed() || win.isFullScreen()) return
    const normal = win.getNormalBounds()
    const state: SavedWindow = {
      version: WINDOW_STATE_VERSION,
      x: normal.x,
      y: normal.y,
      width: normal.width,
      height: normal.height,
      maximized: win.isMaximized(),
      displayId: screen.getDisplayMatching(normal).id
    }
    try {
      writeFileAtomic(file, JSON.stringify(state))
    } catch (error) {
      // 못 써도 앱은 그대로 돈다. 다음에 켤 때 기본 자리로 열 뿐이다
      console.error('[window] 창 자리를 쓰지 못했습니다', error)
    }
  }
  const later = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(save, SAVE_DELAY_MS)
  }
  win.on('move', later)
  win.on('resize', later)
  win.on('maximize', later)
  win.on('unmaximize', later)
  win.on('close', () => {
    if (timer) clearTimeout(timer)
    save()
  })
}
