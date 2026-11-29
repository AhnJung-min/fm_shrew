import { FORMATIONS, type DepthPlayer } from '@shared/depth'
import { ROLE_BY_ID, rolesFor } from '@shared/roles'
import type { SlotAnalysis, TacticAnalysis } from '@shared/tactic'
import type { ColumnInfo, PlayerRow, Settings } from '@shared/types'
import { NEED_TONE, Tag, type Tone } from '@/components/ui/Tag'
import { termTip } from '@/lib/glossary'

/**
 * 적합도: '적합도' 낱말과 숫자 하나. 숫자에는 단계 색을 입히지 않는다(뜻 색은 낱말 태그에만 쓴다).
 * 범위로 나온 능력치가 섞인 값은 앞에 물결표를 붙이는 대신 숫자에 점선 밑줄을 긋는다.
 */
function Fit(props: { player: DepthPlayer }) {
  const { player } = props
  const detail = player.uncertain ? `이 선수는 ${player.score.toFixed(1)}점이고, 범위로 나온 능력치가 섞여 있어 추정입니다.` : `이 선수는 ${player.score.toFixed(1)}점입니다.`
  return (
    <span className="tp-fit" data-tip={`${termTip('fit')} ${detail}`}>
      적합도{' '}
      <b className={player.uncertain ? 'num tp-est' : 'num'}>{Math.round(player.score)}</b>
    </span>
  )
}

/** 슬롯 안의 표지(낱말 태그): 뛸 선수가 없거나 약한 자리는 위험색, 후보가 없으면 주의색. 색만으로 알리지 않고 늘 글자가 함께 있다 */
const FLAG_TONE: Record<string, Tone> = { none: 'bad', weak: 'bad', thin: 'warn' }

