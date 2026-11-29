import { PencilRuler, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FIELDS } from '@shared/fields'
import { keyAttributesOf } from '@shared/keyAttributes'
import { signed } from '@shared/numberFormat'
import { formatPounds as pounds, shortRange, WON_RATE_TEXT } from '@shared/playerView'
import { RECOMMEND_TIER_LABEL, REALISM_LABEL, TERM_HELP } from '@shared/recommend'
import { ROLE_BY_ID, ROLES } from '@shared/roles'
import { analyseTactic } from '@shared/tactic'
import type { LinkStatus } from '@shared/game'
import type { CellValue, ColumnInfo, PlayerRow, Settings, SquadResult } from '@shared/types'
import {
  benchLine,
  benchmarkOf,
  CATEGORY_HELP,
  rotationBoundaryLine,
  CATEGORY_LABEL,
  SAVE_ATTRIBUTE_ORDER,
  type CandidateCategory,
  type CandidateQuery,
  type CandidateResult,
  type CandidateRow,
  type PlayerMarket
} from '@shared/world'
import { api } from '@/api'
import { ClubLogo } from '@/components/ClubLogo'
import { MetaLine } from '@/components/MetaLine'
import { PlayerDrawer } from '@/components/PlayerDrawer'
import { PlayerTable, sortRows } from '@/components/PlayerTable'
import { RecommendPanel } from '@/components/RecommendPanel'
import { PageHead } from '@/components/shell/PageHead'
import { ScoreCell } from '@/components/table/ScoreCell'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { TIER_TONE } from '@/components/ui/Tag'
import { readPref, writePref } from '@/lib/localPref'
import { targetsScreen, useScreen } from '@/lib/screenState'
import { scopeTable } from '@/lib/table/tableState'
import '@/styles/targets.css'

const CATEGORIES: CandidateCategory[] = ['all', 'starter', 'rotation', 'prospect', 'free']

const info = (header: string, field: string, label: string, numeric: boolean): ColumnInfo => ({
  header, field, group: 'info', short: header, label, isAttr: false, numeric
})

const NAME = info('이름', 'name', '이름', false)
const KIND: ColumnInfo = { ...info('유형', 'candidateKind', '이 선수가 드는 유형(즉시 전력, 로테이션 자원, 유망주, 자유 계약)', false), width: 170 }
/** 이름 다음에 고정하는 대표 점수 칸: 굵은 숫자와 등급 태그(막대 없음)라 지금보다 좁다 */
const RECO: ColumnInfo = { ...info('추천 점수', 'recommend', TERM_HELP.recommend, true), width: 104 }
const SCORE = info('적합도', 'roleScore', TERM_HELP.fit, true)
const GAP = info(
  '주전 대비',
  'starterGap',
  '이 자리(역할) 내 주전과의 차이. 포지션 숙련과 나이를 감안한 비교 점수로 잰 값이라, 점수 풀이의 “주전보다 ○점 높습니다”와 같은 기준입니다. 칸에 마우스를 올리면 화면에 보이는 적합도끼리의 차이도 보입니다.',
  true
)
const AGE = info('나이', 'age', '나이', true)
const POSITION = info('포지션', 'position', '포지션', false)
const CLUB: ColumnInfo = { ...info('소속 구단', 'club', '소속 구단. 임대 중이면 원 소속 구단(이적료를 받는 쪽)입니다', false), width: 220 }
// 너비를 고정한다: 열 너비는 앞쪽 줄의 글자 수로 어림하는데, 게임이 범위로 적어 주는 몸값("170억 원 - 185억 원")은 나중에 도착해 더 길어서 잘렸다
const VALUE: ColumnInfo = {
  ...info(
    '몸값',
    'value',
    `게임이 보여 주는 몸값(스카우트하지 않은 선수는 범위가 넓다). 게임에 묻기 전이나 FM이 꺼져 있을 때는 세이브에 적힌 기준 몸값을 원화로 바꾼 값(${WON_RATE_TEXT})`,
    true
  ),
  width: 156
}
const WAGE: ColumnInfo = { ...info('주급', 'wage', `지금 받는 주급. 게임에 묻기 전이나 FM이 꺼져 있을 때는 세이브에 적힌 값을 원화로 바꾼 값(${WON_RATE_TEXT})`, true), width: 116 }
const STATUS = info('입지', 'squadStatus', '계약에 적힌 팀 내 입지(구단이 약속한 역할)', false)
const CONTRACT = info('계약 만료', 'contractEnd', '계약이 끝나는 날', true)
const NATION = info('국적', 'nation', '국적', false)
const ABILITY = info('현재 능력', 'ability', '현재 능력 (1~200)', true)
const POTENTIAL = info('잠재 능력', 'potential', '잠재 능력 (1~200)', true)

