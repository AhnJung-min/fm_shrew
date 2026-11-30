/**
 * 성향 그림(레이더)의 순수한 규칙(디자인 적용 1차, C-22). 에디터의 성향 그림이 쓴다(선수 비교는 막대와 줄로 바뀌었다: lib/compareView.ts).
 *
 * - 그림은 한 번에 두 모양까지다: 지금 값은 실선 면, 기준(원래 값)은 점선 윤곽. 색은 하나다.
 * - 그림은 그려진 폭에 맞춰 다시 그린다(radarLayout): 글자는 늘 제 크기(12.5px 이상)로 그리고 줄어드는 것은 그림의 반지름뿐이다.
 *   그림 전체를 비율로 줄이면 글자도 따라 줄어 좁은 칸에서 10.9px까지 내려갔다.
 */

/** 축 값의 최댓값(능력치 1~20)과 눈금 */
export const RADAR_MAX = 20
export const RADAR_RINGS: readonly number[] = [5, 10, 15, 20]
/** 축 이름은 바깥 눈금(20)보다 3.4 더 나간 자리에 놓는다 */
export const RADAR_LABEL_AT = RADAR_MAX + 3.4

/** 그림이 가장 크게 그려지는 폭(px)과 그때의 반지름. 폭이 이보다 좁아지면 반지름만 줄인다 */
const WIDE_WIDTH = 380
const WIDE_RADIUS = 122
/** 반지름이 이보다 작아지면 그림이 읽히지 않는다(그보다 좁은 칸은 글자가 조금 넘친다) */
const LEAST_RADIUS = 48
/** 축 이름 한 글자가 차지하는 폭(px, 13px 글자). 한글은 정사각형에 가깝고 숫자와 로마자는 더 좁다 */
const HANGUL_WIDTH = 13.5
const OTHER_WIDTH = 8
/** 축 이름과 그림 가장자리 사이의 여유, 위아래 이름이 들어갈 띠(px) */
const SIDE_ROOM = 6
const BAND_ROOM = 14

export interface RadarLayout {
  /** 그림의 가로와 세로(px). 그림은 1:1로 그려서 글자가 이 크기 그대로 보인다 */
  width: number
  height: number
  cx: number
  cy: number
  /** 바깥 눈금(20)의 반지름 */
  radius: number
}

/** 축 이름의 어림 폭(px) */
export function labelWidth(label: string): number {
  return [...label].reduce((sum, char) => sum + (/[\u3131-\u318e\uac00-\ud7a3]/.test(char) ? HANGUL_WIDTH : OTHER_WIDTH), 0)
}

/**
 * 그려진 폭(width)과 축 이름들로 그림의 크기를 정한다. 가장 긴 축 이름이 오른쪽 끝에서 잘리지 않을 만큼만 반지름을 줄인다.
 * 폭이 넉넉하면(380px 이상) 늘 같은 크기다.
 */
export function radarLayout(width: number, labels: readonly string[]): RadarLayout {
  const drawn = Math.max(1, Math.min(WIDE_WIDTH, Math.floor(width)))
  const room = Math.max(0, ...labels.map(labelWidth))
  const reach = RADAR_LABEL_AT / RADAR_MAX
  const radius = Math.min(WIDE_RADIUS, Math.max(LEAST_RADIUS, (drawn / 2 - room - SIDE_ROOM) / reach))
  const cy = Math.ceil(radius * reach + BAND_ROOM)
  return { width: drawn, height: cy * 2, cx: drawn / 2, cy, radius }
}

/** 축 index(0부터, 위에서 시계 방향)에서 값 value만큼 나간 자리 */
export function radarPoint(layout: RadarLayout, index: number, count: number, value: number): [number, number] {
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2
  const r = (value / RADAR_MAX) * layout.radius
  return [layout.cx + r * Math.cos(angle), layout.cy + r * Math.sin(angle)]
}
