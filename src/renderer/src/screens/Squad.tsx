import { Search } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { bestRoleOf, FORMATION_BY_ID, FORMATIONS, type BestRole } from '@shared/depth'
import { GROUP_LABEL, GROUP_ORDER } from '@shared/fields'
import { groupKeyAttributes, playsInGroup, POSITION_GROUPS, type PositionGroup } from '@shared/keyAttributes'
import type { LinkStatus } from '@shared/game'
import { buildInsights } from '@shared/insights'
import { analyseTactic } from '@shared/tactic'
import type { ColumnGroup, ColumnInfo, PlayerRow, Settings, SquadResult } from '@shared/types'
import { api } from '@/api'
import { ClubLogo } from '@/components/ClubLogo'
import { MetaLine } from '@/components/MetaLine'
import { DepthChart } from '@/components/DepthChart'
import { PlayerDrawer } from '@/components/PlayerDrawer'
import { PlayerTable, sortRows } from '@/components/PlayerTable'
import { PageHead } from '@/components/shell/PageHead'
import { SquadInsights } from '@/components/SquadInsights'
import { ScoreCell } from '@/components/table/ScoreCell'
import { TacticPanel } from '@/components/TacticPanel'
import { TacticsPitch } from '@/components/TacticsPitch'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { writePref } from '@/lib/localPref'
import { POSITION_VIEW_KEY, squadScreen, useScreen } from '@/lib/screenState'
import { scopeTable } from '@/lib/table/tableState'
import '@/styles/squad.css'
import { MAX_COMPARE } from './Compare'

/**
 * 표에는 '최적 역할' 열이 없다: 역할 이름은 고정 점수 칸(적합도)의 숫자 옆에 적는다.
 * 이 열은 선수 정보 창(옛 꼴)이 정보를 읽는 열 목록과, 표 위 검색('이름, 포지션, 역할 찾기')이 읽는 값에만 남는다.
 */
const FIT_ROLE: ColumnInfo = {
  header: '최적 역할', field: 'fitRole', group: 'info', short: '최적 역할', label: '점수가 가장 높은 역할', isAttr: false, numeric: false
}
/** 이름 다음에 고정하는 대표 점수 칸: 굵은 숫자와 역할 이름(약 150px, 넘치면 말줄임) */
const FIT_SCORE: ColumnInfo = {
  header: '적합도', field: 'fitScore', group: 'info', short: '적합도', label: '최적 역할의 적합도 (0~100)', isAttr: false, numeric: true, width: 150
}

interface Fitted {
  /** 선수 정보 창과 찾기가 읽는 열(최적 역할 포함) */
  columns: ColumnInfo[]
  rows: PlayerRow[]
  /** 선수 고유 번호 → 그 선수의 최적 역할(점수 칸이 그린다) */
  best: Map<number, BestRole>
}

