import { describe, expect, it } from 'vitest'
import { mockEditorList } from '../src/renderer/src/lib/mockWorld'
import { buildNameIndex, choseongOf, foldName, keystrokesOf, matchKeys, matchName, nameIndexFor, parseNameQuery, rankNames, type NameIndex, type NameQuery } from '../src/shared/nameSearch'

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
const FINALS = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'
/** 초성, 중성, 종성(받침 없음은 빈칸)으로 한글 음절 하나를 만든다(드문 음절을 손으로 치다 틀리지 않게) */
const compose = (initial: string, medial: string, final = ' '): string =>
  String.fromCharCode('가'.charCodeAt(0) + (INITIALS.indexOf(initial) * MEDIALS.length + MEDIALS.indexOf(medial)) * FINALS.length + FINALS.indexOf(final))

/** 글 질의를 만든다(글이 아니면 시험이 실패한다) */
function textQuery(raw: string): Extract<NameQuery, { kind: 'text' }> {
  const query = parseNameQuery(raw)
  if (query === null || query.kind !== 'text') throw new Error(`글 질의가 아닙니다: ${raw}`)
  return query
}

describe('foldName: 띄어쓰기·악센트·대소문자를 가리지 않는다', () => {
  it("띄어쓰기를 뺀다: '한 지후' = '한지후'", () => {
    expect(foldName('한 지후')).toBe('한지후')
    expect(foldName('  한   지후  ')).toBe('한지후')
    expect(foldName('한 지후')).toBe('한지후')
  })

  it('하이픈, 점, 따옴표를 뺀다', () => {
    expect(foldName('Jean-Pierre')).toBe('jeanpierre')
    expect(foldName('B. T. Hollenvik')).toBe('bthollenvik')
    expect(foldName("O'Brien")).toBe('obrien')
    expect(foldName('D’Artagnan')).toBe('dartagnan')
    expect(foldName('“Nilo” Gomez·Ruiz')).toBe('nilogomezruiz')
    expect(foldName('Anselm Reichenwald–Stoltenborg')).toBe('anselmreichenwaldstoltenborg')
  })

  it("대소문자를 가리지 않는다: 'Müller' = 'muller'", () => {
    expect(foldName('Müller')).toBe('muller')
    expect(foldName('MÜLLER')).toBe('muller')
    expect(foldName('muller')).toBe('muller')
  })

  it('악센트를 접는다: é, ü, å, ñ, ç, ğ, š', () => {
    expect(foldName('Émile')).toBe('emile')
    expect(foldName('José')).toBe('jose')
    expect(foldName('Jörgen Åkesvik')).toBe('jorgenakesvik')
    expect(foldName('Iñaki')).toBe('inaki')
    expect(foldName('Çağlar')).toBe('caglar')
    expect(foldName('Šimić')).toBe('simic')
    expect(foldName('François')).toBe('francois')
  })

  it('분해로는 떨어지지 않는 글자를 표로 접는다: ø, ł, đ, ß, æ, œ, ı', () => {
    expect(foldName('Brandtmøller')).toBe('brandtmoller')
    expect(foldName('Łukasz')).toBe('lukasz')
    expect(foldName('Đorđe')).toBe('dorde')
    expect(foldName('Straße')).toBe('strasse')
    expect(foldName('Æbleskiver')).toBe('aebleskiver')
    expect(foldName('Œuvre')).toBe('oeuvre')
    expect(foldName('Isık')).toBe('isik')
    expect(foldName('İstanbul')).toBe('istanbul')
    expect(foldName('Sigurðsson')).toBe('sigurdsson')
  })

  it('전각 글자도 같은 글자로 본다', () => {
    expect(foldName('Ｍüller')).toBe('muller')
  })

  it('한글은 음절 그대로 둔다(NFKD가 자모로 쪼개지 않는다). 한글과 로마자가 섞여도 같다', () => {
    expect(foldName('한지후')).toBe('한지후')
    expect(foldName('한지후')).toHaveLength(3)
    expect(foldName('Seol 온재')).toBe('seol온재')
    expect(foldName('ㅎㅈㅎ')).toBe('ㅎㅈㅎ')
    expect(foldName('한ㅈ')).toBe('한ㅈ')
  })

  it('빈 글과 구분만 있는 글은 빈 글이다', () => {
    expect(foldName('')).toBe('')
    expect(foldName(' - . ')).toBe('')
  })
})

