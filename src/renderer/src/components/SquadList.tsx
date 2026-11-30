import type { ReactNode } from 'react'
import { Tag } from '@/components/ui/Tag'
import { attrBand } from '@/lib/format'
import { contractLeft, groupByLine, GROWTH_MIN, type SquadFilter, type SquadListItem, type SquadSummary } from '@/lib/squadList'
import { fitKind } from '@/lib/tacticsBoard'
import '@/styles/squad-list.css'

/** 범위로 나온 능력치가 섞인 적합도의 풍선 글(숫자에 점선 밑줄을 긋는다) */
const ESTIMATE_TIP = '범위로 나온 능력치가 섞여 있어 정확하지 않을 수 있는 추정값입니다.'

/**
 * 선수단 요약 네 칸: 선수 수와 평균 나이, 주전의 평균 적합도, 계약이 12개월 안에 끝나는 선수, 더 자랄 수 있는 선수.
 * 뒤의 두 칸은 단추다: 누르면 그 선수만 보이고, 다시 누르면 모두 보인다.
 */
export function SquadSummaryTiles(props: { summary: SquadSummary; filter: SquadFilter; onFilter: (next: SquadFilter) => void }) {
  const { summary, filter, onFilter } = props
  const toggle = (which: SquadFilter): void => onFilter(filter === which ? 'all' : which)
  return (
    <div className="sl-sum" role="group" aria-label="선수단 요약">
      <div className="sl-tile">
        <b className="sl-tile-num num">
          {summary.count}
          <small>명</small>
        </b>
        <span className="sl-tile-text">
          선수단
          {summary.averageAge !== null && <span>평균 {summary.averageAge}세</span>}
        </span>
      </div>
      {summary.starters && (
        <div className="sl-tile" data-tip="지금 전술의 주전들이 제 자리 역할에서 받은 적합도의 평균입니다(전술판의 전술 분석과 같은 값).">
          <b className="sl-tile-num num">
            {Math.round(summary.starters.fit)}
            <small>점</small>
          </b>
          <span className="sl-tile-text">
            주전 {summary.starters.count}명의
            <span>평균 적합도</span>
          </span>
        </div>
      )}
      <button
        type="button"
        className="sl-tile"
        data-tone="warn"
        aria-pressed={filter === 'soon'}
        disabled={summary.soon === 0}
        data-tip={filter === 'soon' ? '다시 누르면 모든 선수를 봅니다.' : '누르면 계약이 12개월 안에 끝나는 선수만 봅니다.'}
        onClick={() => toggle('soon')}
      >
        <b className="sl-tile-num num">
          {summary.soon}
          <small>명</small>
        </b>
        <span className="sl-tile-text">
          계약이 12개월 안에
          <span>끝나는 선수</span>
        </span>
      </button>
      <button
        type="button"
        className="sl-tile"
        data-tone="blue"
        aria-pressed={filter === 'growth'}
        disabled={summary.growth === 0}
        data-tip={`${filter === 'growth' ? '다시 누르면 모든 선수를 봅니다.' : '누르면 더 자랄 수 있는 선수만 봅니다.'} 23세 이하이고 잠재 능력이 현재 능력보다 ${GROWTH_MIN} 이상 높은 선수입니다.`}
        onClick={() => toggle('growth')}
      >
        <b className="sl-tile-num num">
          {summary.growth}
          <small>명</small>
        </b>
        <span className="sl-tile-text">
          더 자랄 수 있는
          <span>선수</span>
        </span>
      </button>
    </div>
  )
}

