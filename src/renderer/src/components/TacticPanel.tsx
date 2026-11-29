import { useState } from 'react'
import { K } from '@shared/ledger'
import { withJosa } from '@shared/korean'
import { signed } from '@shared/numberFormat'
import { TERM_HELP } from '@shared/recommend'
import { NEED_FACTOR_HELP, NEED_FACTOR_LABEL, NEED_LEVELS, type LineId, type LineSummary, type NeedFactorId, type SlotAnalysis, type TacticAnalysis } from '@shared/tactic'
import { MetaLine } from '@/components/MetaLine'
import { MethodDialog, ScoreBreakdown } from '@/components/ScoreBreakdown'
import { NEED_TONE, Tag } from '@/components/ui/Tag'
import { needRows, starterPenaltyNote, unknownLine } from '@/lib/breakdown'
import { termTip } from '@/lib/glossary'

/** 자리의 포지션이 어느 줄(골키퍼·수비·미드필드·공격)인지. shared/tactic.ts의 줄 나누기와 같다 */
const LINE_OF_POSITION: Record<string, LineId> = {
  GK: 'goalkeeper',
  DL: 'defence', DC: 'defence', DR: 'defence',
  WBL: 'midfield', WBR: 'midfield', DM: 'midfield', ML: 'midfield', MC: 'midfield', MR: 'midfield',
  AML: 'attack', AMC: 'attack', AMR: 'attack', ST: 'attack'
}

/** 줄의 주전들이 각자 역할의 상위권 평균보다 평균 몇 점 높은가(점수 차이를 재는 눈금 대신 점수로 보여 주려는 값). 주전이 없으면 null */
function linePointsAbove(analysis: TacticAnalysis, id: LineId): number | null {
  const gaps = analysis.slots
    .filter((each) => LINE_OF_POSITION[each.slot.position] === id && each.starterEff !== null)
    .map((each) => each.starterEff! - each.norm.mu)
  return gaps.length === 0 ? null : gaps.reduce((a, b) => a + b, 0) / gaps.length
}

const ROLE_WORD: Record<SlotAnalysis['options'][number]['role'], string> = {
  starter: '이 자리 주전',
  elsewhere: '다른 자리 주전',
  bench: '주전 아님'
}

/** 범위로 나온 능력치가 섞인 적합도의 풍선 글(숫자 앞에 물결표를 붙이는 대신 점선 밑줄을 긋는다) */
const ESTIMATE_TIP = '범위로 나온 능력치가 섞여 있어 정확하지 않을 수 있는 추정값입니다.'

/** 보강 필요도: 숫자 하나와 수준 태그(시급, 보강 권장, 보통, 충분). 뜻 색은 태그에만 쓴다 */
function NeedBadge(props: { slot: SlotAnalysis }) {
  const { slot } = props
  return (
    <span className="need-badge" data-tip={termTip('need')}>
      보강 필요도 <b className="num">{Math.round(slot.need)}</b>
      <Tag tone={NEED_TONE[slot.level]}>{slot.levelLabel}</Tag>
    </span>
  )
}

