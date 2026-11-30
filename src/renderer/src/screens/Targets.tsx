import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MARKET_PLUGIN, type LinkStatus } from '@shared/game'
import { profileKeyAttributes } from '@shared/keyAttributes'
import { signed } from '@shared/numberFormat'
import { PLUGIN_GATES } from '@shared/pluginGates'
import { formatPounds as pounds, shortRange, WON_RATE_TEXT } from '@shared/playerView'
import { RECOMMEND_TIER_LABEL, REALISM_LABEL, TERM_HELP } from '@shared/recommend'
import { analyseTactic, POSITION_LABEL } from '@shared/tactic'
import type { CellValue, ColumnInfo, PlayerRow, Settings, SquadResult } from '@shared/types'
import { benchLine, benchmarkOf, CATEGORY_HELP, rotationBoundaryLine, CATEGORY_LABEL, type CandidateCategory, type CandidateQuery, type CandidateResult, type CandidateRow, type PlayerMarket } from '@shared/world'
import { api } from '@/api'
import { ClubLogo } from '@/components/ClubLogo'
import { ContextLine, RangeSample } from '@/components/ContextLine'
import { DrawerDock } from '@/components/drawer/DrawerDock'
import { FeatureOffTag } from '@/components/FeatureOffTag'
import { MetaLine } from '@/components/MetaLine'
import { PlayerTable, sortRows } from '@/components/PlayerTable'
import { PROSPECT_UNCERTAINTY_LINE, RecommendMethodDialog, RecommendPanel } from '@/components/RecommendPanel'
import { PageHead } from '@/components/shell/PageHead'
import { AUTO_SLOT, MANUAL_SLOT, SlotPicker } from '@/components/SlotPicker'
import { ScoreCell } from '@/components/table/ScoreCell'
import { TargetsList } from '@/components/TargetsList'
import { TargetsSide } from '@/components/TargetsSide'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { NumberInput } from '@/components/ui/NumberInput'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import { NEED_TONE, Tag, TIER_TONE } from '@/components/ui/Tag'
import { termTip } from '@/lib/glossary'
import { useLinkView } from '@/lib/linkState'
import { playerPanel, seedFromRow, usePanel, type OpenedFrom } from '@/lib/playerPanel'
import { targetBasis } from '@/lib/playerSummary'
import { scenePickedUid, targetsScreen, useScreen } from '@/lib/screenState'
import { resolveSlot, slotStore, STALE_SLOT_NOTE, useSlotChoice } from '@/lib/slotStore'
import { scopeTable } from '@/lib/table/tableState'
import { slotQueryOf } from '@/lib/tacticsBoard'
import { referenceRoleGroups, referenceRoleOf, roleKeyAttributes, splitKeys, tacticContextOf } from '@/lib/tacticView'
import { betterCount, slotCards, targetsHead } from '@/lib/targetsList'
import {
  AGE,
  ATTRIBUTE_COLUMNS,
  CLUB,
  CONTRACT,
  GAP,
  KIND,
  NAME,
  NATION,
  POTENTIAL,
  POSITION,
  RECO,
  readTargetsView,
  SCORE,
  STATUS,
  TARGET_COLUMNS,
  targetKeyColumns,
  TARGETS_VIEW_OPTIONS,
  targetsColumns,
  VALUE,
  WAGE,
  ABILITY,
  writeTargetsView,
  type TargetsView
} from '@/lib/viewPresets'
import '@/styles/targets.css'

const CATEGORIES: CandidateCategory[] = ['all', 'starter', 'rotation', 'prospect', 'free']

/** 보기 방식: 추천 순서(줄 카드, 처음 값)와 표(모든 값을 한 표로) */
const MODE_OPTIONS: readonly SegmentOption<'list' | 'table'>[] = [
  { value: 'list', label: '추천 순서', tip: '가장 추천하는 선수부터 한 명씩 한 줄로 봅니다.' },
  { value: 'table', label: '표', tip: '모든 값을 한 표로 보고 열마다 줄 세웁니다.' }
]

/** "계약 만료 임박"으로 보는 기간 */
const EXPIRING_MONTHS = 12
/** 게임에 한 번에 묻는 선수 수 */
const MARKET_BATCH = 30

const text = (raw: string): CellValue => ({ raw, num: null })
const number = (value: number | null, raw?: string): CellValue => (value === null ? { raw: '', num: null } : { raw: raw ?? String(value), num: value })

/** 정렬할 수가 있는 글자 칸. 수를 모르면 글자만 */
const sortable = (raw: string | undefined, num: number | undefined): CellValue => ({ raw: raw ?? '', num: raw && num !== undefined ? num : null })

/** 소속 구단이 없는 자유 계약 선수의 소속 글(세이브와 게임이 이 글로 알려 준다) */
const FREE_AGENT = CATEGORY_LABEL.free

/** 몸값·주급을 게임에 묻는 기능이 켜지는 플러그인 버전과 기능 이름(꺼졌을 때 그 자리에서 까닭을 말한다) */
const MARKET_GATE = PLUGIN_GATES.find((gate) => gate.version === MARKET_PLUGIN) ?? { version: MARKET_PLUGIN, feature: '몸값, 주급, 나라와 구단 이름' }

