import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import type { BriefLine, DashboardData, DashPlayer, TodoItem, Tone } from '@shared/dashboard'
import { formatPounds } from '@shared/playerView'
import { RECOMMEND_TIER_LABEL, REALISM_LABEL } from '@shared/recommend'
import type { SeasonResult } from '@shared/season'
import { ClubLogo } from '@/components/ClubLogo'
import { EmptyState } from '@/components/ui/EmptyState'
import { Tag, type Tone as TagTone } from '@/components/ui/Tag'
import { heroStats, standingWindow, type FormResult } from '@/lib/dashboardHero'
import { tierKind } from '@/lib/tacticsBoard'
import '@/styles/dash-top.css'

/** 할 일 카드를 처음에 몇 개 보일지(더 있으면 '더 보기'로 편다) */
export const TODOS_SHOWN = 3
/** 줄인 목록(영입 추천, 순위, 계약, 정리 후보)에 보일 줄 수 */
const STANDING_ROWS = 6
const SHORT_ROWS = 3

/** 아래 자세한 카드의 번호(할 일과 줄인 카드의 단추가 그 카드로 내려간다) */
export type DashSection = 'dash-contracts' | 'dash-surplus' | 'dash-overpaid' | 'dash-season'

type Open = (player: Pick<DashPlayer, 'uid' | 'name'>) => void
/** 자리 연결이 가리키는 자리. 전술 번호가 없으면 주 전술의 자리다 */
type Slot = { tacticId?: string; index: number }

const FORM_WORD: Record<FormResult, string> = { win: '승', draw: '무', loss: '패' }
const TODO_TAG: Record<Tone, TagTone> = { bad: 'bad', warn: 'warn', info: 'neutral', good: 'good' }
const NO_INFO = '정보 없음'

function monthsLeft(days: number): string {
  if (days < 31) return `${Math.max(0, days)}일 남음`
  return `${Math.round(days / 30.44)}개월 남음`
}

/**
 * 구단 현황 띠: 구단과 기준 날짜, 리그 순위, 최근 경기, 다음 경기. 읽지 못한 칸은 그리지 않는다.
 * 칸마다 브리핑의 그 문장(1위와의 차이, 득실, 상대의 순위까지 적은 온 문장)이 풍선으로 뜬다.
 */
function Hero(props: { meta: NonNullable<DashboardData['meta']>; season: SeasonResult | null; saveSource: string; brief: BriefLine[] }) {
  const { meta, season, saveSource, brief } = props
  const stats = heroStats(season)
  const tipOf = (id: BriefLine['id']): string | undefined => brief.find((line) => line.id === id)?.text
  return (
    <section className="dh" aria-label="구단 현황">
      <div className="dh-team">
        <ClubLogo uid={meta.clubUid} size={52} />
        <div className="dh-id">
          <strong className="dh-big">{meta.club}</strong>
          <span className="dh-sub">{saveSource}</span>
        </div>
      </div>
      {stats.standing && (
        <div className="dh-stat" data-tip={tipOf('standing')}>
          <span className="dh-label">리그 순위</span>
          <span className="dh-rank">
            <b className="dh-rank-num num">{stats.standing.position}</b>
            <span className="dh-unit">위</span>
          </span>
          <span className="dh-sub num">
            {stats.standing.played}경기, 승점 {stats.standing.points}
          </span>
          {stats.standing.note && <span className="dh-sub num">{stats.standing.note}</span>}
        </div>
      )}
      {stats.form && (
        <div className="dh-stat" data-tip={tipOf('form')}>
          <span className="dh-label">최근 {stats.form.results.length}경기</span>
          <ol className="dh-form" aria-label={`최근 ${stats.form.results.length}경기, 오래된 경기부터: ${stats.form.results.map((result) => FORM_WORD[result]).join(', ')}`}>
            {stats.form.results.map((result, at) => (
              <li key={at} data-result={result} aria-hidden="true">
                {FORM_WORD[result]}
              </li>
            ))}
          </ol>
          {stats.form.goalsFor !== null && stats.form.goalsAgainst !== null && (
            <span className="dh-sub num">
              {stats.form.goalsFor}득점 {stats.form.goalsAgainst}실점
            </span>
          )}
        </div>
      )}
      {stats.next && (
        <div className="dh-stat" data-tip={tipOf('next')}>
          <span className="dh-label">다음 경기</span>
          <strong className="dh-next-big">{stats.next.opponent}</strong>
          <span className="dh-sub num">
            {stats.next.when}, {stats.next.home ? '홈' : '원정'}
            {stats.next.other ? ', 다른 대회' : ''}
          </span>
        </div>
      )}
    </section>
  )
}

