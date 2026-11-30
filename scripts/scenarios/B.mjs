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

/** 설정의 역할 가중치 칸 안에 글자와 입력 칸이 모두 들어 있는가(칸 높이를 고정하면 긴 이름과 '(바꿈)'이 두 줄이 될 때 위아래로 넘친다) */
const WEIGHT_LABELS_FIT = `(() => {
  const labels = [...document.querySelectorAll('.weights label')]
  if (!labels.length) return false
  return labels.every((label) => {
    const box = label.getBoundingClientRect()
    return [...label.children].every((child) => {
      const rect = child.getBoundingClientRect()
      return rect.top >= box.top - 0.5 && rect.bottom <= box.bottom + 0.5
    })
  })
})()`

/** 고친 칸의 굵기가 같은 단계의 고치지 않은 칸보다 가늘지 않은가(16~20은 800을 지킨다) */
const EDITED_NOT_LIGHTER = `(() => {
  const weight = (el) => Number(getComputedStyle(el).fontWeight)
  const changed4 = document.querySelector('.pl-input.a4.changed')
  const plain4 = document.querySelector('.pl-input.a4:not(.changed)')
  const changed3 = document.querySelector('.pl-input.a3.changed')
  const plain3 = document.querySelector('.pl-input.a3:not(.changed)')
  if (!changed4 || !plain4 || !changed3 || !plain3) return false
  return weight(changed4) === 800 && weight(changed4) >= weight(plain4) && weight(changed3) >= weight(plain3)
})()`

const CHANGED_SIZES = ['1304x800', '960x700', '880x640', '380x520']

export default {
  unit: 'B',
  scenarios: [
    {
      name: 'dashboard-tab-focus',
      viewport: '1304x800',
      steps: [
        { goto: '/#dashboard' },
        { assert: "document.querySelector('.topbar') !== null", message: '대시보드의 위쪽 메뉴 줄이 그려졌다' },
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
        { goto: '/?view=table#squad' },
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
        { goto: '/?view=table#targets' },
        { assert: "document.querySelectorAll('.ptable tbody tr.row').length > 0", message: '영입 후보 표에 줄이 그려졌다' },
        { click: '.table-scroll tbody tr.row td.sticky-col' },
        { assert: "document.querySelector('.drawer') !== null", message: '줄을 누르면 선수 정보 창이 열린다' },
        { key: 'Escape' },
        { measure: 'targets' }
      ]
    },
    // 고친 값의 표시: 역할 가중치의 '(바꿈)'이 줄을 바꿔도 칸 안에 들어간다(네 크기: 1304과 880에서 두 줄이 된다)
    ...CHANGED_SIZES.map((viewport) => ({
      name: `weights-changed-${viewport}`,
      viewport,
      steps: [
        { goto: '/#settings' },
        { assert: WEIGHT_LABELS_FIT, message: '고치기 전 가중치 칸이 모두 칸 안에 들어간다' },
        { click: { selector: '.weights label', text: '페널티 박스 장악력' } },
        { key: 'ArrowDown' },
        { eval: 'document.activeElement && document.activeElement.blur()' },
        { wait: { until: "!!document.querySelector('.weights label.changed')", timeout: 3000 } },
        { assert: WEIGHT_LABELS_FIT, message: "가장 긴 이름에 '(바꿈)'이 붙어도 글자와 입력 칸이 칸 안에 들어간다" }
      ]
    })),
    // 에디터에서 고친 값: 노란 테두리와 함께 굵기가 내려가지 않는다(고친 16~20 칸은 800 그대로)
    {
      name: 'editor-edited-weight',
      viewport: '1304x800',
      steps: [
        { goto: '/#editor' },
        { click: '.editor-player' },
        { wait: { until: "document.querySelectorAll('.pl-input').length > 10", timeout: 5000 } },
        { click: '.pl-input.a4:not(.changed)' },
        { key: 'ArrowDown' },
        { click: '.pl-input.a3:not(.changed)' },
        { key: 'ArrowDown' },
        { eval: 'document.activeElement && document.activeElement.blur()' },
        { wait: { until: "document.querySelectorAll('.pl-input.changed').length === 2", timeout: 3000 } },
        { assert: EDITED_NOT_LIGHTER, message: '고친 16~20 칸은 800 그대로이고, 고친 11~15 칸도 고치지 않은 칸보다 가늘지 않다' }
      ]
    }
  ]
}