/** 줄은 선수 고유 번호(uid)로 가리킨다(idx 칸이 그 번호다). 결과를 다시 받아 순서가 바뀌어도 같은 선수의 줄이다 */
function toRow(row: CandidateRow, market: PlayerMarket | undefined): PlayerRow {
  const end = row.contractEnd ?? market?.contractEnd
  const cells: Record<string, CellValue> = {
    [NAME.header]: text(row.name),
    [RECO.header]: number(row.recommend.total, String(Math.round(row.recommend.total))),
    [KIND.header]: text(row.categories.length > 0 ? row.categories.map((category) => CATEGORY_LABEL[category]).join(', ') : '어느 유형에도 들지 않음'),
    [SCORE.header]: number(row.score, String(Math.round(row.score))),
    // 표의 "주전 대비"는 설명 문장과 같은 기준(비교 적합도 - 주전 기준)이다. 화면 적합도끼리의 차이는 칸의 마우스 설명으로만 보여 준다(5회차)
    [GAP.header]: number(row.gapEff, row.gapEff === null ? '' : signed(row.gapEff)),
    [AGE.header]: number(row.age),
    [POSITION.header]: text(row.position),
    // 소속을 모르면 빈 칸이고 표가 '정보 없음'으로 그린다(자유 계약 선수의 '없음'은 칸을 그릴 때 가른다)
    [CLUB.header]: text(row.club || market?.club || ''),
    // 정렬은 어느 쪽이든 같은 기준 몸값(파운드)으로 한다
    [VALUE.header]: market?.value
      ? sortable(shortRange(market.value), market.valueSort ?? row.value ?? undefined)
      : row.value !== null
        ? { raw: pounds(row.value), num: row.value }
        : text(''),
    [WAGE.header]: market?.wage
      ? sortable(market.wage.replace(/^주급\s*/, ''), market.wageSort ?? row.wage ?? undefined)
      : row.wage !== null
        ? { raw: pounds(row.wage), num: row.wage }
        : text(''),
    [CONTRACT.header]: end ? { raw: `${end.year}.${end.month}.${end.day}`, num: end.year * 10000 + end.month * 100 + end.day } : text(''),
    [STATUS.header]: text(row.squadStatus),
    [NATION.header]: text(row.nation || market?.nation || ''),
    [ABILITY.header]: number(row.ca),
    [POTENTIAL.header]: number(row.pa)
  }
  for (const { column, index } of ATTRIBUTE_COLUMNS) cells[column.header] = number(row.attributes[index] ?? null)
  return { idx: row.uid, name: row.name, cells }
}

/** 값이 원래 없는 자유 계약 선수의 칸(소속, 주급, 계약 만료, 입지)에 쓰는 낱말 '없음' */
const NONE_FOR_FREE: ReadonlySet<string> = new Set(['club', 'wage', 'contractEnd', 'squadStatus'])

/** 미리보기 장면 ?pick=번호는 영입 후보가 처음 줄을 받았을 때 한 번만 연다(그 뒤에 닫은 창을 다시 열지 않는다) */
let scenePickHandled = false

/**
 * 세이브에 든 모든 구단의 선수를 고른 역할의 점수로 줄 세우고, 내 팀 주전과 견주어 유형별로 보여 준다.
 * 계산은 메인 프로세스가 한다(선수가 10만 명쯤이라 화면으로 다 가져오지 않는다).
 * 보기 방식은 둘이다. '추천 순서'(처음 값)는 왼쪽에서 자리와 조건을 고르고 오른쪽에서 가장 추천하는 선수의 띠와 줄 카드를 본다.
 * '표'는 표 위가 네 줄이다: 맥락 줄(보강할 자리와 기준 주전), 유형 칩과 열 보기와 찾기, 조건 줄, 접힌 점수 풀이.
 * 두 보기는 같은 저장소(유형, 조건, 자리)를 읽으므로 보기를 바꿔도 고른 것이 그대로다.
 */
