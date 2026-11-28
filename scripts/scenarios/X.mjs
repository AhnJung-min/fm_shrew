/*
  단위 X(설명: 점수 풀이, 계산 방법 창, 전술판 말, 설정의 용어 풀이)의 시나리오. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/X.mjs --url http://127.0.0.1:<포트> --out <폴더> [--only 이름,이름]
  이름이 keys-로 시작하는 것은 단언(펼치기 한 번, 총점과 합계식, 접힌 줄 높이, 대비, 창 닫기)이고, photo-로 시작하는 것은 증거 사진이다.
  단언이 하나라도 틀리면 이 명령은 0이 아닌 값으로 끝난다. 사진마다 브라우저 문제(콘솔 오류 등)가 json의 problems에 적힌다.
  사진 걸음은 옛 화면(앞)과 새 화면(뒤)에서 같은 이름의 사진이 나오도록 두 쪽에서 모두 듣는 선택자와 걸음만 쓴다(앞뒤 견주기).
  미리보기 자료에는 '정보 없음'으로 보통 처리된 항목이 없어서, 빗금 막대의 대비는 같은 CSS 클래스를 가진 표본 요소를 화면에 더해 잰다.
*/

const SIZES = ['1304x800', '960x700']
const THEMES = ['blue', 'black']
const themeQuery = (theme) => (theme === 'black' ? 'theme=black' : '')
const url = (screen, ...queries) => {
  const query = queries.filter(Boolean).join('&')
  return `/${query ? '?' + query : ''}#${screen}`
}

/** 대비비(WCAG)를 재는 도우미 */
const CONTRAST = `
  const parse = (css) => css.match(/[\\d.]+/g).slice(0, 4).map(Number)
  const lum = (css) => {
    const [r, g, b] = parse(css).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
`

/** 영입 후보 표의 첫 줄(이름 칸이 고정 칸이라 표가 가로로 밀리지 않는다)을 누른다 */
const PICK_FIRST_ROW = [
  { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
  { click: '.table-scroll tbody tr.row td.sticky-col' },
  { wait: { until: "document.querySelector('.reco-toggle, .bd-toggle') !== null" } }
]

/** 접혀 있을 때만 점수 풀이를 편다(앞 화면은 .reco-toggle, 뒤 화면은 .bd-toggle. 장면 열쇠로 이미 열려 있으면 그대로 둔다) */
const OPEN_BREAKDOWN = [
  { eval: "(() => { const button = document.querySelector('.reco-toggle[aria-expanded=\"false\"], .bd-toggle[aria-expanded=\"false\"]'); if (button) button.click() })()" },
  { wait: { until: "document.querySelector('.reco-body, .bd-body') !== null" } },
  { wait: 200 }
]

const MOVE_MOUSE_AWAY = { hover: { x: 3, y: 3 } }

/** 걸음을 크기 × 테마마다 되풀이해 사진 한 묶음(scenario)으로 만든다 */
const photo = (name, sizes, make) => ({
  name: `photo-${name}`,
  steps: sizes.flatMap((size) => THEMES.flatMap((theme) => [{ viewport: size }, ...make(theme), MOVE_MOUSE_AWAY, { wait: 150 }, { shot: `${size}-${theme}` }]))
})

const photos = [
  // 영입 후보: 한 줄만 접힌 점수 풀이
  photo('targets-folded', SIZES, (theme) => [{ goto: url('targets', themeQuery(theme)), fresh: true }, ...PICK_FIRST_ROW]),
  // 영입 후보: 펼친 점수 풀이(뒤 화면은 ?scene=breakdown-open으로 처음부터 열려 있다)
  photo('targets-open', SIZES, (theme) => [{ goto: url('targets', 'scene=breakdown-open', themeQuery(theme)), fresh: true }, ...PICK_FIRST_ROW, ...OPEN_BREAKDOWN]),
  // 계산 방법 창(뒤 화면은 ?scene=method로 창이 처음부터 열린다. 앞 화면에는 같은 글이 펼친 풀이 안의 접이식이라, 줄을 골라 풀이를 펴고 접이식을 연다)
  photo('targets-method', ['1304x800'], (theme) => [
    { goto: url('targets', 'scene=method', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
    { eval: "if (!document.querySelector('dialog[open]')) document.querySelector('.table-scroll tbody tr.row td.sticky-col')?.click()" },
    { wait: { until: "document.querySelector('dialog[open]') !== null || document.querySelector('.reco-toggle-name') !== null" } },
    { eval: "if (!document.querySelector('dialog[open]')) document.querySelector('.reco-toggle')?.click()" },
    { wait: { until: "document.querySelector('dialog[open]') !== null || document.querySelector('.reco-body') !== null" } },
    { eval: "(() => { const summary = document.querySelector('.reco-explain summary'); if (summary && !summary.parentElement.open) summary.click() })()" },
    { wait: 300 }
  ]),
  // 스쿼드 전술판: 자리 하나를 골라 연 풀이
  photo('squad-slot', ['1304x800'], (theme) => [
    { goto: url('squad', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
    { click: { selector: '[aria-label="보기 방식"] button', text: '전술판' } },
    { wait: { until: "document.querySelector('.tp-slot') !== null" } },
    { click: '.tp-need' },
    { wait: { until: "document.querySelector('.slot-detail') !== null" } },
    { eval: "document.querySelector('.slot-detail')?.scrollIntoView({ block: 'start' })" },
    { wait: 200 }
  ]),
  // 스쿼드 전술판 전체(자리 상자의 적합도와 보강 필요도 낱말)
  photo('squad-pitch', ['1304x800'], (theme) => [
    { goto: url('squad', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelectorAll('.ptable tbody tr.row').length > 3" } },
    { click: { selector: '[aria-label="보기 방식"] button', text: '전술판' } },
    { wait: { until: "document.querySelector('.tp-slot') !== null" } },
    { wait: 200 }
  ]),
  // 설정: 용어 풀이 구역
  photo('settings-glossary', ['1304x800'], (theme) => [
    { goto: url('settings', themeQuery(theme)), fresh: true },
    { wait: { until: "document.querySelector('.settings') !== null" } },
    { eval: "document.querySelector('.gloss-panel')?.scrollIntoView({ block: 'start' })" },
    { wait: 200 }
  ])
]

export default {
  unit: 'X',
  scenarios: [...photos]
}
