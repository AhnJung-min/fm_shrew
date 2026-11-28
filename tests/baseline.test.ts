/**
 * 고정 세이브 기준 결과와 시간 검사(N-04, N-01).
 *
 * 환경 변수가 없으면 건너뛴다(저장소에는 세이브도 기준 결과 파일도 두지 않는다).
 *   FMB_TEST_SAVE            고정해 둔 세이브 사본의 경로
 *   FMB_TEST_TEAM            그 세이브에서 내 팀 번호
 *   FMB_BASELINE             옛 14역할 기준 결과 JSON의 경로(없으면 대조는 건너뛰고 시간만 잰다)
 *   FMB_BASELINE_EXACT       옛 14역할 정밀 기준 결과 JSON의 경로(2단계). 있으면 반올림하지 않은 값으로 따로 대조한다(두 번째 시험)
 *   FMB_BASELINE_FM26        FM26 기준 결과 JSON의 경로(2단계 전환). 있으면 FM26 프리셋 5개의 결과를 대조한다(세 번째 시험)
 *   FMB_BASELINE_FM26_EXACT  FM26 정밀 기준 결과 JSON의 경로. 있으면 반올림하지 않은 값으로 따로 대조한다(네 번째 시험)
 *   FMB_UPDATE_BASELINE      1이면 대조하지 않고 기준 결과를 새로 쓴다(위 경로를 준 파일 모두. 리드만 쓰고, 개발자는 자기 사본에만 쓴다.
 *                            저장소 안에서 git이 무시하지 않는 경로면 시작하자마자 멈춘다: 선수 번호가 든 파일이 커밋에 섞이지 않게)
 *
 * 기준 결과는 선수 고유 번호로만 적는다(이름 없음). 역할 가중치는 언제나 기본값이고 사용자 설정은 읽지 않는다.
 * 시간은 항상 찍고, 예산(후보 찾기 일반 50ms·가장 넓은 100ms, 기준 분포 0.5초)을 넘을 때만 실패한다. 세이브 읽기 시간은 찍기만 한다.
 *
 * 옛 14역할 모드(FMB_BASELINE, FMB_BASELINE_EXACT)는 카탈로그를 LEGACY_CATALOG로 못 박은 세계(LEGACY_SETUP)에서 돈다. 기본 카탈로그(DEFAULT_CATALOG)가
 * 무엇이 되어도 이 두 기준 결과는 그대로여야 하고(2단계 뒤에도 영구히), 이 파일과 tests/helpers/baselineWorld.ts는 기본값을 읽지 않는다(아래 도구 시험이 지킨다).
 *
 * 정밀 기준 결과(FMB_BASELINE_EXACT)는 1자리 기준 결과와 따로 만든다: 반올림 때문에 가려지는 끝자리의 흔들림을 잡으려고, 자리별 주전·후보의
 * score·effScore·z·숙련·임시 주전 여부, 필요도와 항목 점수, 묶음 id와 비교 기준, 줄의 z 평균, 기준 분포 전 항목, 탭별 상위 30명의 추천 점수와 풀이 값,
 * 대시보드 목록을 반올림 없이 적고, 포메이션마다 자리 하나씩 다른 옛 역할로 바꾼 전술의 분석도 적는다(후보 찾기 없이).
 * 1자리 기준 결과의 모드와 파일은 이 모드가 바꾸지 않는다.
 *
 * FM26 모드(FMB_BASELINE_FM26, FMB_BASELINE_FM26_EXACT)는 FM26 카탈로그의 프리셋 5개를 칸 종류의 기본 역할(공 소유 시·공 미소유 시)과 공 소유 시 비중 기본값으로
 * 놓고 같은 방식으로 대조한다(FM26_SETUP). 1자리 파일은 옛 모양에 카탈로그·비중·자리마다 공 미소유 시 역할을 더하고, 정밀 파일은 프로파일의 기준 분포 전 항목과
 * 참조 프로파일의 기준 분포, 자리마다 공 미소유 시 칸과 숙련을 더한다. 자리 역할을 바꾼 전술이나 다른 비중은 적지 않는다(프리셋 그대로만).
 * 기준 결과를 처음 쓰는 것은 전환 때 리드다.
 *
 * FM26 시간(2단계 U5)은 기준 결과 없이 시간만 잰다(맨 아래 시험): 주 전술(4-2-3-1 프리셋)의 기준 분포(빈 캐시),
 * 4-2-3-1 중앙 수비 묶음의 후보 찾기(일반·가장 넓은 조건, 탭마다)는 옛 카탈로그와 같은 예산 안이어야 한다. 참조 프로파일 40개의 기준 분포와
 * 프로파일 많이 묻기(전술 추천의 바탕)의 시간은 찍기만 한다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FM26_CATALOG } from '../src/shared/catalogFm26'
import { FIELDS } from '../src/shared/fields'
import { FORMATIONS } from '../src/shared/depth'
import { K } from '../src/shared/ledger'
import type { RoleNorms } from '../src/shared/norms'
import { LEGACY_CATALOG } from '../src/shared/roleCatalog'
import { DEFAULT_ROLE, rolesFor } from '../src/shared/roles'
import { defaultSharePct } from '../src/shared/slotProfile'
import { analyseTactic } from '../src/shared/tactic'
import { PRESET_IDS, presetTactic } from '../src/shared/tacticModel'
import type { CellValue, ColumnInfo, PlayerRow } from '../src/shared/types'
import { BUDGET_MS, diffJson, formatDiff, r1, timeIt, type Json } from './helpers/baselineDiff'
import {
  CAPTURE_TABS as TABS,
  CAPTURE_TOP as TOP,
  assertNotCommittable,
  captureWorld,
  fm26Snapshot,
  FM26_SETUP,
  gitCheckIgnore,
  groupQuery,
  LEGACY_SETUP,
  legacySnapshot,
  openBaselineWorld,
  type Capture,
  type IgnoreCheck
} from './helpers/baselineWorld'
import { alternativeRoleVariants, exact, exactAnalysis, exactCandidates, exactDashboard, exactNorms } from './helpers/exactSnapshot'

const SAVE = process.env.FMB_TEST_SAVE
const TEAM = Number(process.env.FMB_TEST_TEAM)
const BASELINE = process.env.FMB_BASELINE
const BASELINE_EXACT = process.env.FMB_BASELINE_EXACT
const BASELINE_FM26 = process.env.FMB_BASELINE_FM26
const BASELINE_FM26_EXACT = process.env.FMB_BASELINE_FM26_EXACT
const UPDATE = process.env.FMB_UPDATE_BASELINE === '1'
// 쓰는 길이면 시작하자마자 경로를 본다(오래 돌린 뒤에야 멈추지 않게)
if (UPDATE) for (const path of [BASELINE, BASELINE_EXACT, BASELINE_FM26, BASELINE_FM26_EXACT]) if (path) assertNotCommittable(path)

describe('기준 결과 대조 도구', () => {
  it('차이를 늘어남·없어짐·바뀜으로 모으고 읽기 쉽게 적는다', () => {
    const before: Json = { tabs: { 'a/b': { '10': { rank: 1, score: 70.1 }, '11': { rank: 2, score: 69 } } }, dash: { '5': 3 } }
    const after: Json = { tabs: { 'a/b': { '10': { rank: 2, score: 70.1 }, '12': { rank: 1, score: 71 } } }, dash: { '5': 3 } }
    const lines = diffJson(before, after)
    expect(lines.map((line) => `${line.kind} ${line.path}`).sort()).toEqual(
      ['added tabs.a/b.12', 'changed tabs.a/b.10.rank', 'removed tabs.a/b.11'].sort()
    )
    const text = formatDiff(lines)
    expect(text).toContain('3곳이 다릅니다')
    expect(text).toContain('바뀜 tabs.a/b.10.rank: 1 -> 2')
    expect(formatDiff(diffJson(before, before))).toBe('기준 결과와 같습니다.')
  })

  it('1자리 반올림과 중앙값 시간 재기', () => {
    expect(r1(71.24)).toBe(71.2)
    expect(r1(null)).toBeNull()
    const { median, all } = timeIt(() => 1 + 1, 5)
    expect(all).toHaveLength(5)
    expect(median).toBeGreaterThanOrEqual(0)
  })
})

describe('정밀 기준 결과 도구(tests/helpers/exactSnapshot.ts)', () => {
  const ATTRIBUTES = FIELDS.filter((field) => field.isAttr)
  const info = (header: string, field: string): ColumnInfo => ({ header, field, group: 'info', short: header, label: header, isAttr: false, numeric: field !== 'name' && field !== 'position' })
  const COLUMNS: ColumnInfo[] = [
    info('이름', 'name'),
    info('포지션', 'position'),
    info('나이', 'age'),
    info('현재 능력', 'ability'),
    info('잠재 능력', 'potential'),
    info('계약 만료', 'contractEnd'),
    ...ATTRIBUTES.map((field): ColumnInfo => ({ header: field.label, field: field.id, group: field.group, short: field.short, label: field.label, isAttr: true, numeric: true }))
  ]
  const num = (value: number): CellValue => ({ raw: String(value), num: value })
  // 지어낸 선수단: [포지션 글, 그 자리의 숙련 열 번호, 능력치 수준, 그 자리 숙련]
  const SPEC: Array<[string, number, number, number]> = [
    ['GK', 0, 12, 20], ['GK', 0, 9, 16], ['D (L)', 2, 13, 18], ['D (R)', 4, 12, 17], ['D (C)', 3, 14, 19], ['D (C)', 3, 13, 16], ['D (C)', 3, 11, 20],
    ['DM', 5, 12, 18], ['DM', 5, 11, 15], ['M (C)', 7, 14, 17], ['M (C)', 7, 12, 20], ['M (L)', 6, 12, 18], ['M (R)', 8, 13, 16],
    ['AM (C)', 10, 13, 19], ['AM (L)', 9, 12, 17], ['AM (R)', 11, 13, 20], ['ST (C)', 12, 14, 18], ['ST (C)', 12, 11, 15]
  ]
  const NAMES = SPEC.map((_, p) => `시험 선수 ${p + 1}`)
  const rows: PlayerRow[] = SPEC.map(([position, ratingAt, level, rating], p) => {
    const cells: Record<string, CellValue> = {
      이름: { raw: NAMES[p], num: null },
      포지션: { raw: position, num: null },
      나이: num(20 + (p % 12)),
      '현재 능력': num(110 + p),
      '잠재 능력': num(130 + p),
      '계약 만료': num(20280630)
    }
    ATTRIBUTES.forEach((field, j) => (cells[field.label] = num(Math.min(20, Math.max(1, level + ((p * 3 + j) % 5) - 2)))))
    return { idx: 9_000_001 + p, name: NAMES[p], cells, ratings: Array.from({ length: 15 }, (_, at) => (at === ratingAt ? rating : 1)) }
  })
  const analyse = (formation: string, slotRoles: Record<string, string> = {}) =>
    analyseTactic({ rows, columns: COLUMNS, today: { year: 2026, month: 7, day: 1 }, formation, slotRoles, roleWeights: {} })!

  /** 객체 안의 모든 숫자 */
  const numbersIn = (value: unknown): number[] => (typeof value === 'number' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(numbersIn) : [])

  it('반올림하지 않은 값을 그대로 담고, 선수는 번호로만 적는다', () => {
    const analysis = analyse('4-2-3-1')
    const snapshot = exactAnalysis(analysis) as { slots: Record<string, { starter: { idx: number; effScore: number; z: number } | null }>; groups: Record<string, unknown>; lines: Record<string, unknown> }
    expect(Object.keys(snapshot.slots).sort((a, b) => Number(a) - Number(b))).toEqual([...Array(11).keys()].map(String))
    let unrounded = 0
    analysis.slots.forEach((slot, i) => {
      const starter = slot.slot.starter
      expect(snapshot.slots[String(i)].starter?.idx ?? null).toBe(starter?.idx ?? null)
      if (!starter) return
      expect(Object.is(snapshot.slots[String(i)].starter!.effScore, starter.effScore)).toBe(true)
      expect(Object.is(snapshot.slots[String(i)].starter!.z, starter.z)).toBe(true)
      if (Math.round(starter.effScore * 10) / 10 !== starter.effScore) unrounded++
    })
    // 숙련 감점을 빼면 1자리가 아닌 값이 생긴다: 1자리 기준 결과가 가리는 값이 여기에는 그대로 있다
    expect(unrounded).toBeGreaterThan(0)
    expect(Object.keys(snapshot.groups)).toEqual(analysis.groups.map((group) => group.id))
    expect(Object.keys(snapshot.lines)).toEqual(analysis.lines.map((line) => line.id))
    const text = JSON.stringify(snapshot)
    for (const name of NAMES) expect(text, name).not.toContain(name)
    for (const value of numbersIn(snapshot)) expect(Number.isFinite(value)).toBe(true)
  })

  it('같은 입력이면 같은 JSON이고, 자리 역할이 달라지면 그 자리의 값이 달라진다', () => {
    expect(JSON.stringify(exactAnalysis(analyse('4-3-3')))).toBe(JSON.stringify(exactAnalysis(analyse('4-3-3'))))
    const base = exactAnalysis(analyse('4-3-3')) as { slots: Record<string, { role: string }> }
    const changed = exactAnalysis(analyse('4-3-3', { '4-3-3:7': 'bpd' })) as { slots: Record<string, { role: string }> }
    expect(base.slots['7'].role).toBe('cb')
    expect(changed.slots['7'].role).toBe('bpd')
    expect(diffJson(base as unknown as Json, changed as unknown as Json).some((line) => line.path.startsWith('slots.7.'))).toBe(true)
  })

  it('유한하지 않은 수는 멈추게 하고, 없는 값은 null로 적는다', () => {
    expect(exact(1.23456789)).toBe(1.23456789)
    expect(exact(null)).toBeNull()
    expect(exact(undefined)).toBeNull()
    expect(() => exact(Number.NaN)).toThrow('유한하지 않은')
    expect(() => exact(Number.POSITIVE_INFINITY)).toThrow('유한하지 않은')
  })

  it('기준 분포는 전 항목을, 없는 칸은 null로 적는다', () => {
    expect(exactNorms({ cb: { mu: 70.5, sigma: 3.25, beta: 0.28, n: 400, caRef: 100 } })).toEqual({ cb: { mu: 70.5, sigma: 3.25, beta: 0.28, betaGrow: null, n: 400, caRef: 100, poolCa: null, shift: null } })
    expect(exactNorms(undefined)).toEqual({})
  })

  it('후보 찾기 결과와 대시보드는 선수 번호로만 적고 이름을 담지 않는다', () => {
    const fit = { shown: 71.4, effective: 70.11, positionPoints: 0.64, positionSigma: 0.16, agePoints: 0.6 }
    const result = {
      ok: true,
      counts: { all: 3, starter: 1, rotation: 1, prospect: 1, free: 0 },
      matched: 3,
      ranked: 3,
      need: 61.5,
      bench: { starter: null, backup: null },
      rows: [
        { uid: 9100001, name: '지어낸 영입 후보', score: 71.4, gap: 1.5, gapEff: 0.97, categories: ['starter', 'rotation'], tier: 'strong', recommend: { total: 77.7, base: 77.7, gate: 1, fit, realism: { low: false, reasons: [] }, components: [{ id: 'immediate', points: 31.4 }] } },
        { uid: 9100002, name: '지어낸 다른 후보', score: 70.2, gap: null, gapEff: null, categories: [], tier: 'hold', recommend: { total: 60.1, base: 60.1, gate: 1, fit, realism: { low: true, reasons: ['예'] }, components: [] } }
      ]
    }
    const candidates = exactCandidates(result as never, 1) as { rows: Record<string, { rank: number; total: number; fit: Record<string, number>; low: boolean }>; counts: unknown; need: number }
    expect(Object.keys(candidates.rows)).toEqual(['9100001'])
    expect(candidates.rows['9100001']).toMatchObject({ rank: 1, total: 77.7, low: false, fit })
    expect(candidates.need).toBe(61.5)
    expect(JSON.stringify(candidates)).not.toContain('지어낸')
    const board = {
      surplus: { rows: [{ uid: 9100003, name: '지어낸 정리 후보', score: 44.44, wage: 1000, parts: { fit: 20.1, wage: 12.2, age: 12.1 }, unknown: [], fit: 'slot', slotLabel: '중앙 수비', fitGap: 3.1, fitGapSigma: 0.8, bestRole: null, wageZ: 0.3, reason: '지어낸 이름이 든 문장' }], prospects: [{ uid: 9100004, name: '지어낸 유망주', room: 15, gain: 2.345 }] },
      overpaid: { rows: [], total: 0, model: null },
      contracts: { known: 1, expired: [], within1y: [{ uid: 9100005, name: '지어낸 계약 선수', daysLeft: 120, wage: null }], within2y: [], wageWithin1y: 0 },
      recommend: { matched: 0, slot: null, rows: [] }
    }
    const dashboard = exactDashboard(board as never) as { surplus: { rows: Record<string, { score: number }>; prospects: Record<string, { gain: number }> }; contracts: { within1y: Record<string, { daysLeft: number; wage: number | null }> } }
    expect(dashboard.surplus.rows['9100003'].score).toBe(44.44)
    expect(dashboard.surplus.prospects['9100004'].gain).toBe(2.345)
    expect(dashboard.contracts.within1y['9100005']).toEqual({ daysLeft: 120, wage: null })
    expect(JSON.stringify(dashboard)).not.toContain('지어낸')
  })

  it('자리 하나씩 다른 옛 역할로 바꾼 전술들: 역할이 하나뿐인 자리는 빼고, 바꾼 역할은 그 포지션에서 고를 수 있는 기본이 아닌 역할이다', () => {
    const variants = alternativeRoleVariants(FORMATIONS)
    const expected = FORMATIONS.reduce((total, formation) => total + formation.rows.flat().filter((position) => rolesFor(position).length > 1).length, 0)
    expect(variants).toHaveLength(expected)
    expect(new Set(variants.map((variant) => variant.key)).size).toBe(variants.length)
    for (const variant of variants) {
      const [[slotKey, roleId]] = Object.entries(variant.slotRoles)
      const [formationId, index] = slotKey.split(':')
      const position = FORMATIONS.find((formation) => formation.id === formationId)!.rows.flat()[Number(index)]
      expect(formationId).toBe(variant.formation)
      expect(rolesFor(position).map((role) => role.id)).toContain(roleId)
      expect(roleId).not.toBe(DEFAULT_ROLE[position])
      expect(position).not.toBe('GK')
      expect(variant.key).toBe(`${slotKey}=${roleId}`)
    }
  })
})

