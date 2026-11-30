/**
 * 사다리(2단계 N-04): 옛 14역할에서 FM26으로 바뀔 때의 차이를 원인별로 나눠 적는다. 단계와 견주는 방법은 tests/helpers/ladder.ts의 머리 설명에 있다.
 *
 * 위쪽 시험은 세이브 없이 늘 돈다(단계의 정의, 견주기 규칙, 결과 JSON의 모양). 아래 시험은 환경 변수가 있을 때만 돈다(저장소에는 세이브를 두지 않는다).
 *   FMB_TEST_SAVE        고정해 둔 세이브 사본의 경로
 *   FMB_TEST_TEAM        그 세이브에서 내 팀 번호
 *   FMB_LADDER_OUT       결과 JSON을 쓸 경로(저장소 밖). 선수는 번호로만 적는다. 없으면 쓰지 않는다. 저장소 안에서 git이 무시하지 않는 경로면 시작하자마자 멈춘다
 *   FMB_BASELINE         옛 14역할 기준 결과 JSON의 경로. 있으면 R0이 이 파일과 같은지도 본다
 *   FMB_BASELINE_FM26    FM26 기준 결과 JSON의 경로. 있으면 R4가 이 파일과 같은지도 본다
 *
 * 세이브가 있을 때 확인하는 것
 * - R0(전술 꼴로 묻는다)은 옛 꼴(포메이션과 자리별 역할)로 물은 옛 기준 결과의 재료와 같다. FMB_BASELINE이 있으면 그 파일과도 같다.
 * - R4는 FM26 기준 결과 모드와 같은 틀(FM26_SETUP)로 열고, FMB_BASELINE_FM26이 있으면 그 파일과 같다.
 * - 프리셋 5개는 모든 단계에서 자리 묶음이 같은 자리들로 이루어진다(그래서 첫 자리가 같은 묶음끼리 견주는 것이 곧 같은 묶음끼리다).
 * 이웃한 단계마다 차이를 글로 찍고, FMB_LADDER_OUT이 있으면 JSON으로 쓴다. 차이가 얼마나 되는지는 실패 조건이 아니다(기록이다).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FM26_CATALOG } from '../src/shared/catalogFm26'
import { FORMATIONS } from '../src/shared/formations'
import { LEGACY_CATALOG } from '../src/shared/roleCatalog'
import { DEFAULT_ROLE } from '../src/shared/roles'
import { posPenaltySigma } from '../src/shared/positions'
import { defaultSharePct, mixedPenaltySigma } from '../src/shared/slotProfile'
import { blockingProblems, cellPosition, PRESET_IDS, presetTactic, profileOf, validateTactic } from '../src/shared/tacticModel'
import { diffJson, formatDiff, type Json } from './helpers/baselineDiff'
import { assertNotCommittable, captureWorld, FM26_SETUP, fm26Snapshot, LEGACY_SETUP, legacySnapshot, openBaselineWorld, type Capture, type SlotCapture } from './helpers/baselineWorld'
import {
  compareCaptures,
  defaultIpTactic,
  formatSteps,
  ladderJson,
  ladderOverall,
  ladderRungs,
  ladderSteps,
  mappedTactic,
  permissiveCatalog,
  poolTactic,
  POOL_CATALOG,
  RUNG_IDS,
  STEP_CAUSE,
  unplaceableMappings,
  type RungId
} from './helpers/ladder'

const SAVE = process.env.FMB_TEST_SAVE
const TEAM = Number(process.env.FMB_TEST_TEAM)
const OUT = process.env.FMB_LADDER_OUT
const BASELINE = process.env.FMB_BASELINE
const BASELINE_FM26 = process.env.FMB_BASELINE_FM26
// 결과를 쓰는 경로는 시작하자마자 본다(오래 돌린 뒤에야 멈추지 않게)
if (OUT) assertNotCommittable(OUT)

describe('사다리의 단계 정의(tests/helpers/ladder.ts)', () => {
  const rungs = ladderRungs()
  const rung = (id: RungId) => rungs.find((each) => each.id === id)!
  const winger = (position: 'ML' | 'AML') => ({ ip: { position, roleId: 'winger' }, oop: { position, roleId: 'winger' }, sharePct: 100 })

  it('다섯 단계가 R0~R4 차례로 있고, R0은 옛 14역할 카탈로그, R4는 FM26 기준 결과 모드의 틀 그대로다', () => {
    expect(rungs.map((each) => each.id)).toEqual([...RUNG_IDS])
    expect(rung('R0').setup.catalog).toBe(LEGACY_CATALOG)
    expect(rung('R4').setup).toBe(FM26_SETUP)
    expect(Object.keys(STEP_CAUSE)).toEqual(['R1', 'R2', 'R3', 'R4'])
    for (const cause of Object.values(STEP_CAUSE)) expect(cause.length).toBeGreaterThan(20)
  })

  it('R0: 옛 전술(두 국면 같음, 비중 100)이다', () => {
    for (const formation of FORMATIONS) {
      const tactic = rung('R0').setup.tacticOf!(formation.id)
      expect(tactic.source).toBe('legacy')
      expect(tactic.sharePct).toBe(100)
      expect(tactic.slots.every((slot) => slot.ip.roleId === slot.oop.roleId)).toBe(true)
    }
  })

  it('R1: 옛 역할과 가중치 그대로이고 기준 분포의 풀과 열쇠만 FM26 규칙이다', () => {
    // 옛 풀은 윙어를 고를 수 있는 포지션 넷(ML, MR, AML, AMR)이지만, R1은 자리의 공 소유 시 포지션과 그 좌우 짝이다
    expect(LEGACY_CATALOG.poolOf(winger('ML'))).toEqual(['ML', 'MR', 'AML', 'AMR'])
    expect(POOL_CATALOG.poolOf(winger('ML'))).toEqual(['ML', 'MR'])
    expect(POOL_CATALOG.poolOf(winger('AML'))).toEqual(['AML', 'AMR'])
    expect(LEGACY_CATALOG.normKey(winger('ML'))).toBe('winger')
    expect(POOL_CATALOG.normKey(winger('ML'))).toBe('ML+MR|winger')
    expect(POOL_CATALOG.normKey(winger('ML'))).not.toBe(POOL_CATALOG.normKey(winger('AML')))
    // 역할, 가중치, 참조 목록(C̄*를 구하는 기준 목록)은 옛 그대로다
    expect(POOL_CATALOG.roles).toBe(LEGACY_CATALOG.roles)
    expect(POOL_CATALOG.baseWeights('winger')).toBe(LEGACY_CATALOG.baseWeights('winger'))
    expect(POOL_CATALOG.references('ip')).toBe(LEGACY_CATALOG.references('ip'))
    // 세계가 프로파일 길로 기준 분포를 구하도록 id는 FM26이고, 전술도 같은 id를 달고 전술 검사를 막힘없이 통과한다
    expect(POOL_CATALOG.id).toBe('fm26')
    for (const id of PRESET_IDS) expect(validateTactic(poolTactic(id), POOL_CATALOG)).toEqual([])
  })

  it('R2: 공 소유 시 역할은 옛 기본 역할의 대응 역할이고 비중은 100이다. 대응 역할을 고를 수 없는 칸은 사다리의 카탈로그만 허락한다', () => {
    const map = FM26_CATALOG.legacyMap()
    for (const formation of FORMATIONS) {
      const tactic = mappedTactic(formation.id)
      expect(tactic.sharePct).toBe(100)
      formation.rows.flat().forEach((position, index) => expect(tactic.slots[index].ip.roleId, `${formation.id} ${index}`).toBe(map[DEFAULT_ROLE[position]].to))
    }
    // 중앙 미드 두 자리의 옛 박스 투 박스는 FM26에서 수비형 미드 줄의 역할이라 FM26 카탈로그는 그 칸을 막는다(프리셋 4개 × 두 자리)
    const choiceErrors = (catalog: typeof FM26_CATALOG) => FORMATIONS.map((formation) => blockingProblems(validateTactic(mappedTactic(formation.id), catalog)).filter((problem) => problem.code === 'roleChoice').length)
    expect(choiceErrors(FM26_CATALOG)).toEqual([0, 2, 2, 2, 2])
    expect(unplaceableMappings()).toEqual([{ roleId: 'ip.BoxToBoxMidfielder', position: 'MC', phase: 'ip' }])
    const allowed = rung('R2').setup.catalog
    expect(choiceErrors(allowed)).toEqual([0, 0, 0, 0, 0])
    // 허락은 그 역할·그 칸 하나뿐이다: 다른 역할은 그대로 막히고, 카탈로그의 나머지는 FM26 그대로다
    const only = permissiveCatalog(FM26_CATALOG, [{ roleId: 'ip.BoxToBoxMidfielder', position: 'MC', phase: 'ip' }])
    expect(only.choicesAt('MC', 'ip', 'MC.pair').map((choice) => choice.roleId)).toEqual([...FM26_CATALOG.choicesAt('MC', 'ip', 'MC.pair').map((choice) => choice.roleId), 'ip.BoxToBoxMidfielder'])
    expect(only.choicesAt('DC', 'ip', 'DC.pair')).toEqual(FM26_CATALOG.choicesAt('DC', 'ip', 'DC.pair'))
    expect(only.role('ip.CentralDefender')).toBe(FM26_CATALOG.role('ip.CentralDefender'))
    expect(only.baseWeights('ip.BoxToBoxMidfielder')).toEqual(FM26_CATALOG.baseWeights('ip.BoxToBoxMidfielder'))
  })

  it('R3: 칸 종류의 기본 공 소유 시 역할에 비중 100이다. R2와 다른 자리는 중앙 미드 두 자리(옛 박스 투 박스)뿐이고 공 미소유 시 칸과 역할은 같다', () => {
    let different = 0
    for (const formation of FORMATIONS) {
      const r2 = mappedTactic(formation.id)
      const r3 = defaultIpTactic(formation.id)
      expect(r3.sharePct).toBe(100)
      expect(validateTactic(r3, FM26_CATALOG)).toEqual([])
      r3.slots.forEach((slot, index) => {
        const position = cellPosition(slot.ip.cell)
        expect(slot.oop, `${formation.id} ${index}`).toEqual(r2.slots[index].oop)
        expect(slot.ip.cell).toEqual(r2.slots[index].ip.cell)
        if (slot.ip.roleId === r2.slots[index].ip.roleId) return
        different++
        expect(position).toBe('MC')
        expect(r2.slots[index].ip.roleId).toBe('ip.BoxToBoxMidfielder')
        expect(slot.ip.roleId).toBe('ip.CentralMidfielder')
      })
    }
    expect(different).toBe(8)
  })

  it('R4: 프리셋 그대로다(공 소유 시 비중을 적지 않아 대장의 기본값을 그때그때 읽는다)', () => {
    for (const id of PRESET_IDS) {
      const tactic = rung('R4').setup.tacticOf!(id)
      expect(tactic).toEqual(presetTactic(id, FM26_CATALOG))
      expect(tactic.sharePct).toBeNull()
    }
    expect(defaultSharePct()).toBe(60)
  })

  it('프리셋은 모든 자리에서 두 국면의 포지션이 같아 숙련 감점을 섞지 않는다(R4에서 섞기를 꺼도 R4와 같다)', () => {
    for (const id of PRESET_IDS) {
      const tactic = rung('R4').setup.tacticOf!(id)
      tactic.slots.forEach((_, index) => {
        const profile = profileOf(tactic, index)
        expect(profile.oop.position, `${id} ${index}`).toBe(profile.ip.position)
      })
    }
    // 두 포지션이 같으면 두 숙련도 같아서 섞은 감점이 공 소유 시 숙련의 감점 그대로다
    expect(mixedPenaltySigma(16, 16, 60)).toBe(posPenaltySigma(16))
  })
})

describe('이웃한 두 단계의 견주기와 결과 글·JSON', () => {
  const slot = (index: number, starter: number | null, fit: number | null, level: SlotCapture['level']): SlotCapture => ({
    index,
    position: 'DC',
    role: 'ip.CentralDefender',
    oopPosition: 'DC',
    oopRole: 'oop.OPCentreBack',
    starter,
    fit,
    need: 20,
    level
  })
  const rows = (uids: number[]) => uids.map((uid) => ({ uid, total: 70, tier: 'good', low: false }))
  const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  const capture = (overrides: { slots: SlotCapture[]; groups: Array<{ id: string; slots: number[] }>; lists: Record<string, number[]>; surplus: string[] }): Capture => ({
    formations: { '4-4-2': { slots: overrides.slots, groups: overrides.groups.map((group) => ({ ...group, position: 'DC', roleId: 'ip.CentralDefender' })) } },
    tabs: Object.fromEntries(Object.entries(overrides.lists).map(([key, uids]) => [key, rows(uids)])),
    board: { surplus: Object.fromEntries(overrides.surplus.map((uid) => [uid, 40])), prospects: {}, overpaid: {}, overpaidTotal: 0, contracts: { expired: {}, within1y: {}, within2y: {} } }
  })
  const before = capture({
    slots: [slot(0, 9000001, 70, 'fine'), slot(1, 9000002, 60, 'normal')],
    groups: [{ id: 'g0', slots: [0] }, { id: 'g1', slots: [1] }],
    lists: { '4-4-2/g0/starter': ten, '4-4-2/g1/starter': ten, '4-4-2/g0/all': [] },
    surplus: ['9100001', '9100002']
  })
  // 0번 자리는 주전과 단계가 같고 적합도만 1점 오른다. 1번 자리는 주전이 바뀌고 단계가 오르고 적합도가 2점 내린다
  const after = capture({
    slots: [slot(0, 9000001, 71, 'fine'), slot(1, 9000003, 58, 'urgent')],
    groups: [{ id: 'h0', slots: [0] }, { id: 'h1', slots: [1] }],
    lists: { '4-4-2/h0/starter': ten, '4-4-2/h1/starter': [1, 2, 3, 4, 5, 11, 12, 13, 14, 15], '4-4-2/h0/all': [1] },
    surplus: ['9100002', '9100003', '9100004']
  })

  it('주전이 바뀐 자리, 단계가 바뀐 자리, 적합도 차이(평균·가장 큰 값·부호 있는 평균)를 센다', () => {
    const step = compareCaptures(before, after)
    expect(step.total).toEqual({ slots: 2, starters: 1, tiers: 1, fitCompared: 2, fitMean: 1.5, fitMax: 2, fitShift: -0.5 })
    expect(step.formations['4-4-2']).toEqual(step.total)
    expect(step.changes).toEqual([{ formation: '4-4-2', slot: 1, from: 9000002, to: 9000003 }])
    expect(step.groupsSame).toBe(true)
  })

  it('한쪽에 주전이 없으면 그 자리의 적합도는 견주지 않지만 주전이 바뀐 것으로는 센다', () => {
    const empty = capture({ slots: [slot(0, null, null, 'urgent'), slot(1, 9000002, 60, 'normal')], groups: [{ id: 'g0', slots: [0] }, { id: 'g1', slots: [1] }], lists: {}, surplus: [] })
    const step = compareCaptures(before, empty)
    expect(step.total).toMatchObject({ starters: 1, tiers: 1, fitCompared: 1, fitMean: 0, fitMax: 0, fitShift: 0 })
    const nothing = compareCaptures(empty, capture({ slots: [slot(0, null, null, 'urgent'), slot(1, null, null, 'urgent')], groups: [], lists: {}, surplus: [] }))
    expect(nothing.total).toMatchObject({ fitCompared: 0, fitMean: null, fitMax: null, fitShift: null })
  })

  it('탭별 상위 10명 겹침은 첫 자리가 같은 묶음끼리 견주고, 앞 단계의 목록이 빈 묶음은 뺀다', () => {
    const step = compareCaptures(before, after)
    // 즉시 전력: 0번 묶음은 같은 열 명(1.0), 1번 묶음은 다섯 명이 남음(0.5)
    expect(step.tabs.starter).toEqual({ compared: 2, mean: 0.75, min: 0.5 })
    // 전체: 앞 단계의 0번 묶음 목록이 비어 있어 견줄 것이 없다
    expect(step.tabs.all).toEqual({ compared: 0, mean: null, min: null })
    expect(step.tabs.rotation).toEqual({ compared: 0, mean: null, min: null })
  })

  it('자리 묶음이 달라지면 알리고, 같은 첫 자리의 묶음끼리만 견준다', () => {
    const merged = capture({ slots: after.formations['4-4-2'].slots, groups: [{ id: 'h0', slots: [0, 1] }], lists: { '4-4-2/h0/starter': ten }, surplus: [] })
    const step = compareCaptures(before, merged)
    expect(step.groupsSame).toBe(false)
    // 앞 단계의 1번 묶음(첫 자리 1)은 짝이 없어 견주지 않는다
    expect(step.tabs.starter).toEqual({ compared: 1, mean: 1, min: 1 })
  })

  it('대시보드 목록에서 들고 난 선수를 센다', () => {
    const step = compareCaptures(before, after)
    expect(step.board.surplus).toEqual({ left: 1, entered: 2 })
    expect(step.boardChanged).toBe(3)
  })

  it('이웃한 단계마다 보고가 하나씩 나오고, 글과 JSON에 선수 이름이 없다(번호만)', () => {
    const captures = Object.fromEntries(RUNG_IDS.map((id) => [id, id === 'R0' ? before : after])) as Record<RungId, Capture>
    const steps = ladderSteps(captures)
    expect(steps.map((step) => `${step.from}>${step.to}`)).toEqual(['R0>R1', 'R1>R2', 'R2>R3', 'R3>R4'])
    expect(steps[0].cause).toBe(STEP_CAUSE.R1)
    // 처음과 끝을 바로 견준 보고는 이웃한 단계와 따로 있다
    const overall = ladderOverall(captures)
    expect([overall.from, overall.to]).toEqual(['R0', 'R4'])
    expect(overall.total).toEqual(compareCaptures(captures.R0, captures.R4).total)
    const text = formatSteps([...steps, overall], ladderRungs()).join('\n')
    expect(text).toContain('R0 -> R1')
    expect(text).toContain('R0 -> R4')
    expect(text).toContain('주전이 바뀐 자리 1/2')
    const json = JSON.stringify(ladderJson(9000, ladderRungs(), steps, overall))
    expect(json).not.toMatch(/"name"|이름/)
    expect(JSON.parse(json).steps[0].changes).toEqual([{ formation: '4-4-2', slot: 1, from: 9000002, to: 9000003 }])
    expect(JSON.parse(json).steps[0].total.fitMean).toBe(1.5)
  })
})

describe.skipIf(!SAVE || !Number.isInteger(TEAM) || TEAM <= 0)('고정 세이브: 사다리 R0~R4', () => {
  it(
    '다섯 단계를 차례로 돌려 이웃한 단계의 차이를 기록한다. R0은 옛 기준 결과와, R4는 FM26 기준 결과와 같다',
    async () => {
      const rungs = ladderRungs()
      const captures = {} as Record<RungId, Capture>
      for (const each of rungs) {
        const started = performance.now()
        // 단계마다 세계를 따로 연다(세이브 읽기 4초쯤). 한 번에 하나만 쥔다
        captures[each.id] = await captureWorld(await openBaselineWorld(SAVE!, TEAM, each.setup))
        console.log(`[사다리] ${each.id} ${each.label}: ${Math.round(performance.now() - started)}ms`)
      }

      // R0은 옛 꼴(포메이션과 자리별 역할)로 묻는 옛 기준 결과의 길과 같다: 전술 꼴로 물어도 끝자리까지 같다
      const legacy = await captureWorld(await openBaselineWorld(SAVE!, TEAM, LEGACY_SETUP))
      const sameR0 = diffJson(JSON.parse(JSON.stringify(legacy)) as Json, JSON.parse(JSON.stringify(captures.R0)) as Json)
      expect(sameR0.length, `R0(전술 꼴로 물음)이 옛 꼴(포메이션과 자리별 역할)로 물은 결과와 다릅니다.\n${formatDiff(sameR0)}`).toBe(0)
      if (BASELINE) {
        expect(existsSync(BASELINE), `기준 결과 파일이 없습니다: ${BASELINE}`).toBe(true)
        const lines = diffJson(JSON.parse(readFileSync(BASELINE, 'utf8')) as Json, JSON.parse(JSON.stringify(legacySnapshot(TEAM, captures.R0))) as Json)
        expect(lines.length, `R0이 옛 기준 결과(FMB_BASELINE)와 다릅니다.\n${formatDiff(lines)}`).toBe(0)
      }
      // R4는 FM26 기준 결과 모드의 틀 그대로다
      if (BASELINE_FM26) {
        expect(existsSync(BASELINE_FM26), `FM26 기준 결과 파일이 없습니다: ${BASELINE_FM26}`).toBe(true)
        const lines = diffJson(JSON.parse(readFileSync(BASELINE_FM26, 'utf8')) as Json, JSON.parse(JSON.stringify(fm26Snapshot(TEAM, captures.R4, defaultSharePct()))) as Json)
        expect(lines.length, `R4가 FM26 기준 결과(FMB_BASELINE_FM26)와 다릅니다.\n${formatDiff(lines)}`).toBe(0)
      }

      const steps = ladderSteps(captures)
      const overall = ladderOverall(captures)
      console.log(`\n[사다리] 이웃한 단계의 차이와 처음과 끝의 차이(포메이션 5개 × 자리 11개 = 55자리)\n${formatSteps([...steps, overall], rungs).join('\n')}\n`)
      for (const step of steps) expect(step.groupsSame, `${step.from} -> ${step.to}: 프리셋의 자리 묶음이 달라졌습니다`).toBe(true)
      for (const step of steps) expect(step.total.slots, `${step.from} -> ${step.to}`).toBe(55)

      if (OUT) {
        mkdirSync(dirname(OUT), { recursive: true })
        writeFileSync(OUT, `${JSON.stringify(ladderJson(TEAM, rungs, steps, overall), null, 2)}\n`)
        console.log(`[사다리] 결과를 썼습니다: ${OUT}`)
      }
    },
    900_000
  )
})
