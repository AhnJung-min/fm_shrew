/*
  단위 P(선수 정보 창과 찾기 창)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/P.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 keys-로 시작하는 것은 단언(글쇠, 초점, 순서, 크기)이고, photo-로 시작하는 것은 증거 사진이다.
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다. 사진마다 브라우저 문제(콘솔 오류 등)가 json의 problems에 적힌다.
  미리보기의 지어낸 자료만 쓴다: 선수 번호 1000~1149(내 팀은 1000~1023, 1005는 '차로운', 1028은 소속이 없는 선수), 이름은 지어낸 것이다.
  장면 열쇠: ?open=번호(고유 번호로 연 창), ?basis 또는 ?basis=role(기준 한 줄과 핵심 능력치가 든 창), ?find=글(글이 든 찾기 창), ?tick=초(그 간격으로 게임 값이 다시 온 알림).
*/

const THEMES = ['blue', 'black']
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
/**
 * 주소. 스쿼드의 처음 보기는 선수 목록인데 이 묶음은 표를 보는 시나리오라, 보기 방식(view=)을 따로 주지 않으면 표 보기로 연다.
 * 보기 방식은 화면을 처음 읽을 때 한 번 정해지므로 다른 화면(영입 후보 등)을 여는 주소에도 붙인다(나중에 스쿼드로 옮겨도 표다).
 */
const url = (screen, ...queries) => {
  const given = queries.filter(Boolean)
  const query = (given.some((each) => each.startsWith('view=')) ? given : [...given, 'view=table']).join('&')
  return `/?${query}#${screen}`
}

const DIALOG = "document.querySelector('dialog[open]')"
const PANEL = "document.querySelector('.player-drawer')"
const OPTIONS = "document.querySelectorAll('.srch-row')"
const INPUT = "document.querySelector('.srch-input')"

/** 창 안에 큰 숫자(현재 능력)가 그려졌는가 */
const BIG_NUMBER = `(() => { const el = document.querySelector('.player-drawer .pl-score-num'); return !!el && /^\\d+$/.test(el.textContent.trim()) })()`

/** 창 맨 위에서 '능력치' 제목 위쪽까지의 거리(px). 창이 열리지 않았거나 제목이 없으면 -1 */
const ATTR_TOP = `(() => {
  const panel = document.querySelector('.player-drawer')
  const title = [...document.querySelectorAll('.player-drawer h3.pl-h')].find((h) => h.textContent.trim() === '능력치')
  if (!panel || !title) return -1
  return Math.round(title.getBoundingClientRect().top - panel.getBoundingClientRect().top)
})()`

/** 창 안에 초점이 있는가 */
const FOCUS_IN_PANEL = `(() => { const el = document.querySelector('.player-drawer'); return !!el && el.contains(document.activeElement) })()`

/** 이름 칸(dt)이 label인 칸의 값(dd) 글자 */
const VALUE_OF = (label) => `(() => {
  const dt = [...document.querySelectorAll('.player-drawer dt')].find((el) => el.textContent.trim() === ${JSON.stringify(label)})
  return dt ? dt.nextElementSibling.textContent.trim() : null
})()`

/** a가 b보다 문서에서 앞에 있는가 */
const BEFORE = (a, b) => `(() => {
  const x = document.querySelector(${JSON.stringify(a)}), y = document.querySelector(${JSON.stringify(b)})
  return !!x && !!y && !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING)
})()`

/** 창이 처음 그려진 순간과 정보가 온 순간을 적는 관찰자: 먼저 그릴 값으로 큰 숫자가 바로 그려지는지, 요청이 늦춰지는지 본다 */
const WATCH_PAINT = `(() => {
  window.__paint = { first: null, cols: null }
  const check = () => {
    const now = performance.now()
    if (!window.__paint.first && document.querySelector('.player-drawer')) {
      window.__paint.first = { at: now, big: !!document.querySelector('.player-drawer .pl-score-num'), reading: /읽는 중|불러오는 중/.test(document.querySelector('.player-drawer').textContent), cols: !!document.querySelector('.player-drawer .pl-cols') }
    }
    if (window.__paint.first && !window.__paint.cols && document.querySelector('.player-drawer .pl-cols')) window.__paint.cols = { at: now }
  }
  new MutationObserver(check).observe(document.body, { childList: true, subtree: true })
})()`

/** 창 글에 '읽는 중'이나 '불러오는 중'이 한 번이라도 떴는가를 적는 관찰자(0.2초 문을 넘겨야 뜨므로 답이 늦을 때를 본다) */
const WATCH_READING = `(() => {
  window.__reading = false
  const check = () => {
    const el = document.querySelector('.player-drawer')
    if (el && /읽는 중|불러오는 중/.test(el.textContent)) window.__reading = true
  }
  new MutationObserver(check).observe(document.body, { childList: true, subtree: true, characterData: true })
})()`

/**
 * 게임에 물은 답(api.worldProfile)을 delay밀리초 늦춘다. 앱이 쓰는 것과 같은 api 객체를 바꾸므로 창이 먼저 그린 값으로 버티는지 볼 수 있다.
 * 실제 앱의 답은 게임 플러그인에 두 번 묻는 길이라 0.05초만 늦어도 흔하다(미리보기의 답은 약 15ms).
 * 미리보기 서버가 파일을 고친 뒤에도 켜져 있으면 앱의 api 모듈 주소에 ?t=가 붙는다. 주소가 다르면 다른 모듈이라서, 앱이 실제로 받은 주소를 찾아 쓴다.
 */
const DELAY_PROFILE = (delay) => `(async () => {
  const loaded = performance.getEntriesByType('resource').find((entry) => /\\/src\\/api\\.ts(\\?|$)/.test(entry.name))
  const { api } = await import(loaded ? loaded.name : '/src/api.ts')
  const real = api.worldProfile.bind(api)
  api.worldProfile = (uid) => new Promise((resolve) => setTimeout(() => resolve(real(uid)), ${delay}))
  return true
})()`

/**
 * 게임 값이 다시 왔다는 알림(link:changed)을 세기 시작한다(window.__links). 미리보기의 ?tick=초가 그 간격으로 알림 둘(읽는 중, 끝)을 보내고, App은 그때마다 다시 그려진다.
 * DELAY_PROFILE처럼 앱이 쓰는 것과 같은 api 모듈에 단다.
 */
const COUNT_LINKS = `(async () => {
  const loaded = performance.getEntriesByType('resource').find((entry) => /\\/src\\/api\\.ts(\\?|$)/.test(entry.name))
  const { api } = await import(loaded ? loaded.name : '/src/api.ts')
  window.__links = 0
  api.onLinkChanged(() => { window.__links += 1 })
  return true
})()`

/** 글쇠 하나(Ctrl과 함께)를 초점이 있는 곳에서 눌린 것처럼 화면 안에서 보낸다. harness의 key는 '='의 code(Equal)를 채우지 못한다 */
const CTRL_KEY = (code, key) => ({
  eval: `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(key)}, ctrlKey: true, bubbles: true, cancelable: true })); undefined`
})