describe('choseongOf: 한글 음절은 초성으로', () => {
  it("'한지후' → 'ㅎㅈㅎ'. 띄어쓰기는 뺀다", () => {
    expect(choseongOf('한지후')).toBe('ㅎㅈㅎ')
    expect(choseongOf('한 지후')).toBe('ㅎㅈㅎ')
  })

  it('열아홉 초성과 받침이 있는 음절, 경계 음절을 모두 읽는다', () => {
    expect(choseongOf('가나다라마바사아자차카타파하')).toBe('ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ')
    expect(choseongOf('까따빠싸짜')).toBe('ㄲㄸㅃㅆㅉ')
    expect(choseongOf('각')).toBe('ㄱ')
    expect(choseongOf('힣')).toBe('ㅎ')
    expect(choseongOf('가')).toBe('ㄱ')
  })

  it('나머지 글자는 foldName 꼴 그대로다', () => {
    expect(choseongOf('Müller')).toBe('muller')
    expect(choseongOf('Seol 온재')).toBe('seolㅇㅈ')
    expect(choseongOf('ㅎㅈ')).toBe('ㅎㅈ')
  })

  it('foldName 꼴과 글자 수와 자리가 같다(색인이 두 글을 같은 자리로 읽는다)', () => {
    for (const name of ['한지후', 'Müller', 'Straße', 'Seol 온재', 'Jean-Pierre', '오스발도 켈리마르 벤투리노 사우다드']) {
      expect(choseongOf(name)).toHaveLength(foldName(name).length)
    }
  })
})

describe('keystrokesOf: 한글 입력기에서 누르는 글쇠 순서', () => {
  it('음절은 초성·중성·종성 자모로 풀린다', () => {
    expect(keystrokesOf('한지후')).toBe('ㅎㅏㄴㅈㅣㅎㅜ')
    expect(keystrokesOf('하')).toBe('ㅎㅏ')
    expect(keystrokesOf('까')).toBe('ㄲㅏ')
    expect(keystrokesOf('쌍')).toBe('ㅆㅏㅇ')
  })

  it('겹모음과 겹받침은 글쇠 둘로 가른다', () => {
    expect(keystrokesOf('권')).toBe('ㄱㅜㅓㄴ')
    expect(keystrokesOf('와')).toBe('ㅇㅗㅏ')
    expect(keystrokesOf('의')).toBe('ㅇㅡㅣ')
    expect(keystrokesOf(compose('ㅎ', 'ㅏ', 'ㄵ'))).toBe('ㅎㅏㄴㅈ')
    expect(keystrokesOf(compose('ㄱ', 'ㅏ', 'ㅄ'))).toBe('ㄱㅏㅂㅅ')
  })

  it('다른 글자는 그대로이고, 홀로 선 자모도 같은 글쇠로 풀린다', () => {
    expect(keystrokesOf('muller')).toBe('muller')
    expect(keystrokesOf('seol온재')).toBe('seolㅇㅗㄴㅈㅐ')
    expect(keystrokesOf('ㅎㅈ')).toBe('ㅎㅈ')
    expect(keystrokesOf('ㅘ')).toBe('ㅗㅏ')
    expect(keystrokesOf('')).toBe('')
  })

  it('입력기가 치는 중에 보여 주는 덜 된 음절의 글쇠는 늘 이름의 글쇠 앞부분이다', () => {
    const target = keystrokesOf('한지후')
    for (const state of ['ㅎ', '하', '한', compose('ㅎ', 'ㅏ', 'ㄵ'), '한지', '한' + compose('ㅈ', 'ㅣ', 'ㅎ'), '한지후']) {
      expect(target.startsWith(keystrokesOf(state)), state).toBe(true)
    }
    expect(keystrokesOf('권').startsWith(keystrokesOf('궈'))).toBe(true)
    expect(keystrokesOf('권').startsWith(keystrokesOf('구'))).toBe(true)
  })
})

