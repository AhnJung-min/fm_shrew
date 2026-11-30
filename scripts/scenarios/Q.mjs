/*
  단위 Q(스쿼드의 선수 목록: 요약 네 칸, 줄 카드, 줄 묶음, 걸러 보기와 정렬, 선수 정보 창과의 이음, 좁은 창)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/Q.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 list-로 시작하는 것은 단언이고, photo-로 시작하는 것은 증거 사진이다.
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다.

  미리보기의 지어낸 자료를 쓴다(내 팀 24명). 장면 열쇠: ?view=table(표 보기), ?theme=black.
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

const ROWS = "document.querySelectorAll('.sl-row')"
const LIST_READY = { wait: { until: `${ROWS}.length > 10`, timeout: 10000 } }
const PANEL = "document.querySelector('.player-drawer')"
const PANEL_READY = { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null", timeout: 8000 } }
const VIEW = "document.querySelector('[aria-label=\"보기 방식\"] button[aria-pressed=\"true\"]').textContent.trim()"
/** 요약 칸의 숫자(차례대로: 선수 수, 주전 평균 적합도, 곧 끝나는 계약, 성장 여지) */
const TILE_NUMS = "[...document.querySelectorAll('.sl-tile .sl-tile-num')].map((el) => parseInt(el.textContent, 10))"
const HEAD_COUNT = "document.querySelector('.page-head .page-sub.num').textContent.trim()"