describe('기준 결과의 두 모드(tests/helpers/baselineWorld.ts)', () => {
  /** 선수 번호만 담은 지어낸 재료: 포메이션 하나, 자리 둘, 묶음 하나, 탭 하나 */
  const capture: Capture = {
    formations: {
      '4-4-2': {
        slots: [
          { index: 0, position: 'ST', role: 'ip.CentreForward', oopPosition: 'ST', oopRole: 'oop.OPCentreForward', starter: 9000001, fit: 71.24, need: 33.349, level: 'recommended' },
          { index: 1, position: 'ST', role: 'ip.CentreForward', oopPosition: 'ST', oopRole: 'oop.OPCentreForward', starter: null, fit: null, need: 100, level: 'urgent' }
        ],
        groups: [{ id: 'ST:ip.CentreForward~ST:oop.OPCentreForward', position: 'ST', roleId: 'ip.CentreForward', slots: [0, 1] }]
      }
    },
    tabs: { '4-4-2/ST:ip.CentreForward~ST:oop.OPCentreForward/starter': [{ uid: 9100001, total: 77.66, tier: 'strong', low: false }, { uid: 9100002, total: 61.04, tier: 'hold', low: true }] },
    board: { surplus: { '9200001': 44.44 }, prospects: { '9200002': 2.345 }, overpaid: {}, overpaidTotal: 0, contracts: { expired: {}, within1y: { '9200003': 120 }, within2y: {} } }
  }

  it('옛 14역할 모드는 지금 파일과 같은 모양이다: 1자리로 줄이고, 공 미소유 시 역할·카탈로그·비중 칸이 없다', () => {
    const snapshot = legacySnapshot(9000, capture) as unknown as { team: number; formations: Record<string, Record<string, Record<string, unknown>>>; tabs: Record<string, Record<string, unknown>>; dashboard: Record<string, unknown> }
    expect(Object.keys(snapshot)).toEqual(['team', 'formations', 'tabs', 'dashboard'])
    expect(snapshot.formations['4-4-2']['0']).toEqual({ position: 'ST', role: 'ip.CentreForward', starter: 9000001, fit: 71.2, need: 33.3, level: 'recommended' })
    expect(snapshot.formations['4-4-2']['1']).toMatchObject({ starter: null, fit: null, need: 100 })
    expect(snapshot.tabs['4-4-2/ST:ip.CentreForward~ST:oop.OPCentreForward/starter']['9100002']).toEqual({ rank: 2, score: 61, tier: 'hold', low: true })
    expect(snapshot.dashboard).toMatchObject({ surplus: { '9200001': 44.4 }, prospects: { '9200002': 2.3 }, overpaidTotal: 0, contracts: { within1y: { '9200003': 120 } } })
  })

  it('FM26 모드는 같은 몸통에 카탈로그, 공 소유 시 비중, 자리마다 공 미소유 시 역할을 더한다', () => {
    const snapshot = fm26Snapshot(9000, capture, 60) as unknown as { catalog: string; share: number; formations: Record<string, Record<string, Record<string, unknown>>> }
    expect(snapshot.catalog).toBe('fm26')
    expect(snapshot.share).toBe(60)
    expect(snapshot.formations['4-4-2']['0']).toEqual({ position: 'ST', role: 'ip.CentreForward', oopRole: 'oop.OPCentreForward', starter: 9000001, fit: 71.2, need: 33.3, level: 'recommended' })
    // 몸통(자리 밖의 것)은 두 모드가 같다
    const { catalog, share, ...body } = fm26Snapshot(9000, capture, 60)
    expect([catalog, share]).toEqual(['fm26', 60])
    const { formations, ...others } = body
    const { formations: legacyFormations, ...legacyOthers } = legacySnapshot(9000, capture)
    expect(others).toEqual(legacyOthers)
    expect(Object.keys(formations as object)).toEqual(Object.keys(legacyFormations as object))
  })

  it('기준 결과에는 선수 번호만 있고 이름 칸이 없다', () => {
    const text = JSON.stringify([legacySnapshot(9000, capture), fm26Snapshot(9000, capture, 60)])
    expect(text).not.toMatch(/name|이름/i)
    const uids = [...text.matchAll(/"(9\d{6,7})"/g)].map((found) => found[1])
    expect(uids.length).toBeGreaterThan(0)
  })

  it('세계를 여는 틀: 옛 14역할은 카탈로그를 못 박고 옛 꼴로 묻고, FM26은 프리셋 전술로 { tactic, index } 꼴로 묻는다', () => {
    expect(LEGACY_SETUP.catalog).toBe(LEGACY_CATALOG)
    expect(LEGACY_SETUP.tacticOf).toBeUndefined()
    expect(FM26_SETUP.catalog).toBe(FM26_CATALOG)
    expect(FM26_SETUP.tacticOf!('3-5-2')).toEqual(presetTactic('3-5-2', FM26_CATALOG))
    const group = { roleId: 'ip.CentralDefender', slots: [7, 8] }
    expect(groupQuery(group, '4-2-3-1', 'rotation').slot).toEqual({ formation: '4-2-3-1', slotRoles: {}, index: 7 })
    const tactic = presetTactic('4-2-3-1', FM26_CATALOG)
    expect(groupQuery(group, '4-2-3-1', 'rotation', false, tactic).slot).toEqual({ tactic, index: 7 })
    // 가장 넓은 조건은 자격 없는 선수와 소속 모르는 구단 선수도 넣는다
    expect(groupQuery(group, '4-2-3-1', 'all', true)).toMatchObject({ onlyEligible: false, includeUnknownClub: true })
    expect(groupQuery(group, '4-2-3-1', 'all')).toMatchObject({ onlyEligible: true, includeUnknownClub: false })
  })

  it('결과 파일을 쓰기 전의 경로 검사: 저장소 안에서 git이 무시하지 않는 곳이면 멈추고, 밖이거나 git이 무시하는 곳이거나 git이 답하지 못하면 통과한다', () => {
    const asked: string[] = []
    const answer = (code: number | null): IgnoreCheck => (path) => {
      asked.push(path)
      return code
    }
    // 저장소 밖(임시 폴더)은 git에 묻지 않고 통과한다
    expect(() => assertNotCommittable(join(tmpdir(), 'fmb-out', 'a.json'), answer(1))).not.toThrow()
    expect(asked).toEqual([])
    // 저장소 안: git이 무시하지 않으면(1) 멈춘다. 절대 경로와 상대 경로가 같은 곳을 가리킨다
    expect(() => assertNotCommittable(join(process.cwd(), 'docs', 'a.json'), answer(1))).toThrow(/저장소 안에 쓰려/)
    expect(() => assertNotCommittable('docs/a.json', answer(1))).toThrow(/저장소 안에 쓰려/)
    expect(asked).toEqual(['docs/a.json', 'docs/a.json'])
    // 무시하는 곳(0)이거나 git이 답하지 못하면(null, 128) 통과한다
    for (const code of [0, null, 128]) expect(() => assertNotCommittable('review-notes/a.json', answer(code))).not.toThrow()
  })

  it.skipIf(gitCheckIgnore('node_modules/a.json', process.cwd()) !== 0)('진짜 git으로: 문서 폴더는 막고 git이 무시하는 node_modules 밑은 통과한다', () => {
    expect(() => assertNotCommittable(join(process.cwd(), 'docs', 'fmb-out.json'))).toThrow(/저장소 안에 쓰려/)
    expect(() => assertNotCommittable(join('node_modules', 'fmb-out.json'))).not.toThrow()
  })

  it('옛 14역할 기준 결과는 기본 카탈로그(DEFAULT_CATALOG)를 읽지 않는다: 세계 도우미와 이 시험이 카탈로그 고르는 곳을 불러오지 않는다', () => {
    // 기본 카탈로그가 FM26으로 바뀌어도 옛 모드의 결과가 그대로여야 하므로, 읽는 길 자체가 없어야 한다
    const [helper, test] = ['helpers/baselineWorld.ts', 'baseline.test.ts'].map((file) => readFileSync(join(__dirname, file), 'utf8'))
    for (const source of [helper, test]) {
      expect(source).not.toMatch(/^import[^\n]*shared\/catalogs'/m)
      expect(source).not.toMatch(/\b(?:activeCatalog|catalogOf)\(/)
    }
    const code = helper.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(code).not.toContain('DEFAULT_' + 'CATALOG')
  })
})

/** 기준 결과 파일을 새로 쓰거나(FMB_UPDATE_BASELINE=1) 대조한다. 대조는 차이가 없어야 통과다 */
function writeOrCompare(label: string, path: string, snapshot: Record<string, Json>): void {
  const now = JSON.parse(JSON.stringify(snapshot)) as Json
  if (UPDATE) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${JSON.stringify(snapshot)}\n`)
    console.log(`[${label}] 새로 썼습니다: ${path}`)
    return
  }
  expect(existsSync(path), `${label} 파일이 없습니다. FMB_UPDATE_BASELINE=1로 먼저 만드세요: ${path}`).toBe(true)
  const lines = diffJson(JSON.parse(readFileSync(path, 'utf8')) as Json, now)
  const text = formatDiff(lines)
  console.log(`[${label} 대조]\n${text}`)
  expect(lines.length, text).toBe(0)
}

describe.skipIf(!SAVE || !Number.isInteger(TEAM) || TEAM <= 0)('고정 세이브: 기준 결과와 시간', () => {
  it(
    '기준 결과와 같고, 시간이 예산 안이다',
    async () => {
      const report: string[] = []

      // ---- 세이브 읽기(찍기만 한다) ----
      const world = await openBaselineWorld(SAVE!, TEAM, LEGACY_SETUP)
      const { ws } = world
      report.push(`세이브 읽기 ${Math.round(world.readMs)}ms (찍기만 함)`)

      // ---- 기준 분포(역할 14개 전체) ----
      const norms = timeIt(() => {
        ws.clearScoringCaches()
        ws.roleNorms()
      }, 3)
      report.push(`기준 분포 계산 중앙값 ${Math.round(norms.median)}ms (예산 ${BUDGET_MS.norms}ms)`)

      // ---- 포메이션 5개: 자리마다 주전·적합도·필요도, 묶음마다 탭별 상위 30명, 대시보드 목록(4-2-3-1) ----
      const capture = await captureWorld(world)
      const snapshot = legacySnapshot(TEAM, capture)

      // ---- 후보 찾기 시간: 4-2-3-1의 중앙 수비 묶음(전술판 맨 위 가까이), 탭마다 ----
      const groups = capture.formations['4-2-3-1'].groups
      const probe = groups.find((group) => group.position === 'DC') ?? groups[0]
      const searches: Array<{ key: string; ordinary: number; widest: number }> = []
      for (const category of TABS) {
        const ask = (widest: boolean) => groupQuery(probe, '4-2-3-1', category, widest)
        searches.push({
          key: category,
          ordinary: timeIt(() => ws.candidates(ask(false))).median,
          widest: timeIt(() => ws.candidates(ask(true))).median
        })
      }
      for (const each of searches) {
        report.push(`후보 찾기 ${each.key.padEnd(8)} 일반 ${each.ordinary.toFixed(1)}ms (예산 ${BUDGET_MS.searchOrdinary}) / 가장 넓은 조건 ${each.widest.toFixed(1)}ms (예산 ${BUDGET_MS.searchWidest})`)
      }
      console.log(`\n[시간]\n${report.join('\n')}\n`)

      // ---- 기준 결과 쓰기 또는 대조 ----
      if (BASELINE) writeOrCompare('기준 결과', BASELINE, snapshot)

      // ---- 예산 ----
      expect(norms.median, '기준 분포 계산').toBeLessThanOrEqual(BUDGET_MS.norms)
      for (const each of searches) {
        expect(each.ordinary, `후보 찾기(일반) ${each.key}`).toBeLessThanOrEqual(BUDGET_MS.searchOrdinary)
        expect(each.widest, `후보 찾기(가장 넓은 조건) ${each.key}`).toBeLessThanOrEqual(BUDGET_MS.searchWidest)
      }
    },
    600_000
  )
})

describe.skipIf(!SAVE || !Number.isInteger(TEAM) || TEAM <= 0 || !BASELINE_EXACT)('고정 세이브: 정밀 기준 결과(반올림 없음, FMB_BASELINE_EXACT)', () => {
  it(
    '정밀 기준 결과와 같다(FMB_UPDATE_BASELINE=1이면 새로 쓴다)',
    async () => {
      const { ws, dash, state } = await openBaselineWorld(SAVE!, TEAM, LEGACY_SETUP)
      const squad = ws.squad()
      expect(squad.ok, squad.message).toBe(true)
      const analyse = (formation: string, slotRoles: Record<string, string>) =>
        analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, formation, slotRoles, roleWeights: {}, norms: squad.roleNorms })!

      const formations: Record<string, Json> = {}
      const tabs: Record<string, Json> = {}
      for (const formation of FORMATIONS) {
        const analysis = analyse(formation.id, {})
        formations[formation.id] = exactAnalysis(analysis)
        for (const group of analysis.groups) {
          for (const category of TABS) tabs[`${formation.id}/${group.id}/${category}`] = exactCandidates(ws.candidates(groupQuery(group, formation.id, category)), TOP)
        }
      }
      // 포메이션마다 자리 하나씩 다른 옛 역할로 바꾼 전술의 분석(후보 찾기는 하지 않는다)
      const alternatives: Record<string, Json> = {}
      for (const variant of alternativeRoleVariants(FORMATIONS)) alternatives[variant.key] = exactAnalysis(analyse(variant.formation, variant.slotRoles))

      state.formation = '4-2-3-1'
      const board = await dash.dashboard()
      expect(board.ok, board.message).toBe(true)
      const snapshot: Record<string, Json> = { team: TEAM, norms: exactNorms(squad.roleNorms), formations, alternatives, tabs, dashboard: exactDashboard(board) }
      const now = JSON.parse(JSON.stringify(snapshot)) as Json

      if (UPDATE) {
        mkdirSync(dirname(BASELINE_EXACT!), { recursive: true })
        writeFileSync(BASELINE_EXACT!, `${JSON.stringify(snapshot)}\n`)
        console.log(`[정밀 기준 결과] 새로 썼습니다: ${BASELINE_EXACT} (자리 분석 ${Object.keys(formations).length + Object.keys(alternatives).length}개, 후보 목록 ${Object.keys(tabs).length}개)`)
      } else {
        expect(existsSync(BASELINE_EXACT!), `정밀 기준 결과 파일이 없습니다. FMB_UPDATE_BASELINE=1로 먼저 만드세요: ${BASELINE_EXACT}`).toBe(true)
        const lines = diffJson(JSON.parse(readFileSync(BASELINE_EXACT!, 'utf8')) as Json, now)
        const text = formatDiff(lines)
        console.log(`[정밀 기준 결과 대조]\n${text}`)
        expect(lines.length, text).toBe(0)
      }
    },
    600_000
  )
})
describe.skipIf(!SAVE || !Number.isInteger(TEAM) || TEAM <= 0)('고정 세이브: FM26 기준 결과(프리셋 5개, 기본 역할, 기본 비중, FMB_BASELINE_FM26)', () => {
  it(
    'FM26 기준 결과와 같다(FMB_BASELINE_FM26이 있을 때. FMB_UPDATE_BASELINE=1이면 새로 쓴다)',
    async () => {
      const world = await openBaselineWorld(SAVE!, TEAM, FM26_SETUP)
      const capture = await captureWorld(world)
      const share = defaultSharePct()
      const snapshot = fm26Snapshot(TEAM, capture, share)

      // 파일이 없어도 모양은 본다: 프리셋 5개의 자리 11개가 모두 공 소유 시·공 미소유 시 역할을 갖고, 묶음마다 탭 5개의 목록이 있다
      expect(Object.keys(capture.formations)).toEqual(PRESET_IDS)
      for (const [id, formation] of Object.entries(capture.formations)) {
        expect(formation.slots, id).toHaveLength(11)
        for (const slot of formation.slots) {
          expect(slot.role, `${id} ${slot.index}`).toMatch(/^ip\./)
          expect(slot.oopRole, `${id} ${slot.index}`).toMatch(/^oop\./)
        }
        for (const group of formation.groups) for (const category of TABS) expect(capture.tabs[`${id}/${group.id}/${category}`], `${id}/${group.id}/${category}`).toBeDefined()
        expect(formation.groups.flatMap((group) => group.slots).sort((a, b) => a - b), id).toEqual([...Array(11).keys()])
      }
      expect(snapshot.share).toBe(Math.round(K.IP_SHARE_DEFAULT * 100))
      const filled = Object.values(capture.formations).reduce((total, formation) => total + formation.slots.filter((slot) => slot.starter !== null).length, 0)
      const tabRows = Object.values(capture.tabs).reduce((total, rows) => total + rows.length, 0)
      console.log(`\n[FM26 기준 결과] 공 소유 시 비중 ${share}, 주전이 있는 자리 ${filled}/55, 묶음 × 탭 목록 ${Object.keys(capture.tabs).length}개(선수 ${tabRows}명)`)

      if (BASELINE_FM26) writeOrCompare('FM26 기준 결과', BASELINE_FM26, snapshot)
      else console.log('[FM26 기준 결과] FMB_BASELINE_FM26이 없어 대조하지 않았습니다(리드가 FMB_UPDATE_BASELINE=1로 처음 씁니다).')
    },
    600_000
  )
})

describe.skipIf(!SAVE || !Number.isInteger(TEAM) || TEAM <= 0 || !BASELINE_FM26_EXACT)('고정 세이브: FM26 정밀 기준 결과(반올림 없음, FMB_BASELINE_FM26_EXACT)', () => {
  it(
    'FM26 정밀 기준 결과와 같다(FMB_UPDATE_BASELINE=1이면 새로 쓴다)',
    async () => {
      const { ws, dash, state, setup } = await openBaselineWorld(SAVE!, TEAM, FM26_SETUP)
      const squad = ws.squad()
      expect(squad.ok, squad.message).toBe(true)
      const share = defaultSharePct()

      const norms: RoleNorms = {}
      const formations: Record<string, Json> = {}
      const phases: Record<string, Json> = {}
      const tabs: Record<string, Json> = {}
      for (const formation of FORMATIONS) {
        const tactic = setup.tacticOf!(formation.id)
        // 프리셋 하나의 프로파일마다 기준 분포(열쇠는 카탈로그의 normKey). 같은 프로파일은 열쇠가 같으니 한 번만 담긴다
        const profileNorms = ws.normsForTactic(tactic)
        Object.assign(norms, profileNorms)
        const analysis = analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, tactic, catalog: setup.catalog, roleWeights: {}, norms: profileNorms })!
        formations[formation.id] = exactAnalysis(analysis)
        // exactAnalysis는 공 소유 시 칸만 적는다: 공 소유 시·공 미소유 시 두 칸의 포지션·역할과 주전의 공 미소유 시 숙련도 따로 적는다
        phases[formation.id] = Object.fromEntries(
          analysis.slots.map((each) => [
            String(each.slot.index),
            { ip: { position: each.profile.ip.position, role: each.profile.ip.roleId }, oop: { position: each.profile.oop.position, role: each.profile.oop.roleId }, share: each.profile.sharePct, starterOopRating: exact(each.starterOopRating) }
          ])
        )
        for (const group of analysis.groups) {
          for (const category of TABS) tabs[`${formation.id}/${group.id}/${category}`] = exactCandidates(ws.candidates(groupQuery(group, formation.id, category, false, tactic)), TOP)
        }
      }

      state.formation = '4-2-3-1'
      const board = await dash.dashboard()
      expect(board.ok, board.message).toBe(true)
      const snapshot: Record<string, Json> = {
        team: TEAM,
        catalog: 'fm26',
        share,
        norms: exactNorms(norms),
        referenceNorms: exactNorms(ws.referenceNorms('ip')),
        formations,
        phases,
        tabs,
        dashboard: exactDashboard(board)
      }
      const now = JSON.parse(JSON.stringify(snapshot)) as Json

      if (UPDATE) {
        mkdirSync(dirname(BASELINE_FM26_EXACT!), { recursive: true })
        writeFileSync(BASELINE_FM26_EXACT!, `${JSON.stringify(snapshot)}\n`)
        console.log(`[FM26 정밀 기준 결과] 새로 썼습니다: ${BASELINE_FM26_EXACT} (자리 분석 ${Object.keys(formations).length}개, 프로파일 ${Object.keys(norms).length}개, 후보 목록 ${Object.keys(tabs).length}개)`)
      } else {
        expect(existsSync(BASELINE_FM26_EXACT!), `FM26 정밀 기준 결과 파일이 없습니다. FMB_UPDATE_BASELINE=1로 먼저 만드세요: ${BASELINE_FM26_EXACT}`).toBe(true)
        const lines = diffJson(JSON.parse(readFileSync(BASELINE_FM26_EXACT!, 'utf8')) as Json, now)
        const text = formatDiff(lines)
        console.log(`[FM26 정밀 기준 결과 대조]\n${text}`)
        expect(lines.length, text).toBe(0)
      }
    },
    600_000
  )
})

describe.skipIf(!SAVE || !Number.isInteger(TEAM) || TEAM <= 0)('고정 세이브: FM26 카탈로그의 시간(기준 결과 없음, 시간만)', () => {
  it(
    '주 전술 기준 분포(빈 캐시)와 4-2-3-1 중앙 수비 묶음의 후보 찾기가 예산 안이다. 참조 40개와 프로파일 많이 묻기는 찍기만 한다',
    async () => {
      const report: string[] = []
      const tactic = presetTactic('4-2-3-1', FM26_CATALOG)
      // FM26 카탈로그를 직접 끼운다(기본 카탈로그가 무엇이든 상관없다). 주 전술은 4-2-3-1 프리셋, 역할 가중치는 기본값, 이름 저장소는 임시 폴더다
      const { ws, dash, readMs } = await openBaselineWorld(SAVE!, TEAM, FM26_SETUP)
      report.push(`세이브 읽기 ${Math.round(readMs)}ms (찍기만 함)`)

      // ---- 주 전술의 기준 분포(빈 캐시) ----
      const norms = timeIt(() => {
        ws.clearScoringCaches()
        return ws.roleNorms()
      }, 3)
      report.push(`FM26 주 전술(4-2-3-1) 기준 분포 계산 중앙값 ${Math.round(norms.median)}ms (예산 ${BUDGET_MS.norms}ms)`)

      // ---- 참조 프로파일(공 소유 시 40개. 자리 없는 선수의 가장 맞는 역할과 역할만 고른 찾기가 쓴다) ----
      const references = timeIt(() => {
        ws.clearScoringCaches()
        return ws.referenceNorms('ip')
      }, 3)
      report.push(`FM26 참조 프로파일 40개 기준 분포(빈 캐시) 중앙값 ${Math.round(references.median)}ms (찍기만 함)`)
      // ---- 프로파일 많이 묻기: 전술 추천이 바탕으로 쓰는 일(공 소유 시·공 미소유 시 역할을 짝지은 서로 다른 프로파일 200개) ----
      const profiles = []
      for (const ip of FM26_CATALOG.references('ip')) {
        for (const oop of FM26_CATALOG.references('oop')) {
          const position = ip.positions.find((each) => oop.positions.includes(each))
          if (position) profiles.push({ ip: { position, roleId: ip.roleId }, oop: { position, roleId: oop.roleId }, sharePct: 40 + 10 * (profiles.length % 5) })
        }
      }
      const many = profiles.slice(0, 200)
      const bulk = timeIt(() => {
        ws.clearScoringCaches()
        return ws.normsFor(many)
      }, 2)
      report.push(`FM26 프로파일 ${many.length}개 기준 분포(빈 캐시) 중앙값 ${Math.round(bulk.median)}ms (찍기만 함)`)

      // ---- 후보 찾기: 4-2-3-1 중앙 수비 묶음 ----
      ws.clearScoringCaches()
      const squad = ws.squad()
      expect(squad.ok, squad.message).toBe(true)
      const analysis = analyseTactic({ rows: squad.rows, columns: squad.columns, today: squad.today, tactic, catalog: FM26_CATALOG, roleWeights: {}, norms: squad.roleNorms })!
      const group = analysis.groups.find((each) => each.position === 'DC') ?? analysis.groups[0]
      const searches: Array<{ key: string; ordinary: number; widest: number }> = []
      for (const category of TABS) {
        const ask = (widest: boolean) => groupQuery(group, '4-2-3-1', category, widest, tactic)
        expect(ws.candidates(ask(false)).ok).toBe(true)
        searches.push({ key: category, ordinary: timeIt(() => ws.candidates(ask(false))).median, widest: timeIt(() => ws.candidates(ask(true))).median })
      }
      for (const each of searches) {
        report.push(`FM26 후보 찾기 ${each.key.padEnd(8)} 일반 ${each.ordinary.toFixed(1)}ms (예산 ${BUDGET_MS.searchOrdinary}) / 가장 넓은 조건 ${each.widest.toFixed(1)}ms (예산 ${BUDGET_MS.searchWidest})`)
      }
      // ---- 대시보드(찍기만 한다) ----
      const dashStart = performance.now()
      const board = await dash.dashboard()
      report.push(`FM26 대시보드 계산 ${Math.round(performance.now() - dashStart)}ms (찍기만 함, 참조 기준 분포 포함)`)
      expect(board.ok, board.message).toBe(true)
      console.log(`\n[FM26 시간]\n${report.join('\n')}\n`)

      // ---- 예산 ----
      expect(norms.median, 'FM26 주 전술 기준 분포 계산').toBeLessThanOrEqual(BUDGET_MS.norms)
      for (const each of searches) {
        expect(each.ordinary, `FM26 후보 찾기(일반) ${each.key}`).toBeLessThanOrEqual(BUDGET_MS.searchOrdinary)
        expect(each.widest, `FM26 후보 찾기(가장 넓은 조건) ${each.key}`).toBeLessThanOrEqual(BUDGET_MS.searchWidest)
      }
    },
    600_000
  )
})
