/**
 * 디자인 토큰의 대비 시험(디자인 적용 1차, 계획 3.2절). tokens.css를 읽어 두 테마(블루, 블랙)의 색 짝마다 WCAG 대비를 잰다.
 * 면은 bg < surface < raised < hover 넷이고, 글자는 어느 면 위에서도 4.5:1, 테두리와 초점 링은 3:1 이상이다.
 * 반투명 색(칩 바탕, 태그의 옅은 바탕)은 그 면 위에 겹쳐 놓은 실제 색으로 잰다. 시험이 지키는 값은 tokens.css의 머리말에도 적혀 있다.
 * (APCA 같은 다른 잣대는 이 시험에 두지 않는다. 기준이 둘이면 흔들린다.)
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const TOKENS = readFileSync(join(__dirname, '..', 'src', 'renderer', 'src', 'styles', 'tokens.css'), 'utf8')

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

/** 쉼표로 나누되 괄호 안의 쉼표는 나누지 않는다 */
function splitTop(text: string, separator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of text) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === separator && depth === 0) {
      parts.push(current)
      current = ''
    } else current += char
  }
  parts.push(current)
  return parts
}

/** tokens.css에서 선택자별 선언 묶음을 읽는다(이 파일에는 @규칙 안의 규칙이 없다) */
function readBlocks(css: string): Array<{ selector: string; decls: Array<[string, string]> }> {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1].trim(),
    decls: splitTop(match[2], ';')
      .map((decl) => decl.trim())
      .filter(Boolean)
      .map((decl): [string, string] => {
        const colon = decl.indexOf(':')
        return [decl.slice(0, colon).trim(), decl.slice(colon + 1).trim()]
      })
  }))
}

const blocks = readBlocks(TOKENS)
const blue = new Map<string, string>()
for (const block of blocks.filter((each) => each.selector === ':root')) for (const [name, value] of block.decls) blue.set(name, value)
const black = new Map(blue)
for (const block of blocks.filter((each) => each.selector === ":root[data-theme='black']")) for (const [name, value] of block.decls) black.set(name, value)
const THEMES: Array<[string, Map<string, string>]> = [
  ['블루', blue],
  ['블랙', black]
]

