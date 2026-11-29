import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { HIDDEN_HELP, hiddenBand, WON_RATE_TEXT } from '@shared/playerView'
import type { CellValue, ColumnInfo, PlayerRow } from '@shared/types'
import type { SaveAttributeId } from '@shared/world'
import { AttributeColumns } from '@/components/AttributeColumns'
import { ClubLogo } from '@/components/ClubLogo'
import { MetaLine } from '@/components/MetaLine'
import { PlayerFace } from '@/components/PlayerFace'
import { PositionMap } from '@/components/PositionMap'
import { usePanelFocus } from '@/components/drawer/usePanelFocus'
import { useProfile } from '@/components/drawer/useProfile'
import { EmptyState } from '@/components/ui/EmptyState'
import { HelpTip } from '@/components/ui/HelpTip'
import { Loading } from '@/components/ui/Loading'
import { UnknownTag } from '@/components/ui/Tag'
import { hasOpenLayer } from '@/lib/floating'
import { attrBand, attrText, attrTitle } from '@/lib/format'
import { termTip } from '@/lib/glossary'
import { metaOf, playerPanel, seedFromRow, type DrawerBasis, type PlayerSeed } from '@/lib/playerPanel'
import { buildDrawerView, HIDDEN_BAND_WORD, notableHidden, strengthsAndWeaknesses, type AttrPoint, type DrawerView, type Shown } from '@/lib/playerSummary'
import '@/styles/player.css'

/** 선수 한 명의 상세. 선수 비교에 담는 단추의 값(물결 4에서 선수 차례가 옮겨 가기 전의 옛 꼴) */
export interface DrawerCompare {
  included: boolean
  count: number
  full: boolean
  onToggle: () => void
  onOpen: () => void
}

export interface PlayerDrawerProps {
  /**
   * 선수 고유 번호. 번호로 세이브에서 정보를 찾는다(null이면 먼저 그릴 값만 보인다).
   * 옛 꼴(row)로 부르면서 넘기지 않으면 줄 번호(row.idx)를 쓴다(스쿼드 표에서는 선수 번호와 같다).
   */
  uid?: number | null
  /** 게임에 물은 답이 오기 전에 먼저 그릴 값(깜빡임 막기). 답 요청은 0.15초 늦추고 마지막 선수의 답만 쓴다 */
  seed?: PlayerSeed
  /** 큰 숫자 아래 기준 한 줄과 핵심 능력치(강점·약점, 굵은 이름). 없으면 그 줄들을 두지 않는다 */
  basis?: DrawerBasis
  /** 바뀌면 창을 닫지 않고 정보를 다시 받는다(세이브가 바뀌거나 3분마다 게임 값이 새로 올 때) */
  dataKey?: string
  onClose: () => void
  /** 아래 단추 줄에 더할 단추 */
  actions?: ReactNode
  /** 열릴 때 창으로 초점을 옮길까(찾기 창과 목록에서 열 때). 표에서 열 때는 표가 초점을 쥐고 있어야 한다 */
  focusOnOpen?: boolean

  // 물결 3 동안의 옛 꼴(스쿼드, 영입 후보, 대시보드가 아직 쓴다). 물결 4에서 모두 옮긴 뒤 지운다
  columns?: ColumnInfo[]
  row?: PlayerRow
  /** 선수 비교에 담는 단추를 보여 줄 때만 넘긴다 */
  compare?: DrawerCompare
  /** 그 밖에 이 선수로 할 수 있는 일(단추) */
  action?: ReactNode
}

/** 모르는 값은 낱말 셋(정보 없음, 없음)으로, 값이 있으면 글로 */
function ShownValue(props: { shown: Shown; className?: string }) {
  const { shown, className } = props
  if (shown.kind === 'unknown') return <UnknownTag kind="unknown" />
  if (shown.kind === 'none') return <UnknownTag kind="none" />
  return <span className={className}>{shown.text}</span>
}

/**
 * 선수 정보 창. 순서는 얼굴·이름 → 큰 숫자(현재·잠재) → 기준 한 줄 → 강점·약점 → 몸값·주급·계약 만료 → 능력치 → 나머지 기본 정보 → 포지션 그림 → 숨은 능력치 → 단추 줄이다(C-02).
 * 먼저 그릴 값(seed)으로 큰 숫자와 능력치를 바로 그리고, 게임에 물은 답이 오면 그 값으로 바꾼다.
 */
