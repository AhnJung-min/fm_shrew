import { describe, expect, it } from 'vitest'
import { PIN, pinLayout } from '../src/renderer/src/lib/table/pinLayout'

/** 영입 후보의 점수 칸은 104px, 스쿼드의 점수 칸(숫자 + 역할 이름)은 150px로 잡는다(계획 3.5절) */
const TARGETS_SCORE = 104
const SQUAD_SCORE = 150

describe('pinLayout: 고정 칸은 표 폭의 45%까지', () => {
  it('상수: 이름 200, 좁게 150, 몫 0.45', () => {
    expect(PIN).toEqual({ name: 200, nameNarrow: 150, maxShare: 0.45 })
  })

  it('영입 후보(점수 104): 608px는 이름 150과 점수 고정', () => {
    expect(pinLayout(608, TARGETS_SCORE)).toEqual({ nameWidth: 150, pinScore: true })
  })

  it('영입 후보(점수 104): 724px는 이름 200과 점수 고정', () => {
    expect(pinLayout(724, TARGETS_SCORE)).toEqual({ nameWidth: 200, pinScore: true })
  })

  it('영입 후보(점수 104): 560px는 이름만', () => {
    expect(pinLayout(560, TARGETS_SCORE).pinScore).toBe(false)
  })

  it('스쿼드(점수 150): 608px는 이름만', () => {
    expect(pinLayout(608, SQUAD_SCORE).pinScore).toBe(false)
  })

  it('스쿼드(점수 150): 724px는 이름 150과 점수 고정', () => {
    expect(pinLayout(724, SQUAD_SCORE)).toEqual({ nameWidth: 150, pinScore: true })
  })

  it('스쿼드(점수 150): 1068px는 이름 200과 점수 고정', () => {
    expect(pinLayout(1068, SQUAD_SCORE)).toEqual({ nameWidth: 200, pinScore: true })
  })

  it('이름만 남길 때: 200이 45% 안이면 200, 아니면 150(그보다 좁아도 150은 지킨다)', () => {
    expect(pinLayout(560, TARGETS_SCORE).nameWidth).toBe(200)
    expect(pinLayout(608, SQUAD_SCORE).nameWidth).toBe(200)
    expect(pinLayout(420, SQUAD_SCORE)).toEqual({ nameWidth: 150, pinScore: false })
    expect(pinLayout(200, null)).toEqual({ nameWidth: 150, pinScore: false })
  })

  it('점수 칸이 없으면 늘 이름만', () => {
    expect(pinLayout(1068, null)).toEqual({ nameWidth: 200, pinScore: false })
  })

  it('경계는 45% 이하면 고정이다(딱 맞아도 된다)', () => {
    // 200 + 100 = 300 = 666.67px의 45%에 가까운 폭에서, 3 단위로 맞춘 값
    expect(pinLayout(300 / PIN.maxShare + 0.001, 100)).toEqual({ nameWidth: 200, pinScore: true })
    expect(pinLayout(300 / PIN.maxShare - 1, 100).nameWidth).toBe(150)
  })

  it('폭을 모르면(0이나 음수) 이름만, 150이다', () => {
    expect(pinLayout(0, TARGETS_SCORE)).toEqual({ nameWidth: 150, pinScore: false })
    expect(pinLayout(-5, TARGETS_SCORE)).toEqual({ nameWidth: 150, pinScore: false })
  })

  it('폭이 넓어지다 점수 칸이 고정되면 더 넓어져도 고정이다(깜빡이지 않는다), 고정한 폭은 늘 표 폭의 45% 안이다', () => {
    let pinned = false
    for (let width = 100; width <= 1600; width += 7) {
      const { nameWidth, pinScore } = pinLayout(width, TARGETS_SCORE)
      if (pinned) expect(pinScore, `${width}px`).toBe(true)
      pinned = pinned || pinScore
      // 이름 150보다 좁은 표는 150을 지키느라 45%를 넘을 수 있다
      if (pinScore) expect(nameWidth + TARGETS_SCORE, `${width}px`).toBeLessThanOrEqual(width * PIN.maxShare)
    }
    expect(pinned).toBe(true)
  })
})
