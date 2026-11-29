/**
 * 표의 고정 칸 폭(C-01). 이름과 대표 점수 두 칸을 앞에 고정하되, 고정한 폭이 표 폭의 45%를 넘지 않게 한다
 * (넘으면 가로로 밀어 볼 자리가 모자라 고정 칸이 표를 다 덮는다).
 *
 * 차례: 이름 200 + 점수 칸 → 이름 150 + 점수 칸 → 점수 칸을 풀고 이름만.
 * 이름만 남길 때의 이름 폭은 200이 45% 안이면 200, 아니면 150이다(그보다 좁은 표에서도 150은 지킨다).
 */

/** 이름 칸의 폭(보통, 좁게)과 고정 칸이 차지할 수 있는 표 폭의 몫 */
export const PIN = { name: 200, nameNarrow: 150, maxShare: 0.45 } as const

/**
 * @param tableWidth 표가 보이는 폭(스크롤 칸의 clientWidth)
 * @param scoreWidth 대표 점수 칸의 폭. 점수 칸이 없으면 null
 */
export function pinLayout(tableWidth: number, scoreWidth: number | null): { nameWidth: number; pinScore: boolean } {
  const cap = Math.max(0, tableWidth) * PIN.maxShare
  if (scoreWidth !== null) {
    if (PIN.name + scoreWidth <= cap) return { nameWidth: PIN.name, pinScore: true }
    if (PIN.nameNarrow + scoreWidth <= cap) return { nameWidth: PIN.nameNarrow, pinScore: true }
  }
  return { nameWidth: PIN.name <= cap ? PIN.name : PIN.nameNarrow, pinScore: false }
}
