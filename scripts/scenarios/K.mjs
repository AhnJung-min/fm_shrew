/*
  단위 K(전술판 화면: 경기장의 자리, 고른 자리의 패널, 내 선수와 영입 후보, 전술 분석, 좁은 창)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/K.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 board-로 시작하는 것은 단언이고, photo-로 시작하는 것은 증거 사진이다.
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다. 잰 값(경기장 폭, 자리 사이의 가장 좁은 틈 등)은 results.json의 measures에 남는다.

  미리보기의 지어낸 자료를 쓴다(내 팀 24명, 4-2-3-1). 장면 열쇠: ?slot=번호(고른 자리), ?theme=black, ?empty(적용한 세이브 없음).
  주의: 하네스는 한 번 켠 브라우저의 같은 프로필로 시나리오를 잇따라 돌리므로 시나리오마다 처음에 FRESH로 비우고 시작한다.
*/

import { readFileSync } from 'node:fs'
import { HAS_SCORE_BLOCK, SCORE_CENTERED } from '../scenario-checks.mjs'

/** 화면 안에서 재는 식(scripts/ui-audit.js)을 그대로 읽어 단언 안에서 돌린다 */
const AUDIT_SOURCE = readFileSync(new URL('../ui-audit.js', import.meta.url), 'utf8')
const RUN_AUDIT = `(() => { window.__fmbAuditOptions = { noFingerprint: true }; window.__audit = (0, eval)(${JSON.stringify(AUDIT_SOURCE)}); return true })()`

const THEMES = ['blue', 'black']
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
const url = (screen, ...queries) => {
  const query = queries.filter(Boolean).join('&')
  return `/${query ? '?' + query : ''}#${screen}`
}
const FRESH = (target) => [{ goto: target, fresh: true }, { eval: 'localStorage.clear()' }, { goto: target, fresh: true }]

