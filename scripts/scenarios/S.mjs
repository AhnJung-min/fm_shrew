/*
  단위 S(껍데기와 대시보드 첫 실행: 사이드바, 연결 단추, 화면 차례, 화면 머리, 길잡이)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/S.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 shell-로 시작하는 것은 껍데기(사이드바, 연결 단추, 뒤로, 머리), first-run-으로 시작하는 것은 대시보드 첫 실행(길잡이, 한 번 알림, 말,
  꺼진 기능 표지)의 단언이고, photo-로 시작하는 것은 증거 사진이다(photo-first-run: 대시보드 ?empty ?off ?old를 두 크기 × 두 테마로).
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

// =====================================================================================================================
// 대시보드 첫 실행(길잡이, 한 번 알림, 말, 꺼진 기능 표지)
// =====================================================================================================================

/** 길잡이 걸음의 이름들(끝난 걸음의 낭독용 ', 끝남'은 뺀 보이는 이름) */
const STEP_TITLES = "[...document.querySelectorAll('.first-run .ui-step-title')].map((el) => el.firstChild.textContent.trim()).join('|')"
const MAIN_TEXT = "document.querySelector('.main').textContent.replace(/\\s+/g, ' ')"
/** 옛 말: 이 단위의 화면에서 모두 없어져야 하는 글(계획 3.4, 3.10). 읽지 못함 계열도 '정보 없음'으로 모았다 */
const OLD_WORDS = ['홈으로 가기', '홈에서 세이브 고르기', '시작 화면으로', '시작 화면에서 세이브 고르기', 'FM이 꺼져 있습니다', '확인 못 함', '읽지 못함', 'FM이 켜져 있는지 확인하고']
const NO_OLD_WORDS = `(() => { const text = ${MAIN_TEXT}; return ${JSON.stringify(OLD_WORDS)}.every((word) => !text.includes(word)) })()`
const NOTICE_TEXT = '메뉴가 바뀌었습니다. 시작은 왼쪽 아래 연결로 옮겼습니다.'
const NOTICE_KEY = 'fmb.notice.menu-v1'

/** 첫 실행 길잡이가 보이는 화면에서 같은 단언들(?empty, ?noteam 공통) */
const GUIDE_BASICS = (size) => [
  { wait: { until: "document.querySelector('.first-run') !== null" } },
  { assert: "document.querySelectorAll('.first-run').length === 1", message: `${size}: 길잡이 덩어리가 하나다` },
  {
    assert: "document.querySelectorAll('.page-body .dash-card, .page-body .panel, .page-body .ui-empty, .page-body .empty, .page-body .game-cards').length === 0",
    message: `${size}: 빈 패널을 늘어놓지 않는다(길잡이 말고 카드·패널·빈 화면 부품이 0개다)`
  },
  { assert: `${STEP_TITLES} === '세이브 고르기|내 팀 확인|적용'`, message: `${size}: 세 걸음은 세이브 고르기, 내 팀 확인, 적용이다` },
  { assert: "document.querySelector('.first-run ol.ui-steps') !== null && document.querySelectorAll('.first-run .ui-step-mark').length === 3", message: `${size}: 연결 화면과 같은 점선 길 부품(StepPath)이다` },
  { assert: "document.querySelectorAll('.first-run .btn.primary').length === 1", message: `${size}: 주 단추는 하나다` },
  { assert: NO_OLD_WORDS, message: `${size}: 옛 말(시작 화면으로, 확인 못 함, FM이 켜져 있는지 확인하고 등)이 없다` },
  {
    assert: "(() => { const note = document.querySelector('.first-run-note'); const block = document.querySelector('.first-run'); return note !== null && (block.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && note.textContent === 'FM을 켜 두면 능력치가 게임의 지금 값으로 바뀝니다. 글자가 작으면 설정에서 키울 수 있습니다.' })()",
    message: `${size}: 덩어리 아래에 중립 글 한 줄이 있다`
  },
  { assert: "document.querySelector('.page-head').textContent.includes('대시보드') && document.querySelector('.page-back') !== null", message: `${size}: 머리는 다른 화면과 같은 틀(뒤로 단추, 제목)이다` }
]

