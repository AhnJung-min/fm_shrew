/**
 * 고정 세이브를 앱과 같은 길로 열고, 포메이션의 자리 묶음마다 후보 찾기 요청을 만들고, 한 세계의 기준 결과 재료(Capture)를 모은다.
 * 기준 결과 대조(tests/baseline.test.ts), 사다리(tests/ladder.test.ts), 민감도 검사(tests/sensitivity.test.ts)가 함께 쓴다.
 * 역할 가중치는 언제나 기본값이고 사용자 설정은 읽지 않는다. 이름 저장소는 임시 폴더를 쓴다.
 *
 * 세계는 카탈로그와 전술 두 가지로 정해 연다(BaselineSetup).
 * - 옛 14역할(LEGACY_SETUP): 카탈로그를 LEGACY_CATALOG로 못 박는다. 앞으로 기본 카탈로그(DEFAULT_CATALOG)가 무엇이 되어도 옛 기준 결과가 그대로여야 하므로
 *   이 파일은 catalogs.ts의 기본값을 읽지 않는다. 분석과 후보 찾기는 옛 꼴(포메이션과 자리별 역할)로 묻는다.
 * - FM26(FM26_SETUP): FM26 카탈로그와, 포메이션마다 프리셋 전술(칸 종류의 기본 역할, 공 소유 시 비중은 대장의 기본값). { tactic, index } 꼴로 묻는다.
 * 사다리(tests/helpers/ladder.ts)는 같은 틀로 단계마다 카탈로그와 전술을 바꿔 연다.
 * 선수 번호가 든 결과 파일(기준 결과, 사다리)을 쓰기 전에는 assertNotCommittable로 경로를 본다(저장소 안에서 git이 무시하지 않는 곳이면 멈춘다).
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { DashboardService } from '../../src/main/dashboardService'
import { SeasonService } from '../../src/main/seasonService'
import { WorldService } from '../../src/main/worldService'
import { FM26_CATALOG } from '../../src/shared/catalogFm26'
import { FORMATIONS } from '../../src/shared/formations'
import { LEGACY_CATALOG, type RoleCatalog } from '../../src/shared/roleCatalog'
import { analyseTactic, type NeedLevelId, type SlotGroup, type TacticAnalysis } from '../../src/shared/tactic'
import { presetTactic, type Tactic } from '../../src/shared/tacticModel'
import { type CandidateCategory, type CandidateQuery } from '../../src/shared/world'
import { r1, type Json } from './baselineDiff'

/** 후보 찾기의 탭 다섯(화면의 차례) */
export const CAPTURE_TABS: readonly CandidateCategory[] = ['starter', 'rotation', 'prospect', 'free', 'all']
/** 기준 결과에 적는 탭마다 앞쪽 인원 */
export const CAPTURE_TOP = 30
/** 대시보드 목록을 뽑는 포메이션 */
const BOARD_FORMATION = '4-2-3-1'

/** 세계를 여는 틀: 쓰는 카탈로그와, 포메이션마다 쓰는 전술 */
export interface BaselineSetup {
  /** 이 세계가 쓰는 역할 카탈로그 */
  catalog: RoleCatalog
  /** 포메이션마다 쓰는 전술(스쿼드 결과의 기준 분포와 대시보드가 이것을 따른다). 없으면 옛 꼴(포메이션과 자리별 역할)로 묻는다: 옛 14역할만 된다 */
  tacticOf?: (formation: string) => Tactic
}

/** 옛 14역할. 카탈로그를 못 박고 옛 꼴로 묻는다(기준 결과 FMB_BASELINE, FMB_BASELINE_EXACT) */
export const LEGACY_SETUP: BaselineSetup = { catalog: LEGACY_CATALOG }

/** FM26. 프리셋 5개를 기본 역할과 기본 비중으로 쓴다(기준 결과 FMB_BASELINE_FM26, FMB_BASELINE_FM26_EXACT) */
export const FM26_SETUP: BaselineSetup = { catalog: FM26_CATALOG, tacticOf: (formation) => presetTactic(formation, FM26_CATALOG) }

