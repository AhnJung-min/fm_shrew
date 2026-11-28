/**
 * 화면(src/renderer)에 브라우저 기본 대화상자(window.confirm, alert, prompt)가 없다.
 * 기본 대화상자는 앱의 글꼴·색·초점 규칙을 따르지 않고 화면 전체를 멈추므로, 확인은 confirmDialog(components/float/Dialog.tsx)로만 받는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RENDERER = join(__dirname, '..', 'src', 'renderer')

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

/** 주석을 지운 코드(주석에 적어 둔 설명이 걸리지 않게). 글자 안의 // 는 어림으로 지워도 이 검사에는 문제가 없다 */
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

/** 기본 대화상자를 부르는 꼴: window.confirm(, window.alert(, window.prompt(, 그리고 앞에 점이나 글자가 없는 confirm(, alert(, prompt( */
const NATIVE = /\bwindow\s*\.\s*(?:confirm|alert|prompt)\s*\(|(?<![\w.$])(?:confirm|alert|prompt)\s*\(/g

const sources = filesUnder(RENDERER).filter((path) => /\.(?:ts|tsx)$/.test(path))

describe('noNativeDialogs: 화면에 기본 대화상자가 없다', () => {
  it('src/renderer에 window.confirm, alert, prompt가 0이다', () => {
    expect(sources.length).toBeGreaterThan(20)
    const found = sources.flatMap((path) => {
      const hits = withoutComments(readFileSync(path, 'utf8')).match(NATIVE) ?? []
      return hits.map((hit) => `${path.slice(RENDERER.length + 1)}: ${hit}`)
    })
    expect(found, '기본 대화상자 대신 confirmDialog를 쓴다').toEqual([])
  })

  it('검사 식이 실제로 잡는다(잡아야 하는 꼴과 잡지 않아야 하는 꼴)', () => {
    const hits = (code: string): number => (withoutComments(code).match(NATIVE) ?? []).length
    expect(hits('if (window.confirm("x")) run()')).toBe(1)
    expect(hits('window . alert ("x")')).toBe(1)
    expect(hits('const name = prompt("이름")')).toBe(1)
    expect(hits('alert(1); confirm(2)')).toBe(2)
    // 잡지 않는다: 이름이 비슷한 함수, 메서드, 주석
    expect(hits('await confirmDialog({ title })')).toBe(0)
    expect(hits('const ok = onConfirm(entry)')).toBe(0)
    expect(hits('dialog.confirm(x)')).toBe(0)
    expect(hits('// window.confirm(\n/* alert(1) */')).toBe(0)
  })

  it('확인이 필요한 다섯 곳(백업 되돌리기·사본 지우기, 기록 휴지통, 에디터 모두 버리기·게임에 반영)이 confirmDialog를 쓴다', () => {
    const count = (file: string): number => (readFileSync(join(RENDERER, 'src', file), 'utf8').match(/await confirmDialog\(/g) ?? []).length
    expect(count('screens/Backups.tsx')).toBe(2)
    expect(count('components/RecordsSettings.tsx')).toBe(1)
    expect(count('screens/Editor.tsx')).toBe(2)
  })
})
