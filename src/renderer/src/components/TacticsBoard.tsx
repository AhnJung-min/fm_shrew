import type { CSSProperties } from 'react'
import { FORMATIONS } from '@shared/depth'
import { NEED_LEVELS, type TacticAnalysis } from '@shared/tactic'
import { BOARD_VIEW_LABEL, boardRows, type BoardSpot, type BoardView } from '@/lib/tacticView'

/**
 * 경기장 위의 자리 하나: 첫 줄(자리 이름 또는 역할), 주전 이름, 적합도. 왼쪽 띠의 색이 보강 필요도의 단계다(색만으로 알리지 않게 풍선과 낭독 이름에 단계를 적는다).
 * 옛 14역할에서는 첫 줄이 자리 이름이고, FM26 역할에서는 보는 국면의 역할 이름이다(자리는 경기장 위의 위치가 말한다).
 */
function Chip(props: { spot: BoardSpot; showRole: boolean; viewLabel: string; selected: boolean; onSelect: (index: number) => void }) {
  const { spot, showRole, viewLabel, selected, onSelect } = props
  const { slot } = spot
  const { starter } = slot.slot
  const weak = !starter || slot.slot.weak
  const fit = starter ? `주전 ${starter.name}, 적합도 ${Math.round(starter.score)}점${starter.uncertain ? '(추정)' : ''}` : '뛸 선수 없음'
  const role = showRole ? `${viewLabel} 역할 ${spot.roleLabel}` : spot.roleLabel
  const moved = spot.moved ? ` ${spot.moved}입니다.` : ''
  return (
    <button
      type="button"
      className="tb-slot"
      data-label={spot.label}
      data-need={slot.level}
      data-weak={weak ? 'true' : undefined}
      aria-pressed={selected}
      aria-label={`${spot.label} 자리, ${role}, ${fit}, 보강 필요도 ${Math.round(slot.need)}점 ${slot.levelLabel}.${moved} 이 자리 보기`}
      data-tip={`${spot.label}(${spot.roleLabel}): 보강 필요도 ${Math.round(slot.need)}점, ${slot.levelLabel}${spot.moved ? `. ${spot.moved}입니다.` : ''}`}
      style={{ '--x': `${spot.x}%` } as CSSProperties}
      onClick={() => onSelect(slot.slot.index)}
    >
      <span className="tb-pos">{showRole ? spot.roleLabel : spot.label}</span>
      <span className="tb-who">
        <span className="tb-name">{starter ? starter.name : '선수 없음'}</span>
        {starter && <span className={starter.uncertain ? 'tb-fit-num num tp-est' : 'tb-fit-num num'}>{Math.round(starter.score)}</span>}
      </span>
    </button>
  )
}

/**
 * 포메이션 고르기(화면 머리에 놓는다). 값은 전술이 시작한 포메이션이고, 포메이션에서 시작하지 않은 전술(게임에서 가져왔거나 직접 놓은 전술)은
 * '직접 만든 모양'으로 보인다.
 */
export function FormationSelect(props: { value: string | null; onChange: (presetId: string) => void; disabled?: boolean }) {
  const known = props.value !== null && FORMATIONS.some((each) => each.id === props.value)
  return (
    <label className="tb-formation">
      <span className="tb-formation-label">포메이션</span>
      <select className="field" aria-label="포메이션" value={known ? props.value! : ''} disabled={props.disabled} onChange={(event) => event.target.value && props.onChange(event.target.value)}>
        {!known && (
          <option value="" disabled>
            직접 만든 모양
          </option>
        )}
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
 * 전술판의 경기장. 전술의 모양대로 자리를 놓고, 자리마다 주전과 적합도를 보여 준다. 자리를 누르면 옆 패널이 그 자리의 내 선수와 영입 후보를 보여 준다.
 * 위쪽이 공격 방향이다. FM26 역할을 쓰면 보는 국면(공 소유 시, 공 미소유 시)에 따라 자리가 그 국면의 칸에 놓이고 그 국면의 역할을 적는다.
 */
export function TacticsBoard(props: {
  analysis: TacticAnalysis
  /** 보는 국면 */
  view: BoardView
  /** 옛 14역할을 쓰는가(두 국면이 같아 자리 이름을 적는다) */
  legacy: boolean
  /** 옆 패널이 보여 주는 자리 번호 */
  selected: number | null
  onSelect: (index: number) => void
}) {
  const { analysis, view, legacy, selected, onSelect } = props
  const rows = boardRows(analysis, view)
  const viewLabel = BOARD_VIEW_LABEL[view]
  return (
    <div className="tb-pitch" role="group" aria-label={`${analysis.formation.label} 전술판${legacy ? '' : `, ${viewLabel}`}. 위쪽이 공격 방향`}>
      <div className="tb-lines" aria-hidden="true">
        <i className="tb-box top" />
        <i className="tb-six top" />
        <i className="tb-half" />
        <i className="tb-circle" />
        <i className="tb-box bottom" />
        <i className="tb-six bottom" />
      </div>
      {rows.map((row, rowIndex) => (
        <div className="tb-row" key={rowIndex}>
          {row.map((spot) => (
            <Chip key={spot.slot.slot.index} spot={spot} showRole={!legacy} viewLabel={viewLabel} selected={selected === spot.slot.slot.index} onSelect={onSelect} />
          ))}
        </div>
      ))}
    </div>
  )
}
