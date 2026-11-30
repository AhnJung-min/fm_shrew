/*
  단위 U(FM26 역할 체계의 화면: 전술판의 국면 보기와 두 국면의 역할 고르기, 주 전술을 쓰는 화면들, 역할 가중치, 설정 이전 알림, 세이브 버전 확인,
  전술 묶음 줄과 전술 편집 화면, 전술 추천 창, 가중치 묶음 내보내기와 가져오기)의 시나리오.
  scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/U.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 fm26-로 시작하는 것은 단언이고, photo-로 시작하는 것은 증거 사진이다. 단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다.

  미리보기의 지어낸 자료를 쓴다(내 팀 24명). 장면 열쇠: ?catalog=fm26 또는 legacy14(쓰는 역할 목록), ?migrated(설정 이전 알림), ?brokensettings(깨진 설정 알림),
  ?oldsave(확인하지 않은 게임 버전의 세이브), ?theme=black.
  주의: 하네스는 한 번 켠 브라우저의 같은 프로필로 시나리오를 잇따라 돌리므로 시나리오마다 처음에 FRESH로 비우고 시작한다.
*/

import { readFileSync } from 'node:fs'
import { HAS_SCORE_BLOCK, SCORE_CENTERED } from '../scenario-checks.mjs'

/** 화면 안에서 재는 식(scripts/ui-audit.js)을 그대로 읽어 단언 안에서 돌린다 */
const AUDIT_SOURCE = readFileSync(new URL('../ui-audit.js', import.meta.url), 'utf8')
const RUN_AUDIT = `(() => { window.__fmbAuditOptions = { noFingerprint: true }; window.__audit = (0, eval)(${JSON.stringify(AUDIT_SOURCE)}); return true })()`

const THEMES = ['blue', 'black']
const url = (screen, ...queries) => {
  const query = queries.filter(Boolean).join('&')
  return `/${query ? '?' + query : ''}#${screen}`
}
const FM26 = 'catalog=fm26'
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
const FRESH = (target) => [{ goto: target, fresh: true }, { eval: 'localStorage.clear()' }, { goto: target, fresh: true }]

const BOARD_READY = { wait: { until: "document.querySelector('.tb-slot') !== null && document.querySelector('.sp') !== null", timeout: 8000 } }
const CANDS_READY = { wait: { until: "document.querySelector('.sp-cand') !== null", timeout: 8000 } }
const SELECTED = "document.querySelector('.tb-slot[aria-pressed=\"true\"]')"
/** 경기장의 자리마다 { 자리 이름: [첫 줄(역할), 적합도] } */
const CHIPS = "Object.fromEntries([...document.querySelectorAll('.tb-slot')].map((el) => [el.dataset.label, [el.querySelector('.tb-pos').textContent.trim(), el.querySelector('.tb-fit-num')?.textContent.trim() ?? '']]))"
/** 국면 단추(공 소유 시, 공 미소유 시) */
const VIEW_BUTTONS = "[...document.querySelectorAll('.page-head .segmented button')]"
/** 고르기 칸의 값을 바꾼다(React가 듣게 원래 setter로 쓰고 change를 보낸다) */
const SET_SELECT = (selectExpr, valueExpr) => `(() => {
  const select = ${selectExpr}
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${valueExpr})
  select.dispatchEvent(new Event('change', { bubbles: true }))
})()`
/** 옆 패널의 국면별 역할 고르기 칸(0 = 공 소유 시, 1 = 공 미소유 시) */
const PHASE_SELECT = (at) => `document.querySelectorAll('.sp-phase')[${at}].querySelector('select')`

/** 전술 편집 화면이 열렸다(칸 격자와 자리 열하나) */
const EDITOR_READY = { wait: { until: "document.querySelector('.te-grid') !== null && document.querySelectorAll('.te-slot').length === 11", timeout: 8000 } }
/** 편집 화면의 저장 단추 */
const SAVE_BUTTON = "document.querySelector('.te .sp-foot .btn.primary')"
/** 편집 화면에서 고른 자리의 역할 고르기 칸 */
const PICKED_ROLE = "document.querySelector('.te-card[aria-label=\"고른 자리\"] select')"

