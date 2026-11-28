/**
 * 창 자리와 크기를 기억해 다시 켤 때 되살리는 규칙(순수 함수라 시험에서 그대로 부른다).
 * 파일 읽기·쓰기와 모니터 목록 얻기는 appWindow.ts가 한다. 기억한 자리는 설정(settings.json)이 아니라
 * 따로 된 `<데이터 폴더>/window-state.json`에 둔다.
 *
 * 규칙
 * - 기억이 없거나 깨졌거나 판이 다르면: 1320×840, 주 모니터 가운데(x·y를 주지 않으면 Electron이 가운데에 둔다)
 * - 제목 줄 띠(창 맨 위 32px)가 어느 모니터 작업 영역에 가로로 120px 이상 보이면 그 자리를 쓴다. 아니면(모니터가 빠졌거나 화면 밖) 주 모니터 가운데
 * - 크기는 그 작업 영역 안으로 줄이고(창 전체가 보이게 자리도 안으로), 380×520보다 작아지지 않는다
 * - 최대화는 되살린다. 최소화는 되살리지 않는다(저장하는 글에도 없다)
 */

/** 기억해 두는 창 자리. 최대화여도 x·y·width·height는 최대화하기 전의 자리와 크기다 */
export interface SavedWindow {
  version: 1
  x: number
  y: number
  width: number
  height: number
  maximized: boolean
  /** 그 창이 있던 모니터(Electron display id). 있으면 같은 모니터를 먼저 쓴다 */
  displayId?: number
}

/** 모니터 하나의 작업 영역(작업 표시줄을 뺀 부분) */
export interface WorkArea {
  id: number
  x: number
  y: number
  width: number
  height: number
  primary: boolean
}

export interface RestoredWindow {
  /** x·y가 없으면 주 모니터 가운데에 둔다는 뜻이다 */
  bounds: { x?: number; y?: number; width: number; height: number }
  maximized: boolean
}

export const WINDOW_STATE_VERSION = 1

const DEFAULT_SIZE = { width: 1320, height: 840 } as const
const MIN_SIZE = { width: 380, height: 520 } as const
/** 제목 줄 띠의 높이와, 그 띠가 한 모니터에서 가로로 이만큼은 보여야 잡아 끌 수 있다고 본다 */
const TITLE_STRIP_HEIGHT = 32
const MIN_STRIP_VISIBLE = 120

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** 파일의 글을 읽는다. 깨졌거나(JSON이 아님, 숫자 칸이 숫자가 아님, 크기가 0 이하) 판이 다르면 null */
export function parseSavedWindow(text: string): SavedWindow | null {
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (record.version !== WINDOW_STATE_VERSION) return null
  const { x, y, width, height } = record
  if (!finite(x) || !finite(y) || !finite(width) || !finite(height) || width <= 0 || height <= 0) return null
  const saved: SavedWindow = {
    version: WINDOW_STATE_VERSION,
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    maximized: record.maximized === true
  }
  if (finite(record.displayId)) saved.displayId = record.displayId
  return saved
}

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), Math.max(low, high))

/** 크기를 작업 영역 안으로 줄이고 최소 크기 밑으로는 내리지 않는다 */
function fitSize(width: number, height: number, area: WorkArea | undefined): { width: number; height: number } {
  return {
    width: Math.round(clamp(width, MIN_SIZE.width, area ? area.width : width)),
    height: Math.round(clamp(height, MIN_SIZE.height, area ? area.height : height))
  }
}

/** 제목 줄 띠가 이 작업 영역 안에서 가로로 보이는 길이. 띠가 영역 위아래 밖으로 나가 있으면 0(잡을 수 없다) */
function stripVisible(saved: SavedWindow, area: WorkArea): number {
  if (saved.y < area.y || saved.y + TITLE_STRIP_HEIGHT > area.y + area.height) return 0
  const overlap = Math.min(saved.x + saved.width, area.x + area.width) - Math.max(saved.x, area.x)
  return Math.max(0, overlap)
}

/** 기억한 자리(없으면 null)와 지금의 모니터들로 창을 열 자리를 정한다 */
export function restoreBounds(saved: SavedWindow | null, areas: readonly WorkArea[]): RestoredWindow {
  const primary = areas.find((area) => area.primary) ?? areas[0]
  if (!saved) return { bounds: fitSize(DEFAULT_SIZE.width, DEFAULT_SIZE.height, primary), maximized: false }

  // 띠가 보이는 모니터들 가운데 기억한 모니터를 먼저, 그다음 띠가 더 많이 보이는 쪽
  const visible = areas
    .map((area) => ({ area, seen: stripVisible(saved, area) }))
    .filter((each) => each.seen >= MIN_STRIP_VISIBLE)
    .sort((a, b) => Number(b.area.id === saved.displayId) - Number(a.area.id === saved.displayId) || b.seen - a.seen)
  const home = visible[0]?.area
  // 띠가 어느 모니터에서도 안 보이면(모니터가 빠졌거나 화면 밖) 크기만 쓰고 주 모니터 가운데에 둔다
  if (!home) return { bounds: fitSize(saved.width, saved.height, primary), maximized: saved.maximized }

  const size = fitSize(saved.width, saved.height, home)
  const x = clamp(saved.x, home.x, home.x + home.width - size.width)
  const y = clamp(saved.y, home.y, home.y + home.height - size.height)
  return { bounds: { x: Math.round(x), y: Math.round(y), ...size }, maximized: saved.maximized }
}
