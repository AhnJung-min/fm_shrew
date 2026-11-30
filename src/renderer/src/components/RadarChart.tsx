import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { radarLayout, radarPoint, RADAR_LABEL_AT, RADAR_MAX, RADAR_RINGS } from '@/lib/compareChart'

export interface RadarShape {
  name: string
  /** 축 순서대로 1~20, 값이 없으면 null */
  values: Array<number | null>
}

/**
 * 그림이 들어갈 칸의 폭(px). 처음에는 넉넉한 폭으로 시작해 그린 뒤 칸을 재고, 칸이 바뀌면 다시 잰다.
 * clientWidth는 가장 가까운 정수로 읽혀서 332.86px 칸이 333으로 나온다. 그대로 그리면 그림이 칸보다 0.14px 넓어 max-width: 100%에 눌리고,
 * 글자가 12.5px의 99.96%(12.49px)로 줄어든다. 그래서 1px 모자라게 그려 그림이 늘 칸 안에 1:1로 들어가게 한다.
 */
function useBoxWidth(ref: RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(400)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const read = (): void => {
      const next = Math.floor(element.clientWidth) - 1
      if (next > 0) setWidth(next)
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

const pathOf = (points: Array<[number, number]>): string => points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') + 'Z'

/**
 * 선수 성향 그림(C-22). 한 번에 두 모양까지다: 보는 것(subject)은 실선 면, 기준(basis)은 흐린 점선 윤곽이고 색은 하나다.
 * 축은 관련 능력치의 평균(1~20)이다. 정확한 값은 축에 마우스를 올리거나(키보드는 Tab) 아래 읽기 칸에서 본다.
 * 그림은 그려진 폭에 맞춰 1:1로 그린다(compareChart.ts의 radarLayout): 좁은 칸에서는 반지름만 줄고 글자는 12.5px 아래로 내려가지 않는다.
 */
export function RadarChart(props: { axes: string[]; subject: RadarShape; basis?: RadarShape }) {
  const { axes, subject, basis } = props
  const box = useRef<HTMLDivElement>(null)
  const layout = radarLayout(useBoxWidth(box), axes)
  const [active, setActive] = useState<number | null>(null)
  const n = axes.length
  const at = (index: number, value: number): [number, number] => radarPoint(layout, index, n, value)
  const ringPath = (value: number): string => pathOf(axes.map((_, i) => at(i, value)))
  /** 읽기 칸과 낭독에 쓰는 모양들: 보는 것 먼저 */
  const shapes = basis ? [subject, basis] : [subject]
  const reach = layout.radius * (RADAR_LABEL_AT / RADAR_MAX) + 14

  return (
    <div className="radar" ref={box}>
      <svg
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role="img"
        aria-label={`성향 그림: ${shapes.map((shape) => shape.name).join(', ')}`}
      >
        {RADAR_RINGS.map((ring) => (
          <path key={ring} d={ringPath(ring)} className={ring === RADAR_MAX ? 'radar-edge' : 'radar-grid'} />
        ))}
        {axes.map((_, i) => {
          const [x, y] = at(i, RADAR_MAX)
          return <line key={i} x1={layout.cx} y1={layout.cy} x2={x} y2={y} className={active === i ? 'radar-spoke on' : 'radar-spoke'} />
        })}
        {[10, 20].map((ring) => {
          const [x, y] = at(0, ring)
          return (
            <text key={ring} x={x + 5} y={y + 4} className="radar-tick">
              {ring}
            </text>
          )
        })}

        {/* 기준(점선 윤곽)을 먼저 그려서 보는 것(실선 면)이 위에 온다 */}
        {basis && <path d={pathOf(basis.values.map((v, i) => at(i, v ?? 0)))} className="radar-basis" />}
        <path d={pathOf(subject.values.map((v, i) => at(i, v ?? 0)))} className="radar-subject" />
        {subject.values.map((v, i) => {
          const [x, y] = at(i, v ?? 0)
          return <circle key={i} cx={x} cy={y} r={active === i ? 5.5 : 4} className="radar-dot" />
        })}

        {axes.map((label, i) => {
          const [x, y] = at(i, RADAR_LABEL_AT)
          const anchor = Math.abs(x - layout.cx) < 8 ? 'middle' : x > layout.cx ? 'start' : 'end'
          return (
            <text key={label} x={x} y={y + 4} textAnchor={anchor} className={active === i ? 'radar-label on' : 'radar-label'}>
              {label}
            </text>
          )
        })}

        {/* 축마다 넓은 부채꼴을 깔아 마우스와 키보드로 값을 읽을 수 있게 한다 */}
        {axes.map((label, i) => {
          const half = Math.PI / n
          const mid = (Math.PI * 2 * i) / n - Math.PI / 2
          const a = [layout.cx + reach * Math.cos(mid - half), layout.cy + reach * Math.sin(mid - half)]
          const b = [layout.cx + reach * Math.cos(mid + half), layout.cy + reach * Math.sin(mid + half)]
          return (
            <path
              key={label}
              d={`M${layout.cx} ${layout.cy}L${a[0].toFixed(1)} ${a[1].toFixed(1)}A${reach.toFixed(1)} ${reach.toFixed(1)} 0 0 1 ${b[0].toFixed(1)} ${b[1].toFixed(1)}Z`}
              className="radar-hit"
              tabIndex={0}
              aria-label={`${label}: ${shapes.map((shape) => `${shape.name} ${shape.values[i] ?? '정보 없음'}`).join(', ')}`}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            />
          )
        })}
      </svg>

      <div className="radar-readout" aria-live="polite">
        {active === null ? (
          <p className="faint">축에 마우스를 올리면 그 축의 값을 보여 줍니다.</p>
        ) : (
          <>
            <strong>{axes[active]}</strong>
            <ul>
              {shapes.map((shape, index) => (
                <li key={index}>
                  <span className={shape === basis ? 'radar-key dotted' : 'radar-key'} aria-hidden="true" />
                  <span className="radar-readout-name">{shape.name}</span>
                  {shape.values[active] === null ? <span>정보 없음</span> : <span className="num">{shape.values[active]!.toFixed(1)}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
