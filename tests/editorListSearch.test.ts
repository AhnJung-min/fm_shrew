/**
 * 에디터와 선수 찾기 창이 쓰는 본체의 선수 목록(WorldService.editorList)이 이름 맞추기(src/shared/nameSearch.ts)로 맞춘다는 시험.
 * 지어낸 세이브(SaveWorld)를 서비스에 직접 끼워 넣는다. 선수 이름은 모두 지어낸 것이다(공개 저장소): 한글은 드문 성에 지어낸 이름이고,
 * 로마자는 성이 모두 지어낸 것이다.
 *
 * 환경 변수가 없으면 건너뛰는 시험이 하나 있다(맨 아래, 저장소에는 세이브를 두지 않는다).
 *   FMB_TEST_SAVE  고정해 둔 세이브 사본의 경로. 있으면 첫 찾기(색인 만들기 포함)와 다음 찾기의 시간만 찍는다(이름은 찍지 않는다)
 *   FMB_TEST_TEAM  그 세이브에서 내 팀 번호(없어도 된다)
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ATTRIBUTE_COUNT, POSITION_COUNT } from '../src/main/save/reader'
import { NO_TEAM, SEX_MALE, type SaveWorld } from '../src/main/save/world'
import { WorldService } from '../src/main/worldService'
import { nameIndexFor } from '../src/shared/nameSearch'
import { POSITION_KEYS } from '../src/shared/positions'

type Position = (typeof POSITION_KEYS)[number]

interface Spec {
  name: string
  ca: number
  /** 팀 번호. 안 적으면 다른 구단(OTHER) */
  team?: number
  /** 자연스러운 자리(숙련 20). 안 적으면 중앙 수비 */
  position?: Position
  /** 고유 번호. 안 적으면 BASE_UID + 줄 번호 */
  uid?: number
}

/** 내 팀과 다른 구단의 팀 번호 */
const MINE = 100
const OTHER = 200
/** 줄 번호 k의 고유 번호는 BASE_UID + k다(네 자리 이상) */
const BASE_UID = 41_000
const TODAY = { year: 2026, day: 3 }

/** 지어낸 세계를 만든다. 구단 순번 0은 내 구단, 1은 다른 구단이다. mineKnown이 거짓이면 내 팀을 못 찾은 세이브다 */
function buildWorld(list: Spec[], mineKnown = true): SaveWorld {
  const count = list.length
  const team = (spec: Spec): number => spec.team ?? OTHER
  const world: SaveWorld = {
    count,
    names: list.map((spec) => spec.name),
    uids: Uint32Array.from(list, (spec, k) => spec.uid ?? BASE_UID + k),
    teamIds: Uint32Array.from(list, team),
    club: Int32Array.from(list, (spec) => (team(spec) === MINE ? 0 : 1)),
    clubs: [
      { uid: 9000, name: '가온 시티', short: '가온', women: false },
      { uid: 9001, name: '나루 FC', short: '나루', women: false }
    ],
    ca: Uint16Array.from(list, (spec) => spec.ca),
    pa: Uint16Array.from(list, (spec) => Math.min(200, spec.ca + 10)),
    value: new Uint32Array(count).fill(1_000_000),
    wage: new Uint32Array(count).fill(20_000),
    contractEnd: new Uint32Array(count).fill(2029 * 1000 + 181),
    loanFrom: new Uint32Array(count).fill(NO_TEAM),
    contractTeam: Uint32Array.from(list, team),
    squadStatus: new Uint8Array(count).fill(4),
    nationId: new Uint16Array(count),
    sex: new Uint8Array(count).fill(SEX_MALE),
    birthYear: new Uint16Array(count).fill(2026 - 27),
    birthDay: new Uint16Array(count).fill(1),
    positions: new Uint8Array(count * POSITION_COUNT).fill(1),
    attributes: new Uint8Array(count * ATTRIBUTE_COUNT),
    teamId: mineKnown ? MINE : undefined,
    gameDate: TODAY
  }
  list.forEach((spec, k) => {
    world.positions[k * POSITION_COUNT + POSITION_KEYS.indexOf(spec.position ?? 'DC')] = 20
  })
  return world
}

