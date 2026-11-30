import { Search } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { bestRolesOf, type BestRole } from '@shared/depth'
import { groupKeyAttributes, playsInGroup, POSITION_GROUPS, type PositionGroup } from '@shared/keyAttributes'
import type { RoleCatalog } from '@shared/roleCatalog'
import type { LinkStatus } from '@shared/game'
import { buildInsights } from '@shared/insights'
import { withJosa } from '@shared/korean'
import { foldName, matchName, nameIndexFor, parseNameQuery } from '@shared/nameSearch'
import { rangeText } from '@shared/numberFormat'
import { analyseTactic } from '@shared/tactic'
import type { ColumnInfo, PlayerRow, Settings, SquadResult } from '@shared/types'
import { api } from '@/api'
import { ClubLogo } from '@/components/ClubLogo'
import { compareActions } from '@/components/CompareActions'
import { RangeSample } from '@/components/ContextLine'
import { MetaLine } from '@/components/MetaLine'
import { DepthChart } from '@/components/DepthChart'
import { DrawerDock } from '@/components/drawer/DrawerDock'
import { PlayerTable, sortRows } from '@/components/PlayerTable'
import { PageHead } from '@/components/shell/PageHead'
import { SlotPicker, AUTO_SLOT, MANUAL_SLOT } from '@/components/SlotPicker'
import { SquadList, SquadSummaryTiles } from '@/components/SquadList'
import { SquadInsights } from '@/components/SquadInsights'
import { ScoreCell } from '@/components/table/ScoreCell'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { Segmented } from '@/components/ui/Segmented'
import { termTip } from '@/lib/glossary'
import { useLinkView } from '@/lib/linkState'
import { writePref } from '@/lib/localPref'
import { playerPanel, seedFromRow, usePanel, type OpenedFrom } from '@/lib/playerPanel'
import { bestRoleBasis } from '@/lib/playerSummary'
import { POSITION_VIEW_KEY, scenePickedUid, squadScreen, useScreen } from '@/lib/screenState'
import { resolveSlot, slotStore, useSlotChoice } from '@/lib/slotStore'
import { arrangeSquadList, buildSquadList, SQUAD_SORTS, squadSummary, type SquadSort } from '@/lib/squadList'
import { useTacticActions } from '@/lib/tacticActions'
import { roleKeyAttributes, splitKeys, tacticContextOf } from '@/lib/tacticView'
import { scopeTable } from '@/lib/table/tableState'
import { hiddenGroupsOf, SQUAD_VIEW_OPTIONS, squadColumns, squadViewOf, writeSquadView, type SquadView } from '@/lib/viewPresets'
import '@/styles/squad.css'

/**
 * 표에는 '최적 역할' 열이 없다: 역할 이름은 고정 점수 칸(적합도)의 숫자 옆에 적는다.
 * 이 열은 표 위 검색('이름, 포지션, 역할 찾기')이 읽는 값에만 남는다.
 */
const FIT_ROLE: ColumnInfo = {
  header: '최적 역할', field: 'fitRole', group: 'info', short: '최적 역할', label: '점수가 가장 높은 역할', isAttr: false, numeric: false
}
/** 이름 다음에 고정하는 대표 점수 칸: 굵은 숫자와 역할 이름(약 150px, 넘치면 말줄임). 머리 풍선은 낱말 사전의 한 문장이다 */
const FIT_SCORE: ColumnInfo = {
  header: '적합도', field: 'fitScore', group: 'info', short: '적합도', label: '최적 역할의 적합도 (0~100)', isAttr: false, numeric: true, width: 150, hint: termTip('fit')
}

interface Fitted {
  /** 선수 정보 창이 먼저 그릴 값을 읽는 열(최적 역할 포함) */
  columns: ColumnInfo[]
  rows: PlayerRow[]
  /** 선수 고유 번호 → 그 선수의 최적 역할(점수 칸이 그린다) */
  best: Map<number, BestRole>
}

