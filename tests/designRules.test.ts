/**
 * CSS 디자인 규칙 시험(디자인 적용 1차, 계획 3.2절). src/renderer/src/styles 아래 **모든** .css를 읽는다(뒤에 더해지는 파일도 저절로 든다).
 * 지키는 것(docs/design.md의 10번 굵기 사다리, 3번 겹침·날 색, 13번 대비와 크기):
 *  1. 글자 크기는 12.5px 아래로 내리지 않는다(calc는 max(var(--fs-micro), …) 안에서만).
 *  2. 글자 굵기는 var(--fw-*)와 inherit만 쓴다.
 *  3. var(--fw-heavy)는 숫자·제목 규칙(선택자에 score, -num, big, h1, a4, total, step)에만 쓴다.
 *  4. z-index는 tokens.css 밖에서 var(--z-*)만 쓴다.
 *  5. 날 색 글자(#, rgb(, rgba(, hsl(, hsla(, 색 이름)는 tokens.css에만 둔다.
 *  6. !important는 움직임 줄이기 블록 안에만 둔다.
 *  7. 12.5px 글자 규칙의 색은 --text-3이 아니다(꺼진 단추 :disabled, 입력 칸 안내 ::placeholder, 점 .dot만 예외).
 * 규칙마다 점검 함수를 따로 두고, 작은 CSS 글로 그 함수가 어긴 것을 잡아내는지 먼저 시험한다(점검이 조용히 아무것도 못 잡는 일을 막는다).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const STYLES = join(__dirname, '..', 'src', 'renderer', 'src', 'styles')

interface Decl {
  prop: string
  value: string
  line: number
}
interface Rule {
  selector: string
  decls: Decl[]
  line: number
  /** 둘러싼 @규칙의 앞부분(예: '@media (prefers-reduced-motion: reduce)') */
  context: string[]
}

/** CSS를 규칙 목록으로 쪼갠다. 주석은 줄 번호를 지키며 지우고, 문자열과 괄호 안의 ; { }는 구조로 읽지 않는다 */
function parseCss(source: string): Rule[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
  const rules: Rule[] = []
  const stack: Array<{ kind: 'rule' | 'at'; prelude: string; decls: Decl[]; line: number }> = []
  let line = 1
  let buffer = ''
  let bufferLine = 1
  let depth = 0
  let quote = ''
  const add = (char: string): void => {
    if (buffer.trim() === '' && char.trim() !== '') bufferLine = line
    buffer += char
  }
  const flushDeclaration = (): void => {
    const frame = stack[stack.length - 1]
    const match = /^([\w-]+)\s*:\s*([\s\S]+)$/.exec(buffer.trim())
    if (frame && frame.kind === 'rule' && match) frame.decls.push({ prop: match[1].toLowerCase(), value: match[2].trim(), line: bufferLine })
    buffer = ''
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '\n') line++
    if (quote) {
      add(char)
      if (char === quote && text[i - 1] !== '\\') quote = ''
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      add(char)
      continue
    }
    if (char === '(') depth++
    if (char === ')') depth--
    if (depth === 0 && char === '{') {
      const prelude = buffer.trim()
      // @font-face처럼 선언을 직접 담는 @규칙은 규칙으로, @media 같은 묶음은 안쪽 규칙의 둘레로 본다
      const nested = prelude.startsWith('@') && !/^@(font-face|property|page|counter-style)\b/.test(prelude)
      stack.push({ kind: nested ? 'at' : 'rule', prelude, decls: [], line: bufferLine })
      buffer = ''
      continue
    }
    if (depth === 0 && char === ';') {
      flushDeclaration()
      continue
    }
    if (depth === 0 && char === '}') {
      if (buffer.trim()) flushDeclaration()
      const frame = stack.pop()
      if (frame && frame.kind === 'rule') {
        rules.push({ selector: frame.prelude, decls: frame.decls, line: frame.line, context: stack.filter((each) => each.kind === 'at').map((each) => each.prelude) })
      }
      buffer = ''
      continue
    }
    add(char)
  }
  return rules
}

/** 쉼표로 나뉜 선택자들(괄호 안의 쉼표는 나누지 않는다) */
function selectorParts(selector: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of selector) {
    if (char === '(' || char === '[') depth++
    if (char === ')' || char === ']') depth--
    if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
    } else current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

