/**
 * 선수 비교 그림(레이더)의 규칙(디자인 적용 1차, C-22)의 시험.
 * - compareShapes: 처음 고른 선수가 기준(점선), 이름 칩으로 고른 한 명이 실선. 색은 하나이고 선수마다 색을 나누지 않는다.
 * - radarLayout: 그림은 그려진 폭에 맞춰 1:1로 그린다. 좁은 칸에서는 반지름만 줄고 글자(12.5px 이상)는 줄어들지 않는다.
 * 선수 이름은 모두 지어낸 것이다.
 */
import { describe, expect, it } from 'vitest'
import { GOALKEEPER_AXES, OUTFIELD_AXES } from '../src/shared/profile'
import { clampSubjectIndex, compareShapes, labelWidth, radarLayout, radarPoint, RADAR_LABEL_AT, RADAR_MAX } from '../src/renderer/src/lib/compareChart'

const names = ['가상선수A', '가상선수B', '가상선수C']

describe('compareShapes: 누가 점선이고 누가 실선인가', () => {
  it('담은 선수가 없으면 둘 다 없다', () => {
    expect(compareShapes([], 1)).toEqual({ basis: null, subject: null })
  })

  it('한 명이면 실선만 그린다(기준이 없다)', () => {
    expect(compareShapes([names[0]], 1)).toEqual({ basis: null, subject: names[0] })
    expect(compareShapes([names[0]], 0)).toEqual({ basis: null, subject: names[0] })
  })

  it('둘 이상이면 처음 고른 선수가 점선, 고른 한 명이 실선이다', () => {
    expect(compareShapes(names.slice(0, 2), 1)).toEqual({ basis: names[0], subject: names[1] })
    expect(compareShapes(names, 1)).toEqual({ basis: names[0], subject: names[1] })
    expect(compareShapes(names, 2)).toEqual({ basis: names[0], subject: names[2] })
  })

  it('처음 고른 선수는 기준이라 실선이 될 수 없다(0이나 음수는 둘째로 맞춘다)', () => {
    expect(compareShapes(names, 0).subject).toBe(names[1])
    expect(compareShapes(names, -3).subject).toBe(names[1])
  })

  it('고른 자리가 목록 끝을 넘거나 숫자가 아니면 마지막 선수, 둘째 선수로 맞춘다', () => {
    expect(compareShapes(names, 9).subject).toBe(names[2])
    expect(compareShapes(names, Number.NaN).subject).toBe(names[1])
    expect(compareShapes(names, Number.POSITIVE_INFINITY).subject).toBe(names[1])
  })

  it('고른 사람이 빠지면 뒷사람이 그 자리로 당겨져 와서 다음 사람이 실선이 된다', () => {
    // 셋을 담고 둘째(B)를 골랐다가 B를 뺀다: 같은 자리(1)가 다음 사람(C)을 가리킨다
    const remaining = names.filter((name) => name !== '가상선수B')
    expect(compareShapes(names, 1).subject).toBe('가상선수B')
    expect(compareShapes(remaining, 1)).toEqual({ basis: '가상선수A', subject: '가상선수C' })
  })

  it('고른 사람이 마지막이었는데 빠지면 새 마지막 사람이 실선이다', () => {
    expect(compareShapes(names.slice(0, 2), 2)).toEqual({ basis: names[0], subject: names[1] })
  })

  it('기준(처음 고른 선수)이 빠지면 다음 사람이 새 기준이 된다', () => {
    const remaining = names.slice(1)
    expect(compareShapes(remaining, 1)).toEqual({ basis: '가상선수B', subject: '가상선수C' })
  })

  it('한 사람이 두 모양에 겹치지 않는다', () => {
    for (let count = 2; count <= 3; count++) {
      for (let pick = -1; pick <= 4; pick++) {
        const { basis, subject } = compareShapes(names.slice(0, count), pick)
        expect(basis).not.toBe(subject)
      }
    }
  })
})

describe('clampSubjectIndex: 담은 선수가 줄면 실선 자리도 끝으로 당긴다', () => {
  it('첫째는 기준이라 1 아래는 1로, 목록 끝을 넘으면 마지막 자리로, 숫자가 아니면 1로 맞춘다', () => {
    expect(clampSubjectIndex(3, 2)).toBe(2)
    expect(clampSubjectIndex(3, 1)).toBe(1)
    expect(clampSubjectIndex(3, 0)).toBe(1)
    expect(clampSubjectIndex(3, -4)).toBe(1)
    expect(clampSubjectIndex(2, 2)).toBe(1)
    expect(clampSubjectIndex(3, 9)).toBe(2)
    expect(clampSubjectIndex(3, 1.9)).toBe(1)
    expect(clampSubjectIndex(3, Number.NaN)).toBe(1)
    expect(clampSubjectIndex(3, Number.POSITIVE_INFINITY)).toBe(1)
  })

  it('선수가 없거나 한 명이어도 1 아래로 내려가지 않는다', () => {
    expect(clampSubjectIndex(0, 2)).toBe(1)
    expect(clampSubjectIndex(1, 2)).toBe(1)
  })

  it('compareShapes가 쓰는 자리와 같다(같은 규칙을 한 곳에 둔다)', () => {
    for (let count = 2; count <= 3; count++) {
      for (let pick = -1; pick <= 4; pick++) {
        const list = names.slice(0, count)
        expect(compareShapes(list, pick).subject).toBe(list[clampSubjectIndex(count, pick)])
      }
    }
  })

  it('셋 중 셋째를 실선으로 고르고 기준을 뺐다가 선수를 다시 담아도 고른 선수가 실선이다', () => {
    // 화면이 하는 대로: 담은 선수가 줄 때마다 기억한 자리를 당겨 두고, 늘 때는 그대로 둔다
    let list = ['가상선수A', '가상선수B', '가상선수C']
    let slot = 2
    expect(compareShapes(list, slot).subject).toBe('가상선수C')

    list = list.filter((name) => name !== '가상선수A')
    slot = clampSubjectIndex(list.length, slot)
    expect(compareShapes(list, slot)).toEqual({ basis: '가상선수B', subject: '가상선수C' })

    const staleSlot = 2
    list = [...list, '가상선수D']
    expect(compareShapes(list, slot).subject).toBe('가상선수C')
    // 끝을 넘은 자리를 그대로 두었다면 새로 담은 선수가 실선을 가로챈다: 이 시험이 막는 일
    expect(compareShapes(list, staleSlot).subject).toBe('가상선수D')
  })

  it('실선이던 사람이 빠지면 같은 자리의 다음 사람이, 마지막 사람이었으면 새 마지막 사람이 실선이 된다', () => {
    let list = ['가상선수A', '가상선수B', '가상선수C']
    let slot = 2
    list = list.filter((name) => name !== '가상선수C')
    slot = clampSubjectIndex(list.length, slot)
    expect(compareShapes(list, slot).subject).toBe('가상선수B')
    list = [...list, '가상선수D']
    expect(compareShapes(list, slot).subject).toBe('가상선수B')
  })
})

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
