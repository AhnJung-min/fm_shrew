/*
  단위 A(앱 틀: 글자 크기, 글쇠, 설정 버스, 떠 있는 층, 확인창)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/A.mjs --url http://localhost:<포트> --out <폴더> [--only 이름,이름]
  이름이 keys-로 시작하는 것은 단언(글쇠, 초점, 풍선의 때)이고, photo-로 시작하는 것은 증거 사진이다(1304×800과 960×700, 블루와 블랙).
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다. 사진마다 브라우저 문제(콘솔 오류 등)가 json의 problems에 적힌다.
  미리보기에는 본체가 없다: 글자 크기는 html의 CSS zoom으로 비슷하게만 보이고(설정 값이 style.zoom에 나온다), 창 자리는 확인하지 않는다.
*/

const SIZES = ['1304x800', '960x700']
const THEMES = ['blue', 'black']
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
const url = (screen, ...queries) => {
  const query = queries.filter(Boolean).join('&')
  return `/${query ? '?' + query : ''}#${screen}`
}

/** Ctrl과 함께 누른 글쇠. = 와 - 는 headless 입력기가 자판 자리(code)를 못 채워서 글쇠 이벤트를 직접 보낸다(앱의 처리기는 window의 keydown을 듣는다) */
const CTRL_KEY = (code, key) =>
  `window.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(key)}, ctrlKey: true, bubbles: true, cancelable: true }))`

/** 대비비(WCAG)를 재는 도우미 */
const CONTRAST = `
  const lum = (css) => {
    const [r, g, b] = css.match(/[\\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
`

const DIALOG = "document.querySelector('dialog[open]')"
const IN_DIALOG = `(${DIALOG} !== null && ${DIALOG}.contains(document.activeElement))`
const DELETE_BUTTON = '.bk-row .btn.danger'
const BUBBLE_OPEN = "document.querySelector('.float-tip:popover-open')"
const ROWS = "document.querySelectorAll('.bk-row').length"
// 에디터의 아래 띠가 반영할 것('고친 값 1칸이 아직 게임에 반영되지 않았습니다')을 보이는지. 고친 값이 없으면 그 줄이 없다
const APPLY_COUNT = "/고친 값 \\d+칸/.test(document.querySelector('.ed-bar-title')?.textContent ?? '')"

/** 걸음을 n번 되풀이한다 */
const repeat = (n, make) => Array.from({ length: n }, (_, i) => make(i)).flat()

/** 풍선이 뜨는 때를 재려고 첫 풍선 칸에 마우스가 오른 때와 풍선이 보인 때를 기록하는 식 */
const TIP_TIMER = `(() => {
  window.__tip = { t0: 0, shown: 0 }
  document.addEventListener('pointerover', (event) => {
    if (!window.__tip.t0 && event.target.closest && event.target.closest('[data-tip]')) window.__tip.t0 = performance.now()
  }, true)
  const poll = () => {
    if (document.querySelector('.float-tip:popover-open') && !window.__tip.shown) window.__tip.shown = performance.now()
    else if (!window.__tip.shown) requestAnimationFrame(poll)
  }
  requestAnimationFrame(poll)
})()`

/** 확인창 하나를 열고 처음 초점과 Esc를 보는 걸음: 열기 단추, 제목에 있어야 하는 글, 처음 초점이 있어야 하는 단추의 글 */
const OPEN_AND_ESC = (open, title, focused) => [
  open,
  { assert: `${DIALOG} !== null && ${DIALOG}.querySelector('.float-dialog-title').textContent.includes(${JSON.stringify(title)})`, message: `확인창이 열렸다: ${title}` },
  { assert: `document.activeElement.textContent.trim() === ${JSON.stringify(focused)}`, message: `처음 초점이 '${focused}' 단추에 있다` },
  { key: 'Escape' },
  { assert: `${DIALOG} === null`, message: 'Esc로 닫혔다' }
]