const NAV_CURRENT = "(document.querySelector('.nav-item[aria-current=\"page\"]')?.dataset.route ?? null)"
const PANEL = "document.querySelector('.player-drawer')"
/** 영입 후보(추천 순서 보기)에서 고른 자리 카드의 이름 */
const PICKED_CARD = "document.querySelector('.tg-slot[aria-pressed=\"true\"] .tg-slot-name')"
const BOARD_READY = { wait: { until: "document.querySelector('.tb-slot') !== null && document.querySelector('.sp') !== null", timeout: 8000 } }
const CANDS_READY = { wait: { until: "document.querySelector('.sp-cand') !== null", timeout: 8000 } }
const PANEL_READY = { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null", timeout: 8000 } }
const SELECTED = "document.querySelector('.tb-slot[aria-pressed=\"true\"]')"
/** 자리의 낭독 이름에서 읽은 보강 필요도 */
const NEED_OF = "((el) => Number(/보강 필요도 (\\d+)점/.exec(el.getAttribute('aria-label'))[1]))"

/** 경기장의 자리들이 경기장 안에 온전히 있고 서로 겹치지 않는가(틈이 0 이상). 가장 좁은 틈도 돌려준다 */
const SLOTS_LAYOUT = `(() => {
  const pitch = document.querySelector('.tb-pitch').getBoundingClientRect()
  const boxes = [...document.querySelectorAll('.tb-slot')].map((el) => el.getBoundingClientRect())
  const inside = boxes.every((b) => b.left >= pitch.left - 0.5 && b.right <= pitch.right + 0.5 && b.top >= pitch.top - 0.5 && b.bottom <= pitch.bottom + 0.5)
  let overlap = false
  let gap = Infinity
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      const dx = Math.max(a.left, b.left) - Math.min(a.right, b.right)
      const dy = Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)
      if (dx < -0.5 && dy < -0.5) overlap = true
      if (dy < -0.5) gap = Math.min(gap, dx)
    }
  }
  return { count: boxes.length, inside, overlap, gap: Math.round(gap * 10) / 10, pitch: [Math.round(pitch.width), Math.round(pitch.height)] }
})()`

const keys = [
  {
    // 화면의 뼈대: 탭, 자리 열하나, 가장 급한 자리가 골라져 있고 옆 패널이 그 자리를 보인다. 1304×800에서 화면이 스크롤하지 않는다
    name: 'board-shape',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics')),
      BOARD_READY,
      CANDS_READY,
      { assert: `${NAV_CURRENT} === 'tactics' && document.querySelector('.nav-item[data-route="tactics"] .nav-label').textContent.trim() === '전술판'`, message: '위쪽 메뉴에 전술판 탭이 있고 지금 화면이다' },
      { assert: "[...document.querySelectorAll('.nav .nav-item')].map((el) => el.dataset.route).join() === 'dashboard,tactics,squad,targets,compare,editor,backups'", message: '탭 차례는 대시보드, 전술판, 스쿼드, 영입 후보, 선수 비교, 에디터, 백업이다' },
      { assert: "document.querySelector('.page-head h1').textContent.trim() === '전술판' && document.querySelectorAll('h1').length === 1", message: '화면 제목(h1)은 전술판 하나다' },
      { assert: `${HAS_SCORE_BLOCK} && ${SCORE_CENTERED}`, message: '전술판: 점수 색 칸의 숫자가 칸 한가운데에 있다(한쪽으로 쏠리지 않는다)' },
      { measure: { name: 'slots-1304', eval: SLOTS_LAYOUT } },
      { assert: `${SLOTS_LAYOUT}.count === 11 && ${SLOTS_LAYOUT}.inside && !${SLOTS_LAYOUT}.overlap`, message: '자리 열하나가 경기장 안에 온전히 있고 서로 겹치지 않는다' },
      { assert: "[...document.querySelectorAll('.tb-name')].every((el) => el.scrollWidth <= el.clientWidth + 1)", message: '선수 이름이 하나도 잘리지 않는다' },
      { assert: "document.querySelectorAll('.tb-slot[aria-pressed=\"true\"]').length === 1", message: '고른 자리는 하나다' },
      {
        assert: `(() => { const need = ${NEED_OF}; const all = [...document.querySelectorAll('.tb-slot')].map(need); return need(${SELECTED}) === Math.max(...all) })()`,
        message: '처음에는 보강이 가장 급한 자리가 골라져 있다'
      },
      { assert: `document.querySelector('.sp-big').textContent.trim() === ${SELECTED}.querySelector('.tb-pos').textContent.trim()`, message: '옆 패널의 머리가 고른 자리의 이름이다' },
      { assert: `Number(document.querySelector('.sp-need-num').textContent) === ${NEED_OF}(${SELECTED})`, message: '옆 패널의 보강 필요도가 경기장의 그 자리와 같은 값이다' },
      {
        assert: "(() => { const pitch = document.querySelector('.tb-pitch').getBoundingClientRect(); const side = document.querySelector('.sp').getBoundingClientRect(); return side.left >= pitch.right && Math.abs(side.top - pitch.top) < 2 })()",
        message: '1304×800: 경기장과 패널이 나란히 서고 위쪽 끝이 맞는다'
      },
      { assert: 'document.scrollingElement.scrollHeight <= innerHeight + 1 && document.querySelector(\'.tactics-screen\').scrollHeight <= document.querySelector(\'.tactics-screen\').clientHeight + 1', message: '1304×800: 화면이 스크롤하지 않는다(패널 안쪽만 스크롤한다)' },
      { assert: "document.querySelector('.sp-foot').getBoundingClientRect().bottom <= innerHeight && document.querySelectorAll('.sp-foot .btn.primary').length === 1", message: '아래 단추 줄이 늘 보이고 주 단추는 하나다' },
      { assert: "document.querySelectorAll('.tb-legend li').length === 4 && [...document.querySelectorAll('.tb-legend li')].map((el) => el.textContent.trim()).join() === '시급,보강 권장,보통,충분'", message: '범례가 보강 필요도의 네 단계를 낱말로 적는다' },
      { shot: 'shape' }
    ]
  },
  {
    // 자리를 고르면 패널이 바뀌고, 고른 자리가 영입 후보 화면에 이어진다. 뒤로 오면 그 자리가 그대로다. 키보드로도 고른다
    name: 'board-select',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics')),
      BOARD_READY,
      { eval: `window.__first = ${SELECTED}.querySelector('.tb-pos').textContent.trim()` },
      { click: { selector: '.tb-slot', nth: 0 } },
      { wait: { until: "document.querySelectorAll('.tb-slot')[0].getAttribute('aria-pressed') === 'true'" } },
      { assert: "document.querySelectorAll('.tb-slot[aria-pressed=\"true\"]').length === 1", message: '다른 자리를 누르면 그 자리 하나만 골라진다' },
      { assert: "document.querySelector('.sp-big').textContent.trim() === document.querySelectorAll('.tb-slot')[0].querySelector('.tb-pos').textContent.trim() && document.querySelector('.sp-big').textContent.trim() !== window.__first", message: '패널이 누른 자리로 바뀐다' },
      CANDS_READY,
      { eval: "window.__picked = document.querySelector('.sp-big').textContent.trim()" },
      // 고른 자리가 영입 후보의 고른 자리 카드로 이어진다(같은 저장소). 영입 후보는 추천 순서 보기로 열린다
      { eval: "location.hash = '#targets'" },
      { wait: { until: `document.querySelector('.tg-best') !== null && ${PICKED_CARD} !== null`, timeout: 10000 } },
      { assert: `${PICKED_CARD}.textContent.trim().startsWith(window.__picked.replace(/ \\d+$/, '')) && document.querySelectorAll('.tg-slot[aria-pressed="true"]').length === 1`, message: '전술판에서 고른 자리가 영입 후보의 고른 자리 카드다(가장 급한 자리를 따라가지 않는다)' },
      { assert: `document.querySelector('.tg-head-big').textContent.trim().startsWith(${PICKED_CARD}.textContent.trim())`, message: '영입 후보의 제목이 그 자리의 후보라고 말한다' },
      { key: 'Alt+ArrowLeft' },
      { wait: { until: `${NAV_CURRENT} === 'tactics' && document.querySelector('.sp') !== null` } },
      { assert: "document.querySelector('.sp-big').textContent.trim() === window.__picked", message: '뒤로 오면 전술판이 그 자리를 그대로 보인다' },
      // 키보드: 자리는 단추라 Tab으로 닿고 Enter로 고른다
      { eval: "document.querySelectorAll('.tb-slot')[5].focus()" },
      { key: 'Enter' },
      { wait: { until: "document.querySelectorAll('.tb-slot')[5].getAttribute('aria-pressed') === 'true'" } },
      { assert: "document.activeElement === document.querySelectorAll('.tb-slot')[5]", message: '키보드로 고른 뒤에도 초점이 그 자리에 남는다' },
      { key: 'Tab' },
      { assert: "document.activeElement === document.querySelectorAll('.tb-slot')[6]", message: 'Tab은 다음 자리로 간다(자리 차례대로)' }
    ]
  },
  {
    // 내 선수: 이 자리의 주전이 맨 앞, 처음에는 두 명, 더 보기와 접기. 누르면 선수 정보 창이 얹히고 Esc로 닫힌다
    name: 'board-mine',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics')),
      BOARD_READY,
      { assert: "document.querySelectorAll('.sp-mine').length === 2", message: '내 선수는 처음에 두 명이다' },
      { assert: `document.querySelector('.sp-mine').dataset.role === 'starter' && document.querySelector('.sp-mine .sp-name').textContent.trim() === ${SELECTED}.querySelector('.tb-name').textContent.trim()`, message: '맨 앞 줄이 이 자리의 주전이다(경기장의 그 이름)' },
      { assert: `Number(document.querySelector('.sp-mine .score-block').textContent) === Number(${SELECTED}.querySelector('.tb-fit-num').textContent)`, message: '주전 줄의 적합도가 경기장의 그 숫자와 같다' },
      { assert: "[...document.querySelectorAll('.sp-mine .sp-note')].every((el) => el.textContent.trim().length > 0 && el.getAttribute('data-tip') === el.textContent.trim())", message: '줄마다 한마디가 있고, 줄어 보여도 풍선에 온 문장이 있다' },
      { click: { selector: '.sp-subline .text-btn' } },
      { wait: { until: "document.querySelectorAll('.sp-mine').length > 2" } },
      { assert: "document.querySelector('.sp-subline .text-btn').textContent.trim() === '접기' && document.querySelector('.sp-subline .text-btn').getAttribute('aria-expanded') === 'true'", message: '더 보기를 누르면 나머지 선수가 펴지고 단추가 접기가 된다' },
      { click: { selector: '.sp-subline .text-btn' } },
      { wait: { until: "document.querySelectorAll('.sp-mine').length === 2" } },
      { click: '.sp-mine' },
      PANEL_READY,
      { assert: "document.querySelector('.pl-host .player-drawer') !== null && document.querySelector('.table-wrap > .player-drawer') === null", message: '내 선수를 누르면 선수 정보 창이 오른쪽에 얹힌다' },
      { assert: "/기준: 적합도 \\d+/.test(document.querySelector('.pl-basis').textContent)", message: '창의 기준 한 줄이 이 자리 역할의 적합도다' },
      { key: 'Escape' },
      { wait: { until: `${PANEL} === null` } },
      { assert: "document.querySelector('.sp') !== null && document.querySelectorAll('.tb-slot[aria-pressed=\"true\"]').length === 1", message: 'Esc로 창을 닫으면 고른 자리와 패널이 그대로다' }
    ]
  },
  {
    // 영입 후보: 다섯 명까지, 추천 점수가 높은 순, 이적료·주급·주전 대비. 누르면 창이 얹히고, '이 자리 후보 모두 보기'는 영입 후보 화면으로 간다
    name: 'board-candidates',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics')),
      BOARD_READY,
      CANDS_READY,
      { assert: "document.querySelectorAll('.sp-cand').length >= 1 && document.querySelectorAll('.sp-cand').length <= 5", message: '영입 후보는 다섯 명까지다' },
      { assert: "(() => { const scores = [...document.querySelectorAll('.sp-cand .score-block')].map((el) => Number(el.textContent)); return scores.every((s, i) => i === 0 || s <= scores[i - 1]) })()", message: '추천 점수가 높은 순이다' },
      { assert: "[...document.querySelectorAll('.sp-cols span')].map((el) => el.textContent.trim()).filter(Boolean).join() === '이적료,주급,주전 대비'", message: '숫자 칸마다 무엇인지 머리에 적혀 있다(이적료, 주급, 주전 대비)' },
      { assert: "[...document.querySelectorAll('.sp-cand')].every((el) => [...el.querySelectorAll('.sp-money')].every((cell) => cell.textContent.trim().length > 0))", message: '이적료와 주급 칸이 비어 있지 않다(모르면 정보 없음이라고 적는다)' },
      { assert: "/즉시 전력 \\d+명 가운데 추천 순/.test(document.querySelector('.sp-body').textContent)", message: '후보가 어떤 선수들인지 한 줄로 말한다(즉시 전력 N명 가운데 추천 순)' },
      { assert: "[...document.querySelectorAll('.sp-cand')].every((el) => /추천 점수 \\d+점/.test(el.getAttribute('aria-label')) && el.getAttribute('aria-label').includes('이적료') && el.getAttribute('aria-label').endsWith('선수 정보 열기'))", message: '후보 줄의 낭독 이름이 점수와 이적료, 누르면 일어날 일을 말한다' },
      { eval: "window.__cand = document.querySelector('.sp-cand .sp-name').textContent.trim()" },
      { click: '.sp-cand' },
      PANEL_READY,
      { assert: "document.querySelector('.pl-host .player-drawer') !== null && document.querySelector('.player-drawer').textContent.includes(window.__cand)", message: '후보를 누르면 그 선수의 정보 창이 얹힌다' },
      { assert: "document.querySelector('.pl-basis').textContent.includes('기준')", message: '창의 기준 한 줄이 이 자리 역할로 지금 주전과 견준다' },
      { key: 'Escape' },
      { wait: { until: `${PANEL} === null` } },
      { eval: "window.__slot = document.querySelector('.sp-big').textContent.trim()" },
      { click: { selector: '.sp-foot .btn', text: '이 자리 후보 모두 보기' } },
      { wait: { until: `${NAV_CURRENT} === 'targets' && ${PICKED_CARD} !== null`, timeout: 10000 } },
      { assert: `${PICKED_CARD}.textContent.trim().startsWith(window.__slot.replace(/ \\d+$/, ''))`, message: '이 자리 후보 모두 보기는 영입 후보 화면을 그 자리로 연다(그 자리 카드가 골라져 있다)' }
    ]
  },
  {
    // 포메이션과 역할: 포메이션을 바꾸면 자리가 다시 놓이고 가장 급한 자리가 골라진다. 역할을 바꾸면 그 자리의 풍선과 패널이 따라 바뀐다
    name: 'board-formation',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics')),
      BOARD_READY,
      { click: { selector: '.tb-slot', nth: 2 } },
      { wait: { until: "document.querySelectorAll('.tb-slot')[2].getAttribute('aria-pressed') === 'true'" } },
      {
        eval: `(() => {
          const select = document.querySelector('select[aria-label="포메이션"]')
          window.__formation = select.value
          const other = [...select.options].find((option) => option.value === '4-4-2').value
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, other)
          select.dispatchEvent(new Event('change', { bubbles: true }))
        })()`
      },
      { wait: { until: "document.querySelector('select[aria-label=\"포메이션\"]').value === '4-4-2' && document.querySelectorAll('.tb-slot').length === 11" } },
      { wait: 300 },
      { measure: { name: 'slots-442', eval: SLOTS_LAYOUT } },
      { assert: `${SLOTS_LAYOUT}.count === 11 && ${SLOTS_LAYOUT}.inside && !${SLOTS_LAYOUT}.overlap`, message: '4-4-2로 바꿔도 자리 열하나가 경기장 안에 있고 겹치지 않는다' },
      {
        assert: `(() => { const need = ${NEED_OF}; const all = [...document.querySelectorAll('.tb-slot')].map(need); return document.querySelectorAll('.tb-slot[aria-pressed="true"]').length === 1 && need(${SELECTED}) === Math.max(...all) })()`,
        message: '포메이션이 바뀌면(고른 자리가 낡으면) 가장 급한 자리가 골라진다'
      },
      // 역할 고르기: 역할이 여럿인 자리에서 다른 역할을 고르면 머리의 역할이 바뀌고 그 자리의 풍선도 새 역할을 말한다
      {
        eval: `(() => {
          const slots = [...document.querySelectorAll('.tb-slot')]
          window.__roleSlot = -1
          for (let i = 0; i < slots.length; i++) { slots[i].click(); if (document.querySelector('.sp-role')) { window.__roleSlot = i; break } }
        })()`
      },
      { wait: { until: "document.querySelector('.sp-role') !== null", timeout: 4000 } },
      {
        eval: `(() => {
          const select = document.querySelector('.sp-role')
          const other = [...select.options].find((option) => option.value !== select.value)
          window.__roleName = other.textContent.trim()
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, other.value)
          select.dispatchEvent(new Event('change', { bubbles: true }))
        })()`
      },
      { wait: { until: "document.querySelector('.sp-role') !== null && document.querySelector('.sp-role').selectedOptions[0].textContent.trim() === window.__roleName", timeout: 4000 } },
      { assert: "document.querySelectorAll('.tb-slot')[window.__roleSlot].getAttribute('data-tip').includes('(' + window.__roleName + ')')", message: '역할을 바꾸면 그 자리의 풍선이 새 역할을 말한다' },
      { assert: "document.querySelectorAll('.tb-slot')[window.__roleSlot].getAttribute('aria-pressed') === 'true'", message: '역할을 바꿔도 그 자리가 골라진 채다' }
    ]
  },
  {
    // 전술 분석: 패널 자리에 줄별 평균과 보강이 급한 자리 순서가 나오고, 돌아가기와 자리 누르기로 고른 자리로 돌아온다
    name: 'board-analysis',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics')),
      BOARD_READY,
      { click: { selector: '.sp-foot .btn', text: '전술 분석' } },
      { wait: { until: "document.querySelector('.tactic-panel') !== null" } },
      { assert: "document.querySelector('.sp') === null && document.querySelectorAll('.tb-slot[aria-pressed=\"true\"]').length === 0", message: '전술 분석을 보는 동안에는 고른 자리의 패널이 없고 경기장에도 고른 자리 표시가 없다' },
      { assert: "document.querySelectorAll('.line-list li').length === 4 && document.querySelectorAll('.need-row').length === 11", message: '줄별 평균 넷과 보강이 급한 자리 순서 열하나가 있다' },
      { assert: "document.querySelector('.tactics-analysis').scrollHeight > document.querySelector('.tactics-analysis').clientHeight && document.scrollingElement.scrollHeight <= innerHeight + 1", message: '전술 분석은 패널 자리 안에서 스크롤한다(화면은 스크롤하지 않는다)' },
      { click: '.tactics-return' },
      { wait: { until: "document.querySelector('.sp') !== null" } },
      { assert: "document.querySelectorAll('.tb-slot[aria-pressed=\"true\"]').length === 1", message: '고른 자리로 돌아가기를 누르면 패널과 고른 자리 표시가 돌아온다' },
      { click: { selector: '.sp-foot .btn', text: '전술 분석' } },
      { wait: { until: "document.querySelector('.tactic-panel') !== null" } },
      { eval: "window.__needName = document.querySelectorAll('.need-row .need-row-name')[4].textContent.trim()" },
      { click: { selector: '.need-row', nth: 4 } },
      { wait: { until: "document.querySelector('.sp') !== null" } },
      { assert: `document.querySelector('.sp-big').textContent.trim() === window.__needName && ${SELECTED}.querySelector('.tb-pos').textContent.trim() === window.__needName`, message: '급한 자리 순서에서 자리를 누르면 그 자리가 골라지고 패널이 열린다' }
    ]
  },
  {
    // 좁은 창: 960px에서는 한 단(경기장 위, 패널 아래)으로 쌓이고 화면이 스크롤한다. 380px에서도 자리가 경기장 안에 있고 겹치지 않으며 가로로 넘치지 않는다
    name: 'board-narrow',
    viewport: '960x700',
    steps: [
      ...FRESH(url('tactics')),
      BOARD_READY,
      CANDS_READY,
      {
        assert: "(() => { const pitch = document.querySelector('.tb-pitch').getBoundingClientRect(); const side = document.querySelector('.sp').getBoundingClientRect(); return side.top >= pitch.bottom && Math.abs(side.left - pitch.left) < 2 })()",
        message: '960×700: 패널이 경기장 아래로 내려간다(한 단)'
      },
      { assert: "document.querySelector('.tactics-screen').scrollHeight > document.querySelector('.tactics-screen').clientHeight && document.documentElement.scrollWidth <= innerWidth + 1", message: '960×700: 화면이 세로로만 스크롤한다' },
      { measure: { name: 'slots-960', eval: SLOTS_LAYOUT } },
      { assert: `${SLOTS_LAYOUT}.inside && !${SLOTS_LAYOUT}.overlap`, message: '960×700: 자리가 경기장 안에 있고 겹치지 않는다' },
      { shot: '960' },
      { viewport: '380x700' },
      { wait: 500 },
      { measure: { name: 'slots-380', eval: SLOTS_LAYOUT } },
      { assert: `${SLOTS_LAYOUT}.count === 11 && ${SLOTS_LAYOUT}.inside && !${SLOTS_LAYOUT}.overlap`, message: '380×700: 자리 열하나가 경기장 안에 온전히 있고 서로 겹치지 않는다' },
      { assert: 'document.documentElement.scrollWidth <= innerWidth + 1', message: '380×700: 가로로 넘치지 않는다' },
      { assert: "[...document.querySelectorAll('.tb-slot')].every((el) => el.getBoundingClientRect().width >= 76 && el.getBoundingClientRect().height >= 44)", message: '380×700: 자리 하나가 누르기에 충분히 크다(76×44px 이상)' },
      { click: { selector: '.tb-slot', nth: 1 } },
      { wait: { until: "document.querySelectorAll('.tb-slot')[1].getAttribute('aria-pressed') === 'true'" } },
      { assert: "document.querySelector('.sp-big').textContent.trim() === document.querySelectorAll('.tb-slot')[1].querySelector('.tb-pos').textContent.trim()", message: '380×700: 자리를 누르면 아래 패널이 그 자리로 바뀐다' },
      { shot: '380' },
      { viewport: '1304x800' },
      { wait: 300 }
    ]
  },
  {
    // 적용한 세이브가 없을 때: 빈 화면 한 줄과 다음 할 일 단추 하나
    name: 'board-empty',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('tactics', 'empty')),
      { wait: { until: "document.querySelector('.ui-empty') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.tb-slot') === null && document.querySelector('.ui-empty-title').textContent.includes('전술판')", message: '세이브가 없으면 경기장 대신 빈 화면 한 줄이 나온다' },
      { assert: "document.querySelectorAll('.page-body .btn.primary').length === 1 && document.querySelector('.page-body .btn.primary').textContent.trim() === '세이브 고르기'", message: '다음 할 일 단추는 세이브 고르기 하나다' },
      { click: '.page-body .btn.primary' },
      { wait: { until: `${NAV_CURRENT} === null && location.hash === '#home' || document.querySelector('.conn[aria-current="page"]') !== null`, timeout: 4000 } },
      { assert: "document.querySelector('.page-head h1').textContent.trim() === '연결'", message: '단추를 누르면 연결 화면이 열린다' }
    ]
  },
  {
    // 재기: 두 테마에서 대비 미달 0, 가장 작은 글자 12.5px, 굵기 사다리 밖 없음, 흐린 작은 글자 없음, 가로 넘침 없음, 기본 풍선(title) 없음
    name: 'board-audit',
    steps: THEMES.flatMap((theme) => [
      { viewport: '1304x800' },
      ...FRESH(url('tactics', themeQuery(theme))),
      BOARD_READY,
      CANDS_READY,
      { wait: 300 },
      { assert: RUN_AUDIT, message: `${theme}: 재는 식을 돌렸다` },
      { measure: { name: `audit-${theme}`, eval: '({ contrastFails: window.__audit.contrastFails, list: window.__audit.contrastFailList, contrastMin: window.__audit.contrastMin, minFontPx: window.__audit.minFontPx, smallDimText: window.__audit.smallDimText, smallColorNoIcon: window.__audit.smallColorNoIcon, off: window.__audit.weights.offLadder, overflowX: window.__audit.overflowX, titles: window.__audit.titleCount.total })' } },
      { assert: 'window.__audit.contrastFails === 0', message: `${theme}: 글자 대비 4.5 미만이 0이다` },
      { assert: 'window.__audit.minFontPx >= 12.5', message: `${theme}: 가장 작은 글자가 12.5px 이상이다` },
      { assert: 'window.__audit.weights.offLadder.length === 0', message: `${theme}: 굵기가 400·600·700·800 밖인 글자가 없다` },
      { assert: 'window.__audit.smallDimText === 0', message: `${theme}: 12.5px 이하의 흐린 글자(--text-3)가 없다` },
      { assert: 'window.__audit.overflowX === 0', message: `${theme}: 문서의 가로 넘침이 없다` },
      { assert: "document.querySelectorAll('.main [title]').length === 0", message: `${theme}: 기본 풍선(title)이 하나도 없다` },
      // 점수 풀이를 편 채로도 같다
      { click: '.sp-reason .text-btn' },
      { wait: { until: "document.querySelector('.sp .bd-body') !== null" } },
      { assert: RUN_AUDIT, message: `${theme}: 풀이를 편 채 재는 식을 돌렸다` },
      { assert: 'window.__audit.contrastFails === 0 && window.__audit.minFontPx >= 12.5', message: `${theme}: 점수 풀이를 편 채로도 대비 미달이 0이고 글자가 12.5px 이상이다` }
    ])
  }
]