const where = (file: string, rule: Rule, decl: Decl): string => `${file}:${decl.line} ${rule.selector.replace(/\s+/g, ' ')} { ${decl.prop}: ${decl.value} }`

type Check = (file: string, rules: Rule[]) => string[]

/** 1. 글자 크기 */
const checkFontSize: Check = (file, rules) =>
  rules.flatMap((rule) =>
    rule.decls.flatMap((decl) => {
      if (decl.prop === 'font') return decl.value === 'inherit' ? [] : [`${where(file, rule, decl)} ← font 줄임 선언은 inherit만(크기와 굵기는 따로 적는다)`]
      if (decl.prop !== 'font-size') return []
      const value = decl.value
      if (value === 'inherit' || /^var\(--fs-[\w-]+\)$/.test(value)) return []
      if (value.startsWith('calc(')) return [`${where(file, rule, decl)} ← calc는 max(var(--fs-micro), …) 안에서만`]
      if (value.startsWith('max(')) return /^max\(\s*var\(--fs-micro\)\s*,/.test(value) ? [] : [`${where(file, rule, decl)} ← max는 var(--fs-micro)를 앞에 둔다`]
      const px = /^([\d.]+)px$/.exec(value)
      if (!px) return [`${where(file, rule, decl)} ← px나 var(--fs-*)로 적는다`]
      return Number(px[1]) >= 12.5 ? [] : [`${where(file, rule, decl)} ← 12.5px 아래`]
    })
  )

/** 2. 글자 굵기 */
const checkFontWeight: Check = (file, rules) =>
  rules.flatMap((rule) =>
    rule.decls.flatMap((decl) => {
      if (decl.prop !== 'font-weight') return []
      return decl.value === 'inherit' || /^var\(--fw-(regular|strong|title|heavy)\)$/.test(decl.value) ? [] : [`${where(file, rule, decl)} ← var(--fw-*)나 inherit만`]
    })
  )

/** 3. 가장 굵은 800은 숫자와 제목 규칙에만 */
const HEAVY_SELECTOR = /score|-num|big|h1|a4|total|step/
const checkHeavy: Check = (file, rules) =>
  rules.flatMap((rule) =>
    rule.decls.flatMap((decl) => (decl.prop === 'font-weight' && decl.value === 'var(--fw-heavy)' && !HEAVY_SELECTOR.test(rule.selector) ? [`${where(file, rule, decl)} ← 800은 score·-num·big·h1·a4·total·step 규칙에만`] : []))
  )

/** 4. z-index는 tokens.css 밖에서 var(--z-*)만 */
const checkZIndex: Check = (file, rules) =>
  file === 'tokens.css'
    ? []
    : rules.flatMap((rule) => rule.decls.flatMap((decl) => (decl.prop === 'z-index' && !/^var\(--z-[\w-]+\)$/.test(decl.value) ? [`${where(file, rule, decl)} ← z-index는 var(--z-*)만`] : [])))

/** 5. 날 색 글자는 tokens.css에만 */
const COLOR_PROPS = /^(color|background|background-color|border(-[a-z]+)*|outline(-color)?|fill|stroke|box-shadow|text-shadow|accent-color|caret-color|text-decoration(-color)?|column-rule(-color)?)$/
const COLOR_NAME = /\b(white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|brown|cyan|magenta|silver|gold|navy)\b/i
const checkRawColors: Check = (file, rules) =>
  file === 'tokens.css'
    ? []
    : rules.flatMap((rule) =>
        rule.decls.flatMap((decl) => {
          const value = decl.value.replace(/url\([^)]*\)/g, '')
          const literal = /#[0-9a-f]{3,8}\b/i.test(value) || /\b(rgba?|hsla?)\(/i.test(value)
          const named = (COLOR_PROPS.test(decl.prop) || decl.prop.startsWith('--')) && COLOR_NAME.test(value.replace(/var\(--[\w-]+\)/g, ''))
          return literal || named ? [`${where(file, rule, decl)} ← 날 색은 tokens.css의 이름으로`] : []
        })
      )

