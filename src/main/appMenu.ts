import type { MenuItemConstructorOptions } from 'electron'
import { APP_NAME } from '@shared/appInfo'

/**
 * 앱 메뉴와 알림 영역(트레이) 메뉴의 틀. electron은 타입만 가져오므로 시험에서 그대로 부를 수 있다.
 *
 * 사용자가 켜는 앱(npm start)에는 응용 프로그램 메뉴가 없다: 새로 고침(Ctrl+R)으로 고쳐 둔 값이 사라지거나, 확대·축소가 글자를
 * 12.5px 아래로 줄이거나, Alt를 누르면 영어 메뉴 막대가 나오는 일이 한꺼번에 없어진다.
 * 개발 실행(npm run dev)만 새로 고침과 개발자 도구를 둔다.
 */

/**
 * 응용 프로그램 메뉴. dev가 아니면 null(메뉴 없음).
 * dev는 `ELECTRON_RENDERER_URL`이 있는 실행이다(electron-vite dev). 사용자 실행(electron-vite preview)도 app.isPackaged는 거짓이라
 * isPackaged로 가르면 사용자 앱에 새로 고침이 남는다.
 * 확대·축소·전체 화면은 두지 않는다: 글자 크기는 앱의 설정(세 단계)과 화면의 글쇠가 맡는다.
 */
export function appMenuTemplate(dev: boolean): MenuItemConstructorOptions[] | null {
  if (!dev) return null
  return [{ label: '개발', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }] }]
}

/**
 * 메뉴를 없앴더니 입력 칸의 복사·붙여넣기가 안 될 때 물러서는 틀: 역할만 든 편집 메뉴 하나.
 * 지금은 쓰지 않는다(Windows는 입력 칸의 편집 글쇠를 Chromium이 스스로 처리한다). 안 되는 것이 확인되면
 * `Menu.setApplicationMenu(Menu.buildFromTemplate(editMenuFallback()))`로 켠다(창이 autoHideMenuBar면 막대는 숨어 있다가 Alt를 누르면 나온다).
 */
export function editMenuFallback(): MenuItemConstructorOptions[] {
  return [
    {
      label: '편집',
      submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }]
    }
  ]
}

export interface TrayMenuOptions {
  onOpen(): void
  onQuit(): void
}

/** 알림 영역 아이콘의 메뉴: '(앱 이름) 열기', 구분선, '종료' */
export function trayMenuTemplate(options: TrayMenuOptions): MenuItemConstructorOptions[] {
  const { onOpen, onQuit } = options
  return [{ label: `${APP_NAME} 열기`, click: () => onOpen() }, { type: 'separator' }, { label: '종료', click: () => onQuit() }]
}
