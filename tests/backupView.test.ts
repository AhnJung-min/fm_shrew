/**
 * 백업 화면의 계산(lib/backupView.ts): 사본을 날짜별로 묶기, 때를 읽는 말.
 * 날짜는 이 PC의 시간대로 읽으므로 시험도 그 시간대의 날짜로 만든다(어느 시간대에서 돌려도 같다).
 */
import { describe, expect, it } from 'vitest'
import type { BackupEntry } from '@shared/types'
import { clockWord, dayWord, groupByDay, lastWord } from '../src/renderer/src/lib/backupView'

/** 이 PC의 시간대로 그 날 그 시각 */
const at = (year: number, month: number, day: number, hour = 12, minute = 0): string => new Date(year, month - 1, day, hour, minute).toISOString()
const entry = (id: string, savedAt: string, over: Partial<BackupEntry> = {}): BackupEntry => ({ id, saveName: '지어낸 세이브.fm', savedAt, beforeRestore: false, bytes: 1000, ...over })
const NOW = new Date(2026, 6, 15, 14, 0)

describe('clockWord: 시각', () => {
  it('오전과 오후를 붙여 시와 분을 적는다', () => {
    expect(clockWord(at(2026, 7, 15, 12, 6))).toBe('오후 12:06')
    expect(clockWord(at(2026, 7, 15, 10, 24))).toBe('오전 10:24')
    expect(clockWord(at(2026, 7, 15, 9, 0))).toBe('오전 9:00')
    expect(clockWord(at(2026, 7, 15, 0, 5))).toBe('오전 12:05')
  })

  it('알아볼 수 없는 때는 빈 글자다', () => {
    expect(clockWord('때가 아님')).toBe('')
  })
})

describe('dayWord: 그날을 부르는 말', () => {
  it('오늘과 어제는 낱말로 적고 날짜를 곁들인다', () => {
    expect(dayWord(at(2026, 7, 15, 0, 1), NOW)).toEqual({ label: '오늘', date: '7월 15일' })
    expect(dayWord(at(2026, 7, 14, 23, 59), NOW)).toEqual({ label: '어제', date: '7월 14일' })
  })

  it('그 밖의 날은 날짜가 이름이다', () => {
    expect(dayWord(at(2026, 7, 13), NOW)).toEqual({ label: '7월 13일', date: '' })
  })

  it('어제는 달력의 하루 전이다: 스물네 시간이 안 지났어도 날이 바뀌었으면 어제다', () => {
    const justAfterMidnight = new Date(2026, 6, 15, 0, 30)
    expect(dayWord(at(2026, 7, 14, 23, 50), justAfterMidnight).label).toBe('어제')
  })

  it('달과 해가 바뀌는 날에도 어제를 안다', () => {
    expect(dayWord(at(2026, 6, 30), new Date(2026, 6, 1, 9, 0)).label).toBe('어제')
    expect(dayWord(at(2025, 12, 31), new Date(2026, 0, 1, 9, 0))).toEqual({ label: '어제', date: '2025년 12월 31일' })
  })

  it('올해가 아닌 날은 해를 적는다', () => {
    expect(dayWord(at(2025, 7, 13), NOW)).toEqual({ label: '2025년 7월 13일', date: '' })
  })

  it('알아볼 수 없는 때는 그렇게 적는다', () => {
    expect(dayWord('때가 아님', NOW)).toEqual({ label: '때를 알 수 없음', date: '' })
  })
})

describe('lastWord: 마지막 사본의 때', () => {
  it('그날을 부르는 말과 시각을 잇는다', () => {
    expect(lastWord(at(2026, 7, 15, 12, 6), NOW)).toBe('오늘 오후 12:06')
    expect(lastWord(at(2026, 7, 14, 10, 30), NOW)).toBe('어제 오전 10:30')
    expect(lastWord(at(2026, 7, 13, 10, 30), NOW)).toBe('7월 13일 오전 10:30')
  })
})

describe('groupByDay: 날짜별 묶음', () => {
  const entries = [
    entry('a', at(2026, 7, 15, 12, 6)),
    entry('b', at(2026, 7, 15, 10, 24)),
    entry('c', at(2026, 7, 14, 10, 30), { beforeRestore: true }),
    entry('d', at(2026, 7, 14, 9, 0)),
    entry('e', at(2026, 7, 13, 10, 30))
  ]

  it('받은 차례(최근 것부터)를 지켜 날마다 묶는다', () => {
    const days = groupByDay(entries, NOW)
    expect(days.map((day) => day.label)).toEqual(['오늘', '어제', '7월 13일'])
    expect(days.map((day) => day.date)).toEqual(['7월 15일', '7월 14일', ''])
    expect(days.map((day) => day.entries.map((each) => each.id))).toEqual([['a', 'b'], ['c', 'd'], ['e']])
  })

  it('묶음의 사본 수를 더하면 받은 사본 수다', () => {
    const days = groupByDay(entries, NOW)
    expect(days.reduce((sum, day) => sum + day.entries.length, 0)).toBe(entries.length)
    expect(new Set(days.map((day) => day.key)).size).toBe(days.length)
  })

  it('사본이 없으면 묶음도 없다', () => {
    expect(groupByDay([], NOW)).toEqual([])
  })

  it('때를 알 수 없는 사본은 따로 묶는다', () => {
    const days = groupByDay([entry('x', '때가 아님'), entry('a', at(2026, 7, 15))], NOW)
    expect(days.map((day) => day.label)).toEqual(['때를 알 수 없음', '오늘'])
  })
})
