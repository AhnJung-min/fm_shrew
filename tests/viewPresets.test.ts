import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { keyAttributesOf } from '../src/shared/keyAttributes'
import type { ColumnGroup, ColumnInfo } from '../src/shared/types'
import {
  hiddenGroupsOf,
  LEGACY_KEY_ONLY_KEY,
  readSquadView,
  readTargetsView,
  SQUAD_VIEW_KEY,
  squadColumns,
  squadViewOf,
  TARGET_COLUMNS,
  targetKeyColumns,
  targetsColumns,
  TARGETS_VIEW_KEY,
  writeSquadView,
  writeTargetsView
} from '../src/renderer/src/lib/viewPresets'

const headers = (columns: ColumnInfo[]): string[] => columns.map((column) => column.header)

/** 이 시험 안의 작은 localStorage(브라우저 저장소 대신) */
function installStorage(): Map<string, string> {
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key)
    }
  })
  return data
}

describe('viewPresets: 영입 후보의 보기', () => {
  const key = targetKeyColumns(keyAttributesOf('cb', {}))

  it('요약은 지금 열 순서의 앞부분이다: 이름 → 추천 점수 → 소속 구단 → 몸값 → 주급 → 유형 → 적합도', () => {
    const summary = headers(targetsColumns('summary', { all: TARGET_COLUMNS, key }))
    expect(summary.slice(0, 7)).toEqual(['이름', '추천 점수', '소속 구단', '몸값', '주급', '유형', '적합도'])
  })

  it('요약에는 능력치 열이 없다', () => {
    const summary = targetsColumns('summary', { all: TARGET_COLUMNS, key })
    expect(summary.length).toBeGreaterThan(7)
    expect(summary.some((column) => column.isAttr)).toBe(false)
  })

  it('요약은 모든 열에서 능력치 열만 뺀 것이다(나머지 열의 차례가 그대로다)', () => {
    const summary = targetsColumns('summary', { all: TARGET_COLUMNS, key })
    expect(summary).toEqual(TARGET_COLUMNS.filter((column) => !column.isAttr))
  })

  it('능력치는 고른 역할의 핵심·도움 능력치를 점수 열 바로 뒤에 놓는 지금의 열 목록 그대로다', () => {
    expect(targetsColumns('attributes', { all: TARGET_COLUMNS, key })).toBe(key)
    const shown = key.filter((column) => column.isAttr)
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.every((column) => column.group === 'key' || column.group === 'support')).toBe(true)
    // 핵심이 도움보다 앞이다
    const firstSupport = shown.findIndex((column) => column.group === 'support')
    expect(shown.slice(0, firstSupport < 0 ? shown.length : firstSupport).every((column) => column.group === 'key')).toBe(true)
    // 점수 열(앞쪽 고정 칸) 다음에 능력치가 오고, 이름과 점수 열은 그대로다
    expect(headers(key).slice(0, 2)).toEqual(['이름', '추천 점수'])
  })

  it('모든 열은 지금의 전체 열 목록(게임 화면 순서의 모든 능력치까지)이다', () => {
    expect(targetsColumns('all', { all: TARGET_COLUMNS, key })).toBe(TARGET_COLUMNS)
    expect(TARGET_COLUMNS.filter((column) => column.isAttr).length).toBeGreaterThanOrEqual(30)
    expect(headers(TARGET_COLUMNS).slice(0, 2)).toEqual(['이름', '추천 점수'])
  })

  it('이름과 대표 점수 열은 어느 보기에서나 맨 앞 두 칸이다', () => {
    for (const view of ['summary', 'attributes', 'all'] as const) {
      expect(headers(targetsColumns(view, { all: TARGET_COLUMNS, key })).slice(0, 2)).toEqual(['이름', '추천 점수'])
    }
  })

  it('표 머리 풍선(hint)은 낱말 사전의 한 문장이고 옛 파일 이야기가 없다', () => {
    const reco = TARGET_COLUMNS.find((column) => column.header === '추천 점수')
    const fit = TARGET_COLUMNS.find((column) => column.header === '적합도')
    expect(reco?.hint).toMatch(/추천 점수|영입 후보/)
    expect(fit?.hint).toMatch(/적합도|역할/)
    expect(TARGET_COLUMNS.every((column) => !(column.hint ?? column.label).includes('파일'))).toBe(true)
    expect(TARGET_COLUMNS.find((column) => column.header === '몸값')?.label).toContain('넓습니다')
  })
})