describe('parseNameQuery: 친 글을 질의로', () => {
  it('빈 글과 구분만 있는 글은 질의가 아니다', () => {
    expect(parseNameQuery('')).toBeNull()
    expect(parseNameQuery('   ')).toBeNull()
    expect(parseNameQuery(' - . ')).toBeNull()
  })

  it('숫자만 4자리 이상이면 고유 번호다. 그보다 짧거나 글이 섞이면 글이다', () => {
    expect(parseNameQuery('1030')).toEqual({ kind: 'uid', uid: 1030 })
    expect(parseNameQuery(' 12345678 ')).toEqual({ kind: 'uid', uid: 12345678 })
    expect(parseNameQuery('123')).toEqual({ kind: 'text', folded: '123', choseongOnly: false, tail: null })
    expect(parseNameQuery('12a4')).toEqual({ kind: 'text', folded: '12a4', choseongOnly: false, tail: null })
    expect(parseNameQuery('1 234')).toEqual({ kind: 'text', folded: '1234', choseongOnly: false, tail: null })
  })

  it('안전한 정수를 넘는 숫자는 번호가 아니다', () => {
    expect(parseNameQuery('99999999999999999999')?.kind).toBe('text')
  })

  it("글은 foldName을 거친다: '한 지후'와 ' Müller '", () => {
    expect(parseNameQuery('한 지후')).toEqual({ kind: 'text', folded: '한지후', choseongOnly: false, tail: null })
    expect(parseNameQuery(' Müller ')).toEqual({ kind: 'text', folded: 'muller', choseongOnly: false, tail: null })
    expect(parseNameQuery('MÜLLER')).toEqual({ kind: 'text', folded: 'muller', choseongOnly: false, tail: null })
  })

  it("홀로 선 자음만 쳤으면 초성 질의다: 'ㅎㅈㅎ', 'ㅎ'", () => {
    expect(parseNameQuery('ㅎㅈㅎ')).toEqual({ kind: 'text', folded: 'ㅎㅈㅎ', choseongOnly: true, tail: null })
    expect(parseNameQuery('ㅎ')).toEqual({ kind: 'text', folded: 'ㅎ', choseongOnly: true, tail: null })
    expect(parseNameQuery('ㅎ ㅈ')).toEqual({ kind: 'text', folded: 'ㅎㅈ', choseongOnly: true, tail: null })
  })

  it("치는 중인 끝 자음은 따로 둔다: '한ㅈ' → 앞 '한', 끝 'ㅈ'", () => {
    expect(parseNameQuery('한ㅈ')).toEqual({ kind: 'text', folded: '한', choseongOnly: false, tail: 'ㅈ' })
    expect(parseNameQuery('한 지ㅎ')).toEqual({ kind: 'text', folded: '한지', choseongOnly: false, tail: 'ㅎ' })
    expect(parseNameQuery('seolㅇ')).toEqual({ kind: 'text', folded: 'seol', choseongOnly: false, tail: 'ㅇ' })
  })

  it('끝이 음절이면 치는 중인 자음이 없다. 홀로 선 모음은 끝 자음이 아니다', () => {
    expect(parseNameQuery('한지')).toEqual({ kind: 'text', folded: '한지', choseongOnly: false, tail: null })
    expect(parseNameQuery('한ㅏ')).toEqual({ kind: 'text', folded: '한ㅏ', choseongOnly: false, tail: null })
  })
})

