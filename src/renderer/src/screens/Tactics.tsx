import { ArrowLeft } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { LinkStatus } from '@shared/game'
import { profileKeyAttributes } from '@shared/keyAttributes'
import type { Phase } from '@shared/slotProfile'
import { analyseTactic, type SlotAnalysis } from '@shared/tactic'
import type { Settings, SquadResult } from '@shared/types'
import type { CandidateResult, CandidateRow, PlayerMarket } from '@shared/world'
import { api } from '@/api'
import { ClubLogo } from '@/components/ClubLogo'
import { MetaLine } from '@/components/MetaLine'
import { PageHead } from '@/components/shell/PageHead'
import { SlotPanel } from '@/components/SlotPanel'
import { TacticEditor } from '@/components/TacticEditor'
import { TacticRecommend } from '@/components/TacticRecommend'
import { TacticSetBar } from '@/components/TacticSetBar'
import { TacticPanel } from '@/components/TacticPanel'
import { FormationSelect, NeedLegend, TacticsBoard } from '@/components/TacticsBoard'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading, useDelayedFlag } from '@/components/ui/Loading'
import { Segmented } from '@/components/ui/Segmented'
import { Tag } from '@/components/ui/Tag'
import { termTip } from '@/lib/glossary'
import { useLinkView } from '@/lib/linkState'
import { readPref, writePref } from '@/lib/localPref'
import { playerPanel, usePanel, type DrawerBasis } from '@/lib/playerPanel'
import { targetBasis } from '@/lib/playerSummary'
import { slotStore, useSlotChoice } from '@/lib/slotStore'
import { useTacticActions } from '@/lib/tacticActions'
import { useEditorSession } from '@/lib/tacticDraftStore'
import { BOARD_CANDIDATES, shownSlot, slotCandidateQuery } from '@/lib/tacticsBoard'
import { BOARD_VIEW_OPTIONS, boardViewOf, roleOptions, shareText, splitKeys, tacticContextOf, type BoardView } from '@/lib/tacticView'
import '@/styles/tactics.css'

/** 경기장이 보여 주는 국면을 이 PC에 기억하는 열쇠 */
const VIEW_PREF = 'fmb.tactics.view'

/** 옆 패널이 보여 주는 것: 고른 자리, 또는 전술 전체 분석(줄별 평균과 보강이 급한 자리 순서) */
type SideView = 'slot' | 'analysis'

/** 받은 내 선수 표와 그것을 청할 때의 주 전술(전술이 바뀐 뒤 새 표가 오기 전인지 안다) */
interface Loaded {
  signature: string
  result: SquadResult
}

/**
 * 받은 후보와 그것을 물은 자리의 열쇠. 자리가 바뀌면 앞 자리의 후보를 새 머리 아래에 보이지 않고,
 * 같은 자리에서 자료만 다시 올 때(게임이 3분마다 값을 다시 보낸다)는 새 답이 올 때까지 앞의 후보를 그대로 둔다(목록이 깜빡이지 않게).
 */
interface Fetched {
  slotKey: string
  result: CandidateResult
}

/**
 * 전술판: 주 전술 모양의 경기장에서 자리를 누르면 그 자리의 내 선수와 영입 후보가 옆에 함께 나온다.
 * 스쿼드의 전술 분석(shared/tactic.ts)과 영입 후보의 추천 계산을 그대로 쓴다. 고른 자리는 영입 후보 화면과 함께 쓰는 저장소(slotStore)에 둔다:
 * 여기서 고른 자리가 영입 후보의 보강할 자리로 이어지고, 영입 후보에서 바꾼 자리가 여기에도 걸린다.
 * FM26 역할을 쓰면 국면(공 소유 시, 공 미소유 시)을 골라 그 국면의 자리와 역할을 보고, 자리마다 두 국면의 역할을 따로 고른다.
 * 숫자(적합도, 보강 필요도)는 두 국면을 함께 본 값이라 어느 국면을 보든 같다.
 */