/** 세이브를 읽은 것처럼 서비스에 끼운다. 고유 번호 → 줄 번호는 WorldService.apply와 같은 규칙이다(번호가 겹치면 -1) */
function load(ws: WorldService, world: SaveWorld): void {
  const byUid = new Map<number, number>()
  for (let k = 0; k < world.count; k++) {
    const uid = world.uids[k]
    if (uid !== 0) byUid.set(uid, byUid.has(uid) ? -1 : k)
  }
  ;(ws as unknown as { loaded: unknown }).loaded = { path: '가상.fm', mtimeMs: 1, size: 1, world, byUid, live: null, note: '' }
}

function newService(): WorldService {
  return new WorldService({
    knownTeam: () => MINE,
    rosterNames: () => [],
    rememberTeam: () => undefined,
    roleWeights: () => ({}),
    namesDir: mkdtempSync(join(tmpdir(), 'fmb-editorlist-names-'))
  })
}

function open(list: Spec[], mineKnown = true): { ws: WorldService; world: SaveWorld } {
  const world = buildWorld(list, mineKnown)
  const ws = newService()
  load(ws, world)
  return { ws, world }
}

const GIVEN = ['Anselm', 'Berthold', 'Cassian', 'Dorian', 'Evander', 'Florian', 'Gideon', 'Hartmut', 'Ignaz', 'Jasper', 'Konrad', 'Leopold', 'Matthias', 'Norbert', 'Osric', 'Percival', 'Quentin', 'Raphael', 'Sigmund', 'Tobias']
const FAMILY = ['Haalvik', 'Rossavein', 'Silvarenco', 'Eriksvold', 'Kovarnelski', 'Ferrovanda']

/** 백이십 명: 가운데 이름 'Vorelda'가 모두에게 있다. 현재 능력은 줄이 뒤일수록 높다(60부터 179까지) */
const CROWD: Spec[] = Array.from({ length: 120 }, (_, i) => ({ name: `${GIVEN[i % GIVEN.length]} Vorelda ${FAMILY[Math.floor(i / GIVEN.length)]}`, ca: 60 + i, position: 'MC' }))

/**
 * 지어낸 세계(줄 번호 k는 아래 순서). 내 팀은 0~6이다. 줄 5는 이름이 없고 줄 6은 고유 번호가 0이다(둘 다 목록에서 빠진다).
 * 내 팀 목록의 기대: 골키퍼, 중앙 수비(이름 순), 중앙 미드필더, 공격수 순이다. 줄 1이 줄 2보다 앞서지만 이름 순으로는 뒤다.
 */