describe('matchName과 rankNames: 앞부분 → 가운데, 같은 무리는 현재 능력 순', () => {
  // 이름 열 개와 그 현재 능력(k 번호 = 줄 번호)
  const names = ['한지후', '서한지', '한서준', 'Müller', 'Berthold Müllerhof', 'Émile Vaubrunel', '무주한', 'Jörgen Åkesvik-Brandtmøller', '백무주', '한 지후']
  const ca = [100, 150, 120, 90, 160, 70, 130, 80, 140, 110]
  const index = buildNameIndex(names)
  const rank = (raw: string, limit = 80): number[] => rankNames(index, textQuery(raw), (k) => ca[k], limit)
  const grades = (raw: string): number[] => names.map((_, k) => matchName(index, k, textQuery(raw)))

  it('앞부분부터 맞으면 2, 가운데에서 맞으면 1, 아니면 0', () => {
    expect(grades('한')).toEqual([2, 1, 2, 0, 0, 0, 1, 0, 0, 2])
    expect(grades('muller')).toEqual([0, 0, 0, 2, 1, 0, 0, 0, 0, 0])
  })

  it('띄어쓰기와 악센트를 가리지 않고 맞는다', () => {
    expect(grades('한지후')[0]).toBe(2)
    expect(grades('한 지후')).toEqual(grades('한지후'))
    expect(grades('emile vau')[5]).toBe(2)
    expect(grades('EMILE')[5]).toBe(2)
    expect(grades('akesvik')[7]).toBe(1)
    expect(grades('brandtmoller')[7]).toBe(1)
  })

  it("초성 'ㅎㅈㅎ'은 '한지후'에 맞는다. 가운데 초성도 맞는다", () => {
    expect(grades('ㅎㅈㅎ')).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 2])
    // 서한지(ㅅㅎㅈ)에는 ㅎㅈ이 가운데에, 한지후와 한 지후에는 앞에, 무주한(ㅁㅈㅎ)에는 없다
    expect(grades('ㅎㅈ')).toEqual([2, 1, 0, 0, 0, 0, 0, 0, 0, 2])
    // 무주한(ㅁㅈㅎ)은 앞에서, 백무주(ㅂㅁㅈ)는 가운데에서 맞는다
    expect(grades('ㅁㅈ')).toEqual([0, 0, 0, 0, 0, 0, 2, 0, 1, 0])
  })

  it("치는 중 끝 자음 '한ㅈ': 한 바로 다음 글자의 초성이 ㅈ인 이름", () => {
    // 한지후(한+지), 서한지(한+지), 한 지후(한+지)에 맞고, 한서준(한+서)·무주한(끝)에는 맞지 않는다
    expect(grades('한ㅈ')).toEqual([2, 1, 0, 0, 0, 0, 0, 0, 0, 2])
    expect(grades('한ㅅ')).toEqual([0, 0, 2, 0, 0, 0, 0, 0, 0, 0])
  })

  it('치는 중 끝 자음은 맞은 글 바로 뒤에 글자가 있어야 센다(이름 끝에는 뒤 글자가 없다)', () => {
    // 무주한: '무주' 바로 다음 글자 한(ㅎ)에 맞고, '주' 다음에도 한(ㅎ)이 와서 가운데에서 맞는다
    expect(grades('무주ㅎ')[6]).toBe(2)
    expect(grades('주ㅎ')[6]).toBe(1)
    // 백무주는 '무주'가 이름 끝이라 다음 글자가 없다
    expect(grades('백무주ㅎ')[8]).toBe(0)
  })

  it('앞부분이 맞는 선수가 가운데에서 맞는 선수보다 먼저이고, 같은 무리는 현재 능력 순이다', () => {
    // '한'은 앞(한지후 100, 한서준 120, 한 지후 110)이 먼저이고 능력 순(한서준 → 한 지후 → 한지후), 그다음 가운데(서한지 150, 무주한 130) 능력 순
    expect(rank('한').map((k) => names[k])).toEqual(['한서준', '한 지후', '한지후', '서한지', '무주한'])
    // 'muller': 앞(Müller 90)이 가운데(Berthold Müllerhof 160)보다 능력이 낮아도 먼저다
    expect(rank('muller').map((k) => names[k])).toEqual(['Müller', 'Berthold Müllerhof'])
  })

  it('능력이 같으면 번호가 작은 쪽이 먼저다', () => {
    const same = rankNames(buildNameIndex(['한가', '한나', '한다']), textQuery('한'), () => 100, 10)
    expect(same).toEqual([0, 1, 2])
  })

  it('개수 상한: 상한까지만, 상한이 0 이하면 빈 목록, 가장 센 선수가 남는다', () => {
    expect(rank('한', 2).map((k) => names[k])).toEqual(['한서준', '한 지후'])
    expect(rank('한', 4).map((k) => names[k])).toEqual(['한서준', '한 지후', '한지후', '서한지'])
    expect(rank('한', 0)).toEqual([])
    expect(rank('한', -3)).toEqual([])
    expect(rank('한', 1000)).toHaveLength(5)
  })

  it('맞는 이름이 없으면 빈 목록이다', () => {
    expect(rank('zzz')).toEqual([])
    expect(rank('ㅋㅋ')).toEqual([])
  })

  it('힘이 유한하지 않은 수인 선수는 뺀다(쓰지 않는 자리)', () => {
    const power = (k: number): number => (k === 2 ? Number.NEGATIVE_INFINITY : k === 0 ? Number.NaN : ca[k])
    expect(rankNames(index, textQuery('한'), power, 80).map((k) => names[k])).toEqual(['한 지후', '서한지', '무주한'])
  })

  it('음절로 맞는 이름이 없으면 글쇠 순서로 다시 맞춘다: 입력기가 보여 주는 덜 된 음절(핝, 짛, 섲, 서주)도 이름을 찾는다', () => {
    const typed = ['한지후', '서준', '백온재', '하람', '윤하늘', '서한지', '박재후', '하나연']
    const power = [100, 90, 80, 70, 60, 150, 50, 200]
    const fit = buildNameIndex(typed)
    const found = (raw: string, limit = 80): string[] => rankNames(fit, textQuery(raw), (k) => power[k], limit).map((k) => typed[k])
    // 핝(한지를 치는 중): 핝이 든 이름은 없어서 글쇠 ㅎㅏㄴㅈ으로. 앞부분이 맞는 이름이 먼저다
    expect(found(compose('ㅎ', 'ㅏ', 'ㄵ'))).toEqual(['한지후', '서한지'])
    // 짛(한지후를 치는 중): '한' 뒤의 짛
    expect(found('한' + compose('ㅈ', 'ㅣ', 'ㅎ'))).toEqual(['한지후'])
    // 섲(서준을 치는 중): 받침 ㅈ이 다음 음절의 첫 자음이다
    expect(found(compose('ㅅ', 'ㅓ', 'ㅈ'))).toEqual(['서준'])
    // 서주(서준을 치는 중): 받침을 치기 전의 덜 된 음절
    expect(found('서주')).toEqual(['서준'])
    // 백 + 옩(ㄵ 받침): 온재를 치는 중
    expect(found('백' + compose('ㅇ', 'ㅗ', 'ㄵ'))).toEqual(['백온재'])
    // 배(백온재를 치는 중), 윤한(윤하늘을 치는 중)
    expect(found('배')).toEqual(['백온재'])
    expect(found('윤한')).toEqual(['윤하늘'])
    // 맞는 이름이 없고 글쇠로도 맞는 이름이 없으면 비어 있다
    expect(found('쀼')).toEqual([])
    expect(found('핳')).toEqual([])
    expect(found('zzz')).toEqual([])
    // 개수 상한도 같다
    expect(found(compose('ㅎ', 'ㅏ', 'ㄵ'), 1)).toEqual(['한지후'])
  })

  it('음절로 맞는 이름이 있으면 그 이름만 나온다(글쇠로 읽으면 맞는 이름이 끼어들지 않는다)', () => {
    const typed = ['한지후', '서한지', '하나연']
    const fit = buildNameIndex(typed)
    // 한: ㅎㅏㄴ은 하나연(ㅎㅏㄴㅏㅇㅕㄴ)의 앞부분이기도 하지만, 한이 든 이름이 있어서 글쇠로 다시 맞추지 않는다
    expect(rankNames(fit, textQuery('한'), () => 1, 80).map((k) => typed[k])).toEqual(['한지후', '서한지'])
    expect(rankNames(fit, textQuery('하'), () => 1, 80).map((k) => typed[k])).toEqual(['하나연'])
    // 한이 든 이름이 없을 때(둘째 자리의 하나연만 남기면) 비로소 글쇠로 맞춘다
    expect(rankNames(buildNameIndex(['하나연', '서준']), textQuery('한'), () => 1, 80)).toEqual([0])
  })

  it('matchKeys: 글쇠 순서로 앞부분과 가운데를 가르고, 한글이 없거나 초성만 친 질의는 0이다', () => {
    const fit = buildNameIndex(['한지후', '서한지', '박재후'])
    const query = textQuery(compose('ㅎ', 'ㅏ', 'ㄵ'))
    expect([0, 1, 2].map((k) => matchKeys(fit, k, query))).toEqual([2, 1, 0])
    expect(matchKeys(fit, 0, textQuery('한ㅈ'))).toBe(2)
    expect(matchKeys(fit, 0, textQuery('ㅎㅈㅎ'))).toBe(0)
    expect(matchKeys(fit, 0, textQuery('jim'))).toBe(0)
    expect(matchKeys(fit, 0, parseNameQuery('1234')!)).toBe(0)
  })

  it('색인은 글쇠 순서를 처음 필요할 때 한 번만 만든다', () => {
    const fit = buildNameIndex(['한지후'])
    expect(fit.keys).toBeUndefined()
    rankNames(fit, textQuery('한'), () => 1, 10)
    expect(fit.keys).toBeUndefined()
    rankNames(fit, textQuery('핝'), () => 1, 10)
    const built = fit.keys
    expect(built).toEqual(['ㅎㅏㄴㅈㅣㅎㅜ'])
    rankNames(fit, textQuery('핝'), () => 1, 10)
    expect(fit.keys).toBe(built)
  })

  it('입력기가 보여 주는 중간 모습마다 결과가 비지 않는다(한지후, 서준, 백온재, 하람, 윤하늘을 치는 중)', () => {
    const typed = ['한지후', '서준', '백온재', '하람', '윤하늘', '서한지', '박재후']
    const fit = buildNameIndex(typed)
    const stepsOf: Record<string, string[]> = {
      한지후: ['ㅎ', '하', '한', compose('ㅎ', 'ㅏ', 'ㄵ'), '한지', '한' + compose('ㅈ', 'ㅣ', 'ㅎ'), '한지후'],
      서준: ['ㅅ', '서', compose('ㅅ', 'ㅓ', 'ㅈ'), '서주', '서준'],
      백온재: ['ㅂ', '배', '백', '백ㅇ', '백오', '백온', '백' + compose('ㅇ', 'ㅗ', 'ㄵ'), '백온재'],
      하람: ['ㅎ', '하', '할', '하라', '하람'],
      윤하늘: ['ㅇ', '유', '윤', '윤ㅎ', '윤하', '윤한', '윤하느', '윤하늘']
    }
    for (const [name, steps] of Object.entries(stepsOf)) {
      steps.forEach((raw, at) => {
        const names = rankNames(fit, textQuery(raw), () => 1, 80).map((k) => typed[k])
        expect(names.length, `${name}을 치는 중 '${raw}'`).toBeGreaterThan(0)
        // 첫 자음만 친 때를 뺀 모든 모습은 그 이름을 맞춘다(초성 하나는 다른 이름에도 맞아 여기서는 보지 않는다)
        if (at > 0 && raw !== '하' && raw !== '윤' && raw !== '서' && raw !== '한') expect(names, `${name}을 치는 중 '${raw}'`).toContain(name)
      })
    }
  })

  it('고유 번호 질의는 이름으로 맞추지 않는다(부르는 쪽이 번호부터 찾는다)', () => {
    const uid = parseNameQuery('1234')!
    expect(uid).toEqual({ kind: 'uid', uid: 1234 })
    expect(matchName(index, 0, uid)).toBe(0)
    expect(rankNames(index, uid, () => 1, 10)).toEqual([])
  })

  it('색인의 두 글은 늘 같은 길이이고, 이름 칸이 비어도 맞지 않을 뿐이다', () => {
    const odd = buildNameIndex(['', '한지후', undefined as unknown as string])
    expect(odd.folded).toEqual(['', '한지후', ''])
    expect(odd.choseong).toEqual(['', 'ㅎㅈㅎ', ''])
    expect(rankNames(odd, textQuery('한'), () => 1, 10)).toEqual([1])
  })
})