export interface BaselineWorld {
  ws: WorldService
  dash: DashboardService
  /** 대시보드가 읽는 설정 가운데 바뀌는 것(포메이션) */
  state: { formation: string }
  /** 세이브를 읽는 데 걸린 ms */
  readMs: number
  /** 세계를 연 틀 */
  setup: BaselineSetup
}

/** 세이브 하나를 적용하고 주급 모델까지 준비한 세계를 만든다(읽는 데 4초쯤 걸린다). 틀을 주지 않으면 옛 14역할이다 */
export async function openBaselineWorld(save: string, team: number, setup: BaselineSetup = LEGACY_SETUP): Promise<BaselineWorld> {
  const namesDir = mkdtempSync(join(tmpdir(), 'fmb-baseline-names-'))
  let dash: DashboardService | null = null
  const state = { formation: BOARD_FORMATION }
  const { catalog, tacticOf } = setup
  const ws = new WorldService({
    knownTeam: () => team,
    rosterNames: () => [],
    rememberTeam: () => undefined,
    roleWeights: () => ({}),
    catalog: () => catalog,
    ...(tacticOf ? { mainTactic: () => tacticOf(state.formation) } : {}),
    wageModel: () => dash?.currentWageModel() ?? null,
    namesDir
  })
  const readStart = performance.now()
  ws.apply(save)
  const readMs = performance.now() - readStart
  const world = ws.world!
  const season = new SeasonService({ current: () => ({ path: save, world }), namesDir })
  dash = new DashboardService({
    world: ws,
    season,
    settings: () => (tacticOf ? { tactic: tacticOf(state.formation), catalog, roleWeights: {} } : { formation: state.formation, slotRoles: {}, roleWeights: {} }),
    namesDir
  })
  await dash.prepareWageModel()
  return { ws, dash, state, readMs, setup }
}

/**
 * 자리 묶음 하나, 유형 하나의 후보 찾기 요청. widest가 참이면 자격 없는 선수와 소속 모르는 구단 선수도 넣는 가장 넓은 조건.
 * 전술을 주면 { tactic, index } 꼴로 묻고(FM26), 주지 않으면 옛 꼴 { formation, slotRoles, index }로 묻는다(옛 14역할만 받는다)
 */
export function groupQuery(group: Pick<SlotGroup, 'roleId' | 'slots'>, formation: string, category: CandidateCategory, widest = false, tactic: Tactic | null = null): CandidateQuery {
  return {
    roleId: group.roleId,
    category,
    maxAge: null,
    onlyEligible: !widest,
    includeUnknownClub: widest,
    search: '',
    expiringWithinMonths: null,
    slot: tactic ? { tactic, index: group.slots[0] } : { formation, slotRoles: {}, index: group.slots[0] }
  }
}

// ---------- 한 세계의 기준 결과 재료 ----------

export interface SlotCapture {
  index: number
  /** 공 소유 시 포지션과 역할 */
  position: string
  role: string
  /** 공 미소유 시 포지션과 역할(옛 14역할은 공 소유 시와 같다) */
  oopPosition: string
  oopRole: string
  /** 주전의 선수 번호(idx). 없으면 null */
  starter: number | null
  /** 주전의 적합도(반올림 전 값 그대로) */
  fit: number | null
  need: number
  level: NeedLevelId
}

export interface GroupCapture {
  id: string
  /** 공 소유 시 포지션 */
  position: string
  /** 공 소유 시 역할 */
  roleId: string
  /** 묶음에 든 자리 순번들 */
  slots: number[]
}

export interface FormationCapture {
  slots: SlotCapture[]
  groups: GroupCapture[]
}

export interface TabRowCapture {
  uid: number
  /** 추천 점수(반올림 전 값 그대로) */
  total: number
  tier: string
  low: boolean
}