const SPECS: Spec[] = [
  { name: '도서준호', ca: 110, team: MINE, position: 'GK' },
  { name: '모하람진', ca: 130, team: MINE },
  { name: '도현유찬', ca: 125, team: MINE },
  { name: 'Søren Vaubrunel', ca: 140, team: MINE, position: 'MC' },
  { name: '류안태윤', ca: 118, team: MINE, position: 'ST' },
  { name: '', ca: 190, team: MINE },
  { name: '백온재린', ca: 180, team: MINE, uid: 0 },
  // 7~11: 초성 'ㅎㅈㅎ'. 줄 9는 가운데에서 맞고 능력이 가장 높다. 줄 11은 이름 안에 띄어쓰기가 있고 줄 8과 능력이 같다
  { name: '한지후민', ca: 100 },
  { name: '한지현우', ca: 150 },
  { name: '서한지후', ca: 190 },
  { name: '한서준하', ca: 120, position: 'MC' },
  { name: '한 지후온', ca: 150, position: 'MC' },
  // 12~19: 악센트와 하이픈과 따옴표
  { name: 'Anselm Mürvelin', ca: 90, position: 'MC' },
  { name: 'Berthold Mürvelinhof', ca: 160, position: 'ST' },
  { name: 'Émile Haalvik', ca: 70, position: 'MC' },
  { name: 'Søren Kovarnelski', ca: 80, position: 'ST' },
  { name: 'Łukasz Nováltor', ca: 85 },
  { name: 'Jean-Pierre Ferrovanda', ca: 95, position: 'MC' },
  { name: "Ciaran O'Dravellan", ca: 60 },
  { name: 'Mürvelin Eriksvold', ca: 50 },
  // 20~22: 현재 능력이 같다(가나다 순으로는 린 → 안 → 채지만 줄 순서는 안 → 린 → 채)
  { name: '차온시안', ca: 111, position: 'MC' },
  { name: '차온시린', ca: 111, position: 'MC' },
  { name: '차온시채', ca: 111, position: 'MC' },
  // 23·24: 고유 번호가 겹친다(번호로는 찾을 수 없고 이름으로는 찾는다)
  { name: '진도하람', ca: 90, uid: 77_001 },
  { name: '진도하준', ca: 95, uid: 77_001 },
  // 25~144
  ...CROWD
]

const names = (ws: WorldService, text: string): string[] => ws.editorList(text).items.map((item) => item.name)
const ability = (ws: WorldService, text: string): number[] => ws.editorList(text).items.map((item) => item.ca)

describe('찾는 글이 없으면 내 팀 선수들이다(예전과 같다)', () => {
  const MY_TEAM = ['도서준호', '도현유찬', '모하람진', 'Søren Vaubrunel', '류안태윤']

  it('포지션 순서(골키퍼 → 수비 → 미드 → 공격), 같은 포지션은 이름 순이다. 이름이 없거나 번호가 0인 기록과 다른 팀은 뺀다', () => {
    const { ws } = open(SPECS)
    const result = ws.editorList('')
    expect(result.ok).toBe(true)
    expect(result.saveName).toBe('가상.fm')
    expect(result.items.map((item) => item.name)).toEqual(MY_TEAM)
  })

  it('빈 글, 띄어쓰기만, 구분 글자만 있는 글도 같다', () => {
    const { ws } = open(SPECS)
    for (const text of ['', '   ', ' - . ', '...', "'"]) expect(names(ws, text), JSON.stringify(text)).toEqual(MY_TEAM)
  })

  it('찾기를 한 뒤에도 같다(앞의 찾기가 남지 않는다)', () => {
    const { ws } = open(SPECS)
    names(ws, '한지')
    names(ws, '41008')
    expect(names(ws, '')).toEqual(MY_TEAM)
  })

  it('내 팀을 모르는 세이브는 빈 목록이다. 찾는 글이 있으면 그래도 찾는다', () => {
    const { ws } = open(SPECS, false)
    expect(ws.editorList('')).toMatchObject({ ok: true, items: [] })
    expect(names(ws, '한지')).toHaveLength(4)
  })

  it('세이브를 적용하지 않았으면 읽지 못했다는 답이다', () => {
    const ws = newService()
    expect(ws.editorList('')).toMatchObject({ ok: false, items: [] })
    expect(ws.editorList('한지')).toMatchObject({ ok: false, items: [] })
    expect(ws.editorList('41008')).toMatchObject({ ok: false, items: [] })
  })
})