/** 선수마다 최적 역할(쓰는 역할 목록의 공 소유 시 역할 가운데)과 적합도 열을 덧붙인다. */
function withRoleFit(snapshot: SquadResult, catalog: RoleCatalog, weights: Settings['roleWeights']): Fitted {
  const positionAt = snapshot.columns.findIndex((col) => col.field === 'position')
  if (positionAt < 0 || !snapshot.columns.some((col) => col.isAttr)) return { columns: snapshot.columns, rows: snapshot.rows, best: new Map() }
  const columns = [...snapshot.columns]
  columns.splice(positionAt + 1, 0, FIT_ROLE, FIT_SCORE)
  const best = new Map<number, BestRole>()
  const rows = snapshot.rows.map((row) => {
    const found = bestRolesOf(row, snapshot.columns, { catalog, overrides: weights }).ip
    if (found) best.set(row.idx, found)
    return {
      ...row,
      cells: {
        ...row.cells,
        [FIT_ROLE.header]: { raw: found?.label ?? '', num: null },
        // 범위로 나온 능력치가 섞인 적합도는 앞에 물결표를 붙이지 않고 점수 칸이 점선 밑줄로 알린다
        [FIT_SCORE.header]: found ? { raw: String(Math.round(found.score)), num: found.score } : { raw: '', num: null }
      }
    }
  })
  return { columns, rows, best }
}

type PositionView = 'all' | PositionGroup['id']

/**
 * 포지션 묶음 보기: 그 묶음의 자리를 뛸 수 있는 선수만, 정보 열 뒤에 그 묶음의 주요 능력치(핵심 → 도움)만 놓는다.
 * 능력치 열 30여 개를 다 보는 대신 수비수는 수비수에게 중요한 능력치만 본다.
 */
function positionView(
  fitted: { columns: ColumnInfo[]; rows: PlayerRow[] },
  group: PositionGroup,
  weights: Settings['roleWeights'],
  catalog: RoleCatalog
): { columns: ColumnInfo[]; rows: PlayerRow[] } {
  const positionHeader = fitted.columns.find((col) => col.field === 'position')?.header
  const rows = positionHeader ? fitted.rows.filter((row) => playsInGroup(row.cells[positionHeader]?.raw ?? '', group)) : fitted.rows
  const keys: ColumnInfo[] = []
  for (const key of groupKeyAttributes(group, weights, catalog)) {
    const column = fitted.columns.find((col) => col.isAttr && col.field === key.id)
    if (column) {
      keys.push({
        ...column,
        group: key.core ? 'key' : 'support',
        hint: `${column.label}: ${group.label} 역할들의 ${key.core ? '핵심' : '도움'} 능력치(평균 가중치 ${key.weight})`
      })
    }
  }
  return { columns: [...fitted.columns.filter((col) => !col.isAttr), ...keys], rows }
}

/** 보기 방식(선수 목록, 표, 뎁스 차트) 단추. 전술판은 위쪽 메뉴의 제 화면으로 나갔다 */
const VIEW_OPTIONS = [
  { value: 'list', label: '선수 목록', tip: '선수 한 명을 한 줄로: 가장 맞는 역할과 적합도, 강점, 성장 여지, 계약' },
  { value: 'table', label: '표', tip: '모든 능력치를 한 표로' },
  { value: 'depth', label: '뎁스 차트' }
] as const

/**
 * 찾는 말에 맞는 줄만 남긴다: 이름은 띄어쓰기·악센트·초성을 가리지 않고 맞추고(nameSearch), 고유 번호(네 자리 이상)도 받는다.
 * 이름이 아니면 칸의 글자(포지션, 역할 이름)에서 찾는다. 찾는 말이 비면 그대로 돌려준다. 표와 선수 목록이 같은 규칙을 쓴다.
 */
function matchRows(list: PlayerRow[], query: string): PlayerRow[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return list
  const parsed = parseNameQuery(query)
  const index = nameIndexFor(list, list.map((row) => row.name))
  const folded = foldName(query)
  return list.filter((row, k) => {
    if (parsed?.kind === 'uid') return row.idx === parsed.uid
    if (parsed && matchName(index, k, parsed) > 0) return true
    if (folded !== '' && Object.values(row.cells).some((cell) => foldName(cell.raw).includes(folded))) return true
    return Object.values(row.cells).some((cell) => cell.raw.toLowerCase().includes(needle))
  })
}