describe('상한이 있는 선택은 전부 정렬한 것과 같다(속임 시험)', () => {
  /** 늘 같은 순서로 나오는 난수 */
  function lcg(seed: number): () => number {
    let state = seed >>> 0
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 4294967296
    }
  }
  const syllables = ['가', '나', '다', '한', '지', '후', '서', '준', '민', '재', 'ka', 'mu', 'lo', 'ér', 'ø', 'ß']
  const random = lcg(7)
  const names = Array.from({ length: 3000 }, () => Array.from({ length: 2 + Math.floor(random() * 3) }, () => syllables[Math.floor(random() * syllables.length)]).join(random() < 0.2 ? ' ' : ''))
  // 능력을 일부러 좁은 범위로 줘서 같은 값(동점)이 아주 많게 한다
  const ca = names.map(() => 60 + Math.floor(random() * 8))
  const index = buildNameIndex(names)

  it('모든 질의에서 rankNames는 전부 맞춘 뒤 (무리, 힘 내림, 번호) 순으로 자른 것과 같다', () => {
    // 핝, 섲, 서주, 짛 같은 질의는 음절로 맞는 이름이 없어서 글쇠 순서로 다시 맞춘다
    const typing = [compose('ㅎ', 'ㅏ', 'ㄵ'), compose('ㅅ', 'ㅓ', 'ㅈ'), '서주', compose('ㅈ', 'ㅣ', 'ㅎ'), '한' + compose('ㅈ', 'ㅣ', 'ㅎ'), '기']
    for (const raw of ['가', '한', '한지', 'ㅎㅈ', 'ㄱㄴ', '한ㅈ', '가ㄴ', 'ka', 'muer', 'ss', 'o', 'ㅎ', 'jim', ...typing]) {
      const query = textQuery(raw)
      for (const limit of [1, 7, 80, 5000]) {
        const rankedBy = (grade: (k: number) => 0 | 1 | 2): number[] =>
          names
            .map((_, k) => ({ k, grade: grade(k) }))
            .filter((each) => each.grade > 0)
            .sort((a, b) => b.grade - a.grade || ca[b.k] - ca[a.k] || a.k - b.k)
            .slice(0, limit)
            .map((each) => each.k)
        const literal = rankedBy((k) => matchName(index, k, query))
        const expected = literal.length > 0 ? literal : rankedBy((k) => matchKeys(index, k, query))
        expect(rankNames(index, query, (k) => ca[k], limit), `${raw} / ${limit}`).toEqual(expected)
      }
    }
    // 글쇠로 맞는 질의가 이 자료에 실제로 들어 있다(그렇지 않으면 위 비교가 글쇠 맞추기를 건드리지 못한다)
    for (const raw of typing.slice(0, 4)) {
      const query = textQuery(raw)
      expect(names.some((_, k) => matchName(index, k, query) > 0), raw).toBe(false)
      expect(rankNames(index, query, (k) => ca[k], 80).length, raw).toBeGreaterThan(0)
    }
  })
})