const keys = [
  {
    // 처음 모습: 스쿼드는 선수 목록으로 열리고, 요약 네 칸과 줄 묶음 넷, 선수마다 한 줄이 있다
    name: 'list-shape',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      LIST_READY,
      { assert: `${VIEW} === '선수 목록'`, message: '스쿼드는 선수 목록 보기로 열린다' },
      { assert: "[...document.querySelectorAll('[aria-label=\"보기 방식\"] button')].map((b) => b.textContent.trim()).join() === '선수 목록,표,뎁스 차트'", message: '보기 방식은 선수 목록, 표, 뎁스 차트다' },
      { assert: `${ROWS}.length === 24 && ${HEAD_COUNT} === '선수 24명'`, message: '선수 24명이 한 줄씩이고 머리에 선수 수가 적혀 있다' },
      { assert: "[...document.querySelectorAll('.sl-group-title')].map((el) => el.firstChild.textContent.trim()).join() === '골키퍼,수비,미드필더,공격'", message: '줄 묶음은 골키퍼, 수비, 미드필더, 공격 순이다' },
      {
        assert: "[...document.querySelectorAll('.sl-group')].every((group) => parseInt(group.querySelector('.sl-group-title span').textContent, 10) === group.querySelectorAll('.sl-row').length)",
        message: '묶음 제목의 인원이 그 묶음의 줄 수와 같다'
      },
      {
        assert: "(() => { const chips = [...document.querySelectorAll('[aria-label=\"줄 묶음\"] .chip')].map((el) => parseInt(el.querySelector('.num').textContent, 10)); const groups = [...document.querySelectorAll('.sl-group')].map((g) => g.querySelectorAll('.sl-row').length); return chips[0] === 24 && chips.slice(1).join() === groups.join() })()",
        message: '줄 묶음 칩의 숫자가 전체 인원, 묶음마다의 인원과 같다'
      },
      { assert: "document.querySelectorAll('.sl-tile').length === 4 && document.querySelectorAll('button.sl-tile').length === 2", message: '요약은 네 칸이고 뒤의 두 칸은 누르는 칸이다' },
      { assert: `${TILE_NUMS}[0] === 24 && ${TILE_NUMS}[2] === document.querySelectorAll('.sl-until[data-soon="true"]').length`, message: '요약의 선수 수와 곧 끝나는 계약 수가 목록과 맞는다' },
      { assert: `${TILE_NUMS}[3] === [...${ROWS}].filter((row) => [...row.querySelectorAll('.ui-tag')].some((tag) => tag.textContent.trim() === '성장 여지')).length`, message: '요약의 성장 여지 수가 표지가 붙은 줄 수와 같다' },
      {
        assert: `[...${ROWS}].every((row) => { const block = row.querySelector('.score-block'); const shown = parseInt(block.textContent, 10); const kind = block.dataset.kind; return kind === 'bad' ? [...row.querySelectorAll('.ui-tag')].some((tag) => tag.textContent.trim() === '약한 자리') : kind === (shown >= 80 ? 'top' : shown >= 70 ? 'good' : 'rest') })`,
        message: '점수 색 칸의 색이 보이는 숫자와 맞고(80 이상, 70 이상, 그 아래), 붉은 칸에는 약한 자리 표지가 있다'
      },
      { assert: `[...${ROWS}].every((row) => row.querySelectorAll('.attr-pill').length <= 3 && [...row.querySelectorAll('.attr-pill .attr-chip')].every((chip) => Number(chip.textContent) >= 11))`, message: '강점은 셋까지이고 11 이상인 능력치다' },
      { assert: `${HAS_SCORE_BLOCK} && ${SCORE_CENTERED}`, message: '스쿼드 선수 목록: 점수 색 칸의 숫자가 칸 한가운데에 있다(한쪽으로 쏠리지 않는다)' },
      {
        assert: `[...${ROWS}].every((row) => { const box = row.querySelector('.sl-chips').getBoundingClientRect(); return [...row.querySelectorAll('.attr-pill')].every((chip) => { const b = chip.getBoundingClientRect(); return b.top >= box.bottom || (b.left >= box.left - 0.5 && b.right <= box.right + 0.5) }) })`,
        message: '강점 칩이 중간에서 잘리지 않는다(칸에 다 못 들어가는 칩은 통째로 가려진다)'
      },
      { assert: `[...${ROWS}].every((row) => /적합도 \\d+점/.test(row.getAttribute('aria-label')) && row.getAttribute('aria-label').endsWith('선수 정보 열기'))`, message: '줄의 낭독 이름이 적합도와 누르면 일어날 일을 말한다' },
      { assert: "document.querySelectorAll('.main [title]').length === 0", message: '기본 풍선(title)이 하나도 없다' },
      { shot: 'shape' }
    ]
  },
  {
    // 요약 칸으로 걸러 보기: 누르면 그 선수만, 다시 누르면 모두. 머리의 인원이 따라 바뀐다
    name: 'list-filter',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      LIST_READY,
      { eval: `window.__soon = ${TILE_NUMS}[2]; window.__growth = ${TILE_NUMS}[3]` },
      { click: '.sl-tile[data-tone="warn"]' },
      { wait: { until: `${ROWS}.length === window.__soon` } },
      { assert: "document.querySelector('.sl-tile[data-tone=\"warn\"]').getAttribute('aria-pressed') === 'true'", message: '곧 끝나는 계약 칸을 누르면 눌린 모양이 된다' },
      { assert: `[...${ROWS}].every((row) => row.querySelector('.sl-until').dataset.soon === 'true') && ${HEAD_COUNT} === '24명 중 ' + window.__soon + '명'`, message: '계약이 12개월 안에 끝나는 선수만 보이고 머리의 인원이 바뀐다' },
      { click: '.sl-tile[data-tone="blue"]' },
      { wait: { until: `${ROWS}.length === window.__growth` } },
      { assert: "document.querySelector('.sl-tile[data-tone=\"blue\"]').getAttribute('aria-pressed') === 'true' && document.querySelector('.sl-tile[data-tone=\"warn\"]').getAttribute('aria-pressed') === 'false'", message: '다른 칸을 누르면 그 칸으로 바뀐다(한 번에 하나)' },
      { assert: `[...${ROWS}].every((row) => [...row.querySelectorAll('.ui-tag')].some((tag) => tag.textContent.trim() === '성장 여지'))`, message: '성장 여지가 있는 선수만 보인다' },
      { click: '.sl-tile[data-tone="blue"]' },
      { wait: { until: `${ROWS}.length === 24` } },
      { assert: `${HEAD_COUNT} === '선수 24명'`, message: '같은 칸을 다시 누르면 모든 선수가 보인다' },
      // 줄 묶음 칩
      { click: { selector: '[aria-label="줄 묶음"] .chip', text: '수비' } },
      { wait: { until: "document.querySelectorAll('.sl-group').length === 1" } },
      { assert: "document.querySelector('.sl-group-title').firstChild.textContent.trim() === '수비' && document.querySelectorAll('.sl-row').length === parseInt(document.querySelector('[aria-label=\"줄 묶음\"] .chip[aria-pressed=\"true\"] .num').textContent, 10)", message: '줄 묶음 칩을 누르면 그 묶음만 보이고 줄 수가 칩의 숫자와 같다' },
      // 조건이 겹쳐 아무도 없을 때: 빈 화면 한 줄과 푸는 단추
      { click: { selector: '[aria-label="줄 묶음"] .chip', text: '골키퍼' } },
      { click: '.sl-tile[data-tone="blue"]' },
      { wait: { until: "document.querySelector('.table-empty .ui-empty') !== null || document.querySelectorAll('.sl-row').length > 0" } },
      {
        assert: "document.querySelectorAll('.sl-row').length > 0 || document.querySelector('.table-empty .btn').textContent.trim() === '모든 선수 보기'",
        message: '조건에 맞는 선수가 없으면 빈 화면 한 줄과 모든 선수 보기 단추가 있다'
      },
      { eval: "document.querySelector('.table-empty .btn')?.click()" },
      { wait: { until: `${ROWS}.length === 24` } },
      { assert: "document.querySelector('[aria-label=\"줄 묶음\"] .chip[aria-pressed=\"true\"]').textContent.trim().startsWith('전체') && document.querySelectorAll('.sl-tile[aria-pressed=\"true\"]').length === 0", message: '모든 선수 보기를 누르면 줄 묶음과 걸러 보기가 풀린다' }
    ]
  },
  {
    // 정렬과 찾기
    name: 'list-sort-search',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      LIST_READY,
      {
        assert: "[...document.querySelectorAll('.sl-group')].every((group) => { const scores = [...group.querySelectorAll('.score-block')].map((el) => parseInt(el.textContent, 10)); return scores.every((s, i) => i === 0 || s <= scores[i - 1]) })",
        message: '처음에는 묶음 안에서 적합도가 높은 순이다'
      },
      {
        eval: `(() => {
          const select = document.querySelector('select[aria-label="선수 목록 정렬"]')
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'age')
          select.dispatchEvent(new Event('change', { bubbles: true }))
        })()`
      },
      { wait: 300 },
      {
        assert: "[...document.querySelectorAll('.sl-group')].every((group) => { const ages = [...group.querySelectorAll('.sl-who .sl-meta')].map((el) => parseInt(el.textContent, 10)); return ages.every((a, i) => i === 0 || a >= ages[i - 1]) })",
        message: '나이 어린 순을 고르면 묶음 안에서 나이가 어린 순이다'
      },
      { assert: "[...document.querySelectorAll('select[aria-label=\"선수 목록 정렬\"] option')].map((o) => o.textContent.trim()).join() === '적합도 높은 순,잠재 능력 높은 순,나이 어린 순,계약 만료 빠른 순,이름 순'", message: '정렬은 다섯 가지다' },
      // 찾기: 이름으로 한 명
      { eval: "window.__name = document.querySelectorAll('.sl-row')[5].querySelector('.sl-name').textContent.trim()" },
      { click: '.toolbar .search-box input' },
      { type: '한지후' },
      { wait: { until: `${ROWS}.length === 1`, timeout: 4000 } },
      { assert: "document.querySelector('.sl-row .sl-name').textContent.trim() === '한지후' && document.querySelector('.page-head .page-sub.num').textContent.trim() === '24명 중 1명'", message: '이름으로 찾으면 그 선수만 보인다' },
      { eval: "(() => { const input = document.querySelector('.toolbar .search-box input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '없는이름없는이름'); input.dispatchEvent(new Event('input', { bubbles: true })) })()" },
      { wait: { until: "document.querySelector('.table-empty .ui-empty') !== null", timeout: 4000 } },
      { assert: "document.querySelector('.table-empty .btn').textContent.trim() === '검색어 지우기'", message: '찾는 선수가 없으면 빈 화면 한 줄과 검색어 지우기 단추가 있다' },
      { click: '.table-empty .btn' },
      { wait: { until: `${ROWS}.length === 24` } }
    ]
  },
  {
    // 줄을 누르면 선수 정보 창이 목록 옆에 붙는다. 붙은 동안 계약 칸이 숨고 강점이 잘리지 않는다. 다시 누르면 닫힌다. 키보드로도 연다
    name: 'list-open',
    viewport: '1304x800',
    steps: [
      ...FRESH(url('squad')),
      LIST_READY,
      { eval: "window.__picked = document.querySelectorAll('.sl-row')[3].querySelector('.sl-name').textContent.trim()" },
      { click: { selector: '.sl-row', nth: 3 } },
      PANEL_READY,
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null && document.querySelector('.pl-host .player-drawer') === null", message: '1304×800: 선수 정보 창이 목록 옆에 붙는다' },
      { assert: `${PANEL}.textContent.includes(window.__picked) && document.querySelectorAll('.sl-row')[3].getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.sl-row[aria-pressed="true"]').length === 1`, message: '누른 선수의 창이 열리고 그 줄 하나만 고른 모양이다' },
      { assert: "document.querySelector('.pl-basis').textContent.includes('가장 맞는 역할')", message: '창의 기준 한 줄이 가장 맞는 역할과 적합도다' },
      { assert: "[...document.querySelectorAll('.sl-until')].every((el) => el.getBoundingClientRect().width === 0)", message: '창이 붙은 동안 계약 칸이 숨는다(계약은 창 안에 있다)' },
      {
        assert: `[...${ROWS}].every((row) => { const box = row.querySelector('.sl-chips').getBoundingClientRect(); return [...row.querySelectorAll('.attr-pill')].every((chip) => { const b = chip.getBoundingClientRect(); return b.top >= box.bottom || (b.left >= box.left - 0.5 && b.right <= box.right + 0.5) }) }) && [...${ROWS}].every((row) => row.scrollWidth <= row.clientWidth + 1)`,
        message: '창이 붙어도 강점 칩이 중간에서 잘리지 않고 줄이 가로로 넘치지 않는다'
      },
      { shot: 'open' },
      // 다른 줄을 누르면 그 선수로 바뀌고, 같은 줄을 다시 누르면 닫힌다
      { click: { selector: '.sl-row', nth: 1 } },
      { wait: { until: "document.querySelectorAll('.sl-row')[1].getAttribute('aria-pressed') === 'true'" } },
      { assert: `${PANEL} !== null && document.querySelectorAll('.sl-row[aria-pressed="true"]').length === 1`, message: '다른 줄을 누르면 창이 그 선수로 바뀐다' },
      { click: { selector: '.sl-row', nth: 1 } },
      { wait: { until: `${PANEL} === null` } },
      { assert: "document.querySelectorAll('.sl-row[aria-pressed=\"true\"]').length === 0 && [...document.querySelectorAll('.sl-until')].every((el) => el.getBoundingClientRect().width > 0)", message: '같은 줄을 다시 누르면 창이 닫히고 계약 칸이 돌아온다' },
      // 키보드: 줄은 단추라 Tab으로 닿고 Enter로 연다
      { eval: "document.querySelectorAll('.sl-row')[0].focus()" },
      { key: 'Enter' },
      PANEL_READY,
      { key: 'Escape' },
      { wait: { until: `${PANEL} === null` } },
      // 보기 방식을 바꿨다 와도 걸러 보기가 남는다
      { click: '.sl-tile[data-tone="warn"]' },
      { eval: `window.__soon = ${ROWS}.length` },
      { click: { selector: '[aria-label="보기 방식"] button', text: '표' } },
      { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 5", timeout: 8000 } },
      { assert: "document.querySelector('.squad-list') === null && document.querySelector('.sl-sum') === null", message: '표 보기에서는 선수 목록과 요약 칸이 없다' },
      { click: { selector: '[aria-label="보기 방식"] button', text: '선수 목록' } },
      { wait: { until: `${ROWS}.length > 0` } },
      { assert: `${ROWS}.length === window.__soon && document.querySelector('.sl-tile[data-tone="warn"]').getAttribute('aria-pressed') === 'true'`, message: '표를 봤다가 돌아와도 걸러 보기가 그대로다' }
    ]
  },
  {
    // 좁은 창: 960px에서는 계약 칸이 숨고, 380px에서는 줄이 접히고 요약이 두 칸씩이다. 가로로 넘치지 않는다
    name: 'list-narrow',
    viewport: '960x700',
    steps: [
      ...FRESH(url('squad')),
      LIST_READY,
      { assert: "[...document.querySelectorAll('.sl-until')].every((el) => el.getBoundingClientRect().width === 0) && document.documentElement.scrollWidth <= innerWidth + 1", message: '960×700: 계약 칸이 숨고 가로로 넘치지 않는다' },
      { assert: `[...${ROWS}].every((row) => row.scrollWidth <= row.clientWidth + 1)`, message: '960×700: 줄이 가로로 넘치지 않는다' },
      { click: '.sl-row' },
      PANEL_READY,
      { assert: "document.querySelector('.table-wrap > .player-drawer') !== null", message: '960×700: 줄을 누르면 선수 정보 창이 오른쪽에 얹힌다' },
      { key: 'Escape' },
      { wait: { until: `${PANEL} === null` } },
      { shot: '960' },
      { viewport: '380x700' },
      { wait: 500 },
      { assert: 'document.documentElement.scrollWidth <= innerWidth + 1', message: '380×700: 가로로 넘치지 않는다' },
      {
        assert: "(() => { const tiles = [...document.querySelectorAll('.sl-tile')].map((el) => el.getBoundingClientRect()); return tiles.length === 4 && Math.abs(tiles[0].top - tiles[1].top) < 1 && tiles[2].top > tiles[0].bottom - 1 })()",
        message: '380×700: 요약은 두 칸씩 두 줄이다'
      },
      { assert: `[...${ROWS}].slice(0, 6).every((row) => row.getBoundingClientRect().width <= innerWidth && row.querySelector('.sl-name').getBoundingClientRect().width > 40)`, message: '380×700: 줄이 창 안에 들어가고 이름이 보인다' },
      { shot: '380' },
      { viewport: '1304x800' },
      { wait: 300 }
    ]
  },
  {
    // 재기: 두 테마에서 대비 미달 0, 가장 작은 글자 12.5px, 굵기 사다리 밖 없음, 흐린 작은 글자 없음, 가로 넘침 없음
    name: 'list-audit',
    steps: THEMES.flatMap((theme) => [
      { viewport: '1304x800' },
      ...FRESH(url('squad', themeQuery(theme))),
      LIST_READY,
      { wait: 300 },
      { assert: RUN_AUDIT, message: `${theme}: 재는 식을 돌렸다` },
      { measure: { name: `audit-${theme}`, eval: '({ contrastFails: window.__audit.contrastFails, list: window.__audit.contrastFailList, contrastMin: window.__audit.contrastMin, minFontPx: window.__audit.minFontPx, smallDimText: window.__audit.smallDimText, smallColorNoIcon: window.__audit.smallColorNoIcon, off: window.__audit.weights.offLadder, overflowX: window.__audit.overflowX })' } },
      { assert: 'window.__audit.contrastFails === 0', message: `${theme}: 글자 대비 4.5 미만이 0이다` },
      { assert: 'window.__audit.minFontPx >= 12.5', message: `${theme}: 가장 작은 글자가 12.5px 이상이다` },
      { assert: 'window.__audit.weights.offLadder.length === 0', message: `${theme}: 굵기가 400·600·700·800 밖인 글자가 없다` },
      { assert: 'window.__audit.smallDimText === 0', message: `${theme}: 12.5px 이하의 흐린 글자(--text-3)가 없다` },
      { assert: 'window.__audit.overflowX === 0', message: `${theme}: 문서의 가로 넘침이 없다` },
      // 창을 연 채로, 걸러 본 채로도 같다
      { click: '.sl-tile[data-tone="warn"]' },
      { click: '.sl-row' },
      PANEL_READY,
      { assert: RUN_AUDIT, message: `${theme}: 창을 연 채 재는 식을 돌렸다` },
      { assert: 'window.__audit.contrastFails === 0 && window.__audit.minFontPx >= 12.5 && window.__audit.overflowX === 0', message: `${theme}: 창을 열고 걸러 본 채로도 대비 미달이 0이고 글자가 12.5px 이상이다` }
    ])
  }
]

/** 걸음을 크기 × 테마마다 되풀이해 사진 한 묶음(scenario)으로 만든다 */
const photo = (name, sizes, make) => ({
  name: `photo-${name}`,
  steps: sizes.flatMap((size) => THEMES.flatMap((theme) => [{ viewport: size }, ...make(theme), { wait: 200 }, { shot: `${size}-${theme}` }]))
})

const photos = [
  photo('list', ['1304x800', '960x700', '380x700'], (theme) => [{ goto: url('squad', themeQuery(theme)), fresh: true }, LIST_READY]),
  photo('list-open', ['1304x800'], (theme) => [{ goto: url('squad', themeQuery(theme)), fresh: true }, LIST_READY, { click: { selector: '.sl-row', nth: 3 } }, PANEL_READY]),
  photo('list-soon', ['1304x800'], (theme) => [{ goto: url('squad', themeQuery(theme)), fresh: true }, LIST_READY, { click: '.sl-tile[data-tone="warn"]' }])
]

export default {
  unit: 'Q',
  scenarios: [...keys, ...photos]
}
