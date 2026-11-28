/**
 * 사다리(2단계 N-04): 옛 14역할에서 FM26으로 바뀔 때 결과가 얼마나, 왜 달라지는지를 원인별로 나눠 재는 도구.
 * 다섯 단계를 한 칸씩 걸어 가며 한 번에 하나만 바꾸므로, 이웃한 두 단계의 차이가 곧 그 원인의 몫이다.
 *
 *   R0  옛 14역할, 옛 풀 규칙(지금)                                 → 옛 기준 결과(FMB_BASELINE)와 같아야 한다
 *   R1  옛 14역할, 기준 분포의 풀만 FM26 규칙(공 소유 시 포지션과 그 좌우 짝)   기준 분포의 풀
 *   R2  옛 자리 역할을 대응 표로 바꾼 FM26 공 소유 시 역할, 비중 100          역할 가중치(게임의 핵심 능력치 + 앱 추가)
 *   R3  칸 종류의 기본 공 소유 시 역할(대응 역할을 고를 수 없는 칸만 다름), 비중 100   자리별 기본 역할
 *   R4  FM26 프리셋 그대로(기본 공 미소유 시 역할, 비중 기본)              공 미소유 시 역할 섞기 → FM26 기준 결과(FMB_BASELINE_FM26)와 같아야 한다
 *
 * 단계마다 세계를 따로 열고(tests/helpers/baselineWorld.ts) 같은 재료(Capture)를 모아 견준다. 견주는 것은 이웃한 두 단계의 차이다:
 * 주전이 바뀐 자리 수, 필요도 단계가 바뀐 자리 수, 주전 적합도 차이의 평균과 가장 큰 값, 탭별 상위 10명 겹침(자리 묶음 평균과 가장 낮은 값), 대시보드 목록에서 들고 난 선수 수.
 * 결과에는 선수를 번호로만 적는다(이름 없음). 이 파일은 세이브를 읽지 않는 순수한 부분이라 늘 시험한다(tests/ladder.test.ts).
 *
 * 단계마다 바꾸는 것(카탈로그와 전술)은 아래 ladderRungs()에 있다. 두 가지는 사다리만의 장치다.
 * - R1은 옛 카탈로그에서 풀과 기준 분포 열쇠만 FM26 규칙으로 바꾼 것이다. 세계가 공 소유 시·공 미소유 시 프로파일 길로 기준 분포를 구하도록 id는 'fm26'이다.
 * - R2는 옛 박스 투 박스(대응: 수비형 미드 줄의 박스 투 박스 미드필더)를 중앙 미드 자리에 그대로 놓는다. 게임에서는 그 칸에서 고를 수 없는 역할이라
 *   FM26 카탈로그 그대로는 후보 찾기가 그 전술을 거절한다. 그래서 그 역할을 그 칸에서 고를 수 있게 허락한 카탈로그(permissiveCatalog)를 쓴다.
 *   R3이 그 칸을 기본 역할(중앙 미드필더)로 바꾸는 것이 R2에서 R3으로 가는 차이다.
 */
import { FM26_CATALOG } from '../../src/shared/catalogFm26'
import { FORMATIONS } from '../../src/shared/formations'
import { SHARE_SCALE } from '../../src/shared/limits'
import { LEGACY_CATALOG, type RoleCatalog } from '../../src/shared/roleCatalog'
import { DEFAULT_ROLE, type PositionKey } from '../../src/shared/roles'
import type { Phase, SlotProfile } from '../../src/shared/slotProfile'
import { cellPosition, legacyTactic, presetTactic, slotKindOf, type Tactic } from '../../src/shared/tacticModel'
import type { Json } from './baselineDiff'
import { FM26_SETUP, type BaselineSetup, type Capture, type FormationCapture, type SlotCapture } from './baselineWorld'
import { meanOverlap, overlapAt10, TAB_LABEL, TABS, type Tab } from './sensitivity'

export type RungId = 'R0' | 'R1' | 'R2' | 'R3' | 'R4'
export const RUNG_IDS: readonly RungId[] = ['R0', 'R1', 'R2', 'R3', 'R4']

export interface Rung {
  id: RungId
  /** 이 단계의 모습 */
  label: string
  /** 세계를 여는 틀(카탈로그와 포메이션별 전술) */
  setup: BaselineSetup
}

