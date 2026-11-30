import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { K, LEDGER, SENSITIVE_BELOW, withLedger, type LedgerName } from '../src/shared/ledger'
import { formatSensitivity, LEDGER_DOC_BEGIN, LEDGER_DOC_END, renderLedgerDoc, replaceLedgerDoc } from '../src/shared/ledgerDoc'
import { posPenaltySigma } from '../src/shared/positions'

const SHARED = join(__dirname, '..', 'src', 'shared')
const SCORING_DOC = join(__dirname, '..', 'docs', 'scoring.md')

describe('상수 대장(F-07)', () => {
  it('항목마다 이름, 값, 단위, 상태, 근거, 마지막 확인, 민감도가 있다', () => {
    const names = new Set<string>()
    for (const entry of LEDGER) {
      expect(entry.name, entry.name).toMatch(/^[A-Z][A-Z0-9_]+$/)
      expect(names.has(entry.name), `이름 중복 ${entry.name}`).toBe(false)
      names.add(entry.name)
      expect(['추정', '실측', '검증됨'], entry.name).toContain(entry.status)
      expect(['민감', '보통', '미측정'], entry.name).toContain(entry.sensitivity)
      expect(entry.unit.length, entry.name).toBeGreaterThan(0)
      expect(entry.basis.length, entry.name).toBeGreaterThan(5)
      expect(entry.lastChecked.date, entry.name).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      // 세이브는 파일이나 구단 이름이 아니라 중립 이름으로 적는다
      expect(entry.lastChecked.save, entry.name).toMatch(/^시험 세이브 [A-Z]$/)
      expect(JSON.stringify(entry.value).match(/null|NaN|Infinity/), entry.name).toBeNull()
    }
    expect(LEDGER.length).toBeGreaterThan(100)
  })

  it('민감도는 측정 표에서 정해진다: 겹침이 0.8 미만이면 민감, 이상이면 보통, 표에 없으면 미측정', () => {
    for (const entry of LEDGER) {
      const measured = entry.measured
      expect(entry.sensitivity, entry.name).toBe(measured === undefined ? '미측정' : measured.overlap < SENSITIVE_BELOW ? '민감' : '보통')
      if (!measured) continue
      expect(measured.overlap, entry.name).toBeGreaterThanOrEqual(0)
      expect(measured.overlap, entry.name).toBeLessThanOrEqual(1)
      expect(Number(measured.overlap.toFixed(2)), `${entry.name}: 겹침은 소수 둘째 자리까지`).toBe(measured.overlap)
      // 겹침이 1보다 작으면 어느 탭에서 무엇을 바꿔 그랬는지 적혀 있다
      if (measured.overlap < 1) {
        expect(measured.tab, entry.name).toBeTruthy()
        expect(measured.direction, entry.name).toBeTruthy()
      }
    }
  })

  it('민감한 상수는 시험 세이브 A의 측정(FM26 4-2-3-1 프리셋)에서 겹침이 0.8 미만이었던 것이다(검사를 다시 돌려 바뀌면 이 목록과 문서를 함께 고친다)', () => {
    const sensitive = LEDGER.filter((entry) => entry.sensitivity === '민감').sort((a, b) => a.measured!.overlap - b.measured!.overlap || a.name.localeCompare(b.name))
    expect(sensitive.map((entry) => entry.name)).toEqual([
      'CA_GATE',
      'PROSPECT_MAX_AGE',
      'AGING_START_AGE',
      'GROWTH_SHARE_TABLE',
      'PLAYABLE_RATING',
      'IP_SHARE_DEFAULT',
      'PENALTY_ACCOMPLISHED_PER_POINT',
      'BETA_GROW_MIN_CA',
      'PEAK_OUTFIELD'
    ])
  })

  it('지금 값(K)은 기본값과 같고, 기본값 자체와는 따로 복사되어 있다', () => {
    for (const entry of LEDGER) expect(K[entry.name], entry.name).toEqual(entry.value)
    expect(K.GROWTH_SHARE_TABLE).not.toBe(LEDGER.find((entry) => entry.name === 'GROWTH_SHARE_TABLE')!.value)
  })
})

