/*
  단위 S(껍데기와 대시보드 첫 실행: 사이드바, 연결 단추, 화면 차례, 화면 머리, 길잡이)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/S.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 shell-로 시작하는 것은 껍데기(사이드바, 연결 단추, 뒤로, 머리), first-run-으로 시작하는 것은 대시보드 첫 실행의 단언이다.
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다. 잰 값(사이드바의 남는 높이 등)은 results.json의 measures에 남는다.

  주의: 하네스는 한 번 켠 브라우저의 같은 프로필로 시나리오를 잇따라 돌리고 localStorage를 비우지 않는다.
  사이드바 접힘과 한 번 알림은 localStorage에 기억되므로, 시나리오마다 처음에 FRESH로 비우고 시작한다.
  미리보기에는 본체가 없다: 항상 위에는 설정의 켬/끔이 목업 설정만 바꾼다(머리의 '항상 위' 단추가 따라 나타나고 사라지는지만 본다).
*/

const SIZES = ['1304x800', '960x700']

/** 사이드바를 보는 여섯 상태(연결 단추의 말은 lib/linkState.ts의 linkViewOf가 정한다) */
const STATES = [
  { id: 'connected', query: '', title: '가온 시티와 연결됨', tone: 'good' },
  { id: 'empty', query: 'empty', title: '세이브 고르기', tone: 'neutral' },
  { id: 'off', query: 'off', title: '게임과 연결되지 않음', tone: 'neutral' },
  { id: 'offseen', query: 'off&seen', title: 'FM이 꺼져 있음', tone: 'neutral' },
  { id: 'old', query: 'old', title: '플러그인을 바꿔야 합니다', tone: 'warn' },
  { id: 'noteam', query: 'noteam', title: '내 팀 확인', tone: 'neutral' }
]

const SCREENS = ['dashboard', 'home', 'squad', 'targets', 'compare', 'editor', 'backups', 'settings']

const url = (screen, ...queries) => {
  const query = queries.filter(Boolean).join('&')
  return `/${query ? '?' + query : ''}#${screen}`
}

/** 기억한 것(접힘, 한 번 알림)을 비우고 주소를 새로 연다 */
const FRESH = (target) => [{ goto: target, fresh: true }, { eval: 'localStorage.clear()' }, { goto: target, fresh: true }]

const SIDEBAR_WIDTH = "Math.round(document.querySelector('.sidebar').getBoundingClientRect().width)"
const BUBBLE_OPEN = "document.querySelector('.float-tip:popover-open')"
const NAV_CURRENT = "(document.querySelector('.nav-item[aria-current=\"page\"]')?.dataset.route ?? null)"
const BACK_OFF = "document.querySelector('.page-back')?.getAttribute('aria-disabled') === 'true'"
const BACK_ON = "document.querySelector('.page-back')?.getAttribute('aria-disabled') === 'false'"

/** 사이드바가 제 안에서 스크롤하지 않는가 */
const SIDEBAR_NO_SCROLL = "(() => { const side = document.querySelector('.sidebar'); return side.scrollHeight <= side.clientHeight + 1 })()"

/** 사이드바의 남는 높이: 칸을 내용만큼으로 줄였을 때의 높이와 지금 높이의 차(ui-audit.js의 sidebarFits와 같은 식) */
const SIDEBAR_FREE = `(() => {
  const side = document.querySelector('.sidebar')
  const saved = { alignSelf: side.style.alignSelf, height: side.style.height, minHeight: side.style.minHeight, overflowY: side.style.overflowY }
  side.style.alignSelf = 'start'
  side.style.height = 'min-content'
  side.style.minHeight = '0'
  side.style.overflowY = 'visible'
  const natural = side.getBoundingClientRect().height
  Object.assign(side.style, saved)
  return { free: Math.round((side.offsetHeight - natural) * 10) / 10, height: side.offsetHeight, content: Math.round(natural * 10) / 10, scrolls: side.scrollHeight > side.clientHeight + 1 }
})()`

