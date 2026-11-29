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

const SIZES = ['1304x800', '960x700']
const THEMES = ['blue', 'black']
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
const url = (screen, ...queries) => {
  const query = queries.filter(Boolean).join('&')
  return `/${query ? '?' + query : ''}#${screen}`
}

/** 비교 장면: 내 팀의 필드 플레이어 셋(지어낸 선수들, 첫째가 기준이라 점선) */
const COMPARE_SCENE = 'compare=1001,1005,1009'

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
const BUTTON_TEXT = "[...document.querySelectorAll('.page-head .btn.primary')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).join('|')"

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
      { assert: `${BUTTON_TEXT}.includes('게임에 반영 1명, 1칸')`, message: "주 단추에 개수가 적힌다: '게임에 반영 1명, 1칸'" },
      { key: 'ArrowDown' },
      { key: 'ArrowDown' },
      { assert: 'Number(document.activeElement.value) === Number(window.__e.value) - 1', message: '↓는 값을 1 내린다' },
      { key: 'ArrowUp' },
      { assert: `${BUTTON_TEXT} === '게임에 반영' && document.querySelectorAll('.pl-input.changed').length === 0`, message: '원래 값으로 돌아오면 고친 칸도 개수도 사라진다' },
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
      { wait: { until: `${BUTTON_TEXT}.includes('게임에 반영 3명, 12칸')`, timeout: 8000 } },
      { assert: `${BUTTON_TEXT}.includes('게임에 반영 3명, 12칸')`, message: "?scene=editor-edits: 단추가 '게임에 반영 3명, 12칸'이다" },
      { assert: "document.querySelector('.ed-save-line') === null", message: '반영하기 전에는 저장 상태 줄이 없다' },
      { assert: "document.querySelector('.ed-trust').textContent.startsWith('게임에는 사용자가 누를 때만 손댑니다') && document.querySelector('.page-head .page-sub') === null", message: '위쪽 안내는 믿음 문장(둘째 줄) 하나이고 머리 줄은 길어지지 않는다' },
      { assert: "document.querySelector('.ed-info') !== null && !document.querySelector('.ed-info').open", message: "나머지 안내는 접힌 '에디터 안내 자세히' 안에 있다" },
      { click: { selector: '.page-head .btn.primary' } },
      { assert: `${DIALOG} !== null`, message: '게임에 반영을 누르면 확인창이 열린다(확인창 문장은 A가 바꾼 그대로)' },
      { click: { selector: 'dialog[open] .btn', text: '게임에 반영' } },
      { wait: { until: "document.querySelector('.ed-save-line') !== null", timeout: 8000 } },
      { assert: "document.querySelector('.ed-save-line').textContent.trim() === '게임에 반영했습니다. 아직 게임에서 저장하지 않았습니다'", message: '반영한 뒤 단추 옆에 저장 상태 한 줄이 나온다(아직 저장하지 않았음)' },
      { assert: `${BUTTON_TEXT} === '게임에 반영'`, message: '모두 들어갔으면 단추의 개수가 사라진다' },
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
      { assert: `${BUTTON_TEXT}.includes('게임에 반영 2명, 9칸')`, message: '못 들어간 두 선수의 고친 값은 남아 있고 단추의 개수도 남은 것만 센다(2명, 9칸)' },
      { assert: "document.querySelector('.ed-save-line') !== null", message: '값이 하나라도 들어갔으면 저장 상태 줄이 있다' },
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
    name: 'keys-compare',
    viewport: '960x700',
    steps: [
      { goto: url('compare', COMPARE_SCENE), fresh: true },
      { wait: { until: "document.querySelector('.radar svg') !== null", timeout: 8000 } },
      { assert: "document.querySelectorAll('.compare-legend li').length === 3", message: '?compare=번호,번호,번호: 선수 셋이 담긴다' },
      { assert: "document.querySelectorAll('.radar svg path.radar-subject, .radar svg path.radar-basis').length === 2", message: '그림에는 한 번에 두 모양(path 둘)만 그린다' },
      { assert: "getComputedStyle(document.querySelector('.radar-basis')).strokeDasharray !== 'none'", message: '처음 고른 선수(기준)가 점선이다' },
      { assert: "document.querySelector('.compare-legend li:nth-child(1)').textContent.includes('점선')", message: '첫째 선수 줄에 기준, 점선 표지가 있다' },
      { assert: "document.querySelector('.compare-legend li:nth-child(2)').textContent.includes('실선')", message: '이름 칩으로 고른 둘째 선수가 실선이다' },
      { assert: "document.querySelector('.compare-legend li:nth-child(3)').textContent.includes('그림에는 없고')", message: '셋째 선수는 그림에 없고 값은 표에 있다고 적힌다' },
      { assert: "document.querySelectorAll('.compare-pick .chip').length === 2", message: '실선으로 볼 선수를 고르는 이름 칩이 둘이다(첫째는 기준이라 칩이 없다)' },
      { assert: "document.querySelector('.compare-pick .chip[aria-pressed=true]') === document.querySelectorAll('.compare-pick .chip')[0]", message: '처음에는 둘째 선수의 칩이 눌려 있다' },
      { click: { selector: '.compare-pick .chip', nth: 1 } },
      { assert: "document.querySelectorAll('.compare-pick .chip')[1].getAttribute('aria-pressed') === 'true'", message: '셋째 선수의 이름 칩을 누르면 그 선수가 실선이 된다' },
      { assert: "document.querySelector('.compare-legend li:nth-child(3)').textContent.includes('실선') && document.querySelector('.compare-legend li:nth-child(2)').textContent.includes('그림에는 없고')", message: '둘째 선수는 그림에서 빠지고 값은 표에 남는다' },
      { assert: NO_SERIES_COLOR, message: '선수별 색(--series-*)을 읽는 곳이 없다' },
      { assert: "document.querySelectorAll('.swatch').length === 0", message: '선수 색 견본(.swatch)이 없다' },
      { assert: `${RADAR_TEXT_MIN} >= 12.5`, message: '960×700에서 비교 그림의 SVG 글자가 12.5px 이상이다' },
      { assert: RADAR_TEXT_INSIDE, message: '비교 그림의 축 이름이 잘리지 않는다' },
      { assert: "document.querySelectorAll('.compare-table .attr-core').length > 0 && document.querySelectorAll('.compare-table .attr-support').length > 0", message: '표의 능력치 이름이 핵심(.attr-core)과 도움(.attr-support)으로 나뉜다' },
      { assert: "(() => { const core = document.querySelector('.compare-table .attr-core'); const support = document.querySelector('.compare-table .attr-support'); return Number(getComputedStyle(core).fontWeight) === 600 && Number(getComputedStyle(support).fontWeight) === 400 })()", message: '핵심은 600, 도움은 400이다(색이 아니라 굵기)' },
      { assert: "document.querySelector('.compare-core-note') !== null && document.querySelector('.compare-core-note').textContent.includes('핵심 능력치')", message: '굵은 이름의 뜻을 한 줄로 적는다' },
      { click: { selector: '.compare-legend li:nth-child(1) .btn' } },
      { assert: "document.querySelectorAll('.compare-legend li').length === 2", message: '빼기를 누르면 담은 선수가 둘로 줄고 그림은 계속 그려진다' },
      { assert: "document.querySelector('.compare-legend li:nth-child(1)').textContent.includes('점선')", message: '기준을 빼면 다음 선수가 새 기준(점선)이 된다' },
      { measure: 'compare-960' },
      { measure: { name: 'compare-radar-text-960', eval: RADAR_TEXT_MIN } },
      { shot: 'end' }
    ]
  },
  {
    name: 'keys-compare-narrow',
    viewport: '380x520',
    steps: [
      { goto: url('compare', COMPARE_SCENE), fresh: true },
      { wait: { until: "document.querySelector('.radar svg') !== null", timeout: 8000 } },
      { eval: "document.querySelector('.compare-chart .radar').scrollIntoView({ block: 'center' })" },
      { wait: 300 },
      { assert: `${RADAR_TEXT_MIN} >= 12.5`, message: '380×520에서 비교 그림의 SVG 글자가 12.5px 이상이다' },
      { assert: RADAR_TEXT_INSIDE, message: '380×520에서 축 이름이 잘리지 않는다' },
      { measure: 'compare-380' },
      { measure: { name: 'compare-radar-text-380', eval: RADAR_TEXT_MIN } },
      { shot: 'end' }
    ]
  },
  {
    // 실선으로 볼 선수는 사용자가 고른 사람이다: 담은 선수가 줄었다가 늘어도 새로 담은 선수가 실선을 가로채지 않는다
    name: 'keys-compare-subject',
    viewport: '960x700',
    steps: [
      { goto: url('compare', COMPARE_SCENE), fresh: true },
      { wait: { until: "document.querySelector('.radar svg') !== null", timeout: 8000 } },
      { click: { selector: '.compare-pick .chip', nth: 1 } },
      { eval: "window.__e = document.querySelector('.compare-legend li:nth-child(3) strong').textContent" },
      { assert: "document.querySelector('.compare-legend li:nth-child(3)').textContent.includes('실선')", message: '셋째 선수의 이름 칩을 누르면 셋째 선수가 실선이다' },
      { click: { selector: '.compare-legend li:nth-child(1) .btn' } },
      { assert: "document.querySelector('.compare-legend li:nth-child(2) strong').textContent === window.__e && document.querySelector('.compare-legend li:nth-child(2)').textContent.includes('실선')", message: '기준을 빼도 고른 선수가 실선으로 남는다(이제 둘째 자리)' },
      { eval: "(() => { const select = document.querySelector('select[aria-label=\"비교에 넣을 선수\"]'); select.value = select.options[1].value; select.dispatchEvent(new Event('change', { bubbles: true })) })()" },
      { wait: { until: "document.querySelectorAll('.compare-legend li').length === 3" } },
      { assert: "document.querySelector('.compare-legend li:nth-child(2) strong').textContent === window.__e && document.querySelector('.compare-legend li:nth-child(2)').textContent.includes('실선')", message: '선수를 다시 담아도 사용자가 고른 선수가 실선이다(새로 담은 선수가 가로채지 않는다)' },
      { assert: "document.querySelector('.compare-legend li:nth-child(3)').textContent.includes('그림에는 없고')", message: '새로 담은 선수는 그림에 없고 값은 표에 있다' },
      { shot: 'end' }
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
      { goto: url('home', 'noteam'), fresh: true },
      { wait: { until: "document.querySelector('.ui-steps') !== null" } },
      { assert: "document.querySelectorAll('.ui-step-done').length === 2 && document.querySelector('.ui-step-current .ui-step-title').textContent.includes('내 팀 확인')", message: '?noteam: 세이브와 적용은 끝났고 내 팀 확인이 지금 할 걸음이다(끝남 표시는 실제 상태)' },
      { assert: "document.querySelector('.club-picker') !== null", message: '?noteam: 내 팀 확인 걸음 안에 구단 고르기가 있다' },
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
    { wait: { until: `${BUTTON_TEXT}.includes('게임에 반영 3명, 12칸')`, timeout: 8000 } },
    { assert: `${BUTTON_TEXT}.includes('3명, 12칸')`, message: '고친 값 셋이 담겨 있다' }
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
    { wait: { until: "document.querySelector('.radar svg') !== null", timeout: 8000 } },
    { assert: "document.querySelectorAll('.compare-legend li').length === 3", message: '비교에 선수 셋이 담겨 있다' }
  ]),
  photo('compare-table', (theme) => [
    { goto: url('compare', COMPARE_SCENE, themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.compare-table') !== null", timeout: 8000 } },
    { eval: "document.querySelector('.compare-table-wrap').scrollIntoView({ block: 'start' })" },
    { wait: 300 }
  ])
]

export default {
  unit: 'E',
  scenarios: [...keys, ...photos]
}