describe('nameIndexFor: 세이브마다 색인을 한 번만 만든다', () => {
  it('같은 owner는 같은 색인을, 다른 owner(세이브를 다시 읽음)는 새 색인을 받는다', () => {
    const names = ['한지후', 'Müller']
    const world = {}
    const first = nameIndexFor(world, names)
    expect(nameIndexFor(world, names)).toBe(first)
    expect(first.folded).toEqual(['한지후', 'muller'])
    const reread = {}
    const second = nameIndexFor(reread, names)
    expect(second).not.toBe(first)
    expect(second).toEqual(first)
  })

  it('같은 owner라도 이름 목록의 길이가 달라지면 다시 만든다', () => {
    const owner = {}
    const first: NameIndex = nameIndexFor(owner, ['한지후'])
    const grown = nameIndexFor(owner, ['한지후', 'Müller'])
    expect(grown).not.toBe(first)
    expect(grown.folded).toHaveLength(2)
  })
})

describe('지어낸 이름 10만 개에서 걸리는 시간', () => {
  /** 늘 같은 순서로 나오는 난수 */
  function lcg(seed: number): () => number {
    let state = seed >>> 0
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 4294967296
    }
  }
  const pick = <T>(random: () => number, list: readonly T[]): T => list[Math.floor(random() * list.length)]
  // 실제 사람의 이름이 우연히 나오지 않게 한다: 한글 쪽은 성을 드문 열 개만 쓰고 이름을 음절 셋(가끔 넷)으로 짓는다(실제 이름은 이름 부분이 두 글자가 거의 전부라서 같아질 수 없다).
  // 로마자 쪽은 성을 모두 지어낸 것으로 둔다(앞 이름은 흔한 것이어도 성이 지어낸 것이라 실제 사람이 될 수 없다). 글자 특징(ü·ø·ł·ć·á, 작은따옴표, 두 낱말 성, 붙임표)은 남긴다
  const FAMILY = ['한', '서', '도', '윤', '백', '차', '류', '진', '모', '설']
  const SYLLABLE = ['지', '후', '민', '재', '서', '준', '하', '람', '건', '우', '시', '온', '도', '현', '유', '찬', '이', '안', '태', '윤', '로', '운', '연', '아', '린', '채', '원', '수', '빈', '예']
  const FIRST = ['Anselm', 'Émile', 'Jörgen', 'Åke', 'Łukasz', 'Đorđe', 'Søren', 'Thibald', 'Straße', 'Iñaki', 'José', 'François', 'Çağlar', 'Šimon', 'Sigurðsson', 'Mateo', 'Luca', 'Jean-Pierre', 'Oskar', 'Nilo']
  const LAST = ['Mürvelin', 'Vaubrunel-Castagnère', 'Reichenvald', 'Åkesvik', 'Brandtmøller', 'Kovarnelski', 'Nováltor', 'Ferrovanda', 'Dos Velarinhos', "O'Dravellan", 'Eriksvold', 'Łoverska', 'Ünverat', 'Bergvöllen', 'Haalvik', 'Silvarenco', 'Rossavein', 'Ilivarić', 'De Vranckelt', 'Morevaine']

  function inventedNames(count: number): string[] {
    const random = lcg(20261129)
    return Array.from({ length: count }, () => {
      if (random() < 0.45) {
        const syllables = Array.from({ length: 3 + (random() < 0.35 ? 1 : 0) }, () => pick(random, SYLLABLE)).join('')
        return `${pick(random, FAMILY)}${syllables}`
      }
      return `${pick(random, FIRST)} ${pick(random, LAST)}`
    })
  }

  it('색인을 만드는 시간을 재고, 질의 30개가 사람이 못 느낄 만큼 빠르다(p95 50ms 미만, 최댓값 100ms 미만)', () => {
    const count = 100_000
    const names = inventedNames(count)
    const ca = names.map((_, k) => 40 + ((k * 37) % 160))

    const built = performance.now()
    const index = buildNameIndex(names)
    const buildMs = performance.now() - built
    expect(index.folded).toHaveLength(count)
    expect(buildMs, '색인을 만드는 데 너무 오래 걸린다').toBeLessThan(5000)

    const raws = [
      'a', 'e', 'murvelin', 'an', 'jo', 'lukasz', 'dorde', 'soren', 'strasse', 'o drav', 'de vranck', 'sil', 'haal',
      '백', '한지', '차온시', '찬 로', '서준', '유찬', '모 ㅈ',
      'ㅎㅈ', 'ㄱㅁㅈ', 'ㅂ', 'ㅅㅈㅎ', 'ㅇㅇ',
      '한ㅈ', '백ㅁ', '진ㅅ', '차ㅈ', 'jeanㅍ'
    ]
    // 글쇠 순서로 다시 맞추는 질의 둘(음절로 맞는 이름이 없는 덜 된 음절)을 목록에 넣는다
    raws[19] = compose('ㅎ', 'ㅏ', 'ㄵ')
    raws[24] = '한' + compose('ㅈ', 'ㅣ', 'ㅎ')
    expect(raws).toHaveLength(30)
    const queries = raws.map(textQuery)
    // 글쇠 순서는 처음 필요할 때 한 번 만든다: 그 한 번의 값
    const keysStarted = performance.now()
    rankNames(index, queries[19], (k) => ca[k], 80)
    const keysMs = performance.now() - keysStarted
    expect(index.keys).toHaveLength(count)
    // 처음 한 번은 엔진이 코드를 데우는 때라 재지 않는다
    for (const query of queries) rankNames(index, query, (k) => ca[k], 80)
    // 한 질의를 세 번 재서 가장 빠른 값을 쓴다(다른 시험이 같은 때 도는 기계의 끊김을 알고리즘 탓으로 잡지 않으려고). 첫 번째 값도 함께 적는다
    const best: number[] = []
    const first: number[] = []
    let found = 0
    for (const query of queries) {
      const runs: number[] = []
      for (let again = 0; again < 3; again++) {
        const started = performance.now()
        const result = rankNames(index, query, (k) => ca[k], 80)
        runs.push(performance.now() - started)
        found += result.length
      }
      first.push(runs[0])
      best.push(Math.min(...runs))
    }
    expect(found).toBeGreaterThan(0)
    const sorted = [...best].sort((a, b) => a - b)
    const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1]
    const max = sorted[sorted.length - 1]
    const sortedFirst = [...first].sort((a, b) => a - b)
    console.log(
      `[nameSearch] 이름 ${count.toLocaleString('en-US')}개: 색인 ${buildMs.toFixed(0)}ms, 글쇠 순서 만들기(처음 한 번) ${keysMs.toFixed(0)}ms, 질의 30개(가장 빠른 값) p95 ${p95.toFixed(1)}ms 최댓값 ${max.toFixed(1)}ms, ` +
        `(첫 번째 값) p95 ${sortedFirst[Math.ceil(0.95 * sortedFirst.length) - 1].toFixed(1)}ms 최댓값 ${sortedFirst[sortedFirst.length - 1].toFixed(1)}ms`
    )
    expect(p95).toBeLessThan(50)
    expect(max).toBeLessThan(100)
  })
})