/**
 * App을 다시 그리게 하는 두 길을 차례로 지나고, 그때마다 초점 조건(holds)이 지켜지는지 본다.
 *  1) 게임 값이 다시 오는 알림: 미리보기의 ?tick=초(seconds)의 알림 한 쌍이 모두 올 때까지 기다린다. 알림을 세어 정말 왔는지도 확인한다.
 *  2) 설정이 바뀜: 글자 크기를 Ctrl+=로 키웠다 Ctrl+0으로 되돌린다(입력 칸에 초점이 있어도 듣는 글쇠). 미리보기는 글자 크기를 문서 배율(zoom)로 보이므로 바뀐 것을 본다.
 * holds는 화면 안에서 참이어야 하는 식, what은 그 뜻(단언 글에 쓴다).
 */
const REDRAW_APP = (seconds, holds, what) => [
  { eval: 'window.__before = window.__links; undefined' },
  { wait: Math.round(seconds * 1000 + 700) },
  { assert: 'window.__links - window.__before >= 2', message: `기다리는 사이 게임 값이 다시 왔다는 알림이 한 쌍 이상 왔다(App이 다시 그려졌다, ?tick=${seconds})` },
  { assert: holds, message: `게임 값이 다시 와서 App이 다시 그려져도 ${what}` },
  CTRL_KEY('Equal', '='),
  { wait: { until: "document.documentElement.style.zoom === '1.1'" } },
  { assert: holds, message: `글자 크기를 바꿔 App이 다시 그려져도 ${what}` },
  CTRL_KEY('Digit0', '0'),
  { wait: { until: "document.documentElement.style.zoom === '1'" } },
  { assert: holds, message: `글자 크기를 되돌려 App이 다시 그려져도 ${what}` }
]

/** 문서 차례에서 표 틀 바로 앞에 있는 초점 닿는 요소에 초점을 둔다(그 다음 Tab이 표 틀로 간다) */
const FOCUS_BEFORE_FRAME = `(() => {
  const frame = document.querySelector('.table-scroll')
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  const list = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')].filter((el) => !el.disabled && el.tabIndex >= 0 && visible(el))
  list[list.indexOf(frame) - 1].focus()
})()`

/** 입력 칸의 글을 모두 지우고 text를 친다(선택해서 바꿔 넣는다) */
const RETYPE = (text) => [{ eval: "document.querySelector('.srch-input').select()" }, { type: text }, { wait: 400 }]

