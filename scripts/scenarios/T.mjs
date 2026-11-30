/*
  단위 T(표의 바탕과 키보드: 고정 칸, 보던 자리, 화면 상태 기억, 표 키보드, 점수 칸)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/T.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다. measure로 적은 값(고정 칸 수, 줄 수와 들어갈 줄 수, 점수 칸 폭)은 results.json의 measures에 남는다.
  미리보기의 지어낸 자료를 쓴다: 영입 후보 번호는 1028(첫 줄, 긴 이름) 아래로, 스쿼드는 1000부터 1023까지 24명이다.
  ?tick=5는 5초마다 게임에서 값을 다시 받은 것처럼 알려 3분마다의 다시 받기를 흉내 낸다.
*/

import { readFileSync } from 'node:fs'

/** 화면 안에서 재는 식(scripts/ui-audit.js)을 그대로 읽어 단언 안에서 돌린다: 대비, 글자 크기, 굵기를 같은 잣대로 본다 */
const AUDIT_SOURCE = readFileSync(new URL('../ui-audit.js', import.meta.url), 'utf8')
const RUN_AUDIT = `(() => { window.__fmbAuditOptions = { noFingerprint: true }; window.__audit = (0, eval)(${JSON.stringify(AUDIT_SOURCE)}); return true })()`

const FRAME = "document.querySelector('.table-scroll')"
const ROW_COUNT = "document.querySelectorAll('.ptable tbody tr.row').length"
const CURSOR = "document.querySelector('.ptable tbody tr.row.current')"
const CURSOR_UID = `Number(${CURSOR}?.dataset.uid)`
const SELECTED_UID = "Number(document.querySelector('.ptable tbody tr.row.selected')?.dataset.uid)"
const DRAWER = "document.querySelector('.player-drawer')"
const BUBBLE_OPEN = "document.querySelector('.float-tip:popover-open')"

/** 걸음을 n번 되풀이한다 */
const repeat = (n, make) => Array.from({ length: n }, (_, i) => make(i)).flat()

/** 표 구역(.table-wrap) 안에서 Tab이 멈추는 곳. 서랍이 열려 있으면 서랍의 단추도 든다 */
const TAB_STOPS = `(() => {
  const zone = document.querySelector('.table-wrap')
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  return [...zone.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]')].filter((el) => !el.disabled && el.tabIndex >= 0 && visible(el))
})()`

/** 지금 줄이 붙은 머리글 아래, 가로 스크롤 막대 위에 온전히 보이는가 */
const CURSOR_VISIBLE = `(() => {
  const scroller = ${FRAME}
  const row = ${CURSOR}
  if (!row) return false
  const head = scroller.querySelector('thead').getBoundingClientRect()
  const area = scroller.getBoundingClientRect()
  const box = row.getBoundingClientRect()
  const bottom = area.top + scroller.clientTop + scroller.clientHeight
  return box.top >= head.bottom - 0.5 && box.bottom <= bottom + 0.5
})()`

/** 오른쪽으로 600px 민 뒤에도 제자리인 머리 칸 수(밀 곳이 없으면 null). 끝에 원래 자리로 되돌린다 */
const STICKY_COLS = `(() => {
  const scroller = ${FRAME}
  const heads = [...scroller.querySelectorAll('thead tr:last-child th')]
  const before = heads.map((cell) => cell.getBoundingClientRect().left)
  const saved = scroller.scrollLeft
  scroller.scrollLeft = 600
  const moved = scroller.scrollLeft - saved
  const after = heads.map((cell) => cell.getBoundingClientRect().left)
  scroller.scrollLeft = saved
  return moved > 0 ? heads.filter((_, i) => Math.abs(after[i] - before[i]) < 0.5).length : null
})()`

/** 보이는 줄 수와 머리 아래 가로 막대 위에 들어가는 줄 수(ui-audit.js와 같은 식) */
const ROW_FIT = `(() => {
  const scroller = ${FRAME}
  const head = scroller.querySelector('thead').getBoundingClientRect()
  const area = scroller.getBoundingClientRect()
  const bottom = Math.min(area.top + scroller.clientTop + scroller.clientHeight, window.innerHeight)
  const rows = [...scroller.querySelectorAll('tbody tr.row')]
  const height = rows.length ? rows[0].getBoundingClientRect().height : 36
  const shown = rows.filter((row) => { const r = row.getBoundingClientRect(); return r.top >= head.bottom - 0.5 && r.bottom <= bottom + 0.5 }).length
  return { shown, capacity: Math.max(0, Math.floor((bottom - head.bottom + 0.5) / height)), rows: rows.length }
})()`

/** 문서 차례에서 표 틀 바로 앞에 있는 초점 닿는 요소에 초점을 둔다(그 다음 Tab이 표 틀로 간다) */
const FOCUS_BEFORE_FRAME = `(() => {
  const frame = ${FRAME}
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  const list = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')].filter((el) => !el.disabled && el.tabIndex >= 0 && visible(el))
  const at = list.indexOf(frame)
  list[at - 1].focus()
})()`

/** 이름 칸의 글이 시작하는 가로 자리(앞 이름이 있으면 앞 이름, 폭 0으로 줄었으면 성)를 줄마다 재서 흩어진 정도를 본다 */
const NAME_START = `(() => {
  const cells = [...document.querySelectorAll('.ptable tbody tr.row .name-cell')]
  const starts = cells.map((cell) => {
    const head = cell.querySelector('.name-cell-head')
    const tail = cell.querySelector('.name-cell-tail')
    return (head && head.getBoundingClientRect().width >= 1 ? head : tail).getBoundingClientRect().left
  })
  const collapsed = cells.filter((cell) => { const head = cell.querySelector('.name-cell-head'); return !!head && head.getBoundingClientRect().width < 1 }).length
  const tailCut = cells.filter((cell) => { const tail = cell.querySelector('.name-cell-tail'); return tail.scrollWidth > tail.clientWidth + 0.5 }).length
  return { cells: cells.length, collapsed, tailCut, spread: Math.round((Math.max(...starts) - Math.min(...starts)) * 10) / 10, width: Math.round(cells[0].getBoundingClientRect().width) }
})()`

