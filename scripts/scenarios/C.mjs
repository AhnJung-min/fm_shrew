/*
  단위 C(표 위쪽과 창 잇기: 보강할 자리 고르기와 맥락 줄, 열 보기, 조건 줄, 선수 정보 창과 표 잇기, 비교 담기, 선수 차례, 고른 보기 기억)의
  시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/C.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 keys-로 시작하는 것은 단언(줄 수, 한 줄, 글쇠, 초점, 가려짐, 말)이고, photo-로 시작하는 것은 증거 사진이다.
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다. 잰 값(표의 보이는 줄 수와 들어갈 줄 수 등)은 results.json의 measures에 남는다.

  미리보기의 지어낸 자료를 쓴다: 영입 후보 번호는 1028(첫 줄, 긴 이름)과 1112(셋째 줄) 아래로, 내 팀(스쿼드)은 1000부터 1023까지 24명이다.
  장면 열쇠: ?slot=번호(고른 자리), ?scene=slot-open(자리 목록을 펼친 채), ?scene=conditions(조건 몇 개를 켠 채), ?pick=번호(그 줄의 창을 연 채),
  ?open=번호(고유 번호로 연 창), ?view=tactics(스쿼드 전술판), ?tick=초(그 간격으로 게임 값이 다시 온 알림).
  주의: 하네스는 한 번 켠 브라우저의 같은 프로필로 시나리오를 잇따라 돌리고 localStorage를 비우지 않는다. 고른 보기와 포지션은 이 PC에 기억되므로
  시나리오마다 처음에 FRESH로 비우고 시작한다. 미리보기(Edge, Chrome)는 글 칸에 초점이 있거나 모달이 열려 있으면 Alt+←/→를 앱이 듣지 않아
  브라우저의 뒤로 가기가 돌아 앱을 떠나므로, Alt+화살표 걸음 앞에서는 모달을 닫고 초점을 글 칸 밖에 둔다(앱에는 그 기본 동작이 없다).
*/

import { readFileSync } from 'node:fs'

/** 화면 안에서 재는 식(scripts/ui-audit.js)을 그대로 읽어 단언 안에서 돌린다 */
const AUDIT_SOURCE = readFileSync(new URL('../ui-audit.js', import.meta.url), 'utf8')
const RUN_AUDIT = `(() => { window.__fmbAuditOptions = { noFingerprint: true }; window.__audit = (0, eval)(${JSON.stringify(AUDIT_SOURCE)}); return true })()`
const AUDIT_NUMBERS = '({ tableRows: window.__audit.tableRows, tableRowCapacity: window.__audit.tableRowCapacity })'

const THEMES = ['blue', 'black']
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
const url = (screen, ...queries) => {
  const query = queries.filter(Boolean).join('&')
  return `/${query ? '?' + query : ''}#${screen}`
}

/** 기억한 것(고른 보기, 포지션)을 비우고 주소를 새로 연다 */
const FRESH = (target) => [{ goto: target, fresh: true }, { eval: 'localStorage.clear()' }, { goto: target, fresh: true }]

const FRAME = "document.querySelector('.table-scroll')"
const ROW_COUNT = "document.querySelectorAll('.ptable tbody tr.row').length"
const CURSOR = "document.querySelector('.ptable tbody tr.row.current')"
const CURSOR_UID = `Number(${CURSOR}?.dataset.uid)`
const PANEL = "document.querySelector('.player-drawer')"
const DIALOG = "document.querySelector('dialog[open]')"
const OPTIONS = "document.querySelectorAll('.srch-row')"
const LIST_OPEN = "document.querySelector('.float-list:popover-open')"
const PICKER = "document.querySelector('.ctx-slot-button')"
const PICKER_NAME = `${PICKER}.querySelector('.ctx-slot-name').textContent.trim()`
const NAV_CURRENT = "(document.querySelector('.nav-item[aria-current=\"page\"]')?.dataset.route ?? null)"
const FOCUS_IN_PANEL = `(() => { const el = document.querySelector('.player-drawer'); return !!el && el.contains(document.activeElement) })()`