/** 토큰 값을 색으로. 16진수, rgb()/rgba(), var(), color-mix(in srgb, A p%, B q%)(투명과 섞는 것 포함)를 읽는다 */
function colorOf(value: string, vars: Map<string, string>, trail: string[] = []): Rgba {
  const text = value.trim()
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  const reference = /^var\(\s*(--[\w-]+)\s*(?:,[\s\S]*)?\)$/.exec(text)
  if (reference) {
    const name = reference[1]
    const next = vars.get(name)
    if (next === undefined) throw new Error(`정의되지 않은 토큰: ${name}`)
    if (trail.includes(name)) throw new Error(`토큰이 서로를 가리킵니다: ${[...trail, name].join(' → ')}`)
    return colorOf(next, vars, [...trail, name])
  }
  if (text.startsWith('#')) {
    const hex = text.slice(1)
    const full = hex.length === 3 ? [...hex].map((char) => char + char).join('') : hex
    return { r: parseInt(full.slice(0, 2), 16), g: parseInt(full.slice(2, 4), 16), b: parseInt(full.slice(4, 6), 16), a: full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1 }
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(text)
  if (rgb) {
    const [r, g, b, a] = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    return { r, g, b, a: a ?? 1 }
  }
  if (text.startsWith('color-mix(')) {
    const [space, first, second] = splitTop(text.slice('color-mix('.length, -1), ',')
    if (space.trim() !== 'in srgb') throw new Error(`in srgb만 읽습니다: ${text}`)
    const piece = (part: string): { color: Rgba; percent: number | null } => {
      const match = /^([\s\S]*?)(?:\s+([\d.]+)%)?$/.exec(part.trim())!
      return { color: colorOf(match[1], vars, trail), percent: match[2] === undefined ? null : Number(match[2]) / 100 }
    }
    const one = piece(first)
    const two = piece(second)
    const p1 = one.percent ?? (two.percent === null ? 0.5 : 1 - two.percent)
    const p2 = two.percent ?? 1 - p1
    // 투명을 섞는 일이 흔해서 미리 곱한 값으로 섞는다(CSS의 color-mix와 같다)
    const alpha = one.color.a * p1 + two.color.a * p2
    const mix = (x: number, y: number): number => (alpha === 0 ? 0 : (x * one.color.a * p1 + y * two.color.a * p2) / alpha)
    return { r: mix(one.color.r, two.color.r), g: mix(one.color.g, two.color.g), b: mix(one.color.b, two.color.b), a: alpha }
  }
  throw new Error(`색을 읽지 못했습니다: ${text}`)
}

/** top을 바탕 위에 겹친 실제 색(바탕은 안 비치는 색이다) */
function over(top: Rgba, bottom: Rgba): Rgba {
  return {
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1
  }
}

function luminance(color: Rgba): number {
  const channel = (value: number): number => {
    const s = value / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
}

function contrast(a: Rgba, b: Rgba): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

const SURFACES = ['--bg', '--surface', '--raised', '--hover']

/** 한 테마에서 (글자 토큰이 놓인 바탕 토큰 위에서의) 대비. 바탕이 반투명이면 면 위에 겹친 색으로 잰다 */
function ratio(vars: Map<string, string>, ink: string, surface: string, soft?: string): number {
  const base = colorOf(`var(${surface})`, vars)
  const ground = soft ? over(colorOf(`var(${soft})`, vars), base) : base
  return contrast(over(colorOf(`var(${ink})`, vars), ground), ground)
}

const fail = (rows: string[]): string => rows.join('\n')

describe('토큰 읽개', () => {
  it('블루와 블랙의 면과 글자를 읽는다(블랙은 블루 위에 덮어쓴다)', () => {
    expect(colorOf('var(--bg)', blue)).toMatchObject({ r: 11, g: 20, b: 38, a: 1 })
    expect(colorOf('var(--bg)', black)).toMatchObject({ r: 8, g: 9, b: 11, a: 1 })
    // 블랙이 바꾸지 않는 토큰은 블루와 같다
    expect(black.get('--gold')).toBe(blue.get('--gold'))
  })

  it('color-mix와 투명 섞기를 맞게 읽는다', () => {
    const mixed = colorOf('color-mix(in srgb, #ffffff 12%, transparent)', new Map())
    expect(mixed.a).toBeCloseTo(0.12, 5)
    expect([mixed.r, mixed.g, mixed.b]).toEqual([255, 255, 255])
    const half = colorOf('color-mix(in srgb, #000000 50%, #ffffff)', new Map())
    expect(half.r).toBeCloseTo(127.5, 5)
  })

  it('대비 계산이 알려진 값과 맞는다(검정과 흰색 21:1, 문서에 적힌 --line-strong의 hover 위 2.72:1)', () => {
    expect(contrast({ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255, a: 1 })).toBeCloseTo(21, 5)
    // tokens.css의 주석이 적은 값: --line-strong은 --hover 위에서 3:1에 못 미친다(그래서 --line-hover가 따로 있다)
    expect(ratio(blue, '--line-strong', '--hover')).toBeCloseTo(2.72, 1)
  })
})

describe('굵기, 겹침, 그림자 토큰이 있다', () => {
  it('굵기 사다리는 400, 600, 700, 800 넷이다', () => {
    expect([blue.get('--fw-regular'), blue.get('--fw-strong'), blue.get('--fw-title'), blue.get('--fw-heavy')]).toEqual(['400', '600', '700', '800'])
  })

  it('흐름 안의 겹침 토큰이 숫자로 있고, 떠 있는 것의 그림자는 하나다', () => {
    for (const name of ['--z-sticky-col', '--z-sticky-head', '--z-sticky-corner', '--z-lift', '--z-raise', '--z-overlay', '--z-overlay-top']) {
      expect(blue.get(name), name).toMatch(/^\d+$/)
    }
    expect(blue.get('--shadow-float')).toBeTruthy()
  })

  it('작은 글자의 바닥(--fs-micro)은 12.5px이다', () => {
    expect(blue.get('--fs-micro')).toBe('12.5px')
  })
})

for (const [theme, vars] of THEMES) {
  describe(`${theme} 테마의 대비`, () => {
    it('본문, 보조, 흐린 글자는 어느 면 위에서도 4.5:1 이상이다', () => {
      const rows = ['--text', '--text-2', '--text-3'].flatMap((ink) => SURFACES.map((surface) => [ink, surface, ratio(vars, ink, surface)] as const)).filter(([, , value]) => value < 4.5)
      expect(rows.map(([ink, surface, value]) => `${ink} 위 ${surface}: ${value.toFixed(2)}`), fail(rows.map(String))).toEqual([])
    })

    it('뜻 색 글자(노랑, 초록, 주황, 빨강)는 어느 면 위에서도 4.5:1 이상이다', () => {
      const rows = ['--gold', '--good', '--warn', '--bad'].flatMap((ink) => SURFACES.map((surface) => [ink, surface, ratio(vars, ink, surface)] as const)).filter(([, , value]) => value < 4.5)
      expect(rows.map(([ink, surface, value]) => `${ink} 위 ${surface}: ${value.toFixed(2)}`)).toEqual([])
    })

    it('능력치 칩 글자는 칩 바탕을 면 위에 겹친 색 위에서 4.5:1 이상이다', () => {
      const rows = [1, 2, 3, 4]
        .flatMap((tier) => SURFACES.map((surface) => [`--a${tier}-ink`, `--a${tier}-bg`, surface, ratio(vars, `--a${tier}-ink`, surface, `--a${tier}-bg`)] as const))
        .filter(([, , , value]) => value < 4.5)
      expect(rows.map(([ink, soft, surface, value]) => `${ink} 위 ${soft} 위 ${surface}: ${value.toFixed(2)}`)).toEqual([])
    })

    it('태그 글자는 옅은 바탕을 면 위에 겹친 색 위에서 4.5:1 이상이다', () => {
      const tones: Array<[string, string, string]> = [
        ['중립', '--neutral-ink', '--neutral-soft'],
        ['노랑(최고, 고침)', '--gold', '--gold-soft'],
        ['초록', '--good', '--good-soft'],
        ['주황', '--warn', '--warn-soft'],
        ['빨강', '--bad', '--bad-soft'],
        ['내 팀, 적용됨', '--text', '--accent-soft']
      ]
      const rows = tones.flatMap(([tone, ink, soft]) => SURFACES.map((surface) => [tone, surface, ratio(vars, ink, surface, soft)] as const)).filter(([, , value]) => value < 4.5)
      expect(rows.map(([tone, surface, value]) => `${tone} 태그 위 ${surface}: ${value.toFixed(2)}`)).toEqual([])
    })

    it('주 단추와 노랑 바탕의 글자는 4.5:1 이상이다', () => {
      expect(ratio(vars, '--accent-ink', '--accent')).toBeGreaterThanOrEqual(4.5)
      expect(ratio(vars, '--gold-ink', '--gold')).toBeGreaterThanOrEqual(4.5)
    })

    it('입력·단추 테두리(--line-strong)는 bg, surface, raised 위에서 3:1 이상이다', () => {
      const rows = ['--bg', '--surface', '--raised'].map((surface) => [surface, ratio(vars, '--line-strong', surface)] as const).filter(([, value]) => value < 3)
      expect(rows.map(([surface, value]) => `--line-strong 위 ${surface}: ${value.toFixed(2)}`)).toEqual([])
    })

    it('마우스를 올린 단추의 테두리(--line-hover)는 hover 위에서 3:1 이상이다', () => {
      expect(ratio(vars, '--line-hover', '--hover')).toBeGreaterThanOrEqual(3)
    })

    it('덩어리 안 구분선(--line-inner)은 --line보다 밝아 --raised 위에서 1.8:1 이상이다', () => {
      expect(ratio(vars, '--line-inner', '--raised')).toBeGreaterThanOrEqual(1.8)
      expect(ratio(vars, '--line-inner', '--raised')).toBeGreaterThan(ratio(vars, '--line', '--raised'))
    })

    it('초점 링(--focus)은 모든 면 위에서 3:1 이상이다', () => {
      const rows = SURFACES.map((surface) => [surface, ratio(vars, '--focus', surface)] as const).filter(([, value]) => value < 3)
      expect(rows.map(([surface, value]) => `--focus 위 ${surface}: ${value.toFixed(2)}`)).toEqual([])
    })
  })
}
