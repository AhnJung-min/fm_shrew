import type { CSSProperties } from 'react'
import { FORMATIONS } from '@shared/depth'
import { NEED_LEVELS, type SlotAnalysis, type TacticAnalysis } from '@shared/tactic'
import type { Settings } from '@shared/types'
import { lanesOf } from '@/lib/tacticsBoard'

/** 경기장 위의 자리 하나: 자리 이름, 주전 이름, 적합도. 왼쪽 띠의 색이 보강 필요도의 단계다(색만으로 알리지 않게 풍선과 낭독 이름에 단계를 적는다) */
function Chip(props: { slot: SlotAnalysis; x: number; selected: boolean; onSelect: (index: number) => void }) {
  const { slot, x, selected, onSelect } = props
  const { starter } = slot.slot
  const weak = !starter || slot.slot.weak
  const fit = starter ? `주전 ${starter.name}, 적합도 ${Math.round(starter.score)}점${starter.uncertain ? '(추정)' : ''}` : '뛸 선수 없음'
  return (
    <button
      type="button"
      className="tb-slot"
      data-need={slot.level}
      data-weak={weak ? 'true' : undefined}
      aria-pressed={selected}
      aria-label={`${slot.label} 자리, ${fit}, 보강 필요도 ${Math.round(slot.need)}점 ${slot.levelLabel}. 이 자리 보기`}
      data-tip={`${slot.label}(${slot.roleLabel}): 보강 필요도 ${Math.round(slot.need)}점, ${slot.levelLabel}`}
      style={{ '--x': `${x}%` } as CSSProperties}
      onClick={() => onSelect(slot.slot.index)}
    >
      <span className="tb-pos">{slot.label}</span>
      <span className="tb-who">
        <span className="tb-name">{starter ? starter.name : '선수 없음'}</span>
        {starter && <span className={starter.uncertain ? 'tb-fit-num num tp-est' : 'tb-fit-num num'}>{Math.round(starter.score)}</span>}
      </span>
    </button>
  )
}

/** 포메이션 고르기(화면 머리에 놓는다). 포메이션은 뎁스 차트와 같은 설정이라 어느 쪽에서 바꿔도 같이 바뀐다 */
export function FormationSelect(props: { value: string; onChange: (patch: Partial<Settings>) => void }) {
  return (
    <label className="tb-formation">
      <span className="tb-formation-label">포메이션</span>
      <select className="field" aria-label="포메이션" value={props.value} onChange={(event) => props.onChange({ formation: event.target.value })}>
        {FORMATIONS.map((each) => (
          <option key={each.id} value={each.id}>
            {each.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/** 범례(화면 머리에 놓는다): 자리 왼쪽 띠의 색이 보강 필요도의 어느 단계인지 */
export function NeedLegend() {
  return (
    <ul className="tb-legend" aria-label="자리 왼쪽 띠의 색: 보강 필요도">
      {NEED_LEVELS.map((level) => (
        <li key={level.id} data-need={level.id}>
          {level.label}
        </li>
      ))}
    </ul>
  )
}

/**
 * 전술판의 경기장. 포메이션 모양대로 자리를 놓고, 자리마다 주전과 적합도를 보여 준다. 자리를 누르면 옆 패널이 그 자리의 내 선수와 영입 후보를 보여 준다.
 * 위쪽이 공격 방향이다.
 */
export function TacticsBoard(props: {
  analysis: TacticAnalysis
  /** 옆 패널이 보여 주는 자리 번호 */
  selected: number | null
  onSelect: (index: number) => void
}) {
  const { analysis, selected, onSelect } = props
  const { formation } = analysis
  return (
    <div className="tb">
      <div className="tb-pitch" role="group" aria-label={`${formation.label} 전술판. 위쪽이 공격 방향`}>
        <div className="tb-lines" aria-hidden="true">
          <i className="tb-box top" />
          <i className="tb-six top" />
          <i className="tb-half" />
          <i className="tb-circle" />
          <i className="tb-box bottom" />
          <i className="tb-six bottom" />
        </div>
        {formation.rows.map((_, rowIndex) => {
          const slots = analysis.slots.filter((each) => each.slot.row === rowIndex)
          const lanes = lanesOf(slots.map((each) => each.slot.position))
          return (
            <div className="tb-row" key={rowIndex}>
              {slots.map((each, at) => (
                <Chip key={each.slot.index} slot={each} x={lanes[at]} selected={selected === each.slot.index} onSelect={onSelect} />
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
