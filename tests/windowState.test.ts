import { describe, expect, it } from 'vitest'
import { parseSavedWindow, restoreBounds, type SavedWindow, type WorkArea } from '../src/main/windowState'

/** 주 모니터 하나(작업 표시줄 40px을 뺀 1920×1040) */
const MAIN: WorkArea = { id: 1, x: 0, y: 0, width: 1920, height: 1040, primary: true }
/** 주 모니터 왼쪽에 놓은 모니터(좌표가 음수) */
const LEFT: WorkArea = { id: 2, x: -1920, y: 0, width: 1920, height: 1040, primary: false }
/** 주 모니터 오른쪽에 놓은 모니터 */
const RIGHT: WorkArea = { id: 3, x: 1920, y: 0, width: 1600, height: 860, primary: false }

const saved = (patch: Partial<SavedWindow> = {}): SavedWindow => ({ version: 1, x: 100, y: 80, width: 1200, height: 800, maximized: false, ...patch })

describe('windowState: 기억한 창 자리를 되살리는 규칙', () => {
  it('기억이 없으면 1320×840, 주 모니터 가운데(x·y를 주지 않는다)', () => {
    const { bounds, maximized } = restoreBounds(null, [LEFT, MAIN])
    expect(bounds).toEqual({ width: 1320, height: 840 })
    expect('x' in bounds).toBe(false)
    expect('y' in bounds).toBe(false)
    expect(maximized).toBe(false)
  })

  it('기억이 없고 주 모니터가 작으면 그 작업 영역 안으로 줄인다(최소 380×520은 지킨다)', () => {
    const small: WorkArea = { id: 9, x: 0, y: 0, width: 1280, height: 680, primary: true }
    expect(restoreBounds(null, [small]).bounds).toEqual({ width: 1280, height: 680 })
    const tiny: WorkArea = { id: 9, x: 0, y: 0, width: 300, height: 400, primary: true }
    expect(restoreBounds(null, [tiny]).bounds).toEqual({ width: 380, height: 520 })
    // 모니터 목록을 모를 때는 기본 크기 그대로
    expect(restoreBounds(null, []).bounds).toEqual({ width: 1320, height: 840 })
  })

  it('한 모니터에서 보통으로 있던 창은 그대로 열린다', () => {
    expect(restoreBounds(saved(), [MAIN]).bounds).toEqual({ x: 100, y: 80, width: 1200, height: 800 })
  })

  it('저장한 모니터가 빠졌으면 주 모니터 가운데로 연다(크기는 지킨다)', () => {
    // 둘째 모니터(오른쪽)에 있던 창. 그 모니터가 없다
    const { bounds } = restoreBounds(saved({ x: 2200, y: 100, width: 1300, height: 760, displayId: 3 }), [MAIN])
    expect(bounds).toEqual({ width: 1300, height: 760 })
    expect('x' in bounds).toBe(false)
    expect('y' in bounds).toBe(false)
  })

  it('제목 줄 띠가 어느 모니터에도 안 보이면(창이 화면 위로 나감) 주 모니터 가운데로 옮긴다', () => {
    const { bounds } = restoreBounds(saved({ y: -500 }), [MAIN])
    expect(bounds).toEqual({ width: 1200, height: 800 })
    // 아래로 나간 경우도 같다
    expect(restoreBounds(saved({ y: 1500 }), [MAIN]).bounds).toEqual({ width: 1200, height: 800 })
  })

  it('왼쪽 모니터의 음수 좌표는 그대로 둔다', () => {
    expect(restoreBounds(saved({ x: -1800, y: 120, displayId: 2 }), [MAIN, LEFT]).bounds).toEqual({ x: -1800, y: 120, width: 1200, height: 800 })
  })

  it('작업 영역보다 크면 그 영역 안으로 줄이고 자리도 안으로 옮긴다', () => {
    const { bounds } = restoreBounds(saved({ x: 300, y: 200, width: 3000, height: 2000 }), [MAIN])
    expect(bounds).toEqual({ x: 0, y: 0, width: 1920, height: 1040 })
  })

  it('창이 오른쪽·아래로 비어져 나가 있으면(해상도가 줄어든 경우) 전체가 보이게 안으로 옮긴다', () => {
    const { bounds } = restoreBounds(saved({ x: 1000, y: 600, width: 1300, height: 700 }), [MAIN])
    expect(bounds).toEqual({ x: 620, y: 340, width: 1300, height: 700 })
  })

  it('최소 크기(380×520)보다 작게 적혀 있으면 380×520으로 연다', () => {
    expect(restoreBounds(saved({ width: 200, height: 100 }), [MAIN]).bounds).toEqual({ x: 100, y: 80, width: 380, height: 520 })
  })

  it('최대화는 되살리고, 자리와 크기는 최대화하기 전의 것이다', () => {
    const result = restoreBounds(saved({ maximized: true }), [MAIN])
    expect(result.maximized).toBe(true)
    expect(result.bounds).toEqual({ x: 100, y: 80, width: 1200, height: 800 })
    // 모니터가 빠져 주 모니터 가운데로 가도 최대화는 그대로
    expect(restoreBounds(saved({ x: 4000, maximized: true }), [MAIN]).maximized).toBe(true)
  })

  it('최소화는 되살리지 않는다(저장 글에 적혀 있어도 읽지 않고, 결과에도 없다)', () => {
    const text = JSON.stringify({ ...saved(), minimized: true })
    const parsed = parseSavedWindow(text)
    expect(parsed).not.toBeNull()
    expect(parsed).not.toHaveProperty('minimized')
    const result = restoreBounds(parsed, [MAIN])
    expect(result).not.toHaveProperty('minimized')
    expect(result.maximized).toBe(false)
    expect(result.bounds).toEqual({ x: 100, y: 80, width: 1200, height: 800 })
  })

  it('깨진 파일은 기본값으로 연다', () => {
    for (const text of ['', '{', 'not json', '[]', 'null', '{"version":1,"x":"a","y":0,"width":900,"height":700}', '{"version":1,"x":0,"y":0,"width":0,"height":700}', '{"version":1,"x":0,"y":0,"width":900}']) {
      expect(parseSavedWindow(text), text).toBeNull()
    }
    expect(restoreBounds(parseSavedWindow('{'), [MAIN])).toEqual({ bounds: { width: 1320, height: 840 }, maximized: false })
  })

  it('판이 다른 파일도 기본값으로 연다', () => {
    const other = JSON.stringify({ ...saved(), version: 2 })
    expect(parseSavedWindow(other)).toBeNull()
    expect(parseSavedWindow(JSON.stringify({ x: 100, y: 80, width: 1200, height: 800 }))).toBeNull()
    expect(restoreBounds(parseSavedWindow(other), [MAIN])).toEqual({ bounds: { width: 1320, height: 840 }, maximized: false })
  })

  it('제목 줄 띠가 가로로 120px 미만만 보이면 옮긴다(120px 이상 보이면 그 자리)', () => {
    // 오른쪽 끝 밖으로: 주 모니터에 띠가 100px만 걸친다 → 주 모니터 가운데(오른쪽 모니터가 없을 때)
    expect(restoreBounds(saved({ x: 1820, width: 1200 }), [MAIN]).bounds).toEqual({ width: 1200, height: 800 })
    // 120px 걸치면 그 자리를 쓴다(창은 전체가 보이게 안으로 들어온다)
    expect(restoreBounds(saved({ x: 1800, width: 1200 }), [MAIN]).bounds).toEqual({ x: 720, y: 80, width: 1200, height: 800 })
  })

  it('모니터가 둘이면 띠가 더 많이 보이는 모니터에 둔다(기억한 모니터가 보이면 그쪽을 먼저)', () => {
    // 두 모니터에 걸친 창: 띠가 주 모니터에 800px, 오른쪽 모니터에 400px
    const straddle = saved({ x: 1120, y: 100, width: 1200, height: 700 })
    expect(restoreBounds(straddle, [MAIN, RIGHT]).bounds).toEqual({ x: 720, y: 100, width: 1200, height: 700 })
    // 마지막으로 있던 모니터가 오른쪽(id 3)이었으면 그쪽에 둔다
    expect(restoreBounds({ ...straddle, displayId: 3 }, [MAIN, RIGHT]).bounds).toEqual({ x: 1920, y: 100, width: 1200, height: 700 })
  })

  it('저장 글의 숫자는 정수로 다듬고 모르는 칸은 버린다', () => {
    const parsed = parseSavedWindow('{"version":1,"x":10.4,"y":20.6,"width":900.2,"height":700.7,"maximized":true,"displayId":4,"extra":1}')
    expect(parsed).toEqual({ version: 1, x: 10, y: 21, width: 900, height: 701, maximized: true, displayId: 4 })
    expect(parseSavedWindow('{"version":1,"x":1,"y":2,"width":900,"height":700,"maximized":"yes"}')?.maximized).toBe(false)
    // 글머리의 BOM이 있어도 읽는다
    expect(parseSavedWindow('﻿' + JSON.stringify(saved()))).toEqual(saved())
  })
})