const keys = [
  {
    name: 'keys-open-by-uid',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: `(${PANEL}).closest('.pl-host') !== null && ${PANEL}.dataset.uid === '1005'`, message: '고유 번호 1005의 창이 대시보드 오른쪽에 얹혔다(붙는 자리가 없는 화면)' },
      { assert: `${PANEL}.querySelector('h2').textContent === '차로운'`, message: '이름이 그 번호의 선수다' },
      { assert: BIG_NUMBER, message: '큰 숫자(현재 능력)가 그려졌다' },
      { assert: FOCUS_IN_PANEL, message: '번호로 연 창은 열리면서 초점을 가져간다(Esc가 바로 듣는다)' },
      { assert: "document.querySelectorAll('.player-drawer .pl-score-num').length === 2", message: '현재 능력과 잠재 능력 두 숫자가 있다' },
      { assert: "!document.querySelector('.player-drawer .pl-basis') && !document.querySelector('.player-drawer .attr-core')", message: '기준을 넘기지 않으면 기준 한 줄과 굵은 이름이 없다' },
      { assert: "[...document.querySelectorAll('.player-drawer .pl-sw dt')].every((el) => el.textContent.trim() === '숨은 능력치')", message: '기준이 없으면 강점·약점 줄도 없다(눈에 띄는 숨은 능력치 한 줄만 있을 수 있다)' },
      { assert: "document.querySelector('.player-drawer .pl-sw') !== null && document.querySelector('.player-drawer .pl-sw dd .attr-chip') !== null", message: '눈에 띄는 숨은 능력치(나쁨, 매우 좋음)가 있는 선수는 기준이 없어도 그 한 줄이 있다' },
      { assert: "!document.querySelector('.player-drawer .pl-legend-core')", message: '기준이 없으면 핵심 능력치 범례도 없다' },
      { measure: { name: 'attr-top-no-basis', eval: ATTR_TOP } },
      { assert: `${ATTR_TOP} > 0 && ${ATTR_TOP} <= 620`, message: '1304×800에서 능력치 제목의 위쪽이 창 맨 위에서 620px 안이다(기준 없음)' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-order-and-basis',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005', 'basis'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-hidden') !== null" } },
      // 순서(C-02): 큰 숫자 → 기준 한 줄 → 강점·약점 → 몸값·주급·계약 만료 → 능력치 → 나머지 기본 정보 → 포지션 그림 → 숨은 능력치
      { assert: BEFORE('.player-drawer .pl-ability', '.player-drawer .pl-basis'), message: '큰 숫자 다음에 기준 한 줄이 온다' },
      { assert: BEFORE('.player-drawer .pl-basis', '.player-drawer .pl-sw'), message: '기준 한 줄 다음에 강점·약점이 온다' },
      { assert: BEFORE('.player-drawer .pl-sw', '.player-drawer .pl-three'), message: '강점·약점 다음에 몸값·주급·계약 만료가 온다' },
      { assert: BEFORE('.player-drawer .pl-three', '.player-drawer .pl-cols'), message: '몸값·주급·계약 만료 다음에 능력치가 온다' },
      { assert: BEFORE('.player-drawer .pl-cols', 'section[aria-label="기본 정보"] .pl-info'), message: '능력치 다음에 나머지 기본 정보가 온다' },
      { assert: BEFORE('section[aria-label="기본 정보"] .pl-info', '.player-drawer .posmap'), message: '기본 정보 다음에 포지션 그림이 온다' },
      { assert: BEFORE('.player-drawer .posmap', '.player-drawer .pl-hidden'), message: '포지션 그림 다음에 숨은 능력치가 온다' },
      { assert: `${PANEL}.querySelectorAll('.pl-three > div').length === 3 && [...${PANEL}.querySelectorAll('.pl-three dt')].map((el) => el.textContent).join() === '몸값,주급,계약 만료'`, message: '몸값·주급·계약 만료 세 칸이다' },
      { assert: "!!document.querySelector('.pl-three .money')", message: '금액은 .money(줄바꿈 없이 붙임)다' },
      // 기준 한 줄(C-05)
      { assert: `document.querySelector('.pl-basis').textContent.startsWith('중앙 수비 기준: 오면 주전감, 지금 주전 서태윤보다 3.0점 높음')`, message: '기준 한 줄이 넘겨 준 글 그대로다' },
      { assert: `document.querySelector('.pl-basis').getAttribute('data-tip').includes('보통 차이는 약 4점')`, message: '풍선에 보통 차이가 있다' },
      { assert: `(() => { const el = document.querySelector('.pl-basis'); return getComputedStyle(el).color === getComputedStyle(document.querySelector('.player-drawer h2')).color })()`, message: '기준 한 줄에는 뜻 색이 없다(본문색)' },
      { assert: "document.querySelectorAll('.player-drawer .pl-basis').length === 1", message: '기준을 말하는 줄은 하나뿐이다' },
      // 강점·약점
      { assert: `[...document.querySelectorAll('.pl-sw dt')].slice(0, 2).map((el) => el.textContent).join() === '강점,약점'`, message: '강점과 약점 두 줄이 있다' },
      { assert: `document.querySelectorAll('.pl-sw > div:nth-child(1) .attr-chip').length <= 3 && document.querySelectorAll('.pl-sw > div:nth-child(2) .attr-chip').length <= 3`, message: '강점과 약점은 셋까지다' },
      { assert: `[...document.querySelectorAll('.pl-sw > div:nth-child(1) .attr-chip')].every((el) => /^(1[1-9]|20)$/.test(el.textContent.trim()) || el.classList.contains('ranged'))`, message: '강점은 11 이상(초록·노랑 칩)이다' },
      // 굵은 이름(C-04)과 범례
      { assert: "document.querySelectorAll('.player-drawer .attr-core').length >= 3 && document.querySelectorAll('.player-drawer .attr-support').length >= 1", message: '핵심 능력치 이름과 도움 능력치 이름이 나뉘어 있다' },
      { assert: `[...document.querySelectorAll('.pl-cols .attr-core')].every((el) => getComputedStyle(el).fontWeight === '600')`, message: '핵심 능력치 이름은 굵기 600(굵게)이다' },
      { assert: `[...document.querySelectorAll('.pl-cols .attr-support')].every((el) => getComputedStyle(el).fontWeight === '400')`, message: '도움 능력치 이름은 보통 굵기다' },
      { assert: `(() => { const core = document.querySelector('.pl-cols .attr-core'); const plain = [...document.querySelectorAll('.pl-cols li > span:first-child')].find((el) => !el.className); return getComputedStyle(core).color !== getComputedStyle(plain).color })()`, message: '나머지 능력치 이름은 보조 글자색 그대로다(핵심·도움은 본문색)' },
      { assert: "document.querySelector('.pl-legend-core').textContent.trim() === '굵은 이름은 이 역할의 핵심 능력치'", message: "범례에 '굵은 이름은 이 역할의 핵심 능력치'가 한 번 있다" },
      { assert: "document.querySelectorAll('.pl-cols li').length >= 30", message: '능력치는 접지 않고 게임 화면처럼 모두 보인다' },
      { measure: { name: 'attr-top-with-basis', eval: ATTR_TOP } },
      { assert: `${ATTR_TOP} > 0 && ${ATTR_TOP} <= 620`, message: '1304×800에서 능력치 제목의 위쪽이 창 맨 위에서 620px 안이다(기준 한 줄, 강점·약점, 숨은 능력치 한 줄 포함)' },
      { assert: "!/표준\\s*편차|σ/.test(document.body.innerText)", message: "창과 풍선 글에 '표준편차'나 σ가 없다" },
      { assert: "[...document.querySelectorAll('[data-tip]')].every((el) => !/표준\\s*편차|σ/.test(el.getAttribute('data-tip')))", message: '풍선 글(data-tip)에도 없다' },
      { assert: "document.querySelectorAll('.player-drawer [title]').length === 0", message: '창 안에 기본 풍선(title)이 남아 있지 않다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-basis-role-form',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005', 'basis=role'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: "document.querySelector('.pl-basis').textContent.startsWith('가장 맞는 역할: 중앙 수비수, 적합도 82')", message: '그 밖의 화면의 꼴: 가장 맞는 역할과 적합도 한 줄이다' },
      { assert: "document.querySelector('.pl-sw') !== null", message: '이 꼴에서도 강점·약점이 있다' }
    ]
  },
  {
    name: 'keys-unknown-words',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1028'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: `${VALUE_OF('주급')} === '없음'`, message: '소속이 없는 선수의 주급은 없음이다' },
      { assert: `${VALUE_OF('계약 만료')} === '없음'`, message: '소속이 없는 선수의 계약 만료는 없음이다' },
      { assert: `${VALUE_OF('소속')} === '없음'`, message: '소속이 없는 선수의 소속(기본 정보)은 없음이다' },
      { assert: `${VALUE_OF('계약상 입지')} === '없음'`, message: '소속이 없는 선수의 계약상 입지는 없음이다' },
      { assert: `${PANEL}.querySelector('.drawer-head').textContent.includes('자유 계약')`, message: '머리 줄에는 게임이 쓰는 말 그대로 자유 계약이 남는다' },
      { assert: `!/확인 못 함|알 수 없음|값 없음|불러오는 중/.test(${PANEL}.textContent)`, message: '옛 말(확인 못 함, 알 수 없음, 값 없음, 불러오는 중)이 없다' },
      { assert: `[...${PANEL}.querySelectorAll('.ui-tag')].every((el) => ['없음', '정보 없음', '추정'].includes(el.textContent.trim()))`, message: '창 안의 중립 태그는 추정, 정보 없음, 없음 셋뿐이다' },
      { assert: `[...${PANEL}.querySelectorAll('.ui-tag')].every((el) => parseFloat(getComputedStyle(el).fontSize) >= 12.5)`, message: '그 태그는 12.5px 이상이다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-search-open',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { assert: `${DIALOG} === null`, message: '처음에는 찾기 창이 닫혀 있다' },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${DIALOG}.querySelector('.srch') !== null && ${DIALOG}.getAttribute('aria-label') === '선수 찾기'`, message: 'Ctrl+K로 선수 찾기 창이 열린다' },
      { assert: `document.activeElement === ${INPUT}`, message: '입력 칸에 초점이 있다' },
      { assert: `${OPTIONS}.length === 0 && document.querySelector('.srch-note') !== null`, message: '치기 전, 이번 실행에서 본 선수가 없으면 안내 한 줄이다' },
      ...RETYPE('한'),
      { assert: `${INPUT}.value === '한'`, message: '입력 칸의 글이 친 그대로(한)다' },
      { assert: `${OPTIONS}.length >= 1`, message: "'한'으로 결과가 1개 이상 나온다" },
      { assert: `[...${OPTIONS}].every((el) => el.querySelector('.srch-name').textContent.includes('한'))`, message: '결과의 이름에 한이 든다' },
      { measure: { name: 'han-count', eval: `${OPTIONS}.length` } },
      ...RETYPE('ㅎㅈ'),
      { assert: `${OPTIONS}.length >= 1`, message: "초성 'ㅎㅈ'으로 결과가 1개 이상 나온다" },
      { assert: `(() => { const cho = (s) => [...s].map((c) => { const code = c.charCodeAt(0) - 0xAC00; return code >= 0 && code < 11172 ? 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(code / 588)] : c }).join(''); return [...${OPTIONS}].every((el) => cho(el.querySelector('.srch-name').textContent).includes('ㅎㅈ')) })()`, message: '결과는 모두 초성에 ㅎㅈ이 든 한글 이름이다' },
      ...RETYPE('한ㅈ'),
      { assert: `${OPTIONS}.length >= 1 && [...${OPTIONS}].every((el) => /한[지준]/.test(el.querySelector('.srch-name').textContent))`, message: "치는 중인 끝 자음 '한ㅈ': 한 바로 뒤 글자의 초성이 ㅈ인 이름이 나온다" },
      // 한글 입력기는 치는 중에 덜 된 음절을 보인다: 한지후를 치면 핝(한 + ㅈ), 한짛(한지 + ㅎ)을 지나고, 서준을 치면 서주를 지난다. 그때도 결과가 비면 안 된다
      ...RETYPE('핝'),
      { assert: `${OPTIONS}.length >= 1 && [...${OPTIONS}].every((el) => /한[지준]/.test(el.querySelector('.srch-name').textContent))`, message: "입력기가 보여 주는 '핝'(한지를 치는 중): 결과가 비지 않고 한 바로 뒤에 ㅈ으로 시작하는 글자가 오는 이름이 나온다" },
      ...RETYPE('한짛'),
      { assert: `${OPTIONS}.length >= 1 && [...${OPTIONS}].every((el) => el.querySelector('.srch-name').textContent.replace(/ /g, '') === '한지후')`, message: "입력기가 보여 주는 '한짛'(한지후를 치는 중): 한지후가 나온다" },
      ...RETYPE('서주'),
      { assert: `${OPTIONS}.length >= 1 && [...${OPTIONS}].every((el) => el.querySelector('.srch-name').textContent.includes('서준'))`, message: "입력기가 보여 주는 '서주'(서준을 치는 중): 서준이 든 이름이 나온다" },
      ...RETYPE('한 지후'),
      { assert: `${OPTIONS}.length >= 1 && [...${OPTIONS}].every((el) => el.querySelector('.srch-name').textContent.replace(/ /g, '') === '한지후')`, message: "띄어쓰기를 가리지 않는다: '한 지후'로 한지후를 찾는다" },
      ...RETYPE('1005'),
      { assert: `${OPTIONS}.length === 1 && ${OPTIONS}[0].dataset.uid === '1005'`, message: '4자리 숫자 1005는 그 고유 번호의 선수 한 명이다' },
      { assert: `${OPTIONS}[0].querySelector('.srch-name').textContent === '차로운'`, message: '그 선수의 이름이 나온다' },
      ...RETYPE('ㅎㅈㅎㅎㅎㅎ'),
      { assert: `${OPTIONS}.length === 0 && document.body.textContent.includes('찾는 선수가 없습니다')`, message: '맞는 이름이 없으면 없다는 안내가 나온다' },
      ...RETYPE('Émile'),
      { assert: `${OPTIONS}.length === 1 && ${OPTIONS}[0].querySelector('.srch-name').textContent.startsWith('Émile')`, message: '악센트가 든 이름도 찾는다' },
      ...RETYPE('emile vaubrunel'),
      { assert: `${OPTIONS}.length === 1`, message: '악센트와 띄어쓰기, 대소문자를 가리지 않는다(emile vaubrunel)' },
      { assert: "document.querySelector('.srch-row .srch-ability') !== null && document.querySelector('.srch-row .srch-age') !== null && document.querySelector('.srch-row .srch-pos') !== null && document.querySelector('.srch-row .srch-club') !== null", message: '한 줄에 이름, 나이, 포지션, 소속, 현재·잠재 능력이 칸으로 나뉘어 있다' },
      { assert: `[...document.querySelectorAll('.srch *')].filter((el) => el.children.length === 0 && el.textContent.trim()).every((el) => parseFloat(getComputedStyle(el).fontSize) >= 12.5)`, message: '찾기 창의 모든 글자는 12.5px 이상이다' },
      { shot: 'typed' }
    ]
  },
  {
    name: 'keys-search-pick',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { eval: WATCH_PAINT },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '한' },
      { wait: { until: `${OPTIONS}.length >= 2` } },
      { key: 'ArrowDown' },
      { assert: `${OPTIONS}[1].getAttribute('aria-selected') === 'true' && ${OPTIONS}[0].getAttribute('aria-selected') === 'false'`, message: '↓로 두 번째 줄이 골라진다' },
      { assert: `document.activeElement.getAttribute('aria-activedescendant') === ${OPTIONS}[1].id`, message: '입력 칸의 aria-activedescendant가 고른 줄을 가리킨다' },
      { eval: "window.__second = document.querySelectorAll('.srch-row')[1].dataset.uid; window.__secondName = document.querySelectorAll('.srch-row')[1].querySelector('.srch-name').textContent" },
      { key: 'Enter' },
      { wait: { until: "document.querySelector('.pl-host .player-drawer') !== null" } },
      { assert: `${DIALOG} === null`, message: 'Enter로 찾기 창이 닫힌다' },
      { assert: `${PANEL}.dataset.uid === window.__second`, message: '대시보드에 고른 선수(두 번째 줄)의 창이 얹혔다' },
      { assert: `${PANEL}.querySelector('h2').textContent === window.__secondName`, message: '창의 이름이 고른 선수와 같다' },
      { assert: BIG_NUMBER, message: '큰 숫자가 그려져 있다' },
      { assert: "window.__paint.first !== null && window.__paint.first.big === true", message: '먼저 그릴 값(seed)으로 창이 처음 그려질 때 이미 큰 숫자가 있다' },
      { assert: "window.__paint.first.reading === false", message: "처음 그려질 때 '읽는 중' 글이 없다(불러오는 중 글 없이 숫자가 바로 보인다)" },
      { assert: "window.__paint.first.cols === false", message: '능력치 목록은 게임에 물은 답이 온 뒤에 그려진다(처음 그림에는 없다)' },
      { wait: { until: "window.__paint.cols !== null" } },
      { assert: "window.__paint.cols.at - window.__paint.first.at >= 140", message: '게임에 물은 답 요청은 0.15초 늦춰진다(처음 그림과 답 사이 140ms 이상)' },
      { measure: { name: 'profile-after-first-paint-ms', eval: 'Math.round(window.__paint.cols.at - window.__paint.first.at)' } },
      { assert: FOCUS_IN_PANEL, message: '찾기 창에서 연 창은 초점을 가져간다' },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${OPTIONS}.length === 1 && ${OPTIONS}[0].dataset.uid === window.__second`, message: '치기 전에는 이번 실행에서 본 선수가 나온다(방금 본 선수)' },
      { assert: "document.querySelector('.srch-head').textContent === '최근에 본 선수'", message: "그 목록의 제목은 '최근에 본 선수'다" },
      { shot: 'recent' }
    ]
  },
  {
    // 게임이 3분마다 값을 다시 보내는 것을 ?tick=3(3초마다)으로 흉내 낸다: 창이 닫히지도, 접혔다 펴지지도, 스크롤이 움직이지도 않는다
    name: 'keys-refresh-keeps-panel',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005', 'tick=3'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      {
        eval: `(() => {
          window.__panel = document.querySelector('.player-drawer')
          window.__lost = false
          window.__ticks = 0
          document.querySelector('.player-drawer .drawer-body').scrollTop = 240
          new MutationObserver(() => {
            const panel = document.querySelector('.player-drawer')
            if (!panel || !panel.querySelector('.pl-cols') || !panel.querySelector('.pl-three')) window.__lost = true
          }).observe(document.body, { childList: true, subtree: true })
          return null
        })()`
      },
      { wait: 7500 },
      { assert: `${PANEL} === window.__panel`, message: '게임 값이 두 번 이상 다시 오는 동안 창은 같은 요소다(닫히지도 다시 만들어지지도 않는다)' },
      { assert: 'window.__lost === false', message: '다시 받는 동안 능력치와 몸값 칸이 사라졌다 나타나지 않는다(앞 답을 그대로 보인다)' },
      { assert: `${PANEL}.querySelector('.drawer-body').scrollTop === 240`, message: '창 안의 스크롤이 그대로다' },
      { assert: `${PANEL}.dataset.uid === '1005' && ${PANEL}.querySelector('h2').textContent === '차로운'`, message: '같은 선수가 열려 있다' }
    ]
  },
  {
    // 최근에 본 선수는 다섯 명까지, 최근 것이 앞, 겹치지 않는다. 다른 선수로 넘어가면 창 안은 맨 위에서 시작한다
    name: 'keys-recent-five',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { eval: "document.querySelector('.player-drawer .drawer-body').scrollTop = 300; undefined" },
      { assert: "document.querySelector('.player-drawer .drawer-body').scrollTop > 100", message: '창 안을 아래로 내렸다' },
      ...[1006, 1007, 1008, 1009, 1010].flatMap((uid) => [
        { key: 'Control+K' },
        { wait: { until: `${DIALOG} !== null` } },
        { type: String(uid) },
        { wait: { until: `${OPTIONS}.length === 1 && ${OPTIONS}[0].dataset.uid === '${uid}'` } },
        { key: 'Enter' },
        { wait: { until: `${DIALOG} === null && ${PANEL} !== null && ${PANEL}.dataset.uid === '${uid}'` } }
      ]),
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: `${PANEL}.querySelector('.drawer-body').scrollTop === 0`, message: '다른 선수로 넘어가면 창 안이 맨 위에서 시작한다' },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${OPTIONS}.length === 5`, message: '최근에 본 선수는 다섯 명이다(여섯 명을 봤다)' },
      { assert: `[...${OPTIONS}].map((el) => el.dataset.uid).join() === '1010,1009,1008,1007,1006'`, message: '최근 것이 앞이고 가장 오래된 1005는 빠졌다' },
      { assert: `[...${OPTIONS}].every((el) => el.querySelector('.srch-meta').textContent.trim().length > 0)`, message: '줄마다 설명(포지션, 나이, 구단) 한 줄이 있다' },
      { assert: "document.querySelectorAll('.srch [title]').length === 0", message: '찾기 창 안에 기본 풍선(title)이 없다' },
      { shot: 'recent' }
    ]
  },
  {
    name: 'keys-esc-order',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: FOCUS_IN_PANEL, message: '창에 초점이 있다' },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { key: 'Escape' },
      { assert: `${DIALOG} === null`, message: '창이 열린 채 Ctrl+K 뒤 Esc 한 번: 찾기 창이 닫힌다' },
      { assert: `${PANEL} !== null`, message: '선수 정보 창은 그대로 열려 있다(찾기 창만 닫혔다)' },
      { assert: FOCUS_IN_PANEL, message: '찾기 창이 닫히면 초점이 선수 정보 창으로 돌아간다' },
      { key: 'Escape' },
      { assert: `${PANEL} === null`, message: 'Esc 한 번 더: 선수 정보 창이 닫힌다' },
      { assert: "document.querySelector('.pl-host') === null", message: '닫힌 창은 자리도 남기지 않는다' }
    ]
  },
  {
    name: 'keys-esc-needs-focus',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { eval: 'document.activeElement && document.activeElement.blur()' },
      { key: 'Escape' },
      { assert: `${PANEL} !== null`, message: '창 안에 초점이 없을 때의 Esc는 선수 정보 창을 닫지 않는다' },
      { eval: `${PANEL}.focus()` },
      { key: 'Escape' },
      { assert: `${PANEL} === null`, message: '창 안에 초점이 있으면 Esc가 창을 닫는다' }
    ]
  },
  {
    name: 'keys-esc-tooltip-first',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { eval: "document.querySelector('.player-drawer .drawer-head .btn').focus()" },
      { key: 'Tab' },
      { key: 'Shift+Tab' },
      { wait: 150 },
      { assert: "document.querySelector('.float-tip:popover-open') !== null", message: '키보드로 닿은 닫기 단추의 풍선이 떠 있다' },
      { key: 'Escape' },
      { assert: `document.querySelector('.float-tip:popover-open') === null && ${PANEL} !== null`, message: '풍선이 떠 있을 때의 Esc는 풍선만 닫는다' },
      { key: 'Escape' },
      { assert: `${PANEL} === null`, message: '다음 Esc가 선수 정보 창을 닫는다' }
    ]
  },
  {
    name: 'keys-ime-enter',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '한' },
      { wait: { until: `${OPTIONS}.length >= 1` } },
      { eval: `${INPUT}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }))` },
      { wait: 150 },
      { assert: `${DIALOG} !== null && document.querySelector('.player-drawer') === null`, message: '한글을 조합하는 중의 Enter는 무시한다(찾기 창이 그대로고 창이 열리지 않는다)' },
      { key: 'Enter' },
      { wait: { until: "document.querySelector('.player-drawer') !== null" } },
      { assert: `${DIALOG} === null`, message: '조합이 아닐 때의 Enter는 고른 선수를 연다' }
    ]
  },
  {
    // 0.12초를 기다리는 사이에 친 Enter는 앞 글의 답('한'의 맨 위 줄)이 아니라 지금 글('한지')의 답에서 고른다
    name: 'keys-search-enter-while-waiting',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '한' },
      { wait: { until: `${OPTIONS}.length >= 2` } },
      { eval: "window.__before = document.querySelector('.srch-row .srch-name').textContent" },
      { assert: "!window.__before.startsWith('한지')", message: "'한'의 맨 위 줄은 한지로 시작하지 않는다(앞 글의 답에서 고르면 틀린 선수가 열려 이 시험이 가려낸다)" },
      { type: '지' },
      { key: 'Enter' },
      { wait: { until: `${PANEL} !== null` } },
      { assert: `${DIALOG} === null`, message: '답이 오면 찾기 창이 닫힌다' },
      { assert: `${PANEL}.querySelector('h2').textContent.startsWith('한지')`, message: "'한'을 쳐서 나온 줄이 아니라 '한지'의 답에서 첫 줄(한지로 시작하는 이름)이 열린다" },
      { assert: `${PANEL}.querySelector('h2').textContent !== window.__before`, message: "앞 글('한')의 맨 위 선수가 열리지 않았다" }
    ]
  },
  {
    // 답을 기다리는 사이에 글을 더 고치면 그 Enter는 버린다(그 글의 답이 아니므로)
    name: 'keys-search-enter-then-type',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '한' },
      { wait: { until: `${OPTIONS}.length >= 2` } },
      { type: '지' },
      // 글쇠 걸음은 친 뒤 0.12초를 쉬어서 그 사이에 답이 와 버린다. 쉬지 않게 같은 Enter를 화면 안에서 보낸다
      { eval: "document.querySelector('.srch-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))" },
      { type: '후' },
      { wait: { until: `${OPTIONS}.length >= 1 && [...${OPTIONS}].every((el) => el.querySelector('.srch-name').textContent.startsWith('한지후'))` } },
      { wait: 300 },
      { assert: `${DIALOG} !== null && document.querySelector('.player-drawer') === null`, message: 'Enter 뒤에 글을 더 쳤으면 그 Enter는 버려져 찾기 창이 그대로 열려 있다' },
      { key: 'Enter' },
      { wait: { until: "document.querySelector('.player-drawer') !== null" } },
      { assert: `${PANEL}.querySelector('h2').textContent.startsWith('한지후')`, message: '새 Enter는 마지막 글의 선수를 연다' }
    ]
  },
  {
    // 먼저 그릴 값(seed)으로 큰 숫자를 그린 창은, 게임의 답이 0.45초 늦어도 '읽는 중' 글이 뜨지 않는다(뜨면 아래 칸이 한 줄 밀렸다 돌아온다)
    name: 'keys-seeded-no-reading-text',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { eval: DELAY_PROFILE(300) },
      { eval: WATCH_PAINT },
      { eval: WATCH_READING },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '한' },
      { wait: { until: `${OPTIONS}.length >= 1` } },
      { key: 'Enter' },
      { wait: { until: "document.querySelector('.pl-host .player-drawer') !== null" } },
      { assert: BIG_NUMBER, message: '답이 오기 전에 큰 숫자가 그려져 있다' },
      { wait: { until: "window.__paint.cols !== null", timeout: 6000 } },
      { assert: "window.__paint.cols.at - window.__paint.first.at >= 400", message: '게임의 답은 처음 그림보다 0.4초 넘게 늦게 왔다(늦춤이 먹혔다)' },
      { wait: 700 },
      { assert: 'window.__reading === false', message: "먼저 그릴 값이 있는 창에는 답이 늦어도 '읽는 중' 글이 한 번도 뜨지 않았다" },
      { assert: "window.__paint.first.reading === false", message: '처음 그림에도 없었다' }
    ]
  },
  {
    // 줄을 빠르게(0.06초 간격) 다섯 번 바꿔도 같다: 줄 값으로 먼저 그리므로 기다리는 동안에도 큰 숫자가 있고 읽는 중 글이 없다
    name: 'keys-row-switch-no-reading-text',
    viewport: '1304x800',
    steps: [
      { goto: url('squad'), fresh: true },
      { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 6" } },
      { eval: WATCH_READING },
      {
        eval: `(async () => {
          const cells = [...document.querySelectorAll('.table-scroll tbody tr.row td.sticky-col')].slice(0, 5)
          for (const cell of cells) {
            cell.click()
            await new Promise((resolve) => setTimeout(resolve, 60))
          }
          return cells.length
        })()`
      },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { wait: 800 },
      { assert: BIG_NUMBER, message: '줄을 옮기는 동안과 뒤에도 큰 숫자가 그려져 있다' },
      { assert: 'window.__reading === false', message: "줄을 0.06초 간격으로 다섯 번 바꿔도 '읽는 중' 글이 한 번도 뜨지 않았다" }
    ]
  },
  {
    // 초점은 열기 요청 하나에 한 번만 가져간다: 화면을 옮겼다 돌아와 창이 다시 그려져도 메뉴 줄에 둔 키보드 자리를 뺏지 않고,
    // 그 뒤 App이 다시 그려져도(게임 값이 다시 옴: 미리보기의 ?tick=1, 글자 크기를 바꿈) 마찬가지다
    name: 'keys-focus-given-once',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005', 'tick=1'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: FOCUS_IN_PANEL, message: '번호로 연 창은 열릴 때 초점을 가져간다' },
      { eval: COUNT_LINKS },
      // 다른 화면으로 옮기면 창이 내려가고(그 화면에는 열린 선수가 없다), 키보드 쓰는 사람은 화면 안의 다른 단추에 자리를 잡는다
      { goto: url('settings', 'open=1005', 'tick=1') },
      { wait: { until: `${PANEL} === null` } },
      { eval: "window.__mine = [...document.querySelectorAll('button')].find((b) => !b.disabled && b.offsetParent !== null); window.__mine.focus(); undefined" },
      { assert: 'document.activeElement === window.__mine', message: '다른 화면의 단추에 키보드 자리를 잡았다' },
      { goto: url('dashboard', 'open=1005', 'tick=1') },
      { wait: { until: `${PANEL} !== null` } },
      { wait: 300 },
      { assert: `${PANEL}.dataset.uid === '1005'`, message: '돌아오면 같은 선수의 창이 그대로 열려 있다' },
      { assert: 'document.activeElement === window.__mine', message: '돌아온 창은 초점을 다시 가져가지 않는다(키보드 자리가 그 단추에 그대로다)' },
      // 창이 다시 그려지는 일이 더 생겨도 같다: 돌아온 창이 이미 가져간 요청을 새 요청으로 잘못 세면 이때 초점이 창으로 넘어온다
      ...REDRAW_APP(1, `document.activeElement === window.__mine && ${PANEL} !== null && !${FOCUS_IN_PANEL}`, '초점이 그 단추에 그대로고 창으로 넘어오지 않는다'),
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '1006' },
      { wait: { until: `${OPTIONS}.length === 1` } },
      { key: 'Enter' },
      { wait: { until: `${PANEL} !== null && ${PANEL}.dataset.uid === '1006'` } },
      { assert: FOCUS_IN_PANEL, message: '새로 연 요청은 다시 초점을 가져간다' }
    ]
  },
  {
    // 글을 쓰고 있는 칸에서도 같다: 설정의 숫자 칸에 초점을 두고 게임 값이 다시 와도(?tick=2), 글자 크기를 바꿔도 초점이 창으로 넘어오지 않는다
    name: 'keys-focus-given-once-input',
    viewport: '1304x800',
    steps: [
      { goto: url('settings', 'open=1005', 'tick=2'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: `${PANEL}.closest('.pl-host') !== null && ${FOCUS_IN_PANEL}`, message: '설정 화면에 얹힌 창은 열릴 때 초점을 가져간다' },
      { eval: COUNT_LINKS },
      { goto: url('dashboard', 'open=1005', 'tick=2') },
      { wait: { until: `${PANEL} === null` } },
      { goto: url('settings', 'open=1005', 'tick=2') },
      { wait: { until: `${PANEL} !== null` } },
      { wait: 300 },
      { assert: `${PANEL}.dataset.uid === '1005' && !${FOCUS_IN_PANEL}`, message: '설정으로 돌아오면 같은 선수의 창이 열려 있고 초점은 가져가지 않았다' },
      { eval: "window.__num = document.querySelector('.weights input[type=\"number\"]'); window.__num.focus({ preventScroll: true }); undefined" },
      { assert: "document.activeElement === window.__num && window.__num.type === 'number'", message: '설정의 숫자 칸(역할 가중치)에 초점을 두었다' },
      ...REDRAW_APP(2, `document.activeElement === window.__num && ${PANEL} !== null && !${FOCUS_IN_PANEL}`, '초점이 숫자 칸에 그대로고 창으로 넘어오지 않는다')
    ]
  },
  {
    // 한 부품이 두 화면의 요청 사이를 오가는 경우: 오른쪽에 얹는 창의 자리(PlayerPanelHost)는 하나라서, 설정에서 새로 연 창이 대시보드에서 열었던 창으로 바뀐다.
    // 대시보드의 창은 이미 초점을 가져간 요청이므로, 옮긴 뒤에도 그 뒤 App이 다시 그려져도 초점을 가져가지 않는다
    name: 'keys-focus-given-once-switch',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005', 'tick=1'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { eval: COUNT_LINKS },
      { goto: url('settings', 'open=1005', 'tick=1') },
      { wait: { until: `${PANEL} === null` } },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '1006' },
      { wait: { until: `${OPTIONS}.length === 1` } },
      { key: 'Enter' },
      { wait: { until: `${PANEL} !== null && ${PANEL}.dataset.uid === '1006'` } },
      { assert: FOCUS_IN_PANEL, message: '설정 화면에서 새로 연 창(1006)은 초점을 가져간다' },
      { eval: "window.__panel = document.querySelector('.player-drawer'); window.__mine = [...document.querySelectorAll('button')].find((b) => !b.disabled && b.offsetParent !== null); window.__mine.focus(); undefined" },
      { assert: 'document.activeElement === window.__mine', message: '메뉴 줄의 단추로 키보드 자리를 옮겼다' },
      { goto: url('dashboard', 'open=1005', 'tick=1') },
      { wait: { until: `${PANEL} !== null && ${PANEL}.dataset.uid === '1005'` } },
      { wait: 300 },
      { assert: `${PANEL} === window.__panel && ${PANEL}.closest('.pl-host') !== null && document.querySelectorAll('.player-drawer').length === 1`, message: '대시보드에는 열어 두었던 창(1005)이 하나 열려 있고, 새로 만든 창이 아니라 설정에 있던 창 부품이 그대로 요청만 바뀌었다' },
      { assert: 'document.activeElement === window.__mine', message: '다른 화면의 요청으로 바뀐 창도 이미 가져간 요청이라 초점을 가져가지 않는다' },
      ...REDRAW_APP(1, `document.activeElement === window.__mine && ${PANEL} !== null && !${FOCUS_IN_PANEL}`, '초점이 그 단추에 그대로고 창으로 넘어오지 않는다')
    ]
  },
  {
    // 세이브를 적용하기 전(?empty)에는 찾을 수 없다고 이유와 다음 할 일 단추로 말한다
    name: 'keys-search-nosave',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'empty'), fresh: true },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '한' },
      { wait: { until: "document.querySelector('.srch .ui-empty') !== null" } },
      { assert: "document.querySelector('.srch .ui-empty-title').textContent === '세이브를 먼저 적용해 주세요'", message: '세이브가 없으면 먼저 적용하라고 말한다' },
      { assert: `${OPTIONS}.length === 0 && [...document.querySelectorAll('.srch .ui-empty .btn')].map((b) => b.textContent.trim()).join() === '세이브 고르기'`, message: '다음 할 일 단추는 세이브 고르기 하나다' },
      { shot: 'nosave' },
      { click: { selector: '.srch .ui-empty .btn' } },
      { assert: `${DIALOG} === null`, message: '단추를 누르면 찾기 창이 닫힌다(연결 화면은 화면 틀이 듣는다)' }
    ]
  },
  {
    name: 'keys-search-mouse',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '한' },
      { wait: { until: `${OPTIONS}.length >= 3` } },
      { eval: "window.__third = document.querySelectorAll('.srch-row')[2].dataset.uid" },
      { click: { selector: '.srch-row', nth: 2 } },
      { wait: { until: "document.querySelector('.player-drawer') !== null" } },
      { assert: `${PANEL}.dataset.uid === window.__third`, message: '줄을 눌러도 그 선수의 창이 열린다' },
      { assert: `${DIALOG} === null`, message: '찾기 창은 닫힌다' }
    ]
  },
  {
    name: 'keys-focus-trap',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { key: 'Tab' },
      { assert: `${DIALOG}.contains(document.activeElement)`, message: 'Tab으로 나가도 초점이 찾기 창 안에 있다' },
      { key: 'Shift+Tab' },
      { key: 'Shift+Tab' },
      { assert: `${DIALOG}.contains(document.activeElement)`, message: 'Shift+Tab으로도 창 밖으로 나가지 않는다' },
      { key: 'Escape' },
      { assert: `${DIALOG} === null`, message: 'Esc로 닫힌다' }
    ]
  },
  {
    name: 'keys-width-861-900',
    viewport: '861x700',
    steps: [
      { goto: url('dashboard', 'open=1005'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: `Math.abs(${PANEL}.getBoundingClientRect().right - innerWidth) <= 1`, message: '861px: 창의 오른쪽 끝이 화면 폭과 같다(왼쪽에 붙지 않는다)' },
      { assert: `${PANEL}.getBoundingClientRect().left <= 60`, message: '861px: 창이 화면 왼쪽 끝에서 시작한다(메뉴 줄 아래를 덮는다)' },
      { viewport: '880x640' },
      { wait: 200 },
      { assert: `Math.abs(${PANEL}.getBoundingClientRect().right - innerWidth) <= 1`, message: '880px: 창의 오른쪽 끝이 화면 폭과 같다' },
      { measure: { name: 'panel-880', eval: `(() => { const r = ${PANEL}.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), innerWidth } })()` } },
      { viewport: '900x700' },
      { wait: 200 },
      { assert: `Math.abs(${PANEL}.getBoundingClientRect().right - innerWidth) <= 1`, message: '900px: 창의 오른쪽 끝이 화면 폭과 같다' },
      { viewport: '901x700' },
      { wait: 200 },
      { assert: `Math.abs(${PANEL}.getBoundingClientRect().right - innerWidth) <= 1 && ${PANEL}.getBoundingClientRect().width <= 461`, message: '901px: 오른쪽에 460px 폭으로 얹힌다' },
      { viewport: '380x520' },
      { wait: 200 },
      { assert: `Math.abs(${PANEL}.getBoundingClientRect().right - innerWidth) <= 1 && ${PANEL}.getBoundingClientRect().left >= 0`, message: '380px: 창이 화면 안에 있고 오른쪽 끝이 화면 폭과 같다' },
      { assert: "document.documentElement.scrollWidth <= innerWidth", message: '380px: 문서가 가로로 넘치지 않는다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-table-targets',
    viewport: '1304x800',
    steps: [
      { goto: url('targets'), fresh: true },
      { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      { wait: { until: "document.querySelector('.table-wrap > .player-drawer') !== null" } },
      { assert: BIG_NUMBER, message: '영입 후보의 표에서 연 창도 큰 숫자가 바로 보인다(줄의 값으로 먼저 그림)' },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null", message: '창이 표 옆(.table-wrap의 바로 아래)에 붙어 있다' },
      { assert: "document.querySelector('.pl-foot') !== null && document.querySelector('.pl-foot').textContent.includes('에디터에서 열기')", message: '에디터에서 열기 단추가 아래 단추 줄에 있다' },
      { assert: "document.querySelector('.pl-host') === null && document.querySelectorAll('.player-drawer').length === 1", message: '표 화면의 붙은 창과 오른쪽에 얹는 창이 겹쳐 하나 더 뜨지 않는다' },
      { assert: "document.querySelectorAll('.player-drawer [title]').length === 0", message: '표에서 연 창에도 기본 풍선(title)이 없다' },
      { measure: { name: 'targets-attr-top', eval: ATTR_TOP } },
      { assert: `${ATTR_TOP} > 0 && ${ATTR_TOP} <= 620`, message: '표에서 연 창도 능력치 제목이 620px 안이다' },
      { shot: 'end' }
    ]
  },
  {
    // 같은 선수(이미 열려 있는 1005)를 찾기 창에서 다시 열면 uid는 그대로여도 새 열기 요청이라 초점을 가져간다
    name: 'keys-reopen-same-takes-focus',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard', 'open=1005', 'tick=1'), fresh: true },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: FOCUS_IN_PANEL, message: '번호로 연 창은 열릴 때 초점을 가져간다' },
      { eval: COUNT_LINKS },
      { eval: "window.__mine = document.querySelector('.nav-item'); window.__mine.focus(); undefined" },
      { assert: `document.activeElement === window.__mine && !${FOCUS_IN_PANEL}`, message: '초점을 메뉴 줄의 단추로 옮겼다(창은 그대로 열려 있다)' },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '1005' },
      { wait: { until: `${OPTIONS}.length === 1 && ${OPTIONS}[0].dataset.uid === '1005'` } },
      { key: 'Enter' },
      { wait: { until: `${DIALOG} === null` } },
      { wait: 300 },
      { assert: `${PANEL} !== null && ${PANEL}.dataset.uid === '1005'`, message: '같은 선수(1005)의 창이 그대로 하나 열려 있다' },
      { assert: FOCUS_IN_PANEL, message: '같은 선수를 찾기 창에서 다시 열어도 새 요청이라 창이 초점을 가져간다' },
      { eval: "window.__mine.focus(); undefined" },
      ...REDRAW_APP(1, `document.activeElement === window.__mine && ${PANEL} !== null && !${FOCUS_IN_PANEL}`, '그 요청은 이미 초점을 가져갔으므로 다시 그려져도 초점이 창으로 넘어오지 않는다')
    ]
  },
  {
    // 표에서 여는 길(DrawerDock, from 'table'): 표가 초점을 쥐고, Esc가 창을 닫아도 초점은 표에 있고, 게임 값이 다시 와도 초점도 창도 그대로다
    name: 'keys-table-focus-path',
    viewport: '1304x800',
    steps: [
      { goto: url('targets', 'tick=2'), fresh: true },
      { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
      { eval: FOCUS_BEFORE_FRAME },
      { key: 'Tab' },
      { assert: "document.activeElement === document.querySelector('.table-scroll')", message: '표 틀에 초점이 있다' },
      { key: 'Enter' },
      { wait: { until: `${PANEL} !== null` } },
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null", message: '창이 표 옆(.table-wrap 바로 아래)에 붙었다' },
      { assert: "document.activeElement === document.querySelector('.table-scroll')", message: '표에서 연 창은 초점을 가져가지 않는다(표가 초점을 쥔다)' },
      { eval: COUNT_LINKS },
      ...REDRAW_APP(2, `document.activeElement === document.querySelector('.table-scroll') && ${PANEL} !== null`, '표의 초점이 그대로고 창이 닫히지 않는다'),
      { key: 'Escape' },
      { assert: `${PANEL} === null`, message: 'Esc로 창이 닫힌다' },
      { assert: "document.activeElement === document.querySelector('.table-scroll') && document.querySelector('.ptable tbody tr.row.current') !== null", message: 'Esc 뒤 초점은 표에 있고 지금 줄이 그대로다' },
      // Tab으로 창 안에 들어갔다가 Esc로 닫으면 들어온 곳(표)으로 돌아간다
      { key: 'Enter' },
      { wait: { until: `${PANEL} !== null` } },
      { key: 'Tab' },
      { assert: FOCUS_IN_PANEL, message: '표에서 Tab을 누르면 초점이 창 안으로 들어간다' },
      // 닫기 단추에 키보드 초점이 닿으면 풍선이 바로 뜬다: 첫 Esc는 풍선을, 다음 Esc가 창을 닫는다
      { key: 'Escape' },
      { key: 'Escape' },
      { assert: `${PANEL} === null && document.activeElement === document.querySelector('.table-scroll')`, message: '창 안에서 Esc로 닫으면 초점이 표로 돌아간다' }
    ]
  },
  {
    name: 'keys-table-squad-compare',
    viewport: '1304x800',
    steps: [
      { goto: url('squad'), fresh: true },
      { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { assert: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교에 담기'))", message: '스쿼드: 비교에 담기 단추가 아래 단추 줄에 있다' },
      { click: { selector: '.pl-foot .btn', text: '비교에 담기' } },
      { wait: { until: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교에서 빼기'))" } },
      { assert: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교 보기 (1명)'))", message: '담으면 비교 보기 (1명)이 나온다' }
    ]
  },
  {
    name: 'keys-dashboard-name',
    viewport: '1304x800',
    steps: [
      { goto: url('dashboard'), fresh: true },
      { wait: { until: "document.querySelector('.dash-name') !== null" } },
      { assert: "document.querySelector('.dash-drawer') === null", message: '대시보드의 옛 서랍(.dash-drawer)이 없다' },
      { click: '.dash-name' },
      { wait: { until: "document.querySelector('.pl-host .player-drawer .pl-cols') !== null" } },
      { assert: BIG_NUMBER, message: '대시보드에서 이름을 눌러 연 창도 큰 숫자가 그려진다' },
      { click: { selector: '.pl-host .btn.icon' } },
      { assert: "document.querySelector('.player-drawer') === null", message: '닫기 단추로 닫힌다' }
    ]
  }
]

/** 사진 한 장(크기 × 테마)을 찍는 걸음. sizes: 이 사진에서 찍을 크기와 테마 */
const photo = (name, sizes, make) => ({
  name: `photo-${name}`,
  steps: sizes.flatMap(({ size, themes }) => themes.flatMap((theme) => [{ viewport: size }, ...make(theme), { shot: `${size}-${theme}` }]))
})
const both = (size) => ({ size, themes: THEMES })
const blue = (size) => ({ size, themes: ['blue'] })

const WAIT_PANEL = { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } }

const photos = [
  photo('open-dashboard', [both('1304x800'), both('960x700')], (theme) => [{ goto: url('dashboard', 'open=1005', themeQuery(theme)), fresh: true }, WAIT_PANEL]),
  photo('open-settings', [both('1304x800'), both('960x700')], (theme) => [{ goto: url('settings', 'open=1005', themeQuery(theme)), fresh: true }, WAIT_PANEL]),
  photo('open-basis', [both('1304x800'), both('960x700')], (theme) => [{ goto: url('dashboard', 'open=1005', 'basis', themeQuery(theme)), fresh: true }, WAIT_PANEL]),
  photo('open-basis-lower', [both('1304x800')], (theme) => [
    { goto: url('dashboard', 'open=1005', 'basis', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.player-drawer .pl-hidden') !== null" } },
    { eval: "document.querySelector('.player-drawer .drawer-body').scrollTop = 470" },
    { wait: 200 }
  ]),
  photo('open-free-agent', [both('1304x800')], (theme) => [{ goto: url('dashboard', 'open=1028', themeQuery(theme)), fresh: true }, WAIT_PANEL]),
  photo('open-narrow', [blue('880x640'), blue('380x520')], (theme) => [{ goto: url('dashboard', 'open=1005', 'basis', themeQuery(theme)), fresh: true }, WAIT_PANEL]),
  photo('find-han', [both('1304x800'), blue('960x700')], (theme) => [
    { goto: url('dashboard', `find=${encodeURIComponent('한')}`, themeQuery(theme)), fresh: true },
    { wait: { until: `${OPTIONS}.length > 0` } }
  ]),
  photo('find-choseong', [both('1304x800'), blue('960x700')], (theme) => [
    { goto: url('dashboard', `find=${encodeURIComponent('ㅎㅈ')}`, themeQuery(theme)), fresh: true },
    { wait: { until: `${OPTIONS}.length > 0` } }
  ]),
  photo('find-empty', [blue('1304x800')], (theme) => [{ goto: url('dashboard', 'find', themeQuery(theme)), fresh: true }, { wait: { until: `${DIALOG} !== null` } }]),
  photo('find-narrow', [blue('380x520')], (theme) => [
    { goto: url('dashboard', `find=${encodeURIComponent('한')}`, themeQuery(theme)), fresh: true },
    { wait: { until: `${OPTIONS}.length > 0` } }
  ]),
  photo('table-targets', [both('1304x800')], (theme) => [
    { goto: url('targets', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
    { click: '.table-scroll tbody tr.row td.sticky-col' },
    WAIT_PANEL
  ])
]

export default {
  unit: 'P',
  scenarios: [...keys, ...photos]
}
