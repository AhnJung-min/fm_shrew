/*
  단위 E(에디터·비교·연결 화면과 도구 화면의 말)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/E.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 keys-로 시작하는 것은 단언이고, photo-로 시작하는 것은 증거 사진이다(1304×800과 960×700, 블루와 블랙).
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다.
  미리보기의 장면 열쇠: ?scene=editor-edits, ?scene=editor-applied, ?compare=번호,번호,번호(에디터의 고친 값, 반영 뒤 상태 줄, 비교 세 명).
  이 단위가 더한 장면: ?scene=editor-failed(일부만 반영된 결과 줄), ?scene=apply-failed(연결 화면의 적용 실패와 다음 할 일 단추),
  ?scene=apply-fails(연결 화면에서 적용이 늘 실패한다: 실패한 뒤의 길을 따라 해 본다), ?scene=no-saves(세이브 폴더가 비어 있다).
  연결 화면의 여섯 상태(기본, ?empty, ?off, ?off&seen, ?old, ?noteam)와 백업 화면은 shoot의 core·states 묶음으로 찍는다.
  레이더 글자의 그려진 크기(RADAR_TEXT_MIN)는 SVG 글자의 계산된 크기 × 그려진 배율이고, 960×700과 380×520에서 모두 12.5px 이상이어야 한다.
*/

import { HAS_SCORE_BLOCK, SCORE_CENTERED } from '../scenario-checks.mjs'

const SIZES = ['1304x800', '960x700']
const THEMES = ['blue', 'black']
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
const url = (screen, ...queries) => {
  const query = queries.filter(Boolean).join('&')
  return `/${query ? '?' + query : ''}#${screen}`
}

/** 비교 장면: 내 팀의 필드 플레이어 셋(지어낸 선수들. 담은 차례로 파랑, 호박색, 흰색) */
const COMPARE_SCENE = 'compare=1001,1005,1009'
/** 담은 선수 칸(빈 칸 빼고)과 그 이름들 */
const SLOTS = "document.querySelectorAll('.cmp-slot[data-who]')"
const SLOT_NAMES = "[...document.querySelectorAll('.cmp-slot[data-who] .cmp-slot-name')].map((el) => el.textContent.trim())"
const COMPARE_READY = { wait: { until: "document.querySelector('.cmp-body .cmp-attr') !== null", timeout: 8000 } }
/** 능력치 줄마다: 값(숫자)과 굵게·색 칸 표시가 규칙과 맞는가(차이 3 이상이면 굵게, 혼자 가장 높은 값에만 색 칸) */
const ATTR_RULES = `[...document.querySelectorAll('.cmp-attr')].every((row) => {
  const cells = [...row.querySelectorAll('.cmp-val')]
  const values = cells.map((cell) => Number(cell.textContent))
  if (values.some((value) => !Number.isFinite(value))) return true
  const top = Math.max(...values)
  const holders = values.filter((value) => value === top).length
  const wide = values.length > 1 && top - Math.min(...values) >= 3
  const tops = cells.map((cell) => cell.dataset.top === 'true')
  return (row.dataset.wide === 'true') === wide && tops.every((on, i) => on === (values.length > 1 && holders === 1 && values[i] === top))
})`

const DIALOG = "document.querySelector('dialog[open]')"
/** 이 식은 화면 안의 레이더 SVG 글자 가운데 그려진 크기가 가장 작은 것(px)을 돌려준다: 계산된 글자 크기 × 그려진 배율 */
const RADAR_TEXT_MIN = `(() => {
  const sizes = [...document.querySelectorAll('.radar svg text')].map((text) => {
    const ctm = text.getScreenCTM()
    return parseFloat(getComputedStyle(text).fontSize) * (ctm ? Math.hypot(ctm.a, ctm.b) : 1)
  })
  return sizes.length ? Math.min(...sizes) : 0
})()`
/** 레이더의 글자들이 모두 화면 안(가로 0~창 폭)에 있는가: 좁은 칸에서 축 이름이 잘리지 않는지 */
const RADAR_TEXT_INSIDE = `(() => {
  const texts = [...document.querySelectorAll('.radar svg text')]
  return texts.length > 0 && texts.every((text) => { const r = text.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 })
})()`
/** 레이더 그림에서 쓰는 CSS가 선수별 색(--series-*)을 읽는 곳이 없는가: 모든 스타일시트의 규칙 글과 인라인 스타일 */
const NO_SERIES_COLOR = `(() => {
  const rules = [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules] } catch { return [] } })
  const inCss = rules.some((rule) => rule.cssText.includes('var(--series'))
  const inline = document.querySelectorAll('[style*="--series"]').length
  return !inCss && inline === 0
})()`
/** 아래 띠의 첫 줄('고친 값 3칸이 아직 게임에 반영되지 않았습니다'). 띠가 없으면 빈 글자 */
const BAR_TITLE = "(document.querySelector('.ed-bar-title')?.textContent.trim() ?? '')"
/** 아래 띠의 주 단추 글 */
const BAR_BUTTON = "[...document.querySelectorAll('.ed-bar .btn.primary')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).join('|')"