describe('withLedger: 파일을 고치지 않고 값을 잠깐 바꾼다(F-11 준비)', () => {
  it('바꾼 값이 계산에 반영되고, 끝나면 되돌린다', () => {
    expect(posPenaltySigma(15)).toBeCloseTo(0.4, 10)
    const inside = withLedger({ PENALTY_ACCOMPLISHED_PER_POINT: 0.16 }, () => posPenaltySigma(15))
    expect(inside).toBeCloseTo(0.8, 10)
    expect(posPenaltySigma(15)).toBeCloseTo(0.4, 10)
    expect(K.PENALTY_ACCOMPLISHED_PER_POINT).toBe(0.08)
  })

  it('예외가 나도 되돌리고, 안쪽 호출은 바깥 값으로 되돌아온다', () => {
    expect(() =>
      withLedger({ CA_GATE: 0.5 }, () => {
        throw new Error('중간에 실패')
      })
    ).toThrow('중간에 실패')
    expect(K.CA_GATE).toBe(0.85)
    withLedger({ CA_GATE: 0.5 }, () => {
      withLedger({ CA_GATE: 0.7, TIER_MIN_TOTAL: 50 }, () => {
        expect([K.CA_GATE, K.TIER_MIN_TOTAL]).toEqual([0.7, 50])
      })
      expect([K.CA_GATE, K.TIER_MIN_TOTAL]).toEqual([0.5, 60])
    })
    expect([K.CA_GATE, K.TIER_MIN_TOTAL]).toEqual([0.85, 60])
  })

  it('표 값도 바꿀 수 있고, 비동기 작업이 끝나야 되돌린다', async () => {
    const half = K.GROWTH_SHARE_TABLE.map(([age, share]): [number, number] => [age, share / 2])
    const during = await withLedger({ GROWTH_SHARE_TABLE: half }, async () => {
      await Promise.resolve()
      return K.GROWTH_SHARE_TABLE[0][1]
    })
    expect(during).toBeCloseTo(0.39, 10)
    expect(K.GROWTH_SHARE_TABLE[0][1]).toBe(0.78)
  })
})

/**
 * 수식 모듈(src/shared)에 대장 밖의 조정 상수가 없다는 검사.
 * 맨 윗줄의 `const 이름 = 숫자·숫자 배열·숫자 표`와, 안쪽의 대문자 이름 숫자 상수를 찾는다.
 * 조정 상수가 아닌 것(구조)은 아래 목록에 이유와 함께 적는다. 목록에 없는 것이 걸리면 대장(ledger.ts)으로 옮긴다.
 */