/** 대시보드 목록(반올림 전 값). 선수 번호가 열쇠다 */
export interface BoardCapture {
  surplus: Record<string, number>
  prospects: Record<string, number>
  overpaid: Record<string, number>
  overpaidTotal: number
  contracts: { expired: Record<string, number>; within1y: Record<string, number>; within2y: Record<string, number> }
}

/** 한 세계에서 포메이션 5개의 분석과 묶음별·탭별 상위 인원, 대시보드 목록. 선수는 번호로만 담는다 */
export interface Capture {
  formations: Record<string, FormationCapture>
  /** `${포메이션}/${묶음 id}/${탭}` → 상위 인원(앞에서부터) */
  tabs: Record<string, TabRowCapture[]>
  board: BoardCapture
}

/**
 * 세계의 기준 결과 재료를 모은다: 포메이션 5개의 자리별 주전·적합도·필요도, 묶음 × 탭 5개의 상위 인원, 대시보드 목록(4-2-3-1).
 * 옛 틀(tacticOf 없음)은 옛 꼴로 분석하고 묻는다. 그 밖의 틀은 포메이션마다 전술을 받아 그 전술의 프로파일로 기준 분포를 구한다.
 */
export async function captureWorld(world: BaselineWorld, top = CAPTURE_TOP): Promise<Capture> {
  const { ws, dash, state, setup } = world
  const squad = ws.squad()
  if (!squad.ok) throw new Error(`선수단 표를 만들지 못했습니다: ${squad.message}`)
  const formations: Record<string, FormationCapture> = {}
  const tabs: Record<string, TabRowCapture[]> = {}
  for (const formation of FORMATIONS) {
    const tactic = setup.tacticOf ? setup.tacticOf(formation.id) : null
    const analysis: TacticAnalysis | null = tactic
      ? analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, tactic, catalog: setup.catalog, roleWeights: {}, norms: ws.normsForTactic(tactic) })
      : analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, formation: formation.id, slotRoles: {}, roleWeights: {}, norms: squad.roleNorms })
    if (!analysis) throw new Error(`${formation.id} 전술을 분석하지 못했습니다.`)
    formations[formation.id] = {
      slots: analysis.slots.map((each) => ({
        index: each.slot.index,
        position: each.slot.position,
        role: each.slot.roleId,
        oopPosition: each.slot.oopPosition,
        oopRole: each.slot.oopRoleId,
        starter: each.slot.starter?.idx ?? null,
        fit: each.starterScore,
        need: each.need,
        level: each.level
      })),
      groups: analysis.groups.map((group) => ({ id: group.id, position: group.position, roleId: group.roleId, slots: group.slots }))
    }
    for (const group of analysis.groups) {
      for (const category of CAPTURE_TABS) {
        const result = ws.candidates(groupQuery(group, formation.id, category, false, tactic))
        tabs[`${formation.id}/${group.id}/${category}`] = result.rows.slice(0, top).map((row) => ({ uid: row.uid, total: row.recommend.total, tier: row.tier, low: row.recommend.realism.low }))
      }
    }
  }

  state.formation = BOARD_FORMATION
  const board = await dash.dashboard()
  if (!board.ok) throw new Error(`대시보드를 만들지 못했습니다: ${board.message}`)
  const keyed = <T extends { uid: number }>(list: readonly T[], value: (item: T) => number): Record<string, number> => Object.fromEntries(list.map((item) => [String(item.uid), value(item)]))
  return {
    formations,
    tabs,
    board: {
      surplus: keyed(board.surplus.rows, (row) => row.score),
      prospects: keyed(board.surplus.prospects, (row) => row.gain),
      overpaid: keyed(board.overpaid.rows, (row) => row.z),
      overpaidTotal: board.overpaid.total,
      contracts: {
        expired: keyed(board.contracts.expired, (row) => row.daysLeft),
        within1y: keyed(board.contracts.within1y, (row) => row.daysLeft),
        within2y: keyed(board.contracts.within2y, (row) => row.daysLeft)
      }
    }
  }
}

// ---------- 1자리 기준 결과의 모양 ----------