describe('한글 초성, 띄어쓰기, 치는 중인 글자', () => {
  const { ws } = open(SPECS)

  it("초성 'ㅎㅈㅎ': 앞부분이 맞는 선수가 먼저(능력이 높은 순, 같으면 줄 순), 가운데에서 맞는 선수는 능력이 가장 높아도 그다음이다", () => {
    expect(names(ws, 'ㅎㅈㅎ')).toEqual(['한지현우', '한 지후온', '한지후민', '서한지후'])
    expect(names(ws, 'ㅎ ㅈ ㅎ')).toEqual(['한지현우', '한 지후온', '한지후민', '서한지후'])
  })

  it("띄어쓰기를 가리지 않는다: '한 지후' = '한지후'(이름 안의 띄어쓰기도)", () => {
    const expected = ['한 지후온', '한지후민', '서한지후']
    expect(names(ws, '한지후')).toEqual(expected)
    expect(names(ws, '한 지후')).toEqual(expected)
    expect(names(ws, '  한  지 후 ')).toEqual(expected)
  })

  it("치는 중인 끝 자음: '한ㅈ'은 한 바로 다음 글자가 ㅈ으로 시작하는 이름, '한ㅅ'은 ㅅ으로 시작하는 이름이다", () => {
    expect(names(ws, '한ㅈ')).toEqual(['한지현우', '한 지후온', '한지후민', '서한지후'])
    expect(names(ws, '한ㅅ')).toEqual(['한서준하'])
  })

  it("한글 입력기가 보여 주는 덜 된 음절 '핝'(한지를 치는 중)도 빈 목록이 아니다", () => {
    expect(names(ws, '핝')).toEqual(['한지현우', '한 지후온', '한지후민', '서한지후'])
  })

  it('현재 능력이 같으면 세이브의 줄 순서다(가나다 순이 아니다)', () => {
    expect(names(ws, '차온시')).toEqual(['차온시안', '차온시린', '차온시채'])
  })

  it('고유 번호가 겹치는 선수도 이름으로는 찾는다(현재 능력이 높은 쪽이 먼저)', () => {
    expect(names(ws, '진도하')).toEqual(['진도하준', '진도하람'])
  })

  it('찾는 글에 맞는 선수가 없으면 빈 목록이다', () => {
    expect(ws.editorList('쀼쀼')).toMatchObject({ ok: true, items: [] })
    expect(names(ws, 'zzzz')).toEqual([])
  })
})

describe('악센트와 대소문자와 구분 글자(하이픈, 따옴표, 띄어쓰기)', () => {
  const { ws } = open(SPECS)

  it('악센트를 접는다: u는 ü에, e는 é에 맞는다. 앞부분이 맞는 선수가 가운데에서 맞는 선수보다 능력이 낮아도 먼저다', () => {
    expect(names(ws, 'murvelin')).toEqual(['Mürvelin Eriksvold', 'Berthold Mürvelinhof', 'Anselm Mürvelin'])
    expect(names(ws, 'MÜRVELIN')).toEqual(['Mürvelin Eriksvold', 'Berthold Mürvelinhof', 'Anselm Mürvelin'])
    expect(names(ws, 'emile')).toEqual(['Émile Haalvik'])
    expect(names(ws, 'ÉMILE')).toEqual(['Émile Haalvik'])
  })

  it('분해로는 떨어지지 않는 글자(ø, ł)와 악센트가 겹친 글자를 쉬운 글자로 맞춘다', () => {
    expect(names(ws, 'lukasz')).toEqual(['Łukasz Nováltor'])
    expect(names(ws, 'novaltor')).toEqual(['Łukasz Nováltor'])
    expect(names(ws, 'soren')).toEqual(['Søren Vaubrunel', 'Søren Kovarnelski'])
  })

  it('띄어쓰기, 하이픈, 따옴표를 가리지 않는다', () => {
    expect(names(ws, 'soren kovarnelski')).toEqual(['Søren Kovarnelski'])
    expect(names(ws, 'jean pierre')).toEqual(['Jean-Pierre Ferrovanda'])
    expect(names(ws, 'Jean-Pierre')).toEqual(['Jean-Pierre Ferrovanda'])
    expect(names(ws, "o'dravellan")).toEqual(["Ciaran O'Dravellan"])
    expect(names(ws, 'o dravellan')).toEqual(["Ciaran O'Dravellan"])
  })

  it('내 팀 선수도 찾는 글에 맞으면 나온다(모든 선수가 대상이다)', () => {
    expect(names(ws, 'vaubrunel')).toEqual(['Søren Vaubrunel'])
  })
})