export function PlayerDrawer(props: PlayerDrawerProps) {
  const { onClose, basis, dataKey, actions, compare, action, columns, row, focusOnOpen = false } = props
  const seed = useMemo<PlayerSeed | undefined>(() => props.seed ?? (row ? (columns ? seedFromRow(row, columns) : { name: row.name }) : undefined), [props.seed, row, columns])
  const uid = props.uid === undefined ? (row ? row.idx : null) : props.uid

  const profile = useProfile(uid, dataKey, seed?.name)
  const view = useMemo(() => buildDrawerView(seed, profile), [seed, profile])
  const waiting = profile === undefined
  const root = useRef<HTMLElement>(null)
  usePanelFocus(root, focusOnOpen, uid)
  // 다른 선수로 넘어가면 창 안을 맨 위로 되돌린다(앞 선수의 중간쯤에서 시작하지 않게)
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    body.current?.scrollTo({ top: 0 })
  }, [uid])

  // 이번 실행에서 본 선수로 적는다(찾기 창이 치기 전에 보여 준다)
  const meta = metaOf({ position: view.position, age: view.age, club: view.club })
  useEffect(() => {
    if (uid !== null && view.name) playerPanel.seen({ uid, name: view.name, meta })
  }, [uid, view.name, meta])

  const headline = [
    view.position,
    view.age !== null && `${view.age}세`,
    view.club && (
      <span key="club" className="with-logo">
        <ClubLogo uid={view.clubUid} size={18} />
        {view.club}
        {view.loanedTo ? ` (임대 중: ${view.loanedTo})` : ''}
      </span>
    )
  ]
  const nothing = profile === null && view.ca === null && view.attributes.length === 0 && view.cost.length === 0
  // 번호만 받고 이름을 아직 모를 때(답이 오기 전)에도 빈 제목을 두지 않는다
  const title = view.name || '선수 정보'

  return (
    <aside
      ref={root}
      className="drawer player-drawer"
      aria-label={`${title} 상세`}
      tabIndex={-1}
      data-uid={uid ?? undefined}
      // Esc: 창 안에 초점이 있을 때만 듣는다. 찾기 창이나 풍선, 펼침 목록이 떠 있으면 그것이 먼저 닫혀야 하므로 아무것도 하지 않는다
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || hasOpenLayer()) return
        event.preventDefault()
        onClose()
      }}
    >
      <div className="drawer-head">
        <PlayerFace uid={uid} name={view.name} size={56} />
        <div className="pl-headtext">
          <h2>{title}</h2>
          <p className="muted">
            <MetaLine items={headline} />
          </p>
        </div>
        <button type="button" className="btn ghost icon" onClick={onClose} aria-label="상세 닫기" data-tip="닫기">
          <X size={18} />
        </button>
      </div>

      <div ref={body} className="drawer-body pl-body">
        <div className="pl-top">
          <section className="pl-ability" aria-label="능력">
            <Score label="현재 능력" value={view.ca} pending={waiting} help />
            <Score label="잠재 능력" value={view.pa} pending={waiting} pot />
          </section>
          {basis && <BasisLine basis={basis} />}
          <StrengthLines view={view} basis={basis} />
        </div>

        {/* 먼저 그릴 값으로 큰 숫자를 이미 그렸으면 '읽는 중' 글을 두지 않는다: 답이 조금만 늦어도(또는 줄을 빠르게 넘겨 기다림이 이어져도) 글이 떴다가 아래 칸을 한 줄 밀었다 되돌린다 */}
        <Loading busy={waiting && view.ca === null} what="선수 정보" />
        {nothing && <EmptyState reason="problem" compact title="선수 정보를 읽지 못했습니다" body="적용한 세이브에서 이 선수를 찾지 못했습니다." />}

        {view.cost.length > 0 && <Cost view={view} />}

        {view.attributes.length > 0 && (
          <section aria-label="능력치">
            <h3 className="pl-h">능력치</h3>
            <AttributeColumns mode="view" attributes={view.attributes} rangeOf={(id) => (view.cells[id]?.range ? view.cells[id] : undefined)} emphasis={basis ? { core: basis.core, support: basis.support } : undefined} />
            <p className="pl-legend">
              {(['a1', 'a2', 'a3', 'a4'] as const).map((band, i) => (
                <span key={band}>
                  <span className={`attr-chip ${band}`}>{['1~5', '6~10', '11~15', '16~20'][i]}</span> {['약함', '보통', '좋음', '뛰어남'][i]}
                </span>
              ))}
              {basis && (
                <span className="pl-legend-core" data-tip={termTip('coreAttr')}>
                  <b className="attr-core">굵은 이름</b>은 이 역할의 핵심 능력치
                </span>
              )}
            </p>
          </section>
        )}

        {view.info.length > 0 && (
          <section aria-label="기본 정보">
            <dl className="pl-info">
              {view.info.map((each) => (
                <div key={each.id}>
                  <dt>{each.label}</dt>
                  <dd>
                    {each.id === 'club' && each.shown.kind === 'text' ? (
                      <span className="with-logo">
                        <ClubLogo uid={view.clubUid} size={18} />
                        {each.shown.text}
                      </span>
                    ) : (
                      <ShownValue shown={each.shown} />
                    )}
                  </dd>
                </div>
              ))}
              {/* 칸이 홀수면 빈 칸을 덩어리 색으로 채워 줄 색이 비치지 않게 한다 */}
              {view.info.length % 2 === 1 && <div className="pl-info-pad" aria-hidden="true" />}
            </dl>
          </section>
        )}

        {view.positions && (
          <section aria-label="포지션">
            <h3 className="pl-h">포지션별 소화 능력</h3>
            <PositionMap ratings={view.positions} />
          </section>
        )}

        {view.hidden && (
          <section aria-label="숨은 능력치">
            <h3 className="pl-h">숨은 능력치</h3>
            <p className="pl-note first">게임 화면에는 나오지 않지만 선수의 활약과 부상에 영향을 주는 값입니다.</p>
            <ul className="pl-hidden">
              {view.hidden.map((each) => {
                const help = HIDDEN_HELP[each.id as SaveAttributeId]
                const band = hiddenBand(each.value, help?.higherIsBetter ?? true)
                return (
                  <li key={each.id}>
                    <div>
                      <b>{each.label}</b>
                      {help && <span className="faint">{help.help}</span>}
                    </div>
                    <span className="pl-hidden-val">
                      <span className={`attr-chip ${band}`}>{each.value}</span>
                      <span className="pl-hidden-word">{HIDDEN_BAND_WORD[band]}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {view.attributes.some((each) => view.cells[each.id]?.range) && <p className="pl-note">점선 밑줄이 있는 값은 스카우트 정보가 부족해 범위로 나온 능력치입니다.</p>}
      </div>

      {(compare || action || actions) && (
        <div className="pl-foot">
          {compare && (
            <>
              {!compare.included && compare.full ? (
                <span data-tip="비교는 세 명까지 담을 수 있습니다">
                  <button type="button" className="btn" disabled>
                    비교에 담기
                  </button>
                </span>
              ) : (
                <button type="button" className="btn" onClick={compare.onToggle}>
                  {compare.included ? '비교에서 빼기' : '비교에 담기'}
                </button>
              )}
              {compare.count > 0 && (
                <button type="button" className="btn ghost" onClick={compare.onOpen}>
                  비교 보기 ({compare.count}명)
                </button>
              )}
            </>
          )}
          {action}
          {actions}
        </div>
      )}
    </aside>
  )
}

/** 전광판 숫자 한 칸: 현재 능력은 분필색, 잠재 능력은 노랑. 두 값 모두 최대 200이라는 설명은 물음표 풍선에 둔다 */
function Score(props: { label: string; value: number | null; pending: boolean; pot?: boolean; help?: boolean }) {
  const { label, value, pending, pot, help } = props
  return (
    <div className={pot ? 'pl-score pot' : 'pl-score'}>
      <span className="pl-score-label">
        {label}
        {help && <HelpTip text={termTip('ability')} label="현재 능력과 잠재 능력 풀이" />}
      </span>
      {value === null ? (
        pending ? (
          // 게임에 물은 답을 기다리는 중이라 값을 모르는 것이 아니다: 숫자 자리를 비워 두어 답이 와도 창이 움직이지 않게 한다
          <b className="pl-score-num" aria-hidden="true">
            &nbsp;
          </b>
        ) : (
          <UnknownTag kind="unknown" />
        )
      ) : (
        <>
          <b className="pl-score-num">{value}</b>
          <span className="pl-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, (value / 200) * 100)}%` }} />
          </span>
        </>
      )}
    </div>
  )
}

/** 큰 숫자 아래 기준 한 줄: 선수 정보 창에서 '무엇을 기준으로 보는지'를 말하는 단 하나의 자리다. 색 없이 적고 풍선에 크기를 가늠할 말을 둔다 */
function BasisLine(props: { basis: DrawerBasis }) {
  const { basis } = props
  return (
    <p className="pl-basis" data-tip={basis.tip}>
      <span>{basis.line}</span>
      {basis.tip && <HelpTip text={basis.tip} label="기준 풀이" />}
    </p>
  )
}

/** 강점 셋, 약점 셋(기준 역할의 핵심 능력치 가운데)과, 눈에 띄는 숨은 능력치('나쁨', '매우 좋음')가 있으면 한 줄 */
function StrengthLines(props: { view: DrawerView; basis?: DrawerBasis }) {
  const { view, basis } = props
  // 강점·약점은 기준 역할의 핵심 능력치가 있을 때만이고, 숨은 능력치 한 줄은 기준과 상관없이 눈에 띄는 것이 있으면 둔다
  const { strengths, weaknesses } = useMemo(() => (basis ? strengthsAndWeaknesses(view.cells, basis.core) : { strengths: [], weaknesses: [] }), [view.cells, basis])
  const hasCore = basis !== undefined && basis.core.some((id) => view.cells[id]?.num !== undefined && view.cells[id]?.num !== null)
  const notable = useMemo(() => (view.hidden ? notableHidden(view.hidden) : []), [view.hidden])
  if (!hasCore && notable.length === 0) return null
  return (
    <dl className="pl-sw" aria-label={hasCore ? '강점과 약점' : '숨은 능력치'}>
      {hasCore && (
        <>
          <PointRow label="강점" points={strengths} none="뚜렷한 강점 없음" cells={view.cells} />
          <PointRow label="약점" points={weaknesses} none="뚜렷한 약점 없음" cells={view.cells} />
        </>
      )}
      {notable.length > 0 && (
        <div>
          <dt>숨은 능력치</dt>
          <dd>
            {notable.map((each) => (
              <span className="pl-sw-item" key={each.label}>
                {each.label} <span className={`attr-chip ${each.word === HIDDEN_BAND_WORD.a1 ? 'a1' : 'a4'}`}>{each.value}</span> {each.word}
              </span>
            ))}
          </dd>
        </div>
      )}
    </dl>
  )
}

function PointRow(props: { label: string; points: AttrPoint[]; none: string; cells: Record<string, CellValue> }) {
  const { label, points, none, cells } = props
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {points.length === 0 ? (
          <span className="pl-sw-none">{none}</span>
        ) : (
          points.map((point) => (
            <span className="pl-sw-item" key={point.id}>
              {point.label}{' '}
              <span className={`attr-chip ${attrBand(point.value)}${point.ranged ? ' ranged' : ''}`} data-tip={attrTitle(point.label, cells[point.id])}>
                {attrText(cells[point.id])}
              </span>
            </span>
          ))
        )}
      </dd>
    </div>
  )
}

/** 몸값·주급·계약 만료 세 칸과 출처 한 줄. 금액은 게임이 쓰는 꼴 그대로 줄바꿈 없이 붙인다(.money) */
function Cost(props: { view: DrawerView }) {
  const { view } = props
  const showsMoney = view.moneyFrom !== null && view.cost.some((cell) => cell.id !== 'contractEnd' && cell.shown.kind === 'text')
  return (
    <section aria-label="몸값과 계약">
      <dl className="pl-info pl-three">
        {view.cost.map((cell) => (
          <div key={cell.id}>
            <dt>{cell.label}</dt>
            <dd>
              <ShownValue shown={cell.shown} className={cell.id === 'contractEnd' ? 'num' : 'money'} />
            </dd>
          </div>
        ))}
      </dl>
      {view.sourceNote && <p className="pl-note">{view.sourceNote}</p>}
      {showsMoney && <p className="pl-note">{view.moneyFrom === 'game' ? '몸값과 주급은 게임이 보여 주는 금액입니다.' : `몸값과 주급은 세이브에 적힌 기준 금액(파운드)을 원화로 바꿔(${WON_RATE_TEXT}) 보여 줍니다.`}</p>}
    </section>
  )
}