/** 한 자리의 필요도 풀이와, 내 선수 가운데 이 자리에 맞는 선수들 */
function SlotDetail(props: {
  slot: SlotAnalysis
  onPick: (idx: number) => void
  onFindTargets?: (index: number) => void
}) {
  const { slot, onPick, onFindTargets } = props
  // 자리를 누르면 풀이가 이미 펼쳐져 있다(펼치기는 한 번까지). 접고 싶으면 머리를 누른다
  const [open, setOpen] = useState(true)
  const rows = needRows(slot)
  const penalty = starterPenaltyNote(slot)
  return (
    <section className="slot-detail" aria-label={`${slot.label} 자리 분석`}>
      <header>
        <h3>
          {slot.label} <span className="muted">{slot.roleLabel}</span>
        </h3>
      </header>
      <p className="slot-reason">{slot.reason}</p>
      <p className="muted slot-facts">
        <MetaLine
          items={[
            slot.starterScore !== null
              ? `주전 적합도 ${slot.starterScore}점${penalty}, ${slot.normSource === 'world' ? '같은 역할 상위권 평균' : '기본 기준 평균'} ${Math.round(slot.norm.mu * 10) / 10}점`
              : '주전 없음',
            slot.backupScore !== null && `첫 후보 ${slot.backupScore}점`,
            `이 자리를 뛸 수 있는 선수 ${slot.eligible}명`
          ]}
        />
      </p>
      {slot.group.slots.length > 1 && (
        <p className="muted slot-facts">
          같은 포지션·역할의 자리가 {slot.group.slots.length}곳이라, 영입 후보는 그 가운데 가장 약한 주전을 기준으로 찾습니다.
        </p>
      )}

      <ScoreBreakdown
        title="이 자리의 보강 필요도"
        total={slot.need}
        totalDigits={0}
        tag={{ text: slot.levelLabel, tone: NEED_TONE[slot.level] }}
        summary={null}
        pointsHead="더한 점수 / 최대"
        rows={rows}
        unknownLine={unknownLine(rows, slot.need) ?? undefined}
        open={open}
        onToggle={setOpen}
        help={termTip('need')}
      />

      <h4>이 자리에 맞는 내 선수</h4>
      <ul className="option-list">
        {slot.options.map((option) => (
          <li key={option.idx}>
            <button
              className="option"
              onClick={() => onPick(option.idx)}
              aria-label={`${option.name}, 적합도 ${Math.round(option.score)}점${option.uncertain ? '(추정)' : ''}. ${option.note} 선수 정보 열기`}
            >
              <span className="option-top">
                <span className="option-name">{option.name}</span>
                <span className="option-role">{ROLE_WORD[option.role]}</span>
                <span className="option-score num">
                  적합도{' '}
                  <span className={option.uncertain ? 'tp-est' : undefined} data-tip={option.uncertain ? ESTIMATE_TIP : undefined}>
                    {Math.round(option.score)}
                  </span>
                </span>
              </span>
              <span className="option-note">{option.note}</span>
            </button>
          </li>
        ))}
        {slot.options.length === 0 && <li className="muted">이 역할의 적합도를 계산할 수 있는 선수가 없습니다.</li>}
      </ul>

      {onFindTargets && (
        <button className="btn" onClick={() => onFindTargets(slot.slot.index)}>
          이 자리 영입 후보 보기
        </button>
      )}
    </section>
  )
}

/**
 * 계산 방법 창의 안쪽: 적합도와 보강 필요도의 짜임, 필요도 등급, 줄끼리 견주는 법.
 * 점수 차이를 재는 눈금(표준편차)처럼 어려운 통계 말은 화면의 다른 곳이 아니라 이 창 안에만 쓴다.
 */