/**
 * 미리보기의 읽기 함수(api.worldDashboard 같은 것)를 같은 모듈 객체에서 바꿔 끼운다. 앱이 쓰는 api와 같은 모듈이라 화면이 바뀐 함수를 부른다(미리보기 전용).
 * 원래 함수는 window.__fmbApi에 한 번 두고, 주소를 새로 열면(goto fresh) 모두 원래대로 돌아온다.
 */
const API_SWAP = (assignments) => ({
  eval: `import('/src/api.ts').then((m) => {
    const api = m.api
    window.__fmbApi ??= { worldDashboard: api.worldDashboard, worldSeason: api.worldSeason, worldClub: api.worldClub }
    ${assignments}
  })`
})
/** 대시보드를 한 번 떠났다가 돌아와 다시 읽게 한다(화면이 새로 그려지며 바뀐 읽기 함수를 부른다) */
const REMOUNT_DASHBOARD = [{ click: '.nav-item[data-route="settings"]' }, { click: '.nav-item[data-route="dashboard"]' }]
/** 게임이 켜져 있는데 구단 값에 답하지 않은 모양(카드 안에 '다시 읽기'가 다음 할 일인 경우) */
const NO_ANSWER_CLUB = "{ ok: false, reason: 'noAnswer', message: '게임에서 값을 읽지 못했습니다.', readAt: null, profile: null, facilities: [], finances: [], players: [], report: null, paths: {} }"

