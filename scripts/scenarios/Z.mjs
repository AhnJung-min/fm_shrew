/*
  단위 Z(그림 대조용 기록): 화면마다 보이는 모든 요소의 자리와 크기, 글자색, 바탕색, 글자 크기와 굵기, 그리고 글자 덩어리의 자리를 적어 둔다. 단언은 없다.
  같은 시나리오를 미리보기(개발 서버)와 빌드본(vite build 뒤 vite preview)에 한 번씩 돌린 다음 scripts/ui-parity.mjs로 두 기록을 견준다.

  왜 필요한가: 개발 서버와 빌드본은 CSS 파일이 합쳐지는 순서가 다르다. 서로 다른 파일의 두 규칙이 같은 세기로 같은 속성을 정하면
  (예: 옛 .rec-total의 justify-items와 .score-block의 place-items) 개발 서버에서는 멀쩡한데 실제 앱에서만 모양이 달라진다.
  다른 묶음의 시나리오는 개발 서버에서만 돌므로 이런 차이를 잡지 못한다.

    node scripts/ui-shots.mjs run scripts/scenarios/Z.mjs --url http://127.0.0.1:<개발 서버 포트> --out <폴더A>
    node scripts/ui-shots.mjs run scripts/scenarios/Z.mjs --url http://127.0.0.1:<빌드본 포트> --out <폴더B>
    node scripts/ui-parity.mjs <폴더A>/results.json <폴더B>/results.json

  빌드본 띄우기(저장소 폴더에서):
    npx vite build --config vite.web.config.ts --outDir <빈 폴더의 절대 경로> --emptyOutDir
    npx vite preview --config vite.web.config.ts --outDir <같은 폴더> --port <포트> --host 127.0.0.1 --strictPort
*/

/**
 * 보이는 요소마다 한 줄: 이름(태그와 클래스), 자리와 크기(0.5px 단위), 글자색, 바탕색, 글자 크기, 굵기.
 * 요소 바로 아래의 글자 덩어리(글자 노드)도 한 줄씩 적는다: 칸의 크기는 같은데 그 안의 글자만 한쪽으로 쏠리는 차이(칸 안 맞춤이 달라진 경우)를 잡으려는 것이다.
 */
const DUMP = `(() => {
  const half = (n) => Math.round(n * 2) / 2
  const lines = []
  for (const el of document.querySelectorAll('body *')) {
    const tag = el.tagName.toLowerCase()
    if (tag === 'script' || tag === 'style') continue
    // 그림(svg) 안쪽의 선과 글자는 건너뛴다(그림 틀의 자리와 크기만 본다)
    if (tag !== 'svg' && el.closest('svg')) continue
    const box = el.getBoundingClientRect()
    if (box.width === 0 && box.height === 0) continue
    const style = getComputedStyle(el)
    const name = tag + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).join('.') : '')
    lines.push([name, half(box.x), half(box.y), half(box.width), half(box.height), style.color, style.backgroundColor, style.fontSize, style.fontWeight].join(' | '))
    for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.textContent.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const at = range.getBoundingClientRect()
      if (at.width === 0 && at.height === 0) continue
      lines.push(['#글자 ' + name, half(at.x), half(at.y), half(at.width), half(at.height), '', '', '', ''].join(' | '))
    }
  }
  return lines
})()`

const SIZES = ['1304x800', '380x700']

/** 화면 하나의 한 모습: 주소와, 다 그려졌는지 보는 식, 더 할 걸음 */
const VIEWS = [
  { name: 'dashboard', url: '/#dashboard', ready: "document.querySelector('.dash-top') !== null && document.querySelector('.game-cards .gc-grid') !== null" },
  { name: 'tactics', url: '/#tactics', ready: "document.querySelector('.tb-slot') !== null && document.querySelector('.sp-cand') !== null" },
  { name: 'squad-list', url: '/#squad', ready: "document.querySelectorAll('.sl-row').length > 10" },
  { name: 'squad-list-open', url: '/#squad', ready: "document.querySelectorAll('.sl-row').length > 10", steps: [{ click: '.sl-row' }, { wait: { until: "document.querySelector('.player-drawer .pl-cols') !== null", timeout: 8000 } }] },
  { name: 'squad-table', url: '/?view=table#squad', ready: "document.querySelectorAll('.ptable tbody tr.row').length > 5" },
  { name: 'squad-depth', url: '/?view=depth#squad', ready: "document.querySelector('.depth-player') !== null" },
  { name: 'targets-list', url: '/#targets', ready: "document.querySelector('.tg-best') !== null && document.querySelectorAll('.tg-row').length >= 3" },
  {
    name: 'targets-list-detail',
    url: '/#targets',
    ready: "document.querySelector('.tg-best') !== null && document.querySelectorAll('.tg-row').length >= 3",
    steps: [{ click: '.tg-expand' }, { wait: { until: "document.querySelector('.tg-detail .bd-body') !== null" } }, { click: '.tg-slot-more' }, { wait: 300 }]
  },
  { name: 'targets-table', url: '/?view=table#targets', ready: "document.querySelectorAll('.ptable tbody tr.row').length > 3" },
  { name: 'compare', url: '/?compare=1001,1005,1009#compare', ready: "document.querySelector('.cmp-body .cmp-attr') !== null" },
  { name: 'compare-empty', url: '/#compare', ready: "document.querySelector('.ui-empty') !== null" },
  { name: 'editor', url: '/?scene=editor-edits#editor', ready: "document.querySelector('.ed-card') !== null" },
  { name: 'backups', url: '/#backups', ready: "document.querySelector('.page-head h1') !== null" },
  { name: 'settings', url: '/#settings', ready: "document.querySelector('.page-head h1') !== null" },
  { name: 'home', url: '/#home', ready: "document.querySelector('.page-head h1') !== null" }
]

const scenarios = SIZES.flatMap((size) =>
  VIEWS.map((view) => ({
    name: `dump-${view.name}-${size}`,
    viewport: size,
    steps: [
      { goto: view.url, fresh: true },
      { wait: { until: view.ready, timeout: 12000 } },
      ...(view.steps ?? []),
      // 글꼴과 늦게 채워지는 카드, 움직임이 끝나기를 기다린다
      { wait: { until: "document.fonts.status === 'loaded'", timeout: 8000 } },
      { wait: 1200 },
      { measure: { name: 'layout', eval: DUMP } }
    ]
  }))
)

export default {
  unit: 'Z',
  scenarios
}