function TacticMethod(props: { analysis: TacticAnalysis }) {
  const { analysis } = props
  const { strongest, weakest } = analysis
  const normSlot = analysis.slots[0]
  const factorIds = Object.keys(NEED_FACTOR_LABEL) as NeedFactorId[]
  const levels = NEED_LEVELS.slice(0, -1).map((level) => `${K.NEED_LEVEL_MIN[level.id]}점 이상은 ${level.label}`)
  return (
    <>
      <section className="bd-method-sec">
        <h3 className="bd-method-sub">적합도</h3>
        <p className="bd-method-text">{TERM_HELP.fit}</p>
      </section>

      <section className="bd-method-sec">
        <h3 className="bd-method-sub">보강 필요도</h3>
        <p className="bd-method-text">{TERM_HELP.need}</p>
        <table className="bd-method-table">
          <thead>
            <tr>
              <th className="bd-method-cell">항목</th>
              <th className="bd-method-cell bd-method-num">최대 점수</th>
              <th className="bd-method-cell">무엇을 보나</th>
            </tr>
          </thead>
          <tbody>
            {factorIds.map((id) => (
              <tr key={id}>
                <th scope="row" className="bd-method-cell bd-method-name">
                  {NEED_FACTOR_LABEL[id]}
                </th>
                <td className="bd-method-cell bd-method-num num">{K.NEED_FACTOR_WEIGHTS[id]}</td>
                <td className="bd-method-cell">{NEED_FACTOR_HELP[id]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="bd-method-text">
          네 항목의 점수를 더한 값이 보강 필요도(0~100)입니다. {levels.join(', ')}, 그 아래는 {NEED_LEVELS[NEED_LEVELS.length - 1].label}으로 나눕니다. 나이나 계약을 알 수 없는 주전은 정보 없음으로 보고
          보통 수준의 위험으로 계산하며, 풀이에 그렇게 적습니다. 이 자리를 뛸 수 있는 {K.SUCCESSOR_MAX_AGE}세 이하의 내 선수가 주전과 크게 차이 나지 않으면 이어받을 사람이 있다고 보아 주전 나이와 계약 점수에 {K.SUCCESSOR_RELIEF}배를 곱합니다.
        </p>
      </section>

      {strongest && weakest && strongest.id !== weakest.id && (
        <section className="bd-method-sec">
          <h3 className="bd-method-sub">줄끼리 견주는 법</h3>
          <p className="bd-method-text">
            역할마다 점수 눈금이 달라, 줄끼리는 같은 역할 상위권 평균과 견준 표준편차(점수가 보통 흩어지는 폭)의 몇 배인지로 비교했습니다.{' '}
            {normSlot?.normSource === 'world' ? `모든 역할을 현재 능력 ${normSlot.norm.caRef} 이상 선수의 평균에 맞췄습니다. ` : ''}
            {`${withJosa(strongest.label, '은/는')} ${signed(strongest.zAverage!)} 표준편차(적합도 평균 ${strongest.fitAverage}점), ${withJosa(weakest.label, '은/는')} ${signed(weakest.zAverage!)} 표준편차(적합도 평균 ${weakest.fitAverage}점)입니다.`}
          </p>
        </section>
      )}
    </>
  )
}

/**
 * 전술 분석 패널: 팀 요약, 보강이 급한 자리 순서, 고른 자리의 풀이.
 * 숫자는 모두 shared/tactic.ts의 한 계산에서 나오고 영입 후보 화면도 같은 값을 쓴다.
 * 계산이 어떻게 되는지는 '계산 방법' 단추로 여는 창에 있다(화면에는 점수 차이를 재는 눈금 같은 말을 적지 않는다).
 */
export function TacticPanel(props: {
  analysis: TacticAnalysis
  focusedSlot: number | null
  onFocusSlot: (index: number | null) => void
  onPick: (idx: number) => void
  onFindTargets?: (index: number) => void
}) {
  const { analysis, focusedSlot, onFocusSlot, onPick, onFindTargets } = props
  const [methodOpen, setMethodOpen] = useState(false)
  const focused = focusedSlot === null ? null : (analysis.slots[focusedSlot] ?? null)
  const { strongest, weakest } = analysis
  const aboveText = (line: LineSummary): string => {
    const points = linePointsAbove(analysis, line.id)
    return points === null ? '' : `상위권 평균보다 ${Math.abs(points).toFixed(1)}점 ${points >= 0 ? '높음' : '낮음'}`
  }

  return (
    <section className="tactic-panel" aria-label="전술 분석">
      <div className="tactic-head">
        <h2 className="tactics-side-title">전술 분석 ({analysis.formation.label})</h2>
        <button type="button" className="btn ghost" aria-haspopup="dialog" onClick={() => setMethodOpen(true)}>
          계산 방법
        </button>
      </div>

      <div className="tactic-summary">
        <p>
          주전 {analysis.slots.filter((each) => each.slot.starter).length}명의 적합도 평균은{' '}
          {analysis.fitAverage === null ? (
            '없음'
          ) : (
            <>
              <b className="num">{analysis.fitAverage}</b>점
            </>
          )}
          , 자리들의 보강 필요도 평균은 <b className="num">{analysis.needAverage}</b>입니다.
        </p>
        <ul className="line-list" aria-label="줄별 적합도">
          {analysis.lines.map((line) => (
            <li key={line.id}>
              <span>{line.label}</span>
              {line.fitAverage === null ? <span className="muted">없음</span> : <b className="num">{line.fitAverage}</b>}
              <span className="muted">{aboveText(line)}</span>
              <span className="muted">보강 필요도 평균 {Math.round(line.needAverage)}</span>
            </li>
          ))}
        </ul>
        {strongest && weakest && strongest.id !== weakest.id && (
          <p className="muted">
            가장 강한 줄은 {strongest.label}({aboveText(strongest)}), 가장 약한 줄은 {weakest.label}({aboveText(weakest)})입니다.
          </p>
        )}
      </div>

      {/* 자리 번호를 key로 줘서 자리마다 풀이가 새로 시작한다(한 자리의 풀이를 접어도 다른 자리를 누르면 펼쳐진 채 열린다) */}
      {focused && <SlotDetail key={focused.slot.index} slot={focused} onPick={onPick} onFindTargets={onFindTargets} />}

      <h3 className="need-title">보강이 급한 자리 순서</h3>
      <ol className="need-list">
        {analysis.byNeed.map((slot) => (
          <li key={slot.slot.index}>
            <button
              className={`need-row ${focusedSlot === slot.slot.index ? 'focused' : ''}`}
              aria-pressed={focusedSlot === slot.slot.index}
              onClick={() => onFocusSlot(focusedSlot === slot.slot.index ? null : slot.slot.index)}
            >
              <span className="need-row-top">
                <span className="need-row-name">{slot.label}</span>
                <span className="muted need-row-role">{slot.roleLabel}</span>
                <NeedBadge slot={slot} />
              </span>
              <span className="need-row-reason">{slot.reason}</span>
            </button>
          </li>
        ))}
      </ol>

      <MethodDialog open={methodOpen} title="전술 분석 계산 방법" onClose={() => setMethodOpen(false)}>
        <TacticMethod analysis={analysis} />
      </MethodDialog>
    </section>
  )
}
