import { ArrowLeft } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FORMATION_BY_ID, FORMATIONS } from '@shared/depth'
import type { LinkStatus } from '@shared/game'
import { keyAttributesOf } from '@shared/keyAttributes'
import { analyseTactic, type SlotAnalysis } from '@shared/tactic'
import type { Settings, SquadResult } from '@shared/types'
import type { CandidateResult, CandidateRow, PlayerMarket } from '@shared/world'
import { api } from '@/api'
import { ClubLogo } from '@/components/ClubLogo'
import { MetaLine } from '@/components/MetaLine'
import { PageHead } from '@/components/shell/PageHead'
import { SlotPanel } from '@/components/SlotPanel'
import { TacticPanel } from '@/components/TacticPanel'
import { FormationSelect, NeedLegend, TacticsBoard } from '@/components/TacticsBoard'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { termTip } from '@/lib/glossary'
import { useLinkView } from '@/lib/linkState'
import { playerPanel, usePanel, type DrawerBasis } from '@/lib/playerPanel'
import { targetBasis } from '@/lib/playerSummary'
import { slotStore, useSlotChoice } from '@/lib/slotStore'
import { BOARD_CANDIDATES, shownSlot, slotCandidateQuery } from '@/lib/tacticsBoard'
import '@/styles/tactics.css'

/** 옆 패널이 보여 주는 것: 고른 자리, 또는 전술 전체 분석(줄별 평균과 보강이 급한 자리 순서) */
type SideView = 'slot' | 'analysis'

/**
 * 받은 후보와 그것을 물은 자리의 열쇠. 자리가 바뀌면 앞 자리의 후보를 새 머리 아래에 보이지 않고,
 * 같은 자리에서 자료만 다시 올 때(게임이 3분마다 값을 다시 보낸다)는 새 답이 올 때까지 앞의 후보를 그대로 둔다(목록이 깜빡이지 않게).
 */
interface Fetched {
  slotKey: string
  result: CandidateResult
}

/**
 * 전술판: 포메이션 모양의 경기장에서 자리를 누르면 그 자리의 내 선수와 영입 후보가 옆에 함께 나온다.
 * 스쿼드의 전술 분석(shared/tactic.ts)과 영입 후보의 추천 계산을 그대로 쓴다. 고른 자리는 영입 후보 화면과 함께 쓰는 저장소(slotStore)에 둔다:
 * 여기서 고른 자리가 영입 후보의 보강할 자리로 이어지고, 영입 후보에서 바꾼 자리가 여기에도 걸린다.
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
  onFindTargets: (slot: { formation: string; index: number }) => void
}) {
  const { dataKey, link, settings, onSettings, onConnect, onFindTargets } = props
  const [snapshot, setSnapshot] = useState<SquadResult | null>(null)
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

  useEffect(() => {
    let alive = true
    void api.worldSquad().then((loaded) => {
      if (alive) setSnapshot(loaded)
    })
    return () => {
      alive = false
    }
  }, [dataKey])

  const formation = FORMATION_BY_ID[settings.formation] ?? FORMATIONS[0]
  const analysis = useMemo(
    () =>
      snapshot?.ok
        ? analyseTactic({
            rows: snapshot.rows,
            columns: snapshot.columns,
            today: snapshot.today,
            formation: formation.id,
            slotRoles: settings.slotRoles,
            roleWeights: settings.roleWeights,
            norms: snapshot.roleNorms
          })
        : null,
    [snapshot, formation.id, settings.slotRoles, settings.roleWeights]
  )
  const shown = useMemo(() => (analysis ? shownSlot(analysis, choice, formation.id) : null), [analysis, choice, formation.id])
  const shownIndex = shown?.slot.index ?? -1

  // 고른 자리의 영입 후보(즉시 전력, 추천 순)를 메인 프로세스에 묻는다. 역할 가중치나 자료가 바뀌면 다시 묻는다
  const query = useMemo(() => (shown ? slotCandidateQuery(shown, settings) : null), [shown, settings])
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
    slotStore.set({ kind: 'slot', ref: { formation: formation.id, index } })
    setSide('slot')
  }
  const setRole = (target: SlotAnalysis, roleId: string): void =>
    onSettings({ slotRoles: { ...settings.slotRoles, [`${formation.id}:${target.slot.index}`]: roleId } })

  /** 그 자리 역할의 핵심·도움 능력치(선수 정보 창이 굵게 보인다) */
  const keysOf = (slot: SlotAnalysis): { core: string[]; support: string[] } => {
    const keys = keyAttributesOf(slot.slot.roleId, settings.roleWeights)
    return { core: keys.filter((key) => key.core).map((key) => key.id), support: keys.filter((key) => !key.core).map((key) => key.id) }
  }

  // 목록의 선수 누르기: 열려 있는 선수를 다시 누르면 닫고, 다른 선수면 그 선수로 바꾼다
  const pickMine = (idx: number): void => {
    if (openUid === idx) {
      playerPanel.close('tactics')
      return
    }
    const option = shown?.options.find((each) => each.idx === idx)
    let basis: DrawerBasis | undefined
    if (shown && option) {
      basis = { line: `${shown.roleLabel} 기준: 적합도 ${Math.round(option.score)}${option.uncertain ? '(추정)' : ''}`, tip: termTip('fit'), ...keysOf(shown) }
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
      roleLabel: shown.roleLabel,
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
      {analysis && <FormationSelect value={formation.id} onChange={onSettings} />}
      <div className="spacer" />
      {analysis && <NeedLegend />}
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

  return (
    <>
      {head}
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
            <TacticsBoard analysis={analysis} selected={side === 'slot' ? shownIndex : null} onSelect={selectSlot} />
            <aside className="tactics-aside">
              {side === 'slot' && shown && (
                <SlotPanel
                  key={`${formation.id}:${shown.slot.index}`}
                  slot={shown}
                  candidates={candidates}
                  loading={loading}
                  market={market}
                  onRole={setRole}
                  onPickMine={pickMine}
                  onPickCandidate={pickCandidate}
                  onFindTargets={() => onFindTargets({ formation: formation.id, index: shown.slot.index })}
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