/** 6. !important는 움직임 줄이기 블록 안에만 */
const checkImportant: Check = (file, rules) =>
  rules.flatMap((rule) => rule.decls.flatMap((decl) => (/!\s*important/i.test(decl.value) && !rule.context.some((each) => each.includes('prefers-reduced-motion')) ? [`${where(file, rule, decl)} ← !important는 움직임 줄이기 블록 안에만`] : [])))

/** 7. 12.5px 글자 규칙의 흐린 글자색(--text-3)은 꺼진 단추, 입력 칸 안내 글, 점 밖에서 쓰지 않는다 */
const DIM_ALLOWED = [':disabled', '::placeholder', '.dot']
const checkDimSmall: Check = (file, rules) =>
  rules.flatMap((rule) => {
    const size = rule.decls.find((decl) => decl.prop === 'font-size')
    const dim = rule.decls.find((decl) => (decl.prop === 'color' || decl.prop === 'fill') && decl.value === 'var(--text-3)')
    if (!size || !dim) return []
    const small = size.value === 'var(--fs-micro)' || (/^([\d.]+)px$/.test(size.value) && Number.parseFloat(size.value) <= 12.5)
    if (!small) return []
    return selectorParts(rule.selector).some((part) => !DIM_ALLOWED.some((allowed) => part.includes(allowed))) ? [`${where(file, rule, dim)} ← 12.5px 글자는 --text-2 이상(꺼진 단추·입력 안내·점만 예외)`] : []
  })

const CHECKS: Array<[string, Check]> = [
  ['글자 크기는 12.5px 아래가 없다(calc는 max(var(--fs-micro), …) 안에서만)', checkFontSize],
  ['글자 굵기는 var(--fw-*)와 inherit만 쓴다', checkFontWeight],
  ['var(--fw-heavy)는 score·-num·big·h1·a4·total·step 규칙에만 쓴다', checkHeavy],
  ['z-index는 tokens.css 밖에서 var(--z-*)만 쓴다', checkZIndex],
  ['날 색 글자(#, rgb(, rgba(, hsl(, 색 이름)는 tokens.css에만 둔다', checkRawColors],
  ['!important는 움직임 줄이기 블록 안에만 둔다', checkImportant],
  ['12.5px 글자 규칙의 --text-3은 :disabled, ::placeholder, .dot 밖에 없다', checkDimSmall]
]

const files = readdirSync(STYLES).filter((name) => name.endsWith('.css')).sort()
const parsed = new Map(files.map((name) => [name, parseCss(readFileSync(join(STYLES, name), 'utf8'))]))