export function Targets(props: {
  /** 자료가 바뀌면 달라지는 글자(다시 읽을 때를 안다) */
  dataKey: string
  link: LinkStatus
  settings: Settings
  /** 연결 화면을 연다(빈 화면의 단추) */
  onConnect: () => void
}) {
  const { dataKey, link, settings, onConnect } = props
  /** 주 전술과 쓰는 역할 목록(전술판, 스쿼드, 대시보드와 같은 전술) */
  const tactics = useMemo(() => tacticContextOf(settings, link.data.save?.path), [settings, link.data.save?.path])
  // 고른 유형·조건·정렬은 화면 밖 저장소가 가진다: 다른 화면에 갔다 와도, 게임이 3분마다 값을 다시 보내도 그대로다.
  // 보강할 자리는 스쿼드와 함께 쓰는 자리 저장소(slotStore)가, 열린 선수는 화면마다 열린 선수(playerPanel)가 가진다
  const [screen, patch] = useScreen(targetsScreen)
  const { view: mode, roleId, category, maxAge, onlyEligible, includeUnknownClub, expiringSoon, search, sort } = screen
  const choice = useSlotChoice()
  const request = usePanel('targets')
  const openUid = request?.uid ?? null
  const linkView = useLinkView(link)
  /** 내 팀을 아직 모를 때 빈 화면의 단추는 연결 단추와 같은 말('내 팀 확인')이다. 누르면 그대로 연결 화면이 열린다 */
  const connectLabel = linkView.kind === 'noTeam' ? '내 팀 확인' : '세이브 고르기'
  /** 전술 분석에 쓰는 내 선수 표 */
  const [squadSnap, setSquadSnap] = useState<SquadResult | null>(null)
  const [squadLoaded, setSquadLoaded] = useState(false)
  const [result, setResult] = useState<CandidateResult | null>(null)
  const [loading, setLoading] = useState(true)
  /** 열 보기(요약, 능력치, 모든 열): 이 PC에 기억한 것으로 시작한다 */
  const [view, setView] = useState<TargetsView>(readTargetsView)
  /** 게임에서 받은 몸값·주급·계약(선수 번호별). 받는 대로 채워진다 */
  const [market, setMarket] = useState<Map<number, PlayerMarket>>(new Map())
  const [marketNote, setMarketNote] = useState('')
  const asked = useRef(new Set<number>())
  /** 추천 순서 보기: 자리 카드를 모두 펼쳤는가, 계산 방법 창이 열려 있는가(표 보기의 창은 점수 풀이가 따로 연다) */
  const [allSlots, setAllSlots] = useState(false)
  const [methodOpen, setMethodOpen] = useState(false)

  // 다른 세이브를 적용했으면 기억해 둔 선택과 표의 보던 자리를 비운다(선수 번호가 다른 사람을 가리킬 수 있다)
  const savePath = link.data.save?.path ?? ''
  useEffect(() => {
    targetsScreen.scope(savePath)
    scopeTable('targets', savePath)
  }, [savePath])

  // 내 선수 표를 받아 전술 분석을 만든다(전술판과 같은 계산)
  useEffect(() => {
    let alive = true
    void api.worldSquad().then((loaded) => {
      if (!alive) return
      setSquadSnap(loaded)
      setSquadLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [dataKey])

  const analysis = useMemo(
    () =>
      squadSnap?.ok
        ? analyseTactic({
            rows: squadSnap.rows,
            columns: squadSnap.columns,
            today: squadSnap.today,
            tactic: tactics.tactic,
            catalog: tactics.catalog,
            roleWeights: settings.roleWeights,
            norms: squadSnap.roleNorms
          })
        : null,
    [squadSnap, tactics.tactic, tactics.catalog, settings.roleWeights]
  )

  // 보강할 자리: 자리 저장소에서 읽는다(스쿼드와 같은 자리). 처음에는 보강이 가장 급한 자리다. 같은 포지션·역할의 자리(중앙 수비 두 자리 등)는 한 묶음이라 칸 하나다.
  // 낡은 참조(전술이 바뀜)면 가장 급한 자리를 열고 한 줄로 알린다
  const slotScope = tactics.slotScope
  const slot = analysis ? resolveSlot(choice, analysis.groups, analysis.groupsByNeed, slotScope) : { group: null, stale: false }
  const activeSlot = slot.group
  // 역할만 골라 찾을 때의 역할: 기억해 둔 역할이 지금 쓰는 역할 목록에 없으면(다른 역할 체계에서 고른 값) 목록의 첫 역할
  const roleGroups = useMemo(() => referenceRoleGroups(tactics.catalog), [tactics.catalog])
  const pickedRole = referenceRoleOf(tactics.catalog, roleId)
  const queryRole = activeSlot ? activeSlot.roleId : pickedRole
  const slotIndex = activeSlot ? activeSlot.slots[0] : -1
  /** 찾는 대상의 이름: 역할만 고르면 그 역할, 자리면 옛 14역할은 그 역할이고 FM26 역할은 자리(두 국면의 역할을 함께 본 값이라 역할 하나로 부를 수 없다) */
  const roleName = tactics.catalog.role(queryRole)?.label ?? ''
  const subjectName = activeSlot && !tactics.legacy ? `${POSITION_LABEL[activeSlot.position]} 자리` : roleName
  /** 찾는 대상의 주요 능력치: 자리면 두 국면의 역할을 비중으로 섞은 것, 역할만 고르면 그 역할 하나의 것 */
  const subjectKeys = useMemo(
    () => (activeSlot ? profileKeyAttributes(tactics.catalog, activeSlot.profile, settings.roleWeights) : roleKeyAttributes(tactics.catalog, queryRole, settings.roleWeights)),
    [activeSlot, queryRole, tactics.catalog, settings.roleWeights]
  )

  const tableColumns = useMemo(
    () => targetsColumns(view, { all: TARGET_COLUMNS, key: view === 'attributes' ? targetKeyColumns(subjectKeys) : [] }),
    [view, subjectKeys]
  )
  // 보이지 않게 된 열로 정렬해 두었으면 정렬을 푼다(안 보이는 기준으로 줄이 섞여 보이지 않게). 보강할 자리가 정해지기 전에는 그 자리 역할의
  // 주요 능력치 열이 아직 정해지지 않았으므로(임시 열 목록이다) 검사하지 않는다: 다른 화면에 갔다 다시 열 때 임시 목록으로 검사하면
  // 자리 역할의 능력치로 줄 세운 정렬이 풀리고 표가 맨 위로 간다
  useEffect(() => {
    if (!squadLoaded) return
    if (sort && !tableColumns.some((column) => column.header === sort.header)) patch({ sort: null })
  }, [squadLoaded, sort, tableColumns, patch])

  const query: CandidateQuery = useMemo(
    () => ({
      roleId: queryRole,
      category,
      maxAge: Number(maxAge) || null,
      onlyEligible,
      includeUnknownClub,
      search,
      expiringWithinMonths: expiringSoon ? EXPIRING_MONTHS : null,
      slot: slotIndex >= 0 ? slotQueryOf(tactics.tactic, settings, slotIndex) : null
    }),
    // 옛 전술은 포메이션과 자리별 역할로, 그 밖의 전술은 전술 그대로 묻는다(slotQueryOf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryRole, category, maxAge, onlyEligible, includeUnknownClub, search, expiringSoon, slotIndex, tactics.signature, settings.formation, settings.slotRoles]
  )

  useEffect(() => {
    // 전술 분석을 받기 전에는 묻지 않는다(자리가 정해지기 전의 결과가 잠깐 비치는 것을 막는다)
    if (!squadLoaded) return
    let alive = true
    setLoading(true)
    // 글자를 치는 동안에는 기다렸다가 한 번만 묻는다
    const timer = window.setTimeout(() => {
      void api.worldCandidates(query).then((next) => {
        if (!alive) return
        setResult(next)
        setLoading(false)
        // 표나 줄 카드에서 열어 둔 선수가 새 결과에도 있으면 그대로 둔다(3분마다 값을 다시 받아도 창이 닫히지 않는다). 걸러져 없어졌으면 닫는다.
        // 찾기 창이나 뒤로 가기로 연 선수는 후보가 아닐 수 있어 닫지 않는다
        const open = playerPanel.get().byRoute.targets
        if (open && (open.from === 'table' || open.from === 'list') && !next.rows.some((row) => row.uid === open.uid)) playerPanel.close('targets')
      })
    }, 180)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
    // 역할 가중치를 고치면 점수가 달라지므로 다시 묻는다
  }, [query, settings.roleWeights, dataKey, squadLoaded])

  // 게임이 바뀌면(다시 켬, 다른 세이브) 받아 둔 것을 버린다
  const marketKey = `${link.game.connected}|${link.game.pluginVersion}|${link.game.loaded}|${link.game.team}|${link.data.save?.path ?? ''}`
  useEffect(() => {
    asked.current = new Set()
    setMarket(new Map())
    setMarketNote('')
  }, [marketKey])

  // 보이는 선수들의 몸값·주급·계약을 게임에 조금씩 물어 채운다
  useEffect(() => {
    let alive = true
    const wanted = (result?.rows ?? []).map((row) => row.uid).filter((uid) => !asked.current.has(uid))
    if (wanted.length === 0) return
    void (async () => {
      for (let from = 0; from < wanted.length && alive; from += MARKET_BATCH) {
        const batch = wanted.slice(from, from + MARKET_BATCH)
        const answer = await api.worldMarket(batch)
        if (!alive) return
        setMarketNote(answer.ok ? '' : (answer.message ?? ''))
        if (answer.players.length > 0) {
          setMarket((before) => {
            const next = new Map(before)
            for (const player of answer.players) next.set(player.uid, player)
            return next
          })
        }
        if (!answer.ok) return
        for (const uid of batch) asked.current.add(uid)
      }
    })()
    return () => {
      alive = false
    }
  }, [result, marketKey])

  // 게임이 여자 선수라고 알려 준 줄은 뺀다(세이브에서는 성별을 가려내지 못한다)
  const candidates = useMemo(() => (result?.rows ?? []).filter((row) => !market.get(row.uid)?.female), [result, market])
  const rows = useMemo(() => candidates.map((row) => toRow(row, market.get(row.uid))), [candidates, market])
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort])
  const rowOf = useMemo(() => new Map(rows.map((row) => [row.idx, row])), [rows])
  /** 결과의 줄을 선수 고유 번호로 찾는다(표의 줄은 이 번호로 가리킨다) */
  const candidateOf = useMemo(() => new Map((result?.rows ?? []).map((row) => [row.uid, row])), [result])
  const selectedCandidate = openUid === null ? null : (candidateOf.get(openUid) ?? null)

  /**
   * 줄의 선수를 선수 정보 창으로 연다. 먼저 그릴 값(표 줄의 칸)과 기준 한 줄(고른 자리 역할로 본 이 선수와 지금 주전의 차이)을 함께 넘긴다.
   * 기준 한 줄의 차이는 표의 '주전 대비' 칸과 같은 값(gapEff)이다. 에디터에서 열 수 있다.
   * from은 어디서 열었는가다: 표의 줄(table)은 초점이 표에 남아 화살표로 줄을 옮기고, 줄 카드(list)는 창이 초점을 받아 Esc로 닫는다.
   */
  const openPlayer = (uid: number, from: OpenedFrom = 'table'): void => {
    const row = rowOf.get(uid)
    const candidate = candidateOf.get(uid)
    if (!row || !candidate) {
      playerPanel.open('targets', { uid, from, canEdit: true })
      return
    }
    const basis = targetBasis({
      roleLabel: subjectName,
      categories: candidate.categories,
      gapEff: candidate.gapEff,
      starterName: result?.ok ? (result.bench.starter?.name ?? null) : null,
      spread: result?.ok ? (result.norm?.sigma ?? null) : null,
      ...splitKeys(subjectKeys)
    })
    playerPanel.open('targets', { uid, seed: seedFromRow(row, TARGET_COLUMNS), basis, from, canEdit: true })
  }

  // 미리보기 장면 ?pick=번호: 그 선수의 창을 연 채로 시작한다(앱에서는 늘 아무 일도 없다)
  useEffect(() => {
    if (scenePickHandled || rows.length === 0) return
    scenePickHandled = true
    const uid = scenePickedUid()
    if (uid !== null && rowOf.has(uid)) openPlayer(uid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows])

  /** 사용자가 정렬이나 조건을 바꿨을 때만 바뀌는 열쇠: 바뀌면 표가 맨 위로 간다(게임이 값을 다시 보내거나 열 보기를 바꿔서는 바뀌지 않는다) */
  const resetKey = JSON.stringify([category, maxAge, onlyEligible, includeUnknownClub, expiringSoon, search, choice, roleId, sort])

  /** 추천 점수 칸(굵은 숫자와 등급 태그), 구단 엠블럼 칸, 값이 원래 없는 칸을 직접 그린다 */
  const renderCell = (col: ColumnInfo, row: PlayerRow): ReactNode | null => {
    const candidate = candidateOf.get(row.idx)
    if (!candidate) return null
    if (col.field === 'recommend') {
      const tier = { id: candidate.tier, label: RECOMMEND_TIER_LABEL[candidate.tier] }
      // 영입 현실성이 낮은 선수는 표에 표지를 달지 않고(사용자 요청), 등급이 왜 고려까지인지 마우스 설명에만 적는다
      const realism = candidate.recommend.realism.low
        ? ` ${REALISM_LABEL}: ${candidate.recommend.realism.reasons.join(' / ')}. 그래서 등급은 고려까지로 제한했습니다.`
        : ''
      return (
        <ScoreCell
          value={Math.round(candidate.recommend.total)}
          tag={{ text: tier.label, tone: TIER_TONE[tier.id] }}
          tip={`${tier.label}(${candidate.recommend.total}점).${realism} ${TERM_HELP.recommend}`}
        />
      )
    }
    const free = candidate.club === FREE_AGENT
    // 자유 계약 선수는 소속과 주급, 계약, 입지가 원래 없다: 값을 못 읽은 '정보 없음'과 달리 '없음'이다
    if (free && col.field && NONE_FOR_FREE.has(col.field) && (col.field === 'club' || !row.cells[col.header]?.raw)) {
      return (
        <span className="cell-empty" data-tip={`자유 계약 선수라 ${col.short} 값이 원래 없습니다`}>
          없음
        </span>
      )
    }
    if (col.field === 'club' && (candidate.clubUid || candidate.loanedTo)) {
      const name = row.cells[col.header]?.raw ?? candidate.club
      return (
        <span className="club-cell" data-tip={candidate.loanedTo ? `${name}(원 소속). 지금은 ${candidate.loanedTo}에서 임대로 뛰고 있습니다.` : name}>
          {candidate.clubUid ? <ClubLogo uid={candidate.clubUid} size={18} /> : null}
          <span>{name}</span>
          {candidate.loanedTo && <span className="tag">임대 중: {candidate.loanedTo}</span>}
        </span>
      )
    }
    if (col.field === 'starterGap') {
      // 내 팀에 이 자리 주전이 없으면 견줄 상대가 원래 없다('없음'). 있으면 풍선에 화면의 적합도끼리의 차이를 보인다
      if (candidate.gapEff === null || candidate.gap === null) {
        return (
          <span className="cell-empty" data-tip="내 팀에 이 자리 주전이 없어 견줄 수 없습니다">
            없음
          </span>
        )
      }
      return (
        <span data-tip={`화면에 보이는 적합도끼리는 ${signed(candidate.gap)}`}>
          {row.cells[col.header]?.raw}
        </span>
      )
    }
    return null
  }

  // 자유 계약 탭이 비었을 때 이유로 보여 줄 현재 능력 문턱(즉시 전력·로테이션의 문턱과 같다)
  const caGate = result?.ok ? benchmarkOf(result.bench.starter, result.norm ?? undefined).caGate : null
  // 로테이션 탭은 경계에 민감해서 어디서 시작하는지 숫자로 적는다
  const rotationLine = result?.ok ? rotationBoundaryLine(result.bench, result.norm ?? undefined) : null

  if (result && !result.ok) {
    return (
      <>
        <PageHead>
          <h1>영입 후보</h1>
        </PageHead>
        <div className="page-body">
          <EmptyState reason="first" title="아직 보여 줄 선수가 없습니다" body={result.message} action={{ label: connectLabel, onClick: onConnect, primary: true }} />
        </div>
      </>
    )
  }

  const gameOff = !link.game.connected
  const sourceLabel = link.data.source === 'game' ? '게임의 지금 값' : '세이브에 저장된 값'
  const matchedLine = result?.ok
    ? search.trim()
      ? `이름이 맞는 선수 ${result.matched.toLocaleString()}명`
      : (result.matched > result.rows.length
          ? `${result.matched.toLocaleString()}명 중 위에서 ${result.rows.length}명`
          : `${result.matched.toLocaleString()}명`) + (category === 'rotation' && rotationLine ? `, ${rotationLine}` : '')
    : ''
  /** 조건(나이, 체크 상자 셋)이 처음 값과 다른가: 다를 때만 '조건 모두 풀기'가 보인다 */
  const conditionsChanged = maxAge !== '' || !onlyEligible || includeUnknownClub || expiringSoon
  const slotValue = choice.kind === 'manual' ? MANUAL_SLOT : choice.kind === 'slot' && !slot.stale && activeSlot ? activeSlot.id : AUTO_SLOT
  const bench = result?.ok ? benchLine(result.bench, result.group?.slots ?? 1) : null

  /** 맥락 줄의 사실들: 보강 필요도(와 수준 태그), 낡은 자리를 바꿨다는 알림, 기준 주전 문장. 넘치면 뒤쪽부터 줄어든다 */
  const facts: ReactNode[] = []
  if (activeSlot) {
    facts.push(
      <span key="need" className="ctx-need" data-tip={`${activeSlot.label}(${activeSlot.roleLabel}). ${activeSlot.reason}`}>
        <span>
          필요도 <b className="num ctx-need-num">{Math.round(activeSlot.need)}</b>
        </span>
        <Tag tone={NEED_TONE[activeSlot.level]}>{activeSlot.levelLabel}</Tag>
      </span>
    )
  }
  if (slot.stale) facts.push(<span key="stale" className="ctx-note">{STALE_SLOT_NOTE}</span>)
  if (bench) facts.push(bench)

  /** 자리를 고른다: 자리 저장소에 넣으면 전술판과 스쿼드도 그 자리를 본다 */
  const pickSlot = (next: string): void => {
    if (next === AUTO_SLOT) slotStore.set({ kind: 'auto' })
    else if (next === MANUAL_SLOT) slotStore.set({ kind: 'manual' })
    else {
      const group = analysis?.groups.find((each) => each.id === next)
      if (group) slotStore.set({ kind: 'slot', ref: { scope: slotScope, index: group.slots[0] } })
    }
  }
  const resetConditions = (): void => patch({ maxAge: '', onlyEligible: true, includeUnknownClub: false, expiringSoon: false })
  const empty =
    result === null || (loading && candidates.length === 0) ? (
      <Loading busy what="영입 후보 목록" />
    ) : (
      <EmptyState
        reason="filtered"
        title="조건에 맞는 선수가 없습니다"
        body={
          category === 'free'
            ? `이 세이브에는 이 자리에 맞는 소속 없는 선수가 없습니다${caGate !== null ? `(현재 능력 ${Math.round(caGate)} 이상이고 적합도가 주전 수준 근처인 선수가 없음)` : ''}. 유형을 “전체”로 바꾸거나 역할·나이 조건을 풀어 보세요.`
            : '유형을 “전체”로 바꾸거나 역할·나이 조건을 풀어 보세요. 이름으로 찾으면 유형 자격과 상관없이 보여 줍니다.'
        }
        action={category === 'all' ? undefined : { label: '유형을 전체로 바꾸기', onClick: () => patch({ category: 'all' }) }}
      />
    )

  const pageHead = (
    <PageHead>
      <h1>영입 후보</h1>
      <span className="page-sub head-sub">{result?.saveName ? <MetaLine items={[`“${result.saveName}”의 모든 구단 선수`, sourceLabel]} /> : ''}</span>
      <Segmented label="보기 방식" options={MODE_OPTIONS} value={mode} onChange={(next) => patch({ view: next })} />
      {mode === 'list' && (
        <>
          <div className="spacer" />
          <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setMethodOpen(true)}>
            점수 계산 방법
          </button>
        </>
      )}
    </PageHead>
  )

  if (mode === 'list') {
    const side = analysis ? slotCards(analysis.groupsByNeed, activeSlot?.id ?? null, allSlots) : null
    const head = targetsHead({
      subject: activeSlot ? activeSlot.label : roleName,
      category,
      matched: result?.ok ? result.matched : 0,
      shown: candidates.length,
      better: betterCount(candidates),
      bench: result?.ok ? result.bench : { starter: null, backup: null },
      groupSlots: result?.ok ? (result.group?.slots ?? 1) : 1,
      search
    })
    return (
      <>
        {pageHead}
        <div className="tg-body">
          <TargetsSide
            cards={side ? side.cards : null}
            more={side ? side.more : 0}
            allSlots={allSlots}
            onAllSlots={setAllSlots}
            onPickSlot={(card) => pickSlot(card.id)}
            note={slot.stale ? STALE_SLOT_NOTE : null}
            manual={choice.kind === 'manual'}
            roleId={pickedRole}
            roleGroups={roleGroups}
            onRole={(next) => {
              patch({ roleId: next })
              if (analysis) pickSlot(MANUAL_SLOT)
            }}
            category={category}
            counts={result?.ok ? result.counts : null}
            onCategory={(next) => patch({ category: next })}
            maxAge={maxAge}
            onMaxAge={(next) => patch({ maxAge: next })}
            onlyEligible={onlyEligible}
            onOnlyEligible={(next) => patch({ onlyEligible: next })}
            expiringSoon={expiringSoon}
            onExpiringSoon={(next) => patch({ expiringSoon: next })}
            includeUnknownClub={includeUnknownClub}
            onIncludeUnknownClub={(next) => patch({ includeUnknownClub: next })}
            search={search}
            onSearch={(next) => patch({ search: next })}
            changed={conditionsChanged}
            onReset={resetConditions}
          />
          <div className="table-wrap tg-wrap">
            <TargetsList
              head={head}
              rows={candidates}
              market={market}
              sigma={result?.ok ? (result.norm?.sigma ?? null) : null}
              keys={subjectKeys}
              category={category}
              ranked={result?.ok ? (result.ranked ?? null) : null}
              openUid={openUid}
              // 열려 있는 선수를 다시 누르면 닫는다(스쿼드의 선수 목록과 같다)
              onOpen={(uid) => (openUid === uid ? playerPanel.close('targets') : openPlayer(uid, 'list'))}
              onMethod={() => setMethodOpen(true)}
              note={category === 'prospect' ? <p className="tg-head-note">{PROSPECT_UNCERTAINTY_LINE}</p> : undefined}
              empty={empty}
              resetKey={resetKey}
            />
            {/* 선수 정보 창: 1180px 이상에서는 목록 옆에 붙고, 좁으면 오른쪽에 얹힌다 */}
            <DrawerDock route="targets" dataKey={dataKey} />
          </div>
        </div>
        {result?.ok && (
          <RecommendMethodDialog
            open={methodOpen}
            onClose={() => setMethodOpen(false)}
            category={category}
            baseline={result.baseline ?? null}
            need={result.need ?? null}
            norm={result.norm ?? null}
          />
        )}
      </>
    )
  }

  return (
    <>
      {pageHead}

      <div className="targets-scroll">
        {/* ① 맥락 줄: 보강할 자리를 고르는 단추, 필요도, 기준 주전. 스쿼드와 같은 자리를 본다 */}
        <ContextLine
          label={analysis ? '보강할 자리' : '기준 역할'}
          help={`${termTip('need')} 자리를 고르면 그 자리의 주전과 두 번째 선수를 기준으로 후보를 찾고, 포지션과 역할이 같은 자리가 여럿이면 가장 약한 주전을 기준으로 합니다. 역할은 스쿼드 전술판에서 바꿀 수 있습니다.`}
          control={
            <>
              {analysis && (
                <SlotPicker
                  options={analysis.groupsByNeed.map((group) => ({
                    id: group.id,
                    label: group.label,
                    roleLabel: group.roleLabel,
                    need: group.need,
                    level: group.level,
                    levelLabel: group.levelLabel
                  }))}
                  value={slotValue}
                  onChange={pickSlot}
                />
              )}
              {activeSlot === null && (
                <label className="inline-field">
                  <span className="muted">역할</span>
                  <select className="field" value={pickedRole} onChange={(event) => patch({ roleId: event.target.value })}>
                    {roleGroups.map((group) => (
                      <optgroup key={group.id} label={group.label}>
                        {group.roles.map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              )}
            </>
          }
          facts={facts}
        />

        {/* ② 유형 칩(어떤 선수를 볼지), 열 보기(어떻게 볼지), 이 표에서 찾기 */}
        <div className="toolbar compact">
          <div className="chips" role="group" aria-label="유형">
            {CATEGORIES.map((each) => (
              <button key={each} className="chip" aria-pressed={category === each} data-tip={CATEGORY_HELP[each]} onClick={() => patch({ category: each })}>
                {CATEGORY_LABEL[each]}
                {result?.ok && <span className="num faint"> {result.counts[each].toLocaleString()}</span>}
              </button>
            ))}
          </div>
          <Segmented
            label="열 보기"
            options={TARGETS_VIEW_OPTIONS}
            value={view}
            onChange={(next) => {
              setView(next)
              writeTargetsView(next)
            }}
          />
          <label className="search-box">
            <Search size={15} />
            <input
              className="field"
              placeholder="이 표에서 찾기"
              aria-label="이 표에서 찾기"
              data-tip="이 표의 선수를 이름으로 찾습니다. 유형 자격과 상관없이 보여 줍니다."
              value={search}
              onChange={(event) => patch({ search: event.target.value })}
            />
          </label>
        </div>

        {/* ③ 조건 줄: 나이, 체크 상자 셋, 기본과 다를 때만 '조건 모두 풀기', 인원수, 범위 본보기 */}
        <div className="toolbar compact">
          <label className="inline-field">
            <NumberInput
              label="나이 상한"
              value={Number(maxAge) || null}
              min={15}
              max={45}
              allowEmpty
              placeholder="나이"
              width={76}
              onChange={(next) => patch({ maxAge: next === null ? '' : String(next) })}
            />
            <span className="muted">세 이하</span>
          </label>
          <label className="inline-field" data-tip={activeSlot ? '이 자리(포지션)를 뛸 수 있는 선수만 봅니다.' : '이 역할의 자리에서 뛸 수 있는 선수만 봅니다.'}>
            <input type="checkbox" checked={onlyEligible} onChange={(event) => patch({ onlyEligible: event.target.checked })} />
            <span>{activeSlot ? '이 자리를 뛸 수 있는 선수만' : '이 역할의 자리에서 뛸 수 있는 선수만'}</span>
          </label>
          <label className="inline-field" data-tip="세이브에서 소속 구단을 알아내지 못한 선수들입니다.">
            <input type="checkbox" checked={includeUnknownClub} onChange={(event) => patch({ includeUnknownClub: event.target.checked })} />
            <span>구단 모르는 선수도</span>
          </label>
          <label className="inline-field" data-tip="계약이 1년 안에 끝나는 선수만 봅니다. 이적료 없이, 또는 싸게 데려올 수 있는 선수들입니다.">
            <input type="checkbox" checked={expiringSoon} onChange={(event) => patch({ expiringSoon: event.target.checked })} />
            <span>계약 1년 이내만</span>
          </label>
          {conditionsChanged && (
            <button type="button" className="btn ghost" onClick={resetConditions}>
              조건 모두 풀기
            </button>
          )}
          {marketNote &&
            (gameOff ? (
              <span className="note-idle" data-tip={`${marketNote} 몸값과 주급은 세이브에 적힌 값(파운드)을 원화로 바꿔(${WON_RATE_TEXT}) 보여 줍니다. FM을 켜고 세이브를 불러오면 게임이 보여 주는 값으로 바뀝니다.`}>
                <span className="dot idle" aria-hidden="true" />
                {linkView.detail}
              </span>
            ) : link.game.pluginOld ? (
              <FeatureOffTag gate={MARKET_GATE} installed={link.game.pluginVersion} />
            ) : (
              <span className="note-idle" data-tip={marketNote}>
                <span className="dot idle" aria-hidden="true" />
                {marketNote}
              </span>
            ))}
          <div className="spacer" />
          <span className="page-sub num" data-tip={search.trim() ? '유형 자격과 상관없이 보여 줍니다' : CATEGORY_HELP[category]}>
            {matchedLine}
          </span>
          <RangeSample />
        </div>

        {/* ④ 접힌 점수 풀이: 선수가 바뀌면 접힌 채로 다시 시작한다 */}
        {result?.ok && (
          <RecommendPanel
            key={openUid ?? 'none'}
            row={selectedCandidate}
            category={category}
            baseline={result.baseline ?? null}
            need={result.need ?? null}
            ranked={result.ranked ?? null}
            norm={result.norm ?? null}
          />
        )}

        <div className="table-wrap">
          {result === null || (loading && rows.length === 0) || sorted.length === 0 ? (
            <div className="table-empty">{empty}</div>
          ) : (
            <PlayerTable
              id="targets"
              label="영입 후보 표"
              columns={tableColumns}
              rows={sorted}
              density={settings.density}
              pin={{ score: RECO.header }}
              sort={sort}
              onSort={(next) => patch({ sort: next })}
              resetKey={resetKey}
              openUid={openUid}
              onOpen={openPlayer}
              onClose={() => playerPanel.close('targets')}
              onCursor={(uid) => {
                // 창이 열려 있는 동안 화살표로 줄을 옮기면 창 안의 선수가 따라 바뀐다
                if (openUid !== null) openPlayer(uid)
              }}
              renderCell={renderCell}
            />
          )}
          {/* 표가 있는 화면이 선수 정보 창을 표 옆에 붙인다(1180px 이상. 좁으면 CSS가 오른쪽에 얹는다) */}
          <DrawerDock route="targets" dataKey={dataKey} />
        </div>
      </div>
    </>
  )
}