describe('고유 번호', () => {
  const { ws } = open(SPECS)

  it('숫자만 4자리 이상이면 그 번호의 선수 한 명이다(목록에 보이는 모양 그대로)', () => {
    expect(ws.editorList('41008')).toEqual({
      ok: true,
      saveName: '가상.fm',
      items: [{ uid: 41_008, name: '한지현우', age: 27, position: 'D (C)', club: '나루 FC', clubUid: 9001, ca: 150, pa: 160 }]
    })
    expect(names(ws, ' 41008 ')).toEqual(['한지현우'])
    expect(names(ws, '41000')).toEqual(['도서준호'])
  })

  it('번호가 맞는 선수가 없으면 빈 목록이다', () => {
    expect(ws.editorList('99999')).toMatchObject({ ok: true, items: [] })
    expect(names(ws, '123456789')).toEqual([])
  })

  it('번호가 0인 기록, 이름이 없는 기록, 번호가 겹치는 기록은 번호로 찾지 못한다', () => {
    expect(names(ws, '0000')).toEqual([])
    expect(names(ws, '41005')).toEqual([])
    expect(names(ws, '77001')).toEqual([])
  })

  it('세 자리 이하 숫자나 글이 섞인 것은 번호가 아니라 이름 글이다', () => {
    expect(names(ws, '410')).toEqual([])
    expect(names(ws, '41008a')).toEqual([])
  })

  it('이름이 없거나 번호가 0인 기록은 이름으로도 찾지 못한다', () => {
    expect(names(ws, '백온재')).toEqual([])
    expect(names(ws, '백온재린')).toEqual([])
  })
})

describe('80명까지, 같은 무리는 현재 능력 순', () => {
  const { ws } = open(SPECS)

  it('가운데 이름이 같은 백이십 명 가운데 현재 능력이 가장 높은 80명이 높은 순으로 나온다(세이브의 앞 80명이 아니다)', () => {
    const found = ability(ws, 'vorelda')
    expect(found).toHaveLength(80)
    expect(found).toEqual(Array.from({ length: 80 }, (_, i) => 179 - i))
    // 같은 글자를 다시 쳐도, 띄어쓰기와 대문자를 섞어도 같다
    expect(ability(ws, 'Vo Rel Da')).toEqual(found)
  })

  it('80명은 서로 다른 선수이고, 이름 앞부분이 맞는 선수는 능력이 가장 낮아도 80명 안에서 맨 앞이다', () => {
    const { ws: crowded } = open([...SPECS, { name: 'Vorelda Haalvik', ca: 20 }])
    const result = crowded.editorList('vorelda').items
    expect(result).toHaveLength(80)
    expect(new Set(result.map((item) => item.uid)).size).toBe(80)
    expect(result[0].name).toBe('Vorelda Haalvik')
    expect(result.slice(1).map((item) => item.ca)).toEqual(Array.from({ length: 79 }, (_, i) => 179 - i))
  })

  it('맞는 선수가 80명이 안 되면 모두 나온다', () => {
    expect(names(ws, 'Rossavein')).toHaveLength(20)
  })
})

