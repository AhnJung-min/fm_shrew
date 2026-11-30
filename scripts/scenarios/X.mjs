/*
  단위 X(설명: 점수 풀이, 계산 방법 창, 전술판 화면의 말, 설정의 용어 풀이)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/X.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 keys-로 시작하는 것은 단언(펼치기 한 번, 총점과 합계식, 접힌 줄 높이, 대비, 창 닫기, 표준편차가 창 안에만 있음)이고,
  photo-로 시작하는 것은 증거 사진이다. 단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다. 사진마다 브라우저 문제(콘솔 오류 등)가 json의 problems에 적힌다.
  사진 걸음은 옛 화면(앞)과 새 화면(뒤)에서 같은 이름의 사진이 나오도록 두 쪽에서 모두 듣는 선택자와 걸음만 쓴다(앞뒤 견주기). 단언은 새 화면에서만 돈다.
  미리보기 자료에는 '정보 없음'으로 보통 처리된 항목이 없어서, 빗금 막대는 같은 CSS 클래스를 가진 표본 줄을 화면에 더해 보고 잰다(photo-targets-unknown, keys-breakdown의 대비).
*/

const SIZES = ['1304x800', '960x700']
const THEMES = ['blue', 'black']
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
/**
 * 주소. 영입 후보의 처음 보기는 추천 순서(줄 카드)인데 이 묶음은 표 위의 접힌 점수 풀이를 보는 시나리오라, 보기 방식(view=)을 따로 주지 않으면 표 보기로 연다.
 */
const url = (screen, ...queries) => {
  const given = queries.filter(Boolean)
  const query = (given.some((each) => each.startsWith('view=')) ? given : [...given, 'view=table']).join('&')
  return `/?${query}#${screen}`
}

/** 화면 안에서 대비비(WCAG)를 재는 도우미: 색 글자를 1x1 캔버스에 겹쳐 칠해 읽는다(color-mix, 반투명 바탕도 맞게 읽힌다) */
const CONTRAST = `
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  const paint = (layers) => {
    pen.clearRect(0, 0, 1, 1)
    for (const css of layers) { pen.fillStyle = css; pen.fillRect(0, 0, 1, 1) }
    const data = pen.getImageData(0, 0, 1, 1).data
    return [data[0], data[1], data[2]]
  }
  const lum = (rgb) => {
    const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
`

