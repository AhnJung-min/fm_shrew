import { useMemo, useState } from 'react'
import { activeCatalog } from '@shared/catalogs'
import { FIELDS, GROUP_LABEL } from '@shared/fields'
import { ROLE_WEIGHT_MAX } from '@shared/limits'
import { effectiveRoleWeights } from '@shared/roleCatalog'
import type { Phase } from '@shared/slotProfile'
import type { ColumnGroup, Settings } from '@shared/types'
import { Segmented } from '@/components/ui/Segmented'
import { Tag } from '@/components/ui/Tag'
import { referenceRoleGroups, referenceRoleOf } from '@/lib/tacticView'

const PHASE_OPTIONS: ReadonlyArray<{ value: Phase; label: string; tip: string }> = [
  { value: 'ip', label: '공 소유 시 역할', tip: '우리 팀이 공을 가졌을 때의 역할입니다.' },
  { value: 'oop', label: '공 미소유 시 역할', tip: '상대가 공을 가졌을 때의 역할입니다.' }
]

/** 능력치 이름 옆의 작은 표지: 그 가중치가 어디서 왔는가 */
const TAG_WORD = { game: '게임', app: '앱' } as const
const TAG_TIP = {
  game: '게임의 역할 화면이 이 역할의 핵심 능력치로 표시한 능력치입니다.',
  app: '게임 화면에는 없지만 앱이 더한 능력치입니다.'
} as const

/**
 * 역할마다 어떤 능력치를 얼마나 중요하게 볼지 고친다. 바꾸면 적합도와 뎁스 차트 순위가 바로 달라진다.
 * 쓰는 역할 목록의 역할을 고른다: FM26 역할은 국면(공 소유 시, 공 미소유 시)을 먼저 고르고, 능력치마다 값이 어디서 왔는지(게임 표시, 앱 추가)를 표지로 보인다.
 * 직접 고친 칸은 '(바꿈)'과 원래 값이 함께 보이고, 역할 하나를 통째로 기본값으로 되돌릴 수 있다.
 */
export function RoleWeights(props: { settings: Settings; onChange: (patch: Partial<Settings>) => Promise<void> }) {
  const { settings, onChange } = props
  const catalog = useMemo(() => activeCatalog(settings), [settings])
  const legacy = catalog.id === 'legacy14'
  const [phase, setPhase] = useState<Phase>('ip')
  const [picked, setPicked] = useState('')
  const groups = useMemo(() => referenceRoleGroups(catalog, phase), [catalog, phase])
  // 고른 역할이 지금 목록(국면)에 없으면 목록의 첫 역할
  const roleId = referenceRoleOf(catalog, picked, phase)
  const role = catalog.role(roleId)
  const base = catalog.baseWeights(roleId)
  const tags = catalog.baseTags(roleId)
  const weights = effectiveRoleWeights(catalog, roleId, settings.roleWeights)
  const overrides = settings.roleWeights[roleId] ?? {}
  const changedCount = Object.keys(overrides).length

  // 골키퍼 역할은 골키퍼·정신·신체, 나머지는 기술·정신·신체 능력치를 보여 준다
  const attributeGroups: ColumnGroup[] = role?.goalkeeper ? ['goalkeeping', 'mental', 'physical'] : ['technical', 'mental', 'physical']

  const setWeight = (attrId: string, value: number): Promise<void> => {
    const next = { ...overrides }
    if (value === (base[attrId] ?? 0)) delete next[attrId]
    else next[attrId] = value
    const all = { ...settings.roleWeights }
    if (Object.keys(next).length > 0) all[roleId] = next
    else delete all[roleId]
    return onChange({ roleWeights: all })
  }

  const reset = (): Promise<void> => {
    const all = { ...settings.roleWeights }
    delete all[roleId]
    return onChange({ roleWeights: all })
  }

  return (
    <>
      <p className="muted" style={{ marginBottom: 12 }}>
        {legacy
          ? '0은 보지 않음, 5는 가장 중요함입니다. 기본값은 게임의 계산식이 아니라 역할별로 흔히 중요하게 보는 능력치로 잡은 것이니, 내 전술에 맞게 고쳐 쓰세요.'
          : '0은 보지 않음, 5는 가장 중요함입니다. 기본값은 게임의 역할 화면이 핵심으로 표시한 능력치(게임)에 앱이 몇 가지를 더한 것(앱)입니다. 게임의 계산식은 아니니 내 전술에 맞게 고쳐 쓰세요.'}
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {!legacy && <Segmented label="역할의 국면" options={PHASE_OPTIONS} value={phase} onChange={setPhase} />}
        <select className="field" aria-label="역할" value={roleId} onChange={(event) => setPicked(event.target.value)}>
          {groups.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.roles.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.label}
                  {settings.roleWeights[each.id] ? ' (고침)' : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button className="btn" disabled={changedCount === 0} onClick={() => void reset()}>
          기본값으로 되돌리기
        </button>
        {changedCount > 0 && <span className="faint">{changedCount}개 바꿈</span>}
      </div>

      {attributeGroups.map((group) => (
        <div key={group}>
          <h3 className="weights-group">{GROUP_LABEL[group]}</h3>
          <div className="weights">
            {FIELDS.filter((field) => field.isAttr && field.group === group).map((field) => {
              const value = weights[field.id] ?? 0
              const original = base[field.id] ?? 0
              const changed = field.id in overrides
              const tag = legacy || changed ? undefined : tags[field.id]
              return (
                <label key={field.id} className={`${value > 0 ? 'on' : ''} ${changed ? 'changed' : ''}`} data-tip={changed ? `직접 고친 값입니다. 원래 값은 ${original}입니다.` : undefined}>
                  <span className="weights-name">
                    {field.label}
                    {tag && (
                      <Tag tone={tag === 'game' ? 'mine' : 'neutral'} tip={TAG_TIP[tag]}>
                        {TAG_WORD[tag]}
                      </Tag>
                    )}
                  </span>
                  <input
                    className="field num"
                    type="number"
                    min={0}
                    max={ROLE_WEIGHT_MAX}
                    step={1}
                    value={value}
                    onChange={(event) => {
                      const next = Math.min(ROLE_WEIGHT_MAX, Math.max(0, Math.round(Number(event.target.value) || 0)))
                      void setWeight(field.id, next)
                    }}
                  />
                </label>
              )
            })}
          </div>
        </div>
      ))}
    </>
  )
}