const firstRun = [
  {
    name: 'first-run-empty',
    steps: [
      ...SIZES.flatMap((size) => [
        { viewport: size },
        ...FRESH(url('dashboard', 'empty')),
        ...GUIDE_BASICS(size),
        { assert: "document.querySelector('.first-run .btn.primary').textContent.trim() === '세이브 고르기'", message: `${size}: 주 단추는 세이브 고르기다` },
        { assert: "document.querySelector('.first-run .ui-step-current .ui-step-title').firstChild.textContent.trim() === '세이브 고르기'", message: `${size}: 지금 할 걸음은 세이브 고르기다` },
        { assert: "document.querySelector('.first-run').textContent.includes('세이브 파일은 읽기만 합니다. 백업에서 되돌릴 때만, 지금 세이브를 사본으로 남긴 뒤 바꿉니다.')", message: `${size}: 첫 걸음 아래에 믿음 문장(세이브는 읽기만 합니다)이 있다` },
        {
          assert: "(() => { const step = document.querySelector('.first-run .ui-step'); const line = step.querySelector('.first-run-line'); const button = step.querySelector('.btn.primary'); return line !== null && button !== null && step.contains(line) && (line.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 })()",
          message: `${size}: 믿음 문장은 첫 걸음 안, 주 단추 위에 있다`
        },
        { assert: `document.querySelector('.menu-notice') !== null && document.querySelector('.menu-notice').textContent.includes(${JSON.stringify(NOTICE_TEXT)})`, message: `${size}: 메뉴가 바뀐 것을 알리는 한 줄이 보인다` },
        { assert: "document.querySelectorAll('.main [title]').length === 0", message: `${size}: 첫 실행 화면에 기본 풍선(title)이 없다` }
      ]),
      { shot: 'end' }
    ]
  },
  {
    name: 'first-run-button',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard', 'empty')),
      { wait: { until: "document.querySelector('.first-run') !== null" } },
      { click: '.first-run .btn.primary' },
      { assert: "document.querySelector('.conn').getAttribute('aria-current') === 'page'", message: '주 단추를 누르면 연결 화면이 열린다(연결 단추가 고른 표시다)' },
      { assert: "document.querySelector('.first-run') === null && !document.querySelector('.page-head h1').textContent.includes('대시보드')", message: '길잡이가 아니라 연결 화면이 보인다' },
      // 연결 화면의 머리는 그 화면 주인(E)이 PageHead로 바꾸므로 여기서는 글쇠로 돌아간다
      { key: 'Alt+ArrowLeft' },
      { assert: "document.querySelector('.first-run') !== null", message: '뒤로 가면 대시보드의 길잡이로 돌아온다' }
    ]
  },
  {
    name: 'first-run-notice',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard', 'empty')),
      { wait: { until: "document.querySelector('.menu-notice') !== null" } },
      { assert: "document.querySelector('.menu-notice').getAttribute('role') === 'status' && document.querySelector('.menu-notice-close').getAttribute('aria-label') === '알림 닫기'", message: '알림은 상태 알림(role=status)이고 닫기 단추가 이름을 가진다' },
      { assert: "document.querySelector('.menu-notice-close').getBoundingClientRect().width >= 32 && document.querySelector('.menu-notice-close').getBoundingClientRect().height >= 32", message: '닫기 단추는 누를 곳이 32px 이상이다' },
      { assert: `localStorage.getItem(${JSON.stringify(NOTICE_KEY)}) === null`, message: '닫기 전에는 기억한 것이 없다' },
      { click: '.menu-notice-close' },
      { assert: "document.querySelector('.menu-notice') === null", message: '닫으면 한 줄이 사라진다' },
      { assert: `localStorage.getItem(${JSON.stringify(NOTICE_KEY)}) === '1'`, message: '닫은 것을 이 PC에 기억한다(fmb.notice.menu-v1)' },
      { goto: url('dashboard', 'empty'), fresh: true },
      { wait: { until: "document.querySelector('.first-run') !== null" } },
      { assert: "document.querySelector('.menu-notice') === null", message: '다시 읽어도 다시 보이지 않는다' },
      { goto: url('dashboard'), fresh: true },
      { wait: { until: "document.querySelector('#dash-brief') !== null" } },
      { assert: "document.querySelector('.menu-notice') === null", message: '세이브를 적용한 대시보드에서도 다시 보이지 않는다' },
      // 기억을 비우면(새 설치) 채워진 대시보드 맨 위에도 한 번 보인다
      ...FRESH(url('dashboard')),
      { wait: { until: "document.querySelector('#dash-brief') !== null" } },
      { assert: "document.querySelector('.dash > .menu-notice') !== null && document.querySelector('.dash').firstElementChild === document.querySelector('.menu-notice')", message: '채워진 대시보드에서는 맨 위에 한 줄로 보인다' },
      { assert: "document.querySelector('.menu-notice').getBoundingClientRect().width >= document.querySelector('#dash-brief').getBoundingClientRect().width - 1", message: '알림은 카드와 같은 폭을 다 쓴다' }
    ]
  },
  {
    name: 'first-run-noteam',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard', 'noteam')),
      ...GUIDE_BASICS('1304x800'),
      { assert: "document.querySelector('.first-run .ui-step-done .ui-step-title').firstChild.textContent.trim() === '세이브 고르기'", message: '세이브를 읽었으니 첫 걸음은 끝난 걸음이다(체크 아이콘)' },
      { assert: "document.querySelector('.first-run .ui-step-current .ui-step-title').firstChild.textContent.trim() === '내 팀 확인'", message: '지금 할 걸음은 내 팀 확인이다' },
      { assert: "document.querySelector('.first-run .btn.primary').textContent.trim() === '내 팀 확인'", message: '주 단추는 내 팀 확인 하나다' },
      { assert: "!document.querySelector('.first-run').textContent.includes('세이브 파일은 읽기만 합니다')", message: '끝난 첫 걸음에는 믿음 문장을 다시 보이지 않는다' },
      { click: '.first-run .btn.primary' },
      { assert: "document.querySelector('.conn').getAttribute('aria-current') === 'page'", message: '주 단추를 누르면 연결 화면이 열린다' }
    ]
  },
  {
    name: 'first-run-filled',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard')),
      { wait: { until: "document.querySelector('#dash-brief') !== null" } },
      { assert: "document.querySelector('.first-run') === null", message: '세이브를 적용하고 내 팀을 알면 길잡이가 없고 브리핑이 온다' },
      { wait: { until: "document.querySelector('.game-cards .gc-grid') !== null", timeout: 8000 } },
      { assert: NO_OLD_WORDS, message: '채워진 대시보드에도 옛 말이 없다' },
      { assert: "document.querySelectorAll('.main [title]').length === 0", message: '대시보드에 기본 풍선(title)이 하나도 없다(풍선은 data-tip이다)' },
      {
        assert: "document.querySelectorAll('.rec-card .rec-total .score-cell').length === document.querySelectorAll('.rec-card').length && document.querySelectorAll('.rec-card').length > 0",
        message: '영입 추천 줄마다 점수 칸(ScoreCell)이 하나씩 있다'
      },
      {
        assert: "[...document.querySelectorAll('.rec-total .score-cell-value')].every((el) => getComputedStyle(el).fontWeight === '800' && getComputedStyle(el).color === getComputedStyle(el.closest('.rec-card')).color)",
        message: '점수 숫자는 가장 굵은 800이고 색을 입히지 않았다(카드 글자색 그대로)'
      },
      { assert: "[...document.querySelectorAll('.rec-total .ui-tag')].every((el) => el.textContent.trim().length > 0)", message: '점수 아래에 등급 태그가 있다' },
      { assert: "document.querySelectorAll('.rec-tier').length === 0", message: '옛 등급 글자(.rec-tier)가 남아 있지 않다' },
      {
        assert: "[...document.querySelectorAll('#dash-overpaid .rank li p.num .money')].length > 0 && [...document.querySelectorAll('#dash-overpaid .rank li p.num .money')].every((el) => getComputedStyle(el).whiteSpace === 'nowrap')",
        message: '금액은 .money라 단위가 다음 줄로 떨어지지 않는다'
      },
      { shot: 'end' }
    ]
  },
  {
    name: 'first-run-off-old',
    viewport: '1304x800',
    steps: [
      // 게임이 꺼진 평소 상태: 구단 카드는 지우지 않고 한 줄로 까닭을 적는다(중립 점과 보조 글자색)
      ...FRESH(url('dashboard', 'off')),
      { wait: { until: "document.querySelector('.game-cards-off') !== null" } },
      { assert: "document.querySelector('.game-cards-off .dot.idle') !== null && document.querySelector('.game-cards-off').textContent.includes('FM을 켜고 세이브를 불러오면')", message: '?off: 구단 카드 자리에 중립 한 줄 안내가 있다' },
      { assert: NO_OLD_WORDS, message: '?off: 옛 말이 없다' },
      // 옛 플러그인: 꺼진 기능 표지(중립 태그와 바꾸는 법). 버전 숫자는 풍선에만
      { goto: url('dashboard', 'old'), fresh: true },
      { wait: { until: "document.querySelector('.feature-off') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.feature-off .ui-tag').textContent.trim() === '플러그인을 바꾸면 보입니다' && document.querySelector('.feature-off .ui-tag').classList.contains('ui-tag-neutral')", message: '?old: 구단 카드 자리에 중립 태그 하나(플러그인을 바꾸면 보입니다)가 있다' },
      { assert: "document.querySelector('.feature-off-how').textContent.trim() === '바꾸는 법' && document.querySelector('.feature-off-how').getBoundingClientRect().height >= 32", message: "?old: '바꾸는 법' 단추가 있고 누를 곳이 32px 이상이다" },
      { assert: "!/\\d+\\.\\d+\\.\\d+/.test(document.querySelector('.feature-off').textContent)", message: '?old: 화면에 보이는 글에는 버전 숫자가 없다' },
      { assert: "/0\\.11\\.0/.test(document.querySelector('.feature-off .ui-tag').dataset.tip) && /0\\.8\\.0/.test(document.querySelector('.feature-off .ui-tag').dataset.tip)", message: '?old: 버전 숫자(필요한 0.11.0, 지금 0.8.0)는 풍선(data-tip)에만 있다' },
      { assert: "document.querySelector('.game-cards .gc-off') !== null && !document.querySelector('.game-cards').textContent.includes('FM을 완전히 껐다가')", message: '?old: 옛 안내 문장 대신 표지가 있다' },
      // 올리기 전에 태그를 화면 가운데로 올려 가라앉기를 기다린다. 태그가 화면 맨 아래에 붙은 채로 올리면, 올리는 걸음(hover)이 하는
      // scrollIntoView가 일으킨 scroll 사건이 막 뜨려던 풍선을 닫는다(스크롤하면 풍선이 닫히는 것은 제품의 뜻이라 시나리오가 맞춘다)
      { eval: "document.querySelector('.feature-off').scrollIntoView({ block: 'center' })" },
      { wait: 300 },
      { hover: '.feature-off .ui-tag' },
      { wait: 600 },
      { assert: `${BUBBLE_OPEN} !== null && ${BUBBLE_OPEN}.textContent.includes('0.11.0')`, message: '?old: 태그에 마우스를 올리면 버전 숫자가 든 풍선이 뜬다' },
      { shot: 'tag' },
      { click: '.feature-off-how' },
      { assert: "document.querySelector('.conn').getAttribute('aria-current') === 'page'", message: "?old: '바꾸는 법'을 누르면 연결 화면이 열린다" }
    ]
  },
  {
    name: 'first-run-reading',
    viewport: '1304x800',
    steps: [
      // 값이 도는 동안: 0.2초 안에 끝나는 일에는 읽는 중 표시를 띄우지 않고, 끝나면 사라진다
      ...FRESH(url('dashboard')),
      { wait: { until: "document.querySelector('#dash-brief') !== null" } },
      { wait: { until: "document.querySelector('.game-cards .gc-grid') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.ui-loading') === null", message: '값이 다 오면 읽는 중 표시가 남아 있지 않다' }
    ]
  },
  {
    name: 'first-run-retry',
    viewport: '1304x800',
    steps: [
      // 읽지 못한 뒤 '다시 읽기'를 누르면 옛 오류 화면이 그대로 남지 않고(단추가 듣지 않는 것처럼 보인다) 읽는 중 표시가 뜬다.
      // 값이 오지 않는 상태는 미리보기의 읽기 함수를 같은 모듈 객체에서 바꿔 끼워 만든다(goto로 다시 읽으면 원래대로 돌아온다)
      ...FRESH(url('dashboard')),
      { wait: { until: "document.querySelector('#dash-brief') !== null" } },
      // (1) 구단 자료를 읽지 못했을 때
      API_SWAP("api.worldDashboard = async () => { throw new Error('probe') }"),
      ...REMOUNT_DASHBOARD,
      { wait: { until: "document.querySelector('.dash-wide .ui-empty-problem') !== null" } },
      { assert: "document.querySelector('.dash-wide .ui-empty .btn').textContent.trim() === '다시 읽기'", message: '구단 자료를 읽지 못하면 이유 한 줄과 다시 읽기 단추가 있다' },
      API_SWAP("api.worldDashboard = () => new Promise((resolve) => setTimeout(() => resolve(window.__fmbApi.worldDashboard()), 2500))"),
      { click: '.dash-wide .ui-empty .btn' },
      { assert: "document.querySelector('.dash-wide .ui-empty') === null", message: "구단 자료: '다시 읽기'를 누르면 옛 오류 화면이 사라진다(눌렀다는 것이 보인다)" },
      { wait: { until: "document.querySelector('.dash-wide .ui-loading') !== null", timeout: 3000 } },
      { assert: "document.querySelector('.dash-wide .ui-loading').textContent === '구단 자료 읽는 중입니다'", message: '구단 자료: 오래 걸리면 읽는 중 표시가 뜬다' },
      { wait: { until: "document.querySelector('#dash-brief') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.dash-wide .ui-empty') === null && document.querySelector('.dash-wide .ui-loading') === null", message: '구단 자료: 읽기가 끝나면 값으로 채워진다' },
      // (2) 경기 기록을 읽지 못했을 때(구단 자료는 잘 읽는다)
      API_SWAP("api.worldDashboard = window.__fmbApi.worldDashboard; api.worldSeason = async () => { throw new Error('probe') }"),
      ...REMOUNT_DASHBOARD,
      { wait: { until: "document.querySelector('.dash-season .ui-empty-problem') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.dash-season .ui-empty .btn').textContent.trim() === '다시 읽기'", message: '경기 기록을 읽지 못하면 이유 한 줄과 다시 읽기 단추가 있다' },
      API_SWAP("api.worldSeason = () => new Promise((resolve) => setTimeout(() => resolve(window.__fmbApi.worldSeason()), 2500))"),
      { click: '.dash-season .ui-empty .btn' },
      { assert: "document.querySelector('.dash-season .ui-empty') === null", message: "경기 기록: '다시 읽기'를 누르면 옛 오류 화면이 사라진다" },
      { wait: { until: "document.querySelector('.dash-season .ui-loading') !== null", timeout: 3000 } },
      { assert: "document.querySelector('.dash-season .ui-loading').textContent === '경기 기록 읽는 중입니다'", message: '경기 기록: 오래 걸리면 읽는 중 표시가 뜬다' },
      { wait: { until: "document.querySelector('.dash-season .next-match') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.dash-season .ui-empty') === null && document.querySelector('.dash-season .ui-loading') === null", message: '경기 기록: 읽기가 끝나면 값으로 채워진다' },
      // (3) 구단 카드(게임에서 읽는 값)가 답이 없을 때
      API_SWAP(`api.worldSeason = window.__fmbApi.worldSeason; api.worldClub = async () => (${NO_ANSWER_CLUB})`),
      ...REMOUNT_DASHBOARD,
      { wait: { until: "document.querySelector('.game-cards .ui-empty-problem') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.game-cards .ui-empty .btn').textContent.trim() === '다시 읽기' && document.querySelector('.gc-refresh') === null", message: '구단 카드: 카드 안에 다시 읽기 단추가 있고 머리에는 같은 단추가 없다' },
      API_SWAP("api.worldClub = () => new Promise((resolve) => setTimeout(() => resolve(window.__fmbApi.worldClub()), 2500))"),
      { click: '.game-cards .ui-empty .btn' },
      { assert: "document.querySelector('.game-cards .ui-empty') === null", message: "구단 카드: '다시 읽기'를 누르면 옛 오류 화면이 사라진다" },
      { wait: { until: "document.querySelector('.game-cards .ui-loading') !== null", timeout: 3000 } },
      { assert: "document.querySelector('.game-cards .ui-loading').textContent === '구단 정보 읽는 중입니다'", message: '구단 카드: 오래 걸리면 읽는 중 표시가 뜬다' },
      { wait: { until: "document.querySelector('.game-cards .gc-grid') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.game-cards .ui-empty') === null", message: '구단 카드: 읽기가 끝나면 값으로 채워진다' }
    ]
  }
]

/**
 * 증거 사진(shots/S/first-run): 대시보드 ?empty(길잡이), ?off(구단 카드 자리의 한 줄 안내), ?old(꺼진 기능 표지)를 두 크기 × 두 테마로.
 * ?off와 ?old는 구단 카드가 화면 가운데에 오게 내려서 찍는다. 이름은 <상태>-<크기>-<테마>(카드 사진은 <상태>-cards-<크기>-<테마>)
 */
const CARDS_IN_VIEW = "(() => { const el = document.querySelector('.game-cards, .game-cards-off'); if (el) el.scrollIntoView({ block: 'center' }) })()"
const photos = [
  {
    name: 'photo-first-run',
    steps: SIZES.flatMap((size) =>
      ['blue', 'black'].flatMap((theme) =>
        ['empty', 'off', 'old'].flatMap((state) => [
          { viewport: size },
          ...FRESH(`/?${state}${theme === 'black' ? '&theme=black' : ''}#dashboard`),
          { wait: { until: "document.querySelector('.page-head h1') !== null" } },
          { wait: 900 },
          ...(state === 'empty' ? [] : [{ eval: CARDS_IN_VIEW }, { wait: 300 }]),
          { shot: state === 'empty' ? `${state}-${size}-${theme}` : `${state}-cards-${size}-${theme}` }
        ])
      )
    )
  }
]

export default {
  unit: 'S',
  scenarios: [...shell, ...firstRun, ...photos]
}