/** 영입 후보 표의 첫 줄(이름 칸이 고정 칸이라 표가 가로로 밀리지 않는다)을 누른다 */
const PICK_FIRST_ROW = [
  { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
  { click: '.table-scroll tbody tr.row td.sticky-col' },
  { wait: { until: "document.querySelector('.reco-toggle, .bd-toggle') !== null" } }
]
/** 자유 계약 선수(지어낸 자료의 1028번: 주급을 어림해서 비용 줄에 '추정'이 붙는다)의 줄을 고른다. 첫 줄이 누구인지는 쓰는 역할 체계에 따라 달라진다 */
const PICK_FREE_AGENT = [
  { wait: { until: "document.querySelector('.ptable tbody tr.row[data-uid=\"1028\"]') !== null", timeout: 8000 } },
  { click: 'tr.row[data-uid="1028"] td.sticky-col' },
  { wait: { until: "document.querySelector('.reco-toggle, .bd-toggle') !== null" } }
]

/** 접혀 있을 때만 점수 풀이를 편다(앞 화면은 .reco-toggle, 뒤 화면은 .bd-toggle. 장면 열쇠로 이미 열려 있으면 그대로 둔다) */
const OPEN_BREAKDOWN = [
  { eval: "(() => { const button = document.querySelector('.reco-toggle[aria-expanded=\"false\"], .bd-toggle[aria-expanded=\"false\"]'); if (button) button.click() })()" },
  { wait: { until: "document.querySelector('.reco-body, .bd-body') !== null" } },
  { wait: 200 }
]

/** 값을 몰라 보통으로 본 줄의 표본: 맨 위 줄을 복제해 빗금 막대와 '정보 없음, 보통으로 봄 5 / 10' 줄을 만든다(미리보기 자료에는 그런 항목이 없다) */
const ADD_UNKNOWN_ROW = `(() => {
  const list = document.querySelector('.bd-rows')
  const row = list.firstElementChild.cloneNode(true)
  row.className = 'bd-row bd-row-unknown'
  row.querySelector('.bd-label').textContent = '신뢰성'
  row.querySelector('.bd-bar').className = 'bd-bar bd-bar-unknown'
  row.querySelector('.bd-fill').style.width = '50%'
  row.querySelector('.bd-points').innerHTML = '<span class="bd-points-word">정보 없음, 보통으로 봄 </span><span class="num">5 / 10</span>'
  row.querySelector('.bd-note').textContent = '숨은 능력치를 읽지 못해 보통으로 보았습니다.'
  list.appendChild(row)
  row.scrollIntoView({ block: 'nearest' })
})()`

const MOVE_MOUSE_AWAY = { hover: { x: 3, y: 3 } }

/** 걸음을 크기 × 테마마다 되풀이해 사진 한 묶음(scenario)으로 만든다 */
const photo = (name, sizes, make) => ({
  name: `photo-${name}`,
  steps: sizes.flatMap((size) => THEMES.flatMap((theme) => [{ viewport: size }, ...make(theme), MOVE_MOUSE_AWAY, { wait: 150 }, { shot: `${size}-${theme}` }]))
})

/** 전술판 화면을 연다(자리와 옆 패널이 그려질 때까지) */
const OPEN_TACTICS = [
  { goto: '/#tactics', fresh: true },
  { wait: { until: "document.querySelector('.tb-slot') !== null && document.querySelector('.sp') !== null", timeout: 8000 } },
  { wait: 200 }
]
const WAIT_BOARD = { wait: { until: "document.querySelector('.tb-slot') !== null && document.querySelector('.sp') !== null", timeout: 8000 } }

const photos = [
  // 영입 후보: 한 줄만 접힌 점수 풀이
  photo('targets-folded', SIZES, (theme) => [{ goto: url('targets', themeQuery(theme)), fresh: true }, ...PICK_FIRST_ROW]),
  // 영입 후보: 펼친 점수 풀이(뒤 화면은 ?scene=breakdown-open으로 처음부터 열려 있다)
  photo('targets-open', SIZES, (theme) => [{ goto: url('targets', 'scene=breakdown-open', themeQuery(theme)), fresh: true }, ...PICK_FIRST_ROW, ...OPEN_BREAKDOWN]),
  // 계산 방법 창(뒤 화면은 ?scene=method로 창이 처음부터 열린다. 앞 화면에는 같은 글이 펼친 풀이 안의 접이식이라, 줄을 골라 풀이를 펴고 접이식을 연다)
  photo('targets-method', ['1304x800'], (theme) => [
    { goto: url('targets', 'scene=method', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
    { eval: "if (!document.querySelector('dialog[open]')) document.querySelector('.table-scroll tbody tr.row td.sticky-col')?.click()" },
    { wait: { until: "document.querySelector('dialog[open]') !== null || document.querySelector('.reco-toggle-name') !== null" } },
    { eval: "if (!document.querySelector('dialog[open]')) document.querySelector('.reco-toggle')?.click()" },
    { wait: { until: "document.querySelector('dialog[open]') !== null || document.querySelector('.reco-body') !== null" } },
    { eval: "(() => { const summary = document.querySelector('.reco-explain summary'); if (summary && !summary.parentElement.open) summary.click() })()" },
    { wait: 300 }
  ]),
  // 계산 방법 창의 아래쪽(점수 차이를 재는 눈금, 등급, 영입 현실성, 비용 기준): 창 안을 끝까지 내려서 본다. 새 화면에서만 있어 앞 사진은 없다
  photo('targets-method-end', ['1304x800'], (theme) => [
    { goto: url('targets', 'scene=method', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('dialog[open]') !== null" } },
    { eval: "document.querySelector('dialog[open] .float-dialog-panel').scrollTop = 99999" },
    { wait: 300 }
  ]),
  // 값을 몰라 보통으로 본 줄의 표본(빗금 막대): 새 화면에서만 의미가 있어 앞 사진은 없다
  photo('targets-unknown', ['1304x800'], (theme) => [
    { goto: url('targets', 'scene=breakdown-open', themeQuery(theme)), fresh: true },
    ...PICK_FIRST_ROW,
    ...OPEN_BREAKDOWN,
    { eval: ADD_UNKNOWN_ROW },
    { wait: 150 }
  ]),
  // 전술판: 고른 자리의 보강 필요도 풀이를 편 모습
  photo('tactics-slot', ['1304x800'], (theme) => [
    { goto: url('tactics', themeQuery(theme)), fresh: true },
    WAIT_BOARD,
    { click: '.sp-reason .text-btn' },
    { wait: { until: "document.querySelector('.sp .bd-body') !== null" } },
    { wait: 200 }
  ]),
  // 전술판 전체(자리의 적합도와 보강 필요도 띠, 고른 자리의 내 선수와 영입 후보)
  photo('tactics-pitch', ['1304x800'], (theme) => [{ goto: url('tactics', themeQuery(theme)), fresh: true }, WAIT_BOARD, { wait: { until: "document.querySelector('.sp-cand') !== null", timeout: 8000 } }, { wait: 200 }]),
  // 범위로 나온 능력치가 섞인 적합도의 표본(점선 밑줄): 미리보기 자료에는 그런 선수가 없어 몇 숫자에 같은 CSS 클래스를 더해 본다
  photo('tactics-estimate', ['1304x800'], (theme) => [
    { goto: url('tactics', themeQuery(theme)), fresh: true },
    WAIT_BOARD,
    {
      eval: "(() => { for (const el of [...document.querySelectorAll('.tb-fit-num')].slice(0, 3)) el.classList.add('tp-est'); for (const el of [...document.querySelectorAll('.score-block > span')].slice(0, 2)) el.classList.add('tp-est') })()"
    },
    { wait: 200 }
  ]),
  // 전술 분석의 계산 방법 창
  photo('tactics-method', ['1304x800'], (theme) => [
    { goto: url('tactics', themeQuery(theme)), fresh: true },
    WAIT_BOARD,
    { click: { selector: '.sp-foot .btn', text: '전술 분석' } },
    { wait: { until: "document.querySelector('.tactic-head .btn') !== null" } },
    { eval: "document.querySelector('.tactic-head .btn')?.click()" },
    { wait: { until: "document.querySelector('dialog[open]') !== null" } },
    { wait: 200 }
  ]),
  // 설정: 용어 풀이 구역
  photo('settings-glossary', ['1304x800'], (theme) => [
    { goto: url('settings', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.settings') !== null" } },
    { eval: "document.querySelector('.gloss-panel')?.scrollIntoView({ block: 'start' })" },
    { wait: 200 }
  ])
]

/** 표의 고른 줄이 가진 추천 점수(정수로 보이는 값) */
const TABLE_SCORE = "parseInt(document.querySelector('tbody tr.row.selected td:nth-child(2)').textContent, 10)"
/** 어려운 통계 말('표준편차', 'σ')이 이 문서에 보이는 글 어디에도(닫힌 접이식과 숨은 글까지) 없다 */
const NO_STATS_WORDS = "!document.body.textContent.includes('표준편차') && !document.body.textContent.includes('σ')"
const DIALOG = "document.querySelector('dialog[open]')"

/** 풀이를 펴고 한 테마에서 재는 단언들 */
const breakdownChecks = (size, theme) => [
  { viewport: size },
  { goto: url('targets', themeQuery(theme)), fresh: true },
  ...PICK_FREE_AGENT,
  { assert: "document.querySelector('.bd-toggle').getAttribute('aria-expanded') === 'false' && document.querySelector('.bd-body') === null", message: `${size} ${theme}: 처음에는 접힌 한 줄뿐이다` },
  { assert: "document.querySelector('.bd-head').getBoundingClientRect().height <= 44", message: `${size} ${theme}: 접힌 줄 높이가 44px 이하다` },
  { measure: { name: `folded-height-${size}-${theme}`, eval: "document.querySelector('.bd-head').getBoundingClientRect().height" } },
  { assert: "/^점수를 가장 많이 깎은 항목: .+ \\d+(\\.\\d)? \\/ \\d+(\\.\\d)?$/.test(document.querySelector('.bd-loss').textContent.trim())", message: `${size} ${theme}: 접힌 줄에 '점수를 가장 많이 깎은 항목: 이름 받은 점수 / 만점'이 있다` },
  { assert: "getComputedStyle(document.querySelector('.bd-total')).color === getComputedStyle(document.querySelector('.bd-title')).color", message: `${size} ${theme}: 총점에는 등급 색을 입히지 않았다(제목과 같은 글자색)` },
  { assert: NO_STATS_WORDS, message: `${size} ${theme}: 접힌 줄에 표준편차와 σ가 없다` },
  { assert: "document.querySelectorAll('.reco [title]').length === 0", message: `${size} ${theme}: 점수 풀이에 기본 풍선(title)이 남아 있지 않다` },
  // 960 폭에서는 옛 선수 정보 창(물결 4가 붙는 창으로 바꾼다)이 오른쪽 절반을 덮어서, 한 줄의 가운데가 아니라 왼쪽 꺾쇠를 누른다
  { click: '.bd-chevron' },
  { assert: "document.querySelector('.bd-body') !== null && document.querySelector('.bd-toggle').getAttribute('aria-expanded') === 'true'", message: `${size} ${theme}: 한 번 눌러 펼쳐진다` },
  { assert: "document.querySelectorAll('.bd-body details, .bd-body summary, .bd-body [aria-expanded], .bd-body [aria-haspopup]').length === 0", message: `${size} ${theme}: 펼친 안에는 다시 펼치는 곳이 없다` },
  { assert: "document.querySelectorAll('.bd-row').length === 6", message: `${size} ${theme}: 항목 줄이 여섯이다` },
  { assert: "document.querySelectorAll('.bd-cols').length === 1 && document.querySelector('.bd-cols').textContent.includes('받은 점수 / 만점')", message: `${size} ${theme}: 목록 머리 '항목, 받은 점수 / 만점'은 한 번만 적혔다` },
  {
    assert: "(() => { const note = getComputedStyle(document.querySelector('.bd-note')).color; return [...document.querySelectorAll('.bd-row-counted .bd-fill')].length > 0 && [...document.querySelectorAll('.bd-row-counted .bd-fill')].every((fill) => getComputedStyle(fill).backgroundColor === note) })()",
    message: `${size} ${theme}: 막대는 보조 글자색 하나(중립색)다`
  },
  {
    assert: `(() => {
      const end = document.querySelector('.bd-sum').textContent.trim()
      return end === document.querySelector('.bd-total').textContent.trim() && Number(end).toFixed(0) === String(${TABLE_SCORE})
    })()`,
    message: `${size} ${theme}: 풀이의 총점과 합계식의 끝 값이 같고, 표의 총점(정수로 맞춘 값)과도 같다`
  },
  {
    assert: `(() => {
      const text = document.querySelector('.bd-formula').textContent.replace(/\\s+/g, ' ').trim()
      const match = /^항목 합 ([\\d.]+)(?: × .+? ([\\d.]+))? = ([\\d.]+)$/.exec(text)
      if (!match) return false
      const [base, factor, total] = [Number(match[1]), match[2] === undefined ? 1 : Number(match[2]), Number(match[3])]
      const sum = [...document.querySelectorAll('.bd-row .bd-points .num')].map((el) => el.textContent.trim()).filter((value) => value !== '제외').reduce((all, value) => all + Number(value.split('/')[0]), 0)
      return Math.abs(base * factor - total) <= 0.06 && Math.abs(sum - base) <= 0.4
    })()`,
    message: `${size} ${theme}: 합계식이 맞다(항목 합 × 보정 = 총점, 항목 점수를 더한 값이 항목 합과 맞다)`
  },
  { assert: "document.querySelector('.bd-line').textContent.includes('상위 5%까지 강력 추천') && document.querySelector('.bd-line').textContent.includes('20%까지 추천') && document.querySelector('.bd-line').textContent.includes('50%까지 고려')", message: `${size} ${theme}: 등급 한 문장이 대장의 5%, 20%, 50%를 쓴다` },
  { assert: NO_STATS_WORDS, message: `${size} ${theme}: 펼친 풀이에도 표준편차와 σ가 없다` },
  {
    assert: "[...document.querySelectorAll('.bd-row .bd-est .ui-tag')].map((el) => el.textContent.trim()).join(',') === '추정' && document.querySelector('.bd-est').closest('.bd-row').querySelector('.bd-label').textContent.trim() === '비용 부담'",
    message: `${size} ${theme}: 자유 계약 선수의 어림 주급으로 셈한 비용 줄에 '추정' 태그가 하나 붙는다`
  },
  {
    assert: `(() => {
      ${CONTRAST}
      const base = getComputedStyle(document.querySelector('.reco')).backgroundColor
      const tags = [...document.querySelectorAll('.bd-flag, .bd-est .ui-tag')]
      return tags.length >= 2 && tags.every((tag) => {
        const style = getComputedStyle(tag)
        return ratio(paint([style.color]), paint([base, style.backgroundColor])) >= 4.5
      })
    })()`,
    message: `${size} ${theme}: 등급 태그와 추정 태그의 글자 대비가 모두 4.5 이상이다`
  },
  { eval: ADD_UNKNOWN_ROW },
  {
    assert: `(() => {
      ${CONTRAST}
      const fill = document.querySelector('.bd-bar-unknown .bd-fill')
      const stripe = getComputedStyle(fill).backgroundImage.match(/(rgba?\\([^)]*\\)|color\\([^)]*\\))/)[1]
      const track = getComputedStyle(fill.parentElement).backgroundColor
      const base = getComputedStyle(document.querySelector('.bd-body')).backgroundColor
      return ratio(paint([stripe]), paint([base, track])) >= 3
    })()`,
    message: `${size} ${theme}: 빗금 막대의 대비가 3 이상이다`
  },
  { assert: "document.querySelector('.bd-row-unknown .bd-points').textContent.replace(/\\s+/g, ' ').trim() === '정보 없음, 보통으로 봄 5 / 10'", message: `${size} ${theme}: 값을 몰라 보통으로 본 줄은 '정보 없음, 보통으로 봄 5 / 10'이다` }
]

const keys = [
  {
    name: 'keys-breakdown',
    steps: SIZES.flatMap((size) => THEMES.flatMap((theme) => breakdownChecks(size, theme)))
  },
  {
    name: 'keys-method-window',
    viewport: '1304x800',
    steps: [
      { goto: url('targets'), fresh: true },
      ...PICK_FIRST_ROW,
      { assert: NO_STATS_WORDS, message: '창을 열기 전에는 표준편차와 σ가 문서 어디에도 없다' },
      { click: '.bd-toggle' },
      { assert: "document.querySelector('.bd-more') !== null && document.querySelector('.bd-more').textContent.trim() === '계산 방법'", message: '펼치면 머리에 계산 방법 단추가 보인다' },
      { click: '.bd-more' },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${DIALOG}.textContent.includes('표준편차')`, message: '계산 방법 창 안에는 점수 차이를 재는 눈금(표준편차) 설명이 있다' },
      { assert: `${DIALOG}.textContent.includes('상위 5%는 강력 추천')`, message: '창 안에 등급 설명이 있다' },
      { assert: `${DIALOG}.contains(document.activeElement) && document.activeElement.textContent.trim() === '닫기'`, message: '창이 열리면 처음 초점이 닫기 단추에 있다' },
      { assert: "document.querySelectorAll('dialog[open]').length === 1", message: '창은 하나만 열렸다' },
      { key: 'Escape' },
      { assert: `${DIALOG} === null`, message: 'Esc로 창이 닫힌다' },
      { assert: "document.activeElement === document.querySelector('.bd-more')", message: '닫으면 초점이 계산 방법 단추로 돌아간다' },
      { assert: NO_STATS_WORDS, message: '창을 닫으면 표준편차와 σ가 문서에서 다시 사라진다' },
      { key: 'Enter' },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${DIALOG} !== null`, message: '키보드(Enter)로도 열린다' },
      { click: { selector: 'dialog[open] button', text: '닫기' } },
      { assert: `${DIALOG} === null && document.activeElement === document.querySelector('.bd-more')`, message: '닫기 단추로 닫아도 초점이 단추로 돌아간다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-scenes',
    viewport: '1304x800',
    steps: [
      { goto: url('targets', 'scene=breakdown-open'), fresh: true },
      ...PICK_FIRST_ROW,
      { assert: "document.querySelector('.bd-body') !== null", message: '?scene=breakdown-open: 줄을 고르면 풀이가 처음부터 펼쳐져 있다' },
      { goto: url('targets', 'scene=method'), fresh: true },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${DIALOG}.textContent.includes('표준편차')`, message: '?scene=method: 계산 방법 창이 처음부터 열려 있다' },
      { key: 'Escape' },
      { assert: `${DIALOG} === null`, message: '장면으로 연 창도 Esc로 닫힌다' }
    ]
  },
  {
    name: 'keys-tactics',
    viewport: '1304x800',
    steps: [
      ...OPEN_TACTICS,
      { assert: NO_STATS_WORDS, message: '전술판에 표준편차와 σ가 보이지 않는다' },
      { assert: "document.querySelectorAll('.tb-slot').length === 11", message: '경기장에 자리가 열하나다' },
      { assert: "[...document.querySelectorAll('.tb-fit-num, .score-block, .option-score')].every((el) => !el.textContent.includes('~'))", message: '적합도 숫자 앞에 물결표가 없다(어림은 점선 밑줄)' },
      {
        assert: "[...document.querySelectorAll('.tb-slot')].every((el) => /보강 필요도 \\d+점 (시급|보강 권장|보통|충분)/.test(el.getAttribute('aria-label')) && /(시급|보강 권장|보통|충분)$/.test(el.getAttribute('data-tip')))",
        message: '자리 왼쪽 띠의 색(보강 필요도 단계)은 색만으로 알리지 않는다: 낭독 이름과 풍선에 단계 낱말이 있다'
      },
      { assert: "document.querySelector('.sp-need .ui-tag') !== null && /^\\d+$/.test(document.querySelector('.sp-need-num').textContent.trim())", message: '고른 자리의 보강 필요도는 정수와 수준 태그다' },
      { assert: "document.querySelectorAll('.tb-slot [title], .sp [title]').length === 0", message: '전술판에 기본 풍선(title)이 남아 있지 않다' },
      { assert: "document.querySelector('.sp .bd-body') === null && document.querySelector('.sp-reason .text-btn') !== null", message: '점수 풀이는 접혀 있고 까닭 문장 끝에 여는 단추가 있다' },
      { click: '.sp-reason .text-btn' },
      { wait: { until: "document.querySelector('.sp .bd-body') !== null" } },
      { assert: "document.querySelectorAll('.sp .bd-row').length === 4", message: '점수 풀이를 열면 보강 필요도의 항목 넷이 나온다' },
      { assert: "document.querySelector('.sp .bd-cols').textContent.includes('더한 점수 / 최대')", message: '목록 머리가 더한 점수 / 최대다' },
      { assert: "document.querySelector('.sp .bd-total').textContent.trim() === document.querySelector('.sp-need-num').textContent.trim()", message: '풀이의 총점이 머리 띠의 보강 필요도와 같은 정수다' },
      { assert: "document.querySelector('.sp .bd-flag') !== null", message: '풀이 머리에 수준 태그가 있다' },
      { assert: "/주전 적합도 [\\d.]+점/.test(document.querySelector('.sp-facts').textContent)", message: '풀이 위에 주전 적합도와 기준 평균의 사실 줄이 있다' },
      { assert: NO_STATS_WORDS, message: '자리 풀이를 펴도 표준편차와 σ가 보이지 않는다' },
      // 자리마다 풀이가 새로 시작한다: 한 자리의 풀이를 편 뒤 다른 자리를 누르면 그 자리의 풀이는 접힌 채로 열린다
      { eval: "window.__firstSlot = document.querySelector('.sp').getAttribute('aria-label')" },
      { click: { selector: '.tb-slot', nth: 3 } },
      { wait: { until: "document.querySelector('.sp') !== null && document.querySelector('.sp').getAttribute('aria-label') !== window.__firstSlot" } },
      { assert: "document.querySelector('.sp .bd-body') === null && document.querySelector('.sp-reason .text-btn') !== null", message: '다른 자리를 누르면 그 자리의 풀이는 접힌 채로 열린다' },
      // 전술 분석(줄별 평균, 보강이 급한 자리 순서)과 계산 방법 창
      { click: { selector: '.sp-foot .btn', text: '전술 분석' } },
      { wait: { until: "document.querySelector('.tactic-panel') !== null" } },
      { assert: "document.querySelectorAll('.need-row .need-badge .ui-tag').length === document.querySelectorAll('.need-row').length && document.querySelectorAll('.need-row').length === 11", message: '보강이 급한 자리 순서의 필요도도 숫자와 태그다' },
      { assert: "document.querySelector('.tactic-summary details, .need-list details, .tactic-panel details') === null", message: '전술 분석에는 접이식이 없다(계산 방법은 창이다)' },
      { assert: "document.querySelectorAll('.tactic-panel [title]').length === 0", message: '전술 분석에 기본 풍선(title)이 남아 있지 않다' },
      { assert: NO_STATS_WORDS, message: '전술 분석에 표준편차와 σ가 보이지 않는다' },
      { click: '.tactic-head .btn' },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${DIALOG}.textContent.includes('표준편차') && ${DIALOG}.textContent.includes('보강 필요도')`, message: '전술 분석의 계산 방법 창에 점수 차이를 재는 눈금(표준편차)과 보강 필요도의 짜임이 있다' },
      { key: 'Escape' },
      { assert: `${DIALOG} === null && document.activeElement === document.querySelector('.tactic-head .btn')`, message: 'Esc로 닫히고 초점이 계산 방법 단추로 돌아간다' },
      { assert: NO_STATS_WORDS, message: '창을 닫으면 표준편차와 σ가 다시 사라진다' },
      // 급한 자리 순서에서 자리를 누르면 그 자리의 패널로 돌아간다
      { eval: "window.__needName = document.querySelectorAll('.need-row .need-row-name')[2].textContent.trim()" },
      { click: { selector: '.need-row', nth: 2 } },
      { wait: { until: "document.querySelector('.sp') !== null" } },
      { assert: "document.querySelector('.sp-big').textContent.trim() === window.__needName", message: '급한 자리 순서에서 자리를 누르면 그 자리의 패널이 열린다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-settings',
    viewport: '1304x800',
    steps: [
      { goto: url('settings'), fresh: true },
      { wait: { until: "document.querySelector('.gloss-panel') !== null" } },
      { assert: "document.querySelectorAll('.gloss-item').length === 14", message: '용어 풀이에 낱말 사전의 열네 낱말이 모두 있다' },
      {
        assert: "[...document.querySelectorAll('.gloss-word')].slice(0, 6).map((el) => el.textContent.trim()).join(',') === '적합도,보강 필요도,추천 점수,잉여 점수,체급,기준 주전'",
        message: '여섯 낱말이 먼저 나온다'
      },
      { assert: "[...document.querySelectorAll('.gloss-item')].every((item) => item.querySelector('.gloss-short').textContent.trim().endsWith('.'))", message: '낱말마다 한 문장 풀이가 있다' },
      { assert: "document.querySelectorAll('.gloss-more').length === 3", message: '자세히는 긴 풀이가 있는 낱말(적합도, 보강 필요도, 추천 점수)에만 있다' },
      { assert: "[...document.querySelectorAll('.gloss-word')].some((el) => el.textContent.trim() === '공 소유 시') && [...document.querySelectorAll('.gloss-word')].some((el) => el.textContent.trim() === '공 미소유 시')", message: '두 국면은 게임 낱말(공 소유 시, 공 미소유 시)이다' },
      { assert: NO_STATS_WORDS, message: '설정 화면 어디에도 표준편차와 σ가 없다(자세히를 열기 전에도 닫힌 글까지)' },
      { eval: "document.querySelector('.gloss-more summary').click()" },
      { assert: "document.querySelector('.gloss-more').open === true", message: '자세히를 누르면 열린다' },
      { assert: "document.querySelector('.settings').textContent.includes('데이터 위치')", message: '설정의 다른 구역이 그대로 있다' }
    ]
  }
]

export default {
  unit: 'X',
  scenarios: [...keys, ...photos]
}