export function Tactics(props: {
  /** 자료가 바뀌면 달라지는 글자(다시 읽을 때를 안다) */
  dataKey: string
  link: LinkStatus
  settings: Settings
  onSettings: (patch: Partial<Settings>) => void
  /** 연결 화면을 연다(빈 화면의 단추) */
  onConnect: () => void
  /** 고른 자리의 영입 후보를 영입 후보 화면에서 모두 본다 */
  onFindTargets: (slot: { index: number }) => void
}) {
  const { dataKey, link, settings, onSettings, onConnect, onFindTargets } = props
  const savePath = link.data.save?.path ?? null
  /** 주 전술과 쓰는 역할 목록. 본체(기준 분포, 대시보드)가 쓰는 것과 같은 전술이다 */
  const ctx = useMemo(() => tacticContextOf(settings, savePath), [settings, savePath])
  const actions = useTacticActions(settings, ctx, onSettings)
  const [view, setView] = useState<BoardView>(() => readPref(VIEW_PREF, boardViewOf, 'ip'))
  /** 전술 편집 화면의 초안(편집 중이 아니면 null). 화면 밖 저장소가 쥐어서 다른 화면에 갔다 와도 남는다 */
  const session = useEditorSession()
  const editing = session !== null && !ctx.legacy
  const [recommendOpen, setRecommendOpen] = useState(false)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [fetched, setFetched] = useState<Fetched | null>(null)
  const [loading, setLoading] = useState(false)
  const [side, setSide] = useState<SideView>('slot')
  /** 게임에서 받은 몸값·주급(선수 번호별) */
  const [market, setMarket] = useState<Map<number, PlayerMarket>>(new Map())
  const asked = useRef(new Set<number>())
  const choice = useSlotChoice()
  const request = usePanel('tactics')
  const openUid = request?.uid ?? null
  const linkView = useLinkView(link)
  const connectLabel = linkView.kind === 'noTeam' ? '내 팀 확인' : '세이브 고르기'

  // 내 선수 표는 주 전술의 비교 기준(자리마다의 기준 분포)을 함께 싣고 온다. 그래서 자료가 바뀔 때뿐 아니라 주 전술이 바뀔 때도 다시 청한다
  const { signature } = ctx
  useEffect(() => {
    let alive = true
    void api.worldSquad().then((result) => {
      if (alive) setLoaded({ signature, result })
    })
    return () => {
      alive = false
    }
  }, [dataKey, signature])
  const snapshot = loaded?.result ?? null
  /** 전술을 바꾼 뒤 새 비교 기준을 아직 받지 못했다(그 사이 숫자는 대신하는 기준으로 계산된다) */
  const pending = loaded !== null && loaded.signature !== signature

  const analysis = useMemo(
    () =>
      snapshot?.ok
        ? analyseTactic({
            rows: snapshot.rows,
            columns: snapshot.columns,
            today: snapshot.today,
            tactic: ctx.tactic,
            catalog: ctx.catalog,
            roleWeights: settings.roleWeights,
            norms: snapshot.roleNorms
          })
        : null,
    [snapshot, ctx.tactic, ctx.catalog, settings.roleWeights]
  )
  const shown = useMemo(() => (analysis ? shownSlot(analysis, choice) : null), [analysis, choice])
  const shownIndex = shown?.slot.index ?? -1
  const busy = useDelayedFlag(pending || actions.saving)

  // 고른 자리의 영입 후보(즉시 전력, 추천 순)를 메인 프로세스에 묻는다. 역할 가중치나 자료가 바뀌면 다시 묻는다
  const query = useMemo(() => (shown ? slotCandidateQuery(shown, ctx.tactic, settings) : null), [shown, ctx.tactic, settings])
  const slotKey = query ? JSON.stringify(query) : ''
  useEffect(() => {
    if (!query) return
    let alive = true
    setLoading(true)
    void api.worldCandidates(query).then((result) => {
      if (!alive) return
      setFetched({ slotKey, result })
      setLoading(false)
    })
    return () => {
      alive = false
    }
    // query는 slotKey가 같으면 같은 물음이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotKey, dataKey, settings.roleWeights])
  const candidates = fetched && fetched.slotKey === slotKey ? fetched.result : null

  // 게임이 바뀌면(다시 켬, 다른 세이브) 받아 둔 몸값·주급을 버린다
  const marketKey = `${link.game.connected}|${link.game.pluginVersion}|${link.game.loaded}|${link.game.team}|${link.data.save?.path ?? ''}`
  useEffect(() => {
    asked.current = new Set()
    setMarket(new Map())
  }, [marketKey])

  // 보이는 후보의 몸값·주급을 게임에 묻는다(여자 선수를 걸러 낼 수 있게 몇 명 더 묻는다)
  useEffect(() => {
    if (!candidates?.ok) return
    let alive = true
    const wanted = candidates.rows
      .slice(0, BOARD_CANDIDATES * 2)
      .map((row) => row.uid)
      .filter((uid) => !asked.current.has(uid))
    if (wanted.length === 0) return
    void api.worldMarket(wanted).then((answer) => {
      if (!alive) return
      if (answer.players.length > 0) {
        setMarket((before) => {
          const next = new Map(before)
          for (const player of answer.players) next.set(player.uid, player)
          return next
        })
      }
      if (answer.ok) for (const uid of wanted) asked.current.add(uid)
    })
    return () => {
      alive = false
    }
  }, [candidates, marketKey])

  const selectSlot = (index: number): void => {
    slotStore.set({ kind: 'slot', ref: { scope: ctx.slotScope, index } })
    setSide('slot')
  }
  const changeView = (next: BoardView): void => {
    setView(next)
    writePref(VIEW_PREF, next)
  }

  /** 그 자리(두 국면의 역할을 함께 본 프로파일)의 핵심·도움 능력치(선수 정보 창이 굵게 보인다) */
  const keysOf = (slot: SlotAnalysis): { core: string[]; support: string[] } => splitKeys(profileKeyAttributes(ctx.catalog, slot.profile, settings.roleWeights))
  /** 기준 한 줄에 적는 이름: 옛 14역할은 역할 이름, FM26 역할은 자리 이름(두 국면의 역할을 함께 본 값이라 역할 하나로 부를 수 없다) */
  const basisName = (slot: SlotAnalysis): string => (ctx.legacy ? slot.roleLabel : `${slot.label} 자리`)
  /** 고른 자리에서 고를 수 있는 역할(국면마다). 옛 14역할은 두 국면이 같아 하나다 */
  const roles = useMemo(
    () => (shown ? { ip: roleOptions(ctx.catalog, ctx.tactic, shown.slot.index, 'ip'), oop: ctx.legacy ? null : roleOptions(ctx.catalog, ctx.tactic, shown.slot.index, 'oop') } : null),
    [shown, ctx]
  )
  const moved = shown && shown.slot.oopPosition !== shown.slot.position ? `공 미소유 시에는 ${shown.oopPositionLabel} 자리` : null
  const share = shareText(ctx.tactic)

  // 목록의 선수 누르기: 열려 있는 선수를 다시 누르면 닫고, 다른 선수면 그 선수로 바꾼다
  const pickMine = (idx: number): void => {
    if (openUid === idx) {
      playerPanel.close('tactics')
      return
    }
    const option = shown?.options.find((each) => each.idx === idx)
    let basis: DrawerBasis | undefined
    if (shown && option) {
      basis = { line: `${basisName(shown)} 기준: 적합도 ${Math.round(option.score)}${option.uncertain ? '(추정)' : ''}`, tip: termTip('fit'), ...keysOf(shown) }
    }
    playerPanel.open('tactics', { uid: idx, basis, from: 'list', canCompare: true })
  }
  const pickCandidate = (row: CandidateRow): void => {
    if (openUid === row.uid) {
      playerPanel.close('tactics')
      return
    }
    if (!shown) return
    const basis = targetBasis({
      roleLabel: basisName(shown),
      categories: row.categories,
      gapEff: row.gapEff,
      starterName: candidates?.ok ? (candidates.bench.starter?.name ?? null) : null,
      spread: candidates?.ok ? (candidates.norm?.sigma ?? null) : null,
      ...keysOf(shown)
    })
    playerPanel.open('tactics', { uid: row.uid, basis, from: 'list', canEdit: true })
  }

  const { data } = link
  const head = (
    <PageHead>
      <h1>전술판</h1>
      <span className="page-sub head-sub">
        {data.save && <ClubLogo uid={snapshot?.ok ? snapshot.clubUid : undefined} size={18} />}
        {data.save && <MetaLine items={[data.club || data.save.name, data.source === 'game' ? '게임의 지금 값' : '세이브에 저장된 값']} />}
      </span>
      {analysis && !editing && <FormationSelect value={ctx.tactic.preset} onChange={actions.setPreset} disabled={actions.saving} />}
      {analysis && !editing && !ctx.legacy && <Segmented label="경기장에 보일 국면" options={BOARD_VIEW_OPTIONS} value={view} onChange={changeView} />}
      <div className="spacer" />
      {analysis && !editing && <NeedLegend />}
    </PageHead>
  )

  if (snapshot && !snapshot.ok) {
    return (
      <>
        {head}
        <div className="page-body">
          <EmptyState reason="first" title="아직 보여 줄 전술판이 없습니다" body={snapshot.message} action={{ label: connectLabel, onClick: onConnect, primary: true }} />
        </div>
      </>
    )
  }

  // 전술 편집 중이면 전술판 자리에 편집 화면을 그린다(초안은 저장하거나 버릴 때까지 남는다)
  if (editing && session && snapshot?.ok) {
    return (
      <>
        {head}
        <TacticEditor session={session} settings={settings} ctx={ctx} snapshot={snapshot} link={link} actions={actions} />
      </>
    )
  }

  return (
    <>
      {head}
      {/* 추천 창은 열 때만 그린다(열면 그때 본체에 추천을 청한다) */}
      {!ctx.legacy && recommendOpen && <TacticRecommend open ctx={ctx} savePath={savePath ?? ''} onClose={() => setRecommendOpen(false)} />}
      <div className="tactics-screen">
        {!snapshot && (
          <div className="table-empty">
            <Loading busy what="전술판" />
          </div>
        )}
        {snapshot?.ok && !analysis && (
          <div className="table-empty">
            <EmptyState
              reason="problem"
              title="이 기록으로는 전술판을 만들 수 없습니다"
              body="포지션과 능력치 열이 있어야 합니다. 세이브에서 읽은 기록을 골라 보세요."
              action={{ label: connectLabel, onClick: onConnect }}
            />
          </div>
        )}
        {analysis && (
          <>
            <div className="tb" aria-busy={pending || actions.saving}>
              {!ctx.legacy && <TacticSetBar ctx={ctx} savePath={savePath ?? ''} actions={actions} onRecommend={() => setRecommendOpen(true)} />}
              {!ctx.legacy && (
                <p className="tb-caption">
                  <span data-tip="적합도를 낼 때 자리마다 두 국면의 역할을 이 비중으로 섞습니다.">{share.text}</span>
                  {share.assumed && <Tag tip="전술에 비중을 정하지 않아 기본값을 씁니다. 근거가 있는 값이 아니라 어림한 값입니다.">기본, 추정</Tag>}
                  {busy && (
                    <span className="tb-busy" role="status">
                      계산 중…
                    </span>
                  )}
                </p>
              )}
              <TacticsBoard analysis={analysis} view={ctx.legacy ? 'ip' : view} legacy={ctx.legacy} selected={side === 'slot' ? shownIndex : null} onSelect={selectSlot} />
              {actions.error && (
                <p className="chat-caution" role="alert">
                  {actions.error}
                </p>
              )}
            </div>
            <aside className="tactics-aside">
              {side === 'slot' && shown && roles && (
                <SlotPanel
                  key={`${ctx.tactic.id}:${shown.slot.index}`}
                  slot={shown}
                  candidates={candidates}
                  loading={loading}
                  market={market}
                  roles={roles}
                  moved={moved}
                  saving={actions.saving}
                  onRole={(phase: Phase, roleId: string) => actions.setRole(shown.slot.index, phase, roleId)}
                  onPickMine={pickMine}
                  onPickCandidate={pickCandidate}
                  onFindTargets={() => onFindTargets({ index: shown.slot.index })}
                  onShowAnalysis={() => setSide('analysis')}
                />
              )}
              {side === 'analysis' && (
                <div className="tactics-analysis">
                  <button type="button" className="btn tactics-return" onClick={() => setSide('slot')}>
                    <ArrowLeft size={16} aria-hidden="true" />
                    고른 자리로 돌아가기
                  </button>
                  <TacticPanel
                    analysis={analysis}
                    focusedSlot={null}
                    onFocusSlot={(index) => {
                      if (index !== null) selectSlot(index)
                    }}
                    onPick={pickMine}
                  />
                </div>
              )}
            </aside>
          </>
        )}
      </div>
    </>
  )
}
