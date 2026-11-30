import { useState } from 'react'
import { signed } from '@shared/numberFormat'
import type { Phase } from '@shared/slotProfile'
import type { SlotAnalysis } from '@shared/tactic'
import { CATEGORY_LABEL, type CandidateResult, type CandidateRow, type PlayerMarket } from '@shared/world'
import { MetaLine } from '@/components/MetaLine'
import { ScoreBreakdown } from '@/components/ScoreBreakdown'
import { Loading } from '@/components/ui/Loading'
import { NEED_TONE, Tag } from '@/components/ui/Tag'
import { needRows, starterPenaltyNote, unknownLine } from '@/lib/breakdown'
import { UNKNOWN_WORD } from '@/lib/format'
import { termTip } from '@/lib/glossary'
import { BOARD_CANDIDATES, BOARD_MINE, candidateClub, candidateMoney, fitKind, tierKind } from '@/lib/tacticsBoard'
import { BOARD_VIEW_LABEL, roleOptionText, UNCONFIRMED_TIP, UNCONFIRMED_WORD, type RoleOption } from '@/lib/tacticView'

const ROLE_WORD: Record<SlotAnalysis['options'][number]['role'], string> = {
  starter: '이 자리 주전',
  elsewhere: '다른 자리 주전',
  bench: '주전 아님'
}

/** 범위로 나온 능력치가 섞인 적합도의 풍선 글(숫자에 점선 밑줄을 긋는다) */
const ESTIMATE_TIP = '범위로 나온 능력치가 섞여 있어 정확하지 않을 수 있는 추정값입니다.'

/** 한 국면의 역할 고르기. 고를 것이 하나뿐이면 글로만 적는다 */
function RolePick(props: { label: string; slotLabel: string; options: RoleOption[]; value: string; fallback: string; disabled: boolean; onChange: (roleId: string) => void }) {
  const { label, slotLabel, options, value, fallback, disabled, onChange } = props
  if (options.length <= 1) return <span className="sp-role-fixed">{options[0]?.label ?? fallback}</span>
  // 목록 전체가 확인 전이면 이름표 옆의 표시 하나로 알리고, 섞여 있을 때만 역할마다 붙인다
  const mixed = options.some((option) => option.unconfirmed) && !options.every((option) => option.unconfirmed)
  return (
    <select className="field sp-role" aria-label={`${slotLabel} 자리의 ${label}`} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.roleId} value={option.roleId}>
          {mixed || option.custom ? roleOptionText(option) : option.label}
        </option>
      ))}
    </select>
  )
}

/**
 * 전술판 옆 패널: 고른 자리 하나를 한눈에. 머리 띠(자리 이름, 역할, 보강 필요도), 까닭 한 문장, 이 자리에 맞는 내 선수, 주전보다 나은 영입 후보,
 * 그리고 다음에 할 일 단추(이 자리 후보 모두 보기, 전술 분석). 숫자는 모두 shared/tactic.ts와 영입 후보 화면과 같은 계산에서 나온다.
 */