const STRUCTURAL: Record<string, string> = {
  'positions.ts:POSITION_NATURAL': '게임 숙련 척도의 최대값(20). 척도 자체라 조정 대상이 아니다',
  'depth.ts:PLAYABLE_BONUS': '주전 배정(헝가리안 방법)의 뼈대 값: 뛸 수 있는 쌍의 가중치를 언제나 양수로 만든다. 임시 주전 값(TEMPORARY_BONUS)이 이보다 낮다는 관계만 중요하다',
  'depth.ts:TIE_BREAK': '동점일 때 선수 번호 순으로 가르는 아주 작은 값(알고리즘 뼈대)',
  'tactic.ts:DAY_MS': '하루의 밀리초(단위 변환)',
  'tactic.ts:MAX_OPTIONS': '전술판 한 자리에서 보여 주는 내 선수 수(화면 줄 수, 점수에 영향 없음)',
  'insights.ts:CORE_COUNT': '진단 카드가 보여 주는 핵심 전력 인원(화면 줄 수)',
  'insights.ts:MAX_LINES': '진단 카드마다 이름을 보여 주는 최대 줄 수(화면 줄 수)',
  'dashboard.ts:OVERPAID_SHOWN': '주급 과다 의심 목록에 보여 주는 인원(화면 줄 수)',
  'dashboard.ts:SURPLUS_SHOWN': '정리 후보·임대 유망주 목록에 보여 주는 인원(화면 줄 수)',
  'dashboard.ts:TODO_RANK': '오늘 할 일을 놓는 차례(시급, 주의, 참고, 좋음). 점수가 아니라 정렬 순서다',
  'dashboard.ts:WAGE_CA_CENTER': '로그 주급 모델의 열 눈금(현재 능력 기준점). 식을 다시 매개화할 뿐이라 값을 바꿔도 적합 결과가 같다',
  'dashboard.ts:WAGE_CA_QUAD_SCALE': '로그 주급 모델의 2차항 눈금. 위와 같다',
  'club.ts:HEALTH_PER_REQUEST': '게임 플러그인이 한 번에 받는 선수 수(플러그인 PersonInfo.MaxPeople. 통신 규격)',
  'keyAttributes.ts:KEY_WEIGHT_MIN': '표에서 능력치 열을 "핵심"과 "도움"으로 묶는 경계(화면 묶음일 뿐 점수에 영향 없음)',
  'keyAttributes.ts:GROUP_WEIGHT_MIN': '스쿼드 표의 포지션 묶음에서 보여 줄 능력치를 고르는 경계(보여 줄 열만 고르고 점수에 영향 없음)',
  'pluginGates.ts:FULL_PLUGIN':'버전 문 표의 마지막 버전(모든 기능이 켜지는 플러그인 버전). 수가 아니라 버전 글자이고 표에서 따라온다',
  'korean.ts:HANGUL_FIRST': '한글 음절 유니코드 범위',
  'korean.ts:HANGUL_LAST': '한글 음절 유니코드 범위',
  'korean.ts:FINALS': '한글 받침 개수',
  'korean.ts:RIEUL': 'ㄹ 받침의 종성 번호(유니코드 한글 짜임). 받침이 ㄹ이면 "으로"가 아니라 "로"를 붙이는 규칙이다',
  'playerView.ts:WON_PER_POUND': '화면에 원화로 바꿔 보여 주는 환율(표시용 환산, 점수에 쓰이지 않는다)',
  'recommend.ts:IMPORTANT_STATUS': '계약상 입지 코드의 분류(코드 번호의 뜻이라 조정 대상이 아니다)',
  'recommend.ts:REALISM_STATUS': '계약상 입지 코드의 분류(핵심 선수 1, 중요 선수 2)',
  // 2단계(FM26 역할 체계)의 구조 상수(limits.ts). 점수 식의 조정 값이 아니라 자료의 모양과 한도다
  'limits.ts:SETTINGS_VERSION': '설정 파일 형식의 판 번호(저장 모양의 이름표). 조정 대상이 아니다',
  'limits.ts:TACTIC_SLOTS': '전술의 자리 수(선수 11명). 경기 규칙이라 조정 대상이 아니다',
  'limits.ts:TACTICS_PER_SAVE': '세이브마다 둘 수 있는 전술 수의 한도(저장 모양과 화면의 선택지. 점수에 영향 없음)',
  'limits.ts:SHARE_SCALE': '점유 시 비중의 눈금(0~100 정수). 눈금 자체라 조정 대상이 아니다. 비중의 기본값은 대장의 IP_SHARE_DEFAULT',
  'limits.ts:ROLE_WEIGHT_MAX': '역할 가중치의 최댓값(0~5 정수). 화면 입력의 범위이고, 합성 가중치의 정수 산술이 안전한 크기 안에 있게 하는 한도다',
  'limits.ts:SEARCH_MAX_ROUNDS': '전술 추천 탐색이 되풀이하는 최대 횟수(알고리즘의 끝 조건이고 시간 예산을 지키는 한도)',
  'limits.ts:TACTIC_NAME_MAX': '전술 이름의 최대 글자 수(저장 모양과 화면 입력의 한도)',
  'limits.ts:ROLE_NAME_MAX': '사용자 역할 이름의 최대 글자 수(저장 모양과 화면 입력의 한도)',
  'limits.ts:CUSTOM_ROLES_MAX': '사용자 역할의 최대 개수(설정 파일 크기의 한도)',
  'limits.ts:ROLE_BUNDLE_MAX_BYTES': '가중치 묶음 파일의 최대 크기(바깥 파일을 읽기 전에 크기를 보는 한도, N-03)',
  'limits.ts:STARS_PER_REQUEST': '게임 플러그인이 역할 별점을 한 번에 받는 선수 수(통신 규격. 플러그인의 별점 창구와 맞춘다)'
}

interface Found {
  file: string
  name: string
  init: string
}

const STRINGS = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g
const bracketDepth = (text: string): number => {
  const bare = text.replace(STRINGS, '').replace(/\/\/.*$/, '')
  return (bare.match(/[([{]/g)?.length ?? 0) - (bare.match(/[)\]}]/g)?.length ?? 0)
}