const keys = [
  {
    // FM26 역할: 경기장의 자리 상자가 역할 이름을 적고, 화면 머리에 국면 단추 둘이 있고, 경기장 위에 공 소유 시 비중이 적혀 있고, 옆 패널에 두 국면의 역할 고르기가 있다
    name: 'fm26-board-shape',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      CANDS_READY,
      { assert: "document.querySelectorAll('.tb-slot').length === 11", message: '자리가 열하나다' },
      { assert: `${VIEW_BUTTONS}.map((el) => el.textContent.trim()).join() === '공 소유 시,공 미소유 시'`, message: '국면 단추가 게임과 같은 말 둘이다' },
      { assert: `${VIEW_BUTTONS}[0].getAttribute('aria-pressed') === 'true'`, message: '처음에는 공 소유 시를 본다' },
      { assert: `Object.values(${CHIPS}).some(([role]) => role === '센터백') && Object.keys(${CHIPS}).includes('중앙 수비 1')`, message: '자리 상자의 첫 줄이 역할 이름이고 자리 이름은 따로 가진다' },
      { assert: "document.querySelector('.tb-caption').textContent.includes('공 소유 시 60 : 공 미소유 시 40') && document.querySelector('.tb-caption .ui-tag').textContent.trim() === '기본, 추정'", message: '경기장 위에 공 소유 시 비중과 기본값 표시가 있다' },
      { assert: "document.querySelectorAll('.sp-phase').length === 2 && [...document.querySelectorAll('.sp-phase-name')].map((el) => el.firstChild.textContent.trim()).join() === '공 소유 시,공 미소유 시'", message: '옆 패널에 두 국면의 역할 고르기가 있다' },
      { assert: `document.querySelector('.sp-big').textContent.trim() === ${SELECTED}.dataset.label`, message: '옆 패널의 머리가 고른 자리의 이름이다' },
      { assert: `${HAS_SCORE_BLOCK} && ${SCORE_CENTERED}`, message: '점수 색 칸의 숫자가 칸 한가운데에 있다' },
      { assert: 'document.documentElement.scrollHeight <= window.innerHeight + 1', message: '1304×800에서 화면이 스크롤하지 않는다' },
      {
        measure: {
          name: 'board',
          eval: "({ pitch: [Math.round(document.querySelector('.tb-pitch').getBoundingClientRect().width), Math.round(document.querySelector('.tb-pitch').getBoundingClientRect().height)], candidates: [...document.querySelectorAll('.sp-cand')].filter((el) => el.getBoundingClientRect().bottom <= document.querySelector('.sp-body').getBoundingClientRect().bottom + 1).length })"
        }
      }
    ]
  },
  {
    // 국면을 바꾸면 그 국면의 역할이 보이고, 숫자(적합도, 보강 필요도)는 그대로다. 고른 국면은 다시 열어도 남는다
    name: 'fm26-phase-switch',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { eval: `window.__ip = ${CHIPS}; window.__need = [...document.querySelectorAll('.tb-slot')].map((el) => el.getAttribute('data-need')).join()` },
      { click: { selector: '.page-head .segmented button', text: '공 미소유 시' } },
      { wait: { until: `${VIEW_BUTTONS}[1].getAttribute('aria-pressed') === 'true'` } },
      { eval: `window.__oop = ${CHIPS}` },
      { assert: "Object.keys(window.__ip).some((label) => window.__ip[label][0] !== window.__oop[label][0])", message: '국면을 바꾸면 역할 이름이 달라지는 자리가 있다(측면 공격은 인사이드 포워드와 윙어)' },
      { assert: "Object.keys(window.__ip).every((label) => window.__ip[label][1] === window.__oop[label][1])", message: '국면을 바꿔도 적합도 숫자는 같다' },
      { assert: "[...document.querySelectorAll('.tb-slot')].map((el) => el.getAttribute('data-need')).join() === window.__need", message: '국면을 바꿔도 보강 필요도 단계는 같다' },
      { assert: "document.querySelector('.tb-pitch').getAttribute('aria-label').includes('공 미소유 시')", message: '경기장의 낭독 이름이 보는 국면을 말한다' },
      // 다른 화면에 갔다 와도, 새로 열어도 그 국면이다
      { goto: url('tactics', FM26), fresh: true },
      BOARD_READY,
      { assert: `${VIEW_BUTTONS}[1].getAttribute('aria-pressed') === 'true'`, message: '고른 국면을 이 PC에 기억한다' }
    ]
  },
  {
    // 한 국면의 역할을 바꾸면 그 국면만 바뀐다. 바꾼 역할은 다른 화면에 갔다 와도 남는다
    name: 'fm26-role-change',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      // 역할을 둘 다 고를 수 있는 자리(중앙 수비 1)를 고른다
      { click: '.tb-slot[data-label="중앙 수비 1"]' },
      { wait: { until: "document.querySelector('.sp-big').textContent.trim() === '중앙 수비 1' && document.querySelectorAll('.sp-phase select').length === 2" } },
      { eval: `window.__before = [${PHASE_SELECT(0)}.value, ${PHASE_SELECT(1)}.value]; window.__other = [...${PHASE_SELECT(0)}.options].find((option) => option.value !== ${PHASE_SELECT(0)}.value); window.__otherName = window.__other.textContent.trim()` },
      { eval: SET_SELECT(PHASE_SELECT(0), 'window.__other.value') },
      { wait: { until: `${PHASE_SELECT(0)}.value === window.__other.value && document.querySelector('.tb-slot[data-label="중앙 수비 1"] .tb-pos').textContent.trim() === window.__otherName`, timeout: 5000 } },
      { assert: `${PHASE_SELECT(1)}.value === window.__before[1]`, message: '공 소유 시 역할을 바꿔도 공 미소유 시 역할은 그대로다' },
      { assert: "document.querySelector('.tb-slot[data-label=\"중앙 수비 2\"] .tb-pos').textContent.trim() === '센터백'", message: '다른 자리의 역할은 그대로다' },
      { assert: "document.querySelector('.tb-slot[data-label=\"중앙 수비 1\"]').getAttribute('aria-pressed') === 'true'", message: '역할을 바꿔도 그 자리가 골라진 채다' },
      { wait: { until: "document.querySelector('.tb-caption [role=\"status\"]') === null && document.querySelector('.tb').getAttribute('aria-busy') === 'false'", timeout: 5000 } },
      { assert: "document.querySelector('.tb .chat-caution') === null", message: '저장하지 못했다는 글이 없다' },
      // 다른 화면에 갔다 와도 남는다
      { click: '.nav-item[data-route="dashboard"]' },
      { wait: { until: "document.querySelector('.dash-top') !== null", timeout: 8000 } },
      { click: '.nav-item[data-route="tactics"]' },
      BOARD_READY,
      { assert: "document.querySelector('.tb-slot[data-label=\"중앙 수비 1\"] .tb-pos').textContent.trim() === window.__otherName", message: '바꾼 역할이 다른 화면에 갔다 와도 남는다' },
      // 공 미소유 시 역할도 따로 바꿀 수 있다
      { click: '.tb-slot[data-label="중앙 수비 1"]' },
      { wait: { until: "document.querySelectorAll('.sp-phase select').length === 2" } },
      { eval: `window.__off = [...${PHASE_SELECT(1)}.options].find((option) => option.value !== ${PHASE_SELECT(1)}.value); true` },
      { eval: SET_SELECT(PHASE_SELECT(1), 'window.__off.value') },
      { wait: { until: `${PHASE_SELECT(1)}.value === window.__off.value`, timeout: 5000 } },
      { assert: `${PHASE_SELECT(0)}.value === window.__other.value`, message: '공 미소유 시 역할을 바꿔도 공 소유 시 역할은 그대로다' }
    ]
  },
  {
    // 포메이션 바꾸기: 고친 전술이면 먼저 묻고, 취소하면 그대로이고, 바꾸면 새 포메이션의 기본으로 놓인다
    name: 'fm26-formation-confirm',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      // 고치지 않은 전술은 묻지 않고 바뀐다
      { eval: SET_SELECT("document.querySelector('select[aria-label=\"포메이션\"]')", "'4-3-3'") },
      { wait: { until: "document.querySelector('select[aria-label=\"포메이션\"]').value === '4-3-3' && document.querySelectorAll('.tb-slot').length === 11", timeout: 5000 } },
      { assert: "document.querySelector('dialog[open]') === null", message: '고치지 않은 전술은 묻지 않고 포메이션을 바꾼다' },
      // 역할을 하나 바꾼 뒤에는 묻는다
      { click: '.tb-slot[data-label="중앙 수비 1"]' },
      { wait: { until: "document.querySelectorAll('.sp-phase select').length === 2" } },
      { eval: `window.__other = [...${PHASE_SELECT(0)}.options].find((option) => option.value !== ${PHASE_SELECT(0)}.value); true` },
      { eval: SET_SELECT(PHASE_SELECT(0), 'window.__other.value') },
      { wait: { until: `${PHASE_SELECT(0)}.value === window.__other.value`, timeout: 5000 } },
      { eval: SET_SELECT("document.querySelector('select[aria-label=\"포메이션\"]')", "'4-4-2'") },
      { wait: { until: "document.querySelector('dialog[open]') !== null", timeout: 4000 } },
      { assert: "document.querySelector('dialog[open]').textContent.includes('포메이션을 바꿀까요?')", message: '고친 전술의 포메이션을 바꾸려 하면 확인창이 뜬다' },
      { click: { selector: 'dialog[open] .btn', text: '취소' } },
      { wait: { until: "document.querySelector('dialog[open]') === null" } },
      { assert: "document.querySelector('select[aria-label=\"포메이션\"]').value === '4-3-3'", message: '취소하면 포메이션이 그대로다' },
      { eval: SET_SELECT("document.querySelector('select[aria-label=\"포메이션\"]')", "'4-4-2'") },
      { wait: { until: "document.querySelector('dialog[open]') !== null", timeout: 4000 } },
      { click: { selector: 'dialog[open] .btn', text: '포메이션 바꾸기' } },
      { wait: { until: "document.querySelector('select[aria-label=\"포메이션\"]').value === '4-4-2' && document.querySelectorAll('.tb-slot').length === 11", timeout: 5000 } },
      { assert: "document.querySelectorAll('.tb-slot[aria-pressed=\"true\"]').length === 1", message: '포메이션이 바뀐 뒤에도 자리 하나가 골라져 있다' }
    ]
  },
  {
    // 같은 선수의 적합도가 전술판, 뎁스 차트, 영입 후보의 기준 주전에서 같다. 스쿼드와 영입 후보가 주 전술을 따른다
    name: 'fm26-same-numbers',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { eval: "sessionStorage.setItem('fmbBoard', JSON.stringify(Object.fromEntries([...document.querySelectorAll('.tb-slot')].map((el) => [el.querySelector('.tb-name').textContent.trim(), el.querySelector('.tb-fit-num')?.textContent.trim()])))); true" },
      { goto: url('squad', FM26, 'view=depth'), fresh: true },
      { wait: { until: "document.querySelectorAll('.depth-slot').length === 11", timeout: 8000 } },
      {
        assert: "(() => { const board = JSON.parse(sessionStorage.getItem('fmbBoard')); return Object.keys(board).length >= 10 && [...document.querySelectorAll('.depth-slot')].every((slot) => { const starter = slot.querySelector('.depth-player.starter'); return !starter || board[starter.querySelector('.depth-name').textContent.trim()] === starter.querySelector('.depth-score').textContent.trim() }) })()",
        message: '뎁스 차트의 주전과 적합도가 전술판과 같다'
      },
      { assert: "[...document.querySelectorAll('.depth-roles')].length === 11 && [...document.querySelectorAll('.depth-roles')].every((el) => el.children.length === 2)", message: '뎁스 차트의 자리마다 두 국면의 역할이 두 줄로 적혀 있다' },
      { assert: "document.querySelector('.depth-slot select') === null", message: 'FM26 역할에서는 뎁스 차트에 역할 고르기 칸이 없다(전술판에서 바꾼다)' },
      // 영입 후보: 가장 급한 자리의 기준 주전이 전술판의 그 선수와 같은 적합도다
      { goto: url('targets', FM26), fresh: true },
      { wait: { until: "document.querySelector('.tg-row') !== null && document.querySelector('.tg-head-line') !== null", timeout: 8000 } },
      {
        assert: "(() => { const board = JSON.parse(sessionStorage.getItem('fmbBoard')); const line = document.querySelector('.tg-head-line').textContent; const found = /주전 (.+?)\\(적합도 (\\d+)\\)/.exec(line); return found !== null && board[found[1]] === found[2] })()",
        message: '영입 후보의 기준 주전과 적합도가 전술판과 같다'
      },
      { assert: "document.querySelector('.tg-slot[aria-pressed=\"true\"]') !== null", message: '영입 후보가 주 전술의 가장 급한 자리를 골라 둔다' }
    ]
  },
  {
    // 영입 후보: 역할로 직접 찾기의 목록이 FM26의 공 소유 시 역할을 포지션 묶음으로 보이고, 고르면 후보가 나온다
    name: 'fm26-targets-role',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets', FM26, 'view=table')),
      { wait: { until: "document.querySelectorAll('.table-wrap [role=\"row\"], .table-wrap tr').length > 1", timeout: 8000 } },
      // 표 보기의 자리 고르기에서 '직접 고르기'로 바꾼다
      { goto: url('targets', FM26), fresh: true },
      { wait: { until: "document.querySelector('.tg-row') !== null", timeout: 8000 } },
      { click: { selector: '.tg-side .text-btn, .tg-slots .text-btn, .tg-more-slots', text: '다른 자리' } },
      { wait: { until: "document.querySelector('.tg-role select') !== null", timeout: 4000 } },
      { assert: "[...document.querySelectorAll('.tg-role optgroup')].map((el) => el.label).join() === '골키퍼,수비,미드필더,공격'", message: '역할 목록이 포지션 묶음 넷으로 나뉜다' },
      { assert: "[...document.querySelectorAll('.tg-role option')].some((el) => el.textContent.trim() === '인사이드 포워드') && ![...document.querySelectorAll('.tg-role option')].some((el) => el.textContent.trim() === '스토핑 센터백')", message: '공 소유 시 역할만 든다' },
      { eval: SET_SELECT("document.querySelector('.tg-role select')", "[...document.querySelectorAll('.tg-role option')].find((el) => el.textContent.trim() === '인사이드 포워드').value") },
      { wait: { until: "document.querySelector('.tg-head-big') !== null && document.querySelector('.tg-head-big').textContent.includes('인사이드 포워드')", timeout: 6000 } },
      { assert: "document.querySelector('.tg-row') !== null || document.querySelector('.tg-best') !== null", message: '역할만 골라도 후보가 나온다' },
      { assert: "!document.body.textContent.includes('알 수 없는 역할')", message: '알 수 없는 역할이라는 글이 없다' }
    ]
  },
  {
    // 역할 가중치: 국면을 고르고, 값이 어디서 왔는지(게임, 앱) 표지가 있고, 고치면 '(바꿈)'과 되돌리기가 켜진다
    name: 'fm26-weights',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('settings', FM26)),
      { wait: { until: "document.querySelector('#set-weights .weights') !== null", timeout: 6000 } },
      { eval: "document.querySelector('#set-weights').scrollIntoView()" },
      { assert: "[...document.querySelectorAll('#set-weights .segmented button')].map((el) => el.textContent.trim()).join() === '공 소유 시 역할,공 미소유 시 역할'", message: '역할의 국면을 고르는 단추가 있다' },
      { assert: "[...document.querySelectorAll('#set-weights select[aria-label=\"역할\"] optgroup')].length === 4", message: '역할 목록이 포지션 묶음으로 나뉜다' },
      { assert: "[...document.querySelectorAll('#set-weights .weights .ui-tag')].some((el) => el.textContent.trim() === '게임')", message: "게임이 표시한 능력치에 '게임' 표지가 있다" },
      { eval: "window.__role = document.querySelector('#set-weights select[aria-label=\"역할\"]').value" },
      { click: { selector: '#set-weights .segmented button', text: '공 미소유 시 역할' } },
      { wait: { until: "document.querySelector('#set-weights select[aria-label=\"역할\"]').value !== window.__role", timeout: 3000 } },
      { assert: "document.querySelector('#set-weights select[aria-label=\"역할\"]').value.startsWith('oop.')", message: '국면을 바꾸면 그 국면의 역할 목록으로 바뀐다' },
      // 한 칸을 고치면 '(바꿈)'이 붙고 되돌리기가 켜진다
      { assert: "document.querySelector('#set-weights .btn').disabled === true", message: '고친 값이 없으면 되돌리기 단추가 꺼져 있다' },
      {
        eval: `(() => {
          const input = document.querySelector('#set-weights .weights label.on input')
          window.__was = input.value
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, input.value === '5' ? '1' : '5')
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })()`
      },
      { wait: { until: "document.querySelector('#set-weights .weights label.changed') !== null", timeout: 3000 } },
      { assert: "document.querySelector('#set-weights .weights label.changed').getAttribute('data-tip').includes('원래 값은 ' + window.__was)", message: '고친 칸의 풍선이 원래 값을 말한다' },
      { assert: "document.querySelector('#set-weights .btn').disabled === false", message: '고친 값이 있으면 되돌리기 단추가 켜진다' },
      { click: { selector: '#set-weights .btn', text: '기본값으로 되돌리기' } },
      { wait: { until: "document.querySelector('#set-weights .weights label.changed') === null", timeout: 3000 } }
    ]
  },
  {
    // 설정 이전 알림: 한 번 뜨고, '확인했습니다'를 누르면 닫히고 다른 화면에서도 다시 뜨지 않는다. Esc는 이번에만 닫는다
    name: 'fm26-migration-notice',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('dashboard', FM26, 'migrated')),
      { wait: { until: "document.querySelector('dialog.migration-notice[open], dialog[open] .migration-notes') !== null", timeout: 6000 } },
      { assert: "document.querySelector('dialog[open]').textContent.includes('설정을 FM26 역할에 맞춰 옮겼습니다')", message: '설정을 옮겼다는 알림이 뜬다' },
      { assert: "document.querySelectorAll('dialog[open] .migration-notes li').length >= 3", message: '옮기면서 달라진 것이 목록으로 적혀 있다' },
      { assert: "!document.querySelector('dialog[open] .migration-notes').textContent.includes('·')", message: '알림 글에 가운뎃점이 없다' },
      { click: { selector: 'dialog[open] .btn', text: '확인했습니다' } },
      { wait: { until: "document.querySelector('dialog[open]') === null", timeout: 4000 } },
      { click: '.nav-item[data-route="squad"]' },
      { wait: 400 },
      { click: '.nav-item[data-route="dashboard"]' },
      { wait: 400 },
      { assert: "document.querySelector('dialog[open]') === null", message: '확인한 뒤에는 다시 뜨지 않는다' },
      // 깨진 설정 알림도 같은 창으로 알린다
      { goto: url('dashboard', FM26, 'brokensettings'), fresh: true },
      { wait: { until: "document.querySelector('dialog[open]') !== null", timeout: 6000 } },
      { assert: "document.querySelector('dialog[open]').textContent.includes('설정 파일을 읽지 못했습니다') && document.querySelector('dialog[open]').textContent.includes('settings.broken-')", message: '설정 파일이 깨졌을 때 남겨 둔 파일 이름과 함께 알린다' },
      { key: 'Escape' },
      { wait: { until: "document.querySelector('dialog[open]') === null", timeout: 3000 } }
    ]
  },
  {
    // 세이브 버전: 목록에 게임 버전이 보이고, 확인하지 않은 버전의 세이브는 적용 전에 한 번 묻는다
    name: 'fm26-save-version',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('home', FM26, 'oldsave')),
      { wait: { until: "document.querySelectorAll('.save-row').length === 3", timeout: 6000 } },
      { assert: "[...document.querySelectorAll('.save-row')].every((row) => /게임 26\\.\\d+\\.\\d+/.test(row.textContent))", message: '세이브마다 저장한 게임 버전이 보인다' },
      { assert: "document.querySelectorAll('.save-row')[1].textContent.includes('확인 안 된 버전') && !document.querySelectorAll('.save-row')[0].textContent.includes('확인 안 된 버전')", message: '확인하지 않은 버전의 세이브에만 표지가 붙는다' },
      { click: { selector: '.save-row', nth: 1 } },
      { click: { selector: '.start-actions .btn', text: '적용' } },
      { wait: { until: "document.querySelector('dialog[open]') !== null", timeout: 4000 } },
      { assert: "document.querySelector('dialog[open]').textContent.includes('확인하지 않은 게임 버전의 세이브입니다') && document.querySelector('dialog[open]').textContent.includes('26.1.0')", message: '확인하지 않은 버전이면 적용 전에 묻는다' },
      { click: { selector: 'dialog[open] .btn', text: '취소' } },
      { wait: { until: "document.querySelector('dialog[open]') === null" } },
      { assert: "document.querySelector('.start-page .chat-caution') !== null && document.querySelector('.start-actions .btn.primary, .start-actions .btn') !== null", message: '취소하면 적용하지 않고 까닭을 남기며 적용 단추가 그대로 있다' },
      { click: { selector: '.start-actions .btn', text: '적용' } },
      { wait: { until: "document.querySelector('dialog[open]') !== null", timeout: 4000 } },
      { click: { selector: 'dialog[open] .btn', text: '그래도 적용' } },
      { wait: { until: "document.querySelector('.backup-notice') !== null && document.querySelector('.backup-notice').textContent.includes('적용했습니다')", timeout: 6000 } }
    ]
  },
  {
    // 전술 묶음 줄: 저장한 전술(처음에는 주 전술 하나)과 전술을 고치고 만들고 추천받는 단추가 경기장 위에 있다
    name: 'fm26-set-bar',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { assert: "document.querySelectorAll('.ts-chip').length === 1 && document.querySelector('.ts-chip').getAttribute('aria-pressed') === 'true' && document.querySelector('.ts-chip .ts-main').textContent.trim() === '주 전술'", message: '저장한 전술이 하나이고 그것이 주 전술이다' },
      { assert: "[...document.querySelectorAll('.ts-acts .btn')].map((el) => el.textContent.trim()).join() === '전술 편집,새 전술,전술 추천'", message: '전술 편집, 새 전술, 전술 추천 단추가 있다' },
      { assert: "document.querySelector('.ts-remove') === null", message: '하나뿐인 전술에는 지우기 단추가 없다' },
      { assert: 'document.documentElement.scrollHeight <= window.innerHeight + 1', message: '1304×800에서 화면이 스크롤하지 않는다' }
    ]
  },
  {
    // 전술 편집: 자리를 골라 빈 칸으로 옮기고, 역할과 이름을 바꾸고, 되돌리고, 저장하면 전술판에 그대로 보인다
    name: 'fm26-editor-save',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { click: { selector: '.ts-acts .btn', text: '전술 편집' } },
      EDITOR_READY,
      { assert: "document.querySelector('.te-head .sp-label').textContent.trim() === '전술 편집' && document.querySelector('.te-state .sp-label').textContent.trim() === '고친 것 없음'", message: '편집 화면이 열리고 아직 고친 것이 없다' },
      { assert: `${SAVE_BUTTON}.disabled === true && document.querySelectorAll('.te-slot').length === 11`, message: '고친 것이 없으면 저장 단추가 꺼져 있고 자리는 열하나다' },
      { assert: "document.querySelector('.te-free') === null", message: '자리를 고르기 전에는 옮길 칸이 켜지지 않는다' },
      { click: '.te-slot[data-label="중앙 수비 1"]' },
      { wait: { until: "document.querySelector('.te-slot[data-label=\"중앙 수비 1\"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.te-free').length > 5" } },
      { assert: "[...document.querySelectorAll('.te-free')].every((el) => !el.getAttribute('aria-label').includes('골키퍼'))", message: '골키퍼 칸으로는 옮길 수 없다' },
      { eval: "window.__left = document.querySelector('.te-slot[data-label=\"중앙 수비 1\"]').getBoundingClientRect().left; true" },
      { click: '.te-free[aria-label*="중앙 수비 칸으로"]' },
      { wait: { until: "document.querySelector('.te-slot[data-label=\"중앙 수비 1\"]').getBoundingClientRect().left > window.__left + 20" } },
      { assert: `document.querySelector('.te-state .sp-label').textContent.trim() === '저장 전' && ${SAVE_BUTTON}.disabled === false`, message: '자리를 옮기면 저장 전이 되고 저장 단추가 켜진다' },
      { assert: "document.querySelectorAll('.te-slot').length === 11", message: '자리를 옮겨도 자리는 열하나다' },
      // 되돌리면 제자리로 가고 다시 '고친 것 없음'
      { click: { selector: '.te-state .btn', text: '되돌리기' } },
      { wait: { until: "Math.abs(document.querySelector('.te-slot[data-label=\"중앙 수비 1\"]').getBoundingClientRect().left - window.__left) < 2" } },
      { assert: "document.querySelector('.te-state .sp-label').textContent.trim() === '고친 것 없음'", message: '되돌리면 고친 것이 없어진다' },
      // 역할을 바꾸고 이름을 고친다(되돌린 뒤에도 그 자리가 골라져 있다)
      { assert: "document.querySelector('.te-slot[data-label=\"중앙 수비 1\"]').getAttribute('aria-pressed') === 'true'", message: '되돌려도 고른 자리는 그대로다' },
      { wait: { until: `${PICKED_ROLE} !== null` } },
      { eval: `window.__role = [...${PICKED_ROLE}.options].find((option) => option.value !== ${PICKED_ROLE}.value); window.__roleName = window.__role.textContent.trim(); true` },
      { eval: SET_SELECT(PICKED_ROLE, 'window.__role.value') },
      { wait: { until: "document.querySelector('.te-slot[data-label=\"중앙 수비 1\"] .te-role').textContent.trim() === window.__roleName" } },
      {
        eval: `(() => {
          const field = document.querySelector('.te-name-field')
          field.focus()
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '내 전술')
          field.dispatchEvent(new Event('input', { bubbles: true }))
          field.blur()
        })()`
      },
      { wait: { until: "document.querySelector('.te-name-field').value === '내 전술'" } },
      { wait: { until: "document.querySelector('.te-preview') !== null && /주전 적합도 평균이 [\\d.]+점/.test(document.querySelector('.te-preview').textContent)", timeout: 6000 } },
      { assert: "document.querySelector('.te-slot .te-fit-num') !== null", message: '미리 보기를 받으면 자리마다 주전과 적합도가 보인다' },
      { click: `${'.te .sp-foot .btn.primary'}` },
      { wait: { until: "document.querySelector('.te-grid') === null && document.querySelector('.tb-slot') !== null", timeout: 6000 } },
      { assert: "document.querySelector('.ts-chip .ts-name').textContent.trim() === '내 전술'", message: '저장하면 전술 묶음 줄에 고친 이름이 보인다' },
      { assert: "[...document.querySelectorAll('.tb-slot')].some((el) => el.querySelector('.tb-pos').textContent.trim() === window.__roleName)", message: '저장한 역할이 전술판에 보인다' },
      { assert: "document.querySelectorAll('.tb-slot').length === 11 && document.querySelectorAll('.tb-slot[aria-pressed=\"true\"]').length === 1", message: '전술판에 자리가 열하나이고 자리 하나가 골라져 있다' }
    ]
  },
  {
    // 초안은 저장하거나 버릴 때까지 남는다: 다른 화면에 갔다 와도 그대로이고, 고친 것을 버릴 때는 먼저 묻는다
    name: 'fm26-editor-draft',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { eval: "window.__before = [...document.querySelectorAll('.tb-slot')].map((el) => el.querySelector('.tb-pos').textContent.trim()).join(); true" },
      { click: { selector: '.ts-acts .btn', text: '전술 편집' } },
      EDITOR_READY,
      { click: { selector: '.te-card .segmented button', text: '공 미소유 시' } },
      { click: '.te-slot[data-label="왼쪽 공격"]' },
      { wait: { until: `${PICKED_ROLE} !== null` } },
      { eval: `window.__role = [...${PICKED_ROLE}.options].find((option) => option.value !== ${PICKED_ROLE}.value); true` },
      { eval: SET_SELECT(PICKED_ROLE, 'window.__role.value') },
      { wait: { until: "document.querySelector('.te-state .sp-label').textContent.trim() === '저장 전'" } },
      { click: '.nav-item[data-route="dashboard"]' },
      { wait: { until: "document.querySelector('.dash-top') !== null", timeout: 8000 } },
      { click: '.nav-item[data-route="tactics"]' },
      EDITOR_READY,
      { assert: "document.querySelector('.te-state .sp-label').textContent.trim() === '저장 전' && document.querySelector('.te-card .segmented button[aria-pressed=\"true\"]').textContent.trim() === '공 미소유 시'", message: '다른 화면에 갔다 와도 초안과 고치던 국면이 그대로다' },
      { assert: "document.querySelector('.te-slot[aria-pressed=\"true\"]')?.dataset.label === '왼쪽 공격'", message: '고른 자리도 그대로다' },
      // 버리기: 먼저 묻고, 취소하면 그대로, 버리면 전술은 고치기 전 그대로다
      { click: { selector: '.te .sp-foot .btn', text: '버리기' } },
      { wait: { until: "document.querySelector('dialog[open]') !== null" } },
      { click: { selector: 'dialog[open] .btn', text: '취소' } },
      { wait: { until: "document.querySelector('dialog[open]') === null" } },
      { assert: "document.querySelector('.te-grid') !== null", message: '취소하면 편집 화면이 그대로다' },
      { click: { selector: '.te .sp-foot .btn', text: '버리기' } },
      { wait: { until: "document.querySelector('dialog[open]') !== null" } },
      { click: { selector: 'dialog[open] .btn', text: '버리기' } },
      { wait: { until: "document.querySelector('.te-grid') === null && document.querySelector('.tb-slot') !== null", timeout: 6000 } },
      { assert: "[...document.querySelectorAll('.tb-slot')].map((el) => el.querySelector('.tb-pos').textContent.trim()).join() === window.__before", message: '버리면 전술은 고치기 전 그대로다' }
    ]
  },
  {
    // 새 전술: 지금 전술을 복사해 시작하고, 포메이션에서 다시 놓고, 저장하면 주 전술이 된다. 다른 전술을 누르면 그것이 주 전술이 되고, 주 전술이 아닌 전술은 지울 수 있다
    name: 'fm26-new-tactic',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { click: { selector: '.ts-acts .btn', text: '새 전술' } },
      EDITOR_READY,
      { assert: `document.querySelector('.te-head .sp-label').textContent.trim() === '새 전술 만들기' && ${SAVE_BUTTON}.textContent.trim() === '저장하고 주 전술로 쓰기' && ${SAVE_BUTTON}.disabled === false`, message: '새 전술은 바로 저장할 수 있고 저장하면 주 전술이 된다고 적혀 있다' },
      { eval: SET_SELECT("document.querySelector('.te-card[aria-label=\"다시 시작하기\"] select')", "'4-4-2'") },
      { wait: { until: "[...document.querySelectorAll('.te-slot')].filter((el) => el.dataset.label.startsWith('최전방')).length === 2" } },
      { assert: "document.querySelector('.te-notice') !== null && document.querySelector('.te-notice').textContent.includes('4-4-2')", message: '포메이션에서 다시 놓았다고 알린다' },
      { click: '.te .sp-foot .btn.primary' },
      { wait: { until: "document.querySelector('.te-grid') === null && document.querySelectorAll('.ts-chip').length === 2", timeout: 6000 } },
      { assert: "document.querySelectorAll('.ts-chip')[1].getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.ts-chip')[0].getAttribute('aria-pressed') === 'false'", message: '새 전술이 주 전술이 됐다' },
      { wait: { until: "document.querySelector('select[aria-label=\"포메이션\"]').value === '4-4-2' && document.querySelectorAll('.tb-slot').length === 11", timeout: 6000 } },
      // 다른 전술을 누르면 그 전술이 주 전술이 된다
      { click: { selector: '.ts-chip', nth: 0 } },
      { wait: { until: "document.querySelectorAll('.ts-chip')[0].getAttribute('aria-pressed') === 'true' && document.querySelector('select[aria-label=\"포메이션\"]').value === '4-2-3-1'", timeout: 6000 } },
      // 주 전술이 아닌 전술은 묻고 지운다
      { assert: "document.querySelectorAll('.ts-remove').length === 1", message: '주 전술이 아닌 전술에만 지우기 단추가 있다' },
      { click: '.ts-remove' },
      { wait: { until: "document.querySelector('dialog[open]') !== null" } },
      { click: { selector: 'dialog[open] .btn', text: '전술 지우기' } },
      { wait: { until: "document.querySelectorAll('.ts-chip').length === 1", timeout: 6000 } },
      { assert: "document.querySelector('.ts-chip').getAttribute('aria-pressed') === 'true'", message: '남은 전술이 주 전술이다' }
    ]
  },
  {
    // 전술은 세 개까지: 꽉 찬 뒤 새 전술을 만들면 저장할 때 지울 전술을 고른다
    name: 'fm26-three-tactics',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      ...[2, 3].flatMap((count) => [
        { click: { selector: '.ts-acts .btn', text: '새 전술' } },
        EDITOR_READY,
        { click: '.te .sp-foot .btn.primary' },
        { wait: { until: `document.querySelector('.te-grid') === null && document.querySelectorAll('.ts-chip').length === ${count}`, timeout: 6000 } }
      ]),
      { click: { selector: '.ts-acts .btn', text: '새 전술' } },
      EDITOR_READY,
      { assert: "[...document.querySelectorAll('.te-field-name')].some((el) => el.textContent.includes('저장하면 지울 전술'))", message: '전술이 세 개면 저장할 때 지울 전술을 고르게 한다' },
      { click: '.te .sp-foot .btn.primary' },
      { wait: { until: "document.querySelector('.te-grid') === null && document.querySelectorAll('.ts-chip').length === 3", timeout: 6000 } },
      { assert: "document.querySelectorAll('.ts-chip[aria-pressed=\"true\"]').length === 1", message: '저장한 뒤에도 전술은 세 개이고 주 전술은 하나다' }
    ]
  },
  {
    // 전술 추천: 늘 같은 말을 위에 적고, 한 자리 제안을 넣어 보면 그 제안이 든 초안으로 편집 화면이 열린다
    name: 'fm26-recommend',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { click: { selector: '.ts-acts .btn', text: '전술 추천' } },
      { wait: { until: "document.querySelector('dialog[open] .tr-row') !== null", timeout: 12000 } },
      { assert: "document.querySelector('dialog[open]').textContent.includes('선수에게 맞는 전술이라는 뜻이지, 강한 전술이라는 뜻은 아닙니다.')", message: '추천의 뜻을 적은 말이 위에 있다' },
      { assert: "[...document.querySelectorAll('dialog[open] .tr-title')].map((el) => el.textContent.trim()).join() === '이 전술에서 한 자리의 역할만 바꿔 보기,포메이션을 바꿔 견주기'", message: '한 자리 제안과 포메이션 순위가 있다' },
      { assert: "[...document.querySelectorAll('dialog[open] .tr-row')].some((row) => row.textContent.includes('지금 전술')) && [...document.querySelectorAll('dialog[open] .tr-gain')].every((el) => el.textContent.includes('주전 전력 합'))", message: '순위에 지금 전술이 있고 줄마다 주전 전력 합이 적혀 있다' },
      { assert: "!document.querySelector('dialog[open]').textContent.includes('표준편차') && !document.querySelector('dialog[open]').textContent.includes('σ')", message: '추천 창에 표준편차와 σ가 없다' },
      { eval: "window.__slot = document.querySelector('dialog[open] .tr-row .tr-name').textContent.trim(); true" },
      { click: { selector: 'dialog[open] .tr-row .btn', text: '넣어 보기' } },
      EDITOR_READY,
      { assert: "document.querySelector('dialog[open]') === null && document.querySelector('.te-state .sp-label').textContent.trim() === '저장 전'", message: '제안을 넣어 보면 창이 닫히고 그 제안이 든 초안으로 편집 화면이 열린다' },
      { assert: "document.querySelector('.te-slot[aria-pressed=\"true\"]')?.dataset.label === window.__slot", message: '제안한 자리가 골라져 있다' },
      { click: { selector: '.te .sp-foot .btn', text: '버리기' } },
      { wait: { until: "document.querySelector('dialog[open]') !== null" } },
      { click: { selector: 'dialog[open] .btn', text: '버리기' } },
      { wait: { until: "document.querySelector('.te-grid') === null", timeout: 6000 } },
      // 다른 포메이션의 추천을 새 전술의 초안으로 연다
      { click: { selector: '.ts-acts .btn', text: '전술 추천' } },
      { wait: { until: "[...document.querySelectorAll('dialog[open] .tr-row .btn')].some((el) => el.textContent.trim() === '이 전술로 편집')", timeout: 12000 } },
      { click: { selector: 'dialog[open] .tr-row .btn', text: '이 전술로 편집' } },
      EDITOR_READY,
      { assert: "document.querySelector('.te-head .sp-label').textContent.trim() === '새 전술 만들기'", message: '추천한 전술은 새 전술의 초안으로 열린다(바로 저장하지 않는다)' }
    ]
  },
  {
    // 게임에서 가져오기: 플러그인이 낮으면 단추가 꺼지고 까닭이 적혀 있다(미리보기의 게임은 옛 플러그인이다)
    name: 'fm26-import-gate',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { click: { selector: '.ts-acts .btn', text: '전술 편집' } },
      EDITOR_READY,
      { assert: "[...document.querySelectorAll('.te .btn')].find((el) => el.textContent.trim() === '게임에서 가져오기').disabled === true", message: '게임 전술을 읽을 수 없으면 가져오기 단추가 꺼져 있다' },
      { assert: "[...document.querySelectorAll('.te-hint')].some((el) => el.textContent.includes('0.14.0'))", message: '꺼진 까닭(필요한 플러그인 버전)이 그 옆에 적혀 있다' }
    ]
  },
  {
    // 가중치를 파일로 남기고 불러오기: 가져오기는 먼저 무엇이 바뀌는지 보이고, 합칠지 모두 바꿀지 고른 뒤에만 설정을 바꾼다
    name: 'fm26-weights-bundle',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('settings', FM26)),
      { wait: { until: "document.querySelector('.role-tools') !== null", timeout: 6000 } },
      { eval: "document.querySelector('.role-tools').scrollIntoView(); true" },
      { click: { selector: '.role-tools-acts .btn', text: '파일에서 가져오기' } },
      { wait: { until: "document.querySelector('dialog[open] .role-tools-list') !== null", timeout: 6000 } },
      { assert: "document.querySelectorAll('dialog[open] .role-tools-sub').length === 2 && document.querySelectorAll('dialog[open] .role-tools-list li').length >= 2", message: '바뀌는 역할과 알아 둘 것이 목록으로 보인다' },
      { assert: "[...document.querySelectorAll('dialog[open] .float-dialog-actions .btn')].map((el) => el.textContent.trim()).join() === '취소,모두 바꾸기,합쳐서 가져오기'", message: '취소, 모두 바꾸기, 합쳐서 가져오기 가운데 고른다' },
      { assert: "![...document.querySelectorAll('#set-weights select[aria-label=\"역할\"] option')].some((el) => el.textContent.includes('(고침)'))", message: '고르기 전에는 설정이 바뀌지 않았다' },
      { click: { selector: 'dialog[open] .btn', text: '합쳐서 가져오기' } },
      { wait: { until: "document.querySelector('dialog[open]') === null && document.querySelector('.role-tools .backup-notice') !== null", timeout: 6000 } },
      { assert: "[...document.querySelectorAll('#set-weights select[aria-label=\"역할\"] option')].some((el) => el.textContent.includes('(고침)'))", message: '가져온 뒤에는 고친 역할이 표시된다' },
      { click: { selector: '.role-tools-acts .btn', text: '파일로 내보내기' } },
      { wait: { until: "document.querySelector('.role-tools .backup-notice') !== null && document.querySelector('.role-tools .backup-notice').textContent.includes('가중치')", timeout: 6000 } }
    ]
  },
  {
    // 재기: 전술 편집 화면과 전술 추천 창에서 대비 미달 0, 가장 작은 글자 12.5px 이상, 가로 넘침 0
    name: 'fm26-tools-audit',
    viewport: '1304x800',
    steps: THEMES.flatMap((theme) => [
      ...FRESH(url('tactics', FM26, themeQuery(theme))),
      BOARD_READY,
      { click: { selector: '.ts-acts .btn', text: '전술 편집' } },
      EDITOR_READY,
      { click: '.te-slot[data-label="중앙 수비 1"]' },
      { wait: { until: "document.querySelectorAll('.te-free').length > 5" } },
      { wait: { until: "document.querySelector('.te-slot .te-fit-num') !== null", timeout: 6000 } },
      { assert: RUN_AUDIT, message: `${theme}: 편집 화면에서 재는 식을 돌렸다` },
      { measure: { name: `editor-audit-${theme}`, eval: '({ contrastFails: window.__audit.contrastFails, list: window.__audit.contrastFailList, minFontPx: window.__audit.minFontPx, overflowX: window.__audit.overflowX })' } },
      { assert: 'window.__audit.contrastFails === 0', message: `${theme}: 편집 화면의 글자 대비 4.5 미만이 0이다` },
      { assert: 'window.__audit.minFontPx >= 12.5 && window.__audit.overflowX === 0', message: `${theme}: 편집 화면의 가장 작은 글자가 12.5px 이상이고 가로 넘침이 없다` },
      { assert: 'window.__audit.weights.offLadder.length === 0', message: `${theme}: 편집 화면에 굵기가 400·600·700·800 밖인 글자가 없다` },
      { assert: "document.querySelectorAll('.te [title]').length === 0", message: `${theme}: 편집 화면에 기본 풍선(title)이 없다` },
      { goto: url('tactics', FM26, themeQuery(theme)), fresh: true },
      BOARD_READY,
      { click: { selector: '.ts-acts .btn', text: '전술 추천' } },
      { wait: { until: "document.querySelector('dialog[open] .tr-row') !== null", timeout: 12000 } },
      { assert: RUN_AUDIT, message: `${theme}: 추천 창에서 재는 식을 돌렸다` },
      { assert: 'window.__audit.contrastFails === 0 && window.__audit.minFontPx >= 12.5', message: `${theme}: 추천 창에서 대비 미달 0, 글자 12.5px 이상` }
    ])
  },
  {
    // 좁은 창: 380×700에서 편집 화면이 가로로 넘치지 않고 자리 열하나가 격자 안에 있다
    name: 'fm26-editor-narrow',
    viewport: '380x700',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { click: { selector: '.ts-acts .btn', text: '전술 편집' } },
      EDITOR_READY,
      { assert: 'document.documentElement.scrollWidth <= window.innerWidth + 1', message: '380×700: 편집 화면이 가로로 넘치지 않는다' },
      {
        assert: "(() => { const grid = document.querySelector('.te-grid').getBoundingClientRect(); const slots = [...document.querySelectorAll('.te-slot')]; return slots.length === 11 && slots.every((el) => { const box = el.getBoundingClientRect(); return box.left >= grid.left - 0.5 && box.right <= grid.right + 0.5 }) })()",
        message: '380×700: 자리 열하나가 격자 안에 있다'
      }
    ]
  },
  {
    // 옛 14역할로 되돌려 둔 설정(catalog: 'legacy14')에서는 옛 전술판 그대로다: 국면 단추가 없고 역할 고르기가 하나다
    name: 'fm26-legacy-switch',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', 'catalog=legacy14')),
      BOARD_READY,
      { assert: "document.querySelector('.page-head .segmented') === null && document.querySelector('.tb-caption') === null", message: '옛 14역할에서는 국면 단추와 비중 줄이 없다' },
      { assert: "document.querySelectorAll('.sp-phase').length === 0", message: '옛 14역할에서는 역할 고르기가 국면으로 나뉘지 않는다' },
      { assert: `${SELECTED}.querySelector('.tb-pos').textContent.trim() === ${SELECTED}.dataset.label`, message: '옛 14역할에서는 자리 상자의 첫 줄이 자리 이름이다' }
    ]
  },
  {
    // 재기: 전술판(두 국면)과 역할 가중치에서 대비 미달 0, 가장 작은 글자 12.5px 이상, 가로 넘침 0
    name: 'fm26-audit',
    viewport: '1304x800',
    steps: THEMES.flatMap((theme) => [
      ...FRESH(url('tactics', FM26, themeQuery(theme))),
      BOARD_READY,
      CANDS_READY,
      { assert: RUN_AUDIT, message: `${theme}: 재는 식을 돌렸다` },
      { measure: { name: `audit-${theme}`, eval: '({ contrastFails: window.__audit.contrastFails, list: window.__audit.contrastFailList, minFontPx: window.__audit.minFontPx, overflowX: window.__audit.overflowX })' } },
      { assert: 'window.__audit.contrastFails === 0', message: `${theme}: 전술판의 글자 대비 4.5 미만이 0이다` },
      { assert: 'window.__audit.minFontPx >= 12.5', message: `${theme}: 전술판의 가장 작은 글자가 12.5px 이상이다` },
      { assert: 'window.__audit.overflowX === 0', message: `${theme}: 전술판에 문서의 가로 넘침이 없다` },
      { assert: 'window.__audit.weights.offLadder.length === 0', message: `${theme}: 굵기가 400·600·700·800 밖인 글자가 없다` },
      { goto: url('settings', FM26, themeQuery(theme)), fresh: true },
      { wait: { until: "document.querySelector('#set-weights .weights') !== null", timeout: 6000 } },
      { eval: "document.querySelector('#set-weights').scrollIntoView()" },
      { assert: RUN_AUDIT, message: `${theme}: 설정에서 재는 식을 돌렸다` },
      { assert: 'window.__audit.contrastFails === 0 && window.__audit.minFontPx >= 12.5 && window.__audit.overflowX === 0', message: `${theme}: 역할 가중치에서 대비 미달 0, 글자 12.5px 이상, 가로 넘침 0` }
    ])
  },
  {
    // 좁은 창: 380×700에서 전술판이 가로로 넘치지 않고 두 국면의 역할 고르기가 보인다
    name: 'fm26-narrow',
    viewport: '380x700',
    steps: [
      ...FRESH(url('tactics', FM26)),
      BOARD_READY,
      { assert: 'document.documentElement.scrollWidth <= window.innerWidth + 1', message: '380×700: 가로로 넘치지 않는다' },
      { assert: "document.querySelectorAll('.sp-phase').length === 2", message: '380×700: 두 국면의 역할 고르기가 있다' },
      {
        assert: "(() => { const pitch = document.querySelector('.tb-pitch').getBoundingClientRect(); return [...document.querySelectorAll('.tb-slot')].every((el) => { const box = el.getBoundingClientRect(); return box.left >= pitch.left - 0.5 && box.right <= pitch.right + 0.5 }) })()",
        message: '380×700: 자리 상자가 경기장 안에 있다'
      }
    ]
  }
]