/** 줄 카드 하나: 적합도 색 칸, 이름과 나이·포지션, 가장 맞는 역할과 표지, 강점 셋, 현재 → 잠재 능력, 계약 */
function Row(props: { item: SquadListItem; open: boolean; onOpen: (uid: number) => void }) {
  const { item, open, onOpen } = props
  const { best } = item
  const until = item.contractEnd ? `${item.contractEnd.year}.${item.contractEnd.month}.${item.contractEnd.day}` : ''
  const marks = [item.weak ? '약한 자리의 주전' : item.starter ? '주전' : '', item.grows ? '성장 여지' : '', item.soon ? '계약이 12개월 안에 끝남' : ''].filter(Boolean)
  const label = [
    `${item.name}${item.age !== null ? `, ${item.age}세` : ''}${item.position ? `, ${item.position}` : ''}.`,
    best ? `가장 맞는 역할 ${best.label}, 적합도 ${Math.round(best.score)}점${best.uncertain ? '(추정)' : ''}.` : '',
    marks.length > 0 ? `${marks.join(', ')}.` : '',
    '선수 정보 열기'
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <li>
      <button type="button" className="sl-row" data-uid={item.uid} aria-pressed={open} aria-label={label} onClick={() => onOpen(item.uid)}>
        <span className="score-block num" data-kind={!best ? undefined : item.weak ? 'bad' : fitKind(best.score)} data-tip={best?.uncertain ? ESTIMATE_TIP : undefined}>
          {best ? <span className={best.uncertain ? 'tp-est' : undefined}>{Math.round(best.score)}</span> : '–'}
        </span>
        <span className="sl-who">
          <span className="sl-name">{item.name}</span>
          <span className="sl-meta">
            {item.age !== null ? `${item.age}세` : ''}
            {item.age !== null && item.position ? ', ' : ''}
            {item.position}
          </span>
        </span>
        <span className="sl-role">
          <span className="sl-role-name">{best ? best.label : '역할 정보 없음'}</span>
          <span className="sl-marks">
            {item.weak && <Tag tone="bad">약한 자리</Tag>}
            {!item.weak && item.starter && <Tag tone="neutral">주전</Tag>}
            {item.grows && <Tag tone="gold">성장 여지</Tag>}
            {!item.weak && !item.starter && !item.grows && <span className="sl-meta">가장 맞는 역할</span>}
          </span>
        </span>
        <span className="sl-chips">
          {item.strengths.length === 0 ? (
            <span className="sl-meta">뚜렷한 강점 없음</span>
          ) : (
            item.strengths.map((point) => (
              <span className="attr-pill" key={point.id}>
                {point.label}
                <span className={`attr-chip ${attrBand(point.value)}${point.ranged ? ' ranged' : ''}`}>{point.value}</span>
              </span>
            ))
          )}
        </span>
        <span className="sl-grow">
          {item.ca !== null && item.pa !== null ? (
            <>
              <span className="sl-grow-nums num">
                <b>{item.ca}</b> → <b className={item.grows ? 'sl-up' : undefined}>{item.pa}</b>
              </span>
              <span className="sl-bar" aria-hidden="true">
                <i className="sl-bar-pot" style={{ width: `${Math.min(100, item.pa / 2)}%` }} />
                <i className="sl-bar-now" style={{ width: `${Math.min(100, item.ca / 2)}%` }} />
              </span>
            </>
          ) : (
            <span className="sl-meta">능력 정보 없음</span>
          )}
        </span>
        <span className="sl-until" data-soon={item.soon ? 'true' : undefined}>
          {until ? (
            <>
              <span className="sl-until-date num">{until}</span>
              <span className="sl-meta num">{item.daysLeft !== null && (item.soon || item.daysLeft < 0) ? contractLeft(item.daysLeft) : '계약 만료'}</span>
            </>
          ) : (
            <span className="sl-meta">계약 정보 없음</span>
          )}
        </span>
      </button>
    </li>
  )
}

/**
 * 스쿼드의 선수 목록: 선수 한 명이 한 줄 카드다. 줄 묶음(골키퍼, 수비, 미드필더, 공격)으로 나눠 보이고, 줄을 누르면 선수 정보 창이 열린다.
 * 숫자가 빽빽한 표 대신 "이 선수는 어떤 역할에 얼마나 맞고 무엇을 잘하는가"를 말과 색으로 먼저 보여 준다(모든 능력치는 '표' 보기에 있다).
 */
export function SquadList(props: {
  /** 걸러 내고 줄 세운 선수들 */
  items: SquadListItem[]
  /** 선수 정보 창이 열려 있는 선수 */
  openUid: number | null
  onOpen: (uid: number) => void
  /** 보일 선수가 없을 때 대신 그릴 것 */
  empty: ReactNode
}) {
  const { items, openUid, onOpen, empty } = props
  if (items.length === 0) return <div className="table-empty">{empty}</div>
  return (
    <div className="squad-list" role="region" aria-label="선수 목록" tabIndex={-1}>
      <div className="sl-cols" aria-hidden="true">
        <span />
        <span>선수</span>
        <span>역할</span>
        <span>강점</span>
        <span>현재 → 잠재 능력</span>
        <span>계약</span>
      </div>
      {groupByLine(items).map((group) => (
        <section key={group.id} className="sl-group" aria-label={`${group.label} ${group.items.length}명`}>
          <h3 className="sl-group-title">
            {group.label}
            <span>{group.items.length}명</span>
          </h3>
          <ul className="sl-list">
            {group.items.map((item) => (
              <Row key={item.uid} item={item} open={openUid === item.uid} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