describe('미리보기 목업의 에디터 목록(mockEditorList)이 같은 함수로 맞춘다', () => {
  const names = (search: string): string[] => mockEditorList(search, false).items.map((item) => item.name)

  it('찾는 글이 없으면 내 팀 선수들, 세이브가 없으면 읽지 못했다는 답이다', () => {
    const mine = mockEditorList('', false)
    expect(mine.ok).toBe(true)
    expect(mine.items).toHaveLength(24)
    expect(mockEditorList('   ', false).items).toHaveLength(24)
    expect(mockEditorList('한', true)).toMatchObject({ ok: false, items: [] })
  })

  it('띄어쓰기와 악센트와 대소문자를 가린다: 목업의 긴 로마자 이름 둘', () => {
    expect(names('emile vaubrunel')).toEqual(['Émile Vaubrunel-Castagnère'])
    expect(names('JORGEN akesvik')).toEqual(['Jörgen Åkesvik-Brandtmøller'])
    expect(names('brandtmoller')).toEqual(['Jörgen Åkesvik-Brandtmøller'])
  })

  it('초성과 치는 중 끝 자음으로 찾고, 맞는 이름은 모두 한글 이름이다', () => {
    const initials = names('ㅎㅈ')
    expect(initials.length).toBeGreaterThan(1)
    expect(initials.every((name) => choseongOf(name).includes('ㅎㅈ'))).toBe(true)
    // '한ㅈ': 한 바로 다음 글자의 초성이 ㅈ이다(한지후, 한준서)
    const typing = names('한ㅈ')
    expect(typing.length).toBeGreaterThan(0)
    expect(typing.every((name) => choseongOf(name).startsWith('ㅎㅈ'))).toBe(true)
    expect(typing.some((name) => name.startsWith('한준'))).toBe(true)
    expect(typing.some((name) => name.startsWith('한지'))).toBe(true)
    expect(typing.some((name) => name.startsWith('한서'))).toBe(false)
  })

  it("입력기가 치는 중에 보여 주는 덜 된 음절(핝, 짛, 서주)도 빈 목록이 아니다", () => {
    const typingOf = (raw: string, keys: string): void => {
      const found = names(raw)
      expect(found.length, raw).toBeGreaterThan(0)
      expect(found.every((name) => keystrokesOf(foldName(name)).includes(keys)), raw).toBe(true)
    }
    typingOf(compose('ㅎ', 'ㅏ', 'ㄵ'), 'ㅎㅏㄴㅈ')
    typingOf('한' + compose('ㅈ', 'ㅣ', 'ㅎ'), 'ㅎㅏㄴㅈㅣㅎ')
    typingOf('서주', 'ㅅㅓㅈㅜ')
    expect(names('한' + compose('ㅈ', 'ㅣ', 'ㅎ'))).toContain('한지후')
    // 한지후를 치는 중의 모든 모습이 비지 않는다
    for (const state of ['ㅎ', '하', '한', compose('ㅎ', 'ㅏ', 'ㄵ'), '한지', '한' + compose('ㅈ', 'ㅣ', 'ㅎ'), '한지후']) expect(names(state).length, state).toBeGreaterThan(0)
  })

  it('앞부분이 맞는 선수가 먼저이고 같은 무리는 현재 능력 순이며 80명을 넘기지 않는다', () => {
    const items = mockEditorList('한', false).items
    expect(items.length).toBeGreaterThan(0)
    expect(items.length).toBeLessThanOrEqual(80)
    const prefix = items.filter((item) => foldName(item.name).startsWith('한'))
    // 앞부분이 맞는 선수들이 목록의 앞쪽에 한 덩어리로 있다
    expect(items.slice(0, prefix.length).every((item) => foldName(item.name).startsWith('한'))).toBe(true)
    expect(prefix.map((item) => item.ca)).toEqual([...prefix.map((item) => item.ca)].sort((a, b) => b - a))
  })

  it('숫자만 4자리 이상이면 그 고유 번호의 선수 한 명이다', () => {
    const items = mockEditorList('1030', false).items
    expect(items).toHaveLength(1)
    expect(items[0].uid).toBe(1030)
    expect(mockEditorList('9999999', false).items).toEqual([])
  })
})