describe('viewPresets: 스쿼드의 열 보기', () => {
  const column = (header: string, group: ColumnGroup, field = header): ColumnInfo => ({
    header, field, group, short: header, label: header, isAttr: ['technical', 'mental', 'physical', 'goalkeeping', 'key', 'support'].includes(group), numeric: false
  })
  const columns = [
    column('이름', 'info', 'name'),
    column('포지션', 'info', 'position'),
    column('주급', 'contract'),
    column('패스', 'technical'),
    column('집중력', 'mental'),
    column('민첩성', 'physical'),
    column('핸들링', 'goalkeeping')
  ]

  it('능력치: 기술·정신·신체 능력치와 정보 열이고 골키퍼 능력치와 계약 열은 접는다(예전의 처음 모양)', () => {
    expect(headers(squadColumns('attributes', columns))).toEqual(['이름', '포지션', '패스', '집중력', '민첩성'])
  })

  it('계약: 정보 열과 계약 열만이다', () => {
    expect(headers(squadColumns('contract', columns))).toEqual(['이름', '포지션', '주급'])
  })

  it('모든 열: 모든 열이다', () => {
    expect(headers(squadColumns('all', columns))).toEqual(headers(columns))
  })

  it('이름 열은 어느 보기에서나 남는다', () => {
    const named = [{ ...column('이름', 'contract', 'name') }, column('패스', 'technical')]
    for (const view of ['attributes', 'contract', 'all'] as const) expect(squadColumns(view, named)[0].header).toBe('이름')
  })

  it('포지션별 보기의 핵심·도움 열(key, support)은 능력치와 모든 열에서 남고 계약에서는 가려진다', () => {
    const position = [column('이름', 'info', 'name'), column('주급', 'contract'), column('마킹', 'key'), column('위치 선정', 'support')]
    expect(headers(squadColumns('attributes', position))).toEqual(['이름', '마킹', '위치 선정'])
    expect(headers(squadColumns('contract', position))).toEqual(['이름', '주급'])
    expect(headers(squadColumns('all', position))).toEqual(['이름', '주급', '마킹', '위치 선정'])
  })

  it('가린 열 묶음과 보기가 서로를 알아본다(화면 밖 저장소는 가린 묶음을, 단추는 보기를 쓴다)', () => {
    for (const view of ['attributes', 'contract', 'all'] as const) expect(squadViewOf(hiddenGroupsOf(view))).toBe(view)
    expect(squadViewOf(['goalkeeping'])).toBeNull()
    expect(squadViewOf(['contract', 'goalkeeping'])).toBe('attributes')
    expect(squadViewOf(['goalkeeping', 'contract'])).toBe('attributes')
  })
})

describe('viewPresets: 고른 보기를 이 PC에 기억한다', () => {
  let store: Map<string, string>
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  beforeEach(() => {
    store = installStorage()
  })
  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete (globalThis as { localStorage?: unknown }).localStorage
  })

  it('기억이 없으면 영입 후보는 요약, 스쿼드는 능력치로 시작한다', () => {
    expect(readTargetsView()).toBe('summary')
    expect(readSquadView()).toBe('attributes')
  })

  it('고른 보기를 표마다 따로 적고 읽는다', () => {
    writeTargetsView('all')
    writeSquadView('contract')
    expect(store.get(TARGETS_VIEW_KEY)).toBe('all')
    expect(store.get(SQUAD_VIEW_KEY)).toBe('contract')
    expect(readTargetsView()).toBe('all')
    expect(readSquadView()).toBe('contract')
  })

  it('알아볼 수 없는 값은 처음 보기로 읽는다', () => {
    store.set(TARGETS_VIEW_KEY, '엉뚱한 값')
    store.set(SQUAD_VIEW_KEY, 'summary')
    expect(readTargetsView()).toBe('summary')
    expect(readSquadView()).toBe('attributes')
  })

  it('옛 체크 상자의 열쇠를 옮겨 읽고 지운다: 껐으면 모든 열, 켰으면 능력치', () => {
    store.set(LEGACY_KEY_ONLY_KEY, 'false')
    expect(readTargetsView()).toBe('all')
    expect(store.has(LEGACY_KEY_ONLY_KEY)).toBe(false)
    expect(store.get(TARGETS_VIEW_KEY)).toBe('all')

    store.clear()
    store.set(LEGACY_KEY_ONLY_KEY, 'true')
    expect(readTargetsView()).toBe('attributes')
    expect(store.has(LEGACY_KEY_ONLY_KEY)).toBe(false)
  })

  it('새 열쇠가 있으면 옛 열쇠는 보지 않는다', () => {
    store.set(TARGETS_VIEW_KEY, 'summary')
    store.set(LEGACY_KEY_ONLY_KEY, 'false')
    expect(readTargetsView()).toBe('summary')
  })

  it('저장소를 못 쓰면(막힘) 기본 보기로 그대로 돈다', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => {
          throw new Error('막힘')
        },
        setItem: () => {
          throw new Error('막힘')
        },
        removeItem: () => {
          throw new Error('막힘')
        }
      }
    })
    expect(readTargetsView()).toBe('summary')
    expect(readSquadView()).toBe('attributes')
    expect(() => writeTargetsView('all')).not.toThrow()
  })
})