function Slot(props: {
  analysis: SlotAnalysis
  abilityOf: (idx: number) => number | null
  selectedIdx: number | null
  focused: boolean
  onFocus: (index: number) => void
  onRole: (slot: SlotAnalysis, roleId: string) => void
  onPick: (idx: number) => void
}) {
  const { analysis, abilityOf, selectedIdx, focused, onFocus, onRole, onPick } = props
  const { slot } = analysis
  const position = analysis.label
  const roles = rolesFor(slot.position)
  const { starter } = slot
  const ability = starter ? abilityOf(starter.idx) : null
  const flags = [
    !starter ? { id: 'none', text: '뛸 선수 없음' } : null,
    starter && slot.weak ? { id: 'weak', text: '약한 자리' } : null,
    slot.thin ? { id: 'thin', text: '후보 없음' } : null
  ].filter((flag): flag is { id: string; text: string } => flag !== null)

  return (
    <section
      className={`tp-slot ${!starter || slot.weak ? 'weak' : ''} ${starter && starter.idx === selectedIdx ? 'selected' : ''} ${focused ? 'focused' : ''}`}
      aria-label={`${position} 자리`}
    >
      <div className="tp-pos" data-tip={position}>
        {position}
      </div>
      {starter ? (
        <button
          className="tp-card"
          onClick={() => onPick(starter.idx)}
          data-tip={`${starter.name}: ${ROLE_BY_ID[slot.roleId].label} 적합도 ${starter.score.toFixed(1)}점${starter.uncertain ? '(추정)' : ''}${ability !== null ? `, 현재 능력 ${ability}` : ''}`}
          aria-label={`${position} 주전 ${starter.name}, ${ROLE_BY_ID[slot.roleId].label} 적합도 ${Math.round(starter.score)}점${starter.uncertain ? '(추정)' : ''}${ability !== null ? `, 현재 능력 ${ability}` : ''}. 선수 정보 열기`}
        >
          <span className="tp-name">{starter.name}</span>
          <span className="tp-meta">
            <Fit player={starter} />
            {ability !== null && (
              <span className="tp-ca" data-tip={termTip('ability')}>
                능력 <b className="num">{ability}</b>
              </span>
            )}
          </span>
        </button>
      ) : (
        <div className="tp-card empty">이 자리에서 뛸 수 있는 선수가 없습니다.</div>
      )}

      {roles.length > 1 ? (
        <select
          className="field tp-role"
          aria-label={`${position} 자리의 역할`}
          value={slot.roleId}
          onChange={(event) => onRole(analysis, event.target.value)}
        >
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.label}
            </option>
          ))}
        </select>
      ) : (
        <div className="tp-role-fixed">{ROLE_BY_ID[slot.roleId].label}</div>
      )}

      <button
        className="tp-need"
        aria-pressed={focused}
        aria-label={`${position} 보강 필요도 ${Math.round(analysis.need)}점, ${analysis.levelLabel}. 자리 분석 보기`}
        data-tip={`${termTip('need')} ${analysis.reason}`}
        onClick={() => onFocus(slot.index)}
      >
        <span>보강 필요도</span>
        <b className="num">{Math.round(analysis.need)}</b>
        <Tag tone={NEED_TONE[analysis.level]}>{analysis.levelLabel}</Tag>
      </button>

      {flags.length > 0 && (
        <div className="tp-flags">
          {flags.map((flag) => (
            <Tag key={flag.id} tone={FLAG_TONE[flag.id]}>
              {flag.text}
            </Tag>
          ))}
        </div>
      )}

      {slot.backups.length > 0 && (
        <ol className="tp-backups" aria-label={`${position} 후보`}>
          {slot.backups.map((player) => (
            <li key={player.idx}>
              <button
                onClick={() => onPick(player.idx)}
                data-tip={`후보 ${player.name}: 적합도 ${player.score.toFixed(1)}점${player.uncertain ? '(추정)' : ''}`}
                aria-label={`후보 ${player.name}, 적합도 ${Math.round(player.score)}점${player.uncertain ? '(추정)' : ''}. 선수 정보 열기`}
              >
                <span className="tp-brank">후보</span>
                <span className="tp-bname">{player.name}</span>
                <span className={player.uncertain ? 'tp-bscore num tp-est' : 'tp-bscore num'}>{Math.round(player.score)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/**
 * 포메이션 모양으로 선수를 놓은 전술판. 자리마다 주전의 적합도와 현재 능력, 역할, 보강 필요도, 후보를 보여 준다.
 * 포메이션과 역할은 뎁스 차트와 같은 설정이라 어느 쪽에서 바꿔도 같이 바뀐다.
 * 보강 필요도를 누르면 그 자리의 분석(옆 패널)이 열린다.
 */
export function TacticsPitch(props: {
  columns: ColumnInfo[]
  rows: PlayerRow[]
  analysis: TacticAnalysis
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
  selectedIdx: number | null
  onPick: (idx: number) => void
  focusedSlot: number | null
  onFocusSlot: (index: number) => void
}) {
  const { columns, rows, analysis, settings, onChange, selectedIdx, onPick, focusedSlot, onFocusSlot } = props
  const { formation } = analysis
  const abilityHeader = columns.find((col) => col.field === 'ability')?.header
  const abilityOf = (idx: number): number | null => {
    if (!abilityHeader) return null
    return rows.find((each) => each.idx === idx)?.cells[abilityHeader]?.num ?? null
  }
  const setRole = (target: SlotAnalysis, roleId: string): void =>
    onChange({ slotRoles: { ...settings.slotRoles, [`${formation.id}:${target.slot.index}`]: roleId } })
  const weakCount = analysis.slots.filter((each) => each.slot.weak || !each.slot.starter).length

  return (
    <div className="tactics-main">
      <div className="tp-bar">
        <label className="tp-formation">
          <span className="muted">포메이션</span>
          <select
            className="field"
            aria-label="포메이션"
            value={formation.id}
            onChange={(event) => onChange({ formation: event.target.value })}
          >
            {FORMATIONS.map((each) => (
              <option key={each.id} value={each.id}>
                {each.label}
              </option>
            ))}
          </select>
        </label>
        <p className="muted tp-summary">
          {weakCount === 0
            ? '주전 점수가 고르게 나옵니다. 눈에 띄게 약한 자리가 없습니다.'
            : `약한 자리 ${weakCount}곳: 같은 역할 기준으로 다른 자리 주전들보다 뚜렷이 낮거나 뛸 선수가 없습니다.`}
        </p>
      </div>

      <div className="tp-pitch" role="group" aria-label={`${formation.label} 전술판. 위쪽이 공격 방향`}>
        <div className="tp-lines" aria-hidden="true">
          <i className="tp-box top" />
          <i className="tp-half" />
          <i className="tp-circle" />
          <i className="tp-box bottom" />
        </div>
        {formation.rows.map((_, rowIndex) => (
          <div className="tp-row" key={rowIndex}>
            {analysis.slots
              .filter((each) => each.slot.row === rowIndex)
              .map((each) => (
                <Slot
                  key={each.slot.index}
                  analysis={each}
                  abilityOf={abilityOf}
                  selectedIdx={selectedIdx}
                  focused={focusedSlot === each.slot.index}
                  onFocus={onFocusSlot}
                  onRole={setRole}
                  onPick={onPick}
                />
              ))}
          </div>
        ))}
      </div>
      <details className="tactic-more tp-help">
        <summary>보는 법(위쪽이 공격 방향)</summary>
        <p className="muted">
          적합도는 자리 역할에 필요한 능력치로 계산한 0~100점이고, 보강 필요도는 그 자리에 선수를 더 데려와야 하는 정도입니다.
          선수를 누르면 상세 정보가, 보강 필요도를 누르면 그 자리의 분석이 열립니다.
          점선 밑줄이 그어진 숫자는 범위로 나온 능력치가 섞여 있어 추정입니다.
        </p>
      </details>
    </div>
  )
}