/** 이웃한 단계로 걸어갈 때 바꾸는 것(원인) 한 줄. 원인은 단계의 정의로 이미 정해져 있다 */
export const STEP_CAUSE: Record<Exclude<RungId, 'R0'>, string> = {
  R1: '기준 분포의 풀 규칙: 역할을 고를 수 있는 포지션 전부에서 모으던 것을, 공 소유 시 포지션과 그 좌우 짝에서 숙련 15 이상인 선수만 모으도록 바꿈',
  R2: '역할 가중치: 앱이 짠 옛 14역할의 능력치 목록을, 대응하는 FM26 공 소유 시 역할의 목록(게임이 보여 주는 핵심 능력치 가중치 4, 앱이 더한 가속도·민첩성 가중치 2)으로 바꿈',
  R3: '자리별 역할: 대응 역할을 그 칸에서 고를 수 없는 중앙 미드 두 자리(옛 박스 투 박스)를 칸 종류의 기본 역할(중앙 미드필더)로 바꿈',
  R4: '공 미소유 시 역할 섞기: 공 소유 시 역할 하나만 보던 것을, 칸 종류의 기본 공 미소유 시 역할과 공 소유 시 60 : 공 미소유 시 40으로 섞어 봄'
}

// ---------- 단계마다 카탈로그와 전술 ----------

/** FM26의 풀 규칙: 공 소유 시 포지션과 그 좌우 짝(카탈로그의 poolOf가 이것 하나다) */
const poolRule = (profile: SlotProfile): readonly PositionKey[] => FM26_CATALOG.poolOf(profile)

/**
 * R1의 카탈로그: 옛 14역할 그대로에 풀과 기준 분포 열쇠만 FM26 규칙으로 바꾼 것. 풀이 역할마다 하나가 아니라 자리마다 정해지므로
 * 열쇠는 풀과 역할을 함께 담는다(같은 역할이 다른 풀에서 따로 기준 분포를 갖는다). 세계가 프로파일 길로 기준 분포를 구하도록 id는 'fm26'이다.
 */
export const POOL_CATALOG: RoleCatalog = {
  ...LEGACY_CATALOG,
  id: 'fm26',
  poolOf: poolRule,
  normKey: (profile) => `${poolRule(profile).join('+')}|${profile.ip.roleId}`
}

/** R1의 전술: 옛 전술(두 국면이 같은 칸·같은 역할, 비중 100)에 R1 카탈로그의 id를 붙인 것 */
export function poolTactic(formation: string): Tactic {
  return { ...legacyTactic(formation, {}), id: `ladder:R1:${formation}`, catalog: POOL_CATALOG.id }
}

/** 프리셋의 공 소유 시 역할을, 옛 기본 역할(DEFAULT_ROLE)의 대응 역할로 바꾼 전술. 공 소유 시 비중은 100(공 미소유 시 역할은 보지 않는다) */
export function mappedTactic(formation: string): Tactic {
  const map = FM26_CATALOG.legacyMap()
  const base = presetTactic(formation, FM26_CATALOG, `ladder:R2:${formation}`)
  const slots = base.slots.map((slot) => ({ ...slot, ip: { ...slot.ip, roleId: map[DEFAULT_ROLE[cellPosition(slot.ip.cell)!]].to } }))
  return { ...base, slots, sharePct: SHARE_SCALE }
}

/** 프리셋의 기본 공 소유 시 역할 그대로, 공 소유 시 비중 100 */
export function defaultIpTactic(formation: string): Tactic {
  return { ...presetTactic(formation, FM26_CATALOG, `ladder:R3:${formation}`), sharePct: SHARE_SCALE }
}

/**
 * 카탈로그를 그대로 두고, 어떤 역할을 어떤 포지션 칸에서 고를 수 있게 허락한 카탈로그. 허락한 역할은 그 칸의 고를 수 있는 목록 끝에 근거 'app'으로 더해지고
 * 역할이 고를 수 있는 포지션에도 든다. 전술 검사(validateTactic)가 그 칸의 그 역할을 막지 않게 하려는 사다리 전용 장치다.
 */
