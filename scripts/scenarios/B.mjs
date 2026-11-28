/*
  단위 B(바탕과 증거)의 시나리오 표본. scripts/ui-shots.mjs의 run이 읽는다.
    node scripts/ui-shots.mjs run scripts/scenarios/B.mjs --url http://localhost:<포트> --out <폴더>
  걸음: goto, viewport, media, click, hover, key, type, wheel, wait, eval, measure, assert, shot.
  단언은 화면 안에서 참을 돌려주는 식이다. 틀리면 이 명령은 0이 아닌 값으로 끝난다.
  다른 단위는 자기 시나리오(scripts/scenarios/<단위>.mjs)를 따로 둔다.
*/

/** 지금 초점이 있는 요소에 초점 링이 보이는가(:focus-visible이고 윤곽선이 2px 이상) */
const FOCUS_RING_VISIBLE = `(() => {
  const el = document.activeElement
  if (!el || el === document.body) return false
  if (!el.matches(':focus-visible')) return false
  const style = getComputedStyle(el)
  return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2
})()`

export default {
  unit: 'B',
  scenarios: [
    {
      name: 'dashboard-tab-focus',
      viewport: '1304x800',
      steps: [
        { goto: '/#dashboard' },
        { assert: "document.querySelector('.sidebar') !== null", message: '대시보드 사이드바가 그려졌다' },
        { key: 'Tab' },
        { key: 'Tab' },
        { key: 'Tab' },
        { assert: FOCUS_RING_VISIBLE, message: '대시보드에서 Tab 세 번 뒤 초점 링이 보인다' },
        { measure: 'after-tab' },
        { shot: 'focus' }
      ]
    },
    {
      name: 'squad-sticky-name',
      viewport: '1304x800',
      steps: [
        { goto: '/#squad' },
        { assert: "document.querySelectorAll('.ptable tbody tr.row').length > 5", message: '스쿼드 표에 선수 줄이 그려졌다' },
        { measure: 'squad-before-scroll' },
        { wheel: { selector: '.table-scroll', deltaX: 600 } },
        { assert: "document.querySelector('.table-scroll').scrollLeft > 0", message: '표가 오른쪽으로 밀렸다' },
        {
          assert: `(() => {
            const scroller = document.querySelector('.table-scroll')
            const cell = scroller.querySelector('tbody td.sticky-col')
            return Math.abs(cell.getBoundingClientRect().left - scroller.getBoundingClientRect().left) < 1
          })()`,
          message: '오른쪽으로 민 뒤에도 이름 칸이 제자리에 붙어 있다'
        },
        { shot: 'scrolled-right' }
      ]
    },
    {
      // 고대비(forced-colors) 흉내: 초점 링이 시스템 글자색(CanvasText) 2px로 남는다
      name: 'forced-colors-focus-ring',
      viewport: '1304x800',
      steps: [
        { media: { 'forced-colors': 'active' } },
        { goto: '/#dashboard' },
        { key: 'Tab' },
        { key: 'Tab' },
        { key: 'Tab' },
        { assert: FOCUS_RING_VISIBLE, message: '고대비에서도 초점 링이 보인다' },
        {
          assert: `(() => {
            const probe = document.createElement('span')
            probe.style.color = 'CanvasText'
            document.body.appendChild(probe)
            const expected = getComputedStyle(probe).color
            probe.remove()
            return getComputedStyle(document.activeElement).outlineColor === expected
          })()`,
          message: '초점 링의 색이 시스템 글자색(CanvasText)이다'
        },
        { shot: 'ring' }
      ]
    },
    {
      // 움직임 줄이기 흉내: 전환과 애니메이션이 모두 꺼진다
      name: 'reduced-motion-off',
      viewport: '1304x800',
      steps: [
        { media: { 'prefers-reduced-motion': 'reduce' } },
        { goto: '/#dashboard' },
        { hover: '.btn' },
        {
          assert: `(() => {
            const buttons = [...document.querySelectorAll('.btn, .nav-item, .chip, .segmented button')]
            const durations = buttons.flatMap((el) => getComputedStyle(el).transitionDuration.split(',').map((text) => text.trim()))
            return buttons.length > 0 && durations.every((text) => text === '0s')
          })()`,
          message: '단추·메뉴·칩의 전환 시간이 모두 0초다'
        },
        { assert: 'document.getAnimations().length === 0', message: '돌고 있는 애니메이션이 없다' },
        {
          // 앱에는 애니메이션이 없으므로 하나를 일부러 만들어 꺼지는지 본다(앞으로 생길 것에 대한 보험)
          assert: `(() => {
            const el = document.createElement('div')
            el.style.animation = 'fmb-probe 1s infinite'
            document.body.appendChild(el)
            const name = getComputedStyle(el).animationName
            el.remove()
            return name === 'none'
          })()`,
          message: '애니메이션을 단 요소도 움직임 줄이기에서는 애니메이션이 꺼진다'
        }
      ]
    },
    {
      // 마우스를 올린 ghost 단추의 경계가 --line-hover(--hover 위에서 3:1 이상)로 바뀐다
      name: 'ghost-hover-border',
      viewport: '1304x800',
      steps: [
        { goto: '/#dashboard' },
        { hover: '.btn.ghost' },
        {
          assert: `(() => {
            const probe = document.createElement('span')
            probe.style.color = 'var(--line-hover)'
            document.body.appendChild(probe)
            const expected = getComputedStyle(probe).color
            probe.remove()
            const hovered = [...document.querySelectorAll('.btn.ghost')].find((el) => el.matches(':hover'))
            return !!hovered && getComputedStyle(hovered).borderTopColor === expected
          })()`,
          message: '올린 ghost 단추의 테두리가 --line-hover다'
        }
      ]
    },
    {
      name: 'targets-row-opens-panel',
      viewport: '1304x800',
      steps: [
        { goto: '/#targets' },
        { assert: "document.querySelectorAll('.ptable tbody tr.row').length > 0", message: '영입 후보 표에 줄이 그려졌다' },
        { click: '.table-scroll tbody tr.row td.sticky-col' },
        { assert: "document.querySelector('.drawer') !== null", message: '줄을 누르면 선수 정보 창이 열린다' },
        { key: 'Escape' },
        { measure: 'targets' }
      ]
    }
  ]
}
