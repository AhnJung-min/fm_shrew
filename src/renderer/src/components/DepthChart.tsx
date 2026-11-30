import { useMemo } from 'react'
import { buildDepthFor, shapeOfTactic, type DepthPlayer, type DepthSlot } from '@shared/depth'
import { POSITION_LABEL } from '@shared/insights'
import type { RoleNorms } from '@shared/norms'
import { layoutRows } from '@shared/tacticModel'
import type { ColumnInfo, PlayerRow, Settings } from '@shared/types'
import { FormationSelect } from '@/components/TacticsBoard'
import type { TacticActions } from '@/lib/tacticActions'
import { BOARD_VIEW_LABEL, roleOptions, type RoleOption, type TacticContext } from '@/lib/tacticView'

function PlayerLine(props: { rank: number; player: DepthPlayer; onPick: (idx: number) => void }) {
  const { rank, player, onPick } = props
  return (
    <li>
      <button
        className={`depth-player ${rank === 1 ? 'starter' : ''}`}
        onClick={() => onPick(player.idx)}
        title={`${player.name}: 적합도 ${player.score.toFixed(1)}점${player.uncertain ? ' (범위로 나온 능력치가 섞여 있어 추정한 값이라 점선 밑줄을 그었습니다)' : ''}`}
      >
        <span className="depth-rank">{rank}</span>
        <span className="depth-name">{player.name}</span>
        {/* 범위에서 나온 값은 숫자 앞에 물결표를 붙이지 않고 점선 밑줄로 알린다 */}
        <span className={`depth-score num${player.uncertain ? ' depth-estimate' : ''}`}>{Math.round(player.score)}</span>
      </button>
    </li>
  )
}

function SlotCard(props: {
  slot: DepthSlot
  /** 옛 14역할: 이 자리에서 고를 수 있는 역할(고르기 칸). FM26 역할: null(두 국면의 역할을 글로 적고, 전술판에서 바꾼다) */
  choices: RoleOption[] | null
  roleLabel: string
  oopRoleLabel: string
  disabled: boolean
  onRole: (slot: DepthSlot, roleId: string) => void
  onPick: (idx: number) => void
}) {
  const { slot, choices, roleLabel, oopRoleLabel, disabled, onRole, onPick } = props
  const note = slot.starter === null ? '뛸 선수 없음' : slot.weak ? '약한 자리' : slot.thin ? '후보 없음' : null

  return (
    <section className={`depth-slot ${slot.weak || slot.starter === null ? 'weak' : ''}`}>
      <header>
        <span className="depth-pos">{POSITION_LABEL[slot.position]}</span>
        {note && <span className={`depth-note ${slot.weak || !slot.starter ? 'bad' : ''}`}>{note}</span>}
      </header>
      {choices === null ? (
        <div className="depth-role-fixed depth-roles" data-tip={`${BOARD_VIEW_LABEL.ip} ${roleLabel}, ${BOARD_VIEW_LABEL.oop} ${oopRoleLabel}`}>
          <span>{roleLabel}</span>
          <span className="depth-role-off">{oopRoleLabel}</span>
        </div>
      ) : choices.length > 1 ? (
        <select
          className="field depth-role"
          aria-label={`${POSITION_LABEL[slot.position]} 자리의 역할`}
          value={slot.roleId}
          disabled={disabled}
          onChange={(event) => onRole(slot, event.target.value)}
        >
          {choices.map((role) => (
            <option key={role.roleId} value={role.roleId}>
              {role.label}
            </option>
          ))}
        </select>
      ) : (
        <div className="depth-role-fixed">{roleLabel}</div>
      )}
      <ol className="depth-list">
        {slot.starter && <PlayerLine rank={1} player={slot.starter} onPick={onPick} />}
        {slot.backups.map((player, i) => (
          <PlayerLine key={player.idx} rank={i + 2} player={player} onPick={onPick} />
        ))}
        {!slot.starter && <li className="depth-empty">이 자리에서 뛸 수 있는 선수가 없습니다.</li>}
      </ol>
    </section>
  )
}