/** 맨 윗줄에서 시작하는 const 선언과 그 초기값 글 */
function topLevelConstants(file: string, source: string): Found[] {
  const lines = source.split('\n')
  const found: Found[] = []
  for (let i = 0; i < lines.length; i++) {
    const match = /^(?:export )?const ([A-Za-z_$][\w$]*)(?:\s*:\s*[^=]+?)?\s*=\s*(.*)$/.exec(lines[i])
    if (!match) continue
    let init = match[2]
    let depth = bracketDepth(init)
    let end = i
    while ((depth > 0 || init.trim() === '' || /[-+*/=,&|?:]\s*$/.test(init)) && end + 1 < lines.length) {
      end++
      init += `\n${lines[end]}`
      depth = bracketDepth(init)
    }
    found.push({ file, name: match[1], init })
    i = end
  }
  return found
}

/** 숫자 상수 표(숫자, 숫자 배열, 숫자 값 표, 숫자 집합)인가 */
function isNumericTable(init: string): boolean {
  const code = init
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/\bas\s+(?:const|readonly\s+\w+\[\]|[A-Za-z<>\[\], ]+)\s*$/g, '')
    .replace(/new (?:Set|Map)(?:<[^>]*>)?\(/g, '(')
  if (code.trimStart().startsWith('/')) return false // 정규식 글자
  if (/['"`]/.test(code)) return false
  if (/=>|\bfunction\b/.test(code)) return false
  if (/[A-Za-z_$][\w$.]*\s*(?:<[^>]*>)?\s*\(/.test(code)) return false
  return /(?<![\w.$])(?:0x[0-9a-f_]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?)(?![\w$])/i.test(code)
}

/**
 * 수식 모듈의 .ts 파일. src/shared의 하위 폴더까지 훑고, 맨 위 파일은 이름만, 하위 폴더 파일은 `폴더/이름.ts`로 적는다(구조 목록의 열쇠도 같은 꼴).
 * 대장(맨 위의 ledger.ts)은 뺀다.
 */
function sharedFiles(root: string = SHARED, prefix = ''): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return sharedFiles(join(root, entry.name), `${prefix}${entry.name}/`)
    return entry.name.endsWith('.ts') && `${prefix}${entry.name}` !== 'ledger.ts' ? [`${prefix}${entry.name}`] : []
  })
}