describe('색인은 세이브마다 한 번만 만들고 다시 쓴다', () => {
  it('첫 찾기에서 만든 색인을 다음 찾기도 쓴다(글쇠 순서도 처음 필요할 때 한 번만 만든다)', () => {
    const { ws, world } = open(SPECS)
    ws.editorList('한지')
    const index = nameIndexFor(world, world.names)
    expect(index.folded).toHaveLength(world.count)
    for (const text of ['murvelin', 'ㅎㅈ', '한ㅈ', '41008', '']) ws.editorList(text)
    expect(nameIndexFor(world, world.names)).toBe(index)
    expect(index.keys).toBeUndefined()
    // 음절로 맞는 이름이 없는 덜 된 음절은 글쇠 순서로 다시 맞춘다: 그때 같은 색인에 글쇠 순서가 붙는다
    expect(names(ws, '핝')).toHaveLength(4)
    expect(index.keys).toHaveLength(world.count)
    const keys = index.keys
    expect(names(ws, '핝')).toHaveLength(4)
    expect(index.keys).toBe(keys)
    expect(nameIndexFor(world, world.names)).toBe(index)
  })

  it('세이브를 다시 읽어 세계가 새로 들어오면 새 이름으로 맞춘다(낡은 색인을 쓰지 않는다)', () => {
    const { ws } = open(SPECS)
    expect(names(ws, '한지현')).toEqual(['한지현우'])
    // 같은 수의 선수에서 줄 8의 이름만 바뀐 새 세계
    const reread = buildWorld(SPECS.map((spec, k) => (k === 8 ? { ...spec, name: '설하람건' } : spec)))
    load(ws, reread)
    expect(names(ws, '설하람')).toEqual(['설하람건'])
    expect(names(ws, '한지현')).toEqual([])
    expect(names(ws, '41008')).toEqual(['설하람건'])
  })
})

const SAVE = process.env.FMB_TEST_SAVE
const TEAM = Number(process.env.FMB_TEST_TEAM)

describe.skipIf(!SAVE)('고정 세이브: 에디터 찾기의 시간(FMB_TEST_SAVE가 있을 때만 돈다, 이름은 찍지 않는다)', () => {
  it(
    '첫 찾기(색인 만들기 포함)와 다음 찾기의 시간을 찍는다',
    () => {
      const ws = new WorldService({
        knownTeam: () => (Number.isInteger(TEAM) && TEAM > 0 ? TEAM : undefined),
        rosterNames: () => [],
        rememberTeam: () => undefined,
        roleWeights: () => ({}),
        namesDir: mkdtempSync(join(tmpdir(), 'fmb-editorlist-names-'))
      })
      ws.apply(SAVE!)
      const world = ws.world!
      const timed = (text: string): { ms: number; count: number; uid: number | null } => {
        const started = performance.now()
        const result = ws.editorList(text)
        return { ms: performance.now() - started, count: result.items.length, uid: result.items[0]?.uid ?? null }
      }
      // 어떤 이름이 있는지 모르니 짧은 로마자 글과 한글 초성으로 찾는다. 첫 찾기가 이름 색인을 만든다
      const first = timed('an')
      const next = timed('ma')
      const initials = timed('ㅎㅈ')
      const typing = timed('한ㅈ')
      // 앞 찾기에서 나온 선수의 고유 번호로 찾는다
      const byNumber = timed(String(first.uid ?? initials.uid ?? 0))
      const team = timed('')
      const ms = (value: number): string => `${value.toFixed(1)}ms`
      console.log(
        `[editorList] 이름 ${world.count.toLocaleString('en-US')}개: 첫 찾기(색인 포함) ${ms(first.ms)}, 다음 찾기 ${ms(next.ms)}, 초성 ${ms(initials.ms)}, 치는 중 끝 자음 ${ms(typing.ms)}, ` +
          `고유 번호 ${ms(byNumber.ms)}, 찾는 글 없음(내 팀) ${ms(team.ms)}`
      )
      // 몇 개가 나왔는지는 세이브마다 달라 따지지 않는다. 어느 찾기에서든 선수가 나와야 시간이 뜻이 있다
      expect(first.count + next.count + initials.count + typing.count).toBeGreaterThan(0)
      expect(first.ms, '색인을 만드는 데 너무 오래 걸린다').toBeLessThan(3000)
      // 치는 중 끝 자음은 맞는 이름이 없는 세이브에서는 글쇠 순서를 처음 만드느라 더 걸릴 수 있어 예산에서 뺀다(찍기만 한다)
      for (const each of [next, initials, byNumber, team]) expect(each.ms, '다음 찾기가 너무 느리다').toBeLessThan(100)
    },
    120_000
  )
})