/** 머리(.page-head) 안의 상자들이 서로 겹치지 않는가(뒤로 단추, 제목, 설명, 단추, 항상 위 단추) */
const HEAD_NO_OVERLAP = `(() => {
  const head = document.querySelector('.page-head')
  if (!head) return false
  const boxes = [...head.children].filter((el) => !el.classList.contains('spacer')).map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) return false
    }
  }
  return boxes.length > 0
})()`

/** 에디터에서 첫 선수의 첫 숫자 칸을 한 칸 올려 고친 선수 1명을 만든다(A의 시나리오와 같은 걸음) */
const EDIT_ONE_PLAYER = [
  { goto: '/#editor', fresh: true },
  { wait: { until: "document.querySelector('.editor-player') !== null" } },
  { click: '.editor-player' },
  { wait: { until: "document.querySelector('.pl-input') !== null" } },
  { click: '.pl-input' },
  { key: 'ArrowUp' },
  { assert: "[...document.querySelectorAll('button')].some((b) => b.textContent.includes('모두 버리기'))", message: '고친 선수가 1명 생겨 모두 버리기 단추가 보인다' }
]

/** 마우스 옆 단추(3은 뒤로, 4는 앞으로)를 흉내 낸다(앱의 처리기는 window의 mouseup을 듣는다) */
const SIDE_BUTTON = (button) => ({ eval: `window.dispatchEvent(new MouseEvent('mouseup', { button: ${button}, bubbles: true, cancelable: true }))` })