describe('수식 모듈에 대장 밖의 조정 상수가 없다(F-07)', () => {
  it('src/shared의 숫자 상수는 대장에 있거나 구조 목록(이유 포함)에 있다', () => {
    const outside: string[] = []
    for (const file of sharedFiles()) {
      const source = readFileSync(join(SHARED, file), 'utf8')
      for (const found of topLevelConstants(file, source)) {
        if (isNumericTable(found.init) && !(`${file}:${found.name}` in STRUCTURAL)) outside.push(`${file}:${found.name} = ${found.init.replace(/\s+/g, ' ').slice(0, 60)}`)
      }
      // 함수 안의 대문자 이름 숫자 상수도 같다
      source.split('\n').forEach((line, i) => {
        const local = /^\s+(?:const|let) ([A-Z][A-Z0-9_]{2,})\s*(?::[^=]+)?=\s*[-+]?(?:\d|\.\d)/.exec(line)
        if (local && !(`${file}:${local[1]}` in STRUCTURAL)) outside.push(`${file}:${i + 1} ${local[1]}`)
      })
    }
    expect(outside, '대장(src/shared/ledger.ts)으로 옮기거나, 조정 상수가 아니면 이 파일의 STRUCTURAL에 이유와 함께 적는다').toEqual([])
  })

  it('구조 목록에 낡은 항목이 없다(적힌 상수가 실제로 있고 숫자 상수다)', () => {
    const present = new Set<string>()
    for (const file of sharedFiles()) {
      for (const found of topLevelConstants(file, readFileSync(join(SHARED, file), 'utf8'))) if (isNumericTable(found.init)) present.add(`${file}:${found.name}`)
    }
    expect(Object.keys(STRUCTURAL).filter((key) => !present.has(key))).toEqual([])
    for (const [key, reason] of Object.entries(STRUCTURAL)) expect(reason.length, key).toBeGreaterThan(5)
  })

  it('검사가 실제로 잡는다: 대장 밖에 숫자 상수를 두면 걸린다', () => {
    const sample = ['export const MY_LIMIT = 12', 'const TABLE: Record<string, number> = {', '  a: 1,', '  b: 2', '}', "const LABEL = '12'", 'const f = (x: number) => x * 3', 'export const SET: ReadonlySet<number> = new Set([1, 2])']
    const found = topLevelConstants('x.ts', sample.join('\n'))
    expect(found.filter((each) => isNumericTable(each.init)).map((each) => each.name)).toEqual(['MY_LIMIT', 'TABLE', 'SET'])
  })

  it('검사가 src/shared의 하위 폴더에 둔 .ts까지 훑는다(하위 폴더의 상수는 `폴더/이름.ts:이름`으로 적는다)', () => {
    const root = mkdtempSync(join(tmpdir(), 'fmb-shared-'))
    try {
      mkdirSync(join(root, 'sub', 'deep'), { recursive: true })
      for (const file of ['a.ts', 'ledger.ts', 'notes.md', join('sub', 'b.ts'), join('sub', 'ledger.ts'), join('sub', 'deep', 'c.ts'), join('sub', 'data.json')]) {
        writeFileSync(join(root, file), '')
      }
      // 맨 위의 ledger.ts만 뺀다. 하위 폴더의 파일은 폴더 이름을 붙여 적는다
      expect(sharedFiles(root).sort()).toEqual(['a.ts', 'sub/b.ts', 'sub/deep/c.ts', 'sub/ledger.ts'])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('대장에 옮긴 상수가 다른 모듈에 이름만 남아 값을 복사해 두지 않았다', () => {
    // 같은 이름의 export const가 대장 밖에 또 있으면 값이 둘이 된다
    const ledgerNames = new Set<string>(LEDGER.map((entry) => entry.name as LedgerName))
    const copies: string[] = []
    for (const file of sharedFiles()) {
      for (const found of topLevelConstants(file, readFileSync(join(SHARED, file), 'utf8'))) if (ledgerNames.has(found.name)) copies.push(`${file}:${found.name}`)
    }
    expect(copies).toEqual([])
  })
})

describe('문서의 상수 목록이 대장과 맞다(N-06)', () => {
  it('docs/scoring.md의 표는 대장에서 만든 것과 같다(UPDATE_LEDGER_DOC=1이면 다시 쓴다. npm run docs:ledger)', () => {
    const doc = readFileSync(SCORING_DOC, 'utf8')
    expect(doc.includes(LEDGER_DOC_BEGIN), '문서에 시작 표지가 없다').toBe(true)
    expect(doc.includes(LEDGER_DOC_END), '문서에 끝 표지가 없다').toBe(true)
    if (process.env.UPDATE_LEDGER_DOC) {
      const next = replaceLedgerDoc(doc)
      expect(next).not.toBeNull()
      if (next !== doc) writeFileSync(SCORING_DOC, next!)
      return
    }
    const begin = doc.indexOf(LEDGER_DOC_BEGIN) + LEDGER_DOC_BEGIN.length
    const written = doc.slice(begin, doc.indexOf(LEDGER_DOC_END)).trim()
    expect(written, '문서의 상수 목록이 대장과 다르다. npm run docs:ledger로 다시 만든다').toBe(renderLedgerDoc().trim())
  })

  it('목록에는 대장의 모든 항목이 한 줄씩 있고, 값이 같다', () => {
    const rendered = renderLedgerDoc()
    for (const entry of LEDGER) expect(rendered, entry.name).toContain(`| \`${entry.name}\` |`)
    expect(renderLedgerDoc().split('\n').filter((line) => line.startsWith('| `')).length).toBe(LEDGER.length)
    expect(rendered).toContain('| `PENALTY_ACCOMPLISHED_PER_POINT` | 0.08 |')
  })

  it('민감도 칸에 측정값이 보이고, 민감한 상수는 목록에 겹침과 함께 나온다', () => {
    const rendered = renderLedgerDoc()
    for (const entry of LEDGER) {
      expect(rendered, entry.name).toContain(`| ${formatSensitivity(entry.measured)} |`)
      if (entry.sensitivity === '민감') expect(rendered, entry.name).toContain(`\`${entry.name}\`(${entry.measured!.overlap.toFixed(2)})`)
    }
    expect(formatSensitivity({ overlap: 0.07, tab: '로테이션', direction: '+20%' })).toBe('민감 0.07 (로테이션 탭, +20%)')
    expect(formatSensitivity({ overlap: 0.31, tab: '로테이션', wide: true, direction: '×2' })).toBe('민감 0.31 (로테이션 탭(넓힘), ×2)')
    expect(formatSensitivity({ overlap: 1 })).toBe('보통 1.00 (변화 없음)')
    expect(formatSensitivity(undefined)).toBe('미측정')
  })
})