/** 선수마다 최적 역할과 적합도 열을 덧붙인다. */
function withRoleFit(snapshot: SquadResult, weights: Settings['roleWeights']): Fitted {
  const positionAt = snapshot.columns.findIndex((col) => col.field === 'position')
  if (positionAt < 0 || !snapshot.columns.some((col) => col.isAttr)) return { columns: snapshot.columns, rows: snapshot.rows, best: new Map() }
  const columns = [...snapshot.columns]
  columns.splice(positionAt + 1, 0, FIT_ROLE, FIT_SCORE)
  const best = new Map<number, BestRole>()
  const rows = snapshot.rows.map((row) => {
    const found = bestRoleOf(row, snapshot.columns, weights)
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
  weights: Settings['roleWeights']
): { columns: ColumnInfo[]; rows: PlayerRow[] } {
  const positionHeader = fitted.columns.find((col) => col.field === 'position')?.header
  const rows = positionHeader ? fitted.rows.filter((row) => playsInGroup(row.cells[positionHeader]?.raw ?? '', group)) : fitted.rows
  const keys: ColumnInfo[] = []
  for (const key of groupKeyAttributes(group, weights)) {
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

/** 적용한 세이브의 내 팀 선수들. 게임이 켜져 있으면 게임의 지금 값으로 보인다. */
export function Squad(props: {
  /** 자료가 바뀌면 달라지는 글자(다시 읽을 때를 안다) */
  dataKey: string
  link: LinkStatus
  settings: Settings
  onSettings: (patch: Partial<Settings>) => void
  onGoHome: () => void
  /** 선수 비교에 담은 선수들(고유 번호) */
  compare: number[]
  onToggleCompare: (uid: number) => void
  onOpenCompare: () => void
  /** 전술판에서 고른 자리의 영입 후보 보기(영입 후보 화면으로 간다) */
  onFindTargets?: (slot: { formation: string; index: number }) => void
}) {
  const { dataKey, link, settings, onSettings, onGoHome } = props
  const { compare, onToggleCompare, onOpenCompare, onFindTargets } = props
  const [snapshot, setSnapshot] = useState<SquadResult | null>(null)
  // 보기 방식·포지션·검색어·진단·펼친 자리·정렬·열린 선수는 화면 밖 저장소가 가진다: 다른 화면에 갔다 와도, 게임이 3분마다 값을 다시 보내도 그대로다
  const [screen, patch] = useScreen(squadScreen)
  const { view, query, sort, openUid, focusedSlot: slotPick, insightsOpen: showInsights } = screen
  const posView = screen.positionView as PositionView
  // 열이 많아 골키퍼 능력치와 계약 열은 처음에 접어 두고 필요할 때 켠다
  const [hidden, setHidden] = useState<Set<ColumnGroup>>(new Set(['goalkeeping', 'contract']))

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
  }, [dataKey])

  const fitted = useMemo(
    () => (snapshot?.ok ? withRoleFit(snapshot, settings.roleWeights) : null),
    [snapshot, settings.roleWeights]
  )

  const activeGroup = POSITION_GROUPS.find((group) => group.id === posView) ?? null
  // 포지션별 보기면 그 묶음의 선수와 주요 능력치만 남긴다
  const shown = useMemo(
    () => (fitted && activeGroup ? positionView(fitted, activeGroup, settings.roleWeights) : fitted),
    [fitted, activeGroup, settings.roleWeights]
  )

  const groups = useMemo(() => {
    const present = new Set(fitted?.columns.filter((c) => c.field !== 'name').map((c) => c.group))
    // 포지션별 보기에서는 능력치 열을 묶음이 정하므로 정보·계약 묶음만 켜고 끈다
    return GROUP_ORDER.filter((group) => present.has(group) && (activeGroup === null || group === 'info' || group === 'contract'))
  }, [fitted, activeGroup])

  const columns = useMemo(
    () => shown?.columns.filter((col) => col.field === 'name' || !hidden.has(col.group)) ?? [],
    [shown, hidden]
  )
  /** 표에 그리는 열: 최적 역할은 점수 칸 안에 있으므로 따로 열로 두지 않는다 */
  const tableColumns = useMemo(() => columns.filter((col) => col.field !== 'fitRole'), [columns])

  // 보이지 않게 된 열로 정렬해 두었으면 정렬을 푼다. 자료를 받기 전에는 어떤 열이 있는지 모르므로(열 목록이 비어 있다) 검사하지 않는다:
  // 다른 화면에 갔다 다시 열 때 그 빈 목록으로 검사하면 기억해 둔 정렬이 풀리고 표가 맨 위로 간다
  useEffect(() => {
    if (!shown) return
    if (sort && !columns.some((column) => column.header === sort.header)) patch({ sort: null })
  }, [shown, sort, columns, patch])

  // 열어 둔 선수가 새로 받은 명단에 없으면(방출·이적) 창을 닫는다. 있으면 그대로 둔다(3분마다 값을 다시 받아도 창이 닫히지 않는다)
  useEffect(() => {
    if (fitted && openUid !== null && !fitted.rows.some((row) => row.idx === openUid)) patch({ openUid: null })
  }, [fitted, openUid, patch])

  const rows = useMemo(() => {
    if (!shown) return []
    const needle = query.trim().toLowerCase()
    const filtered = needle
      ? shown.rows.filter((row) => Object.values(row.cells).some((cell) => cell.raw.toLowerCase().includes(needle)))
      : shown.rows
    return sortRows(filtered, sort)
  }, [shown, query, sort])

  // 전술판·진단이 같은 전술 분석(주전·후보·보강 필요도)을 쓰도록 한 번만 계산한다. 영입 후보 화면도 같은 계산을 쓴다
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
  const insights = useMemo(
    () => (snapshot?.ok ? buildInsights(snapshot, analysis, formation.label) : []),
    [snapshot, analysis, formation.label]
  )
  const focusedSlot = slotPick && slotPick.formation === formation.id ? slotPick.index : null

  if (snapshot && !snapshot.ok) {
    return (
      <>
        <PageHead>
          <h1>스쿼드</h1>
        </PageHead>
        <div className="page-body">
          <EmptyState reason="first" title="아직 보여 줄 선수가 없습니다" body={snapshot.message} action={{ label: '세이브 고르기', onClick: onGoHome, primary: true }} />
        </div>
      </>
    )
  }

  const toggleGroup = (group: ColumnGroup): void => {
    const next = new Set(hidden)
    if (next.has(group)) next.delete(group)
    else next.add(group)
    setHidden(next)
  }

  const selected = openUid === null ? null : (fitted?.rows.find((row) => row.idx === openUid) ?? null)
  const inCompare = compare
  const { data } = link
  const pick = (idx: number): void => patch({ openUid: openUid === idx ? null : idx })
  const close = (): void => patch({ openUid: null })
  const setPosView = (id: PositionView): void => {
    patch({ positionView: id })
    writePref(POSITION_VIEW_KEY, id)
  }

  /** 사용자가 정렬이나 조건(검색어, 포지션별 보기)을 바꿨을 때만 바뀌는 열쇠: 바뀌면 표가 맨 위로 간다(게임이 값을 다시 보내거나 열 묶음을 켜고 꺼서는 바뀌지 않는다) */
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

  return (
    <>
      <PageHead>
        <h1>스쿼드</h1>
        <span className="page-sub">
          {data.save && <ClubLogo uid={snapshot?.ok ? snapshot.clubUid : undefined} size={18} />}
          {data.save && <MetaLine items={[data.club || data.save.name, data.source === 'game' ? '게임의 지금 값' : '세이브에 저장된 값']} />}
        </span>
        <div className="segmented" role="group" aria-label="보기 방식">
          <button aria-pressed={view === 'table'} onClick={() => patch({ view: 'table' })}>
            표
          </button>
          <button aria-pressed={view === 'tactics'} onClick={() => patch({ view: 'tactics' })}>
            전술판
          </button>
          <button aria-pressed={view === 'depth'} onClick={() => patch({ view: 'depth' })}>
            뎁스 차트
          </button>
        </div>
        <div className="spacer" />
        {fitted && (
          <span className="page-sub num">
            {view !== 'table' || rows.length === fitted.rows.length
              ? `선수 ${fitted.rows.length}명`
              : `${fitted.rows.length}명 중 ${rows.length}명`}
          </span>
        )}
      </PageHead>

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
          <div className="segmented" role="group" aria-label="포지션별 주요 능력치">
            <button aria-pressed={posView === 'all'} title="모든 선수와 모든 능력치를 봅니다." onClick={() => setPosView('all')}>
              전체
            </button>
            {POSITION_GROUPS.map((group) => (
              <button
                key={group.id}
                aria-pressed={posView === group.id}
                title={`${group.label}를 뛸 수 있는 선수만, ${group.label} 역할들에 중요한 능력치만 봅니다.`}
                onClick={() => setPosView(group.id)}
              >
                {group.label}
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="보여 줄 열 묶음">
            {groups.map((group) => (
              <button key={group} className="chip" aria-pressed={!hidden.has(group)} onClick={() => toggleGroup(group)}>
                {GROUP_LABEL[group]}
              </button>
            ))}
          </div>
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
          {fitted && (
            <div className="legend" aria-label="능력치 표시 기준">
              <span className="attr-chip a1" title="약함">
                <b>1–5</b>
              </span>
              <span className="attr-chip a2" title="보통">
                <b>6–10</b>
              </span>
              <span className="attr-chip a3" title="좋음">
                <b>11–15</b>
              </span>
              <span className="attr-chip a4" title="뛰어남">
                <b>16–20</b>
              </span>
            </div>
          )}
          <div className="segmented" role="group" aria-label="표 밀도">
            <button aria-pressed={settings.density === 'compact'} onClick={() => onSettings({ density: 'compact' })}>
              촘촘하게
            </button>
            <button
              aria-pressed={settings.density === 'comfortable'}
              onClick={() => onSettings({ density: 'comfortable' })}
            >
              넉넉하게
            </button>
          </div>
        </div>
      )}

      {view === 'table' && showInsights && insights.length > 0 && (
        <div id="squad-insights" className="insights-strip">
          <SquadInsights cards={insights} layout="strip" onPick={pick} />
        </div>
      )}

      <div className="table-wrap">
        {view === 'table' && !snapshot && (
          <div className="table-empty">
            <Loading busy what="선수 목록" />
          </div>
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
            onOpen={(uid) => patch({ openUid: uid })}
            onClose={close}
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
                title={`${activeGroup?.label ?? '이 포지션'}를 뛸 수 있는 선수가 없습니다`}
                body="“전체”를 누르면 모든 선수를 봅니다."
                action={{ label: '전체 선수 보기', onClick: () => setPosView('all') }}
              />
            )}
          </div>
        )}
        {view === 'tactics' && snapshot?.ok && (
          <div className="tactics">
            {analysis ? (
              <TacticsPitch
                columns={snapshot.columns}
                rows={snapshot.rows}
                analysis={analysis}
                settings={settings}
                onChange={onSettings}
                selectedIdx={openUid}
                onPick={pick}
                focusedSlot={focusedSlot}
                onFocusSlot={(index) => patch({ focusedSlot: focusedSlot === index ? null : { formation: formation.id, index } })}
              />
            ) : (
              <div className="empty tactics-main">
                <strong>이 기록으로는 전술판을 만들 수 없습니다</strong>
                포지션과 능력치 열이 있어야 합니다. 세이브에서 읽은 기록을 골라 보세요.
              </div>
            )}
            <aside className="tactics-side" id="squad-insights">
              {analysis && (
                <TacticPanel
                  analysis={analysis}
                  focusedSlot={focusedSlot}
                  onFocusSlot={(index) => patch({ focusedSlot: index === null ? null : { formation: formation.id, index } })}
                  onPick={pick}
                  onFindTargets={onFindTargets ? (index) => onFindTargets({ formation: formation.id, index }) : undefined}
                />
              )}
              <h2 className="tactics-side-title">선수단 진단</h2>
              {/* 포지션 뎁스는 위의 전술 분석이 대신한다(같은 계산이라 두 곳이 어긋나지 않는다) */}
              <SquadInsights cards={insights.filter((card) => card.id !== 'depth')} layout="side" onPick={pick} />
            </aside>
          </div>
        )}
        {view === 'depth' && snapshot?.ok && (
          <DepthChart
            columns={snapshot.columns}
            rows={snapshot.rows}
            norms={snapshot.roleNorms}
            settings={settings}
            onChange={onSettings}
            onPick={pick}
          />
        )}
        {fitted && snapshot && selected && (
          <PlayerDrawer
            columns={fitted.columns}
            row={selected}
            onClose={close}
            compare={{
              included: inCompare.includes(selected.idx),
              count: inCompare.length,
              full: inCompare.length >= MAX_COMPARE,
              onToggle: () => onToggleCompare(selected.idx),
              onOpen: onOpenCompare
            }}
          />
        )}
      </div>
    </>
  )
}