/** 능력치 칩의 네 단계 범례: 범위와 뜻 낱말(뜻은 풍선) */
const LEGEND = [
  { band: 'a1', range: rangeText(1, 5), word: '약함' },
  { band: 'a2', range: rangeText(6, 10), word: '보통' },
  { band: 'a3', range: rangeText(11, 15), word: '좋음' },
  { band: 'a4', range: rangeText(16, 20), word: '뛰어남' }
] as const

/** 미리보기 장면 ?pick=번호는 스쿼드가 처음 자료를 받았을 때 한 번만 연다(그 뒤에 닫은 창을 다시 열지 않는다) */
let scenePickHandled = false

/** 적용한 세이브의 내 팀 선수들. 게임이 켜져 있으면 게임의 지금 값으로 보인다. */
export function Squad(props: {
  /** 자료가 바뀌면 달라지는 글자(다시 읽을 때를 안다) */
  dataKey: string
  link: LinkStatus
  settings: Settings
  onSettings: (patch: Partial<Settings>) => void
  /** 연결 화면을 연다(빈 화면의 단추) */
  onConnect: () => void
}) {
  const { dataKey, link, settings, onSettings, onConnect } = props
  const [snapshot, setSnapshot] = useState<SquadResult | null>(null)
  /** 주 전술과 쓰는 역할 목록(전술판, 영입 후보, 대시보드와 같은 전술) */
  const tactics = useMemo(() => tacticContextOf(settings, link.data.save?.path), [settings, link.data.save?.path])
  const tacticActions = useTacticActions(settings, tactics, onSettings)
  const linkView = useLinkView(link)
  /** 내 팀을 아직 모를 때 빈 화면의 단추는 연결 단추와 같은 말('내 팀 확인')이다. 누르면 그대로 연결 화면이 열린다 */
  const connectLabel = linkView.kind === 'noTeam' ? '내 팀 확인' : '세이브 고르기'
  // 보기 방식·포지션·검색어·진단·가린 열 묶음·정렬은 화면 밖 저장소가 가진다: 다른 화면에 갔다 와도, 게임이 3분마다 값을 다시 보내도 그대로다
  const [screen, patch] = useScreen(squadScreen)
  const { view, query, sort, hiddenGroups, insightsOpen: showInsights, listSort, listFilter } = screen
  const posView = screen.positionView as PositionView
  /** 열 보기(능력치, 계약, 모든 열): 가린 열 묶음이 어느 보기와 같은지. 어느 것과도 다르면 처음 모양(능력치)으로 본다 */
  const columnView: SquadView = squadViewOf(hiddenGroups) ?? 'attributes'
  /** 선수 정보 창이 열려 있는 선수: 화면마다 열린 선수는 playerPanel이 쥔다 */
  const request = usePanel('squad')
  const openUid = request?.uid ?? null
  const choice = useSlotChoice()

  // 다른 세이브를 적용했으면 기억해 둔 선택과 표의 보던 자리를 비운다(선수 번호가 다른 사람을 가리킬 수 있다)
  const savePath = link.data.save?.path ?? ''
  useEffect(() => {
    squadScreen.scope(savePath)
    scopeTable('squad', savePath)
  }, [savePath])

  useEffect(() => {
    let alive = true
    void api.worldSquad().then((loaded) => {
      if (alive) setSnapshot(loaded)
    })
    return () => {
      alive = false
    }
    // 내 선수 표는 주 전술의 비교 기준을 함께 싣고 오므로 주 전술이 바뀌면(뎁스 차트에서 포메이션을 바꿈) 다시 청한다
  }, [dataKey, tactics.signature])

  const fitted = useMemo(
    () => (snapshot?.ok ? withRoleFit(snapshot, tactics.catalog, settings.roleWeights) : null),
    [snapshot, tactics.catalog, settings.roleWeights]
  )

  const activeGroup = POSITION_GROUPS.find((group) => group.id === posView) ?? null
  // 포지션별 보기면 그 묶음의 선수와 주요 능력치만 남긴다
  const shown = useMemo(
    () => (fitted && activeGroup ? positionView(fitted, activeGroup, settings.roleWeights, tactics.catalog) : fitted),
    [fitted, activeGroup, settings.roleWeights, tactics.catalog]
  )

  // 보기에 따라 가릴 열 묶음을 뺀다(이름 열은 늘 남는다). 최적 역할은 점수 칸 안에 있으므로 따로 열로 두지 않는다
  const tableColumns = useMemo(() => (shown ? squadColumns(columnView, shown.columns).filter((col) => col.field !== 'fitRole') : []), [shown, columnView])

  // 보이지 않게 된 열로 정렬해 두었으면 정렬을 푼다. 자료를 받기 전에는 어떤 열이 있는지 모르므로(열 목록이 비어 있다) 검사하지 않는다:
  // 다른 화면에 갔다 다시 열 때 그 빈 목록으로 검사하면 기억해 둔 정렬이 풀리고 표가 맨 위로 간다
  useEffect(() => {
    if (!shown) return
    if (sort && !tableColumns.some((column) => column.header === sort.header)) patch({ sort: null })
  }, [shown, sort, tableColumns, patch])

  // 표나 목록에서 연 선수가 새로 받은 명단에 없으면(방출·이적) 창을 닫는다. 있으면 그대로 둔다(3분마다 값을 다시 받아도 창이 닫히지 않는다).
  // 찾기 창이나 뒤로 가기로 연 선수는 내 팀 밖의 선수일 수 있어 닫지 않는다
  useEffect(() => {
    if (!fitted || !request || (request.from !== 'table' && request.from !== 'list')) return
    if (!fitted.rows.some((row) => row.idx === request.uid)) playerPanel.close('squad')
  }, [fitted, request])

  // 이 표에서 찾기: 이름은 띄어쓰기·악센트·초성을 가리지 않고 맞추고(nameSearch), 고유 번호(네 자리 이상)도 받는다. 이름이 아니면 칸의 글자(포지션, 역할 이름)에서 찾는다
  const rows = useMemo(() => (shown ? sortRows(matchRows(shown.rows, query), sort) : []), [shown, query, sort])

  // 진단과 보강할 자리 고르기가 쓰는 전술 분석(주전·후보·보강 필요도). 전술판과 영입 후보 화면도 같은 계산을 쓴다
  const analysis = useMemo(
    () =>
      snapshot?.ok
        ? analyseTactic({
            rows: snapshot.rows,
            columns: snapshot.columns,
            today: snapshot.today,
            tactic: tactics.tactic,
            catalog: tactics.catalog,
            roleWeights: settings.roleWeights,
            norms: snapshot.roleNorms
          })
        : null,
    [snapshot, tactics.tactic, tactics.catalog, settings.roleWeights]
  )
  const tacticName = analysis?.formation.label ?? tactics.tactic.name
  const insights = useMemo(() => (snapshot?.ok ? buildInsights(snapshot, analysis, tacticName) : []), [snapshot, analysis, tacticName])

  // 선수 목록: 선수마다 한 줄 카드의 값(가장 맞는 역할, 강점, 성장 여지, 계약)과 맨 위 요약 네 칸
  const listItems = useMemo(
    () => (snapshot?.ok ? buildSquadList(snapshot, settings.roleWeights, analysis, tactics.catalog) : []),
    [snapshot, settings.roleWeights, analysis, tactics.catalog]
  )
  const summary = useMemo(() => squadSummary(listItems, analysis), [listItems, analysis])
  /** 찾는 말, 줄 묶음 칩, 요약 칸의 걸러 보기를 지나 줄 세운 선수들 */
  const listShown = useMemo(() => {
    if (!fitted) return []
    const matched = new Set(matchRows(fitted.rows, query).map((row) => row.idx))
    return arrangeSquadList(
      listItems.filter((item) => matched.has(item.uid)),
      { filter: listFilter, sort: listSort, line: posView === 'all' ? 'all' : posView }
    )
  }, [fitted, listItems, query, listFilter, listSort, posView])

  // 보강할 자리: 전술판, 영입 후보와 함께 쓰는 자리 저장소에서 읽는다(전술이 다르면 낡은 참조라 가장 급한 자리를 보이고, 영입 후보가 한 줄로 알린다)
  const slot = useMemo(() => (analysis ? resolveSlot(choice, analysis.groups, analysis.groupsByNeed, tactics.tactic.id) : null), [analysis, choice, tactics.tactic.id])

  /** 줄의 선수를 열 요청으로: 먼저 그릴 값(표 줄의 칸)과 기준 한 줄(가장 맞는 역할)을 함께 넘기고, 내 팀 선수라 비교에 담을 수 있다 */
  const openPlayer = (uid: number, from: OpenedFrom): void => {
    const row = fitted?.rows.find((each) => each.idx === uid)
    if (!fitted || !row) {
      playerPanel.open('squad', { uid, from, canCompare: true })
      return
    }
    const best = fitted.best.get(uid)
    let basis
    if (best) {
      basis = bestRoleBasis({ roleLabel: best.label, score: best.score, estimate: best.uncertain, ...splitKeys(roleKeyAttributes(tactics.catalog, best.roleId, settings.roleWeights)) })
    }
    playerPanel.open('squad', { uid, seed: seedFromRow(row, fitted.columns), basis, from, canCompare: true })
  }

  // 미리보기 장면 ?pick=번호: 그 선수의 창을 연 채로 시작한다(앱에서는 늘 아무 일도 없다)
  useEffect(() => {
    if (scenePickHandled || !fitted) return
    scenePickHandled = true
    const uid = scenePickedUid()
    if (uid !== null && fitted.rows.some((row) => row.idx === uid)) openPlayer(uid, 'table')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitted])

  if (snapshot && !snapshot.ok) {
    return (
      <>
        <PageHead>
          <h1>스쿼드</h1>
        </PageHead>
        <div className="page-body">
          <EmptyState reason="first" title="아직 보여 줄 선수가 없습니다" body={snapshot.message} action={{ label: connectLabel, onClick: onConnect, primary: true }} />
        </div>
      </>
    )
  }

  // 목록(뎁스 차트, 진단)의 선수 누르기: 열려 있는 선수를 다시 누르면 닫고, 다른 선수면 그 선수로 바꾼다
  const pick = (idx: number): void => {
    if (openUid === idx) playerPanel.close('squad')
    else openPlayer(idx, 'list')
  }
  const setPosView = (id: PositionView): void => {
    patch({ positionView: id })
    writePref(POSITION_VIEW_KEY, id)
  }
  const setColumnView = (next: SquadView): void => {
    patch({ hiddenGroups: hiddenGroupsOf(next) })
    writeSquadView(next)
  }
  const { data } = link

  /** 사용자가 정렬이나 조건(검색어, 포지션별 보기)을 바꿨을 때만 바뀌는 열쇠: 바뀌면 표가 맨 위로 간다(게임이 값을 다시 보내거나 열 보기를 바꿔서는 바뀌지 않는다) */
  const resetKey = JSON.stringify([query, posView, sort])

  /** 점수 칸(굵은 숫자와 최적 역할 이름)을 직접 그린다. 범위로 나온 능력치가 섞인 적합도는 숫자에 점선 밑줄을 긋는다 */
  const renderCell = (col: ColumnInfo, row: PlayerRow): ReactNode | null => {
    if (col.field !== 'fitScore') return null
    const best = fitted?.best.get(row.idx)
    if (!best) return null
    return (
      <ScoreCell
        value={Math.round(best.score)}
        estimate={best.uncertain}
        word={best.label}
        tip={`가장 잘 맞는 역할은 ${best.label}입니다.${best.uncertain ? ' 범위로 나온 능력치가 섞여 있어 추정한 값이라 점선 밑줄을 그었습니다.' : ''}`}
      />
    )
  }

  const slotValue = choice.kind === 'manual' ? MANUAL_SLOT : choice.kind === 'slot' && slot && !slot.stale && slot.group ? slot.group.id : AUTO_SLOT

  return (
    <>
      <PageHead>
        <h1>스쿼드</h1>
        <span className="page-sub head-sub">
          {data.save && <ClubLogo uid={snapshot?.ok ? snapshot.clubUid : undefined} size={18} />}
          {data.save && <MetaLine items={[data.club || data.save.name, data.source === 'game' ? '게임의 지금 값' : '세이브에 저장된 값']} />}
        </span>
        <Segmented label="보기 방식" options={VIEW_OPTIONS} value={view} onChange={(next) => patch({ view: next })} />
        <div className="spacer" />
        {fitted && (
          <span className="page-sub num">
            {(() => {
              const shownCount = view === 'table' ? rows.length : view === 'list' ? listShown.length : fitted.rows.length
              return shownCount === fitted.rows.length ? `선수 ${fitted.rows.length}명` : `${fitted.rows.length}명 중 ${shownCount}명`
            })()}
          </span>
        )}
        {analysis && (
          <span className="ctx-head-slot">
            <SlotPicker
              tip="보강할 자리: 영입 후보 화면과 함께 씁니다. 여기서 고르면 영입 후보도 그 자리로 열립니다."
              options={analysis.groupsByNeed.map((group) => ({
                id: group.id,
                label: group.label,
                roleLabel: group.roleLabel,
                need: group.need,
                level: group.level,
                levelLabel: group.levelLabel
              }))}
              value={slotValue}
              onChange={(next) => {
                if (next === AUTO_SLOT) slotStore.set({ kind: 'auto' })
                else if (next === MANUAL_SLOT) slotStore.set({ kind: 'manual' })
                else {
                  const group = analysis.groups.find((each) => each.id === next)
                  if (group) slotStore.set({ kind: 'slot', ref: { tacticId: tactics.tactic.id, index: group.slots[0] } })
                }
              }}
            />
          </span>
        )}
      </PageHead>

      {view === 'list' && (
        <>
          <div className="toolbar">
            <label className="search-box">
              <Search size={15} />
              <input className="field" type="search" placeholder="이름, 포지션, 역할 찾기" aria-label="선수 찾기" value={query} onChange={(event) => patch({ query: event.target.value })} />
            </label>
            <div className="chips" role="group" aria-label="줄 묶음">
              <button className="chip" aria-pressed={posView === 'all'} data-tip="모든 선수를 봅니다." onClick={() => setPosView('all')}>
                전체 <span className="num faint">{listItems.length}</span>
              </button>
              {POSITION_GROUPS.map((group) => (
                <button key={group.id} className="chip" aria-pressed={posView === group.id} data-tip={`${group.label} 선수만 봅니다.`} onClick={() => setPosView(group.id)}>
                  {group.label} <span className="num faint">{listItems.filter((item) => item.line === group.id).length}</span>
                </button>
              ))}
            </div>
            <label className="sl-sort">
              <span>정렬</span>
              <select className="field" aria-label="선수 목록 정렬" value={listSort} onChange={(event) => patch({ listSort: event.target.value as SquadSort })}>
                {SQUAD_SORTS.map((each) => (
                  <option key={each.value} value={each.value}>
                    {each.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {fitted && <SquadSummaryTiles summary={summary} filter={listFilter} onFilter={(next) => patch({ listFilter: next })} />}
        </>
      )}

      {view === 'table' && (
        <div className="toolbar">
          <label className="search-box">
            <Search size={15} />
            <input
              className="field"
              type="search"
              placeholder="이름, 포지션, 역할 찾기"
              aria-label="선수 찾기"
              value={query}
              onChange={(event) => patch({ query: event.target.value })}
            />
          </label>
          <div className="chips" role="group" aria-label="포지션별 주요 능력치">
            <button className="chip" aria-pressed={posView === 'all'} data-tip="모든 선수와 모든 능력치를 봅니다." onClick={() => setPosView('all')}>
              전체
            </button>
            {POSITION_GROUPS.map((group) => (
              <button
                key={group.id}
                className="chip"
                aria-pressed={posView === group.id}
                data-tip={`${withJosa(group.label, '을/를')} 뛸 수 있는 선수만, ${group.label} 역할들에 중요한 능력치만 봅니다.`}
                onClick={() => setPosView(group.id)}
              >
                {group.label}
              </button>
            ))}
          </div>
          <Segmented label="열 보기" options={SQUAD_VIEW_OPTIONS} value={columnView} onChange={setColumnView} />
          <button
            className="chip"
            aria-pressed={showInsights}
            aria-expanded={showInsights}
            aria-controls="squad-insights"
            onClick={() => patch({ insightsOpen: !showInsights })}
          >
            선수단 진단
          </button>
          <div className="spacer" />
          {fitted && tableColumns.some((col) => col.isAttr) && (
            <div className="legend" aria-label="능력치 표시 기준">
              {LEGEND.map((each) => (
                <span key={each.band} className={`attr-chip ${each.band}`} data-tip={each.word}>
                  <b>{each.range}</b>
                </span>
              ))}
              <RangeSample />
            </div>
          )}
        </div>
      )}

      {view === 'table' && showInsights && insights.length > 0 && (
        <div id="squad-insights" className="insights-strip">
          <SquadInsights cards={insights} onPick={pick} />
        </div>
      )}

      <div className="table-wrap">
        {!snapshot && (
          <div className="table-empty">
            <Loading busy what={view === 'depth' ? '뎁스 차트' : '선수 목록'} />
          </div>
        )}
        {view === 'list' && fitted && (
          <SquadList
            items={listShown}
            openUid={openUid}
            onOpen={pick}
            empty={
              query.trim() ? (
                <EmptyState reason="filtered" title={`“${query}”에 맞는 선수가 없습니다`} body="다른 이름이나 포지션으로 찾아보세요." action={{ label: '검색어 지우기', onClick: () => patch({ query: '' }) }} />
              ) : (
                <EmptyState
                  reason="filtered"
                  title="조건에 맞는 선수가 없습니다"
                  body="줄 묶음과 요약 칸에서 고른 조건을 풀면 모든 선수를 봅니다."
                  action={{
                    label: '모든 선수 보기',
                    onClick: () => {
                      setPosView('all')
                      patch({ listFilter: 'all' })
                    }
                  }}
                />
              )
            }
          />
        )}
        {view === 'table' && fitted && rows.length > 0 && (
          <PlayerTable
            id="squad"
            label="스쿼드 표"
            columns={tableColumns}
            rows={rows}
            density={settings.density}
            pin={{ score: FIT_SCORE.header }}
            sort={sort}
            onSort={(next) => patch({ sort: next })}
            resetKey={resetKey}
            openUid={openUid}
            onOpen={(uid) => openPlayer(uid, 'table')}
            onClose={() => playerPanel.close('squad')}
            onCursor={(uid) => {
              // 창이 열려 있는 동안 화살표로 줄을 옮기면 창 안의 선수가 따라 바뀐다
              if (openUid !== null) openPlayer(uid, 'table')
            }}
            renderCell={renderCell}
          />
        )}
        {view === 'table' && fitted && rows.length === 0 && (
          <div className="table-empty">
            {query.trim() ? (
              <EmptyState
                reason="filtered"
                title={`“${query}”에 맞는 선수가 없습니다`}
                body="다른 이름이나 포지션으로 찾아보세요."
                action={{ label: '검색어 지우기', onClick: () => patch({ query: '' }) }}
              />
            ) : (
              <EmptyState
                reason="filtered"
                title={`${withJosa(activeGroup?.label ?? '이 포지션', '을/를')} 뛸 수 있는 선수가 없습니다`}
                body="“전체”를 누르면 모든 선수를 봅니다."
                action={{ label: '전체 선수 보기', onClick: () => setPosView('all') }}
              />
            )}
          </div>
        )}
        {view === 'depth' && snapshot?.ok && (
          <DepthChart
            columns={snapshot.columns}
            rows={snapshot.rows}
            norms={snapshot.roleNorms}
            settings={settings}
            tactics={tactics}
            actions={tacticActions}
            onPick={pick}
          />
        )}
        {/* 표가 있는 화면이 선수 정보 창을 표 옆에 붙인다(1180px 이상. 좁으면 CSS가 오른쪽에 얹는다) */}
        <DrawerDock route="squad" dataKey={dataKey} actions={compareActions} />
      </div>
    </>
  )
}