describe('점검 함수가 어긴 것을 잡아낸다(작은 CSS 글로)', () => {
  const run = (check: Check, css: string, file = 'x.css'): string[] => check(file, parseCss(css))

  it('글자 크기: 12px, calc, em은 잡고 12.5px, 토큰, max(var(--fs-micro), …)는 놓아준다', () => {
    expect(run(checkFontSize, '.a { font-size: 12px }')).toHaveLength(1)
    expect(run(checkFontSize, '.a { font-size: calc(var(--face) * 0.42) }')).toHaveLength(1)
    expect(run(checkFontSize, '.a { font-size: 0.8em }')).toHaveLength(1)
    expect(run(checkFontSize, '.a { font: 12px/1.4 serif }')).toHaveLength(1)
    expect(run(checkFontSize, '.a { font-size: 12.5px } .b { font-size: var(--fs-small) } .c { font-size: inherit } .d { font: inherit }')).toEqual([])
    expect(run(checkFontSize, '.a { font-size: max(var(--fs-micro), calc(var(--face, 48px) * 0.42)) }')).toEqual([])
  })

  it('글자 굵기: 숫자와 낱말은 잡고 토큰과 inherit는 놓아준다', () => {
    expect(run(checkFontWeight, '.a { font-weight: 700 } .b { font-weight: bold } .c { font-weight: 650 }')).toHaveLength(3)
    expect(run(checkFontWeight, '.a { font-weight: var(--fw-strong) } .b { font-weight: inherit }')).toEqual([])
  })

  it('가장 굵은 800: 허용한 이름이 없는 선택자는 잡는다', () => {
    expect(run(checkHeavy, '.brand { font-weight: var(--fw-heavy) }')).toHaveLength(1)
    expect(run(checkHeavy, '.page-head h1 { font-weight: var(--fw-heavy) } .dash-big { font-weight: var(--fw-heavy) } .rank-score { font-weight: var(--fw-heavy) } .x .a4 { font-weight: var(--fw-heavy) }')).toEqual([])
  })

  it('z-index: tokens.css 밖의 숫자는 잡고 var(--z-*)는 놓아준다', () => {
    expect(run(checkZIndex, '.a { z-index: 5 }')).toHaveLength(1)
    expect(run(checkZIndex, '.a { z-index: var(--z-overlay) }')).toEqual([])
    expect(run(checkZIndex, '.a { z-index: 5 }', 'tokens.css')).toEqual([])
  })

  it('날 색: 16진수, rgba, 색 이름은 잡고 var()와 color-mix는 놓아준다(tokens.css는 모두 허용)', () => {
    expect(run(checkRawColors, '.a { color: #fff } .b { background: rgba(0, 0, 0, 0.5) } .c { border-color: white } .d { box-shadow: 0 1px 2px #000 }')).toHaveLength(4)
    expect(run(checkRawColors, ':root { --x: #123456 }')).toHaveLength(1)
    expect(run(checkRawColors, '.a { color: var(--text); background: color-mix(in srgb, var(--bg) 78%, transparent); outline: 2px solid CanvasText }')).toEqual([])
    expect(run(checkRawColors, '.a { color: #fff }', 'tokens.css')).toEqual([])
  })

  it('!important: 움직임 줄이기 밖은 잡고 안은 놓아준다', () => {
    expect(run(checkImportant, '.a { margin: 0 !important }')).toHaveLength(1)
    expect(run(checkImportant, '@media (prefers-reduced-motion: reduce) { * { transition: none !important } }')).toEqual([])
    expect(run(checkImportant, '@media (max-width: 800px) { .a { margin: 0 !important } }')).toHaveLength(1)
  })

  it('12.5px의 --text-3: 허용 목록 밖은 잡고 :disabled, ::placeholder, .dot은 놓아준다', () => {
    expect(run(checkDimSmall, '.a { font-size: 12.5px; color: var(--text-3) }')).toHaveLength(1)
    expect(run(checkDimSmall, '.a { font-size: var(--fs-micro); fill: var(--text-3) }')).toHaveLength(1)
    expect(run(checkDimSmall, '.btn:disabled, .b { font-size: 12.5px; color: var(--text-3) }')).toHaveLength(1)
    expect(run(checkDimSmall, '.btn:disabled { font-size: 12.5px; color: var(--text-3) } .f::placeholder { font-size: 12.5px; color: var(--text-3) } .dot { font-size: 12.5px; color: var(--text-3) }')).toEqual([])
    expect(run(checkDimSmall, '.a { font-size: 13.5px; color: var(--text-3) }')).toEqual([])
  })

  it('읽개는 선언 줄 번호와 둘러싼 @규칙을 지킨다', () => {
    const rules = parseCss('/* 주석 { } */\n.a {\n  color: red;\n}\n@media (max-width: 1px) {\n  .b {\n    content: "a;b{";\n    margin: 0 !important\n  }\n}\n@import "x.css";\n')
    expect(rules.map((rule) => rule.selector)).toEqual(['.a', '.b'])
    expect(rules[0].decls).toEqual([{ prop: 'color', value: 'red', line: 3 }])
    expect(rules[1].context).toEqual(['@media (max-width: 1px)'])
    expect(rules[1].decls.map((decl) => decl.prop)).toEqual(['content', 'margin'])
  })
})

describe('styles 아래 모든 CSS가 디자인 규칙을 지킨다', () => {
  it('폴더의 모든 .css를 읽었다(토큰 파일과 공용 부품 파일을 포함하고, 규칙이 충분히 읽혔다)', () => {
    expect(files).toContain('tokens.css')
    expect(files).toContain('ui.css')
    expect(files.length).toBeGreaterThan(25)
    const total = [...parsed.values()].reduce((sum, rules) => sum + rules.reduce((inner, rule) => inner + rule.decls.length, 0), 0)
    expect(total).toBeGreaterThan(1500)
  })

  for (const [title, check] of CHECKS) {
    it(title, () => {
      const violations = [...parsed].flatMap(([file, rules]) => check(file, rules))
      expect(violations, violations.join('\n')).toEqual([])
    })
  }
})