/**
 * 주 전술의 모양대로 자리마다 주전과 후보, 약한 자리를 보여 준다. 전술판과 같은 전술, 같은 계산이다.
 * 옛 14역할에서는 자리마다 역할을 여기서 고른다. FM26 역할에서는 자리마다 두 국면의 역할을 글로 적고(위가 공 소유 시, 아래가 공 미소유 시) 역할은 전술판에서 바꾼다.
 */
export function DepthChart(props: {
  columns: ColumnInfo[]
  rows: PlayerRow[]
  /** 자리별 기준 분포. 있으면 약한 자리를 그 자리의 눈금으로 가린다 */
  norms?: RoleNorms
  settings: Settings
  /** 주 전술과 쓰는 역할 목록 */
  tactics: TacticContext
  actions: TacticActions
  onPick: (idx: number) => void
}) {
  const { columns, rows, norms, settings, tactics, actions, onPick } = props
  const { tactic, catalog, legacy } = tactics
  const slots = useMemo(
    () => buildDepthFor(rows, columns, tactic, { catalog, overrides: settings.roleWeights, norms }, 2),
    [rows, columns, tactic, catalog, settings.roleWeights, norms]
  )
  /** 화면 줄(위 = 공격). 옛 전술은 옛 포메이션의 줄과 차례 그대로, 그 밖의 전술은 공 소유 시 칸 배치(줄 안은 왼쪽 → 오른쪽) */
  const lines = useMemo(() => {
    if (tactic.source === 'legacy') {
      const { rowOf } = shapeOfTactic(tactic)
      const count = Math.max(0, ...rowOf) + 1
      return Array.from({ length: count }, (_, row) => slots.filter((slot) => rowOf[slot.index] === row))
    }
    return layoutRows(tactic, 'ip').map((indexes) => indexes.map((index) => slots[index]).filter((slot): slot is DepthSlot => slot !== undefined))
  }, [tactic, slots])

  const hasAttributes = columns.some((col) => col.isAttr)
  const hasPosition = columns.some((col) => col.field === 'position')
  if (!hasAttributes || !hasPosition) {
    return (
      <div className="empty" style={{ flex: 1 }}>
        <strong>이 기록으로는 뎁스 차트를 만들 수 없습니다</strong>
        포지션과 능력치 열이 있어야 합니다. 세이브에서 읽은 기록을 골라 보세요.
      </div>
    )
  }

  const weakCount = slots.filter((slot) => slot.weak || !slot.starter).length
  const labelOf = (roleId: string): string => catalog.role(roleId)?.label ?? roleId

  return (
    <div className="depth">
      <div className="depth-bar">
        <FormationSelect value={tactic.preset} onChange={actions.setPreset} disabled={actions.saving} />
        <p className="muted">
          {weakCount === 0
            ? '주전 점수가 고르게 나옵니다. 눈에 띄게 약한 자리가 없습니다.'
            : `약한 자리 ${weakCount}곳: 같은 역할 기준으로 다른 자리 주전들보다 뚜렷이 낮거나 뛸 선수가 없습니다.`}
          {!legacy && ' 자리마다 위가 공 소유 시 역할, 아래가 공 미소유 시 역할입니다. 역할은 전술판에서 바꿉니다.'}
        </p>
        {actions.error && (
          <p className="chat-caution" role="alert">
            {actions.error}
          </p>
        )}
      </div>

      <div className="pitch">
        {lines.map((line, rowIndex) => (
          <div className="pitch-row" key={rowIndex}>
            {line.map((slot) => (
              <SlotCard
                key={slot.index}
                slot={slot}
                choices={legacy ? roleOptions(catalog, tactic, slot.index, 'ip') : null}
                roleLabel={labelOf(slot.roleId)}
                oopRoleLabel={labelOf(slot.oopRoleId)}
                disabled={actions.saving}
                onRole={(target, roleId) => actions.setRole(target.index, 'ip', roleId)}
                onPick={onPick}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