export function permissiveCatalog(base: RoleCatalog, allowed: ReadonlyArray<{ roleId: string; position: PositionKey; phase: Phase }>): RoleCatalog {
  return {
    ...base,
    role: (id) => {
      const role = base.role(id)
      if (!role) return role
      const more = allowed.filter((each) => each.roleId === id && !role.positions.includes(each.position)).map((each) => each.position)
      return more.length > 0 ? { ...role, positions: [...role.positions, ...more] } : role
    },
    choicesAt: (position, phase, kind) => {
      const own = base.choicesAt(position, phase, kind)
      const added = allowed.filter((each) => each.position === position && each.phase === phase && !own.some((choice) => choice.roleId === each.roleId))
      return added.length > 0 ? [...own, ...added.map((each) => ({ roleId: each.roleId, evidence: 'app' as const }))] : own
    }
  }
}

/** 대응 역할(R2)이 FM26 카탈로그에서 그 칸에 놓을 수 없는 자리들: 사다리가 따로 허락해 줘야 하는 (역할, 포지션) */
export function unplaceableMappings(): Array<{ roleId: string; position: PositionKey; phase: Phase }> {
  const found = new Map<string, { roleId: string; position: PositionKey; phase: Phase }>()
  for (const formation of FORMATIONS) {
    const tactic = mappedTactic(formation.id)
    tactic.slots.forEach((slot, index) => {
      const position = cellPosition(slot.ip.cell)!
      const role = FM26_CATALOG.role(slot.ip.roleId)
      const offered = FM26_CATALOG.choicesAt(position, 'ip', slotKindOf(tactic, index, 'ip')).some((choice) => choice.roleId === slot.ip.roleId)
      if (!role || !role.positions.includes(position) || !offered) found.set(`${slot.ip.roleId}@${position}`, { roleId: slot.ip.roleId, position, phase: 'ip' })
    })
  }
  return [...found.values()]
}

/** 사다리의 다섯 단계. 세계는 단계마다 따로 연다 */
export function ladderRungs(): Rung[] {
  const mappedCatalog = permissiveCatalog(FM26_CATALOG, unplaceableMappings())
  return [
    { id: 'R0', label: '지금: 옛 14역할, 옛 풀 규칙', setup: { catalog: LEGACY_CATALOG, tacticOf: (formation) => legacyTactic(formation, {}) } },
    { id: 'R1', label: '옛 14역할, 기준 분포의 풀만 FM26 규칙', setup: { catalog: POOL_CATALOG, tacticOf: poolTactic } },
    { id: 'R2', label: 'FM26 공 소유 시 역할(옛 기본 역할의 대응 역할), 비중 100', setup: { catalog: mappedCatalog, tacticOf: mappedTactic } },
    { id: 'R3', label: 'FM26 칸 종류의 기본 공 소유 시 역할, 비중 100', setup: { catalog: FM26_CATALOG, tacticOf: defaultIpTactic } },
    { id: 'R4', label: 'FM26 프리셋 그대로: 기본 공 미소유 시 역할, 비중 기본', setup: FM26_SETUP }
  ]
}

// ---------- 이웃한 두 단계의 견주기 ----------

/** 자리 수준의 차이(포메이션 하나 또는 전체) */
export interface SlotStep {
  /** 견준 자리 수 */
  slots: number
  /** 주전이 바뀐 자리 수 */
  starters: number
  /** 필요도 단계(시급, 보강 권장, 보통, 충분)가 바뀐 자리 수 */
  tiers: number
  /** 양쪽에 주전이 있어 적합도를 견준 자리 수 */
  fitCompared: number
  /** 주전 적합도 차이의 절댓값 평균과 가장 큰 값. 견준 자리가 없으면 null */
  fitMean: number | null
  fitMax: number | null
  /** 부호 있는 평균(뒤 단계 - 앞 단계) */
  fitShift: number | null
}

export interface TabStep {
  /** 견준 자리 묶음 수(앞 단계의 목록이 비어 있지 않은 것) */
  compared: number
  /** 상위 10명 겹침의 묶음 평균과 가장 낮은 값 */
  mean: number | null
  min: number | null
}

export interface StepChange {
  formation: string
  slot: number
  from: number | null
  to: number | null
}

export interface StepReport {
  from: RungId
  to: RungId
  cause: string
  /** 두 단계의 자리 묶음이 포메이션마다 같은 자리들로 이루어졌는가(아니면 같은 첫 자리의 묶음끼리만 견준다) */
  groupsSame: boolean
  formations: Record<string, SlotStep>
  total: SlotStep
  tabs: Record<Tab, TabStep>
  /** 대시보드 목록마다 앞 단계에는 있고 뒤 단계에는 없는 선수 수와, 새로 든 선수 수 */
  board: Record<string, { left: number; entered: number }>
  boardChanged: number
  /** 주전이 바뀐 자리(선수 번호만) */
  changes: StepChange[]
}