/** 처음 보는 상태로 연다: 이 PC에 기억한 취향(localStorage)이 앞 시나리오에서 남지 않게 비우고 다시 불러온다 */
/**
 * 스쿼드의 처음 보기는 선수 목록인데 이 묶음은 표를 보는 시나리오라, 보기 방식(view=)을 따로 주지 않은 주소에는 표 보기를 붙여 연다.
 * 보기 방식은 화면을 처음 읽을 때 한 번 정해지므로 영입 후보를 여는 주소에도 붙인다(나중에 스쿼드로 옮겨도 표다).
 */
const withTable = (url) => (/[?&]view=/.test(url) ? url : url.includes('?') ? url.replace('?', '?view=table&') : url.replace('#', '?view=table#'))
const FRESH = (url) => {
  const target = withTable(url)
  return [{ goto: target, fresh: true }, { eval: 'localStorage.clear()' }, { goto: target, fresh: true }]
}

const waitRows = (min = 3) => ({ wait: { until: `${ROW_COUNT} > ${min}`, timeout: 10_000 } })

export default {
  unit: 'T',
  scenarios: [
    {
      // 스쿼드(24명): Tab 한 번, ↓ 스무 번, Enter, Esc, Home·End·PageDown
      name: 'keys-squad-grid',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#squad'),
        waitRows(10),
        { assert: `${TAB_STOPS}.length === 1 && ${TAB_STOPS}[0] === ${FRAME}`, message: '표 구역의 Tab 멈춤은 표 틀 한 곳뿐이다(줄마다 멈추지 않는다)' },
        { assert: "document.querySelectorAll('.ptable tbody tr[tabindex]').length === 0", message: '줄에 tabindex가 없다' },
        { measure: { name: 'squad-tab-stops', eval: `${TAB_STOPS}.length` } },
        { eval: FOCUS_BEFORE_FRAME },
        { key: 'Tab' },
        { assert: `document.activeElement === ${FRAME}`, message: '표 앞의 마지막 조작 요소에서 Tab을 누르면 표 틀에 닿는다' },
        { assert: `${FRAME}.dataset.keys === 'on' && document.querySelectorAll('.ptable tbody tr.row.current').length === 1`, message: '키보드로 닿으면 지금 줄 한 줄에 링이 켜진다' },
        { assert: `${CURSOR_UID} === 1000 && ${CURSOR_VISIBLE}`, message: '처음 지금 줄은 맨 위 줄이고 보인다' },
        ...repeat(20, () => ({ key: 'ArrowDown' })),
        { assert: `${CURSOR_UID} === 1020`, message: '↓ 스무 번 뒤 지금 줄은 스물한 번째 줄이다' },
        { assert: CURSOR_VISIBLE, message: '↓ 스무 번 뒤 지금 줄이 붙은 머리글 아래, 가로 스크롤 막대 위에 온전히 보인다' },
        { shot: 'ring' },
        {
          assert: `(() => { const text = document.querySelector('.ui-sr').textContent; const name = ${CURSOR}.querySelector('.name-cell').textContent.trim(); return text.includes(name) && /\\d+점/.test(text) })()`,
          message: '숨은 알림 칸이 지금 줄의 이름과 점수를 읽는다'
        },
        { assert: `document.querySelector('.ui-sr').getAttribute('aria-live') === 'polite' && ${FRAME}.getAttribute('role') === 'group' && !!${FRAME}.getAttribute('aria-label')`, message: '알림 칸은 polite이고 표 틀은 이름 붙은 group이다(role="grid"는 쓰지 않는다)' },
        { key: 'Enter' },
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { assert: `${SELECTED_UID} === 1020 && ${DRAWER} !== null`, message: 'Enter로 지금 줄의 선수 정보 창이 열린다' },
        { assert: `document.activeElement === ${FRAME}`, message: '창이 열려도 초점은 표 틀에 남는다' },
        { key: 'Escape' },
        { assert: `${DRAWER} === null && Number.isNaN(${SELECTED_UID})`, message: 'Esc로 창이 닫힌다' },
        { assert: `document.activeElement === ${FRAME}`, message: 'Esc 뒤 초점이 표 틀에 있다' },
        { key: 'Home' },
        { assert: `${CURSOR_UID} === 1000 && ${FRAME}.scrollTop === 0`, message: 'Home은 맨 위 줄' },
        { key: 'End' },
        { assert: `${CURSOR_UID} === 1023 && ${CURSOR_VISIBLE}`, message: 'End는 맨 아래 줄이고 보인다' },
        { key: 'ArrowDown' },
        { assert: `${CURSOR_UID} === 1023`, message: '끝에서 ↓는 멈춘다(돌아서 처음으로 가지 않는다)' },
        { key: 'Home' },
        { key: 'PageDown' },
        { assert: `${CURSOR_UID} >= 1010 && ${CURSOR_UID} <= 1020 && ${CURSOR_VISIBLE}`, message: 'PageDown은 한 화면쯤 내려가고 보인다' },
        { key: 'PageUp' },
        { assert: `${CURSOR_UID} === 1000`, message: 'PageUp은 한 화면 올라간다' },
        { key: 'Space' },
        { assert: `${DRAWER} === null && ${CURSOR_UID} === 1000`, message: 'Space는 창을 열지도 지금 줄을 옮기지도 않는다(비워 둔다)' }
      ]
    },
    {
      // 영입 후보: Tab 멈춤 한 곳, 지금 줄 링과 등급 낭독, 줄을 눌러 열고 다시 눌러 닫기
      name: 'keys-targets-grid',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { assert: `${TAB_STOPS}.length === 1 && ${TAB_STOPS}[0] === ${FRAME}`, message: '영입 후보 표 구역의 Tab 멈춤도 표 틀 한 곳뿐이다' },
        { eval: FOCUS_BEFORE_FRAME },
        { key: 'Tab' },
        { assert: `document.activeElement === ${FRAME} && ${CURSOR_UID} === Number(document.querySelector('.ptable tbody tr.row').dataset.uid)`, message: '표 앞의 마지막 조작 요소에서 Tab을 누르면 표 틀에 닿고 첫 줄이 지금 줄이다' },
        {
          // 첫 줄의 점수와 등급은 쓰는 역할 체계에 따라 달라서 표의 그 칸에서 읽어 견준다(칸의 글은 '86고려' 꼴이다)
          assert: "(() => { const cell = document.querySelector('.ptable tbody tr.row td:nth-child(2)').textContent.trim(); const found = /^(\\d+)\\s*(.*)$/.exec(cell); const said = document.querySelector('.ui-sr').textContent; return found !== null && found[2] !== '' && said.includes(found[1] + '점') && said.includes(found[2]) })()",
          message: '숨은 알림 칸이 이름, 점수, 등급(첫 줄의 점수와 등급 낱말)을 읽는다'
        },
        { key: 'ArrowDown' },
        { key: 'ArrowDown' },
        { key: 'Enter' },
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { assert: `${SELECTED_UID} === 1112 && ${DRAWER} !== null`, message: '세 번째 줄에서 Enter를 누르면 그 선수의 창이 열린다' },
        { assert: `document.activeElement === ${FRAME}`, message: '창이 열려도 초점은 표 틀에 남는다' },
        { click: 'tr.row[data-uid="1112"] td.sticky-col' },
        { assert: `${DRAWER} === null`, message: '열린 줄을 다시 누르면 닫힌다' },
        { click: 'tr.row[data-uid="1100"] td.sticky-col' },
        { assert: `${SELECTED_UID} === 1100 && ${DRAWER} !== null`, message: '다른 줄을 누르면 그 줄이 열린다' },
        { shot: 'open' }
      ]
    },
    {
      // 게임에서 3분마다 값을 다시 받는 것을 5초마다로 흉내: 열린 선수, 보던 자리, 창이 그대로다(스쿼드)
      name: 'state-refresh-squad',
      viewport: '1304x800',
      steps: [
        ...FRESH('/?tick=5#squad'),
        waitRows(10),
        { eval: `${FRAME}.scrollTop = 200` },
        { wait: 300 },
        { click: 'tr.row[data-uid="1008"] td.sticky-col' },
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { measure: { name: 'squad-before-ticks', eval: `({ scrollTop: ${FRAME}.scrollTop, selected: ${SELECTED_UID} })` } },
        { wait: 12_000 },
        { measure: { name: 'squad-after-ticks', eval: `({ scrollTop: ${FRAME}.scrollTop, selected: ${SELECTED_UID} })` } },
        { assert: `${SELECTED_UID} === 1008 && ${DRAWER} !== null`, message: '12초(다시 받기 두 번 이상) 뒤에도 열린 선수와 창이 그대로다' },
        { assert: `Math.abs(${FRAME}.scrollTop - 200) < 1`, message: '12초 뒤에도 표가 보던 자리(scrollTop 200)에 그대로 있다' },
        { assert: "document.querySelector('.ptable tbody tr.row[data-uid=\"1008\"]') !== null", message: '보던 줄이 그대로 그려져 있다' }
      ]
    },
    {
      // 영입 후보도 3분마다 다시 받아도 열어 둔 선수의 창이 닫히지 않는다
      name: 'state-refresh-targets',
      viewport: '1304x800',
      steps: [
        ...FRESH('/?tick=5#targets'),
        waitRows(3),
        { click: 'tr.row[data-uid="1112"] td.sticky-col' },
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { wait: 12_000 },
        { assert: `${SELECTED_UID} === 1112 && ${DRAWER} !== null`, message: '12초(다시 받기 두 번 이상) 뒤에도 열린 선수의 창이 닫히지 않았다' },
        { assert: `${ROW_COUNT} >= 6`, message: '표가 그대로 그려져 있다' }
      ]
    },
    {
      // 스쿼드와 영입 후보를 오간 뒤 유형·조건·정렬·보던 줄·열린 선수가 같다
      name: 'state-screen-memory',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { click: { selector: '[aria-label="유형"] .chip', text: '전체' } },
        { wait: { until: `document.querySelector('[aria-label="유형"] .chip[aria-pressed="true"]')?.textContent.trim().startsWith('전체') && ${ROW_COUNT} >= 6`, timeout: 6000 } },
        { click: { selector: 'label.inline-field', text: '구단 모르는 선수도' } },
        { click: { selector: 'thead tr.heads th', text: '몸값' } },
        { wait: { until: "!!document.querySelector('thead tr.heads th[aria-sort]')", timeout: 3000 } },
        { measure: { name: 'targets-state', eval: `({ chip: [...document.querySelectorAll('[aria-label="유형"] .chip')].map((b) => b.textContent.trim().slice(0, 4) + ':' + b.getAttribute('aria-pressed')), sort: document.querySelector('thead tr.heads th[aria-sort]')?.textContent.trim() })` } },
        { click: 'tr.row[data-uid="1100"] td.sticky-col' },
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        // 스쿼드로: 포지션별 보기와 보던 줄
        { eval: "location.hash = '#squad'" },
        waitRows(10),
        { click: { selector: '[aria-label="포지션별 주요 능력치"] button', text: '수비' } },
        { wait: { until: "document.querySelector('[aria-label=\"포지션별 주요 능력치\"] button[aria-pressed=true]')?.textContent.includes('수비')", timeout: 3000 } },
        { click: { selector: '[aria-label="포지션별 주요 능력치"] button', text: '전체' } },
        { wait: { until: `${ROW_COUNT} > 10`, timeout: 3000 } },
        // 스쿼드의 정렬(나이)과 보던 줄: 화면에 다시 들어올 때 자료를 받기 전의 빈 열 목록으로 정렬을 풀면 표가 맨 위로 간다
        { click: { selector: 'thead tr.heads th', text: '나이' } },
        { wait: { until: "!!document.querySelector('thead tr.heads th[aria-sort]')", timeout: 3000 } },
        { eval: `${FRAME}.scrollTop = 250` },
        { wait: 300 },
        // 나이순이라 어느 선수가 어느 줄인지 정해 두지 않는다: 붙은 머리글 아래에 온전히 보이는 세 번째 줄을 누른다
        { eval: `(() => { const head = ${FRAME}.querySelector('thead').getBoundingClientRect(); const tr = [...${FRAME}.querySelectorAll('tbody tr.row')].filter((row) => row.getBoundingClientRect().top >= head.bottom + 0.5)[2]; window.__squadPick = Number(tr.dataset.uid); tr.querySelector('td.sticky-col').click() })()` },
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { measure: { name: 'squad-state', eval: `(window.__squadMem = { sort: document.querySelector('thead tr.heads th[aria-sort]')?.textContent.trim(), scrollTop: ${FRAME}.scrollTop, uid: window.__squadPick, order: [...document.querySelectorAll('.ptable tbody tr.row')].map((tr) => tr.dataset.uid).join(',') })` } },
        { assert: `window.__squadMem.sort === '나이' && window.__squadMem.scrollTop >= 150 && ${SELECTED_UID} === window.__squadPick`, message: '(준비) 스쿼드를 나이로 정렬하고 아래로 내려 한 선수의 창을 열었다' },
        // 영입 후보로 돌아온다
        { eval: "location.hash = '#targets'" },
        waitRows(3),
        { assert: "[...document.querySelectorAll('[aria-label=\"유형\"] .chip')].find((b) => b.textContent.includes('전체')).getAttribute('aria-pressed') === 'true'", message: '영입 후보로 돌아와도 고른 유형(전체)이 그대로다' },
        { assert: "[...document.querySelectorAll('label.inline-field')].find((l) => l.textContent.includes('구단 모르는 선수도')).querySelector('input').checked === true", message: '켠 조건(구단 모르는 선수도)이 그대로다' },
        { assert: "document.querySelector('thead tr.heads th[aria-sort]')?.textContent.includes('몸값')", message: '정렬(몸값)이 그대로다' },
        { assert: `${SELECTED_UID} === 1100 && ${DRAWER} !== null`, message: '열어 둔 선수의 창이 그대로다' },
        // 스쿼드로 다시
        { eval: "location.hash = '#squad'" },
        waitRows(10),
        { wait: 500 },
        { assert: "document.querySelector('thead tr.heads th[aria-sort]')?.textContent.trim() === window.__squadMem.sort", message: '스쿼드로 돌아와도 정렬(나이)이 그대로다' },
        { assert: `Math.abs(${FRAME}.scrollTop - window.__squadMem.scrollTop) < 1`, message: '스쿼드로 돌아와도 보던 자리(scrollTop)가 그대로다' },
        { assert: `[...document.querySelectorAll('.ptable tbody tr.row')].map((tr) => tr.dataset.uid).join(',') === window.__squadMem.order`, message: '스쿼드로 돌아와도 줄 순서(나이 정렬)가 그대로다' },
        { assert: `${SELECTED_UID} === window.__squadMem.uid && ${DRAWER} !== null`, message: '스쿼드로 돌아와도 열어 둔 선수의 창이 그대로다' },
        { assert: "document.querySelector('[aria-label=\"포지션별 주요 능력치\"] button[aria-pressed=true]')?.textContent.includes('전체')", message: '포지션별 보기가 그대로다' },
        { eval: 'localStorage.clear()' }
      ]
    },
    {
      // 보강할 자리 역할의 주요 능력치(패스)로 줄 세운 정렬도 화면을 오간 뒤 그대로다:
      // 화면에 다시 들어올 때 자리가 정해지기 전의 임시 열 목록으로 정렬을 풀면 능력치 정렬이 사라지고 표가 맨 위로 간다
      name: 'state-memory-role-sort',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { click: { selector: '[aria-label="열 보기"] button', text: '능력치' } },
        { wait: { until: "[...document.querySelectorAll('thead tr.heads th')].some((th) => th.textContent.trim() === '태클')", timeout: 4000 } },
        { click: { selector: 'thead tr.heads th', text: '태클' } },
        { wait: { until: "document.querySelector('thead tr.heads th[aria-sort]')?.textContent.trim() === '태클'", timeout: 3000 } },
        { wait: 300 },
        { measure: { name: 'targets-role-sort', eval: `(window.__targetsMem = { sort: document.querySelector('thead tr.heads th[aria-sort]')?.textContent.trim(), order: [...document.querySelectorAll('.ptable tbody tr.row')].map((tr) => tr.dataset.uid).join(',') })` } },
        { eval: "location.hash = '#squad'" },
        waitRows(10),
        { eval: "location.hash = '#targets'" },
        waitRows(3),
        { wait: 600 },
        { assert: "document.querySelector('thead tr.heads th[aria-sort]')?.textContent.trim() === '태클'", message: '영입 후보로 돌아와도 자리 역할의 능력치(패스)로 한 정렬이 그대로다' },
        { assert: `[...document.querySelectorAll('.ptable tbody tr.row')].map((tr) => tr.dataset.uid).join(',') === window.__targetsMem.order`, message: '영입 후보로 돌아와도 줄 순서(패스 정렬)가 그대로다' },
        { eval: 'localStorage.clear()' }
      ]
    },
    {
      // 정렬이나 조건을 바꿨을 때만 맨 위로 간다
      name: 'state-reset-on-sort',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#squad'),
        waitRows(10),
        { eval: `${FRAME}.scrollTop = 250` },
        { wait: 300 },
        { assert: `Math.abs(${FRAME}.scrollTop - 250) < 1`, message: '표를 250px 내렸다' },
        { click: { selector: 'thead tr.heads th', text: '나이' } },
        { wait: { until: `${FRAME}.scrollTop === 0`, timeout: 3000 } },
        { assert: `${FRAME}.scrollTop === 0`, message: '정렬을 바꾸면 맨 위로 간다' }
      ]
    },
    {
      // 고정 칸: 이름과 점수 두 칸(좁으면 이름만), 마지막 고정 칸 오른쪽에만 진한 선, 표 머리에 title 없음
      name: 'layout-pinned-columns',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { measure: { name: 'targets-1304-closed', eval: `({ stickyCols: ${STICKY_COLS}, fit: ${ROW_FIT} })` } },
        { assert: `${STICKY_COLS} === 2`, message: '영입 후보 1304×800(창 닫힘)에서 600px 민 뒤에도 고정 칸이 둘(이름, 점수)이다' },
        {
          assert: `(() => {
            const heads = [...document.querySelectorAll('thead tr.heads th')]
            const ends = heads.filter((th) => parseFloat(getComputedStyle(th).borderRightWidth) >= 1 && th.classList.contains('sticky-end'))
            const stickyHeads = heads.filter((th) => th.classList.contains('sticky-col'))
            return ends.length === 1 && stickyHeads.length === 2 && ends[0] === stickyHeads[1] && parseFloat(getComputedStyle(stickyHeads[0]).borderRightWidth) === 0
          })()`,
          message: '진한 선은 마지막 고정 칸(점수) 오른쪽에만 있다'
        },
        { assert: "document.querySelectorAll('.ptable [title]').length === 0", message: '표 안에 title 속성(기본 풍선)이 하나도 없다(머리 칸은 data-tip)' },
        { assert: "document.querySelectorAll('thead tr.heads th[data-tip]').length === document.querySelectorAll('thead tr.heads th').length", message: '모든 머리 칸이 data-tip 풍선을 가진다' },
        { shot: 'closed' },
        ...FRESH('/?pick=1028#targets'),
        waitRows(3),
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { measure: { name: 'targets-1304-open', eval: `({ stickyCols: ${STICKY_COLS}, fit: ${ROW_FIT}, width: ${FRAME}.clientWidth })` } },
        { assert: `${STICKY_COLS} === 2`, message: '영입 후보 1304×800에서 창이 붙어도(표 약 844px) 고정 칸이 둘이다' },
        { shot: 'open' },
        ...FRESH('/?pick=1000#squad'),
        waitRows(10),
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { measure: { name: 'squad-1304-open', eval: `({ stickyCols: ${STICKY_COLS}, fit: ${ROW_FIT}, width: ${FRAME}.clientWidth })` } },
        // 위쪽 메뉴로 바뀐 뒤에는 창이 붙어도 표가 넓어(약 832px) 이름 200 + 점수 150이 표 폭의 45% 안에 든다
        { assert: `${STICKY_COLS} === 2`, message: '스쿼드 1304×800에서 창이 붙어도(표 약 832px) 고정 칸이 둘이다' },
        ...FRESH('/#squad'),
        waitRows(10),
        { measure: { name: 'squad-1304-closed', eval: `({ stickyCols: ${STICKY_COLS}, fit: ${ROW_FIT}, width: ${FRAME}.clientWidth })` } },
        { assert: `${STICKY_COLS} === 2`, message: '스쿼드 1304×800(창 닫힘)에서 고정 칸이 둘이다' },
        { shot: 'squad-closed' },
        // 표가 좁으면(창 640px, 표 약 628px) 이름 150 + 점수 150도 45%를 넘어 점수 칸이 풀리고 이름만 고정이다
        { viewport: '640x800' },
        { wait: 500 },
        { measure: { name: 'squad-640', eval: `({ stickyCols: ${STICKY_COLS}, width: ${FRAME}.clientWidth })` } },
        { assert: `${STICKY_COLS} === 1`, message: '스쿼드 640×800에서는 점수 칸이 풀리고 이름만 고정이다' },
        { viewport: '1304x800' },
        { wait: 300 }
      ]
    },
    {
      name: 'layout-pinned-960',
      viewport: '960x700',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { measure: { name: 'targets-960', eval: `({ stickyCols: ${STICKY_COLS}, fit: ${ROW_FIT}, width: ${FRAME}.clientWidth })` } },
        { assert: `${STICKY_COLS} === 2`, message: '영입 후보 960×700에서 고정 칸이 둘이다' },
        { eval: `${FRAME}.scrollLeft = 600` },
        { wait: 200 },
        { shot: 'scrolled-right' }
      ]
    },
    {
      // 점수 칸: 폭, 굵기 800, 숫자가 한 줄로 섬, 태그 대비, 어림 값의 점선 밑줄
      name: 'layout-score-cell',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { measure: { name: 'targets-score-width', eval: `Math.round(${FRAME}.querySelector('thead tr.heads th.score-col').getBoundingClientRect().width)` } },
        { assert: `${FRAME}.querySelector('thead tr.heads th.score-col').getBoundingClientRect().width <= 110`, message: '영입 후보의 점수 칸 폭이 110px 이하다' },
        { assert: "[...document.querySelectorAll('.score-cell-value')].every((el) => getComputedStyle(el).fontWeight === '800')", message: '점수 칸 숫자의 굵기가 모두 800이다' },
        {
          assert: `(() => {
            const values = [...document.querySelectorAll('.ptable tbody tr.row .score-cell-value')].map((el) => Math.round(el.getBoundingClientRect().right * 10) / 10)
            return values.length >= 5 && values.every((x) => Math.abs(x - values[0]) < 0.6)
          })()`,
          message: '숫자의 오른쪽 끝이 한 줄로 선다(태그 길이가 달라도)'
        },
        {
          assert: `(() => {
            const cells = [...document.querySelectorAll('.ptable tbody tr.row td.score-col')]
            return cells.length >= 5 && cells.every((td) => {
              const box = td.getBoundingClientRect()
              const tag = td.querySelector('.ui-tag').getBoundingClientRect()
              const value = td.querySelector('.score-cell-value').getBoundingClientRect()
              const inner = td.querySelector('.score-cell')
              return tag.right <= box.right - 4 && value.left >= box.left + 4 && inner.scrollWidth <= inner.clientWidth + 0.5
            })
          })()`,
          message: '점수 칸의 숫자와 태그가 칸 안에 다 들어가고(양쪽 여백 4px 이상) 잘리지 않는다'
        },
        { assert: "!!document.querySelector('.score-cell .ui-tag-gold') && [...document.querySelectorAll('.score-cell .ui-tag')].length >= 5", message: '등급은 태그이고 강력 추천만 노랑이다' },
        { assert: "!document.querySelector('.reco-bar') && !document.querySelector('.score-cell i')", message: '표의 점수 칸에 막대가 없다' },
        { shot: 'score' },
        ...FRESH('/#squad'),
        waitRows(10),
        { measure: { name: 'squad-score-width', eval: `Math.round(${FRAME}.querySelector('thead tr.heads th.score-col').getBoundingClientRect().width)` } },
        { assert: `Math.round(${FRAME}.querySelector('thead tr.heads th.score-col').getBoundingClientRect().width) === 150`, message: '스쿼드의 점수 칸 폭은 150px이다' },
        { assert: "![...document.querySelectorAll('thead tr.heads th')].some((th) => th.textContent.trim() === '최적 역할')", message: "스쿼드 표에 '최적 역할' 열이 없다" },
        { assert: "[...document.querySelectorAll('.ptable tbody tr.row .score-cell-word')].length >= 10 && [...document.querySelectorAll('.ptable tbody tr.row .score-cell-word')].every((el) => el.textContent.trim().length > 0)", message: '점수 칸에 역할 이름이 적힌다' },
        { assert: "!document.querySelector('.ptable').textContent.includes('~')", message: '표의 적합도 앞에 물결표가 없다' },
        {
          assert: `(() => {
            const values = [...document.querySelectorAll('.ptable tbody tr.row .score-cell-value')].map((el) => Math.round(el.getBoundingClientRect().right * 10) / 10)
            return values.length >= 10 && values.every((x) => Math.abs(x - values[0]) < 0.6)
          })()`,
          message: '스쿼드에서도 숫자의 오른쪽 끝이 한 줄로 선다(역할 이름 길이가 달라도)'
        },
        { shot: 'squad-score' },
        // 미리보기의 스쿼드에는 범위로 나온 능력치가 없어 어림한 적합도가 없다: 어림 값의 모양만 한 칸에 달아 점선 밑줄이 그어지는지 본다
        { eval: "document.querySelector('.ptable tbody tr.row .score-cell-value').classList.add('score-cell-estimate')" },
        { assert: "(() => { const style = getComputedStyle(document.querySelector('.score-cell-estimate')); return style.textDecorationLine.includes('underline') && style.textDecorationStyle === 'dotted' })()", message: '어림한 값(estimate)은 숫자에 점선 밑줄이 그어진다(물결표 대신)' },
        { shot: 'squad-score-estimate' }
      ]
    },
    {
      // 대비 4.5 이상(태그 글자 포함): ui-audit.js를 화면 안에서 그대로 돌려 본다
      name: 'layout-contrast-and-font',
      viewport: '1304x800',
      steps: [
        ...FRESH('/?pick=1028#targets'),
        waitRows(3),
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { assert: RUN_AUDIT, message: '재는 식을 돌렸다' },
        { assert: 'window.__audit.contrastFails === 0', message: '영입 후보(창 열림): 글자 대비 4.5 미만이 0이다(점수 칸 태그 글자 포함)' },
        { assert: 'window.__audit.minFontPx >= 12.5', message: '영입 후보: 가장 작은 글자가 12.5px 이상이다' },
        { assert: 'window.__audit.weights.offLadder.length === 0', message: '영입 후보: 굵기가 400·600·700·800 밖인 글자가 없다' },
        { assert: 'window.__audit.smallDimText === 0', message: '영입 후보: 12.5px 이하의 흐린 글자(--text-3)가 없다' },
        { assert: 'window.__audit.overflowX === 0', message: '영입 후보: 문서의 가로 넘침이 없다' },
        { measure: { name: 'targets-audit', eval: '({ contrastFails: window.__audit.contrastFails, contrastMin: window.__audit.contrastMin, minFontPx: window.__audit.minFontPx, tableRows: window.__audit.tableRows, tableRowCapacity: window.__audit.tableRowCapacity, stickyCols: window.__audit.stickyCols, tabStops: window.__audit.tabStops, titleCount: window.__audit.titleCount, heavy: window.__audit.weights.heavyCount })' } },
        ...FRESH('/#squad'),
        waitRows(10),
        { assert: RUN_AUDIT, message: '재는 식을 돌렸다' },
        { assert: 'window.__audit.contrastFails === 0', message: '스쿼드: 글자 대비 4.5 미만이 0이다' },
        { assert: 'window.__audit.minFontPx >= 12.5', message: '스쿼드: 가장 작은 글자가 12.5px 이상이다' },
        { assert: 'window.__audit.weights.offLadder.length === 0', message: '스쿼드: 굵기가 400·600·700·800 밖인 글자가 없다' },
        { assert: 'window.__audit.smallDimText === 0', message: '스쿼드: 12.5px 이하의 흐린 글자(--text-3)가 없다' },
        { assert: 'window.__audit.overflowX === 0', message: '스쿼드: 문서의 가로 넘침이 없다' },
        { measure: { name: 'squad-audit', eval: '({ contrastFails: window.__audit.contrastFails, contrastMin: window.__audit.contrastMin, minFontPx: window.__audit.minFontPx, tableRows: window.__audit.tableRows, tableRowCapacity: window.__audit.tableRowCapacity, stickyCols: window.__audit.stickyCols, tabStops: window.__audit.tabStops, titleCount: window.__audit.titleCount, heavy: window.__audit.weights.heavyCount })' } }
      ]
    },
    {
      // 12줄·6줄의 문(보통 배율, 촘촘하게): 표 위의 도구를 건드리지 않았으니 바탕보다 줄지 않는다(1304: 들어가는 줄 12, 960: 7)
      name: 'layout-row-capacity',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { measure: { name: 'targets-1304', eval: ROW_FIT } },
        { assert: `${ROW_FIT}.capacity >= 12`, message: '영입 후보 1304×800에서 표에 12줄이 들어간다(바탕 12)' },
        { viewport: '960x700' },
        { wait: 400 },
        { measure: { name: 'targets-960', eval: ROW_FIT } },
        { assert: `${ROW_FIT}.capacity >= 7`, message: '영입 후보 960×700에서 표에 7줄이 들어간다(바탕 7)' },
        { assert: `${ROW_FIT}.shown >= 6`, message: '960×700에서 보이는 줄이 6줄 이상이다' }
      ]
    },
    {
      // 이름 칸: 넘치면 성(마지막 낱말)을 다 보이고 앞쪽을 줄인다. 줄어든 이름만 마우스를 올리면 온 이름이 풍선으로 뜬다
      name: 'names-cut',
      viewport: '1304x800',
      steps: [
        ...FRESH('/?pick=1028#targets'),
        waitRows(3),
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        {
          assert: `(() => {
            const cell = document.querySelector('tr.row[data-uid="1148"] .name-cell')
            const head = cell.querySelector('.name-cell-head')
            const tail = cell.querySelector('.name-cell-tail')
            return !!head && head.scrollWidth > head.clientWidth && tail.scrollWidth <= tail.clientWidth && tail.textContent === '사우다드'
          })()`,
          message: "긴 이름('오스발도 켈리마르 벤투리노 사우다드')은 앞쪽을 줄이고 성('사우다드')을 다 보인다"
        },
        { assert: "document.querySelector('tr.row[data-uid=\"1064\"] .name-cell').getAttribute('data-tip') === null", message: '줄지 않은 이름에는 풍선이 없다' },
        { hover: 'tr.row[data-uid="1148"] .name-cell' },
        { wait: 700 },
        { assert: `${BUBBLE_OPEN} !== null && ${BUBBLE_OPEN}.textContent === '오스발도 켈리마르 벤투리노 사우다드'`, message: '줄어든 이름에 마우스를 올리면 온 이름이 풍선으로 뜬다' },
        { shot: 'name-tip' },
        // 이름 칸이 150px일 때(좁은 창 640px: 이름 200 + 점수가 표 폭의 45%를 넘는다. 위쪽 메뉴로 바뀐 뒤 1304px에서는 창이 붙어도 200px이다):
        // 성 하나가 칸보다 길어 앞 이름이 폭 0까지 줄어도 그 줄의 글이 다른 줄과 같은 왼쪽 끝에서 시작한다(띄움이 남아 밀리지 않는다)
        { viewport: '640x800' },
        ...FRESH('/#targets'),
        waitRows(3),
        { wait: 400 },
        { measure: { name: 'name-cell-150', eval: NAME_START } },
        { assert: `Math.round(document.querySelector('.table-scroll thead tr.heads th').getBoundingClientRect().width) === 150 && ${NAME_START}.cells >= 5 && ${NAME_START}.collapsed >= 1`, message: '(준비) 640×800에서 이름 칸이 150px이고 앞 이름이 폭 0으로 줄어든 줄이 있다' },
        { assert: `${NAME_START}.spread < 0.6`, message: '앞 이름이 사라진 줄도 글이 다른 줄과 같은 왼쪽 끝에서 시작한다(150px)' },
        // 넓은 창에서 이름 칸이 200px일 때도 같다
        { viewport: '1304x800' },
        ...FRESH('/#targets'),
        waitRows(3),
        { measure: { name: 'name-cell-200', eval: NAME_START } },
        { assert: `${NAME_START}.spread < 0.6`, message: '이름 칸 200px에서도 글이 모두 같은 왼쪽 끝에서 시작한다' }
      ]
    },
    {
      // 장면 열쇠: ?view=, ?pick=번호, ?scene=scroll-right
      name: 'scenes',
      viewport: '1304x800',
      steps: [
        ...FRESH('/?view=depth#squad'),
        { wait: { until: "!!document.querySelector('.depth-player')", timeout: 8000 } },
        { assert: "document.querySelector('[aria-label=\"보기 방식\"] button[aria-pressed=true]').textContent.trim() === '뎁스 차트'", message: '?view=depth는 뎁스 차트로 연다' },
        { assert: "document.querySelectorAll('.depth-estimate').length === 0 || [...document.querySelectorAll('.depth-estimate')].every((el) => !el.textContent.includes('~'))", message: '뎁스 차트의 어림한 적합도는 점선 밑줄이고 물결표가 없다' },
        { assert: "!document.querySelector('.depth-score').textContent.includes('~')", message: '뎁스 차트 점수 앞에 물결표가 없다' },
        { shot: 'depth' },
        ...FRESH('/#tactics'),
        { wait: { until: "!!document.querySelector('.tb-slot')", timeout: 8000 } },
        { assert: "document.querySelector('[aria-label=\"보기 방식\"]') === null && document.querySelectorAll('.tb-slot').length === 11", message: '전술판은 위쪽 메뉴의 제 화면이다(#tactics, 자리 열하나)' },
        ...FRESH('/?view=tactics#squad'),
        { wait: { until: "document.querySelectorAll('.sl-row').length > 10", timeout: 10_000 } },
        { assert: "document.querySelector('[aria-label=\"보기 방식\"] button[aria-pressed=true]').textContent.trim() === '선수 목록'", message: '옛 장면 열쇠 ?view=tactics는 스쿼드의 처음 보기(선수 목록)로 연다(전술판 보기는 스쿼드에서 나갔다)' },
        ...FRESH('/?pick=1003#squad'),
        waitRows(10),
        { wait: { until: `${DRAWER} !== null`, timeout: 4000 } },
        { assert: `${SELECTED_UID} === 1003`, message: '?pick=1003은 그 선수의 창을 연 채로 연다' },
        { goto: '/?view=table&scene=scroll-right#targets', fresh: true },
        { eval: "localStorage.clear(); localStorage.setItem('fmb.targets.view', 'all')" },
        { goto: '/?view=table&scene=scroll-right#targets', fresh: true },
        waitRows(3),
        { wait: 300 },
        { assert: `${FRAME}.scrollLeft >= 599`, message: '?scene=scroll-right는 표를 오른쪽으로 600px 민 채로 연다' },
        {
          assert: `(() => {
            const frame = ${FRAME}
            const pinned = [...frame.querySelectorAll('thead tr.heads th.sticky-col')]
            return pinned.length === 2 && pinned.every((th) => Math.abs(th.getBoundingClientRect().left - (frame.getBoundingClientRect().left + (th.classList.contains('pin-score') ? parseFloat(getComputedStyle(frame.querySelector('.ptable')).getPropertyValue('--pin-name')) : 0))) < 0.6)
          })()`,
          message: '민 채로도 이름과 점수 두 고정 칸이 표 왼쪽에 붙어 있다'
        }
      ]
    },
    {
      // 빈 화면: 왜 비었는지 한 줄과 다음 할 일 단추 하나('세이브 고르기')
      name: 'empty-states',
      viewport: '1304x800',
      steps: [
        { goto: '/?empty#targets', fresh: true },
        { wait: { until: "!!document.querySelector('.ui-empty')", timeout: 8000 } },
        { assert: "document.querySelector('.ui-empty .btn').textContent.trim() === '세이브 고르기'", message: '영입 후보의 빈 화면 단추는 세이브 고르기다' },
        { assert: "!document.body.textContent.includes('홈으로 가기') && !document.body.textContent.includes('홈에서 세이브')", message: "'홈으로 가기', '홈에서 세이브 고르기'가 없다" },
        { shot: 'targets-empty' },
        { goto: '/?empty#squad', fresh: true },
        { wait: { until: "!!document.querySelector('.ui-empty')", timeout: 8000 } },
        { assert: "document.querySelector('.ui-empty .btn').textContent.trim() === '세이브 고르기'", message: '스쿼드의 빈 화면 단추도 세이브 고르기다' },
        { assert: "document.querySelector('.page-head h1').textContent.trim() === '스쿼드'", message: '머리는 PageHead(.page-head)다' },
        { shot: 'squad-empty' }
      ]
    },
    {
      // 표의 말: '알 수 없음'이 없고, 값이 원래 없는 칸은 '없음', 필드 선수의 골키퍼 능력치 칸은 비어 있다
      name: 'words-table',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { click: { selector: '[aria-label="유형"] .chip', text: '자유 계약' } },
        { wait: { until: "!!document.querySelector('.ptable tbody tr.row .cell-empty')", timeout: 6000 } },
        { assert: "!document.querySelector('.ptable').textContent.includes('알 수 없음')", message: "표에 '알 수 없음'이 없다" },
        { assert: "[...document.querySelectorAll('.ptable tbody tr.row .cell-empty')].some((el) => el.textContent.trim() === '없음')", message: "자유 계약 선수의 소속·주급은 '없음'이다" },
        { shot: 'free-agent' },
        // 스쿼드: 골키퍼 능력치 열을 켜면 필드 선수의 그 칸은 비어 있고, 골키퍼는 값이 있다
        ...FRESH('/#squad'),
        waitRows(10),
        { click: { selector: '[aria-label="열 보기"] button', text: '모든 열' } },
        { wait: { until: "document.querySelectorAll('tr.row[data-uid=\"1000\"] .attr-chip').length > document.querySelectorAll('tr.row[data-uid=\"1001\"] .attr-chip').length", timeout: 3000 } },
        { assert: "document.querySelectorAll('tr.row[data-uid=\"1000\"] .attr-chip').length > document.querySelectorAll('tr.row[data-uid=\"1001\"] .attr-chip').length", message: '골키퍼 선수의 골키퍼 능력치 칸에는 값이 있고, 필드 선수의 그 칸은 비어 있다' },
        { assert: "!document.querySelector('.ptable').textContent.includes('알 수 없음')", message: "스쿼드 표에도 '알 수 없음'이 없다" }
      ]
    },
    {
      // 조건에 맞는 선수가 없을 때: 걸러져서 빈 것은 중립색 한 줄과 다음 할 일 단추 하나
      name: 'empty-filtered',
      viewport: '1304x800',
      steps: [
        ...FRESH('/#targets'),
        waitRows(3),
        { click: 'input[aria-label="나이 상한"]' },
        { type: '15' },
        { wait: { until: "!!document.querySelector('.table-wrap .ui-empty-filtered')", timeout: 6000 } },
        { assert: "document.querySelector('.table-wrap .ui-empty-title').textContent.trim() === '조건에 맞는 선수가 없습니다'", message: '조건에 맞는 선수가 없으면 이유 한 줄을 보인다' },
        { assert: "document.querySelector('.table-wrap .ui-empty .btn').textContent.trim() === '유형을 전체로 바꾸기'", message: '다음 할 일 단추가 하나 있다' },
        { shot: 'targets-filtered' },
        { click: '.table-wrap .ui-empty .btn' },
        { assert: "[...document.querySelectorAll('[aria-label=\"유형\"] .chip')].find((b) => b.textContent.includes('전체')).getAttribute('aria-pressed') === 'true'", message: '단추를 누르면 유형이 전체로 바뀐다' },
        ...FRESH('/#squad'),
        waitRows(10),
        { click: 'input[aria-label="선수 찾기"]' },
        { type: 'zzzz' },
        { wait: { until: "!!document.querySelector('.table-wrap .ui-empty-filtered')", timeout: 4000 } },
        { assert: "document.querySelector('.table-wrap .ui-empty .btn').textContent.trim() === '검색어 지우기'", message: '스쿼드의 검색 결과가 없으면 검색어 지우기 단추가 있다' },
        { click: '.table-wrap .ui-empty .btn' },
        { wait: { until: `${ROW_COUNT} > 10`, timeout: 4000 } },
        { assert: `${ROW_COUNT} > 10`, message: '검색어를 지우면 표가 돌아온다' }
      ]
    }
  ]
}