export function SlotPanel(props: {
  slot: SlotAnalysis
  /** 그 자리의 영입 후보(즉시 전력, 추천 순). 아직 받지 못했으면 null */
  candidates: CandidateResult | null
  loading: boolean
  /** 게임에서 받은 몸값·주급(선수 번호별) */
  market: Map<number, PlayerMarket>
  /** 이 자리에서 고를 수 있는 역할. oop가 null이면 두 국면이 같은 옛 14역할이라 고르기 칸이 하나다 */
  roles: { ip: RoleOption[]; oop: RoleOption[] | null }
  /** 다른 국면에서 다른 칸으로 가는 자리이면 그 말 */
  moved: string | null
  /** 전술을 저장하는 중(고르기 칸을 잠근다) */
  saving: boolean
  onRole: (phase: Phase, roleId: string) => void
  /** 내 선수를 눌렀다 */
  onPickMine: (idx: number) => void
  /** 영입 후보를 눌렀다 */
  onPickCandidate: (row: CandidateRow) => void
  /** 이 자리의 후보를 영입 후보 화면에서 모두 본다 */
  onFindTargets: () => void
  /** 전술 전체 분석(줄별 평균, 보강이 급한 자리 순서)을 본다 */
  onShowAnalysis: () => void
}) {
  const { slot, candidates, loading, market, roles, moved, saving, onRole, onPickMine, onPickCandidate, onFindTargets, onShowAnalysis } = props
  const [allMine, setAllMine] = useState(false)
  const [open, setOpen] = useState(false)
  /** 그 국면의 역할 목록에 게임에서 확인하지 못한 역할이 있는가(이름표 옆에 표시를 단다) */
  const unconfirmed = { ip: roles.ip.some((option) => option.unconfirmed), oop: (roles.oop ?? []).some((option) => option.unconfirmed) }
  const weak = !slot.slot.starter || slot.slot.weak
  // 이 자리의 주전을 맨 앞에 두고, 나머지는 받은 차례(적합도 순) 그대로다
  const ordered = [...slot.options.filter((option) => option.role === 'starter'), ...slot.options.filter((option) => option.role !== 'starter')]
  const mine = allMine ? ordered : ordered.slice(0, BOARD_MINE)
  const rows = candidates?.ok ? candidates.rows.filter((row) => !market.get(row.uid)?.female).slice(0, BOARD_CANDIDATES) : []
  const total = candidates?.ok ? candidates.counts.starter : 0
  const breakdown = needRows(slot)

  return (
    <section className="sp" aria-label={`${slot.label} 자리`}>
      <header className="sp-head">
        <div className="sp-title">
          <span className="sp-label">고른 자리</span>
          <div className="sp-name-row">
            <h2 className="sp-big">{slot.label}</h2>
            {roles.oop === null && (
              <RolePick label="역할" slotLabel={slot.label} options={roles.ip} value={slot.slot.roleId} fallback={slot.roleLabel} disabled={saving} onChange={(roleId) => onRole('ip', roleId)} />
            )}
          </div>
        </div>
        <div className="sp-need" data-level={slot.level} data-tip={termTip('need')}>
          <span className="sp-label">보강 필요도</span>
          <span className="sp-need-row">
            <b className="sp-need-num num">{Math.round(slot.need)}</b>
            <Tag tone={NEED_TONE[slot.level]}>{slot.levelLabel}</Tag>
          </span>
        </div>
      </header>
      {roles.oop !== null && (
        <div className="sp-roles">
          <label className="sp-phase">
            <span className="sp-phase-name">
              {BOARD_VIEW_LABEL.ip}
              {unconfirmed.ip && <Tag tip={UNCONFIRMED_TIP}>{UNCONFIRMED_WORD}</Tag>}
            </span>
            <RolePick label={`${BOARD_VIEW_LABEL.ip} 역할`} slotLabel={slot.label} options={roles.ip} value={slot.slot.roleId} fallback={slot.roleLabel} disabled={saving} onChange={(roleId) => onRole('ip', roleId)} />
          </label>
          <label className="sp-phase">
            <span className="sp-phase-name">
              {BOARD_VIEW_LABEL.oop}
              {unconfirmed.oop && <Tag tip={UNCONFIRMED_TIP}>{UNCONFIRMED_WORD}</Tag>}
            </span>
            <RolePick label={`${BOARD_VIEW_LABEL.oop} 역할`} slotLabel={slot.label} options={roles.oop} value={slot.slot.oopRoleId} fallback={slot.oopRoleLabel} disabled={saving} onChange={(roleId) => onRole('oop', roleId)} />
          </label>
        </div>
      )}

      <div className="sp-body">
        {moved && <p className="sp-facts">{moved}입니다. 적합도는 두 자리의 숙련을 함께 봅니다.</p>}
        <p className="sp-reason">
          {slot.reason}{' '}
          {!open && (
            <button type="button" className="text-btn" aria-expanded={false} onClick={() => setOpen(true)}>
              점수 풀이 보기
            </button>
          )}
        </p>
        {open && (
          <>
            <p className="sp-facts">
              <MetaLine
                items={[
                  slot.starterScore !== null
                    ? `주전 적합도 ${slot.starterScore}점${starterPenaltyNote(slot)}, ${slot.normSource === 'world' ? '같은 역할 상위권 평균' : '기본 기준 평균'} ${Math.round(slot.norm.mu * 10) / 10}점`
                    : '주전 없음',
                  slot.backupScore !== null && `첫 후보 ${slot.backupScore}점`
                ]}
              />
            </p>
            {slot.group.slots.length > 1 && (
              <p className="sp-facts">같은 자리가 {slot.group.slots.length}곳이라, 영입 후보는 그 가운데 가장 약한 주전을 기준으로 찾습니다.</p>
            )}
            <ScoreBreakdown
              title="보강 필요도 풀이"
              total={slot.need}
              totalDigits={0}
              tag={{ text: slot.levelLabel, tone: NEED_TONE[slot.level] }}
              summary={null}
              pointsHead="더한 점수 / 최대"
              rows={breakdown}
              unknownLine={unknownLine(breakdown, slot.need) ?? undefined}
              open={open}
              onToggle={setOpen}
              help={termTip('need')}
            />
          </>
        )}

        <div className="sp-subline">
          <h3 className="sp-sub">
            내 선수 <span>이 자리를 뛸 수 있는 선수 {slot.eligible}명</span>
          </h3>
          {slot.options.length > BOARD_MINE && (
            <button type="button" className="text-btn" aria-expanded={allMine} onClick={() => setAllMine(!allMine)}>
              {allMine ? '접기' : `${slot.options.length - BOARD_MINE}명 더 보기`}
            </button>
          )}
        </div>
        {slot.options.length === 0 ? (
          <p className="sp-empty">이 역할의 적합도를 계산할 수 있는 선수가 없습니다.</p>
        ) : (
          <ul className="sp-list">
            {mine.map((option) => (
              <li key={option.idx}>
                <button
                  type="button"
                  className="sp-row sp-mine"
                  data-role={option.role}
                  onClick={() => onPickMine(option.idx)}
                  aria-label={`${option.name}, ${ROLE_WORD[option.role]}, 적합도 ${Math.round(option.score)}점${option.uncertain ? '(추정)' : ''}. ${option.note} 선수 정보 열기`}
                >
                  <span className="score-block num" data-kind={option.role === 'starter' && weak ? 'bad' : fitKind(option.score)}>
                    <span className={option.uncertain ? 'tp-est' : undefined} data-tip={option.uncertain ? ESTIMATE_TIP : undefined}>
                      {Math.round(option.score)}
                    </span>
                  </span>
                  <span className="sp-who">
                    <span className="sp-name">{option.name}</span>
                    <span className="sp-meta">
                      {ROLE_WORD[option.role]}
                      {option.age !== null ? `, ${option.age}세` : ''}
                    </span>
                  </span>
                  <span className="sp-note" data-tip={option.note}>
                    {option.note}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <h3 className="sp-sub">
          영입 후보 {candidates?.ok && total > 0 && <span>{`${CATEGORY_LABEL.starter} ${total}명 가운데 추천 순`}</span>}
        </h3>
        {!candidates && (
          <div className="sp-empty">
            <Loading busy={loading} what="영입 후보" />
          </div>
        )}
        {candidates && !candidates.ok && <p className="sp-empty">{candidates.message ?? '영입 후보를 읽지 못했습니다.'}</p>}
        {candidates?.ok && rows.length === 0 && <p className="sp-empty">지금 주전보다 나은 후보를 찾지 못했습니다. “이 자리 후보 모두 보기”에서 다른 유형을 볼 수 있습니다.</p>}
        {rows.length > 0 && (
          <>
            <div className="sp-cols" aria-hidden="true">
              <span />
              <span />
              <span>이적료</span>
              <span>주급</span>
              <span>주전 대비</span>
            </div>
            <ul className="sp-list" aria-busy={loading}>
              {rows.map((row) => {
                const money = candidateMoney(row, market.get(row.uid))
                const club = candidateClub(row, market.get(row.uid))
                const gap = row.gapEff === null ? '' : signed(row.gapEff)
                return (
                  <li key={row.uid}>
                    <button
                      type="button"
                      className="sp-row sp-cand"
                      onClick={() => onPickCandidate(row)}
                      aria-label={`${row.name}, 추천 점수 ${Math.round(row.recommend.total)}점, ${row.age !== null ? `${row.age}세, ` : ''}${club || `소속 ${UNKNOWN_WORD}`}, 이적료 ${money.fee || UNKNOWN_WORD}, 주급 ${money.wage || UNKNOWN_WORD}${gap ? `, 주전 대비 ${gap}점` : ''}. 선수 정보 열기`}
                    >
                      <span className="score-block num" data-kind={tierKind(row.tier)}>
                        {Math.round(row.recommend.total)}
                      </span>
                      <span className="sp-who">
                        <span className="sp-name">{row.name}</span>
                        <span className="sp-meta">
                          {row.age !== null ? `${row.age}세, ` : ''}
                          {club || `소속 ${UNKNOWN_WORD}`}
                        </span>
                      </span>
                      <span className="sp-money num">{money.fee || UNKNOWN_WORD}</span>
                      <span className="sp-money num">{money.wage || UNKNOWN_WORD}</span>
                      <span className="sp-gap-num num" data-sign={row.gapEff !== null && row.gapEff < 0 ? 'minus' : 'plus'}>
                        {gap}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>

      <footer className="sp-foot">
        <button type="button" className="btn primary" onClick={onFindTargets}>
          이 자리 후보 모두 보기
        </button>
        <button type="button" className="btn" onClick={onShowAnalysis}>
          전술 분석
        </button>
      </footer>
    </section>
  )
}