/** 걸음을 크기 × 테마마다 되풀이해 사진 한 묶음(scenario)으로 만든다 */
const photo = (name, sizes, make) => ({
  name: `photo-${name}`,
  steps: sizes.flatMap((size) => THEMES.flatMap((theme) => [{ viewport: size }, ...make(theme), { wait: 200 }, { shot: `${size}-${theme}` }]))
})

const photos = [
  photo('board', ['1304x800', '960x700', '380x700'], (theme) => [{ goto: url('tactics', themeQuery(theme)), fresh: true }, BOARD_READY, CANDS_READY]),
  photo('board-442', ['1304x800'], (theme) => [
    { goto: url('tactics', themeQuery(theme)), fresh: true },
    BOARD_READY,
    {
      eval: `(() => {
        const select = document.querySelector('select[aria-label="포메이션"]')
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, '4-4-2')
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })()`
    },
    { wait: { until: "document.querySelector('select[aria-label=\"포메이션\"]').value === '4-4-2'" } },
    CANDS_READY
  ]),
  photo('analysis', ['1304x800'], (theme) => [{ goto: url('tactics', themeQuery(theme)), fresh: true }, BOARD_READY, { click: { selector: '.sp-foot .btn', text: '전술 분석' } }, { wait: { until: "document.querySelector('.tactic-panel') !== null" } }]),
  photo('candidate-open', ['1304x800'], (theme) => [{ goto: url('tactics', themeQuery(theme)), fresh: true }, BOARD_READY, CANDS_READY, { click: '.sp-cand' }, PANEL_READY])
]

export default {
  unit: 'K',
  scenarios: [...keys, ...photos]
}