const shell = [
  {
    name: 'shell-sidebar-fits',
    steps: SIZES.flatMap((size) =>
      STATES.flatMap((state) => [
        { viewport: size },
        { goto: url('dashboard', state.query), fresh: true },
        { wait: { until: "document.querySelector('.conn') !== null" } },
        { assert: SIDEBAR_NO_SCROLL, message: `${size} ?${state.query || '연결됨'}: 사이드바가 안쪽 스크롤 없이 들어간다` },
        { measure: { name: `free-${size}-${state.id}`, eval: SIDEBAR_FREE } }
      ])
    )
  },
  {
    name: 'shell-menu',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard')),
      { assert: `${SIDEBAR_WIDTH} === 236`, message: '펼친 사이드바는 236px이다' },
      { assert: "document.querySelectorAll('.nav-item').length === 7", message: '메뉴는 일곱 항목(시작이 없다)이다' },
      { assert: "![...document.querySelectorAll('.nav-item')].some((el) => el.textContent.includes('시작'))", message: "메뉴에 '시작'이 없다" },
      { assert: "[...document.querySelectorAll('.nav-item')].every((el) => Math.round(el.getBoundingClientRect().height) === 40)", message: '메뉴 줄이 모두 40px이다' },
      { assert: "document.querySelectorAll('.nav-hint').length === 0", message: '메뉴 아래 설명 줄이 없다' },
      { assert: "document.querySelectorAll('.nav-group').length === 3 && document.querySelectorAll('.nav-divider').length === 2", message: '이름 없는 구분선으로 세 묶음이다' },
      { assert: "[...document.querySelectorAll('.nav-group')].map((group) => [...group.querySelectorAll('.nav-item')].map((el) => el.dataset.route).join(',')).join('|') === 'dashboard,squad,targets|compare,editor,backups|settings'", message: '묶음은 대시보드·스쿼드·영입 후보 / 선수 비교·에디터·백업 / 설정이다' },
      { assert: "getComputedStyle(document.querySelector('.sidebar')).backgroundColor === getComputedStyle(document.body).backgroundColor", message: '사이드바 바탕은 화면 바탕(--bg)과 같다' },
      {
        assert: `(() => {
          const surface = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()
          const probe = document.createElement('i')
          probe.style.backgroundColor = surface
          document.body.appendChild(probe)
          const expected = getComputedStyle(probe).backgroundColor
          probe.remove()
          return getComputedStyle(document.querySelector('.conn')).backgroundColor === expected
        })()`,
        message: '연결 단추 바탕은 사이드바보다 한 단계 올린 --surface다'
      },
      {
        assert: "(() => { const q = (s) => document.querySelector(s); const after = (a, b) => (q(a).compareDocumentPosition(q(b)) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0; return after('.sidebar-club', '.side-search') && after('.side-search', '.nav') && after('.nav', '.conn') })()",
        message: '구단 이름 아래에 선수 찾기 칸, 그 아래에 메뉴, 맨 아래에 연결 단추다'
      },
      { assert: "document.querySelector('.side-search').textContent.includes('선수 찾기') && document.querySelector('.side-search kbd').textContent === 'Ctrl+K'", message: '찾기 칸에 선수 찾기와 Ctrl+K가 보인다' },
      { assert: "document.querySelectorAll('.sidebar [title]').length === 0", message: '사이드바에 기본 풍선(title)이 남아 있지 않다' },
      { assert: "document.querySelector('.nav-item[data-route=\"dashboard\"]').getAttribute('aria-current') === 'page'", message: '지금 화면(대시보드)이 고른 표시다' },
      { click: '.nav-item[data-route="squad"]' },
      { assert: `${NAV_CURRENT} === 'squad'`, message: '스쿼드를 누르면 스쿼드로 간다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'shell-collapse',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard')),
      { assert: `${SIDEBAR_WIDTH} === 236`, message: '처음에는 펼쳐 있다' },
      { assert: "document.querySelector('.sidebar-toggle').getAttribute('aria-expanded') === 'true'", message: '접기 단추는 펼친 상태를 알린다' },
      // 단추로 접기
      { click: '.sidebar-toggle' },
      { assert: `${SIDEBAR_WIDTH} === 56`, message: '접기 단추를 누르면 사이드바가 56px이다' },
      { assert: "document.querySelector('.sidebar-toggle').getAttribute('aria-label') === '메뉴 펴기'", message: '접힌 동안 단추 이름은 메뉴 펴기다' },
      { assert: "[...document.querySelectorAll('.nav-item')].every((el) => Math.round(el.getBoundingClientRect().height) === 40 && Math.round(el.getBoundingClientRect().width) === 40)", message: '접힌 메뉴 항목은 40×40이고 이름 글자는 숨는다' },
      { assert: "[...document.querySelectorAll('.nav-label')].every((el) => el.getBoundingClientRect().width === 0)", message: '접히면 메뉴 이름 글자가 보이지 않는다' },
      { assert: "document.querySelector('.sidebar').scrollWidth <= document.querySelector('.sidebar').clientWidth", message: '접힌 사이드바에 가로 넘침이 없다' },
      { assert: "[...document.querySelectorAll('.nav-item')].every((el) => el.getAttribute('aria-label') && el.getAttribute('aria-label').length > 0)", message: '접힌 메뉴 항목마다 낭독 이름이 있다' },
      // 접힌 메뉴의 풍선
      { hover: '.nav-item[data-route="squad"]' },
      { wait: 600 },
      { assert: `${BUBBLE_OPEN} !== null && ${BUBBLE_OPEN}.textContent.startsWith('스쿼드: ')`, message: '접힌 메뉴 항목에 마우스를 올리면 이름과 설명 풍선이 뜬다' },
      { hover: '.conn' },
      { wait: 600 },
      { assert: `${BUBBLE_OPEN} !== null && ${BUBBLE_OPEN}.textContent.startsWith('가온 시티와 연결됨: ')`, message: '접힌 연결 단추의 풍선은 연결 상태의 말이다' },
      { hover: '.side-search' },
      { wait: 600 },
      { assert: `${BUBBLE_OPEN} !== null && ${BUBBLE_OPEN}.textContent.startsWith('선수 찾기')`, message: '접힌 찾기 칸의 풍선은 선수 찾기와 글쇠다' },
      { hover: { x: 640, y: 400 } },
      // 다시 읽어도 접힘 유지
      { goto: url('dashboard'), fresh: true },
      { assert: `${SIDEBAR_WIDTH} === 56`, message: '다시 읽어도 접힘이 유지된다' },
      // Ctrl+B로 펴기
      { key: 'Control+b' },
      { assert: `${SIDEBAR_WIDTH} === 236`, message: 'Ctrl+B가 접힌 사이드바를 편다' },
      { goto: url('dashboard'), fresh: true },
      { assert: `${SIDEBAR_WIDTH} === 236`, message: '다시 읽어도 펼침이 유지된다' },
      // Ctrl+B로 접기, 단추로 펴기
      { key: 'Control+b' },
      { assert: `${SIDEBAR_WIDTH} === 56`, message: 'Ctrl+B가 펼친 사이드바를 접는다' },
      { click: '.sidebar-toggle' },
      { assert: `${SIDEBAR_WIDTH} === 236`, message: '단추가 접힌 사이드바를 편다' },
      // 글 칸 안에서는 Ctrl+B를 듣지 않는다(굵게 같은 편집 글쇠와 부딪치지 않게)
      { goto: url('targets'), fresh: true },
      { wait: { until: "document.querySelector('input.field') !== null" } },
      { click: 'input.field' },
      { key: 'Control+b' },
      { assert: `${SIDEBAR_WIDTH} === 236`, message: '글 칸에 초점이 있을 때는 Ctrl+B가 접지 않는다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'shell-collapse-scene',
    viewport: '960x700',
    steps: [
      ...FRESH(url('dashboard', 'collapsed')),
      { assert: `${SIDEBAR_WIDTH} === 56`, message: '미리보기 ?collapsed는 접힌 채로 시작한다' },
      { assert: "localStorage.getItem('fmb.sidebar.collapsed') === null", message: '?collapsed는 기억하지 않는다(다음 장면으로 새지 않는다)' },
      { goto: url('dashboard'), fresh: true },
      { assert: `${SIDEBAR_WIDTH} === 236`, message: '?collapsed가 없는 주소는 펼쳐서 시작한다' }
    ]
  },
  {
    name: 'shell-narrow',
    viewport: '880x640',
    steps: [
      ...FRESH(url('dashboard')),
      { assert: `${SIDEBAR_WIDTH} === 56`, message: '900px 이하에서는 저절로 접혀 56px이다' },
      { assert: "document.querySelector('.sidebar-toggle') === null", message: '좁은 창에서는 접기 단추가 없다(고를 수 없는 것을 보이지 않는다)' },
      { key: 'Control+b' },
      { assert: "localStorage.getItem('fmb.sidebar.collapsed') === null", message: '좁은 창에서 Ctrl+B는 기억한 것을 바꾸지 않는다' },
      { assert: "document.querySelector('.conn-collapsed') !== null && document.querySelector('.side-search-text').getBoundingClientRect().width === 0", message: '연결 단추와 찾기 칸도 접힌 모양이다' },
      { viewport: '1304x800' },
      { wait: 300 },
      { assert: `${SIDEBAR_WIDTH} === 236`, message: '창을 넓히면 저절로 펼쳐진다' }
    ]
  },
  {
    name: 'shell-link-button',
    viewport: '1304x800',
    steps: STATES.flatMap((state) => [
      ...(state.id === 'connected' ? FRESH(url('dashboard', state.query)) : [{ goto: url('dashboard', state.query), fresh: true }]),
      { wait: { until: "document.querySelector('.conn') !== null" } },
      { assert: `document.querySelector('.conn .conn-title-text').textContent === ${JSON.stringify(state.title)}`, message: `?${state.query || '연결됨'}: 연결 단추의 말이 '${state.title}'이다` },
      { assert: `document.querySelector('.conn').dataset.tone === '${state.tone}'`, message: `?${state.query || '연결됨'}: 색은 ${state.tone}이다(초록은 연결됨에만, 주황은 옛 플러그인에만)` },
      { assert: "document.querySelector('.conn').getAttribute('aria-label').startsWith('연결 화면 열기')", message: '낭독 이름이 연결 화면 열기로 시작한다' },
      { assert: "document.querySelector('.conn .conn-head').textContent.trim() === '연결' && document.querySelector('.conn .conn-head svg') !== null", message: "단추 머리는 '연결'과 오른쪽 꺾쇠다" },
      { assert: "document.querySelector('.conn button, .conn a') === null", message: '연결 단추 안에 다른 단추가 없다' },
      { assert: "document.querySelector('.conn .conn-title svg, .conn .conn-title .conn-dot') !== null", message: '상태 아이콘이 말과 함께 있다(색만으로 알리지 않는다)' }
    ])
  },
  {
    name: 'shell-link-click',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard')),
      { click: '.conn' },
      { assert: "document.querySelector('.conn').getAttribute('aria-current') === 'page'", message: '연결 단추를 누르면 연결 화면이 열리고 단추가 고른 표시다' },
      { assert: "document.querySelector('.nav-item[aria-current=\"page\"]') === null", message: '그때 메뉴에서 고른 항목은 없다(연결 화면은 메뉴에 없다)' },
      { click: '.nav-item[data-route="dashboard"]' },
      { assert: "document.querySelector('.conn').getAttribute('aria-current') === null", message: '다른 화면으로 가면 연결 단추의 고른 표시가 풀린다' }
    ]
  },
  {
    name: 'shell-back',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard')),
      { assert: "document.querySelector('.page-back') !== null && document.querySelector('.page-back').dataset.tip === '뒤로'", message: "대시보드 머리에 뒤로 단추가 있고 풍선은 '뒤로'다" },
      { assert: BACK_OFF, message: '처음에는 갈 곳이 없어 뒤로 단추가 꺼진 모양이다' },
      { assert: "document.querySelector('.page-back').tabIndex === -1", message: '꺼진 동안은 Tab에서 건너뛴다' },
      { assert: "document.querySelector('.page-head').firstElementChild === document.querySelector('.page-back') && document.querySelector('.page-back').getBoundingClientRect().right <= document.querySelector('.page-head h1').getBoundingClientRect().left", message: '뒤로 단추는 머리의 맨 앞, 제목의 왼쪽이다' },
      { click: '.page-back' },
      { assert: `${NAV_CURRENT} === 'dashboard'`, message: '꺼진 단추를 눌러도 아무 일도 없다' },
      { click: '.nav-item[data-route="settings"]' },
      { click: '.nav-item[data-route="backups"]' },
      { assert: `${NAV_CURRENT} === 'backups' && ${BACK_ON}`, message: '두 번 옮기면 뒤로 단추가 켜진다' },
      { key: 'Alt+ArrowLeft' },
      { assert: `${NAV_CURRENT} === 'settings'`, message: 'Alt+← 한 번이면 설정이다' },
      { key: 'Alt+ArrowLeft' },
      { assert: `${NAV_CURRENT} === 'dashboard'`, message: 'Alt+← 두 번이면 대시보드다' },
      { assert: BACK_OFF, message: '처음 칸에 오면 뒤로 단추가 다시 꺼진다' },
      { key: 'Alt+ArrowLeft' },
      { assert: `${NAV_CURRENT} === 'dashboard'`, message: '처음 칸에서 Alt+←는 아무 일도 없다' },
      { key: 'Alt+ArrowRight' },
      { assert: `${NAV_CURRENT} === 'settings'`, message: 'Alt+→는 앞으로 간다' },
      SIDE_BUTTON(3),
      { assert: `${NAV_CURRENT} === 'dashboard'`, message: '마우스 옆 단추(뒤로)도 뒤로 간다' },
      SIDE_BUTTON(4),
      { assert: `${NAV_CURRENT} === 'settings'`, message: '마우스 옆 단추(앞으로)도 앞으로 간다' },
      { click: '.page-back' },
      { assert: `${NAV_CURRENT} === 'dashboard'`, message: '뒤로 단추를 누르면 뒤로 간다' },
      // 뒤로 간 뒤 새로 가면 앞쪽 기록을 버린다
      { click: '.nav-item[data-route="backups"]' },
      { key: 'Alt+ArrowRight' },
      { assert: `${NAV_CURRENT} === 'backups'`, message: '새로 간 뒤에는 앞쪽 기록이 없어 Alt+→가 아무 일도 없다' },
      // 연결 화면 열기 동작(꺼진 기능 태그의 '바꾸는 법'이 부른다)도 같은 차례에 쌓인다
      { click: '.conn' },
      { key: 'Alt+ArrowLeft' },
      { assert: `${NAV_CURRENT} === 'backups'`, message: '연결 화면에서 뒤로 가면 앞 화면이다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'shell-head-overlap',
    steps: SIZES.flatMap((size) => [
      { viewport: size },
      ...SCREENS.flatMap((screen) => [
        { goto: url(screen), fresh: true },
        { wait: { until: "document.querySelector('.page-head h1') !== null" } },
        { assert: HEAD_NO_OVERLAP, message: `${size} ${screen}: 머리 안의 단추와 제목의 상자가 겹치지 않는다` }
      ])
    ])
  },
  {
    name: 'shell-pin',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('settings')),
      { wait: { until: "document.querySelector('.app-set') !== null" } },
      { assert: "document.querySelector('.page-pin') === null", message: '항상 위가 꺼져 있으면 머리에 항상 위 단추가 없다' },
      { click: { selector: '[role="switch"]', text: '항상 위에 두기' } },
      { wait: { until: "document.querySelector('.page-pin') !== null" } },
      { assert: "document.querySelector('.page-pin').getAttribute('aria-pressed') === 'true' && document.querySelector('.page-pin').textContent.includes('항상 위')", message: '켜면 머리에 눌린 모양의 항상 위 단추가 나타난다' },
      { assert: "document.querySelector('.page-head').lastElementChild === document.querySelector('.page-pin')", message: '항상 위 단추는 머리의 맨 끝이다' },
      { assert: HEAD_NO_OVERLAP, message: '항상 위 단추가 머리의 다른 상자와 겹치지 않는다' },
      { goto: url('dashboard') },
      { wait: { until: "document.querySelector('.page-pin') !== null" } },
      { assert: "document.querySelector('.page-pin') !== null", message: '다른 화면의 머리에도 보인다' },
      { click: '.page-pin' },
      { wait: { until: "document.querySelector('.page-pin') === null" } },
      { assert: "document.querySelector('.page-pin') === null", message: '단추를 누르면 항상 위가 꺼지고 단추가 사라진다' }
    ]
  },
  {
    name: 'shell-editor-badge',
    viewport: '1304x800',
    steps: [
      ...EDIT_ONE_PLAYER,
      { assert: "document.querySelector('.nav-item[data-route=\"editor\"] .nav-mark') !== null", message: '고친 선수가 있으면 에디터 메뉴에 고침 표지가 붙는다' },
      { assert: "document.querySelector('.nav-item[data-route=\"editor\"]').getAttribute('aria-label') === '에디터, 고침 1명, 게임에 아직 넣지 않음'", message: '낭독 이름에 고침 표지가 빠지지 않는다' },
      { assert: "document.querySelector('.nav-mark').dataset.tip === '게임에 아직 넣지 않은 고친 선수 1명' && !document.querySelector('.nav-mark').hasAttribute('title')", message: '표지의 풍선은 title이 아니라 data-tip이다(풍선이 둘 뜨지 않는다)' },
      { assert: "document.querySelectorAll('.sidebar [title]').length === 0", message: '사이드바에 title 속성이 하나도 없다' },
      { click: '.sidebar-toggle' },
      { assert: "document.querySelector('.nav-item[data-route=\"editor\"]').getAttribute('aria-label').includes('고침 1명')", message: '접힌 모양에서도 이름에 고침이 들어 있다' },
      { assert: "document.querySelector('.nav-mark').getBoundingClientRect().width <= 12 && document.querySelector('.nav-mark-text').getBoundingClientRect().width === 0", message: '접힌 모양에서는 아이콘 모서리의 점이다' },
      { shot: 'collapsed' }
    ]
  }
]

export default {
  unit: 'S',
  scenarios: [...shell]
}