const waitRows = (min = 3) => ({ wait: { until: `${ROW_COUNT} > ${min}`, timeout: 10_000 } })
const waitPanel = { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null", timeout: 8000 } }

/** 걸음을 n번 되풀이한다 */
const repeat = (n, make) => Array.from({ length: n }, (_, i) => make(i)).flat()

/** 문서 차례에서 표 틀 바로 앞에 있는 초점 닿는 요소에 초점을 둔다(그 다음 Tab이 표 틀로 간다) */
const FOCUS_BEFORE_FRAME = `(() => {
  const frame = ${FRAME}
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  const list = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')].filter((el) => !el.disabled && el.tabIndex >= 0 && visible(el))
  list[list.indexOf(frame) - 1].focus()
})()`

/** 마우스 옆 단추(3은 뒤로, 4는 앞으로)를 흉내 낸다(앱의 처리기는 window의 mouseup을 듣는다) */
const SIDE_BUTTON = (button) => ({ eval: `window.dispatchEvent(new MouseEvent('mouseup', { button: ${button}, bubbles: true, cancelable: true }))` })

/** 점(x, y)에서 가장 위에 보이는 요소가 root 안에 있는가(가려지지 않았는가) */
const VISIBLE_AT_CENTER = (selector) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)})
  if (!el) return false
  const b = el.getBoundingClientRect()
  const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
  return !!top && el.contains(top)
})()`

/** 맥락 줄의 조작 칸(.ctx-control: 자리 단추와 직접 고르기의 역할 상자)이 줄의 안쪽(좌우 여백 28px을 뺀 곳) 안에 온전히 있는가. 줄은 넘치면 자르므로(overflow: hidden) 잘림을 이 값으로 본다 */
const CTX_CONTROL_INSIDE = `(() => {
  const ctx = document.querySelector('.ctx').getBoundingClientRect()
  const control = document.querySelector('.ctx-control').getBoundingClientRect()
  return control.width > 0 && control.left >= ctx.left && control.right <= ctx.right - 28 + 0.5
})()`
const CTX_CONTROL_NUMBERS = `(() => {
  const ctx = document.querySelector('.ctx').getBoundingClientRect()
  const control = document.querySelector('.ctx-control').getBoundingClientRect()
  return { controlRight: Math.round(control.right), ctxInnerRight: Math.round(ctx.right - 28), ctxHeight: Math.round(ctx.height) }
})()`

/** 뎁스 차트가 가로로 밀리지 않고(scrollWidth ≤ clientWidth), 모든 자리 상자가 차트의 보이는 폭 안에 온전히 있는가 */
const DEPTH_FITS = `(() => {
  const depth = document.querySelector('.depth')
  if (!depth || depth.scrollWidth > depth.clientWidth + 1) return false
  const box = depth.getBoundingClientRect()
  const slots = [...document.querySelectorAll('.depth-slot')]
  return slots.length >= 11 && slots.every((slot) => { const b = slot.getBoundingClientRect(); return b.left >= box.left - 0.5 && b.right <= box.right + 0.5 })
})()`
const DEPTH_NUMBERS = `(() => {
  const depth = document.querySelector('.depth')
  return { scrollWidth: depth.scrollWidth, clientWidth: depth.clientWidth, slots: document.querySelectorAll('.depth-slot').length, pitchHeight: Math.round(document.querySelector('.pitch').getBoundingClientRect().height) }
})()`

/** 지금 줄의 이름 칸 가운데가 가려지지 않았는가(위에 덮인 것이 없는가) */
const CURSOR_NOT_COVERED = `(() => {
  const row = ${CURSOR}
  if (!row) return false
  const b = row.querySelector('.name-cell').getBoundingClientRect()
  const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
  return !!top && row.contains(top)
})()`

/** 자리 고르기 목록을 열어 index번째 칸(0부터)을 고른다: 단추에 초점을 두고 Enter, Home, ↓를 index번, Enter */
const PICK_SLOT = (index) => [
  { eval: `${PICKER}.focus()` },
  { key: 'Enter' },
  { wait: { until: `${LIST_OPEN} !== null` } },
  { eval: `window.__pickedLabel = document.querySelectorAll('.float-opt')[${index}].querySelector('.float-opt-label').textContent.trim()` },
  { key: 'Home' },
  ...repeat(index, () => ({ key: 'ArrowDown' })),
  { key: 'Enter' },
  { wait: { until: `${LIST_OPEN} === null` } },
  { wait: 400 }
]

/** 평소 상태 하나의 표 줄 수(보이는 줄과 들어갈 줄)를 두 크기에서 재고 문(1304×800에서 12, 960×700에서 6)을 본다. 목업 후보는 6명뿐이라 들어갈 줄(capacity)로도 본다 */
const capacitySteps = (label, target, wait = [], rows = 6) => [
  { viewport: '1304x800' },
  { goto: target, fresh: true },
  waitRows(2),
  ...wait,
  { wait: 400 },
  { assert: RUN_AUDIT, message: `${label} 1304×800: 재는 식을 돌렸다` },
  { measure: { name: `${label}-1304x800`, eval: AUDIT_NUMBERS } },
  { assert: 'window.__audit.tableRowCapacity >= 12', message: `${label} 1304×800: 표에 12줄이 들어간다(원칙 8, 들어갈 줄로 본다)` },
  { assert: `window.__audit.tableRows >= ${rows}`, message: `${label} 1304×800: 후보 ${rows}명이 모두 온전히 보인다` },
  { viewport: '960x700' },
  { wait: 500 },
  { assert: RUN_AUDIT, message: `${label} 960×700: 재는 식을 돌렸다` },
  { measure: { name: `${label}-960x700`, eval: AUDIT_NUMBERS } },
  { assert: 'window.__audit.tableRowCapacity >= 6', message: `${label} 960×700: 표에 6줄이 들어간다(원칙 8, 들어갈 줄로 본다)` },
  { assert: `window.__audit.tableRows >= ${rows}`, message: `${label} 960×700: 후보 ${rows}명이 모두 온전히 보인다` }
]

const keys = [
  {
    // 영입 후보 표 줄 수: 기본, 창 열림, FM 꺼짐, 옛 플러그인(긴 이름은 기본 목록의 첫 줄들이다). 숫자는 measures에 남는다
    name: 'keys-rows-capacity',
    steps: [
      ...capacitySteps('base', url('targets')),
      ...capacitySteps('open', url('targets', 'pick=1028'), [{ wait: { until: `${PANEL} !== null` } }]),
      ...capacitySteps('off', url('targets', 'off')),
      ...capacitySteps('old', url('targets', 'old')),
      ...capacitySteps('conditions', url('targets', 'scene=conditions'), [], 4),
      ...capacitySteps('slot-open', url('targets', 'scene=slot-open'), [{ key: 'Escape' }])
    ]
  },
  {
    // 맥락 줄: 960×700에서도 한 줄(높이 44px 이하), 넘치면(700px) 뒤쪽 사실(기준 주전 문장)부터 말줄임, 앞쪽 사실(필요도)은 줄지 않는다.
    // 줄은 넘치면 자르므로 높이만으로는 오른쪽 조작이 잘려도 모른다: 조작 칸(자리 단추, 직접 고르기의 역할 상자)이 줄 안쪽에 온전히 있는지도 잰다
    name: 'keys-context-line',
    steps: [
      { viewport: '960x700' },
      ...FRESH(url('targets')),
      waitRows(2),
      { assert: "document.querySelector('.ctx') !== null && document.querySelectorAll('.ctx').length === 1", message: '맥락 줄이 하나 있다' },
      { assert: "document.querySelector('.ctx').getBoundingClientRect().height <= 44", message: '960×700: 맥락 줄 높이가 44px 이하(한 줄)다' },
      { assert: "document.querySelector('.ctx-label').textContent.trim() === '보강할 자리'", message: '이름표는 보강할 자리다' },
      {
        assert: `(() => {
          const facts = [...document.querySelectorAll('.ctx-fact')]
          return facts.length >= 2 && facts.every((fact) => fact.scrollWidth <= fact.clientWidth + 1)
        })()`,
        message: '960×700: 사실이 모두 줄지 않고 보인다(위쪽 메뉴로 바뀐 뒤 화면 폭을 다 쓴다)'
      },
      // 넘치는 폭(700px)에서 본다: 왼쪽 사이드바가 없어져 960px에서는 넘치지 않는다. 640px 아래에서는 맥락 줄이 두 줄이 된다
      { viewport: '700x700' },
      { wait: 300 },
      { assert: "document.querySelector('.ctx').getBoundingClientRect().height <= 44", message: '700×700: 맥락 줄 높이가 44px 이하(한 줄)다' },
      {
        assert: `(() => {
          const facts = [...document.querySelectorAll('.ctx-fact')]
          return facts.length >= 2 && facts[0].scrollWidth <= facts[0].clientWidth + 1 && facts.at(-1).scrollWidth > facts.at(-1).clientWidth
        })()`,
        message: '700×700: 넘치면 뒤쪽 사실(기준 주전 문장)만 말줄임이고 앞쪽 사실(필요도)은 줄지 않는다'
      },
      { viewport: '960x700' },
      { wait: 300 },
      { assert: "document.querySelector('.ctx-need .ui-tag') !== null && document.querySelector('.ctx-need').textContent.includes('필요도')", message: '필요도와 수준 낱말 태그가 있다' },
      {
        assert: `(() => { const l = document.querySelector('.ctx-label').getBoundingClientRect(); const p = ${PICKER}.getBoundingClientRect(); const f = document.querySelector('.ctx-fact').getBoundingClientRect(); return Math.abs(l.top + l.height / 2 - (p.top + p.height / 2)) < 8 && Math.abs(f.top + f.height / 2 - (p.top + p.height / 2)) < 8 })()`,
        message: '이름표, 자리 단추, 사실이 한 줄에 같은 높이로 놓인다'
      },
      { assert: "!document.querySelector('.page-head').textContent.includes('내 팀 가장 약한 주전')", message: '기준 주전 문장은 화면 머리에서 맥락 줄로 옮겨 갔다(한 번만 말한다)' },
      { viewport: '1304x800' },
      { wait: 300 },
      { assert: "document.querySelector('.ctx').getBoundingClientRect().height <= 44", message: '1304×800: 맥락 줄 높이가 44px 이하다' },
      { assert: "[...document.querySelectorAll('.ctx-fact')].every((el) => el.scrollWidth <= el.clientWidth + 1)", message: '1304×800: 사실이 모두 잘리지 않고 다 보인다' },
      { shot: 'end' },
      // 줄 높이는 CSS가 44px로 잘라 두므로(overflow: hidden) 높이 단언만으로는 오른쪽 조작이 잘려도 알 수 없다: 조작 칸(자리 단추, 역할 상자)의 끝이 줄의 안쪽 끝을 넘지 않는지 잰다.
      // 960×700에서 기본(가장 급한 자리를 따라감)일 때와 직접 고르기(역할 상자가 나온다)일 때 모두 본다
      { viewport: '960x700' },
      { wait: 400 },
      { assert: CTX_CONTROL_INSIDE, message: '960×700: 자리 단추를 담은 조작 칸이 맥락 줄의 안쪽 끝을 넘지 않는다(잘리지 않는다)' },
      { measure: { name: 'ctx-control-auto-960', eval: CTX_CONTROL_NUMBERS } },
      ...PICK_SLOT(10),
      { assert: `${PICKER_NAME} === '직접 고르기' && document.querySelector('.ctx select.field') !== null`, message: '(준비) 960×700: 직접 고르기를 골라 역할 상자가 나왔다' },
      { assert: CTX_CONTROL_INSIDE, message: '960×700 직접 고르기: 자리 단추와 역할 상자를 담은 조작 칸이 맥락 줄의 안쪽 끝을 넘지 않는다(잘리지 않는다)' },
      { assert: "document.querySelector('.ctx').getBoundingClientRect().height <= 44", message: '960×700 직접 고르기: 맥락 줄이 한 줄(44px 이하)이다' },
      { measure: { name: 'ctx-control-manual-960', eval: CTX_CONTROL_NUMBERS } }
    ]
  },
  {
    // 자리 단추: Enter로 목록(필요도 순, 끝에 가장 급한 자리와 직접 고르기), ↓ 두 번 Enter로 바뀌고 닫히고 초점이 단추로 돌아온다
    name: 'keys-slot-picker',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      waitRows(2),
      { assert: `${PICKER} !== null && ${PICKER}.getAttribute('aria-haspopup') === 'listbox' && ${PICKER}.className.includes('btn')`, message: '자리 이름은 테두리가 있는 단추(고르기 단추)다' },
      { assert: `${PICKER}.querySelector('svg') !== null && getComputedStyle(${PICKER}).borderTopWidth === '1px'`, message: '아래 화살표 아이콘이 있다' },
      { assert: `${PICKER}.querySelector('.ctx-slot-auto') !== null && ${PICKER}.querySelector('.ctx-slot-auto').textContent.trim() === '가장 급한 자리'`, message: '처음은 가장 급한 자리를 따라간다(단추에 그렇게 적힌다)' },
      { eval: `${PICKER}.focus()` },
      { key: 'Enter' },
      { wait: { until: `${LIST_OPEN} !== null` } },
      { assert: `${LIST_OPEN}.getAttribute('role') === 'listbox' && ${LIST_OPEN}.querySelectorAll('[role=option]').length >= 4`, message: 'Enter로 자리 목록이 열린다' },
      {
        assert: `(() => {
          const opts = [...${LIST_OPEN}.querySelectorAll('[role=option]')]
          const labels = opts.map((el) => el.querySelector('.float-opt-label').textContent.trim())
          const needs = opts.slice(0, -2).map((el) => Number((el.querySelector('.ui-tag')?.textContent.match(/필요도 (\\d+)/) || [])[1]))
          return labels.at(-2) === '가장 급한 자리' && labels.at(-1) === '직접 고르기' && needs.every((n, i) => !Number.isNaN(n) && (i === 0 || needs[i - 1] >= n))
        })()`,
        message: '목록은 필요도가 높은 순이고 끝에 가장 급한 자리, 직접 고르기가 있다'
      },
      { assert: `${LIST_OPEN}.contains(document.activeElement)`, message: '열면 목록에 초점이 간다' },
      { eval: "window.__before = document.querySelector('.ctx-need .num').textContent.trim(); window.__third = document.querySelectorAll('.float-opt')[2].querySelector('.float-opt-label').textContent.trim(); window.__thirdNeed = document.querySelectorAll('.float-opt')[2].querySelector('.ui-tag').textContent.match(/필요도 (\\d+)/)[1]" },
      { key: 'Home' },
      { key: 'ArrowDown' },
      { key: 'ArrowDown' },
      { key: 'Enter' },
      { assert: `${LIST_OPEN} === null`, message: '↓ 두 번 Enter: 고르면 목록이 닫힌다' },
      { assert: `document.activeElement === ${PICKER}`, message: '닫히면 초점이 자리 단추로 돌아간다' },
      { assert: `${PICKER_NAME} === window.__third`, message: '자리 단추의 이름이 고른 자리(셋째 칸)로 바뀐다' },
      { assert: `${PICKER}.querySelector('.ctx-slot-auto') === null`, message: '자리를 골랐으니 가장 급한 자리를 따라간다는 말은 없다' },
      { assert: "document.querySelector('.ctx-need .num').textContent.trim() === window.__thirdNeed && window.__thirdNeed !== window.__before", message: '맥락 줄의 필요도가 고른 자리의 값으로 바뀐다' },
      { wait: { until: `${ROW_COUNT} >= 1`, timeout: 6000 } },
      // 목록을 열었다 Esc로 닫으면 초점이 단추로 돌아가고 고른 것은 그대로다
      { key: 'Enter' },
      { wait: { until: `${LIST_OPEN} !== null` } },
      { key: 'Escape' },
      { assert: `${LIST_OPEN} === null && document.activeElement === ${PICKER} && ${PICKER_NAME} === window.__third`, message: 'Esc로 닫아도 초점은 단추에 있고 고른 자리는 그대로다' },
      // 직접 고르기: 역할 상자가 나타난다
      ...PICK_SLOT(10),
      { assert: `${PICKER_NAME} === '직접 고르기' && document.querySelector('.ctx select.field') !== null`, message: '직접 고르기를 고르면 역할을 따로 고르는 상자가 나온다' },
      { shot: 'end' }
    ]
  },
  {
    // 스쿼드에서 자리를 바꾸면 영입 후보에도, 영입 후보에서 바꾸면 스쿼드에도(같은 자리 저장소)
    name: 'keys-slot-shared',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      waitRows(2),
      ...PICK_SLOT(2),
      { eval: 'window.__fromTargets = window.__pickedLabel' },
      { eval: "location.hash = '#squad'" },
      { wait: { until: `${ROW_COUNT} > 10` } },
      { assert: `document.querySelector('.page-head .ctx-slot-button') !== null && document.querySelector('.page-head .ctx-slot-button .ctx-slot-name').textContent.trim() === window.__fromTargets`, message: '영입 후보에서 고른 자리가 스쿼드 머리의 자리 고르기에도 그대로다' },
      { assert: "!document.querySelector('.ctx')", message: '스쿼드에는 맥락 줄을 따로 넣지 않는다(머리의 자리 고르기뿐)' },
      { eval: "window.__squadPicker = true" },
      { eval: "document.querySelector('.page-head .ctx-slot-button').focus()" },
      { key: 'Enter' },
      { wait: { until: `${LIST_OPEN} !== null` } },
      { eval: "window.__fromSquad = document.querySelectorAll('.float-opt')[1].querySelector('.float-opt-label').textContent.trim()" },
      { key: 'Home' },
      { key: 'ArrowDown' },
      { key: 'Enter' },
      { wait: { until: `${LIST_OPEN} === null` } },
      { assert: "document.querySelector('.page-head .ctx-slot-button .ctx-slot-name').textContent.trim() === window.__fromSquad", message: '스쿼드에서 자리를 바꿨다' },
      { eval: "location.hash = '#targets'" },
      waitRows(2),
      { assert: `${PICKER_NAME} === window.__fromSquad`, message: '스쿼드에서 바꾼 자리가 영입 후보에도 그대로다(반대도 같다)' },
      { assert: `${PICKER}.querySelector('.ctx-slot-auto') === null`, message: '영입 후보는 그 자리를 보고 있다(가장 급한 자리를 따라가지 않는다)' }
    ]
  },
  {
    // 낡은 참조(포메이션이 바뀜): 가장 급한 자리를 열고 한 줄로 알린다. 칩을 누른 길과 '이 자리 영입 후보 보기' 길 둘 다
    name: 'keys-slot-stale',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      waitRows(10),
      { click: { selector: '[aria-label="보기 방식"] button', text: '전술판' } },
      { wait: { until: "document.querySelector('.tp-slot') !== null" } },
      // 길 하나: 전술판에서 자리를 열고 '이 자리 영입 후보 보기'
      { click: { selector: '.tp-need', nth: 3 } },
      { wait: { until: "document.querySelector('.slot-detail') !== null" } },
      { eval: "window.__slotLabel = document.querySelector('.slot-detail .btn') ? document.querySelector('.slot-detail').getAttribute('aria-label') : null" },
      { click: { selector: '.slot-detail .btn', text: '이 자리 영입 후보 보기' } },
      { wait: { until: `${NAV_CURRENT} === 'targets'` } },
      waitRows(1),
      { assert: "!document.querySelector('.ctx-note') && document.querySelector('.ctx-slot-auto') === null", message: '전술판에서 넘어온 자리는 낡지 않았고 그 자리를 본다(가장 급한 자리가 아니다)' },
      { eval: "window.__slotName = document.querySelector('.ctx-slot-name').textContent.trim()" },
      { key: 'Alt+ArrowLeft' },
      { assert: `${NAV_CURRENT} === 'squad'`, message: '뒤로 가면 스쿼드다' },
      { wait: { until: "document.querySelector('.slot-detail') !== null" } },
      { assert: "document.querySelector('.slot-detail').getAttribute('aria-label') === window.__slotLabel", message: '전술판 → 영입 후보 → 뒤로는 전술판의 그 자리(분석이 펼쳐진 그 자리)다' },
      // 포메이션을 바꾸고 영입 후보로: 낡은 참조
      {
        eval: `(() => {
          const select = document.querySelector('select[aria-label="포메이션"]')
          const other = [...select.options].find((option) => option.value !== select.value).value
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, other)
          select.dispatchEvent(new Event('change', { bubbles: true }))
        })()`
      },
      { wait: 500 },
      { eval: "location.hash = '#targets'" },
      waitRows(0),
      { wait: { until: "document.querySelector('.ctx-note') !== null", timeout: 6000 } },
      { assert: "document.querySelector('.ctx-note').textContent.trim() === '포메이션이 바뀌어 가장 급한 자리를 열었습니다'", message: '포메이션이 바뀌어 낡은 참조면 가장 급한 자리를 열고 한 줄로 알린다' },
      { assert: "document.querySelector('.ctx-slot-auto') !== null", message: '그때 자리 단추는 가장 급한 자리를 보인다' },
      // 자리를 다시 고르면 알림이 사라진다
      ...PICK_SLOT(1),
      { assert: "!document.querySelector('.ctx-note')", message: '자리를 새로 고르면 알림이 사라진다' },
      // 다른 길: 자리 고르기 단추로 고른 자리도 포메이션이 바뀌면 낡는다
      { eval: "location.hash = '#squad'" },
      { wait: { until: "document.querySelector('select[aria-label=\"포메이션\"]') !== null", timeout: 8000 } },
      {
        eval: `(() => {
          const select = document.querySelector('select[aria-label="포메이션"]')
          const other = [...select.options].find((option) => option.value !== select.value).value
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, other)
          select.dispatchEvent(new Event('change', { bubbles: true }))
        })()`
      },
      { wait: 500 },
      { eval: "location.hash = '#targets'" },
      { wait: { until: "document.querySelector('.ctx-note') !== null", timeout: 6000 } },
      { assert: "document.querySelector('.ctx-note').textContent.trim() === '포메이션이 바뀌어 가장 급한 자리를 열었습니다' && document.querySelector('.ctx-slot-auto') !== null", message: '자리 고르기로 고른 자리도 포메이션을 바꾸면 가장 급한 자리와 한 줄 알림이다' }
    ]
  },
  {
    // 조건 줄: 켠 조건이 있을 때만 '조건 모두 풀기', 풀면 처음 값과 인원수로 돌아온다, 나이 칸 위의 휠은 값을 바꾸지 않는다, 한 줄에 '전체'는 하나
    name: 'keys-conditions',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      waitRows(2),
      { assert: "![...document.querySelectorAll('.toolbar .btn')].some((b) => b.textContent.trim() === '조건 모두 풀기')", message: '처음 값이면 조건 모두 풀기가 없다' },
      { assert: "document.querySelector('.toolbar .page-sub.num').textContent.trim() === '6명'", message: '(준비) 처음 인원수는 6명이다' },
      { goto: url('targets', 'scene=conditions'), fresh: true },
      waitRows(1),
      { assert: "document.querySelector('input[aria-label=\"나이 상한\"]').value === '28'", message: '?scene=conditions: 나이 상한이 28로 켜져 있다' },
      { assert: "[...document.querySelectorAll('label.inline-field input[type=checkbox]')].filter((el) => el.checked).length === 3", message: '?scene=conditions: 체크 상자 셋이 모두 켜져 있다(처음은 하나)' },
      { assert: "[...document.querySelectorAll('.toolbar .btn')].some((b) => b.textContent.trim() === '조건 모두 풀기')", message: '기본과 다르면 조건 모두 풀기가 나타난다' },
      { assert: "document.querySelector('.toolbar .page-sub.num').textContent.trim() !== '6명'", message: '켠 조건 때문에 인원수가 처음(6명)과 다르다' },
      { shot: 'on' },
      // 휠: 나이 칸에 초점이 있어도 값이 바뀌지 않는다
      { click: 'input[aria-label="나이 상한"]' },
      { wheel: { selector: 'input[aria-label="나이 상한"]', deltaY: 300 } },
      { wheel: { selector: 'input[aria-label="나이 상한"]', deltaY: -300 } },
      { assert: "document.querySelector('input[aria-label=\"나이 상한\"]').value === '28' && document.querySelector('input[aria-label=\"나이 상한\"]').type === 'text'", message: '나이 칸 위에서 휠을 굴려도 값이 그대로다(글자 칸이다)' },
      { key: 'ArrowUp' },
      { assert: "document.querySelector('input[aria-label=\"나이 상한\"]').value === '29'", message: '↑는 값을 1 올린다' },
      { click: { selector: '.toolbar .btn', text: '조건 모두 풀기' } },
      { wait: { until: "![...document.querySelectorAll('.toolbar .btn')].some((b) => b.textContent.trim() === '조건 모두 풀기')" } },
      { assert: "document.querySelector('input[aria-label=\"나이 상한\"]').value === ''", message: '조건 모두 풀기: 나이 상한이 비었다' },
      {
        assert: "(() => { const boxes = [...document.querySelectorAll('label.inline-field input[type=checkbox]')]; return boxes.length === 3 && boxes[0].checked && !boxes[1].checked && !boxes[2].checked })()",
        message: '조건 모두 풀기: 체크 상자가 기본값(첫째만 켬)으로 돌아왔다'
      },
      { wait: { until: "document.querySelector('.toolbar .page-sub.num').textContent.trim() === '6명'", timeout: 6000 } },
      { assert: "document.querySelector('.toolbar .page-sub.num').textContent.trim() === '6명'", message: '조건 모두 풀기: 인원수가 처음 값(6명)으로 돌아왔다' },
      // 한 줄에 '전체'는 하나
      {
        assert: "[...document.querySelectorAll('.toolbar:nth-of-type(1) button, .toolbar button, .toolbar .chip')].filter((b) => b.textContent.trim().startsWith('전체')).length === 1",
        message: "한 줄에 '전체'는 하나다(유형 칩). 열 보기 쪽은 '모든 열'이다"
      },
      { assert: "[...document.querySelectorAll('[aria-label=\"열 보기\"] button')].map((b) => b.textContent.trim()).join() === '요약,능력치,모든 열'", message: '열 보기 단추는 요약, 능력치, 모든 열이다' },
      { assert: "document.querySelector('.ctx-sample') !== null && document.querySelector('.ctx-sample').textContent.includes('범위로만 아는 값') && getComputedStyle(document.querySelector('.ctx-sample .ranged')).textDecorationStyle === 'dotted'", message: '조건 줄 끝에 점선 밑줄 본보기와 범위로만 아는 값이 있다' }
    ]
  },
  {
    // 보기 셋과 기억: 처음은 요약(능력치 열 없음), 능력치와 모든 열, 다시 열어도 고른 보기, 옛 체크 상자의 열쇠는 옮겨 읽고 지운다, 안 보이는 열의 정렬은 풀린다
    name: 'keys-view-memory',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      waitRows(2),
      { assert: "document.querySelector('[aria-label=\"열 보기\"] button[aria-pressed=true]').textContent.trim() === '요약'", message: '처음 보기는 요약이다' },
      { assert: "[...document.querySelectorAll('thead tr.heads th')].slice(0, 7).map((th) => th.textContent.trim()).join() === '이름,추천 점수,소속 구단,몸값,주급,유형,적합도'", message: '요약의 앞 순서는 이름, 추천 점수, 소속 구단, 몸값, 주급, 유형, 적합도다' },
      { assert: "document.querySelectorAll('thead tr.heads th').length < 25 && !document.querySelector('thead').textContent.includes('코너킥')", message: '요약에는 능력치 열이 없다' },
      { click: { selector: '[aria-label="열 보기"] button', text: '능력치' } },
      { wait: { until: "[...document.querySelectorAll('thead tr.heads th')].some((th) => th.textContent.trim() === '패스')" } },
      { assert: "document.querySelectorAll('thead tr.heads th').length > 16 && document.querySelectorAll('thead tr.heads th').length < 40", message: '능력치 보기는 고른 자리 역할의 핵심·도움 능력치만 더한다' },
      // 능력치 열(패스)로 줄을 세우고 요약으로 바꾸면 안 보이는 열의 정렬이 풀린다
      { click: { selector: 'thead tr.heads th', text: '패스' } },
      { wait: { until: "document.querySelector('thead tr.heads th[aria-sort]')?.textContent.trim() === '패스'" } },
      { click: { selector: '[aria-label="열 보기"] button', text: '요약' } },
      { wait: { until: "![...document.querySelectorAll('thead tr.heads th')].some((th) => th.textContent.trim() === '패스')" } },
      { assert: "document.querySelector('thead tr.heads th[aria-sort]') === null", message: '보기를 바꾸면 안 보이는 열의 정렬이 풀린다' },
      { click: { selector: '[aria-label="열 보기"] button', text: '모든 열' } },
      { wait: { until: "document.querySelectorAll('thead tr.heads th').length > 40" } },
      { assert: "document.querySelectorAll('thead tr.heads th').length > 40", message: '모든 열은 게임 화면 순서의 모든 능력치까지 보인다' },
      // 다시 열어도 고른 보기가 그대로다
      { goto: url('targets'), fresh: true },
      waitRows(2),
      { assert: "document.querySelector('[aria-label=\"열 보기\"] button[aria-pressed=true]').textContent.trim() === '모든 열' && document.querySelectorAll('thead tr.heads th').length > 40", message: '다시 열어도 고른 보기(모든 열)가 그대로다' },
      // 옛 체크 상자('이 역할의 주요 능력치만')의 열쇠를 옮겨 읽고 지운다
      { eval: "localStorage.clear(); localStorage.setItem('fmb.targets.keyOnly', 'true')" },
      { goto: url('targets'), fresh: true },
      waitRows(2),
      { assert: "document.querySelector('[aria-label=\"열 보기\"] button[aria-pressed=true]').textContent.trim() === '능력치'", message: '옛 열쇠 keyOnly=true는 능력치 보기로 옮겨 읽는다' },
      { assert: "localStorage.getItem('fmb.targets.keyOnly') === null && localStorage.getItem('fmb.targets.view') === 'attributes'", message: '옛 열쇠는 지우고 새 열쇠에 적는다' },
      { eval: "localStorage.clear(); localStorage.setItem('fmb.targets.keyOnly', 'false')" },
      { goto: url('targets'), fresh: true },
      waitRows(2),
      { assert: "document.querySelector('[aria-label=\"열 보기\"] button[aria-pressed=true]').textContent.trim() === '모든 열'", message: '옛 열쇠 keyOnly=false는 모든 열로 옮겨 읽는다' },
      // 스쿼드도 표마다 따로 기억한다
      { goto: url('squad'), fresh: true },
      waitRows(10),
      { click: { selector: '[aria-label="열 보기"] button', text: '계약' } },
      { wait: { until: "![...document.querySelectorAll('thead tr.heads th')].some((th) => th.textContent.trim() === '코너')" } },
      { goto: url('squad'), fresh: true },
      waitRows(10),
      { assert: "document.querySelector('[aria-label=\"열 보기\"] button[aria-pressed=true]').textContent.trim() === '계약'", message: '스쿼드의 열 보기(계약)도 다시 열어도 그대로다' },
      { assert: "document.querySelector('[aria-label=\"열 보기\"]') !== null && document.querySelector('[aria-label=\"열 보기\"]').textContent.includes('모든 열')", message: '스쿼드의 보기는 능력치, 계약, 모든 열이다' },
      // 화면을 옮겨 갔다 와도(화면 밖 저장소) 그대로
      { eval: "location.hash = '#targets'" },
      waitRows(2),
      { eval: "location.hash = '#squad'" },
      waitRows(10),
      { assert: "document.querySelector('[aria-label=\"열 보기\"] button[aria-pressed=true]').textContent.trim() === '계약'", message: '화면을 옮겼다 와도 스쿼드의 열 보기가 그대로다(hiddenGroups)' },
      { eval: 'localStorage.clear()' }
    ]
  },
  {
    // 스쿼드 머리와 표 위 한 줄: 보기 방식, 자리 고르기, 찾기, 포지션 칩, 열 보기, 선수단 진단, 범례와 점선 밑줄 본보기. 줄 간격 고르기는 없다
    name: 'keys-squad-toolbar',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      waitRows(10),
      { assert: "[...document.querySelectorAll('[aria-label=\"보기 방식\"] button')].map((b) => b.textContent.trim()).join() === '표,전술판,뎁스 차트'", message: '머리에 보기 방식(표, 전술판, 뎁스 차트)이 있다' },
      { assert: "document.querySelector('.page-head .ctx-slot-button') !== null", message: '머리 오른쪽에 자리 고르기 단추가 있다' },
      { assert: "[...document.querySelectorAll('[aria-label=\"포지션별 주요 능력치\"] .chip')].map((b) => b.textContent.trim()).join() === '전체,골키퍼,수비,미드필더,공격'", message: '포지션은 칩이다(전체, 골키퍼, 수비, 미드필더, 공격)' },
      { assert: "document.querySelector('input[aria-label=\"선수 찾기\"]') !== null && document.querySelector('input[aria-label=\"선수 찾기\"]').placeholder === '이름, 포지션, 역할 찾기'", message: '표 위에 찾기 칸이 있다' },
      { assert: "!document.querySelector('[aria-label=\"표 밀도\"]') && ![...document.querySelectorAll('.toolbar button')].some((b) => ['촘촘하게', '넉넉하게'].includes(b.textContent.trim()))", message: '줄 간격 고르기는 지웠다(설정으로 옮겨 갔다)' },
      { assert: "![...document.querySelectorAll('[aria-label=\"보여 줄 열 묶음\"]')].length", message: '열 묶음 칩은 보기가 대신한다' },
      { assert: "[...document.querySelectorAll('.toolbar button')].filter((b) => b.textContent.trim() === '선수단 진단').length === 1", message: '선수단 진단 칩이 있다' },
      { assert: "[...document.querySelectorAll('.legend .attr-chip')].map((b) => b.textContent.trim()).join() === '1~5,6~10,11~15,16~20,12~15'", message: "범례는 '1~5, 6~10, 11~15, 16~20'(물결표 한 꼴)과 점선 밑줄 본보기다" },
      { assert: "!document.querySelector('.legend').textContent.includes('–') && document.querySelector('.legend .ctx-sample').textContent.includes('범위로만 아는 값')", message: '줄표 범위가 없고 점선 밑줄의 뜻(범위로만 아는 값)이 범례에 있다' },
      { assert: "document.querySelectorAll('.legend [title]').length === 0 && [...document.querySelectorAll('.legend .attr-chip[data-tip]')].length === 4", message: '범례 칩의 뜻은 풍선(data-tip)이다' },
      { assert: "[...document.querySelectorAll('.toolbar button')].filter((b) => b.textContent.trim().startsWith('전체')).length === 1", message: "한 줄에 '전체'는 하나다" },
      // 열 보기
      { click: { selector: '[aria-label="열 보기"] button', text: '모든 열' } },
      { wait: { until: "[...document.querySelectorAll('thead tr.heads th')].some((th) => th.textContent.trim().length > 0 && document.querySelectorAll('tr.row[data-uid=\"1000\"] .attr-chip').length > document.querySelectorAll('tr.row[data-uid=\"1001\"] .attr-chip').length)" } },
      { click: { selector: '[aria-label="열 보기"] button', text: '계약' } },
      { wait: { until: "document.querySelectorAll('tr.row[data-uid=\"1000\"] .attr-chip').length === 0" } },
      { assert: "document.querySelectorAll('thead tr.heads th').length >= 6", message: '계약 보기: 능력치 열 없이 정보와 계약 열이다' },
      { click: { selector: '[aria-label="열 보기"] button', text: '능력치' } },
      // 이 표에서 찾기: 초성, 고유 번호
      { click: 'input[aria-label="선수 찾기"]' },
      { type: 'ㅎㅈㅎ' },
      { wait: { until: `${ROW_COUNT} < 24 && ${ROW_COUNT} >= 1` } },
      {
        assert: `(() => { const cho = (s) => [...s].map((c) => { const code = c.charCodeAt(0) - 0xAC00; return code >= 0 && code < 11172 ? 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(code / 588)] : c }).join(''); return [...document.querySelectorAll('.ptable tbody tr.row .name-cell')].every((el) => cho(el.textContent).includes('ㅎㅈㅎ')) })()`,
        message: '초성 ㅎㅈㅎ으로 이 표에서 찾는다(결과는 모두 초성에 ㅎㅈㅎ이 든 이름이다)'
      },
      { eval: "document.querySelector('input[aria-label=\"선수 찾기\"]').select()" },
      { type: '1005' },
      { wait: { until: `${ROW_COUNT} === 1` } },
      { assert: "document.querySelector('.ptable tbody tr.row').dataset.uid === '1005'", message: '고유 번호(네 자리)도 받는다' },
      { eval: "document.querySelector('input[aria-label=\"선수 찾기\"]').select()" },
      { type: 'zzzz' },
      { wait: { until: "document.querySelector('.table-wrap .ui-empty-filtered') !== null" } },
      { assert: "document.querySelector('.table-wrap .ui-empty .btn').textContent.trim() === '검색어 지우기'", message: '맞는 선수가 없으면 검색어 지우기 단추가 있다' },
      { shot: 'end' }
    ]
  },
  {
    // 표에서 연 창은 표 옆에 붙고(.table-wrap의 바로 아래), 기준 한 줄이 있고, 에디터에서 열기와 비교에 담기가 아래 단추 줄에 있다. 찾기로 연 선수도 붙은 창 하나로만 보인다
    name: 'keys-dock-open',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      waitRows(2),
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      waitPanel,
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null && document.querySelectorAll('.player-drawer').length === 1 && !document.querySelector('.pl-host')", message: '영입 후보: 창이 표 옆(.table-wrap 바로 아래)에 하나 붙었다' },
      { assert: "/기준: .*(지금 주전|견줄 주전)/.test(document.querySelector('.pl-basis').textContent) && document.querySelector('.pl-basis').textContent.includes('수비형 미드필더')", message: '기준 한 줄이 고른 자리 역할로 지금 주전과 견준 말이다(targetBasis)' },
      { assert: "document.querySelectorAll('.pl-sw dt').length >= 1 && document.querySelectorAll('.player-drawer .attr-core').length >= 3", message: '핵심 능력치(굵은 이름)와 강점·약점이 있다' },
      { assert: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('에디터에서 열기')) && ![...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교에 담기'))", message: '영입 후보의 창에는 에디터에서 열기가 있고 비교에 담기는 없다(내 팀이 아니다)' },
      { assert: "document.querySelector('tr.row.selected') !== null", message: '열린 줄이 표에서 고른 줄로 보인다' },
      // 찾기로 다른 선수(1005)를 열어도 붙은 창 하나로만 보인다
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '1005' },
      { wait: { until: `${OPTIONS}.length === 1` } },
      { key: 'Enter' },
      { wait: { until: `${DIALOG} === null && ${PANEL} !== null && ${PANEL}.dataset.uid === '1005'` } },
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null && document.querySelectorAll('.player-drawer').length === 1 && !document.querySelector('.pl-host')", message: '표 화면에서 찾기로 연 선수가 붙은 창 하나로만 보인다(오른쪽에 얹는 창이 따로 뜨지 않는다)' },
      // 3분마다 값을 다시 받는 것을 흉내: 찾기로 연 선수(후보가 아닐 수 있다)의 창이 닫히지 않는다
      { goto: url('targets', 'tick=2'), fresh: true },
      waitRows(2),
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '1005' },
      { wait: { until: `${OPTIONS}.length === 1` } },
      { key: 'Enter' },
      { wait: { until: `${DIALOG} === null && ${PANEL} !== null` } },
      { wait: 6500 },
      { assert: `${PANEL} !== null && ${PANEL}.dataset.uid === '1005'`, message: '후보에 없는 선수를 찾기로 열어도 다시 받기(?tick) 뒤에 창이 닫히지 않는다' },
      // 스쿼드: 기준 한 줄은 가장 맞는 역할, 비교에 담기, 비교 보기
      ...FRESH(url('squad')),
      waitRows(10),
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      waitPanel,
      { assert: "document.querySelector('.pl-basis').textContent.startsWith('가장 맞는 역할: ') && document.querySelector('.table-wrap > .player-drawer') !== null", message: '스쿼드: 기준 한 줄은 가장 맞는 역할이고 창이 표 옆에 붙었다(bestRoleBasis)' },
      { click: { selector: '.pl-foot .btn', text: '비교에 담기' } },
      { wait: { until: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교 보기 (1명)'))" } },
      { assert: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교에서 빼기'))", message: '담으면 비교에서 빼기와 비교 보기 (1명)이 나온다' },
      { click: { selector: '.pl-foot .btn', text: '비교 보기' } },
      { wait: { until: `${NAV_CURRENT} === 'compare'` } },
      { wait: 500 },
      { assert: "!document.body.textContent.includes('비교할 선수가 아직 없습니다')", message: '비교 화면이 담은 선수를 그대로 읽는다(compareStore)' },
      // 비교에 담은 선수는 화면을 옮겨 갔다 와도 그대로다(같은 목록): 스쿼드로 돌아와도 담은 선수의 창에 '비교에서 빼기'
      { click: '.nav-item[data-route="squad"]' },
      waitRows(10),
      { assert: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교에서 빼기'))", message: '스쿼드로 돌아와도 담은 선수의 창에 비교에서 빼기가 보인다' },
      { shot: 'end' }
    ]
  },
  {
    // 영입 후보의 에디터에서 열기: 창 아래 단추가 editor.open을 알리고 App이 그 선수로 에디터를 연다
    name: 'keys-editor-open',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      waitRows(2),
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      waitPanel,
      { eval: "window.__who = document.querySelector('.player-drawer h2').textContent.trim()" },
      { click: { selector: '.pl-foot .btn', text: '에디터에서 열기' } },
      { wait: { until: `${NAV_CURRENT} === 'editor'` } },
      { wait: { until: "document.querySelector('.ed-card h2, .editor-form h2') !== null", timeout: 6000 } },
      { assert: "document.querySelector('.ed-card h2, .editor-form h2').textContent.trim() === window.__who", message: '에디터가 그 선수를 연 채로 열린다' }
    ]
  },
  {
    // 창이 열린 채 화살표로 줄을 다섯 번 빠르게(0.06초 간격) 옮겨도 창이 줄을 따라가고, 프로필 요청은 2번 이하, '불러오는 중'은 한 번도 없고, 초점은 표에 있다
    name: 'keys-panel-follow',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      waitRows(10),
      {
        eval: `(async () => {
          const loaded = performance.getEntriesByType('resource').find((entry) => /\\/src\\/api\\.ts(\\?|$)/.test(entry.name))
          const { api } = await import(loaded ? loaded.name : '/src/api.ts')
          const real = api.worldProfile.bind(api)
          window.__profileCalls = 0
          api.worldProfile = (uid) => { window.__profileCalls += 1; return real(uid) }
          window.__reading = false
          new MutationObserver(() => {
            const el = document.querySelector('.player-drawer')
            if (el && /읽는 중|불러오는 중/.test(el.textContent)) window.__reading = true
          }).observe(document.body, { childList: true, subtree: true, characterData: true })
          return true
        })()`
      },
      { eval: FOCUS_BEFORE_FRAME },
      { key: 'Tab' },
      { key: 'Enter' },
      { wait: { until: `${PANEL} !== null && ${PANEL}.dataset.uid === '1000'` } },
      { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null" } },
      { eval: 'window.__profileCalls = 0; window.__reading = false' },
      {
        eval: `(async () => {
          const frame = ${FRAME}
          for (let i = 0; i < 5; i++) {
            frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
            await new Promise((resolve) => setTimeout(resolve, 60))
          }
          return true
        })()`
      },
      { wait: 700 },
      { assert: `${PANEL} !== null && ${PANEL}.dataset.uid === '1005' && ${CURSOR_UID} === 1005`, message: '창이 열린 채 줄을 다섯 번 옮기면 창도 그 줄(1005)의 선수로 따라간다' },
      { assert: 'window.__profileCalls <= 2', message: `줄을 빠르게 다섯 번 옮겨도 프로필 요청은 2번 이하다(마지막 선수만 청한다)` },
      { measure: { name: 'profile-calls', eval: 'window.__profileCalls' } },
      { assert: 'window.__reading === false', message: "그동안 '불러오는 중'이 한 번도 뜨지 않았다(먼저 그릴 값으로 큰 숫자가 그대로다)" },
      { assert: `document.activeElement === ${FRAME}`, message: '초점은 내내 표에 있다' },
      { assert: "document.querySelector('.player-drawer .pl-score-num') !== null && /^\\d+$/.test(document.querySelector('.player-drawer .pl-score-num').textContent.trim())", message: '큰 숫자(현재 능력)가 그려져 있다' },
      { assert: `${PANEL}.querySelector('h2').textContent.trim() === ${CURSOR}.querySelector('.name-cell').textContent.trim()`, message: '창의 이름이 지금 줄의 이름과 같다' },
      // 창을 연 채로 Esc: 창이 닫히고 초점은 표에 남는다
      { key: 'Escape' },
      { assert: `${PANEL} === null && document.activeElement === ${FRAME}`, message: 'Esc로 창이 닫히고 초점은 표에 남는다' }
    ]
  },
  {
    // 점수 풀이와 표와 창: 펼쳐도 붙은 창의 닫기 단추를 덮지 않고(1304), 얹힌 창이 총점·계산 방법을 덮지 않고(960), 표로 Tab하면 접혀 지금 줄이 보이고,
    // Esc로 접히고, 줄을 옮기면 접힌 채 다시 시작한다
    name: 'keys-breakdown-overlay',
    steps: [
      { viewport: '1304x800' },
      ...FRESH(url('targets')),
      waitRows(2),
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      waitPanel,
      { click: '.bd-chevron' },
      { wait: { until: "document.querySelector('.bd-body') !== null" } },
      { assert: `${VISIBLE_AT_CENTER('.drawer-head .btn.icon')}`, message: '1304×800: 풀이를 펼쳐도 붙은 창의 닫기 단추가 가려지지 않는다' },
      { assert: "document.querySelector('.bd-body').getBoundingClientRect().right <= document.querySelector('.table-wrap > .drawer').getBoundingClientRect().left + 0.5", message: '1304×800: 펼친 풀이는 표의 폭 안에 있고 붙은 창의 자리를 비킨다' },
      { assert: `${VISIBLE_AT_CENTER('.bd-total')} && ${VISIBLE_AT_CENTER('.bd-more')}`, message: '1304×800: 총점과 계산 방법 단추가 보인다' },
      // 마우스: 펼친 풀이 안의 글자는 초점이 닿지 않는다. 눌러도 초점이 풀이 틀 안에 남아 풀이가 접히지 않는다(초점이 본문(main)으로 가면 '풀이 밖으로 나갔다'고 보고 접던 것).
      // 실제 마우스 누름(Input.dispatchMouseEvent)이라 브라우저의 초점 옮기기가 그대로 돈다
      { click: '.bd-body .bd-note' },
      { assert: "document.querySelector('.bd-body') !== null && document.querySelector('.reco').contains(document.activeElement)", message: '1304×800: 펼친 풀이 안의 항목 설명 글자를 마우스로 눌러도 풀이가 그대로이고 초점이 풀이 틀 안에 남는다' },
      { click: '.bd-body .bd-formula' },
      { assert: "document.querySelector('.bd-body') !== null && document.querySelector('.reco').contains(document.activeElement)", message: '1304×800: 합계식 글자를 눌러도 풀이가 그대로다' },
      { click: '.bd-body .bd-line' },
      { assert: "document.querySelector('.bd-body') !== null && document.querySelector('.reco').contains(document.activeElement)", message: '1304×800: 등급 문장 글자를 눌러도 풀이가 그대로다' },
      // 풀이 틀은 글자를 눌렀을 때 초점을 받아 줄 뿐이라 링을 그리지 않는다: 글쇠를 한 번 누른 뒤(:focus-visible이 걸리는 때) 틀로 초점을 옮겨도 윤곽선이 없다
      { eval: 'document.activeElement.blur()' },
      { key: 'a' },
      { eval: "document.querySelector('.reco').focus()" },
      { assert: "(() => { const reco = document.querySelector('.reco'); return document.activeElement === reco && reco.matches(':focus-visible') && getComputedStyle(reco).outlineStyle === 'none' })()", message: '키보드를 쓴 뒤 풀이 틀이 초점을 받아도(:focus-visible) 초점 링을 그리지 않는다' },
      // 글자를 누른 뒤에도 Esc가 풀이를 접고 초점이 펼침 단추로 간다(초점이 풀이 틀에 있어도 글쇠를 풀이가 받는다)
      { key: 'Escape' },
      { assert: "document.querySelector('.bd-body') === null && document.activeElement === document.querySelector('.bd-toggle')", message: '풀이 안의 글자를 누른 뒤에도 Esc로 접히고 초점이 펼침 단추로 간다' },
      { click: '.bd-chevron' },
      { wait: { until: "document.querySelector('.bd-body') !== null" } },
      // 키보드: 펼친 풀이에서 Tab으로 표에 닿으면 접힌다
      { eval: "document.querySelector('.bd-toggle').focus()" },
      { key: 'Tab' },
      { key: 'Tab' },
      { key: 'Tab' },
      { key: 'Tab' },
      { assert: `document.activeElement === ${FRAME}`, message: '펼친 풀이에서 Tab을 이어 누르면 표 틀에 닿는다' },
      { assert: "document.querySelector('.bd-body') === null && document.querySelector('.bd-toggle').getAttribute('aria-expanded') === 'false'", message: '초점이 풀이 밖(표)으로 나가면 풀이가 접힌다' },
      { assert: `${CURSOR} !== null && ${CURSOR_NOT_COVERED}`, message: '표에 Tab으로 닿으면 지금 줄의 이름 칸이 덮이지 않는다(풀이 밑에 가려지지 않는다)' },
      { key: 'ArrowDown' },
      { assert: CURSOR_NOT_COVERED, message: '↓로 지금 줄을 옮겨도 덮이지 않는다' },
      // Esc: 펼친 풀이를 접고 초점이 펼침 단추로
      { eval: "document.querySelector('.bd-toggle').click()" },
      { wait: { until: "document.querySelector('.bd-body') !== null" } },
      { eval: "document.querySelector('.bd-toggle').focus()" },
      { key: 'Escape' },
      { assert: "document.querySelector('.bd-body') === null && document.activeElement === document.querySelector('.bd-toggle')", message: 'Esc로 펼친 풀이가 접히고 초점이 펼침 단추에 있다' },
      { assert: `${PANEL} !== null`, message: '그 Esc는 선수 정보 창을 닫지 않는다' },
      // 창이 열린 채 화살표로 줄을 옮기면(고른 선수가 바뀌면) 펼친 풀이가 접힌 채 다시 시작한다
      { eval: "document.querySelector('.bd-toggle').click()" },
      { wait: { until: "document.querySelector('.bd-body') !== null" } },
      { eval: `${FRAME}.focus()` },
      { assert: "document.querySelector('.bd-body') === null", message: '표로 초점이 가면 접힌다' },
      { eval: "document.querySelector('.bd-toggle').click()" },
      { wait: { until: "document.querySelector('.bd-body') !== null" } },
      { eval: "window.__open = document.querySelector('.player-drawer').dataset.uid; document.querySelector('tr.row[data-uid=\"1112\"] td.sticky-col').click()" },
      { wait: { until: "document.querySelector('.player-drawer').dataset.uid === '1112'" } },
      { assert: "document.querySelector('.bd-body') === null && document.querySelector('.bd-toggle').getAttribute('aria-expanded') === 'false'", message: '다른 줄을 열면 풀이가 접힌 채 다시 시작한다' },
      // 960: 얹힌 창이 총점과 계산 방법을 덮지 않는다
      { viewport: '960x700' },
      ...FRESH(url('targets')),
      waitRows(2),
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      waitPanel,
      { click: '.bd-chevron' },
      { wait: { until: "document.querySelector('.bd-body') !== null" } },
      { wait: 300 },
      { assert: `${VISIBLE_AT_CENTER('.bd-total')}`, message: '960×700: 창이 열린 채 풀이를 펼쳐도 총점이 가려지지 않는다' },
      { assert: `${VISIBLE_AT_CENTER('.bd-more')}`, message: '960×700: 계산 방법 단추가 창에 가려지지 않는다' },
      { assert: `${VISIBLE_AT_CENTER('.ui-help')}`, message: '960×700: 풀이 머리의 물음표도 가려지지 않는다' },
      { assert: "document.querySelector('.bd-body').getBoundingClientRect().right <= document.querySelector('.table-wrap > .drawer').getBoundingClientRect().left + 0.5", message: '960×700: 펼친 풀이가 얹힌 창의 왼쪽에 들어간다' },
      { click: '.bd-body .bd-note' },
      { assert: "document.querySelector('.bd-body') !== null && document.querySelector('.reco').contains(document.activeElement)", message: '960×700: 펼친 풀이 안의 글자를 마우스로 눌러도 풀이가 그대로이고 초점이 풀이 틀 안에 남는다' },
      { click: '.bd-more' },
      { wait: { until: `${DIALOG} !== null` } },
      { key: 'Escape' },
      { assert: `${DIALOG} === null && document.activeElement === document.querySelector('.bd-more') && document.querySelector('.bd-body') !== null`, message: '계산 방법 창을 닫아도(Esc) 풀이는 펼친 채이고 초점이 계산 방법 단추로 돌아간다' },
      { shot: 'end' }
    ]
  },
  {
    // 대시보드: 이름과 영입 추천 줄을 누르면 선수 정보 창이 오른쪽에 얹힌다(붙는 자리가 없다). 옛 서랍(.dash-drawer)은 없다
    name: 'keys-dashboard-panel',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard')),
      { wait: { until: "document.querySelector('.dash-name') !== null && document.querySelector('.rec-card') !== null" } },
      { assert: "!document.querySelector('.dash-drawer')", message: '옛 대시보드 서랍(.dash-drawer)이 없다' },
      { assert: "document.querySelectorAll('.rec-card .dash-name').length >= 1", message: '영입 추천 줄의 이름도 눌러 여는 단추다' },
      { click: '.rec-card .dash-name' },
      { wait: { until: "document.querySelector('.pl-host .player-drawer') !== null" } },
      { assert: "getComputedStyle(document.querySelector('.pl-host')).position === 'fixed' && document.querySelectorAll('.player-drawer').length === 1", message: '영입 추천 줄의 이름: 대시보드에는 붙는 자리가 없어 창이 오른쪽에 하나 얹힌다' },
      { assert: "!document.querySelector('.pl-foot') || ![...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교에 담기'))", message: '내 팀 밖의 영입 추천 선수에는 비교에 담기가 없다' },
      { key: 'Escape' },
      { assert: `${PANEL} === null`, message: 'Esc로 닫힌다' },
      { click: '.dash-sub .dash-name' },
      { wait: { until: "document.querySelector('.pl-host .player-drawer .pl-cols') !== null" } },
      { assert: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교에 담기'))", message: '내 팀 선수(계약 만료 줄)의 창에는 비교에 담기가 있다' },
      { shot: 'end' }
    ]
  },
  {
    // 뒤로 가기와 선수 차례: 찾기 → 다른 선수 → Alt+← → 앞 선수, 마우스 옆 단추도 같다, 표에서 연 줄은 차례를 쌓지 않는다
    name: 'keys-history',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard')),
      { wait: { until: "document.querySelector('.dash-name') !== null" } },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '1005' },
      { wait: { until: `${OPTIONS}.length === 1` } },
      { key: 'Enter' },
      { wait: { until: `${DIALOG} === null && ${PANEL} !== null && ${PANEL}.dataset.uid === '1005'` } },
      { key: 'Control+K' },
      { wait: { until: `${DIALOG} !== null` } },
      { type: '1006' },
      { wait: { until: `${OPTIONS}.length === 1` } },
      { key: 'Enter' },
      { wait: { until: `${DIALOG} === null && ${PANEL} !== null && ${PANEL}.dataset.uid === '1006'` } },
      { assert: "document.querySelector('.page-back').getAttribute('aria-disabled') === 'false'", message: '선수를 둘 찾아 열었으니 뒤로 단추가 켜져 있다' },
      { key: 'Alt+ArrowLeft' },
      { wait: { until: `${PANEL} !== null && ${PANEL}.dataset.uid === '1005'` } },
      { assert: `${PANEL}.dataset.uid === '1005' && ${PANEL}.querySelector('h2').textContent.trim() === '차로운'`, message: '찾기 → 다른 선수 → Alt+←: 앞에 본 선수(1005)의 창이 다시 열린다' },
      { assert: "document.querySelector('.player-drawer .pl-score-num') !== null", message: '되살린 창에도 큰 숫자가 바로 있다' },
      { key: 'Alt+ArrowLeft' },
      { assert: `${PANEL} === null && ${NAV_CURRENT} === 'dashboard'`, message: '한 번 더 뒤로: 찾기 전 칸(창 없음)이다' },
      { key: 'Alt+ArrowRight' },
      { wait: { until: `${PANEL} !== null && ${PANEL}.dataset.uid === '1005'` } },
      SIDE_BUTTON(4),
      { wait: { until: `${PANEL} !== null && ${PANEL}.dataset.uid === '1006'` } },
      { assert: `${PANEL}.dataset.uid === '1006'`, message: '마우스 옆 단추(앞으로)도 다음 선수로 간다' },
      SIDE_BUTTON(3),
      { wait: { until: `${PANEL} !== null && ${PANEL}.dataset.uid === '1005'` } },
      { assert: `${PANEL}.dataset.uid === '1005'`, message: '마우스 옆 단추(뒤로)도 앞 선수로 돌아간다' },
      // 대시보드 이름도 차례에 쌓인다
      { eval: "window.__headBack = document.querySelector('.page-back'); undefined" },
      { key: 'Escape' },
      { click: '.dash-name' },
      { wait: { until: `${PANEL} !== null` } },
      { eval: "window.__dashUid = document.querySelector('.player-drawer').dataset.uid" },
      SIDE_BUTTON(3),
      { wait: { until: `${PANEL} === null || ${PANEL}.dataset.uid !== window.__dashUid` } },
      { assert: `${PANEL} === null || ${PANEL}.dataset.uid !== window.__dashUid`, message: '대시보드 이름으로 연 선수도 뒤로 가면 앞 칸으로 돌아간다' },
      // 표에서 줄을 열고 옮기는 것은 차례를 쌓지 않는다: 영입 후보에서 줄 셋을 열어도 뒤로는 한 번에 그 화면을 떠난다
      { goto: url('targets'), fresh: true },
      waitRows(2),
      { click: '.nav-item[data-route="squad"]' },
      { wait: { until: "location.hash === '#squad' || document.querySelector('.nav-item[aria-current=\"page\"]')?.dataset.route === 'squad'" } },
      { click: '.nav-item[data-route="targets"]' },
      waitRows(2),
      { click: 'tr.row[data-uid="1028"] td.sticky-col' },
      waitPanel,
      { click: 'tr.row[data-uid="1112"] td.sticky-col' },
      { wait: { until: `${PANEL}.dataset.uid === '1112'` } },
      { click: 'tr.row[data-uid="1100"] td.sticky-col' },
      { wait: { until: `${PANEL}.dataset.uid === '1100'` } },
      { key: 'Escape' },
      { eval: "document.querySelector('.page-back').focus()" },
      { key: 'Enter' },
      { assert: `${NAV_CURRENT} === 'squad'`, message: '표에서 줄을 여러 번 열고 옮겨도 칸이 쌓이지 않아 뒤로 한 번이면 앞 화면이다' },
      { click: '.page-back' },
      { wait: { until: `${NAV_CURRENT} === 'targets' || ${NAV_CURRENT} === 'dashboard'` } },
      { assert: `${NAV_CURRENT} === 'targets'`, message: '그 앞은 영입 후보 처음 칸이다' }
    ]
  },
  {
    // 다른 세이브를 적용하면(연결 화면): 고른 자리, 비교에 담은 선수, 열린 선수 정보 창, 화면 차례의 열린 선수가 모두 비워진다(선수 번호와 자리 번호가 다른 사람·자리를 가리킬 수 있다)
    name: 'keys-save-change',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      waitRows(2),
      ...PICK_SLOT(2),
      { assert: `${PICKER}.querySelector('.ctx-slot-auto') === null`, message: '(준비) 영입 후보에서 자리를 골랐다' },
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      waitPanel,
      { click: '.nav-item[data-route="squad"]' },
      waitRows(10),
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      waitPanel,
      { click: { selector: '.pl-foot .btn', text: '비교에 담기' } },
      { wait: { until: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교 보기 (1명)'))" } },
      // 연결 화면에서 둘째 세이브를 적용한다
      { click: '.conn' },
      { wait: { until: "document.querySelectorAll('.save-list input[type=radio]').length >= 2", timeout: 8000 } },
      { click: { selector: '.save-row', nth: 1 } },
      { click: { selector: 'button', text: '적용' } },
      { wait: { until: "!!document.querySelector('.save-row.on')", timeout: 8000 } },
      { wait: 1500 },
      { assert: `${PANEL} === null`, message: '다른 세이브를 적용하면 열린 선수 정보 창이 닫힌다' },
      { click: '.nav-item[data-route="targets"]' },
      waitRows(1),
      { assert: `${PANEL} === null && ${PICKER}.querySelector('.ctx-slot-auto') !== null`, message: '영입 후보로 와도 창은 닫혀 있고 자리는 가장 급한 자리로 돌아와 있다' },
      { click: '.nav-item[data-route="squad"]' },
      waitRows(10),
      { assert: `${PANEL} === null`, message: '스쿼드의 창도 닫혀 있다' },
      { click: '.table-scroll tbody tr.row td.sticky-col' },
      waitPanel,
      { assert: "[...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교에 담기')) && ![...document.querySelectorAll('.pl-foot .btn')].some((b) => b.textContent.includes('비교 보기'))", message: '비교에 담은 선수도 비워졌다(비교에 담기만 있고 비교 보기가 없다)' },
      { key: 'Escape' },
      // 뒤로 가기가 지난 세이브의 선수 번호로 창을 열지 않는다
      { eval: "document.querySelector('.page-back').focus()" },
      ...repeat(6, () => [{ key: 'Enter' }, { wait: 250 }]),
      { assert: `${PANEL} === null`, message: '뒤로 가서 칸을 거슬러 가도 지난 세이브의 선수 창이 열리지 않는다' }
    ]
  },
  {
    // 화면을 키보드로 옮겼다 돌아오면 초점을 돌려준다: 표에 있던 초점은 표 틀로, 그 밖에는 화면 본문으로(문서 몸통에 떨어지지 않는다)
    name: 'keys-focus-return',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard')),
      { wait: { until: "document.querySelector('.page-head h1') !== null" } },
      { click: '.nav-item[data-route="targets"]' },
      waitRows(2),
      { eval: FOCUS_BEFORE_FRAME },
      { key: 'Tab' },
      { assert: `document.activeElement === ${FRAME}`, message: '표 틀에 초점이 있다' },
      { key: 'ArrowDown' },
      { key: 'ArrowDown' },
      { eval: 'window.__row = ' + CURSOR_UID },
      { key: 'Alt+ArrowLeft' },
      { wait: { until: `${NAV_CURRENT} === 'dashboard'` } },
      { wait: 200 },
      { assert: 'document.activeElement !== document.body', message: '키보드로 화면을 옮긴 뒤에도 초점이 문서 몸통에 떨어져 있지 않다' },
      { key: 'Alt+ArrowRight' },
      { wait: { until: `${NAV_CURRENT} === 'targets'` } },
      waitRows(2),
      { wait: 300 },
      { assert: `document.activeElement === ${FRAME}`, message: '표 화면으로 돌아오면 표 틀에 초점이 돌아와 있다' },
      { assert: `${CURSOR_UID} === window.__row`, message: '지금 줄도 떠나기 전 그대로다(링이 바로 보인다)' },
      { key: 'ArrowDown' },
      { assert: `${CURSOR_UID} !== window.__row`, message: '돌아온 표가 ↓에 바로 답한다' },
      // 머리의 뒤로 단추를 Enter로 눌러도 초점이 몸통에 떨어지지 않는다
      { eval: "document.querySelector('.page-back').focus()" },
      { key: 'Enter' },
      { wait: { until: `${NAV_CURRENT} === 'dashboard'` } },
      { wait: 200 },
      { assert: 'document.activeElement !== document.body', message: '뒤로 단추를 Enter로 눌러도 초점이 문서 몸통에 떨어지지 않는다' }
    ]
  },
  {
    // 표 틀이 바깥 스크롤(.targets-scroll) 안에서 창 아래로 넘쳐도 마우스로 줄을 눌러 초점을 둔 뒤 End로 옮긴 지금 줄이 화면 안에 온전히 보인다(키보드 찾아가기)
    name: 'keys-cursor-outer-scroll',
    steps: [
      { viewport: '960x560' },
      ...FRESH(url('targets', 'density=comfortable')),
      waitRows(2),
      { wait: 300 },
      { measure: { name: 'outer-overflow', eval: "(() => { const s = document.querySelector('.targets-scroll'); return { scrollHeight: s.scrollHeight, clientHeight: s.clientHeight } })()" } },
      { assert: "(() => { const s = document.querySelector('.targets-scroll'); return s.scrollHeight > s.clientHeight })()", message: '(준비) 낮은 창에서 영입 후보의 바깥 스크롤이 생겼다' },
      { click: 'tr.row[data-uid="1028"] td.sticky-col' },
      { key: 'Escape' },
      { key: 'End' },
      { wait: 200 },
      {
        assert: `(() => { const row = document.querySelector('tr.row[data-uid="${'1100'}"]') || document.querySelector('.ptable tbody tr.row:last-child'); const b = row.getBoundingClientRect(); return b.bottom <= innerHeight + 0.5 && b.top >= 0 })()`,
        message: '마우스로 줄을 누른 뒤 End로 옮긴 마지막 줄이 화면(바깥 스크롤의 보이는 아래 끝) 안에 온전히 보인다'
      },
      {
        assert: `(() => { const frame = ${FRAME}.getBoundingClientRect(); const s = document.querySelector('.targets-scroll').getBoundingClientRect(); return frame.bottom <= s.bottom + 0.5 })()`,
        message: '표 틀의 아래 끝이 바깥 스크롤의 보이는 영역 안으로 밀려 올라왔다'
      }
    ]
  },
  {
    // 붙은 모양 단추(.segmented)의 초점 링은 단추 바깥에 그려져도 잘리지 않는다(overflow: hidden이 없다)
    name: 'keys-segmented-ring',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      waitRows(10),
      { assert: "[...document.querySelectorAll('.segmented')].every((el) => getComputedStyle(el).overflow === 'visible')", message: '붙은 단추 묶음은 안을 자르지 않는다(overflow: visible)' },
      {
        assert: `(() => { const g = document.querySelector('.segmented'); const first = g.querySelector('button:first-child'); const last = g.querySelector('button:last-child'); const round = (el) => ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'].every((side) => parseFloat(getComputedStyle(el)[side]) > 0); return round(g) && round(first) && round(last) })()`,
        message: '묶음의 면과 그 안의 단추가 저마다 네 모서리를 둥글린다(고른 단추의 면과 초점 링이 둥글다)'
      },
      { eval: "document.querySelector('[aria-label=\"보기 방식\"] button').focus()" },
      { key: 'Tab' },
      { key: 'Shift+Tab' },
      {
        assert: `(() => {
          const el = document.activeElement
          if (!el.matches(':focus-visible')) return false
          const ring = { l: el.getBoundingClientRect().left - 4, r: el.getBoundingClientRect().right + 4, t: el.getBoundingClientRect().top - 4, b: el.getBoundingClientRect().bottom + 4 }
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const style = getComputedStyle(p)
            if (style.overflow === 'visible') continue
            const box = p.getBoundingClientRect()
            if (ring.l < box.left - 0.5 || ring.r > box.right + 0.5 || ring.t < box.top - 0.5 || ring.b > box.bottom + 0.5) return false
          }
          return true
        })()`,
        message: '키보드 초점이 붙은 단추에 닿으면 링(2px, 간격 2px)이 어느 조상에도 잘리지 않는다'
      }
    ]
  },
  {
    // 전술판·뎁스 차트와 붙은 창(1304×800과 가장 좁게 붙는 1185×727@1.1): 창이 붙은 동안 전술판은 한 단이라 경기장이 읽을 수 있게 남고 선수 이름이 잘리지 않으며,
    // 뎁스 차트는 가로로 밀리지 않고 자리 상자가 줄을 바꿔 차트 폭 안에 들어온다
    name: 'keys-tactics-docked',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad', 'view=tactics', 'pick=1003')),
      { wait: { until: "document.querySelector('.tp-slot') !== null", timeout: 8000 } },
      waitPanel,
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null", message: '전술판 보기에서도 창이 표 옆(.table-wrap)에 붙는다' },
      { assert: "document.querySelector('.tp-pitch').getBoundingClientRect().width >= 400", message: '창이 붙어도 경기장 폭이 400px 이상이다(188px로 찌그러지던 것)' },
      { measure: { name: 'tp-pitch-width', eval: "Math.round(document.querySelector('.tp-pitch').getBoundingClientRect().width)" } },
      { assert: "[...document.querySelectorAll('.tp-name')].every((el) => el.scrollWidth <= el.clientWidth + 1)", message: '선수 이름이 하나도 잘리지 않는다' },
      { assert: "document.querySelector('.tactics-side').getBoundingClientRect().top >= document.querySelector('.tp-pitch').getBoundingClientRect().bottom - 1", message: '옆 패널(전술 분석, 선수단 진단)은 경기장 아래로 내려간다' },
      { assert: "document.querySelector('.depth') === null", message: '(전술판 보기다)' },
      { click: { selector: '[aria-label="보기 방식"] button', text: '뎁스 차트' } },
      { wait: { until: "document.querySelector('.depth-player') !== null" } },
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null", message: '뎁스 차트 보기에서도 창이 붙어 있다' },
      // 뎁스 차트: 창이 붙어도 차트가 가로로 밀리지 않고(172px 밀리던 것), 오른쪽 열의 자리 상자까지 차트 폭 안에 온전히 보인다
      { assert: DEPTH_FITS, message: '1304×800: 창이 붙은 뎁스 차트가 가로로 밀리지 않고 모든 자리 상자가 차트 폭 안에 있다' },
      { measure: { name: 'depth-docked-1304', eval: DEPTH_NUMBERS } },
      { shot: 'depth' },
      // 가장 좁게 붙는 폭(1185×727@1.1: 1304×800 창에서 글자 크기 110%)에서도 같다
      { viewport: '1185x727@1.1' },
      { wait: 500 },
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null && document.querySelector('.depth-player') !== null", message: '(준비) 1185×727@1.1: 창이 붙은 채 뎁스 차트다' },
      { assert: DEPTH_FITS, message: '1185×727@1.1: 창이 붙은 뎁스 차트가 가로로 밀리지 않고 모든 자리 상자가 차트 폭 안에 있다' },
      { measure: { name: 'depth-docked-1185', eval: DEPTH_NUMBERS } },
      { click: { selector: '[aria-label="보기 방식"] button', text: '전술판' } },
      { wait: { until: "document.querySelector('.tp-slot') !== null" } },
      { assert: "document.querySelector('.tp-pitch').getBoundingClientRect().width >= 400 && [...document.querySelectorAll('.tp-name')].every((el) => el.scrollWidth <= el.clientWidth + 1)", message: '1185×727@1.1: 창이 붙은 전술판도 경기장 폭이 400px 이상이고 선수 이름이 잘리지 않는다' },
      { measure: { name: 'tp-pitch-width-1185', eval: "Math.round(document.querySelector('.tp-pitch').getBoundingClientRect().width)" } },
      { viewport: '1304x800' },
      { wait: 400 },
      // 창을 닫으면 전술판이 두 단으로 돌아온다(1304×800)
      { click: '.drawer-head .btn.icon' },
      { wait: { until: `${PANEL} === null` } },
      { assert: "getComputedStyle(document.querySelector('.tactics')).gridTemplateColumns.split(' ').length === 2", message: '창을 닫으면 전술판이 다시 두 단(경기장, 옆 패널)이다' }
    ]
  },
  {
    // 말: 조사('공격을'), 내 팀 모름('내 팀 확인'), 표 머리 풍선(파일 이야기 없음, 낱말 사전의 한 문장), 범위 한 꼴
    name: 'keys-words',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      waitRows(10),
      { assert: "[...document.querySelectorAll('[aria-label=\"포지션별 주요 능력치\"] .chip')].find((b) => b.textContent.trim() === '공격').dataset.tip.startsWith('공격을 뛸 수 있는 선수만')", message: "'공격를'이 아니라 '공격을'이다" },
      { assert: "[...document.querySelectorAll('[aria-label=\"포지션별 주요 능력치\"] .chip')].every((b) => !/[가-힣]를 뛸/.test(b.dataset.tip) || ['골키퍼', '미드필더', '수비'].some((w) => b.dataset.tip.startsWith(w + '를')))", message: '받침이 있는 낱말 뒤에 를이 오지 않는다' },
      { assert: "[...document.querySelectorAll('thead tr.heads th')].every((th) => !th.dataset.tip.includes('파일'))", message: "스쿼드 표 머리 풍선에 옛 '(파일의 열 이름: …)' 꼬리가 없다" },
      { assert: "document.querySelector('thead th.score-col').dataset.tip === '선수가 그 자리 역할에 얼마나 맞는지를 중요한 능력치로 계산해 0~100점으로 나타낸 값입니다.'", message: '적합도 머리 풍선은 낱말 사전의 한 문장이다' },
      ...FRESH(url('targets')),
      waitRows(2),
      { assert: "[...document.querySelectorAll('thead tr.heads th')].every((th) => !th.dataset.tip.includes('파일'))", message: '영입 후보 표 머리 풍선에도 옛 꼬리가 없다' },
      { assert: "[...document.querySelectorAll('thead tr.heads th')].find((th) => th.textContent.trim() === '추천 점수').dataset.tip.endsWith('0~100점으로 매긴 값입니다.')", message: '추천 점수 머리 풍선은 낱말 사전의 한 문장이다(표 머리와 점수 풀이 물음표가 같은 말)' },
      { assert: "[...document.querySelectorAll('thead tr.heads th')].find((th) => th.textContent.trim() === '몸값').dataset.tip.includes('넓습니다') && ![...document.querySelectorAll('thead tr.heads th')].some((th) => th.dataset.tip.includes('넓다'))", message: "몸값 머리 풍선은 '넓습니다'(합니다체)다" },
      { assert: "!document.querySelector('.toolbar').textContent.includes('FM이 꺼져 있어')", message: "흐린 안내 'FM이 꺼져 있어 세이브 값으로 보여 줍니다'는 연결 상태의 말을 따른다" },
      // 내 팀을 모르는 상태: 연결 단추와 같은 '내 팀 확인'
      { goto: url('dashboard', 'noteam'), fresh: true },
      {
        eval: `(async () => {
          const loaded = performance.getEntriesByType('resource').find((entry) => /\\/src\\/api\\.ts(\\?|$)/.test(entry.name))
          const { api } = await import(loaded ? loaded.name : '/src/api.ts')
          const failed = { ok: false, message: '내 팀을 아직 찾지 못했습니다.', bench: { starter: null, backup: null }, counts: { all: 0, starter: 0, rotation: 0, prospect: 0, free: 0 }, rows: [], matched: 0, columns: [] }
          api.worldCandidates = async () => failed
          api.worldSquad = async () => failed
          return true
        })()`
      },
      { eval: "location.hash = '#squad'" },
      { wait: { until: "document.querySelector('.ui-empty') !== null" } },
      { assert: "document.querySelector('.conn-title, .conn') !== null && document.querySelector('.ui-empty .btn').textContent.trim() === '내 팀 확인'", message: '스쿼드: 내 팀을 모를 때 빈 화면의 단추는 연결 단추와 같은 내 팀 확인이다' },
      { eval: "location.hash = '#targets'" },
      { wait: { until: "document.querySelector('.ui-empty') !== null && document.querySelector('.page-head h1').textContent.trim() === '영입 후보'" } },
      { assert: "document.querySelector('.ui-empty .btn').textContent.trim() === '내 팀 확인'", message: '영입 후보: 같은 말이다' },
      { eval: "location.hash = '#compare'" },
      { wait: { until: "document.querySelector('.ui-empty') !== null && document.querySelector('.page-head h1').textContent.trim() === '선수 비교'" } },
      { assert: "document.querySelector('.ui-empty .btn').textContent.trim() === '내 팀 확인'", message: '선수 비교: 같은 말이다' }
    ]
  },
  {
    // 장면 열쇠: ?slot=번호, ?scene=slot-open, ?scene=conditions, ?pick=번호(스쿼드), ?compare는 E의 것
    name: 'keys-scenes',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets', 'slot=0')),
      waitRows(1),
      { wait: 300 },
      { assert: `${PICKER_NAME} === '최전방' && ${PICKER}.querySelector('.ctx-slot-auto') === null`, message: '?slot=0: 0번 자리(최전방)를 고른 채로 열린다' },
      ...FRESH(url('squad', 'slot=0')),
      waitRows(10),
      { wait: 300 },
      { assert: "document.querySelector('.page-head .ctx-slot-name').textContent.trim() === '최전방'", message: '?slot=0: 스쿼드에서도 같은 자리를 고른 채로 열린다' },
      { goto: url('targets', 'scene=slot-open'), fresh: true },
      { wait: { until: `${LIST_OPEN} !== null`, timeout: 6000 } },
      { assert: `${LIST_OPEN}.querySelectorAll('[role=option]').length >= 4`, message: '?scene=slot-open: 자리 목록이 펼쳐진 채로 열린다' },
      { key: 'Escape' },
      { goto: url('targets', 'scene=conditions'), fresh: true },
      waitRows(1),
      { assert: "[...document.querySelectorAll('.toolbar .btn')].some((b) => b.textContent.trim() === '조건 모두 풀기')", message: '?scene=conditions: 조건 몇 개를 켠 채로 열린다' },
      { goto: url('squad', 'pick=1003'), fresh: true },
      waitRows(10),
      { wait: { until: `${PANEL} !== null` } },
      { assert: `${PANEL}.dataset.uid === '1003' && document.querySelector('.table-wrap > .player-drawer') !== null`, message: '?pick=1003: 스쿼드에서 그 선수의 창이 표 옆에 붙은 채로 열린다' }
    ]
  }
]