/** 두 모드가 함께 쓰는 1자리 기준 결과의 몸통(포메이션별 자리, 묶음 × 탭 상위 인원, 대시보드 목록). withOop이 참이면 자리마다 공 미소유 시 역할도 적는다(FM26) */
function snapshotBody(capture: Capture, withOop: boolean): { formations: Json; tabs: Json; dashboard: Json } {
  const formations: Record<string, Json> = {}
  for (const [id, formation] of Object.entries(capture.formations)) {
    const slots: Record<string, Json> = {}
    for (const slot of formation.slots) {
      slots[String(slot.index)] = {
        position: slot.position,
        role: slot.role,
        ...(withOop ? { oopRole: slot.oopRole } : {}),
        starter: slot.starter,
        fit: r1(slot.fit),
        need: r1(slot.need),
        level: slot.level
      }
    }
    formations[id] = slots
  }
  const tabs: Record<string, Json> = {}
  for (const [key, rows] of Object.entries(capture.tabs)) {
    const top: Record<string, Json> = {}
    rows.forEach((row, rank) => {
      top[String(row.uid)] = { rank: rank + 1, score: r1(row.total), tier: row.tier, low: row.low }
    })
    tabs[key] = top
  }
  const rounded = (list: Record<string, number>): Json => Object.fromEntries(Object.entries(list).map(([uid, value]) => [uid, r1(value)]))
  const { board } = capture
  return {
    formations,
    tabs,
    dashboard: {
      surplus: rounded(board.surplus),
      prospects: rounded(board.prospects),
      overpaid: rounded(board.overpaid),
      overpaidTotal: board.overpaidTotal,
      contracts: { expired: { ...board.contracts.expired }, within1y: { ...board.contracts.within1y }, within2y: { ...board.contracts.within2y } }
    }
  }
}

/** 옛 14역할의 1자리 기준 결과(FMB_BASELINE). 지금까지의 파일과 같은 모양이다 */
export function legacySnapshot(team: number, capture: Capture): Record<string, Json> {
  return { team, ...snapshotBody(capture, false) }
}

/** FM26의 1자리 기준 결과(FMB_BASELINE_FM26). 옛 모양에 카탈로그, 공 소유 시 비중, 자리마다 공 미소유 시 역할을 더했다 */
export function fm26Snapshot(team: number, capture: Capture, sharePct: number): Record<string, Json> {
  return { team, catalog: 'fm26', share: sharePct, ...snapshotBody(capture, true) }
}

/** 저장소 안의 한 경로를 git에 묻는다(git check-ignore): 0이면 git이 무시하는 곳, 1이면 무시하지 않는 곳이다. git이 없거나 저장소가 아니면 null이나 다른 숫자가 나온다 */
export type IgnoreCheck = (relativePath: string, cwd: string) => number | null

export const gitCheckIgnore: IgnoreCheck = (relativePath, cwd) => spawnSync('git', ['check-ignore', '-q', '--', relativePath], { cwd, windowsHide: true }).status

/**
 * 선수 번호가 든 결과 파일(기준 결과, 사다리)을 쓰기 전에 부른다. 현재 폴더(저장소) 안에서 git이 무시하지 않는 곳이면 멈춘다: 공개 저장소의 커밋에 섞이지 않게.
 * 저장소 밖이면 git에 묻지 않고 통과한다. 안이어도 git이 무시하는 곳(리드의 review-notes, node_modules, out 등)이면 통과하고, git이 답하지 못해도(없거나 저장소가 아님) 통과한다.
 */
export function assertNotCommittable(path: string, ask: IgnoreCheck = gitCheckIgnore, cwd: string = process.cwd()): void {
  const inside = relative(cwd, resolve(cwd, path))
  if (inside === '' || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return
  if (ask(inside.split(sep).join('/'), cwd) !== 1) return
  throw new Error(`결과 파일을 저장소 안에 쓰려 합니다(git이 무시하지 않는 곳): ${path}. 선수 번호가 든 파일이 커밋에 섞이지 않게 저장소 밖의 경로를 주세요.`)
}