const keys = [
  {
    name: 'keys-number-input',
    viewport: '1304x800',
    steps: [
      { goto: '/#editor', fresh: true },
      { wait: { until: "document.querySelector('.editor-player') !== null" } },
      { click: '.editor-player' },
      { wait: { until: "document.querySelectorAll('.pl-input').length > 10" } },
      {
        assert: "[...document.querySelectorAll('.pl-input')].every((input) => input.type === 'text' && input.inputMode === 'numeric')",
        message: '에디터의 숫자 칸은 모두 글자 칸(type=text)이고 숫자판 힌트(inputMode=numeric)를 가진다(type=number가 없다)'
      },
      // 1~19인 능력치 칸 하나를 골라 표시한다(올림과 내림이 모두 통하도록)
      { eval: "[...document.querySelectorAll('.pl-cols .pl-input')].find((input) => Number(input.value) > 1 && Number(input.value) < 20).setAttribute('data-e-pick', '1')" },
      { click: '[data-e-pick]' },
      { eval: "window.__e = { value: document.activeElement.value, top: document.querySelector('.editor-form').scrollTop }" },
      { assert: "document.activeElement.hasAttribute('data-e-pick')", message: '칸을 누르면 초점이 그 칸에 있다' },
      { wheel: { selector: '[data-e-pick]', deltaY: 300 } },
      { wait: 300 },
      { assert: 'document.activeElement.value === window.__e.value', message: '초점이 있는 능력치 칸 위에서 휠을 굴려도 값이 그대로다' },
      { assert: "document.querySelector('.editor-form').scrollTop > window.__e.top", message: '휠을 굴리면 값 대신 화면이 내려간다' },
      { assert: "document.querySelectorAll('.pl-input.changed').length === 0", message: '휠을 굴려도 고친 칸이 생기지 않았다' },
      { click: '[data-e-pick]' },
      { key: 'ArrowUp' },
      { assert: 'Number(document.activeElement.value) === Number(window.__e.value) + 1', message: '↑는 값을 1 올린다' },
      { assert: "document.querySelectorAll('.pl-input.changed').length === 1", message: '고친 칸이 하나 생겼다' },
      { assert: `${BAR_TITLE} === '고친 값 1칸이 아직 게임에 반영되지 않았습니다' && ${BAR_BUTTON} === '게임에 반영'`, message: '아래 띠가 고친 칸 수를 말하고 주 단추는 게임에 반영 하나다' },
      { assert: "document.querySelectorAll('.page-head .btn:not(.page-back)').length === 0", message: '머리에는 단추가 없다(반영과 버리기는 아래 띠에 있다)' },
      // 고친 칸의 줄에는 그 칸만 되돌리는 '원래 N' 단추가 붙는다
      { assert: "(() => { const row = document.querySelector('[data-e-pick]').closest('li'); const undo = row.querySelector('.ed-undo'); return row.classList.contains('changed') && undo !== null && undo.textContent.trim() === '원래 ' + window.__e.value && undo.getAttribute('aria-label').includes('되돌리기') })()", message: "고친 칸의 줄에 '원래 N' 단추가 붙는다(원래 값이 적혀 있다)" },
      { key: 'ArrowDown' },
      { key: 'ArrowDown' },
      { assert: 'Number(document.activeElement.value) === Number(window.__e.value) - 1', message: '↓는 값을 1 내린다' },
      { key: 'ArrowUp' },
      { assert: `document.querySelector('.ed-bar') === null && document.querySelectorAll('.pl-input.changed').length === 0 && document.querySelector('.ed-undo') === null`, message: '원래 값으로 돌아오면 고친 칸도 아래 띠도 원래 N 단추도 사라진다' },
      // −, + 단추: 마우스로 1씩 고친다. Tab 차례에는 들지 않는다(키보드는 숫자 칸의 화살표)
      { assert: "(() => { const step = document.querySelector('[data-e-pick]').closest('.ed-step'); const buttons = [...step.querySelectorAll('.ed-step-btn')]; return buttons.length === 2 && buttons.every((b) => b.tabIndex === -1) && buttons[0].getAttribute('aria-label').endsWith('1 내리기') && buttons[1].getAttribute('aria-label').endsWith('1 올리기') })()", message: '숫자 칸 양옆에 − 와 + 단추가 있고 낭독 이름이 무엇을 올리고 내리는지 말한다' },
      { eval: "document.querySelector('[data-e-pick]').closest('.ed-step').querySelectorAll('.ed-step-btn')[1].click()" },
      { wait: { until: "Number(document.querySelector('[data-e-pick]').value) === Number(window.__e.value) + 1" } },
      { assert: "document.querySelector('[data-e-pick]').classList.contains('changed')", message: '+ 단추를 누르면 값이 1 오르고 고친 칸이 된다' },
      { eval: "document.querySelector('[data-e-pick]').closest('.ed-step').querySelectorAll('.ed-step-btn')[0].click()" },
      { wait: { until: "document.querySelector('[data-e-pick]').value === window.__e.value" } },
      { assert: "document.querySelectorAll('.pl-input.changed').length === 0", message: '− 단추를 누르면 값이 1 내려 원래 값으로 돌아온다' },
      { eval: "document.querySelector('[data-e-pick]').closest('.ed-step').querySelectorAll('.ed-step-btn')[0].click()" },
      { wait: { until: "Number(document.querySelector('[data-e-pick]').value) === Number(window.__e.value) - 1" } },
      { assert: "document.querySelectorAll('.pl-input.changed').length === 1 && document.querySelector('.ed-undo').textContent.trim() === '원래 ' + window.__e.value", message: '한 번 더 누르면 원래 값보다 1 낮은 고친 칸이 된다' },
      { click: '.ed-undo' },
      { wait: { until: "document.querySelector('[data-e-pick]').value === window.__e.value" } },
      { assert: "document.querySelector('.ed-undo') === null && document.querySelector('.ed-bar') === null", message: '원래 N 단추를 누르면 그 칸이 원래 값으로 돌아가고 아래 띠가 사라진다' },
      { click: '[data-e-pick]' },
      { type: '99' },
      { key: 'Tab' },
      { assert: "document.querySelector('[data-e-pick]').value === '20'", message: '범위를 넘는 글(99)은 칸을 나갈 때 끝값(20)으로 맞춘다' },
      { click: '[data-e-pick]' },
      { type: '１２' },
      { key: 'Tab' },
      { assert: "document.querySelector('[data-e-pick]').value === '12'", message: '전각 숫자(１２)도 받는다' },
      { click: '[data-e-pick]' },
      { type: 'abc' },
      { key: 'Tab' },
      { assert: "document.querySelector('[data-e-pick]').value === '12'", message: '알아볼 수 없는 글은 이전 값(12)으로 되돌린다' },
      { shot: 'end' }
    ]
  },
  {
    // 리드(물결 3 경계 점검 keys-2): 숫자 칸에 범위 밖 값을 치는 중에 마우스 옆 단추로 화면을 옮기면, 칸이 화면과 함께 지워져
    // 끝맺음(끝값으로 맞춤)이 돌지 않고 치는 중이던 앞자리 값이 고친 값으로 남았다. 옆 단추가 화면을 바꾸기 전에 글 칸을 놓는지 본다
    name: 'keys-side-button-settles',
    viewport: '1304x800',
    steps: [
      { goto: '/#dashboard', fresh: true },
      { wait: { until: "document.querySelector('.nav-item[data-route=\"editor\"]') !== null" } },
      { click: '.nav-item[data-route="editor"]' },
      { wait: { until: "document.querySelector('.editor-player') !== null" } },
      { click: '.editor-player' },
      { wait: { until: "document.querySelectorAll('.pl-cols .pl-input').length > 10" } },
      { eval: "window.__e = { index: [...document.querySelectorAll('.pl-cols .pl-input')].findIndex((input) => Number(input.value) >= 1 && Number(input.value) <= 19) }" },
      { eval: "document.querySelectorAll('.pl-cols .pl-input')[window.__e.index].focus(); document.activeElement.select()" },
      { type: '25' },
      { assert: "document.activeElement.value === '25'", message: '능력치 칸(1~20)에 25를 쳤고 초점은 아직 그 칸에 있다' },
      { eval: "window.dispatchEvent(new MouseEvent('mouseup', { button: 3, bubbles: true, cancelable: true }))" },
      { wait: { until: "document.querySelector('.editor-player') === null" } },
      { eval: "window.dispatchEvent(new MouseEvent('mouseup', { button: 4, bubbles: true, cancelable: true }))" },
      { wait: { until: "document.querySelector('.editor-player') !== null" } },
      { click: '.editor-player' },
      { wait: { until: "document.querySelectorAll('.pl-cols .pl-input').length > 10" } },
      {
        assert: "document.querySelectorAll('.pl-cols .pl-input')[window.__e.index].value === '20'",
        message: '치는 중에 마우스 옆 단추로 화면을 옮겨도 칸을 놓을 때처럼 끝값 20으로 맞춘다(치는 중이던 2가 고친 값으로 남지 않는다)'
      },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-editor-edits',
    viewport: '1304x800',
    steps: [
      { goto: url('editor', 'scene=editor-edits'), fresh: true },
      { wait: { until: `${BAR_TITLE} === '선수 3명의 고친 값 12칸이 아직 게임에 반영되지 않았습니다'`, timeout: 8000 } },
      { assert: "document.querySelector('.ed-bar').dataset.state === 'pending' && Number(document.querySelector('.ed-bar-num').textContent) === 12", message: '?scene=editor-edits: 아래 띠가 선수 3명의 고친 값 12칸을 말한다' },
      { assert: "(() => { const detail = document.querySelector('.ed-bar-detail').textContent; const cells = [...detail.matchAll(/(\\d+)칸/g)].map((m) => Number(m[1])); return cells.length === 3 && cells.reduce((a, b) => a + b, 0) === 12 })()", message: '띠의 둘째 줄이 선수마다 고친 칸 수를 적고 그 합이 12다' },
      { assert: "[...document.querySelectorAll('.ed-bar .btn')].map((b) => b.textContent.trim()).join() === '모두 버리기,게임에 반영' && document.querySelectorAll('.ed-bar .btn.primary').length === 1", message: '띠의 단추는 모두 버리기와 게임에 반영(주 단추 하나)이다' },
      // 왼쪽 목록: 칩과 고친 선수 표지
      { assert: "[...document.querySelectorAll('.editor-chips .chip')].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()).join() === '내 팀 24,고친 선수 3'", message: '목록 위의 칩은 내 팀과 고친 선수이고 인원이 적혀 있다' },
      { assert: "(() => { const tags = [...document.querySelectorAll('.editor-player .ui-tag')].map((t) => Number(t.textContent.match(/고침 (\\d+)칸/)[1])); return tags.length === 3 && tags.reduce((a, b) => a + b, 0) === 12 })()", message: '고친 선수의 줄마다 고침 N칸 표지가 있고 그 합이 12다' },
      { click: { selector: '.editor-chips .chip', text: '고친 선수' } },
      { wait: { until: "document.querySelectorAll('.editor-player').length === 3" } },
      { assert: "[...document.querySelectorAll('.editor-player')].every((row) => row.querySelector('.ui-tag') !== null) && document.querySelectorAll('.editor-chips .chip')[1].getAttribute('aria-pressed') === 'true'", message: '고친 선수 칩을 누르면 고친 선수만 보인다' },
      { click: { selector: '.editor-chips .chip', text: '내 팀' } },
      { wait: { until: "document.querySelectorAll('.editor-player').length === 24" } },
      // 머리 띠: 현재 능력과 잠재 능력
      { assert: "(() => { const stats = [...document.querySelectorAll('.ed-hero .ed-stat')]; return stats.length === 2 && stats.every((stat) => stat.querySelector('.pl-input.big') !== null && stat.querySelectorAll('.ed-step-btn').length === 2) && stats[0].textContent.includes('현재 능력') && stats[1].textContent.includes('잠재 능력') })()", message: '머리 띠에 현재 능력과 잠재 능력이 있고 저마다 −/값/+ 다' },
      { assert: "document.querySelectorAll('.ed-attrs > .pl-cols .pl-col').length === 3 && [...document.querySelectorAll('.ed-attrs > .pl-cols .pl-col')].every((col) => parseInt(col.querySelector('.pl-col-count').textContent, 10) === col.querySelectorAll('li').length)", message: '능력치는 묶음마다 카드 한 장이고 제목 옆의 수가 줄 수와 같다' },
      { assert: "document.querySelector('.ed-save-line') === null", message: '반영하기 전에는 저장 상태 줄이 없다' },
      { assert: "document.querySelector('.ed-trust').textContent.startsWith('게임에는 사용자가 누를 때만 손댑니다') && document.querySelector('.page-head .page-sub') === null", message: '위쪽 안내는 믿음 문장(둘째 줄) 하나이고 머리 줄은 길어지지 않는다' },
      { assert: "document.querySelector('.ed-info') !== null && !document.querySelector('.ed-info').open", message: "나머지 안내는 접힌 '에디터 안내 자세히' 안에 있다" },
      { click: { selector: '.ed-bar .btn.primary' } },
      { assert: `${DIALOG} !== null`, message: '게임에 반영을 누르면 확인창이 열린다(확인창 문장은 A가 바꾼 그대로)' },
      { click: { selector: 'dialog[open] .btn', text: '게임에 반영' } },
      { wait: { until: "document.querySelector('.ed-save-line') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.ed-save-line').textContent.trim() === '게임에 반영했습니다. 아직 게임에서 저장하지 않았습니다'", message: '반영한 뒤 아래 띠에 저장 상태 한 줄이 나온다(아직 저장하지 않았음)' },
      { assert: "document.querySelector('.ed-bar').dataset.state === 'done' && document.querySelector('.ed-bar .btn') === null && document.querySelector('.ed-bar-title') === null", message: '모두 들어갔으면 띠에는 저장 상태 한 줄만 남는다(단추와 칸 수가 사라진다)' },
      { assert: "[...document.querySelectorAll('.editor-chips .chip')].map((c) => c.textContent.replace(/\\s+/g, ' ').trim())[1] === '고친 선수 0' && document.querySelectorAll('.editor-chips .chip')[1].disabled", message: '고친 선수가 없으면 그 칩은 꺼진다' },
      { assert: "!(document.querySelector('.ed-report')?.textContent || '').includes('·')", message: '반영 결과 줄에 가운뎃점이 없다' },
      { assert: "!document.querySelector('.ed-save-line').textContent.includes('·')", message: '저장 상태 줄에 가운뎃점이 없다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-editor-applied',
    viewport: '960x700',
    steps: [
      { goto: url('editor', 'scene=editor-applied'), fresh: true },
      { wait: { until: "document.querySelector('.ed-save-line') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.ed-save-line').textContent.trim() === '게임에 반영했습니다. 아직 게임에서 저장하지 않았습니다'", message: '?scene=editor-applied: 반영한 뒤 저장 상태 줄이 있다' },
      { assert: "document.querySelector('.ed-save-line').getAttribute('role') === 'status'", message: '저장 상태 줄은 낭독이 읽는 상태(role=status)다' },
      { assert: "getComputedStyle(document.querySelector('.ed-save-line')).color !== getComputedStyle(document.querySelector('.chat-caution') || document.body).color", message: '저장 상태 줄은 경고색이 아니다(중립색)' },
      { assert: `(() => { const r = document.querySelector('.ed-save-line').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth })()`, message: '960×700에서도 저장 상태 줄이 화면 안에 있다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-editor-failed',
    viewport: '1304x800',
    steps: [
      { goto: url('editor', 'scene=editor-failed'), fresh: true },
      { wait: { until: "document.querySelector('.ed-report li') !== null", timeout: 8000 } },
      { assert: "document.querySelectorAll('.ed-report li').length === 3", message: '?scene=editor-failed: 선수마다 결과 줄이 하나씩 셋이다' },
      { assert: "document.querySelector('.ed-report li:nth-child(1)').textContent.includes('반영한 항목은 현재 능력입니다. 반영하지 못한 항목은 능력치입니다.')", message: '일부만 들어간 선수는 들어간 항목과 못 들어간 항목을 각각 한 문장으로 적는다' },
      { assert: "document.querySelector('.ed-report li:nth-child(2)').textContent.includes('모두 반영했습니다.')", message: '모두 들어간 선수는 한 마디다' },
      { assert: "document.querySelector('.ed-report li:nth-child(3)').textContent.includes('반영한 항목은 없습니다. 반영하지 못한 항목은 능력치입니다.')", message: '하나도 못 들어간 선수는 반영한 항목이 없다고 적는다' },
      { assert: "!document.querySelector('.ed-report').textContent.includes('·')", message: '반영 결과 줄에 가운뎃점이 없다(쉼표와 문장)' },
      { assert: "document.querySelector('.ed-report').getAttribute('role') === 'alert'", message: '일부만 들어간 결과는 알림(role=alert)이다' },
      { assert: `${BAR_TITLE} === '선수 2명의 고친 값 9칸이 아직 게임에 반영되지 않았습니다'`, message: '못 들어간 두 선수의 고친 값은 남아 있고 아래 띠도 남은 것만 센다(2명, 9칸)' },
      { assert: "document.querySelector('.ed-bar .ed-save-line') !== null && document.querySelector('.ed-bar').dataset.state === 'pending'", message: '값이 하나라도 들어갔으면 고친 값이 남은 띠에도 저장 상태 줄이 있다' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-radar-editor',
    viewport: '960x700',
    steps: [
      { goto: url('editor', 'scene=editor-edits'), fresh: true },
      { wait: { until: "document.querySelector('.ed-card .radar svg') !== null", timeout: 8000 } },
      { eval: "document.querySelector('.ed-card .radar').scrollIntoView({ block: 'center' })" },
      { wait: 300 },
      { assert: "document.querySelectorAll('.ed-card .radar svg path.radar-subject, .ed-card .radar svg path.radar-basis').length === 2", message: '고친 값이 있으면 레이더에 path 둘(실선 면, 점선 윤곽)이 있다' },
      { assert: "getComputedStyle(document.querySelector('.ed-card .radar-basis')).strokeDasharray !== 'none'", message: '기준(원래 값)은 점선(stroke-dasharray)이다' },
      { assert: "getComputedStyle(document.querySelector('.ed-card .radar-subject')).strokeDasharray === 'none'", message: '고친 값은 실선이다' },
      { assert: "getComputedStyle(document.querySelector('.ed-card .radar-subject')).fill !== 'none'", message: '실선 면은 속이 칠해져 있고' },
      { assert: "getComputedStyle(document.querySelector('.ed-card .radar-basis')).fill === 'none'", message: '점선은 윤곽만이다' },
      { assert: NO_SERIES_COLOR, message: '선수별 색(--series-*)을 읽는 CSS도 인라인 스타일도 없다' },
      { assert: "document.querySelectorAll('.swatch').length === 0", message: '선수 색 견본(.swatch)이 없다' },
      { assert: `${RADAR_TEXT_MIN} >= 12.5`, message: '960×700에서 레이더 SVG 글자가 그려진 크기로 12.5px 이상이다' },
      { assert: RADAR_TEXT_INSIDE, message: '축 이름이 잘리지 않는다(모두 화면 안)' },
      { measure: 'editor-radar-960' },
      { measure: { name: 'editor-radar-text-960', eval: RADAR_TEXT_MIN } },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-radar-editor-narrow',
    viewport: '380x520',
    steps: [
      { goto: url('editor', 'scene=editor-edits'), fresh: true },
      { wait: { until: "document.querySelector('.ed-card .radar svg') !== null", timeout: 8000 } },
      { eval: "document.querySelector('.ed-card .radar').scrollIntoView({ block: 'center' })" },
      { wait: 300 },
      { assert: `${RADAR_TEXT_MIN} >= 12.5`, message: '380×520에서도 레이더 SVG 글자가 12.5px 이상이다' },
      { assert: RADAR_TEXT_INSIDE, message: '380×520에서 축 이름이 잘리지 않는다' },
      { assert: "(() => { const box = document.querySelector('.ed-card .radar').getBoundingClientRect(); const svg = document.querySelector('.ed-card .radar svg').getBoundingClientRect(); return svg.width <= box.width + 0.5 })()", message: '그림이 칸보다 넓지 않다' },
      { assert: "document.documentElement.scrollWidth <= innerWidth", message: '380×520에서 문서가 옆으로 넘치지 않는다' },
      { measure: 'editor-radar-380' },
      { measure: { name: 'editor-radar-text-380', eval: RADAR_TEXT_MIN } },
      { shot: 'end' }
    ]
  },
  {
    // 세 명을 담은 모습: 담은 선수 칸, 한눈에 보기(한 문장, 영역 막대, 사실 표), 능력치 하나하나
    name: 'keys-compare',
    viewport: '960x700',
    steps: [
      { goto: url('compare', COMPARE_SCENE), fresh: true },
      COMPARE_READY,
      { assert: `${SLOTS}.length === 3 && [...${SLOTS}].map((el) => el.dataset.who).join() === '0,1,2' && document.querySelector('.cmp-slot-empty') === null`, message: '?compare=번호,번호,번호: 선수 셋이 담기고 가득 차면 빈 칸이 없다' },
      { assert: `[...${SLOTS}].every((el) => el.querySelector('.cmp-slot-name').textContent.trim().length > 0 && el.querySelector('.score-block') !== null && el.querySelector('.cmp-slot-role').textContent.trim().length > 0 && el.querySelector('.btn').getAttribute('aria-label').endsWith('빼기'))`, message: '칸마다 이름, 가장 맞는 역할과 적합도, 빼기 단추가 있다' },
      { assert: `${HAS_SCORE_BLOCK} && ${SCORE_CENTERED}`, message: '선수 비교: 점수 색 칸의 숫자가 칸 한가운데에 있다(한쪽으로 쏠리지 않는다)' },
      { assert: "(() => { const colors = [...document.querySelectorAll('.cmp-slot[data-who] .cmp-mark')].map((el) => getComputedStyle(el).backgroundColor); return new Set(colors).size === 3 })()", message: '선수마다 표시 줄의 색이 다르다(담은 차례로 파랑, 호박색, 흰색)' },
      { assert: "document.querySelector('.radar') === null && document.querySelector('.compare-table') === null", message: '레이더 그림과 옛 표는 없다(막대와 줄로 바뀌었다)' },
      // 한눈에 보기
      { assert: `(() => { const line = document.querySelector('.cmp-verdict').textContent.trim(); return line.endsWith('.') && (line.includes('쪽이') || line.includes('비슷합니다')) && (!line.includes('쪽이') || ${SLOT_NAMES}.some((name) => line.includes(name + ' 쪽이'))) })()`, message: '한눈에 보기의 한 문장이 어느 선수가 어디서 나은지 말한다' },
      { assert: "document.querySelectorAll('.cmp-area').length === 8 && [...document.querySelectorAll('.cmp-area')].every((row) => row.querySelectorAll('.cmp-bar').length === 3 && row.querySelectorAll('.cmp-area-num').length === 3)", message: '영역은 여덟이고 영역마다 선수 셋의 막대와 값이 있다' },
      { assert: "[...document.querySelectorAll('.cmp-area')].every((row) => { const nums = [...row.querySelectorAll('.cmp-area-num')].map((el) => Number(el.textContent)); const bars = [...row.querySelectorAll('.cmp-bar i')].map((el) => parseFloat(el.style.width)); return nums.every((value, i) => Math.abs(bars[i] - value * 5) < 0.6) })", message: '막대의 길이가 값(1~20)과 맞는다' },
      { assert: `(() => { const line = document.querySelector('.cmp-verdict').textContent; return [...document.querySelectorAll('.cmp-area')].every((row) => { const nums = [...row.querySelectorAll('.cmp-area-num')].map((el) => Number(el.textContent)); const top = Math.max(...nums); const second = [...nums].sort((a, b) => b - a)[1]; const label = row.querySelector('.cmp-area-label').textContent.trim(); return top - second >= 1 ? line.includes(label) : true }) })()`, message: '1점 이상 앞선 영역은 모두 문장에 들어 있다' },
      { assert: `[...document.querySelectorAll('.cmp-area')].every((row) => ${SLOT_NAMES}.every((name) => row.getAttribute('aria-label').includes(name)))`, message: '영역 줄의 낭독 이름이 선수 이름과 값을 말한다' },
      { assert: `[...document.querySelectorAll('.cmp-facts thead th')].map((el) => el.textContent.trim()).join() === ${SLOT_NAMES}.join() && [...document.querySelectorAll('.cmp-facts tbody th')].map((el) => el.textContent.trim()).slice(0, 3).join() === '현재 능력,잠재 능력,나이'`, message: '사실 표의 머리가 담은 선수 이름이고 현재·잠재 능력과 나이가 있다' },
      // 능력치 하나하나
      { assert: "[...document.querySelectorAll('.cmp-group-title')].map((el) => el.textContent.trim()).join() === '기술,정신,신체'", message: '능력치 묶음은 기술, 정신, 신체다(필드 선수)' },
      { assert: "[...document.querySelectorAll('.cmp-attr')].every((row) => row.querySelectorAll('.cmp-val').length === 3 && row.querySelectorAll('.cmp-dot').length === 3)", message: '능력치 줄마다 선수 셋의 값과 눈금 위의 점이 있다' },
      { assert: ATTR_RULES, message: '차이가 3 이상인 능력치만 이름이 굵고, 혼자 가장 높은 값에만 색 칸이 붙는다' },
      { assert: "(() => { const wide = document.querySelector('.cmp-attr[data-wide=\"true\"] .cmp-attr-name'); const plain = document.querySelector('.cmp-attr[data-wide=\"false\"] .cmp-attr-name'); return wide && plain && Number(getComputedStyle(wide).fontWeight) === 700 && Number(getComputedStyle(plain).fontWeight) === 400 })()", message: '굵은 이름은 700, 그 밖은 400이다' },
      { assert: "document.querySelector('.cmp-hint').textContent.includes('3 이상 차이')", message: '굵은 이름과 색 칸의 뜻을 한 줄로 적는다' },
      { assert: `[...document.querySelectorAll('.cmp-attr')].every((row) => ${SLOT_NAMES}.every((name) => row.getAttribute('aria-label').includes(name)))`, message: '능력치 줄의 낭독 이름이 선수 이름과 값을 말한다' },
      { assert: NO_SERIES_COLOR, message: '선수 색은 뼈대 색(파랑, 호박색, 흰색)을 쓰고 따로 만든 색(--series-*)을 읽지 않는다' },
      { assert: 'document.documentElement.scrollWidth <= innerWidth + 1', message: '960×700: 가로로 넘치지 않는다' },
      // 빼기와 넣기: 칸이 앞으로 당겨지고 빈 칸이 생긴다
      { eval: `window.__names = ${SLOT_NAMES}` },
      { click: { selector: '.cmp-slot[data-who="0"] .btn' } },
      { wait: { until: `${SLOTS}.length === 2` } },
      { assert: `${SLOT_NAMES}.join() === window.__names.slice(1).join() && document.querySelector('.cmp-slot-empty .cmp-add') !== null`, message: '빼기를 누르면 담은 선수가 둘로 줄어 앞으로 당겨지고 선수 넣기 칸이 생긴다' },
      { assert: "document.querySelector('.cmp-add').textContent.includes('1명 더 넣을 수 있습니다') && [...document.querySelectorAll('.cmp-attr')].every((row) => row.querySelectorAll('.cmp-val').length === 2)", message: '빈 칸이 몇 명 더 넣을 수 있는지 말하고 능력치 줄의 값이 둘로 준다' },
      { click: '.cmp-add' },
      { wait: { until: "document.querySelectorAll('.float-list:popover-open [role=option]').length > 5" } },
      { assert: `[...document.querySelectorAll('.float-list:popover-open [role=option]')].every((option) => !${SLOT_NAMES}.some((name) => option.textContent.trim().startsWith(name)))`, message: '선수 넣기 목록에는 이미 담은 선수가 없다' },
      { eval: "window.__added = document.querySelector('.float-list:popover-open [role=option]').textContent.trim()" },
      { click: '.float-list:popover-open [role=option]' },
      { wait: { until: `${SLOTS}.length === 3` } },
      { assert: `window.__added.startsWith(${SLOT_NAMES}[2]) && document.querySelector('.cmp-slot-empty') === null`, message: '목록에서 고른 선수가 셋째 칸에 담긴다' },
      { measure: 'compare-960' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-compare-narrow',
    viewport: '380x520',
    steps: [
      { goto: url('compare', COMPARE_SCENE), fresh: true },
      COMPARE_READY,
      { assert: 'document.documentElement.scrollWidth <= innerWidth + 1', message: '380×520: 가로로 넘치지 않는다' },
      { assert: `(() => { const boxes = [...${SLOTS}].map((el) => el.getBoundingClientRect()); return boxes.every((box, i) => box.right <= innerWidth + 1 && (i === 0 || box.top >= boxes[i - 1].bottom - 1)) })()`, message: '380×520: 담은 선수 칸이 한 줄에 하나씩 쌓인다' },
      { eval: "document.querySelector('.cmp-attrs').scrollIntoView({ block: 'start' })" },
      { wait: 300 },
      { assert: "[...document.querySelectorAll('.cmp-attr')].every((row) => { const box = row.getBoundingClientRect(); return box.right <= innerWidth + 1 && row.scrollWidth <= row.clientWidth + 1 && row.querySelector('.cmp-attr-name').getBoundingClientRect().width > 40 })", message: '380×520: 능력치 줄이 창 안에 들어가고 이름이 보인다' },
      { assert: "[...document.querySelectorAll('.cmp-area')].every((row) => row.getBoundingClientRect().right <= innerWidth + 1)", message: '380×520: 영역 줄이 창 안에 들어간다' },
      { measure: 'compare-380' },
      { shot: 'end' }
    ]
  },
  {
    // 두 명과 한 명: 두 명이면 둘을 견주고, 한 명만 남으면 견주는 표시(굵은 이름, 색 칸, 안내 줄)가 사라진다
    name: 'keys-compare-two',
    viewport: '1304x800',
    steps: [
      { goto: url('compare', 'compare=1001,1005'), fresh: true },
      COMPARE_READY,
      { assert: `${SLOTS}.length === 2 && document.querySelector('.cmp-slot-empty .cmp-add') !== null`, message: '두 명을 담으면 셋째 칸은 선수 넣기다' },
      { assert: "[...document.querySelectorAll('.cmp-area')].every((row) => row.querySelectorAll('.cmp-bar').length === 2) && [...document.querySelectorAll('.cmp-attr')].every((row) => row.querySelectorAll('.cmp-val').length === 2)", message: '막대와 값이 선수 둘의 것이다' },
      { assert: ATTR_RULES, message: '두 명일 때도 굵은 이름과 색 칸이 규칙과 맞는다' },
      { assert: "(() => { const body = document.querySelector('.cmp-body').getBoundingClientRect(); const glance = document.querySelector('.cmp-glance').getBoundingClientRect(); const attrs = document.querySelector('.cmp-attrs').getBoundingClientRect(); return glance.right <= attrs.left + 1 && attrs.right <= body.right + 1 })()", message: '1304×800: 한눈에 보기와 능력치 하나하나가 나란히 놓인다' },
      { assert: "(() => { const tops = [...document.querySelectorAll('.cmp-group')].map((el) => Math.round(el.getBoundingClientRect().top)); return tops.length === 3 && new Set(tops).size === 1 })()", message: '1304×800: 능력치 묶음 셋이 한 줄에 나란히 놓인다' },
      { shot: 'two' },
      { click: { selector: '.cmp-slot[data-who="1"] .btn' } },
      { wait: { until: `${SLOTS}.length === 1` } },
      { assert: "document.querySelector('.cmp-verdict').textContent.includes('한 명만 담겨 있습니다')", message: '한 명만 남으면 한 명 더 넣으라고 말한다' },
      { assert: "document.querySelectorAll('.cmp-attr[data-wide=\"true\"]').length === 0 && document.querySelectorAll('.cmp-val[data-top=\"true\"]').length === 0 && document.querySelector('.cmp-hint') === null", message: '한 명일 때는 굵은 이름과 색 칸, 그 안내 줄이 없다' },
      { assert: "document.querySelector('.cmp-add').textContent.includes('2명 더 넣을 수 있습니다')", message: '빈 칸이 두 명 더 넣을 수 있다고 말한다' },
      { click: { selector: '.cmp-slot[data-who="0"] .btn' } },
      { wait: { until: "document.querySelector('.ui-empty') !== null" } },
      { assert: `${SLOTS}.length === 0 && document.querySelector('.cmp-add') !== null && document.querySelector('.cmp-body') === null`, message: '모두 빼면 빈 화면과 선수 넣기 칸만 남는다' }
    ]
  },
  {
    name: 'keys-compare-empty',
    viewport: '1304x800',
    steps: [
      { goto: url('compare'), fresh: true },
      { wait: { until: "document.querySelector('.ui-empty') !== null" } },
      { assert: "document.querySelector('.page-head h1').textContent === '선수 비교'", message: '머리는 PageHead(.page-head)다' },
      { assert: "document.querySelector('.ui-empty .btn.primary').textContent.includes('스쿼드로 가기')", message: '빈 화면의 다음 할 일 단추는 하나(스쿼드로 가기)다' },
      { assert: "document.querySelector('.cmp-add').textContent.includes('선수 넣기') && document.querySelector('.cmp-add').textContent.includes('3명까지')", message: '빈 화면에도 선수 넣기 칸이 있다' },
      // 키보드로 넣는다: 칸은 단추라 Enter로 목록을 열고 화살표와 Enter로 고른다
      { eval: "document.querySelector('.cmp-add').focus()" },
      { key: 'Enter' },
      { wait: { until: "document.querySelector('.float-list:popover-open') !== null" } },
      { key: 'ArrowDown' },
      { key: 'Enter' },
      { wait: { until: `${SLOTS}.length === 1`, timeout: 8000 } },
      { assert: "document.querySelector('.ui-empty') === null && document.querySelector('.cmp-body') !== null", message: '키보드로 선수를 넣으면 빈 화면이 비교 화면으로 바뀐다' },
      { goto: url('compare', 'empty'), fresh: true },
      { wait: { until: "document.querySelector('.ui-empty') !== null" } },
      { assert: "document.querySelector('.ui-empty .btn').textContent.includes('세이브 고르기')", message: '세이브가 없으면 빈 화면의 단추는 세이브 고르기다' }
    ]
  },
  {
    name: 'keys-connect-states',
    viewport: '1304x800',
    steps: [
      { goto: url('home'), fresh: true },
      { wait: { until: "document.querySelector('.ui-steps') !== null" } },
      { assert: "document.querySelector('.page-head h1').textContent === '연결'", message: "화면 제목이 '연결'이다" },
      // 맨 위 띠: 지금 연결 상태를 한 문장으로(위쪽 메뉴의 연결 단추와 같은 말), 세이브를 적용했으면 다음 할 일 단추
      { assert: "document.querySelector('.cn-hero-big').textContent.trim().endsWith('연결됨') && document.querySelector('.conn').textContent.includes(document.querySelector('.cn-hero-big').textContent.trim()) && document.querySelector('.cn-hero-sub').textContent.trim().length > 5", message: '띠가 연결 상태를 한 문장으로 말하고 위쪽 메뉴의 연결 단추와 같은 말이다' },
      { assert: "[...document.querySelectorAll('.cn-hero .btn')].map((b) => b.textContent.trim()).join() === '게임에서 값 다시 받기,대시보드 보기' && document.querySelectorAll('.cn-hero .btn.hero').length === 1 && document.querySelectorAll('.start .btn.primary').length === 0", message: '세이브를 적용했으면 띠에 대시보드 보기(주 단추 하나)와 게임에서 값 다시 받기가 있다' },
      { assert: "(() => { const steps = document.querySelector('.start-steps').getBoundingClientRect(); const side = document.querySelector('.start-side').getBoundingClientRect(); const hero = document.querySelector('.cn-hero').getBoundingClientRect(); return hero.bottom <= steps.top + 1 && steps.right <= side.left + 1 && Math.abs(steps.top - side.top) < 2 })()", message: '1304×800: 띠 아래에 걸음(왼쪽)과 옆 카드(오른쪽)가 두 단으로 놓인다' },
      { assert: "[...document.querySelectorAll('.start-side .panel h2')].map((h) => h.textContent.trim()).join() === '게임,지금 쓰는 값,이 앱이 건드리는 것'", message: '옆 카드는 게임, 지금 쓰는 값, 이 앱이 건드리는 것이다' },
      { click: { selector: '.cn-hero .btn', text: '대시보드 보기' } },
      { wait: { until: "document.querySelector('.dash-top') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.nav-item[aria-current=\"page\"]').dataset.route === 'dashboard'", message: '띠의 대시보드 보기를 누르면 대시보드로 간다' },
      { goto: url('home'), fresh: true },
      { wait: { until: "document.querySelector('.ui-steps') !== null" } },
      { assert: "[...document.querySelectorAll('.ui-step-title')].map((t) => t.textContent.replace(', 끝남', '')).join('|') === '세이브 고르기|내 팀 확인|적용'", message: '걸음은 세이브 고르기, 내 팀 확인, 적용 순서다(StepPath)' },
      { assert: "document.querySelectorAll('.ui-step-done').length === 3", message: '세이브를 적용했고 내 팀도 알면 걸음 셋이 모두 끝났다(실제 상태)' },
      { assert: "[...document.querySelectorAll('.panel h2')].some((h) => h.textContent === '지금 쓰는 값') && ![...document.querySelectorAll('h2')].some((h) => h.textContent === '자료 쓰기')", message: "'자료 쓰기'가 '지금 쓰는 값'으로 바뀌었다" },
      { assert: "['세이브 파일은 읽기만 합니다', '게임에는 사용자가 누를 때만 손댑니다', '이 PC 밖으로 나가는 것은'].every((t) => document.querySelector('.start-trust').textContent.includes(t))", message: '믿음 문장 세 줄이 모두 보인다' },
      { assert: "document.body.textContent.split('세이브 파일은 읽기만 합니다').length === 2", message: '믿음 문장은 이 화면에서 한 번씩만 나온다' },
      { assert: "!document.body.textContent.includes('자료 쓰기') && !document.body.textContent.includes('FM 켜기')", message: '옛 걸음 이름(자료 쓰기, FM 켜기)이 없다' },
      { assert: "document.querySelector('.start-state').textContent.includes('연결됨') && !document.querySelector('.start-state').textContent.includes(' · ')", message: '연결됨: 플러그인 줄에 가운뎃점 구분이 없다' },
      { goto: url('home', 'off'), fresh: true },
      { wait: { until: "document.querySelector('.start-state') !== null" } },
      { assert: "document.querySelector('.start-state strong').textContent === '게임과 연결되지 않음'", message: '?off: 한 번도 연결된 적이 없으면 게임과 연결되지 않음' },
      { assert: "document.querySelector('.cn-hero-big').textContent.trim() === '게임과 연결되지 않음' && [...document.querySelectorAll('.cn-hero .btn')].map((b) => b.textContent.trim()).join() === '대시보드 보기'", message: '?off: 띠도 같은 말을 하고, 게임이 꺼져 있으면 값 다시 받기 단추가 없다' },
      { assert: "document.querySelectorAll('.start-reasons li').length === 2", message: '?off: 까닭 둘이 나란히 적힌다' },
      { assert: "document.querySelector('.start-reasons li:nth-child(1)').textContent.includes('FM이 꺼져 있습니다.') && document.querySelector('.start-reasons li:nth-child(2)').textContent.includes('플러그인이 없거나 낮은 버전')", message: '?off: 까닭은 게임이 꺼져 있음, 플러그인이 없거나 낮음이다' },
      { assert: "document.querySelector('.start-reasons').textContent.includes('확인') || document.querySelector('.start-reasons').textContent.includes('이어집니다')", message: '?off: 확인하는 법이 까닭마다 붙는다' },
      { goto: url('home', 'off&seen'), fresh: true },
      { wait: { until: "document.querySelector('.start-state') !== null" } },
      { assert: "document.querySelector('.start-state strong').textContent === 'FM이 꺼져 있음'", message: '?off&seen: 이번 실행에서 연결된 적이 있으면 FM이 꺼져 있음' },
      { assert: "document.querySelector('.start-state').textContent.includes('다시 잇는 법')", message: '?off&seen: 다시 잇는 법이 적힌다' },
      { assert: "document.querySelector('.start-reasons') === null", message: '?off&seen: 까닭 둘은 없다(까닭을 알 수 있다)' },
      { goto: url('home', 'old'), fresh: true },
      { wait: { until: "document.querySelector('.start-state') !== null" } },
      { assert: "document.querySelector('.start-state strong').textContent === '플러그인을 바꿔야 합니다'", message: '?old: 플러그인을 바꿔야 합니다' },
      { assert: "getComputedStyle(document.querySelector('.start-state .start-mark')).color !== getComputedStyle(document.querySelector('.start-state strong')).color", message: '?old: 주황은 아이콘으로만 알린다' },
      { goto: url('home', 'empty'), fresh: true },
      { wait: { until: "document.querySelector('.ui-steps') !== null" } },
      { assert: "document.querySelectorAll('.ui-step-done').length === 0 && document.querySelector('.ui-step-current .ui-step-title').textContent.includes('세이브 고르기')", message: '?empty: 끝난 걸음이 없고 지금 할 걸음은 세이브 고르기다' },
      { assert: "document.querySelector('.start .panel[aria-label=\"지금 쓰는 값\"]') === null", message: '?empty: 지금 쓰는 값 칸을 그리지 않는다(빈 패널을 늘어놓지 않는다)' },
      { assert: "document.querySelector('.cn-hero-big').textContent.trim() === '세이브 고르기' && document.querySelector('.cn-hero .btn') === null", message: '?empty: 띠가 세이브 고르기라고 말하고 단추는 없다(아래 걸음이 다음 할 일이다)' },
      { goto: url('home', 'noteam'), fresh: true },
      { wait: { until: "document.querySelector('.ui-steps') !== null" } },
      { assert: "document.querySelectorAll('.ui-step-done').length === 2 && document.querySelector('.ui-step-current .ui-step-title').textContent.includes('내 팀 확인')", message: '?noteam: 세이브와 적용은 끝났고 내 팀 확인이 지금 할 걸음이다(끝남 표시는 실제 상태)' },
      { assert: "document.querySelector('.club-picker') !== null", message: '?noteam: 내 팀 확인 걸음 안에 구단 고르기가 있다' },
      { assert: "document.querySelector('.cn-hero-big').textContent.trim() === '내 팀 확인'", message: '?noteam: 띠가 내 팀 확인이라고 말한다' },
      // 좁은 창: 옆 카드가 걸음 아래로 내려간다
      { goto: url('home'), fresh: true },
      { wait: { until: "document.querySelector('.ui-steps') !== null" } },
      { viewport: '380x700' },
      { wait: 400 },
      { assert: "document.documentElement.scrollWidth <= innerWidth + 1 && (() => { const steps = document.querySelector('.start-steps').getBoundingClientRect(); const side = document.querySelector('.start-side').getBoundingClientRect(); const hero = document.querySelector('.cn-hero').getBoundingClientRect(); return side.top >= steps.bottom - 1 && hero.right <= innerWidth + 1 })()", message: '380×700: 가로로 넘치지 않고 옆 카드가 걸음 아래로 내려간다' },
      { viewport: '1304x800' },
      { wait: 300 },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-connect-failed',
    viewport: '1304x800',
    steps: [
      { goto: url('home', 'scene=apply-failed'), fresh: true },
      { wait: { until: "document.querySelector('.ui-step-body .chat-caution') !== null" } },
      { assert: "document.querySelector('.ui-step-body .chat-caution').textContent.includes('세이브 파일을 찾지 못했습니다.')", message: '?scene=apply-failed: 적용 실패의 글이 걸음 안에 나온다' },
      { assert: "[...document.querySelectorAll('.ui-step-body .chat-caution + .start-actions .btn')].map((b) => b.textContent.trim()).join('|') === '다시 읽기|세이브 폴더'", message: "적용 실패 아래에 다음 할 일 단추 둘('다시 읽기', '세이브 폴더')이 있다" },
      { click: { selector: '.chat-caution + .start-actions .btn', text: '다시 읽기' } },
      { wait: { until: "document.querySelector('.backup-notice') !== null && document.querySelector('.ui-step-body .chat-caution') === null", timeout: 8000 } },
      { assert: "document.querySelector('.backup-notice').textContent.includes('적용했습니다')", message: '다시 읽기를 누르면 같은 세이브를 다시 적용하고 실패 글이 사라진다' },
      { shot: 'end' }
    ]
  },
  {
    // 목업은 적용이 늘 성공이라 ?scene=apply-fails로 실패하게 한다: 고른 세이브가 실패한 뒤에도 남고, '다시 읽기'는 그 세이브를 읽는다
    name: 'keys-connect-retry',
    viewport: '1304x800',
    steps: [
      { goto: url('home', 'scene=apply-fails'), fresh: true },
      { wait: { until: "document.querySelectorAll('.save-row').length === 3" } },
      { click: { selector: '.save-row', nth: 1 } },
      { eval: "window.__e = { picked: document.querySelectorAll('.save-row .save-name')[1].textContent, first: document.querySelectorAll('.save-row .save-name')[0].textContent }" },
      { assert: "window.__e.picked !== window.__e.first && !window.__e.picked.includes(window.__e.first)", message: '시험용 세이브 이름이 서로 겹치지 않는다(이름으로 어느 세이브를 읽었는지 가른다)' },
      { click: { selector: '.ui-step-body .btn.primary', text: '적용' } },
      { wait: { until: "document.querySelector('.ui-step-body .chat-caution') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.ui-step-body .chat-caution').textContent.includes(window.__e.picked)", message: '둘째 세이브를 골라 적용하다 실패하면 실패 글에 그 세이브의 이름이 나온다' },
      { assert: "document.querySelectorAll('.save-row input')[1].checked && !document.querySelectorAll('.save-row input')[0].checked", message: '실패한 뒤에도 고른 세이브(둘째)가 그대로 골라져 있다(적용해 둔 첫째로 돌아가지 않는다)' },
      { assert: "[...document.querySelectorAll('.chat-caution + .start-actions .btn')].map((b) => b.textContent.trim()).join('|') === '다시 읽기|세이브 폴더'", message: '실패 아래에 다음 할 일 단추 둘이 있다' },
      { eval: "document.querySelector('.chat-caution').scrollIntoView({ block: 'center' })" },
      { wait: 300 },
      { shot: 'failed' },
      { eval: "document.querySelector('.ui-step-body .chat-caution').setAttribute('data-old', '1')" },
      { click: { selector: '.chat-caution + .start-actions .btn', text: '다시 읽기' } },
      { wait: { until: "document.querySelector('.ui-step-body .chat-caution') !== null && document.querySelector('.ui-step-body .chat-caution[data-old]') === null" } },
      { assert: "document.querySelector('.ui-step-body .chat-caution').textContent.includes(window.__e.picked) && !document.querySelector('.ui-step-body .chat-caution').textContent.includes(window.__e.first)", message: '다시 읽기는 실패한 그 세이브(둘째)를 다시 읽는다(적용해 둔 첫째를 읽지 않는다)' },
      { assert: "document.querySelectorAll('.save-row input')[1].checked", message: '다시 읽기가 또 실패해도 고른 세이브는 그대로다' },
      { click: { selector: '.save-row', nth: 2 } },
      { assert: "document.querySelector('.ui-step-body .chat-caution') === null", message: '실패한 뒤 다른 세이브(셋째)를 고르면 실패 글이 걷힌다' },
      { assert: "[...document.querySelectorAll('.ui-step-body .btn')].some((b) => b.textContent.trim() === '적용' && b.classList.contains('primary'))", message: '보통의 적용 단추 줄이 돌아와 방금 고른 세이브를 적용한다' },
      { click: { selector: '.save-row', nth: 0 } },
      { assert: "[...document.querySelectorAll('.ui-step-body .btn')].some((b) => b.textContent.trim() === '다시 읽기' && !b.classList.contains('primary'))", message: '적용해 둔 첫째를 다시 고르면 단추는 다시 읽기다' },
      { shot: 'end' }
    ]
  },
  {
    // 세이브 폴더가 비어 있는 첫 화면: 다음 할 일 단추는 세이브 폴더 하나다
    name: 'keys-connect-nosaves',
    viewport: '1304x800',
    steps: [
      { goto: url('home', 'empty&scene=no-saves'), fresh: true },
      { wait: { until: "document.querySelector('.ui-step-body .ui-empty') !== null" } },
      { assert: "document.querySelector('.ui-step-body .ui-empty-title').textContent.includes('세이브 폴더에 세이브가 없습니다')", message: '세이브가 하나도 없으면 빈 화면이 걸음 안에 나온다' },
      { assert: "[...document.querySelectorAll('.ui-step-body .ui-empty .btn')].map((b) => b.textContent.trim()).join('|') === '세이브 폴더'", message: '빈 화면의 다음 할 일 단추는 하나(세이브 폴더)다: 빈 폴더를 열어 확인할 길이 있다' },
      { assert: "(() => { const apply = document.querySelector('.ui-step-body .btn.primary'); return apply !== null && apply.textContent.trim() === '적용' && apply.disabled })()", message: '고를 세이브가 없으면 적용 단추는 눌리지 않고 이름도 적용이다(다시 읽을 것이 없다)' },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-connect-apply',
    viewport: '1304x800',
    steps: [
      { goto: url('home'), fresh: true },
      { wait: { until: "document.querySelector('.ui-steps') !== null" } },
      { click: { selector: '.save-row', nth: 1 } },
      { assert: "[...document.querySelectorAll('.ui-step-body .btn')].some((b) => b.textContent.trim() === '적용' && b.classList.contains('primary'))", message: '다른 세이브를 고르면 적용 단추가 주 단추가 된다' },
      { click: { selector: '.ui-step-body .btn.primary', text: '적용' } },
      { wait: { until: "document.querySelector('.backup-notice') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.backup-notice').textContent.includes('적용했습니다')", message: '적용하면 결과 글이 나온다' },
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
  photo('editor-edits', (theme) => [
    { goto: url('editor', 'scene=editor-edits', themeQuery(theme)), fresh: true },
    { wait: { until: `${BAR_TITLE}.includes('선수 3명의 고친 값 12칸')`, timeout: 8000 } },
    { assert: `${BAR_TITLE}.includes('12칸')`, message: '고친 값 셋이 담겨 있다' }
  ]),
  photo('editor-applied', (theme) => [
    { goto: url('editor', 'scene=editor-applied', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.ed-save-line') !== null", timeout: 8000 } },
    { assert: "document.querySelector('.ed-save-line') !== null", message: '반영한 뒤 저장 상태 줄이 있다' }
  ]),
  photo('editor-failed', (theme) => [
    { goto: url('editor', 'scene=editor-failed', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.ed-report li') !== null", timeout: 8000 } },
    { assert: "document.querySelectorAll('.ed-report li').length === 3", message: '일부만 들어간 결과 줄이 보인다' }
  ]),
  photo('editor-radar', (theme) => [
    { goto: url('editor', 'scene=editor-edits', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.ed-card .radar svg') !== null", timeout: 8000 } },
    { eval: "document.querySelector('.ed-card .radar').scrollIntoView({ block: 'center' })" },
    { wait: 300 }
  ]),
  photo('connect-failed', (theme) => [
    { goto: url('home', 'scene=apply-failed', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.ui-step-body .chat-caution') !== null" } },
    { eval: "document.querySelector('.chat-caution').scrollIntoView({ block: 'center' })" },
    { wait: 300 }
  ]),
  photo('connect-nosaves', (theme) => [
    { goto: url('home', 'empty&scene=no-saves', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.ui-step-body .ui-empty') !== null" } },
    { assert: "document.querySelector('.ui-step-body .ui-empty .btn') !== null", message: '세이브 폴더가 비어 있어도 다음 할 일 단추가 있다' }
  ]),
  photo('compare', (theme) => [
    { goto: url('compare', COMPARE_SCENE, themeQuery(theme)), fresh: true },
    COMPARE_READY,
    { assert: `${SLOTS}.length === 3`, message: '비교에 선수 셋이 담겨 있다' }
  ]),
  photo('compare-attrs', (theme) => [
    { goto: url('compare', COMPARE_SCENE, themeQuery(theme)), fresh: true },
    COMPARE_READY,
    { eval: "document.querySelector('.cmp-attrs').scrollIntoView({ block: 'start' })" },
    { wait: 300 }
  ])
]

export default {
  unit: 'E',
  scenarios: [...keys, ...photos]
}