/** 사진 한 장(크기 × 테마)을 찍는 걸음 */
const photo = (name, sizes, make) => ({
  name: `photo-${name}`,
  steps: sizes.flatMap(({ size, themes }) => themes.flatMap((theme) => [{ viewport: size }, ...make(theme), { wait: 200 }, { hover: { x: 3, y: 3 } }, { wait: 150 }, { shot: `${size}-${theme}` }]))
})
const both = (size) => ({ size, themes: THEMES })
const blue = (size) => ({ size, themes: ['blue'] })
const SIZE_BOTH = [both('1304x800'), both('960x700')]
const target = (theme, ...queries) => ({ goto: url('targets', ...queries, themeQuery(theme)), fresh: true })

const photos = [
  photo('targets-base', SIZE_BOTH, (theme) => [target(theme), waitRows(2)]),
  photo('targets-slot-open', SIZE_BOTH, (theme) => [target(theme, 'scene=slot-open'), waitRows(2), { wait: { until: `${LIST_OPEN} !== null`, timeout: 6000 } }]),
  photo('targets-conditions', SIZE_BOTH, (theme) => [target(theme, 'scene=conditions'), waitRows(1)]),
  photo('targets-open', [both('1304x800'), both('960x700')], (theme) => [target(theme, 'open=1028'), waitRows(2), waitPanel]),
  photo('targets-open-row', [both('1304x800')], (theme) => [target(theme), waitRows(2), { click: '.table-scroll tbody tr.row td.sticky-col' }, waitPanel]),
  photo('targets-breakdown', [both('1304x800'), both('960x700')], (theme) => [target(theme, 'scene=breakdown-open'), waitRows(2), { click: '.table-scroll tbody tr.row td.sticky-col' }, waitPanel, { wait: { until: "document.querySelector('.bd-body') !== null" } }]),
  photo('squad-table', [both('1304x800'), both('960x700')], (theme) => [{ goto: url('squad', themeQuery(theme)), fresh: true }, waitRows(10)]),
  photo('squad-slot-open', [blue('1304x800')], (theme) => [{ goto: url('squad', 'scene=slot-open', themeQuery(theme)), fresh: true }, waitRows(10), { wait: { until: `${LIST_OPEN} !== null`, timeout: 6000 } }]),
  photo('squad-tactics-slot', [both('1304x800')], (theme) => [{ goto: url('squad', 'view=tactics', 'slot=3', themeQuery(theme)), fresh: true }, { wait: { until: "document.querySelector('.tp-slot') !== null", timeout: 8000 } }]),
  photo('squad-tactics-open', [both('1304x800')], (theme) => [{ goto: url('squad', 'view=tactics', 'pick=1003', themeQuery(theme)), fresh: true }, { wait: { until: "document.querySelector('.tp-slot') !== null", timeout: 8000 } }, waitPanel])
]

export default {
  unit: 'C',
  scenarios: [...keys, ...photos]
}
