import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { signed } from '@shared/numberFormat'
import { RECOMMEND_TIER_LABEL } from '@shared/recommend'
import type { Settings } from '@shared/types'
import { CATEGORY_LABEL, type CandidateCategory, type CandidateRow, type PlayerMarket } from '@shared/world'
import { MetaLine } from '@/components/MetaLine'
import { RecommendBreakdown } from '@/components/RecommendPanel'
import { Tag, TIER_TONE } from '@/components/ui/Tag'
import { attrBand, UNKNOWN_WORD } from '@/lib/format'
import { candidateClub, candidateMoney, tierKind } from '@/lib/tacticsBoard'
import { candidateStrengths, LIST_FIRST, LIST_STEP, verdictOf, type TargetsHead } from '@/lib/targetsList'
import '@/styles/targets-list.css'

/** 줄과 띠가 함께 쓰는 값: 소속, 이적료와 주급, 주전 대비 글자, 한 줄 평가 */
function lineOf(row: CandidateRow, market: PlayerMarket | undefined, sigma: number | null) {
  const money = candidateMoney(row, market)
  const free = row.club === CATEGORY_LABEL.free
  return {
    club: free ? '소속 없음' : candidateClub(row, market) || `소속 ${UNKNOWN_WORD}`,
    // 소속이 없는 선수의 이적료는 '없음'이다(이름표가 '이적료'라 낱말만 적는다)
    fee: free ? '없음' : money.fee || UNKNOWN_WORD,
    wage: money.wage || UNKNOWN_WORD,
    gap: row.gapEff === null ? null : signed(row.gapEff),
    minus: row.gapEff !== null && row.gapEff < 0,
    verdict: verdictOf(row, sigma),
    total: Math.round(row.recommend.total),
    tierLabel: RECOMMEND_TIER_LABEL[row.tier]
  }
}

/** 화면 낭독이 읽는 줄의 이름: 보이는 값을 차례대로 낱말로 */
function spoken(row: CandidateRow, line: ReturnType<typeof lineOf>, rank: number): string {
  return [
    `${rank}번째`,
    row.name,
    `추천 점수 ${line.total}점 ${line.tierLabel}`,
    row.age !== null ? `${row.age}세` : null,
    line.club,
    [line.verdict.lead, line.verdict.extra].filter(Boolean).join(' '),
    `이적료 ${line.fee}`,
    `주급 ${line.wage}`,
    line.gap !== null ? `주전 대비 ${line.gap}점` : null,
    '선수 정보 열기'
  ]
    .filter(Boolean)
    .join(', ')
}

interface Shared {
  market: Map<number, PlayerMarket>
  /** 이 역할에서 선수들 사이의 보통 점수 차이(한 줄 평가의 '확실히'를 가른다). 모르면 null */
  sigma: number | null
  category: CandidateCategory
  /** 이 유형의 자격 후보 전체 수(등급을 매긴 모집단) */
  ranked: number | null
  /** 선수 정보 창이 열려 있는 선수 */
  openUid: number | null
  onOpen: (uid: number) => void
  /** 계산 방법 창을 연다 */
  onMethod: () => void
}

/** 펼친 점수 풀이: 줄(또는 띠) 바로 아래에 놓인다. 풀이의 접는 단추를 누르면 닫힌다 */
function Detail(props: { row: CandidateRow; shared: Shared; onClose: () => void }) {
  const { row, shared, onClose } = props
  return (
    <div className="tg-detail">
      <RecommendBreakdown
        row={row}
        category={shared.category}
        ranked={shared.ranked}
        open
        onToggle={(open) => {
          if (!open) onClose()
        }}
        onMethod={shared.onMethod}
      />
    </div>
  )
}

/**
 * 가장 추천하는 선수 한 명의 띠: 큰 추천 점수와 등급, 이름과 한 줄 평가, 까닭 셋(주전 대비, 이적료, 주급), 강점 셋, 다음에 할 일 단추.
 * 화면에서 가장 먼저 읽을 덩어리라 그러데이션 띠를 쓴다(대시보드의 구단 현황 띠, 전술판의 고른 자리와 같은 자리).
 */