/** 걸음을 크기 × 테마마다 되풀이해 사진 한 묶음(scenario)으로 만든다 */
const photo = (name, sizes, make) => ({
  name: `photo-${name}`,
  steps: sizes.flatMap((size) => THEMES.flatMap((theme) => [{ viewport: size }, ...make(theme), { wait: 200 }, { shot: `${size}-${theme}` }]))
})

const photos = [
  photo('fm26-board', ['1304x800', '960x700', '380x700'], (theme) => [...FRESH(url('tactics', FM26, themeQuery(theme))), BOARD_READY, CANDS_READY]),
  photo('fm26-board-oop', ['1304x800'], (theme) => [
    ...FRESH(url('tactics', FM26, themeQuery(theme))),
    BOARD_READY,
    CANDS_READY,
    { click: { selector: '.page-head .segmented button', text: '공 미소유 시' } }
  ]),
  photo('fm26-depth', ['1304x800'], (theme) => [{ goto: url('squad', FM26, 'view=depth', themeQuery(theme)), fresh: true }, { wait: { until: "document.querySelectorAll('.depth-slot').length === 11", timeout: 8000 } }]),
  photo('fm26-weights', ['1304x800'], (theme) => [
    { goto: url('settings', FM26, themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('#set-weights .weights') !== null", timeout: 6000 } },
    { eval: "document.querySelector('#set-weights').scrollIntoView()" }
  ]),
  photo('fm26-editor', ['1304x800', '960x700'], (theme) => [
    ...FRESH(url('tactics', FM26, themeQuery(theme))),
    BOARD_READY,
    { click: { selector: '.ts-acts .btn', text: '전술 편집' } },
    EDITOR_READY,
    { click: '.te-slot[data-label="중앙 수비 1"]' },
    { wait: { until: "document.querySelector('.te-slot .te-fit-num') !== null", timeout: 6000 } }
  ]),
  photo('fm26-recommend', ['1304x800'], (theme) => [
    ...FRESH(url('tactics', FM26, themeQuery(theme))),
    BOARD_READY,
    { click: { selector: '.ts-acts .btn', text: '전술 추천' } },
    { wait: { until: "document.querySelector('dialog[open] .tr-row') !== null", timeout: 12000 } }
  ]),
  photo('fm26-weights-bundle', ['1304x800'], (theme) => [
    { goto: url('settings', FM26, themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.role-tools') !== null", timeout: 6000 } },
    { eval: "document.querySelector('.role-tools').scrollIntoView(); true" },
    { click: { selector: '.role-tools-acts .btn', text: '파일에서 가져오기' } },
    { wait: { until: "document.querySelector('dialog[open] .role-tools-list') !== null", timeout: 6000 } }
  ]),
  photo('fm26-migration', ['1304x800'], (theme) => [{ goto: url('dashboard', FM26, 'migrated', themeQuery(theme)), fresh: true }, { wait: { until: "document.querySelector('dialog[open]') !== null", timeout: 6000 } }]),
  photo('fm26-save-version', ['1304x800'], (theme) => [{ goto: url('home', FM26, 'oldsave', themeQuery(theme)), fresh: true }, { wait: { until: "document.querySelectorAll('.save-row').length === 3", timeout: 6000 } }])
]

export default {
  unit: 'U',
  scenarios: [...keys, ...photos]
}