/** 게임 화면에 보이는 능력치 열들: 기술 → 정신 → 신체 → 골키퍼 */
const ATTRIBUTE_COLUMNS: Array<{ column: ColumnInfo; index: number }> = FIELDS.filter((field) => field.isAttr).map((field) => ({
  column: { header: field.label, field: field.id, group: field.group, short: field.short, label: field.label, isAttr: true, numeric: true },
  index: SAVE_ATTRIBUTE_ORDER.indexOf(field.id as (typeof SAVE_ATTRIBUTE_ORDER)[number])
}))

/** 이름·추천 점수 다음에 데려오는 데 드는 것(소속 구단, 몸값, 주급)을 먼저 보여 준다(사용자 요청) */
const LEAD: ColumnInfo[] = [NAME, RECO, CLUB, VALUE, WAGE, KIND, SCORE, GAP]
const TRAIL: ColumnInfo[] = [AGE, POSITION, CONTRACT, STATUS, NATION, ABILITY, POTENTIAL]

const COLUMNS: ColumnInfo[] = [...LEAD, ...TRAIL, ...ATTRIBUTE_COLUMNS.map((each) => each.column)]

const ATTRIBUTE_BY_ID = new Map(ATTRIBUTE_COLUMNS.map((each) => [each.column.field, each.column]))

/**
 * "주요 능력치만" 볼 때의 열: 고른 역할에서 가중치가 걸린 능력치(핵심 → 도움, 무거운 것부터)를 점수 열 바로 뒤에 놓는다.
 * 능력치 열이 30개 넘게 이어지면 표를 옆으로 한참 밀어야 하고 어느 것이 이 자리에 중요한지 보이지 않았다.
 */
function keyColumns(roleId: string, overrides: Settings['roleWeights']): ColumnInfo[] {
  const keys: ColumnInfo[] = []
  for (const key of keyAttributesOf(roleId, overrides)) {
    const column = ATTRIBUTE_BY_ID.get(key.id)
    if (column) {
      keys.push({
        ...column,
        group: key.core ? 'key' : 'support',
        hint: `${column.label}: 이 역할의 ${key.core ? '핵심' : '도움'} 능력치(가중치 ${key.weight})`
      })
    }
  }
  return [...LEAD, ...keys, ...TRAIL]
}

/** "주요 능력치만" 보기를 이 PC에 기억해 두는 이름(브라우저 저장소. 못 읽으면 켠 채로 시작한다) */
const KEY_ONLY_STORE = 'fmb.targets.keyOnly'

const readKeyOnly = (): boolean => readPref(KEY_ONLY_STORE, (raw) => raw !== 'false', true)
const writeKeyOnly = (on: boolean): void => writePref(KEY_ONLY_STORE, on ? 'true' : 'false')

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

/** 이 화면이 이미 적용한 전술판의 자리 요청(화면을 옮겼다 돌아와도 같은 요청을 다시 적용해 고른 자리를 덮지 않는다) */
let appliedSlotRequest = 0

/**
 * 세이브에 든 모든 구단의 선수를 고른 역할의 점수로 줄 세우고, 내 팀 주전과 견주어 유형별로 보여 준다.
 * 계산은 메인 프로세스가 한다(선수가 10만 명쯤이라 화면으로 다 가져오지 않는다).
 */