interface SlotPair {
  a: SlotCapture
  b: SlotCapture
}

const round3 = (value: number | null): number | null => (value === null ? null : Math.round(value * 1000) / 1000)

function slotStepOf(pairs: ReadonlyArray<SlotPair>): SlotStep {
  let starters = 0
  let tiers = 0
  const diffs: number[] = []
  for (const { a, b } of pairs) {
    if (a.starter !== b.starter) starters++
    if (a.level !== b.level) tiers++
    if (a.fit !== null && b.fit !== null) diffs.push(b.fit - a.fit)
  }
  const abs = diffs.map(Math.abs)
  return {
    slots: pairs.length,
    starters,
    tiers,
    fitCompared: diffs.length,
    fitMean: diffs.length === 0 ? null : abs.reduce((sum, value) => sum + value, 0) / diffs.length,
    fitMax: diffs.length === 0 ? null : Math.max(...abs),
    fitShift: diffs.length === 0 ? null : diffs.reduce((sum, value) => sum + value, 0) / diffs.length
  }
}

/** 두 단계의 재료를 견준다. 포메이션과 자리 순번이 같은 자리끼리, 자리 묶음은 첫 자리 순번이 같은 것끼리 견준다 */
export function compareCaptures(from: Capture, to: Capture): Omit<StepReport, 'from' | 'to' | 'cause'> {
  const formations: Record<string, SlotStep> = {}
  const allPairs: SlotPair[] = []
  const changes: StepChange[] = []
  let groupsSame = true
  const overlaps: Record<Tab, number[]> = { starter: [], rotation: [], prospect: [], free: [], all: [] }

  for (const [id, before] of Object.entries(from.formations)) {
    const after = to.formations[id]
    if (!after) {
      groupsSame = false
      continue
    }
    const pairs = before.slots.flatMap((a) => {
      const b = after.slots.find((slot) => slot.index === a.index)
      return b ? [{ a, b }] : []
    })
    for (const { a, b } of pairs) if (a.starter !== b.starter) changes.push({ formation: id, slot: a.index, from: a.starter, to: b.starter })
    formations[id] = slotStepOf(pairs)
    allPairs.push(...pairs)

    const partition = (groups: FormationCapture['groups']): string => groups.map((group) => group.slots.join(',')).join(';')
    if (partition(before.groups) !== partition(after.groups)) groupsSame = false
    for (const group of before.groups) {
      const other = after.groups.find((each) => each.slots[0] === group.slots[0])
      if (!other) continue
      for (const tab of TABS) {
        const base = from.tabs[`${id}/${group.id}/${tab}`]
        const next = to.tabs[`${id}/${other.id}/${tab}`]
        if (!base || !next) continue
        const overlap = overlapAt10(base.map((row) => row.uid), next.map((row) => row.uid))
        if (overlap !== null) overlaps[tab].push(overlap)
      }
    }
  }

  const tabs = Object.fromEntries(
    TABS.map((tab) => [tab, { compared: overlaps[tab].length, mean: meanOverlap(overlaps[tab]), min: overlaps[tab].length === 0 ? null : Math.min(...overlaps[tab]) }])
  ) as Record<Tab, TabStep>

  const lists: Array<[string, Record<string, number>, Record<string, number>]> = [
    ['surplus', from.board.surplus, to.board.surplus],
    ['prospects', from.board.prospects, to.board.prospects],
    ['overpaid', from.board.overpaid, to.board.overpaid],
    ['expired', from.board.contracts.expired, to.board.contracts.expired],
    ['within1y', from.board.contracts.within1y, to.board.contracts.within1y],
    ['within2y', from.board.contracts.within2y, to.board.contracts.within2y]
  ]
  const board: Record<string, { left: number; entered: number }> = {}
  let boardChanged = 0
  for (const [name, a, b] of lists) {
    const left = Object.keys(a).filter((uid) => !(uid in b)).length
    const entered = Object.keys(b).filter((uid) => !(uid in a)).length
    board[name] = { left, entered }
    boardChanged += left + entered
  }
  return { groupsSame, formations, total: slotStepOf(allPairs), tabs, board, boardChanged, changes }
}