function Best(props: { row: CandidateRow; shared: Shared; roleId: string; roleWeights: Settings['roleWeights']; detail: boolean; onDetail: (open: boolean) => void }) {
  const { row, shared, roleId, roleWeights, detail, onDetail } = props
  const line = lineOf(row, shared.market.get(row.uid), shared.sigma)
  const strengths = candidateStrengths(row, roleId, roleWeights)
  return (
    <>
      <section className="tg-best" aria-label="가장 추천하는 선수" data-uid={row.uid} data-open={shared.openUid === row.uid}>
        <div className="tg-best-rank">
          <span className="tg-best-label">가장 추천</span>
          <b className="tg-best-score num">{line.total}</b>
          <Tag tone={TIER_TONE[row.tier]}>{line.tierLabel}</Tag>
        </div>
        <div className="tg-best-who">
          <h3 className="tg-best-big">{row.name}</h3>
          <p className="tg-best-meta">
            <MetaLine items={[row.age !== null && `${row.age}세`, row.position, line.club, row.loanedTo && `임대 중: ${row.loanedTo}`]} />
          </p>
          <p className="tg-best-say">{[line.verdict.lead, line.verdict.extra].filter(Boolean).join(' ')}</p>
          <ul className="tg-best-why">
            {line.gap !== null && (
              <li>
                주전 대비 <b className="num">{line.gap}</b>
              </li>
            )}
            <li>
              이적료 <b className="num">{line.fee}</b>
            </li>
            <li>
              주급 <b className="num">{line.wage}</b>
            </li>
          </ul>
        </div>
        <div className="tg-best-side">
          <span className="tg-best-label">강점</span>
          <div className="tg-best-chips">
            {strengths.length === 0 ? (
              <span className="tg-best-none">뚜렷한 강점 없음</span>
            ) : (
              strengths.map((point) => (
                <span className="attr-pill" key={point.id}>
                  {point.label}
                  <span className={`attr-chip ${attrBand(point.value)}`}>{point.value}</span>
                </span>
              ))
            )}
          </div>
          <div className="tg-best-acts">
            <button type="button" className="btn tg-btn-white" aria-pressed={shared.openUid === row.uid} onClick={() => shared.onOpen(row.uid)}>
              선수 정보 보기
            </button>
            <button type="button" className="btn tg-btn-glass" aria-expanded={detail} onClick={() => onDetail(!detail)}>
              {detail ? '점수 풀이 접기' : '점수 풀이 보기'}
            </button>
          </div>
        </div>
      </section>
      {detail && <Detail row={row} shared={shared} onClose={() => onDetail(false)} />}
    </>
  )
}

/** 후보 한 줄: 순위, 추천 점수 색 칸, 이름과 소속, 한 줄 평가, 이적료, 주급, 주전 대비. 줄을 누르면 선수 정보 창이 열리고, 끝의 단추는 점수 풀이를 편다 */
function Row(props: { row: CandidateRow; rank: number; shared: Shared; detail: boolean; onDetail: (open: boolean) => void }) {
  const { row, rank, shared, detail, onDetail } = props
  const line = lineOf(row, shared.market.get(row.uid), shared.sigma)
  return (
    <li className="tg-item">
      <div className="tg-row-wrap">
        <button type="button" className="tg-row" data-uid={row.uid} aria-pressed={shared.openUid === row.uid} aria-label={spoken(row, line, rank)} onClick={() => shared.onOpen(row.uid)}>
          <span className="tg-rank num">{rank}</span>
          <span className="score-block num" data-kind={tierKind(row.tier)}>
            {line.total}
          </span>
          <span className="tg-who">
            <span className="tg-name">{row.name}</span>
            <span className="tg-meta">
              {row.age !== null ? `${row.age}세, ` : ''}
              {line.club}
            </span>
          </span>
          <span className="tg-say" data-tone={line.verdict.tone}>
            {line.verdict.lead}
            {line.verdict.extra && <span className="tg-say-extra"> {line.verdict.extra}</span>}
          </span>
          <span className="tg-money">
            <b className="num">{line.fee}</b>
            <span>이적료</span>
          </span>
          <span className="tg-money tg-wage">
            <b className="num">{line.wage}</b>
            <span>주급</span>
          </span>
          <span className="tg-gap" data-sign={line.minus ? 'minus' : 'plus'}>
            <b className="tg-gap-num num">{line.gap ?? '없음'}</b>
            <span>주전 대비</span>
          </span>
        </button>
        <button type="button" className="tg-expand" aria-expanded={detail} aria-label={`${row.name}의 점수 풀이 ${detail ? '접기' : '보기'}`} data-tip={detail ? '점수 풀이 접기' : '점수 풀이 보기'} onClick={() => onDetail(!detail)}>
          <ChevronDown size={17} aria-hidden="true" />
        </button>
      </div>
      {detail && <Detail row={row} shared={shared} onClose={() => onDetail(false)} />}
    </li>
  )
}