export function Targets(props: {
  /** 자료가 바뀌면 달라지는 글자(다시 읽을 때를 안다) */
  dataKey: string
  link: LinkStatus
  settings: Settings
  onEdit: (uid: number) => void
  onGoHome: () => void
  /** 스쿼드 전술판에서 고른 자리(있으면 그 자리로 연다) */
  slotRequest?: { formation: string; index: number; at: number } | null
}) {
  const { dataKey, link, settings, onEdit, onGoHome, slotRequest } = props
  // 고른 유형·조건·정렬·열린 선수는 화면 밖 저장소가 가진다: 다른 화면에 갔다 와도, 게임이 3분마다 값을 다시 보내도 그대로다
  const [screen, patch] = useScreen(targetsScreen)
  const { roleId, slotChoice, category, maxAge, onlyEligible, includeUnknownClub, expiringSoon, search, sort, openUid } = screen
  const setRoleId = (value: string): void => patch({ roleId: value })
  const setSlotChoice = (value: number | 'manual' | 'auto'): void => patch({ slotChoice: value })
  /** 전술 분석에 쓰는 내 선수 표 */
  const [squadSnap, setSquadSnap] = useState<SquadResult | null>(null)
  const [squadLoaded, setSquadLoaded] = useState(false)
  const [result, setResult] = useState<CandidateResult | null>(null)
  const [loading, setLoading] = useState(true)
  /** 고른 역할의 주요 능력치만 볼지(끄면 모든 능력치) */
  const [keyOnly, setKeyOnly] = useState(readKeyOnly)
  /** 게임에서 받은 몸값·주급·계약(선수 번호별). 받는 대로 채워진다 */
  const [market, setMarket] = useState<Map<number, PlayerMarket>>(new Map())
  const [marketNote, setMarketNote] = useState('')
  const asked = useRef(new Set<number>())

  // 다른 세이브를 적용했으면 기억해 둔 선택과 표의 보던 자리를 비운다(선수 번호가 다른 사람을 가리킬 수 있다)
  const savePath = link.data.save?.path ?? ''
  useEffect(() => {
    targetsScreen.scope(savePath)
    scopeTable('targets', savePath)
  }, [savePath])

  // 내 선수 표를 받아 전술 분석을 만든다(스쿼드 전술판과 같은 계산)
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
            formation: settings.formation,
            slotRoles: settings.slotRoles,
            roleWeights: settings.roleWeights,
            norms: squadSnap.roleNorms
          })
        : null,
    [squadSnap, settings.formation, settings.slotRoles, settings.roleWeights]
  )

  // 전술판에서 "이 자리 영입 후보 보기"로 왔으면 그 자리를 연다(새 요청만: 다른 화면에 갔다 와서 같은 요청을 다시 적용하면 고른 자리가 덮인다)
  useEffect(() => {
    if (!slotRequest || slotRequest.at <= appliedSlotRequest) return
    appliedSlotRequest = slotRequest.at
    if (slotRequest.formation === settings.formation) setSlotChoice(slotRequest.index)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotRequest?.at])

  // 처음에는 보강이 가장 급한 자리로 연다. 같은 포지션·역할의 자리(중앙 수비 두 자리 등)는 한 그룹이라 칸 하나다
  const activeSlot = analysis
    ? slotChoice === 'manual'
      ? null
      : slotChoice === 'auto'
        ? analysis.groupsByNeed[0]
        : (analysis.groups.find((group) => group.slots.includes(slotChoice)) ?? analysis.groupsByNeed[0])
    : null
  const queryRole = activeSlot ? activeSlot.roleId : roleId
  const slotIndex = activeSlot ? activeSlot.slots[0] : -1

  const tableColumns = useMemo(
    () => (keyOnly ? keyColumns(queryRole, settings.roleWeights) : COLUMNS),
    [keyOnly, queryRole, settings.roleWeights]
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
      slot: slotIndex >= 0 ? { formation: settings.formation, slotRoles: settings.slotRoles, index: slotIndex } : null
    }),
    [queryRole, category, maxAge, onlyEligible, includeUnknownClub, search, expiringSoon, slotIndex, settings.formation, settings.slotRoles]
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
        // 열어 둔 선수가 새 결과에도 있으면 그대로 둔다(3분마다 값을 다시 받아도 창이 닫히지 않는다). 걸러져 없어졌으면 닫는다
        const open = targetsScreen.get().openUid
        if (open !== null && !next.rows.some((row) => row.uid === open)) targetsScreen.set({ openUid: null })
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
  const rows = useMemo(
    () => (result?.rows ?? []).filter((row) => !market.get(row.uid)?.female).map((row) => toRow(row, market.get(row.uid))),
    [result, market]
  )
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort])
  /** 결과의 줄을 선수 고유 번호로 찾는다(표의 줄은 이 번호로 가리킨다) */
  const candidateOf = useMemo(() => new Map((result?.rows ?? []).map((row) => [row.uid, row])), [result])
  const selected = openUid === null ? null : (rows.find((row) => row.idx === openUid) ?? null)
  const selectedCandidate = openUid === null ? null : (candidateOf.get(openUid) ?? null)
  const close = (): void => patch({ openUid: null })

  /** 사용자가 정렬이나 조건을 바꿨을 때만 바뀌는 열쇠: 바뀌면 표가 맨 위로 간다(게임이 값을 다시 보내서는 바뀌지 않는다) */
  const resetKey = JSON.stringify([category, maxAge, onlyEligible, includeUnknownClub, expiringSoon, search, slotChoice, roleId, sort])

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
          <EmptyState reason="first" title="아직 보여 줄 선수가 없습니다" body={result.message} action={{ label: '세이브 고르기', onClick: onGoHome, primary: true }} />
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

  return (
    <>
      <PageHead>
        <h1>영입 후보</h1>
        <span className="page-sub head-sub">
          {result?.saveName ? <MetaLine items={[`“${result.saveName}”의 모든 구단 선수`, sourceLabel]} /> : ''}
        </span>
        <div className="spacer" />
        {result?.ok && <span className="page-sub num">{benchLine(result.bench, result.group?.slots ?? 1)}</span>}
      </PageHead>

      <div className="targets-scroll">
        {analysis && (
          <div className="slot-bar">
            <div className="slot-picker" role="group" aria-label="보강할 자리">
              <span className="slot-title">
                <strong>보강할 자리</strong>
                <span className="faint">숫자는 보강 필요도</span>
              </span>
              {analysis.groupsByNeed.map((each) => (
                <button
                  key={each.id}
                  className={`slot-chip ${each.level}`}
                  aria-pressed={activeSlot?.id === each.id}
                  title={`${each.label}(${each.roleLabel}). ${TERM_HELP.need} ${each.reason}`}
                  aria-label={`${each.label}, 보강 필요도 ${Math.round(each.need)} ${each.levelLabel}`}
                  onClick={() => setSlotChoice(each.slots[0])}
                >
                  <span className="slot-chip-name">{each.label}</span>
                  <span className="slot-chip-need">
                    <b className="num">{Math.round(each.need)}</b> <em>{each.levelLabel}</em>
                  </span>
                </button>
              ))}
              <button
                className="slot-chip manual"
                aria-pressed={activeSlot === null}
                title="전술과 상관없이 아무 역할이나 골라 찾습니다."
                onClick={() => setSlotChoice('manual')}
              >
                직접 고르기
              </button>
              <details className="slot-more">
                <summary>자세히</summary>
                <div className="slot-more-body">
                  <p>
                    {analysis.formation.label} 전술에서 보강 필요도가 높은 자리부터 늘어놓았습니다. 자리를 고르면 그 자리의 주전과 두 번째 선수를 기준으로 후보를 찾고, 같은
                    포지션·역할의 자리가 여럿이면 가장 약한 주전을 기준으로 합니다. 역할은 스쿼드 전술판에서 바꿀 수 있습니다.
                  </p>
                  {activeSlot && (
                    <p>
                      <b>
                        {activeSlot.label}({activeSlot.roleLabel})
                      </b>
                      : {activeSlot.reason}
                    </p>
                  )}
                  <p className="muted">
                    지금 유형 “{CATEGORY_LABEL[category]}”: {CATEGORY_HELP[category]}.
                  </p>
                  {gameOff && (
                    <p className="muted">
                      게임이 꺼져 있어 몸값과 주급은 세이브에 적힌 값(파운드)을 원화로 바꿔({WON_RATE_TEXT}) 보여 줍니다. FM을 켜고 세이브를 불러오면 게임이 보여 주는 값으로 바뀝니다.
                    </p>
                  )}
                </div>
              </details>
            </div>
          </div>
        )}
        <div className="toolbar compact">
          {activeSlot === null && (
            <label className="inline-field">
              <span className="muted">역할</span>
              <select className="field" value={roleId} onChange={(event) => setRoleId(event.target.value)}>
                {ROLES.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {activeSlot && (
            <span className="page-sub" title={activeSlot.reason}>
              역할: {ROLE_BY_ID[activeSlot.roleId]?.label}
            </span>
          )}
          <div className="chips" role="group" aria-label="유형">
            {CATEGORIES.map((each) => (
              <button
                key={each}
                className="chip"
                aria-pressed={category === each}
                title={CATEGORY_HELP[each]}
                onClick={() => patch({ category: each })}
              >
                {CATEGORY_LABEL[each]}
                {result?.ok && <span className="num faint"> {result.counts[each].toLocaleString()}</span>}
              </button>
            ))}
          </div>
          <label className="inline-field">
            <input
              className="field num"
              type="number"
              min={15}
              max={45}
              placeholder="나이"
              aria-label="나이 상한"
              value={maxAge}
              onChange={(event) => patch({ maxAge: event.target.value })}
              style={{ width: 76 }}
            />
            <span className="muted">세 이하</span>
          </label>
          <label className="search-box">
            <Search size={15} />
            <input
              className="field"
              placeholder="이름으로 찾기"
              aria-label="이름으로 찾기"
              value={search}
              onChange={(event) => patch({ search: event.target.value })}
            />
          </label>
        </div>
        <div className="toolbar compact">
          <label className="inline-field" title={activeSlot ? '이 자리(포지션)를 뛸 수 있는 선수만 봅니다.' : '이 역할의 자리에서 뛸 수 있는 선수만 봅니다.'}>
            <input type="checkbox" checked={onlyEligible} onChange={(event) => patch({ onlyEligible: event.target.checked })} />
            <span>{activeSlot ? '이 자리를 뛸 수 있는 선수만' : '이 역할의 자리에서 뛸 수 있는 선수만'}</span>
          </label>
          <label className="inline-field" title="세이브에서 소속 구단을 알아내지 못한 선수들입니다.">
            <input type="checkbox" checked={includeUnknownClub} onChange={(event) => patch({ includeUnknownClub: event.target.checked })} />
            <span>구단 모르는 선수도</span>
          </label>
          <label className="inline-field" title="계약이 1년 안에 끝나는 선수만 봅니다. 이적료 없이, 또는 싸게 데려올 수 있는 선수들입니다.">
            <input type="checkbox" checked={expiringSoon} onChange={(event) => patch({ expiringSoon: event.target.checked })} />
            <span>계약 1년 이내만</span>
          </label>
          <label
            className="inline-field"
            title="고른 역할에서 점수에 쓰는 능력치(핵심, 도움)만 점수 열 바로 뒤에 보여 줍니다. 끄면 모든 능력치를 게임 화면 순서로 봅니다. 역할 가중치는 설정에서 고칩니다."
          >
            <input
              type="checkbox"
              checked={keyOnly}
              onChange={(event) => {
                setKeyOnly(event.target.checked)
                writeKeyOnly(event.target.checked)
              }}
            />
            <span>이 역할의 주요 능력치만</span>
          </label>
          {marketNote &&
            (gameOff ? (
              <span className="note-idle" title={marketNote}>
                <span className="dot idle" aria-hidden="true" />
                FM이 꺼져 있어 세이브 값으로 보여 줍니다
              </span>
            ) : (
              <span className="note-warn">{marketNote}</span>
            ))}
          <div className="spacer" />
          <span className="page-sub num" title={search.trim() ? '유형 자격과 상관없이 보여 줍니다' : CATEGORY_HELP[category]}>
            {matchedLine}
          </span>
        </div>

        {result?.ok && (
          <RecommendPanel
            row={selectedCandidate}
            category={category}
            baseline={result.baseline ?? null}
            need={result.need ?? null}
            ranked={result.ranked ?? null}
            norm={result.norm ?? null}
          />
        )}

        <div className="table-wrap">
          {result === null || (loading && rows.length === 0) ? (
            <div className="table-empty">
              <Loading busy what="영입 후보 목록" />
            </div>
          ) : sorted.length === 0 ? (
            <div className="table-empty">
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
            </div>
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
              onOpen={(uid) => patch({ openUid: uid })}
              onClose={close}
              renderCell={renderCell}
            />
          )}
          {selected && (
            <PlayerDrawer
              columns={COLUMNS}
              row={selected}
              uid={selected.idx}
              onClose={close}
              action={
                <button className="btn" onClick={() => onEdit(selected.idx)}>
                  <PencilRuler size={15} />
                  에디터에서 열기
                </button>
              }
            />
          )}
        </div>
      </div>
    </>
  )
}
