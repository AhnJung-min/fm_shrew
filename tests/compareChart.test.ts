/**
 * 성향 그림(레이더)의 규칙(디자인 적용 1차, C-22)의 시험. 그림은 에디터가 쓴다(선수 비교는 막대와 줄로 바뀌었다: tests/compareView.test.ts).
 * - radarLayout: 그림은 그려진 폭에 맞춰 1:1로 그린다. 좁은 칸에서는 반지름만 줄고 글자(12.5px 이상)는 줄어들지 않는다.
 * 선수 이름은 모두 지어낸 것이다.
 */
import { describe, expect, it } from 'vitest'
import { GOALKEEPER_AXES, OUTFIELD_AXES } from '../src/shared/profile'
import { labelWidth, radarLayout, radarPoint, RADAR_LABEL_AT, RADAR_MAX } from '../src/renderer/src/lib/compareChart'

describe('radarLayout: 그림은 그려진 폭에 맞춰 1:1로 그린다', () => {
  const labels = OUTFIELD_AXES.map((axis) => axis.label)
  const widest = Math.max(...labels.map(labelWidth))
  const reach = RADAR_LABEL_AT / RADAR_MAX

  it('폭이 넉넉하면(380px 이상) 늘 같은 크기다', () => {
    const wide = radarLayout(380, labels)
    expect(wide.width).toBe(380)
    expect(wide.radius).toBe(122)
    expect(radarLayout(900, labels)).toEqual(wide)
  })

  it('폭이 좁아지면 그림의 폭을 그 폭으로 맞추고 반지름만 줄인다(글자는 비율로 줄이지 않는다)', () => {
    let previous = radarLayout(380, labels)
    for (const width of [340, 300, 260, 240]) {
      const layout = radarLayout(width, labels)
      expect(layout.width).toBe(width)
      expect(layout.cx).toBe(width / 2)
      expect(layout.radius).toBeLessThanOrEqual(previous.radius)
      previous = layout
    }
    expect(radarLayout(240, labels).radius).toBeLessThan(122)
  })

  it('반지름은 너무 작아지지 않는다(그보다 좁은 칸은 글자가 조금 넘친다)', () => {
    expect(radarLayout(40, labels).radius).toBeGreaterThanOrEqual(48)
    expect(radarLayout(0, labels).width).toBeGreaterThanOrEqual(1)
  })

  it('가장 긴 축 이름이 오른쪽 끝에서 잘리지 않는다(반지름을 줄일 수 있는 폭에서)', () => {
    for (const width of [380, 340, 300, 280, 260]) {
      const layout = radarLayout(width, labels)
      expect(layout.radius).toBeGreaterThan(48)
      const labelStart = layout.cx + layout.radius * reach
      expect(labelStart + widest).toBeLessThanOrEqual(layout.width)
    }
  })

  it('높이는 위아래 축 이름이 들어갈 만큼이고, 한가운데가 그림의 중심이다', () => {
    for (const width of [380, 300, 240]) {
      const layout = radarLayout(width, labels)
      expect(layout.height).toBe(layout.cy * 2)
      expect(layout.cy).toBeGreaterThan(layout.radius * reach)
    }
  })

  it('골키퍼 축(여섯 개)도 같은 규칙을 따른다', () => {
    const keeper = GOALKEEPER_AXES.map((axis) => axis.label)
    const layout = radarLayout(300, keeper)
    expect(layout.width).toBe(300)
    expect(layout.radius).toBeGreaterThan(48)
  })
})

describe('radarPoint: 축마다 자리', () => {
  const layout = radarLayout(380, OUTFIELD_AXES.map((axis) => axis.label))

  it('첫째 축은 중심에서 바로 위로 나간다', () => {
    const [x, y] = radarPoint(layout, 0, 8, RADAR_MAX)
    expect(x).toBeCloseTo(layout.cx, 6)
    expect(y).toBeCloseTo(layout.cy - layout.radius, 6)
  })

  it('값이 0이면 중심이다', () => {
    const [x, y] = radarPoint(layout, 3, 8, 0)
    expect(x).toBeCloseTo(layout.cx, 6)
    expect(y).toBeCloseTo(layout.cy, 6)
  })

  it('축은 시계 방향이라 축이 넷이면 둘째 축은 오른쪽, 셋째 축은 아래다', () => {
    const right = radarPoint(layout, 1, 4, RADAR_MAX)
    const down = radarPoint(layout, 2, 4, RADAR_MAX)
    expect(right[0]).toBeCloseTo(layout.cx + layout.radius, 6)
    expect(right[1]).toBeCloseTo(layout.cy, 6)
    expect(down[0]).toBeCloseTo(layout.cx, 6)
    expect(down[1]).toBeCloseTo(layout.cy + layout.radius, 6)
  })

  it('값이 절반이면 반지름의 절반만 나간다', () => {
    const [, y] = radarPoint(layout, 0, 8, RADAR_MAX / 2)
    expect(y).toBeCloseTo(layout.cy - layout.radius / 2, 6)
  })
})

describe('labelWidth: 축 이름의 어림 폭', () => {
  it('한글은 한 글자가 넓고 숫자와 로마자는 더 좁다', () => {
    expect(labelWidth('공격')).toBeGreaterThan(labelWidth('ab'))
    expect(labelWidth('')).toBe(0)
    expect(labelWidth('가나다')).toBeCloseTo(labelWidth('가') * 3, 6)
  })
})