/** 오늘 할 일: 할 일 한 문장, 뒷받침하는 사실, 그 일을 하러 가는 단추 */
function Todos(props: { todos: TodoItem[]; onOpenTactics: (slot: Slot) => void; onJump: (id: DashSection) => void }) {
  const { todos, onOpenTactics, onJump } = props
  const [all, setAll] = useState(false)
  const shown = all ? todos : todos.slice(0, TODOS_SHOWN)
  const act = (item: TodoItem): void => {
    const { action } = item
    if (!action) return
    if (action.kind === 'tactics') {
      if (action.slot) onOpenTactics({ index: action.slot.index })
    } else onJump(action.kind === 'contracts' ? 'dash-contracts' : action.kind === 'surplus' ? 'dash-surplus' : 'dash-overpaid')
  }
  return (
    <section className="dt" aria-labelledby="dash-todos-title">
      <div className="dt-head">
        <h2 id="dash-todos-title">오늘 할 일</h2>
        {todos.length > TODOS_SHOWN && (
          <button type="button" className="text-btn" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? '접기' : `${todos.length - TODOS_SHOWN}개 더 보기`}
          </button>
        )}
      </div>
      <ul className="dt-list">
        {shown.map((item) => (
          <li key={item.id} className="dt-card" data-tone={item.tone}>
            <Tag tone={TODO_TAG[item.tone]}>{item.badge}</Tag>
            <strong className="dt-title">{item.title}</strong>
            {item.body && <p className="dt-body">{item.body}</p>}
            {item.action && (
              <button type="button" className="btn dt-act" onClick={() => act(item)}>
                {item.action.label}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** 줄인 카드의 틀: 제목과 옆 글, 내용, 아래의 단추 하나 */
function Short(props: { id: string; title: string; side?: string; children: React.ReactNode; action?: { label: string; primary?: boolean; onClick: () => void } }) {
  const { id, title, side, children, action } = props
  return (
    <section className="ds" aria-labelledby={`${id}-title`} id={id}>
      <h2 id={`${id}-title`} className="ds-title">
        {title}
        {side && <span className="ds-side">{side}</span>}
      </h2>
      <div className="ds-body">{children}</div>
      {action && (
        <button type="button" className={action.primary ? 'btn primary ds-act' : 'btn ds-act'} onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </section>
  )
}

/** 선수 이름 단추: 누르면 선수 정보 창을 연다 */
function Name(props: { player: Pick<DashPlayer, 'uid' | 'name'>; onOpen: Open }) {
  return (
    <button type="button" className="dash-name ds-name" onClick={() => props.onOpen(props.player)} data-tip="선수 정보 보기">
      {props.player.name}
    </button>
  )
}

const signed = (gap: number): string => `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${Math.abs(gap).toFixed(1)}`

/**
 * 대시보드의 맨 위: 구단 현황 띠, 오늘 할 일, 그리고 줄인 카드 넷(영입 추천, 정리 후보, 리그 순위, 계약이 곧 끝나는 선수).
 * 자세한 내용(계약 만료 예정 전체, 정리 후보의 점수 구성, 경기 센터 등)은 아래의 카드에 그대로 있고, 줄인 카드의 단추가 그리로 내려간다.
 */
export function DashTop(props: {
  data: DashboardData
  season: SeasonResult | null
  saveSource: string
  onOpen: Open
  onOpenTactics: (slot: Slot) => void
  onFindTargets: (slot: Slot) => void
  onJump: (id: DashSection) => void
}) {
  const { data, season, saveSource, onOpen, onOpenTactics, onFindTargets, onJump } = props
  const { recommend, contracts, surplus } = data
  const table = season?.table ?? null
  const expiring = contracts.within1y

  return (
    <div className="dash-top">
      {data.meta && <Hero meta={data.meta} season={season} saveSource={saveSource} brief={data.brief} />}
      <div className="dash-cols">
        <Todos todos={data.todos} onOpenTactics={onOpenTactics} onJump={onJump} />

        <div className="dash-col">
          <Short
            id="dash-recommend"
            title="영입 추천"
            side={recommend.slot ? recommend.slot.label : undefined}
            action={recommend.slot ? { label: '이 자리 후보 모두 보기', primary: true, onClick: () => onFindTargets({ tacticId: recommend.slot!.tacticId, index: recommend.slot!.index }) } : undefined}
          >
            {!recommend.ok || recommend.rows.length === 0 ? (
              <EmptyState compact reason={recommend.ok ? 'filtered' : 'problem'} title={recommend.message ?? '추천할 선수를 찾지 못했습니다.'} />
            ) : (
              <ul className="ds-list">
                {recommend.rows.map((row) => (
                  <li key={row.uid} className="ds-row rec-card">
                    <span className="score-block num rec-total" data-kind={tierKind(row.tier)} data-tip={`추천 점수 ${Math.round(row.total)}점, ${RECOMMEND_TIER_LABEL[row.tier]}`}>
                      {Math.round(row.total)}
                    </span>
                    <span className="ds-who">
                      <Name player={row} onOpen={onOpen} />
                      <span className="ds-meta">
                        {row.age !== null ? `${row.age}세, ` : ''}
                        {row.club || `소속 ${NO_INFO}`}
                        {row.loanedTo ? `, 임대 중(${row.loanedTo})` : ''}
                      </span>
                    </span>
                    <span className="ds-end">
                      {row.gapEff !== null && (
                        <b className="ds-gap-num num" data-sign={row.gapEff < 0 ? 'minus' : 'plus'} data-tip={`지금 주전과의 적합도 차이입니다${row.gap !== null ? `(화면에 보이는 적합도끼리는 ${signed(row.gap)})` : ''}.`}>
                          {signed(row.gapEff)}
                        </b>
                      )}
                      {row.realism.low ? (
                        <Tag tone="warn" tip={`${row.realism.reasons.join(' / ')}. 등급은 고려까지로 제한했습니다.`}>
                          {REALISM_LABEL}
                        </Tag>
                      ) : (
                        <span className="ds-meta">주전 대비</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Short>

          <Short id="dash-surplus-short" title="정리 후보" side={surplus.ok && surplus.rows.length > 0 ? `${surplus.rows.length}명` : undefined} action={surplus.ok && surplus.rows.length > 0 ? { label: '까닭과 점수 보기', onClick: () => onJump('dash-surplus') } : undefined}>
            {!surplus.ok ? (
              <EmptyState compact reason="problem" title={surplus.message ?? '정리 후보를 가리지 못했습니다.'} />
            ) : surplus.rows.length === 0 ? (
              <EmptyState compact reason="done" title="지금 전술에서 정리를 권할 선수는 없습니다." />
            ) : (
              <ul className="ds-list plain">
                {surplus.rows.slice(0, SHORT_ROWS).map((row) => (
                  <li key={row.uid} className="ds-line">
                    <span className="ds-who">
                      <Name player={row} onOpen={onOpen} />
                      <span className="ds-meta">
                        {row.age !== null ? `${row.age}세, ` : ''}
                        {row.position}
                      </span>
                    </span>
                    <span className="ds-end">
                      <b className="ds-strong num">{formatPounds(row.wage) || NO_INFO}</b>
                      <span className="ds-meta">주급</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Short>
        </div>

        <div className="dash-col">
          <Short id="dash-standing" title="리그 순위" action={table && table.length > 0 ? { label: '경기와 순위표 모두 보기', onClick: () => onJump('dash-season') } : undefined}>
            {!table || table.length === 0 ? (
              <EmptyState compact reason="first" title={season?.tableMessage ?? `리그 순위 ${NO_INFO}`} />
            ) : (
              <table className="ds-table">
                <thead>
                  <tr>
                    <th scope="col" className="ds-rank">
                      <span className="ui-sr">순위</span>
                    </th>
                    <th scope="col">구단</th>
                    <th scope="col" className="ds-n">
                      경기
                    </th>
                    <th scope="col" className="ds-n">
                      승점
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {standingWindow(table, STANDING_ROWS).map((row) => (
                    <tr key={row.teamId} className={row.mine ? 'mine' : undefined} aria-current={row.mine ? 'true' : undefined}>
                      <td className="ds-rank num">{row.position}</td>
                      <th scope="row">{row.name || `이름 ${NO_INFO}`}</th>
                      <td className="ds-n num">{row.played}</td>
                      <td className="ds-n ds-strong num">{row.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Short>

          <Short
            id="dash-expiring"
            title="계약이 곧 끝나는 선수"
            side={expiring.length > 0 ? `${expiring.length}명` : undefined}
            action={contracts.known > 0 ? { label: '계약 모두 보기', onClick: () => onJump('dash-contracts') } : undefined}
          >
            {contracts.known === 0 ? (
              <EmptyState compact reason="first" title={`계약 만료일 ${NO_INFO}`} />
            ) : expiring.length === 0 ? (
              <EmptyState compact reason="done" title="12개월 안에 끝나는 계약이 없습니다." />
            ) : (
              <ul className="ds-list plain">
                {expiring.slice(0, SHORT_ROWS).map((row) => (
                  <li key={row.uid} className="ds-line">
                    <span className="ds-who">
                      <Name player={row} onOpen={onOpen} />
                      <span className="ds-meta">
                        {row.age !== null ? `${row.age}세, ` : ''}
                        {row.loan ? '임대 복귀' : row.position}
                      </span>
                    </span>
                    <span className="ds-end">
                      <b className="ds-strong num">{`${row.end.year}.${row.end.month}.${row.end.day}`}</b>
                      <span className="ds-meta num">{monthsLeft(row.daysLeft)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Short>
        </div>
      </div>
    </div>
  )
}
