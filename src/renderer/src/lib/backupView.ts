/**
 * 백업 화면의 계산만 모은 곳: 사본을 날짜별로 묶고(오늘, 어제, 그 밖의 날짜), 때를 사람이 읽는 말로 적는다.
 * 화면(screens/Backups.tsx)은 받은 값을 그리기만 한다. 날짜와 시각은 이 PC의 시간대로 읽는다(게임이 저장한 때를 사용자의 시계로 보여 준다).
 */
import type { BackupEntry } from '@shared/types'

const clock = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit', hour12: true })

/** 그날을 가리키는 열쇠(이 PC의 시간대로 연-월-일) */
const dayKey = (date: Date): string => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`

/** 시각을 '오후 12:06'으로. 알아볼 수 없는 때면 빈 글자 */
export function clockWord(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : clock.format(date)
}

/** 날짜를 '7월 15일'로. 올해가 아니면 '2025년 7월 15일' */
function dateWord(date: Date, now: Date): string {
  const text = `${date.getMonth() + 1}월 ${date.getDate()}일`
  return date.getFullYear() === now.getFullYear() ? text : `${date.getFullYear()}년 ${text}`
}

/**
 * 그날을 부르는 말과 날짜: 오늘이면 { label: '오늘', date: '7월 15일' }, 어제면 '어제', 그 밖에는 날짜가 이름이고 date는 빈 글자다.
 * 어제는 달력의 하루 전이다(24시간 전이 아니다).
 */
export function dayWord(iso: string, now: Date): { label: string; date: string } {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return { label: '때를 알 수 없음', date: '' }
  const text = dateWord(date, now)
  if (dayKey(date) === dayKey(now)) return { label: '오늘', date: text }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (dayKey(date) === dayKey(yesterday)) return { label: '어제', date: text }
  return { label: text, date: '' }
}

/** 맨 위 띠에 적는 마지막 사본의 때: '오늘 오후 12:06', '어제 오전 10:30', '7월 13일 오전 10:30' */
export function lastWord(iso: string, now: Date): string {
  return `${dayWord(iso, now).label} ${clockWord(iso)}`.trim()
}

export interface BackupDay {
  /** 그날의 열쇠(목록의 key) */
  key: string
  /** '오늘', '어제', 또는 날짜 */
  label: string
  /** 오늘과 어제일 때 곁들이는 날짜. 그 밖에는 빈 글자 */
  date: string
  entries: BackupEntry[]
}

/** 사본을 날짜별로 묶는다. 받은 차례(최근 것부터)를 지키므로 묶음도 최근 날부터다 */
export function groupByDay(entries: readonly BackupEntry[], now: Date): BackupDay[] {
  const days: BackupDay[] = []
  for (const entry of entries) {
    const date = new Date(entry.savedAt)
    const key = Number.isNaN(date.getTime()) ? 'unknown' : dayKey(date)
    const last = days[days.length - 1]
    if (last && last.key === key) last.entries.push(entry)
    else days.push({ key, ...dayWord(entry.savedAt, now), entries: [entry] })
  }
  return days
}
