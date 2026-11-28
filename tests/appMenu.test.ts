import type { MenuItemConstructorOptions } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { appMenuTemplate, editMenuFallback, trayMenuTemplate } from '../src/main/appMenu'

/** 메뉴 틀 안의 모든 항목(하위 메뉴까지) */
function flatten(items: MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
  return items.flatMap((item) => [item, ...(Array.isArray(item.submenu) ? flatten(item.submenu) : [])])
}
const rolesOf = (items: MenuItemConstructorOptions[]): string[] => flatten(items).flatMap((item) => (item.role ? [String(item.role)] : []))

describe('appMenu: 응용 프로그램 메뉴', () => {
  it('사용자 실행(개발 실행이 아님)은 메뉴가 없다', () => {
    expect(appMenuTemplate(false)).toBeNull()
  })

  it('개발 실행에는 새로 고침과 개발자 도구만 있고, 확대·축소·전체 화면은 없다', () => {
    const menu = appMenuTemplate(true)
    expect(menu).not.toBeNull()
    const roles = rolesOf(menu!)
    expect(roles).toContain('reload')
    expect(roles).toContain('toggleDevTools')
    for (const banned of ['zoomIn', 'zoomOut', 'resetZoom', 'togglefullscreen', 'forceReload', 'close', 'quit']) expect(roles).not.toContain(banned)
    expect(roles.sort()).toEqual(['reload', 'toggleDevTools'])
  })

  it('쓰지 않는 물러서기 틀(숨은 편집 메뉴)은 편집 역할만 담는다', () => {
    const roles = rolesOf(editMenuFallback())
    expect(roles).toEqual(['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'])
    expect(roles).not.toContain('reload')
  })
})

describe('appMenu: 알림 영역(트레이) 메뉴', () => {
  const make = (alwaysOnTop: boolean) => {
    const handlers = { onOpen: vi.fn(), onAlwaysOnTop: vi.fn(), onQuit: vi.fn() }
    return { handlers, template: trayMenuTemplate({ alwaysOnTop, ...handlers }) }
  }
  const click = (item: MenuItemConstructorOptions): void => void item.click?.({} as never, undefined, {} as never)

  it('열기, 구분선, 항상 위에 두기, 구분선, 종료 차례다', () => {
    const { template } = make(false)
    expect(template.map((item) => item.type ?? 'normal')).toEqual(['normal', 'separator', 'checkbox', 'separator', 'normal'])
    expect(template[0].label).toBe('FM 보좌관 열기')
    expect(template[2].label).toBe('항상 위에 두기')
    expect(template[4].label).toBe('종료')
  })

  it("'항상 위에 두기'의 체크가 값을 따른다", () => {
    expect(make(true).template[2].checked).toBe(true)
    expect(make(false).template[2].checked).toBe(false)
  })

  it('누르면 뒤집은 값으로 onAlwaysOnTop을 부른다(켜져 있으면 끔, 꺼져 있으면 켬)', () => {
    const off = make(false)
    click(off.template[2])
    expect(off.handlers.onAlwaysOnTop).toHaveBeenCalledExactlyOnceWith(true)
    const on = make(true)
    click(on.template[2])
    expect(on.handlers.onAlwaysOnTop).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('열기와 종료는 각자의 처리기를 한 번씩만 부른다', () => {
    const { template, handlers } = make(false)
    click(template[0])
    expect(handlers.onOpen).toHaveBeenCalledTimes(1)
    expect(handlers.onQuit).not.toHaveBeenCalled()
    click(template[4])
    expect(handlers.onQuit).toHaveBeenCalledTimes(1)
    expect(handlers.onAlwaysOnTop).not.toHaveBeenCalled()
  })
})