/** 에디터에서 첫 선수의 첫 숫자 칸을 한 칸 올려 고친 선수 1명을 만든다 */
const EDIT_ONE_PLAYER = [
  { goto: '/#editor', fresh: true },
  { wait: { until: "document.querySelector('.editor-player') !== null" } },
  { click: '.editor-player' },
  { wait: { until: "document.querySelector('.pl-input') !== null" } },
  { click: '.pl-input' },
  { key: 'ArrowUp' },
  { assert: "[...document.querySelectorAll('button')].some((b) => b.textContent.includes('모두 버리기'))", message: '고친 선수가 1명 생겨 모두 버리기 단추가 보인다' }
]

const keys = [
  {
    name: 'keys-zoom',
    viewport: '1304x800',
    steps: [
      { goto: '/#settings', fresh: true },
      { assert: "document.querySelector('.app-set') !== null", message: '설정의 앱 구역이 그려졌다' },
      { assert: "document.documentElement.style.zoom === '1'", message: '처음 글자 크기는 보통(1)이다' },
      { eval: CTRL_KEY('Equal', '=') },
      { wait: 250 },
      { assert: "document.documentElement.style.zoom === '1.1'", message: 'Ctrl+= 한 번: 1.1' },
      { eval: CTRL_KEY('Equal', '=') },
      { wait: 250 },
      { eval: CTRL_KEY('Equal', '=') },
      { wait: 250 },
      { assert: "document.documentElement.style.zoom === '1.25'", message: 'Ctrl+= 세 번: 1.25에서 멈춘다' },
      { assert: "document.querySelector('[aria-label=\"글자 크기\"] [aria-pressed=\"true\"]').textContent.includes('125%')", message: '설정의 글자 크기 고르기도 아주 크게 125%로 따라 바뀐다' },
      { eval: CTRL_KEY('NumpadAdd', '+') },
      { wait: 250 },
      { assert: "document.documentElement.style.zoom === '1.25'", message: '숫자판 +를 더 눌러도 1.25에서 그대로다' },
      { eval: CTRL_KEY('Minus', '-') },
      { wait: 250 },
      { assert: "document.documentElement.style.zoom === '1.1'", message: 'Ctrl+-: 1.1' },
      { key: 'Control+0' },
      { wait: 250 },
      { assert: "document.documentElement.style.zoom === '1'", message: 'Ctrl+0: 보통(1)' },
      { eval: CTRL_KEY('Minus', '-') },
      { wait: 250 },
      { assert: "document.documentElement.style.zoom === '1'", message: '보통에서 Ctrl+-를 눌러도 1 아래로 가지 않는다' },
      { click: { selector: '[aria-label="글자 크기"] button', text: '크게 110%' } },
      { assert: "document.documentElement.style.zoom === '1.1'", message: '설정의 고르기로도 바뀐다' },
      { shot: 'end' }
    ]
  },
  {
    // 백업 화면의 모습: 맨 위 띠(마지막 사본, 자동으로 남기기, 지금 사본 남기기), 날짜별 사본 목록, 보관 카드와 되돌리는 차례
    name: 'keys-backups-shape',
    viewport: '1304x800',
    steps: [
      { goto: '/#backups', fresh: true },
      { wait: { until: `${ROWS} === 5` } },
      { assert: "document.querySelectorAll('.page-head .btn:not(.page-back)').length === 0 && document.querySelector('.backup-table') === null", message: '머리에는 단추가 없고 옛 표가 없다(지금 사본 남기기는 띠에 있다)' },
      // 띠
      { assert: "document.querySelector('.bk-hero-label').textContent.trim() === '마지막 사본' && /(오늘|어제|\\d+월 \\d+일) (오전|오후) \\d+:\\d{2}$/.test(document.querySelector('.bk-hero-big').textContent.trim())", message: '띠가 마지막 사본의 때를 말한다(오늘·어제 또는 날짜와 시각)' },
      { assert: "document.querySelector('.bk-hero-big').textContent.trim().endsWith(document.querySelector('.bk-row .bk-time-num').textContent.trim()) && document.querySelector('.bk-hero-sub').textContent.includes(document.querySelector('.bk-row .bk-save-name').textContent.trim())", message: '띠의 마지막 사본이 목록 맨 위의 사본과 같다' },
      { assert: "(() => { const sw = document.querySelector('.bk-hero-auto [role=switch]'); return sw.getAttribute('aria-checked') === 'true' && sw.textContent.includes('자동으로 남기기') && document.querySelector('.bk-hero-auto .ui-toggle-hint').textContent.startsWith('켜져 있습니다') })()", message: '자동으로 남기기는 켬/끔이고 지금 상태를 한 문장으로 말한다' },
      { assert: "[...document.querySelectorAll('.bk-hero .btn')].map((b) => b.textContent.trim()).join() === '지금 사본 남기기'", message: '띠의 단추는 지금 사본 남기기 하나다' },
      // 목록
      { assert: "(() => { const days = [...document.querySelectorAll('.bk-day')]; return days.length >= 2 && days.reduce((sum, day) => sum + day.querySelectorAll('.bk-row').length, 0) === 5 && days.every((day) => day.querySelector('.bk-day-title').textContent.trim().length > 0) })()", message: '사본이 날짜별로 묶이고 묶음의 사본을 더하면 다섯이다' },
      { assert: "[...document.querySelectorAll('.bk-row')].every((row) => /^(오전|오후) \\d+:\\d{2}$/.test(row.querySelector('.bk-time-num').textContent.trim()) && row.querySelector('.bk-save-name').textContent.trim().length > 0 && /\\d+(MB|GB)$/.test(row.querySelector('.bk-size').textContent.trim()))", message: '사본마다 시각, 세이브 이름, 크기가 있다' },
      { assert: "[...document.querySelectorAll('.bk-row')].every((row) => { const buttons = [...row.querySelectorAll('.btn')]; return buttons.length === 2 && buttons[0].textContent.trim() === '이때로 되돌리기' && buttons[1].classList.contains('danger') && buttons[1].getAttribute('aria-label').endsWith('사본 지우기') })", message: '사본마다 이때로 되돌리기와 지우기 단추가 있고 지우기 단추의 낭독 이름이 어느 사본인지 말한다' },
      { assert: "document.querySelectorAll('.bk-row .ui-tag').length === 1 && document.querySelector('.bk-row .ui-tag').textContent.trim() === '되돌리기 전 상태'", message: '되돌리기 전에 남긴 사본에는 표지가 붙는다' },
      { assert: "(() => { const times = [...document.querySelectorAll('.bk-day')].map((day) => [...day.querySelectorAll('.bk-time-num')].map((el) => { const m = el.textContent.trim().match(/(오전|오후) (\\d+):(\\d{2})/); return ((Number(m[2]) % 12) + (m[1] === '오후' ? 12 : 0)) * 60 + Number(m[3]) })); return times.every((list) => list.every((t, i) => i === 0 || t <= list[i - 1])) })()", message: '날마다 최근 사본이 위에 있다' },
      // 옆 카드
      { assert: "[...document.querySelectorAll('.bk-card-title')].map((el) => el.textContent.trim()).join() === '보관,되돌리면 이렇게 됩니다'", message: '옆에는 보관 카드와 되돌리는 차례 카드가 있다' },
      { assert: "document.querySelector('.bk-facts dd').textContent.trim().startsWith('5개') && document.querySelector('#bk-keep').value === '3' && [...document.querySelectorAll('#bk-keep option')].map((o) => o.textContent.trim()).join() === '3개,5개,10개,20개,30개'", message: '보관 카드가 사본 수와 용량, 세이브마다 보관할 개수를 보인다' },
      { assert: "document.querySelectorAll('.bk-steps li').length === 3 && [...document.querySelectorAll('.bk-step-num')].map((el) => el.textContent.trim()).join() === '1,2,3'", message: '되돌리는 차례는 세 걸음이다' },
      { assert: "document.querySelectorAll('.main [title]').length === 0", message: '기본 풍선(title)이 하나도 없다' },
      // 자동으로 남기기를 끄면 문장이 바뀐다(다시 켠다)
      { click: '.bk-hero-auto [role=switch]' },
      { wait: { until: "document.querySelector('.bk-hero-auto [role=switch]').getAttribute('aria-checked') === 'false'" } },
      { assert: "document.querySelector('.bk-hero-auto .ui-toggle-hint').textContent.startsWith('꺼져 있습니다')", message: '끄면 꺼져 있다고 말한다' },
      { click: '.bk-hero-auto [role=switch]' },
      { wait: { until: "document.querySelector('.bk-hero-auto [role=switch]').getAttribute('aria-checked') === 'true'" } },
      // 지금 사본 남기기: 알림 한 줄이 나온다
      { click: { selector: '.bk-hero .btn', text: '지금 사본 남기기' } },
      { wait: { until: "document.querySelector('.bk-page > .backup-notice, .bk-page > .chat-caution') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.bk-page > .backup-notice, .bk-page > .chat-caution').textContent.trim().length > 5", message: '지금 사본 남기기를 누르면 결과를 한 줄로 알린다' },
      { shot: 'shape' },
      // 좁은 창
      { viewport: '960x700' },
      { wait: 400 },
      { assert: "document.documentElement.scrollWidth <= innerWidth + 1 && (() => { const list = document.querySelector('.bk-list').getBoundingClientRect(); const side = document.querySelector('.bk-side').getBoundingClientRect(); return side.top >= list.bottom - 1 })()", message: '960×700: 가로로 넘치지 않고 옆 카드가 목록 아래로 내려간다' },
      { viewport: '380x700' },
      { wait: 400 },
      { assert: "document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.bk-row')].every((row) => { const box = row.getBoundingClientRect(); const time = row.querySelector('.bk-time-num').getBoundingClientRect(); const button = row.querySelector('.btn').getBoundingClientRect(); return box.right <= innerWidth + 1 && time.right <= button.left })", message: '380×700: 가로로 넘치지 않고 시각과 되돌리기 단추가 겹치지 않는다' },
      { shot: '380' },
      { viewport: '1304x800' },
      { wait: 300 }
    ]
  },
  {
    name: 'keys-confirm-delete',
    viewport: '1304x800',
    steps: [
      { goto: '/#backups', fresh: true },
      { wait: { until: `${ROWS} === 5` } },
      { click: DELETE_BUTTON },
      { assert: `${DIALOG} !== null && ${DIALOG}.classList.contains('float-dialog')`, message: '사본 지우기 확인창이 열렸다' },
      { assert: `${DIALOG}.querySelector('.float-dialog-title').textContent.includes('사본을 지울까요?')`, message: '제목 한 줄이 지금 문장 그대로다' },
      { assert: "document.activeElement.hasAttribute('data-dialog-cancel') && document.activeElement.textContent.trim() === '취소'", message: '위험한 확인창이라 처음 초점이 취소 단추다' },
      ...repeat(12, (i) => [{ key: 'Tab' }, { assert: IN_DIALOG, message: `Tab ${i + 1}번째: 초점이 창 안에 있다` }]),
      ...repeat(12, (i) => [{ key: 'Shift+Tab' }, { assert: IN_DIALOG, message: `Shift+Tab ${i + 1}번째: 초점이 창 안에 있다` }]),
      { assert: "document.activeElement.hasAttribute('data-dialog-cancel')", message: '두 단추를 12번씩 돌고 나면 처음의 취소 단추로 돌아온다' },
      { key: 'Enter' },
      { assert: `${DIALOG} === null`, message: '처음 초점이 취소라서 Enter는 창을 닫기만 한다' },
      { assert: `${ROWS} === 5`, message: 'Enter로는 사본이 지워지지 않았다(그대로 5개)' },
      { assert: `document.activeElement === document.querySelector('${DELETE_BUTTON}')`, message: '닫으면 연 단추로 초점이 돌아간다' },
      { click: DELETE_BUTTON },
      { assert: `${DIALOG} !== null`, message: '다시 열린다' },
      { key: 'Escape' },
      { assert: `${DIALOG} === null && ${ROWS} === 5`, message: 'Esc로 닫히고 사본은 그대로다' },
      { assert: `document.activeElement === document.querySelector('${DELETE_BUTTON}')`, message: 'Esc 뒤에도 연 단추로 초점이 돌아간다' },
      { click: DELETE_BUTTON },
      { click: { x: 8, y: 8 } },
      { assert: `${DIALOG} === null && ${ROWS} === 5`, message: '어두운 뒤를 누르면 취소로 닫힌다' },
      { click: DELETE_BUTTON },
      { click: { selector: 'dialog[open] .btn.danger' } },
      { wait: { until: `${ROWS} === 4 && ${DIALOG} === null` } },
      { assert: `${ROWS} === 4`, message: '사본 지우기 단추를 누르면 지워진다(5개에서 4개)' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-confirm-others',
    viewport: '1304x800',
    steps: [
      { goto: '/#backups', fresh: true },
      { wait: { until: `${ROWS} === 5` } },
      ...OPEN_AND_ESC({ click: { selector: '.bk-row .btn', text: '이때로 되돌리기' } }, '저장된 상태로 되돌릴까요?', '되돌리기'),
      { assert: `${ROWS} === 5`, message: '되돌리기 확인창을 Esc로 닫으면 아무 일도 없다' },
      { goto: '/#settings', fresh: true },
      { wait: { until: "document.querySelector('.backup-table .btn.danger') !== null" } },
      ...OPEN_AND_ESC({ click: '.backup-table .btn.danger' }, '휴지통으로 보낼까요?', '휴지통으로 보내기'),
      ...EDIT_ONE_PLAYER,
      ...OPEN_AND_ESC({ click: { selector: 'button', text: '모두 버리기' } }, '값을 모두 버릴까요?', '취소'),
      { assert: "[...document.querySelectorAll('button')].some((b) => b.textContent.includes('모두 버리기'))", message: '모두 버리기를 Esc로 닫으면 고친 값이 그대로다' },
      ...OPEN_AND_ESC({ click: { selector: 'button.primary', text: '게임에 반영' } }, '켜져 있는 게임에 바로 넣을까요?', '게임에 반영'),
      { assert: "[...document.querySelectorAll('button')].some((b) => b.textContent.includes('모두 버리기'))", message: '게임에 반영을 Esc로 닫으면 아무것도 넣지 않았다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-confirm-yes',
    viewport: '1304x800',
    steps: [
      // 에디터: 게임에 반영(확인 단추가 처음 초점이라 Enter로 확인), 모두 버리기(눌러서 확인)
      ...EDIT_ONE_PLAYER,
      { assert: APPLY_COUNT, message: '값을 고치면 아래 띠에 반영할 칸 수가 보인다' },
      { click: { selector: 'button.primary', text: '게임에 반영' } },
      { assert: `${DIALOG} !== null`, message: '게임에 반영 확인창이 열렸다' },
      { key: 'Enter' },
      { wait: { until: `${DIALOG} === null && !${APPLY_COUNT}` } },
      { assert: `!${APPLY_COUNT} && document.querySelector('.ed-save-line') !== null`, message: 'Enter로 확인하면 반영되어 아래 띠의 칸 수가 사라지고 저장 상태 줄이 뜬다' },
      { click: '.pl-input' },
      { key: 'ArrowUp' },
      { wait: { until: APPLY_COUNT } },
      { click: { selector: 'button', text: '모두 버리기' } },
      { click: { selector: 'dialog[open] .btn.danger' } },
      { wait: { until: `${DIALOG} === null && !${APPLY_COUNT}` } },
      { assert: `!${APPLY_COUNT}`, message: '모두 버리기를 확인하면 고친 값이 사라져 아래 띠에 반영할 것이 없다' },
      // 설정의 기록: 휴지통으로 보내기를 확인하면 기록이 하나 줄어든다
      { goto: '/#settings', fresh: true },
      { wait: { until: "document.querySelectorAll('.backup-table .btn.danger').length === 2" } },
      { click: '.backup-table .btn.danger' },
      { click: { selector: 'dialog[open] .btn', text: '휴지통으로 보내기' } },
      { wait: { until: "document.querySelectorAll('.backup-table .btn.danger').length === 1" } },
      { assert: "document.querySelectorAll('.backup-table .btn.danger').length === 1", message: '기록 휴지통 확인창을 확인하면 기록이 하나 줄어든다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-tip-header',
    viewport: '960x700',
    steps: [
      { goto: '/?view=table#squad', fresh: true },
      { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 5" } },
      { assert: "document.querySelectorAll('thead th[title]').length === 0", message: '표 머리 칸에 기본 풍선(title)이 남아 있지 않다' },
      { assert: "document.querySelectorAll('thead tr.heads th[data-tip]').length > 10", message: '표 머리 칸이 data-tip 풍선을 가진다' },
      { eval: TIP_TIMER },
      { hover: 'thead tr.heads th:nth-child(4)' },
      { wait: 600 },
      { assert: `${BUBBLE_OPEN} !== null`, message: '머리 칸에 마우스를 올리면 풍선이 뜬다' },
      { assert: 'window.__tip.shown - window.__tip.t0 >= 280 && window.__tip.shown - window.__tip.t0 <= 400', message: '풍선이 0.28~0.40초 사이에 뜬다(0.3초 지연)' },
      { measure: { name: 'tip-delay', eval: 'window.__tip.shown - window.__tip.t0' } },
      { assert: `parseFloat(getComputedStyle(${BUBBLE_OPEN}).fontSize) >= 12.5`, message: '풍선 글자가 12.5px 이상이다' },
      {
        assert: `(() => { ${CONTRAST} const el = ${BUBBLE_OPEN}; const s = getComputedStyle(el); return ratio(s.color, s.backgroundColor) >= 4.5 })()`,
        message: '풍선 글자 대비가 4.5 이상이다'
      },
      { assert: `(() => { const th = document.querySelector('thead tr.heads th:nth-child(4)'); return ${BUBBLE_OPEN}.id !== '' && th.getAttribute('aria-describedby') === ${BUBBLE_OPEN}.id })()`, message: '떠 있는 동안 그 칸의 aria-describedby가 풍선을 가리킨다' },
      // 풍선 위로 옮겨도 남는다
      { hover: '.float-tip' },
      { wait: 500 },
      { assert: `${BUBBLE_OPEN} !== null`, message: '풍선 위에 머무는 동안은 닫히지 않는다' },
      { hover: { x: 480, y: 690 } },
      { wait: 400 },
      { assert: `${BUBBLE_OPEN} === null`, message: '풍선과 칸에서 모두 벗어나면 닫힌다' },
      { assert: "document.querySelector('thead tr.heads th:nth-child(4)').getAttribute('aria-describedby') === null", message: '닫히면 aria-describedby도 거둔다' },
      // Esc
      { hover: 'thead tr.heads th:nth-child(5)' },
      { wait: 500 },
      { assert: `${BUBBLE_OPEN} !== null`, message: '다른 칸에서도 뜬다' },
      { key: 'Escape' },
      { assert: `${BUBBLE_OPEN} === null`, message: 'Esc로 풍선이 닫힌다' },
      // 오른쪽 끝 칸에서도 화면 안
      { eval: "document.querySelector('.table-scroll').scrollLeft = 99999" },
      { wait: 300 },
      { hover: 'thead tr.heads th:last-child' },
      { wait: 600 },
      { assert: `${BUBBLE_OPEN} !== null`, message: '맨 오른쪽 머리 칸에서도 풍선이 뜬다' },
      {
        assert: `(() => { const r = ${BUBBLE_OPEN}.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })()`,
        message: '960×700의 오른쪽 끝 칸에서도 풍선이 화면 안에 있다'
      },
      { shot: 'right-edge' }
    ]
  },
  {
    name: 'keys-tip-menu',
    viewport: '1304x800',
    steps: [
      { goto: '/#dashboard', fresh: true },
      { assert: "document.querySelector('.topbar') !== null && document.querySelectorAll('.nav-item[title]').length === 0", message: '메뉴 항목에 기본 풍선(title)이 남아 있지 않다' },
      // 위쪽 메뉴 줄은 탭이 맨 앞이다(상표는 초점을 받지 않는다): 첫 Tab이 첫 메뉴 항목(대시보드)에 닿는다
      { key: 'Tab' },
      { assert: "document.activeElement.classList.contains('nav-item') && document.activeElement.dataset.route === 'dashboard'", message: '첫 Tab이 위쪽 메뉴의 첫 항목(대시보드)에 닿는다' },
      { assert: `${BUBBLE_OPEN} !== null && ${BUBBLE_OPEN}.textContent === document.activeElement.getAttribute('data-tip')`, message: '키보드 초점이 닿으면 기다리지 않고 메뉴 이름 풍선이 뜬다' },
      { assert: `document.activeElement.getAttribute('aria-describedby') === ${BUBBLE_OPEN}.id`, message: '메뉴 항목의 aria-describedby가 풍선을 가리킨다' },
      { assert: `${BUBBLE_OPEN}.textContent.startsWith('대시보드: ')`, message: "풍선 글이 '이름: 한 줄 설명' 꼴이다" },
      { key: 'Tab' },
      { assert: `${BUBBLE_OPEN} !== null && ${BUBBLE_OPEN}.textContent.startsWith('전술판: ')`, message: '다음 메뉴 항목(전술판)으로 옮기면 바로 그 풍선으로 바뀐다' },
      { key: 'Escape' },
      { assert: `${BUBBLE_OPEN} === null`, message: 'Esc로 닫힌다' },
      { assert: "document.activeElement.classList.contains('nav-item')", message: '풍선을 닫아도 초점은 그대로다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-motion',
    viewport: '1304x800',
    steps: [
      { media: { 'prefers-reduced-motion': 'reduce' } },
      { goto: '/#backups', fresh: true },
      { wait: { until: `${ROWS} === 5` } },
      { click: DELETE_BUTTON },
      {
        assert: `(() => {
          const zero = (text) => text.split(',').every((part) => parseFloat(part) === 0)
          const parts = [...document.querySelectorAll('dialog[open], dialog[open] *')]
          return parts.length > 3 && parts.every((el) => { const s = getComputedStyle(el); return zero(s.transitionDuration) && zero(s.animationDuration) })
        })()`,
        message: '움직임 줄이기: 확인창과 그 안의 모든 것의 전환·애니메이션 시간이 0이다'
      },
      { key: 'Escape' },
      { goto: '/?view=table#squad', fresh: true },
      { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 5" } },
      { hover: 'thead tr.heads th:nth-child(4)' },
      { wait: 600 },
      { assert: `${BUBBLE_OPEN} !== null`, message: '움직임 줄이기에서도 풍선이 뜬다' },
      { assert: `(() => { const s = getComputedStyle(${BUBBLE_OPEN}); return [s.transitionDuration, s.animationDuration].every((t) => t.split(',').every((p) => parseFloat(p) === 0)) })()`, message: '움직임 줄이기: 풍선의 전환 시간이 0이다' },
      { shot: 'end' }
    ]
  }
]

/** 사진 한 장(크기 × 테마)을 찍는 걸음 */
const photo = (name, make) => ({
  name: `photo-${name}`,
  steps: SIZES.flatMap((size) => THEMES.flatMap((theme) => [{ viewport: size }, ...make(theme), { shot: `${size}-${theme}` }]))
})

const photos = [
  photo('settings-app', (theme) => [
    { goto: url('settings', themeQuery(theme)), fresh: true },
    { assert: "document.querySelector('.app-set') !== null", message: '설정의 앱 구역이 그려졌다' }
  ]),
  photo('confirm-delete', (theme) => [
    { goto: url('backups', 'scene=confirm', themeQuery(theme)), fresh: true },
    { wait: { until: `${DIALOG} !== null` } },
    { assert: `${DIALOG} !== null`, message: '사본 지우기 확인창이 열려 있다' }
  ]),
  photo('confirm-discard', (theme) => [
    ...EDIT_ONE_PLAYER.map((step) => (step.goto ? { ...step, goto: url('editor', themeQuery(theme)) } : step)),
    { click: { selector: 'button', text: '모두 버리기' } },
    { assert: `${DIALOG} !== null`, message: '모두 버리기 확인창이 열려 있다' }
  ]),
  photo('tip-header', (theme) => [
    { goto: url('squad', 'view=table', 'scene=tip', themeQuery(theme)), fresh: true },
    { wait: { until: `${BUBBLE_OPEN} !== null` } },
    { assert: `${BUBBLE_OPEN} !== null`, message: '표 머리 풍선이 떠 있다' }
  ]),
  photo('tip-menu', (theme) => [
    { goto: url('dashboard', themeQuery(theme)), fresh: true },
    { key: 'Tab' },
    { key: 'Tab' },
    { key: 'Tab' },
    { assert: `${BUBBLE_OPEN} !== null`, message: '메뉴 이름 풍선이 떠 있다' }
  ])
]

export default {
  unit: 'A',
  scenarios: [...keys, ...photos]
}