/**
 * 영입 후보 '추천 순서' 보기의 오른쪽: 머리 두 줄, 가장 추천하는 선수의 띠, 그다음 후보들의 줄 카드. 차례는 받은 차례(추천 점수 순)다.
 * 처음에는 LIST_FIRST명을 보이고 '더 보기'로 LIST_STEP명씩 편다. 점수 풀이는 한 번에 한 선수만 펼친다.
 * empty는 줄이 없을 때 그릴 것(읽는 중, 조건에 맞는 선수 없음)이다.
 */
export function TargetsList(
  props: Shared & {
    head: TargetsHead
    /** 추천 순서의 후보들(여자 선수는 뺀 뒤) */
    rows: CandidateRow[]
    /** 고른 역할(강점을 고르는 기준) */
    roleId: string
    roleWeights: Settings['roleWeights']
    /** 유망주 탭의 한 줄 알림 등 머리 아래에 덧붙이는 글 */
    note?: ReactNode
    empty: ReactNode
    /** 바뀌면 처음 인원만 다시 보인다(조건이나 자리를 바꿨을 때) */
    resetKey: string
  }
) {
  const { head, rows, roleId, roleWeights, note, empty, resetKey, ...shared } = props
  const [shown, setShown] = useState({ key: resetKey, count: LIST_FIRST })
  const [detailUid, setDetailUid] = useState<number | null>(null)
  // 조건이 바뀌면 처음 인원으로 돌아가고 펼친 풀이를 접는다(그리는 중에 맞춘다: 효과로 하면 한 번 더 그린다)
  if (shown.key !== resetKey) {
    setShown({ key: resetKey, count: LIST_FIRST })
    setDetailUid(null)
  }
  const count = shown.key === resetKey ? shown.count : LIST_FIRST
  const visible = rows.slice(0, count)
  const [best, ...rest] = visible
  const left = rows.length - visible.length
  const detailFor = (uid: number) => ({ detail: detailUid === uid, onDetail: (open: boolean) => setDetailUid(open ? uid : null) })
  return (
    <div className="tg-list" data-count={rows.length}>
      <header className="tg-head">
        <h2 className="tg-head-big">{head.title}</h2>
        <p className="tg-head-line">{head.line}</p>
        {note}
      </header>
      {!best ? (
        <div className="tg-empty">{empty}</div>
      ) : (
        <>
          <Best row={best} shared={shared} roleId={roleId} roleWeights={roleWeights} {...detailFor(best.uid)} />
          {rest.length > 0 && (
            <>
              <h3 className="tg-sub">다른 후보</h3>
              <ol className="tg-rows" start={2}>
                {rest.map((row, at) => (
                  <Row key={row.uid} row={row} rank={at + 2} shared={shared} {...detailFor(row.uid)} />
                ))}
              </ol>
            </>
          )}
          {left > 0 && (
            <button type="button" className="btn tg-more" onClick={() => setShown({ key: resetKey, count: count + LIST_STEP })}>
              후보 {Math.min(LIST_STEP, left)}명 더 보기
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          )}
        </>
      )}
    </div>
  )
}