/** 단계 순서대로 둔 재료에서 이웃한 단계 사이의 보고를 모은다 */
export function ladderSteps(captures: Record<RungId, Capture>): StepReport[] {
  const steps: StepReport[] = []
  for (let at = 1; at < RUNG_IDS.length; at++) {
    const from = RUNG_IDS[at - 1]
    const to = RUNG_IDS[at]
    steps.push({ from, to, cause: STEP_CAUSE[to as Exclude<RungId, 'R0'>], ...compareCaptures(captures[from], captures[to]) })
  }
  return steps
}

/** 이웃한 단계가 아니라 처음(R0)과 끝(R4)을 바로 견준 보고의 원인 글 */
export const OVERALL_CAUSE = '전체: 옛 14역할(지금)에서 FM26 프리셋 그대로까지 한꺼번에(위 네 원인을 모두 합친 차이)'

/** 처음(R0)과 끝(R4)을 바로 견준다: 전환 한 번에 사용자가 보게 되는 차이 */
export function ladderOverall(captures: Record<RungId, Capture>): StepReport {
  return { from: 'R0', to: 'R4', cause: OVERALL_CAUSE, ...compareCaptures(captures.R0, captures.R4) }
}

// ---------- 글과 JSON ----------

const fixed = (value: number | null, digits: number): string => (value === null ? '-' : value.toFixed(digits))

/** 사람이 읽는 요약(이웃한 단계마다 몇 줄). 선수는 적지 않는다 */
export function formatSteps(steps: readonly StepReport[], rungs: readonly Rung[]): string[] {
  const label = new Map(rungs.map((rung) => [rung.id, rung.label]))
  const lines: string[] = []
  for (const step of steps) {
    const total = step.total
    lines.push(`${step.from} -> ${step.to}  ${step.cause}`)
    lines.push(`  (${label.get(step.from)}  =>  ${label.get(step.to)})`)
    lines.push(`  주전이 바뀐 자리 ${total.starters}/${total.slots}, 필요도 단계가 바뀐 자리 ${total.tiers}/${total.slots}, 주전 적합도 차이 평균 ${fixed(total.fitMean, 2)}(가장 큰 값 ${fixed(total.fitMax, 1)}, 부호 있는 평균 ${fixed(total.fitShift, 2)}, 견준 자리 ${total.fitCompared})`)
    lines.push(`  포메이션별 바뀐 주전 수: ${Object.entries(step.formations).map(([id, each]) => `${id} ${each.starters}`).join(', ')}`)
    lines.push(`  탭별 상위 10명 겹침(묶음 평균 / 가장 낮은 값, 견준 묶음 수): ${TABS.map((tab) => `${TAB_LABEL[tab]} ${fixed(step.tabs[tab].mean, 2)} / ${fixed(step.tabs[tab].min, 2)} (${step.tabs[tab].compared})`).join(', ')}`)
    lines.push(`  대시보드 목록에서 들고 난 선수 ${step.boardChanged}명${step.groupsSame ? '' : ' (자리 묶음이 달라 첫 자리가 같은 묶음끼리만 견줌)'}`)
  }
  return lines
}

/** FMB_LADDER_OUT에 쓰는 JSON. 선수는 번호로만 담는다 */
export function ladderJson(team: number, rungs: readonly Rung[], steps: readonly StepReport[], overall: StepReport | null = null): Json {
  const slotJson = (each: SlotStep): Json => ({
    slots: each.slots,
    starters: each.starters,
    tiers: each.tiers,
    fitCompared: each.fitCompared,
    fitMean: round3(each.fitMean),
    fitMax: round3(each.fitMax),
    fitShift: round3(each.fitShift)
  })
  const stepJson = (step: StepReport): Json => ({
    from: step.from,
    to: step.to,
    cause: step.cause,
    groupsSame: step.groupsSame,
    total: slotJson(step.total),
    formations: Object.fromEntries(Object.entries(step.formations).map(([id, each]) => [id, slotJson(each)])),
    tabs: Object.fromEntries(TABS.map((tab) => [tab, { compared: step.tabs[tab].compared, mean: round3(step.tabs[tab].mean), min: round3(step.tabs[tab].min) }])),
    board: step.board,
    boardChanged: step.boardChanged,
    changes: step.changes.map((change) => ({ ...change }))
  })
  return {
    team,
    rungs: Object.fromEntries(rungs.map((rung) => [rung.id, rung.label])),
    steps: steps.map(stepJson),
    overall: overall ? stepJson(overall) : null
  }
}
