/*
  단위 R(영입 후보의 추천 순서 보기: 왼쪽의 자리 카드와 조건, 머리 두 줄, 가장 추천하는 선수의 띠, 후보 줄 카드, 펼친 점수 풀이, 표 보기와의 이음, 좁은 창)의 시나리오.
  scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/R.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 rec-로 시작하는 것은 단언이고, photo-로 시작하는 것은 증거 사진이다.
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다.

  미리보기의 지어낸 자료를 쓴다(가장 급한 자리의 즉시 전력 6명, 전체 7명, 자리 묶음 9곳). 장면 열쇠: ?view=table(표 보기), ?theme=black.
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

const ROWS = "document.querySelectorAll('.tg-row')"
const BEST = "document.querySelector('.tg-best')"
const LIST_READY = { wait: { until: `${BEST} !== null && ${ROWS}.length >= 3`, timeout: 10000 } }
const TITLE = "document.querySelector('.tg-head-big').textContent.trim()"
/** 제목 끝의 선수 수('… 6명') */
const TITLE_COUNT = `parseInt(${TITLE}.match(/([\\d,]+)명$/)[1].replace(/,/g, ''), 10)`
const LINE = "document.querySelector('.tg-head-line').textContent.trim()"
const PANEL = "document.querySelector('.player-drawer')"
const PANEL_READY = { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null", timeout: 8000 } }
const VIEW = "document.querySelector('[aria-label=\"보기 방식\"] button[aria-pressed=\"true\"]').textContent.trim()"
const CARDS = "document.querySelectorAll('.tg-slot')"
const PICKED = "document.querySelector('.tg-slot[aria-pressed=\"true\"] .tg-slot-name')"
/** 고른 유형 칩의 글과 숫자 */
const KIND = "document.querySelector('.tg-kinds .chip[aria-pressed=\"true\"]')"
const KIND_COUNT = `parseInt(${KIND}.querySelector('.num').textContent.replace(/,/g, ''), 10)`
const DIALOG = "document.querySelector('dialog[open]')"
/** 띠와 줄의 추천 점수를 위에서부터 */
const SCORES = `[parseInt(${BEST}.querySelector('.tg-best-score').textContent, 10), ...[...${ROWS}].map((row) => parseInt(row.querySelector('.score-block').textContent, 10))]`
/** 띠와 줄의 주전 대비 글자를 위에서부터 */
const GAPS = `[[...${BEST}.querySelectorAll('.tg-best-why li')].find((li) => li.textContent.includes('주전 대비'))?.querySelector('b').textContent.trim() ?? '', ...[...${ROWS}].map((row) => row.querySelector('.tg-gap-num').textContent.trim())]`
/** 값을 React가 알아차리게 넣는다(막대, 고르기 칸, 글 칸) */
const setValue = (selector, value, kind = 'input') =>
  `(() => { const el = document.querySelector(${JSON.stringify(selector)}); const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(${JSON.stringify(kind)}, { bubbles: true })) })()`
const TOGGLE = (label) => `[...document.querySelectorAll('.tg-opts .ui-toggle-switch')].find((el) => el.textContent.includes(${JSON.stringify(label)}))`

const keys = [
  {
    // 처음 모습: 영입 후보는 추천 순서 보기로 열리고, 가장 급한 자리의 즉시 전력을 추천 점수 순으로 보인다
    name: 'rec-shape',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      LIST_READY,
      { assert: `${VIEW} === '추천 순서'`, message: '영입 후보는 추천 순서 보기로 열린다' },
      { assert: "[...document.querySelectorAll('[aria-label=\"보기 방식\"] button')].map((b) => b.textContent.trim()).join() === '추천 순서,표'", message: '보기 방식은 추천 순서와 표다' },
      { assert: "document.querySelector('.ptable') === null && document.querySelector('.ctx') === null", message: '추천 순서 보기에는 표와 맥락 줄이 없다' },
      // 왼쪽: 자리 카드
      { assert: `${CARDS}.length === 3 && ${CARDS}[0].getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.tg-slot[aria-pressed="true"]').length === 1`, message: '자리 카드는 급한 순으로 셋이고 가장 급한 자리가 골라져 있다' },
      { assert: `(() => { const needs = [...${CARDS}].map((card) => parseInt(card.querySelector('.tg-need-num').textContent, 10)); return needs.every((need, i) => i === 0 || need <= needs[i - 1]) })()`, message: '자리 카드는 보강 필요도가 높은 순이다' },
      { assert: `[...${CARDS}].every((card) => /보강 필요도 \\d+ /.test(card.getAttribute('aria-label')) && card.querySelector('.ui-tag') !== null && /^주전 /.test(card.querySelector('.tg-slot-sub').textContent.trim()))`, message: '자리 카드마다 필요도 숫자와 수준 낱말, 지금 주전이 적혀 있다' },
      { assert: "/^다른 자리 \\d+곳 더 보기$/.test(document.querySelector('.tg-slot-more .tg-wide-only').textContent.trim()) && document.querySelector('.tg-role') === null", message: '나머지 자리는 접혀 있고 역할 고르기는 펴기 전에는 보이지 않는다' },
      // 오른쪽: 머리 두 줄
      { assert: `${TITLE}.startsWith(${PICKED}.textContent.trim()) && / 즉시 전력 \\d+명$/.test(${TITLE})`, message: '제목이 고른 자리의 즉시 전력이 몇 명인지 말한다' },
      { assert: `${TITLE_COUNT} === ${KIND_COUNT} && ${KIND}.textContent.trim().startsWith('즉시 전력')`, message: '제목의 선수 수가 고른 유형 칩의 숫자와 같다' },
      { assert: `${TITLE_COUNT} === ${ROWS}.length + 1`, message: '후보가 여섯 명 이하이면 띠 한 명과 줄로 모두 보인다' },
      { assert: `/주전 .+\\(적합도 \\d+\\)보다 나은 선수(가 \\d+명 있습니다|는 없습니다)\\.$/.test(${LINE})`, message: '둘째 줄이 견주는 주전과 그보다 나은 선수 수를 말한다' },
      { assert: `(() => { const better = ${GAPS}.filter((gap) => gap.startsWith('+')).length; const said = ${LINE}.match(/선수가 (\\d+)명/); return said ? Number(said[1]) === better : better === 0 })()`, message: '나은 선수 수가 주전 대비가 +인 선수 수와 같다' },
      { assert: `${PICKED}.parentElement.querySelector('.tg-slot-sub').textContent.trim().replace(/^주전 /, '').replace(/ \\d+점$/, '') === ${LINE}.match(/주전 (.+)\\(적합도/)[1]`, message: '머리 문장의 주전이 고른 자리 카드의 주전과 같은 선수다' },
      // 띠와 줄
      { assert: `(() => { const scores = ${SCORES}; return scores.every((score, i) => i === 0 || score <= scores[i - 1]) })()`, message: '띠가 가장 높고 줄은 추천 점수가 높은 순이다' },
      { assert: `[...${ROWS}].map((row) => row.querySelector('.tg-rank').textContent.trim()).join() === [...${ROWS}].map((_, i) => String(i + 2)).join()`, message: '줄의 순위는 2부터 차례대로다' },
      { assert: `${HAS_SCORE_BLOCK} && ${SCORE_CENTERED}`, message: '영입 후보: 점수 색 칸의 숫자가 칸 한가운데에 있다(한쪽으로 쏠리지 않는다)' },
      { assert: `${BEST}.querySelector('.tg-best-label').textContent.trim() === '가장 추천' && ${BEST}.querySelector('.ui-tag') !== null && ${BEST}.querySelector('.tg-best-say').textContent.trim().length > 5`, message: '띠에 가장 추천, 등급, 한 줄 평가가 있다' },
      { assert: `[...${BEST}.querySelectorAll('.tg-best-why li')].map((li) => li.firstChild.textContent.trim()).join() === '주전 대비,이적료,주급'`, message: '띠의 까닭은 주전 대비, 이적료, 주급이다' },
      { assert: `${BEST}.querySelectorAll('.attr-pill').length <= 3 && [...${BEST}.querySelectorAll('.attr-pill .attr-chip')].every((chip) => Number(chip.textContent) >= 11)`, message: '띠의 강점은 셋까지이고 11 이상인 능력치다' },
      { assert: `[...${BEST}.querySelectorAll('.tg-best-acts .btn')].map((b) => b.textContent.trim()).join() === '선수 정보 보기,점수 풀이 보기'`, message: '띠의 단추는 선수 정보 보기와 점수 풀이 보기다' },
      { assert: `[...${ROWS}].every((row) => row.querySelector('.tg-say').textContent.trim().length > 5 && [...row.querySelectorAll('.tg-money span')].map((el) => el.textContent.trim()).join() === '이적료,주급' && row.querySelector('.tg-gap span').textContent.trim() === '주전 대비')`, message: '줄마다 한 줄 평가, 이적료, 주급, 주전 대비가 있다' },
      { assert: `[...${ROWS}].every((row) => { const gap = row.querySelector('.tg-gap'); const text = gap.querySelector('.tg-gap-num').textContent.trim(); return gap.dataset.sign === (text.startsWith('−') ? 'minus' : 'plus') })`, message: '주전 대비의 색 표시가 부호와 맞는다' },
      { assert: `[...${ROWS}].every((row) => !/어려/.test(row.querySelector('.tg-say').textContent))`, message: '줄에는 영입 현실성 표지를 달지 않는다(표와 같다)' },
      { assert: `[...${ROWS}].every((row) => /추천 점수 \\d+점/.test(row.getAttribute('aria-label')) && row.getAttribute('aria-label').endsWith('선수 정보 열기'))`, message: '줄의 낭독 이름이 추천 점수와 누르면 일어날 일을 말한다' },
      { assert: "document.querySelector('.tg-more') === null", message: '모두 보이면 더 보기 단추가 없다' },
      { assert: "document.querySelectorAll('.main [title]').length === 0", message: '기본 풍선(title)이 하나도 없다' },
      // 왼쪽 칸이 한 화면에 다 들어온다(스크롤 없이 조건을 고른다)
      { assert: "(() => { const side = document.querySelector('.tg-side'); return side.scrollHeight <= side.clientHeight + 1 })()", message: '1304×800: 왼쪽 칸(자리 카드와 조건)이 스크롤 없이 다 보인다' },
      { shot: 'shape' }
    ]
  },
  {
    // 자리 고르기: 카드를 누르면 그 자리의 후보로 바뀐다. 나머지 자리를 펴면 역할로 직접 찾기도 나온다
    name: 'rec-slot',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      LIST_READY,
      { eval: `window.__first = ${TITLE}` },
      { click: { selector: '.tg-slot', nth: 1 } },
      { wait: { until: `${CARDS}[1].getAttribute('aria-pressed') === 'true' && ${TITLE} !== window.__first`, timeout: 8000 } },
      { assert: `document.querySelectorAll('.tg-slot[aria-pressed="true"]').length === 1 && ${TITLE}.startsWith(${CARDS}[1].querySelector('.tg-slot-name').textContent.trim())`, message: '다른 자리 카드를 누르면 그 자리 하나만 골라지고 제목이 그 자리로 바뀐다' },
      { eval: `window.__more = parseInt(document.querySelector('.tg-slot-more .tg-wide-only').textContent.match(/\\d+/)[0], 10)` },
      { click: '.tg-slot-more' },
      { wait: { until: `${CARDS}.length > 3` } },
      { assert: `${CARDS}.length === 3 + window.__more && document.querySelector('.tg-slot-more').textContent.trim() === '급한 자리만 보기' && document.querySelector('.tg-slot-more').getAttribute('aria-expanded') === 'true'`, message: '다른 자리 더 보기를 누르면 모든 자리 카드가 보인다' },
      { assert: `(() => { const needs = [...${CARDS}].map((card) => parseInt(card.querySelector('.tg-need-num').textContent, 10)); return needs.every((need, i) => i === 0 || need <= needs[i - 1]) })()`, message: '펼친 자리 카드도 보강 필요도가 높은 순이다' },
      { assert: "document.querySelector('.tg-role select').value === '' && document.querySelector('.tg-role select option').textContent.trim() === '자리로 찾는 중'", message: '펴면 역할로 직접 찾기가 보이고 지금은 자리로 찾는 중이다' },
      // 역할로 직접 찾기
      { eval: "window.__role = document.querySelectorAll('.tg-role select option')[1].value; window.__roleLabel = document.querySelectorAll('.tg-role select option')[1].textContent.trim()" },
      { eval: `(() => { const el = document.querySelector('.tg-role select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, window.__role); el.dispatchEvent(new Event('change', { bubbles: true })) })()` },
      { wait: { until: `document.querySelectorAll('.tg-slot[aria-pressed="true"]').length === 0 && ${TITLE}.startsWith(window.__roleLabel)`, timeout: 8000 } },
      { assert: "document.querySelector('.tg-role select').value === window.__role && [...document.querySelectorAll('.tg-role select option')].every((o) => o.value !== '')", message: '역할을 고르면 자리 카드가 모두 풀리고 역할 칸이 그 역할이다' },
      { assert: `${TOGGLE('뛸 수 있는 선수만')}.textContent.includes('이 역할의 자리에서')`, message: '역할로 찾는 동안 조건의 말이 이 역할의 자리로 바뀐다' },
      // 다시 자리로
      { click: { selector: '.tg-slot', nth: 0 } },
      { wait: { until: `${CARDS}[0].getAttribute('aria-pressed') === 'true' && ${TITLE} === window.__first`, timeout: 8000 } },
      { assert: `${TOGGLE('뛸 수 있는 선수만')}.textContent.includes('이 자리를')`, message: '자리 카드를 누르면 다시 자리로 찾는다' },
      { click: '.tg-slot-more' },
      { wait: { until: `${CARDS}.length === 3` } },
      { assert: "document.querySelector('.tg-role') === null", message: '급한 자리만 보기를 누르면 처음 모습으로 접힌다' }
    ]
  },
  {
    // 조건: 유형 칩, 나이 막대, 켬/끔, 이름 찾기, 조건 모두 풀기, 더 보기
    name: 'rec-conditions',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      LIST_READY,
      { eval: `window.__starter = ${TITLE_COUNT}` },
      { click: { selector: '.tg-kinds .chip', text: '전체' } },
      { wait: { until: `/ 후보 \\d+명$/.test(${TITLE})`, timeout: 8000 } },
      { assert: `${TITLE_COUNT} === ${KIND_COUNT} && ${TITLE_COUNT} >= window.__starter`, message: '전체 칩을 누르면 제목이 후보 수로 바뀌고 칩의 숫자와 같다' },
      // 여섯 명을 넘으면 더 보기
      { assert: `${TITLE_COUNT} <= 6 || (${ROWS}.length === 5 && /^후보 \\d+명 더 보기$/.test(document.querySelector('.tg-more').textContent.trim()))`, message: '후보가 여섯 명을 넘으면 처음에는 여섯 명만 보이고 더 보기 단추가 있다' },
      { eval: "document.querySelector('.tg-more')?.click()" },
      { wait: { until: `${ROWS}.length + 1 === Math.min(${TITLE_COUNT}, 16)` } },
      { assert: `(() => { const scores = ${SCORES}; return scores.every((score, i) => i === 0 || score <= scores[i - 1]) })()`, message: '더 본 뒤에도 추천 점수가 높은 순이다' },
      { assert: "document.querySelector('.tg-reset') === null", message: '조건이 처음 값이면 조건 모두 풀기가 없다' },
      // 나이 막대: 처음에는 제한 없음. 화살표로 한 칸 내리면 45세 이하
      { assert: "document.querySelector('.tg-range').getAttribute('aria-valuetext') === '제한 없음' && document.querySelector('.tg-age-word').textContent.trim() === '제한 없음'", message: '나이는 처음에 제한 없음이다' },
      { eval: "document.querySelector('.tg-range').focus()" },
      { key: 'ArrowLeft' },
      { wait: { until: "document.querySelector('.tg-age-word').textContent.trim() === '45세 이하'" } },
      { assert: "document.querySelector('.tg-range').getAttribute('aria-valuetext') === '45세 이하' && document.querySelector('.tg-reset') !== null", message: '키보드로 나이를 내리면 말과 낭독 값이 따라 바뀌고 조건 모두 풀기가 나온다' },
      { eval: setValue('.tg-range', '23') },
      { wait: { until: `document.querySelector('.tg-age-word').textContent.trim() === '23세 이하' && ${TITLE_COUNT} < window.__starter`, timeout: 8000 } },
      { assert: `[${BEST} ? parseInt(${BEST}.querySelector('.tg-best-meta').textContent, 10) : 0, ...[...${ROWS}].map((row) => parseInt(row.querySelector('.tg-meta').textContent, 10))].every((age) => age <= 23)`, message: '나이를 23세 이하로 내리면 그 나이까지만 보인다' },
      // 켬/끔
      { eval: `${TOGGLE('계약이 1년 안에')}.click()` },
      { wait: { until: `${TOGGLE('계약이 1년 안에')}.getAttribute('aria-checked') === 'true'` } },
      { wait: 600 },
      { assert: `${BEST} !== null || document.querySelector('.tg-empty .ui-empty') !== null`, message: '조건을 켜면 맞는 선수가 보이거나 빈 화면 한 줄이 보인다' },
      { click: '.tg-reset' },
      { wait: { until: `document.querySelector('.tg-reset') === null && ${TITLE_COUNT} === ${KIND_COUNT}`, timeout: 8000 } },
      { assert: `document.querySelector('.tg-age-word').textContent.trim() === '제한 없음' && ${TOGGLE('계약이 1년 안에')}.getAttribute('aria-checked') === 'false' && ${TOGGLE('뛸 수 있는 선수만')}.getAttribute('aria-checked') === 'true'`, message: '조건 모두 풀기를 누르면 나이와 켬/끔이 처음 값으로 돌아간다' },
      // 조건에 맞는 선수가 없을 때: 빈 화면 한 줄과 유형을 전체로 바꾸는 단추
      { click: { selector: '.tg-kinds .chip', text: '유망주' } },
      { eval: setValue('.tg-range', '16') },
      { wait: { until: "document.querySelector('.tg-empty .ui-empty') !== null", timeout: 8000 } },
      { assert: `/ 유망주 0명$/.test(${TITLE}) && document.querySelector('.tg-empty .btn').textContent.trim() === '유형을 전체로 바꾸기'`, message: '맞는 선수가 없으면 제목이 0명이고 유형을 전체로 바꾸는 단추가 있다' },
      { click: '.tg-empty .btn' },
      { wait: { until: `${KIND}.textContent.trim().startsWith('전체')`, timeout: 8000 } },
      { click: '.tg-reset' },
      { wait: { until: `${BEST} !== null && document.querySelector('.tg-reset') === null`, timeout: 8000 } },
      // 이름으로 찾기
      { eval: `window.__name = ${ROWS}[0].querySelector('.tg-name').textContent.trim()` },
      { eval: `(() => { const el = document.querySelector('.tg-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, window.__name.slice(0, 3)); el.dispatchEvent(new Event('input', { bubbles: true })) })()` },
      { wait: { until: `${TITLE}.startsWith('이름이 맞는 선수')`, timeout: 8000 } },
      { assert: `[${BEST}.querySelector('.tg-best-big').textContent, ...[...${ROWS}].map((row) => row.querySelector('.tg-name').textContent)].some((name) => name.trim() === window.__name)`, message: '이름으로 찾으면 제목이 이름이 맞는 선수 수이고 그 선수가 보인다' }
    ]
  },
  {
    // 줄을 누르면 선수 정보 창이 목록 옆에 붙는다. 붙은 동안 줄이 넘치지 않는다. 다시 누르면 닫힌다. 띠의 단추와 키보드로도 연다
    name: 'rec-open',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      LIST_READY,
      { assert: `[...${ROWS}].every((row) => row.querySelector('.tg-say').getBoundingClientRect().width > 100 && row.querySelector('.tg-wage').getBoundingClientRect().width > 0)`, message: '창이 없을 때는 한 줄 평가와 주급이 보인다' },
      { eval: `window.__picked = ${ROWS}[1].querySelector('.tg-name').textContent.trim()` },
      { click: { selector: '.tg-row', nth: 1 } },
      PANEL_READY,
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null && document.querySelector('.pl-host .player-drawer') === null", message: '1304×800: 선수 정보 창이 목록 옆에 붙는다' },
      { assert: `${PANEL}.textContent.includes(window.__picked) && ${ROWS}[1].getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.tg-row[aria-pressed="true"]').length === 1`, message: '누른 선수의 창이 열리고 그 줄 하나만 고른 모양이다' },
      { assert: "document.querySelector('.pl-basis').textContent.includes('기준')", message: '창의 기준 한 줄이 이 자리 역할로 지금 주전과 견준다' },
      { assert: `(() => { const gap = ${ROWS}[1].querySelector('.tg-gap-num').textContent.trim().replace(/^[+−]/, ''); return document.querySelector('.pl-basis').textContent.includes(gap + '점') })()`, message: '창의 기준 한 줄과 줄의 주전 대비가 같은 숫자다' },
      { assert: `[...${ROWS}].every((row) => row.scrollWidth <= row.clientWidth + 1 && row.querySelector('.tg-name').getBoundingClientRect().width > 60) && document.querySelector('.tg-list').scrollWidth <= document.querySelector('.tg-list').clientWidth + 1`, message: '창이 붙어도 줄이 가로로 넘치지 않고 이름이 보인다' },
      { assert: `[...${ROWS}].every((row) => row.querySelector('.tg-gap-num').getBoundingClientRect().width > 0 && row.querySelector('.tg-money').getBoundingClientRect().width > 0)`, message: '창이 붙어도 이적료와 주전 대비는 남는다' },
      { assert: `${BEST}.scrollWidth <= ${BEST}.clientWidth + 1 && [...${BEST}.querySelectorAll('.tg-best-acts .btn')].every((b) => { const box = b.getBoundingClientRect(); const band = ${BEST}.getBoundingClientRect(); return box.width > 0 && box.left >= band.left && box.right <= band.right })`, message: '창이 붙어도 띠의 단추 둘이 띠 안에 다 보인다' },
      { shot: 'open' },
      // 다른 줄을 누르면 그 선수로 바뀌고, 같은 줄을 다시 누르면 닫힌다
      { click: { selector: '.tg-row', nth: 0 } },
      { wait: { until: `${ROWS}[0].getAttribute('aria-pressed') === 'true'` } },
      { assert: `${PANEL} !== null && document.querySelectorAll('.tg-row[aria-pressed="true"]').length === 1`, message: '다른 줄을 누르면 창이 그 선수로 바뀐다' },
      { click: { selector: '.tg-row', nth: 0 } },
      { wait: { until: `${PANEL} === null` } },
      { assert: "document.querySelectorAll('.tg-row[aria-pressed=\"true\"]').length === 0", message: '같은 줄을 다시 누르면 창이 닫힌다' },
      // 띠의 단추
      { eval: `window.__best = ${BEST}.querySelector('.tg-best-big').textContent.trim()` },
      { click: { selector: '.tg-best-acts .btn', text: '선수 정보 보기' } },
      PANEL_READY,
      { assert: `${PANEL}.textContent.includes(window.__best) && ${BEST}.dataset.open === 'true' && document.querySelectorAll('.tg-row[aria-pressed="true"]').length === 0`, message: '띠의 선수 정보 보기를 누르면 가장 추천하는 선수의 창이 열리고 띠에 표시가 생긴다' },
      { key: 'Escape' },
      { wait: { until: `${PANEL} === null` } },
      // 키보드: 줄은 단추라 Tab으로 닿고 Enter로 연다
      { eval: `${ROWS}[2].focus()` },
      { key: 'Enter' },
      PANEL_READY,
      { assert: `${ROWS}[2].getAttribute('aria-pressed') === 'true'`, message: '키보드(Enter)로도 줄의 선수를 연다' },
      { key: 'Escape' },
      { wait: { until: `${PANEL} === null` } }
    ]
  },
  {
    // 점수 풀이: 줄 끝의 단추나 띠의 단추로 편다. 한 번에 한 선수만. 계산 방법은 창으로
    name: 'rec-detail',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      LIST_READY,
      { assert: "document.querySelector('.tg-detail') === null && [...document.querySelectorAll('.tg-expand')].every((b) => b.getAttribute('aria-expanded') === 'false')", message: '처음에는 펼친 점수 풀이가 없다' },
      { eval: `window.__name = ${ROWS}[0].querySelector('.tg-name').textContent.trim(); window.__total = ${ROWS}[0].querySelector('.score-block').textContent.trim()` },
      { click: { selector: '.tg-expand', nth: 0 } },
      { wait: { until: "document.querySelector('.tg-detail .bd-body') !== null" } },
      { assert: "document.querySelectorAll('.tg-detail').length === 1 && document.querySelectorAll('.tg-expand')[0].getAttribute('aria-expanded') === 'true'", message: '줄 끝의 단추를 누르면 그 줄 아래에 점수 풀이가 펴진다' },
      { assert: "document.querySelector('.tg-item .tg-detail .bd-title').textContent.includes(window.__name) && Math.round(parseFloat(document.querySelector('.tg-detail .bd-total').textContent)) === Number(window.__total)", message: '펼친 풀이가 그 선수의 것이고 총점이 줄의 점수와 같다' },
      { assert: "document.querySelectorAll('.tg-detail .bd-row').length === 6 && document.querySelector('.tg-detail .bd-formula') !== null", message: '풀이에 항목 여섯 줄과 합계식이 있다' },
      { assert: "document.querySelectorAll('.tg-expand')[0].getAttribute('aria-label').endsWith('점수 풀이 접기')", message: '펼친 단추의 낭독 이름이 접기로 바뀐다' },
      { shot: 'detail' },
      // 다른 줄을 펴면 앞의 것은 접힌다
      { click: { selector: '.tg-expand', nth: 1 } },
      { wait: { until: "document.querySelectorAll('.tg-expand')[1].getAttribute('aria-expanded') === 'true'" } },
      { assert: "document.querySelectorAll('.tg-detail').length === 1 && document.querySelectorAll('.tg-expand')[0].getAttribute('aria-expanded') === 'false'", message: '점수 풀이는 한 번에 한 선수만 펴진다' },
      // 계산 방법 창
      { assert: "!document.body.textContent.includes('표준편차')", message: '창을 열기 전에는 어려운 통계 말(표준편차)이 화면에 없다' },
      { click: '.tg-detail .bd-more' },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${DIALOG}.textContent.includes('표준편차') && ${DIALOG}.textContent.includes('상위 5%는 강력 추천')`, message: '풀이의 계산 방법 단추가 계산 방법 창을 연다' },
      { key: 'Escape' },
      { wait: { until: `${DIALOG} === null` } },
      { assert: "document.activeElement === document.querySelector('.tg-detail .bd-more')", message: '창을 닫으면 초점이 계산 방법 단추로 돌아간다' },
      // 풀이의 접는 단추
      { click: '.tg-detail .bd-toggle' },
      { wait: { until: "document.querySelector('.tg-detail') === null" } },
      { assert: "[...document.querySelectorAll('.tg-expand')].every((b) => b.getAttribute('aria-expanded') === 'false')", message: '풀이의 접는 단추를 누르면 닫힌다' },
      // 띠의 점수 풀이 보기
      { click: { selector: '.tg-best-acts .btn', text: '점수 풀이 보기' } },
      { wait: { until: "document.querySelector('.tg-detail .bd-body') !== null" } },
      { assert: `document.querySelector('.tg-detail .bd-title').textContent.includes(${BEST}.querySelector('.tg-best-big').textContent.trim()) && document.querySelector('.tg-best-acts .btn[aria-expanded]').textContent.trim() === '점수 풀이 접기'`, message: '띠의 점수 풀이 보기를 누르면 가장 추천하는 선수의 풀이가 띠 아래에 펴진다' },
      { assert: `${BEST}.nextElementSibling.classList.contains('tg-detail')`, message: '띠의 풀이는 띠 바로 아래에 놓인다' },
      { click: { selector: '.tg-best-acts .btn', text: '점수 풀이 접기' } },
      { wait: { until: "document.querySelector('.tg-detail') === null" } },
      // 머리의 점수 계산 방법
      { click: { selector: '.page-head .btn', text: '점수 계산 방법' } },
      { wait: { until: `${DIALOG} !== null` } },
      { assert: `${DIALOG}.textContent.includes('점수의 짜임') && ${DIALOG}.contains(document.activeElement)`, message: '머리의 점수 계산 방법 단추가 같은 창을 연다' },
      { key: 'Escape' },
      { wait: { until: `${DIALOG} === null` } },
      // 조건을 바꾸면 펼친 풀이가 접힌다
      { click: { selector: '.tg-expand', nth: 0 } },
      { wait: { until: "document.querySelector('.tg-detail') !== null" } },
      { click: { selector: '.tg-kinds .chip', text: '전체' } },
      { wait: { until: `/ 후보 \\d+명$/.test(${TITLE})`, timeout: 8000 } },
      { assert: "document.querySelector('.tg-detail') === null", message: '유형을 바꾸면 펼친 풀이가 접힌다' }
    ]
  },
  {
    // 표 보기와의 이음: 고른 자리와 유형, 조건이 두 보기에 똑같이 걸린다
    name: 'rec-table',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('targets')),
      LIST_READY,
      { click: { selector: '.tg-slot', nth: 1 } },
      { wait: { until: `${CARDS}[1].getAttribute('aria-pressed') === 'true'` } },
      { click: { selector: '.tg-kinds .chip', text: '전체' } },
      { wait: { until: `/ 후보 \\d+명$/.test(${TITLE})`, timeout: 8000 } },
      { eval: setValue('.tg-range', '30') },
      { wait: { until: "document.querySelector('.tg-age-word').textContent.trim() === '30세 이하'" } },
      { wait: 500 },
      { eval: `window.__slot = ${PICKED}.textContent.trim(); window.__count = ${TITLE_COUNT}` },
      { click: { selector: '[aria-label="보기 방식"] button', text: '표' } },
      { wait: { until: "document.querySelector('.ctx-slot-name') !== null && (document.querySelectorAll('.ptable tbody tr.row').length > 0 || document.querySelector('.table-empty') !== null)", timeout: 8000 } },
      { assert: "document.querySelector('.tg-body') === null && document.querySelector('.ctx-slot-name').textContent.trim() === window.__slot", message: '표 보기로 바꾸면 줄 카드가 없고 맥락 줄의 자리가 고른 자리 그대로다' },
      { assert: "document.querySelector('[aria-label=\"유형\"] .chip[aria-pressed=\"true\"]').textContent.trim().startsWith('전체') && document.querySelector('input[aria-label=\"나이 상한\"]').value === '30'", message: '표 보기에도 유형과 나이 조건이 그대로다' },
      { assert: "document.querySelectorAll('.ptable tbody tr.row').length === window.__count", message: '표의 줄 수가 추천 순서 보기의 후보 수와 같다' },
      { assert: "[...document.querySelectorAll('.page-head .btn')].every((b) => b.textContent.trim() !== '점수 계산 방법')", message: '표 보기의 머리에는 점수 계산 방법 단추가 없다(표 위의 점수 풀이가 연다)' },
      { click: { selector: '[aria-label="보기 방식"] button', text: '추천 순서' } },
      { wait: { until: `${BEST} !== null || document.querySelector('.tg-empty') !== null`, timeout: 8000 } },
      { assert: `${PICKED}.textContent.trim() === window.__slot && ${KIND}.textContent.trim().startsWith('전체') && document.querySelector('.tg-age-word').textContent.trim() === '30세 이하' && ${TITLE_COUNT} === window.__count`, message: '추천 순서로 돌아와도 자리와 유형, 조건이 그대로다' },
      // 다른 화면에 갔다 와도 보기 방식이 남는다
      { click: { selector: '[aria-label="보기 방식"] button', text: '표' } },
      { wait: { until: "document.querySelector('.ctx-slot-name') !== null" } },
      { eval: "location.hash = '#squad'" },
      { wait: { until: "document.querySelector('.squad-list') !== null", timeout: 8000 } },
      { eval: "location.hash = '#targets'" },
      { wait: { until: "document.querySelector('.ctx-slot-name') !== null", timeout: 8000 } },
      { assert: `${VIEW} === '표'`, message: '다른 화면에 갔다 와도 고른 보기 방식(표)이 남는다' }
    ]
  },
  {
    // 좁은 창: 960px에서는 주급과 한 줄 평가가 차례로 숨고, 900px 아래에서는 왼쪽 칸이 위로 올라가며 보는 자리 카드 하나만 남는다
    name: 'rec-narrow',
    viewport: '960x700',
    steps: [
      ...FRESH(url('targets')),
      LIST_READY,
      { assert: 'document.documentElement.scrollWidth <= innerWidth + 1', message: '960×700: 가로로 넘치지 않는다' },
      { assert: `[...${ROWS}].every((row) => row.scrollWidth <= row.clientWidth + 1 && row.querySelector('.tg-name').getBoundingClientRect().width > 60)`, message: '960×700: 줄이 가로로 넘치지 않고 이름이 보인다' },
      { assert: `(() => { const side = document.querySelector('.tg-side').getBoundingClientRect(); const list = document.querySelector('.tg-list').getBoundingClientRect(); return side.right <= list.left + 1 && ${CARDS}.length === 3 })()`, message: '960×700: 왼쪽 칸이 목록 옆에 있고 자리 카드 셋이 보인다' },
      { assert: `${BEST}.scrollWidth <= ${BEST}.clientWidth + 1`, message: '960×700: 띠가 가로로 넘치지 않는다' },
      { click: '.tg-row' },
      PANEL_READY,
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null && getComputedStyle(document.querySelector('.table-wrap > .player-drawer')).position === 'fixed'", message: '960×700: 줄을 누르면 선수 정보 창이 오른쪽에 얹힌다' },
      { key: 'Escape' },
      { wait: { until: `${PANEL} === null` } },
      { shot: '960' },
      { viewport: '380x700' },
      { wait: 500 },
      { assert: 'document.documentElement.scrollWidth <= innerWidth + 1', message: '380×700: 가로로 넘치지 않는다' },
      { assert: `[...${CARDS}].filter((card) => card.getBoundingClientRect().height > 0).length === 1 && ${PICKED}.getBoundingClientRect().height > 0`, message: '380×700: 자리 카드는 보는 자리 하나만 남는다' },
      { assert: "(() => { const wide = document.querySelector('.tg-slot-more .tg-wide-only'); const narrow = document.querySelector('.tg-slot-more .tg-narrow-only'); return wide.getBoundingClientRect().width === 0 && /^다른 자리 \\d+곳 더 보기$/.test(narrow.textContent.trim()) && parseInt(narrow.textContent.match(/\\d+/)[0], 10) === parseInt(wide.textContent.match(/\\d+/)[0], 10) + 2 })()", message: '380×700: 더 보기 단추가 숨은 자리 수(보는 자리를 뺀 나머지)를 말한다' },
      { assert: `(() => { const side = document.querySelector('.tg-side').getBoundingClientRect(); const list = document.querySelector('.tg-list').getBoundingClientRect(); return list.top >= side.bottom - 1 })()`, message: '380×700: 왼쪽 칸이 목록 위로 올라간다' },
      { assert: `(() => { const band = ${BEST}.getBoundingClientRect(); return band.left >= 0 && band.right <= innerWidth + 1 && [...${ROWS}].every((row) => { const box = row.getBoundingClientRect(); return box.right <= innerWidth && row.querySelector('.tg-name').getBoundingClientRect().width > 40 && row.querySelector('.tg-gap-num').getBoundingClientRect().width > 0 }) })()`, message: '380×700: 띠와 줄이 창 안에 들어가고 이름과 주전 대비가 보인다' },
      { click: '.tg-slot-more' },
      { wait: { until: `[...${CARDS}].filter((card) => card.getBoundingClientRect().height > 0).length > 3` } },
      { assert: `[...${CARDS}].every((card) => card.getBoundingClientRect().height > 0) && document.documentElement.scrollWidth <= innerWidth + 1`, message: '380×700: 더 보기를 누르면 모든 자리 카드가 보인다' },
      { shot: '380' },
      { viewport: '1304x800' },
      { wait: 300 }
    ]
  },
  {
    // 재기: 두 테마에서 대비 미달 0, 가장 작은 글자 12.5px, 굵기 사다리 밖 없음, 흐린 작은 글자 없음, 가로 넘침 없음
    name: 'rec-audit',
    steps: THEMES.flatMap((theme) => [
      { viewport: '1304x800' },
      ...FRESH(url('targets', themeQuery(theme))),
      LIST_READY,
      { wait: 300 },
      { assert: RUN_AUDIT, message: `${theme}: 재는 식을 돌렸다` },
      { measure: { name: `audit-${theme}`, eval: '({ contrastFails: window.__audit.contrastFails, list: window.__audit.contrastFailList, contrastMin: window.__audit.contrastMin, minFontPx: window.__audit.minFontPx, smallDimText: window.__audit.smallDimText, smallColorNoIcon: window.__audit.smallColorNoIcon, off: window.__audit.weights.offLadder, overflowX: window.__audit.overflowX })' } },
      { assert: 'window.__audit.contrastFails === 0', message: `${theme}: 글자 대비 4.5 미만이 0이다` },
      { assert: 'window.__audit.minFontPx >= 12.5', message: `${theme}: 가장 작은 글자가 12.5px 이상이다` },
      { assert: 'window.__audit.weights.offLadder.length === 0', message: `${theme}: 굵기가 400·600·700·800 밖인 글자가 없다` },
      { assert: 'window.__audit.smallDimText === 0', message: `${theme}: 12.5px 이하의 흐린 글자(--text-3)가 없다` },
      { assert: 'window.__audit.overflowX === 0', message: `${theme}: 문서의 가로 넘침이 없다` },
      // 자리를 모두 펴고, 풀이를 펴고, 창을 연 채로도 같다
      { click: '.tg-slot-more' },
      { click: { selector: '.tg-expand', nth: 0 } },
      { wait: { until: "document.querySelector('.tg-detail .bd-body') !== null" } },
      { click: { selector: '.tg-row', nth: 1 } },
      PANEL_READY,
      { assert: RUN_AUDIT, message: `${theme}: 풀이와 창을 연 채 재는 식을 돌렸다` },
      { measure: { name: `audit-open-${theme}`, eval: '({ contrastFails: window.__audit.contrastFails, list: window.__audit.contrastFailList, minFontPx: window.__audit.minFontPx, overflowX: window.__audit.overflowX })' } },
      { assert: 'window.__audit.contrastFails === 0 && window.__audit.minFontPx >= 12.5 && window.__audit.overflowX === 0', message: `${theme}: 풀이와 창을 연 채로도 대비 미달이 0이고 글자가 12.5px 이상이다` },
      // 좁은 창
      { key: 'Escape' },
      { viewport: '380x700' },
      { wait: 500 },
      { assert: RUN_AUDIT, message: `${theme}: 380px에서 재는 식을 돌렸다` },
      { measure: { name: `audit-380-${theme}`, eval: '({ contrastFails: window.__audit.contrastFails, list: window.__audit.contrastFailList, minFontPx: window.__audit.minFontPx, overflowX: window.__audit.overflowX })' } },
      { assert: 'window.__audit.contrastFails === 0 && window.__audit.minFontPx >= 12.5 && window.__audit.overflowX === 0', message: `${theme}: 380px에서도 대비 미달이 0이고 가로 넘침이 없다` },
      { viewport: '1304x800' }
    ])
  }
]

/** 걸음을 크기 × 테마마다 되풀이해 사진 한 묶음(scenario)으로 만든다 */
const photo = (name, sizes, make) => ({
  name: `photo-${name}`,
  steps: sizes.flatMap((size) => THEMES.flatMap((theme) => [{ viewport: size }, ...make(theme), { wait: 200 }, { shot: `${size}-${theme}` }]))
})

const photos = [
  photo('list', ['1304x800', '960x700', '380x700'], (theme) => [{ goto: url('targets', themeQuery(theme)), fresh: true }, LIST_READY]),
  photo('list-open', ['1304x800'], (theme) => [{ goto: url('targets', themeQuery(theme)), fresh: true }, LIST_READY, { click: { selector: '.tg-row', nth: 1 } }, PANEL_READY]),
  photo('list-detail', ['1304x800'], (theme) => [{ goto: url('targets', themeQuery(theme)), fresh: true }, LIST_READY, { click: { selector: '.tg-expand', nth: 0 } }, { wait: { until: "document.querySelector('.tg-detail .bd-body') !== null" } }])
]

export default {
  unit: 'R',
  scenarios: [...keys, ...photos]
}
