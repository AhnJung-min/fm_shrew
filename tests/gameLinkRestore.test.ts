/**
 * 앱을 켤 때 지난 세이브를 다시 적용하는 차례(GameLink.restore). 기다리는 동안과 읽는 동안 상태의 busy가 참이라
 * 화면이 '세이브 없음'(첫 실행 길잡이)을 잠깐 그리지 않는다(물결 3 경계 점검 state-2). 파일이 없으면 아무것도 하지 않고,
 * 앱이 확인하지 않은 게임 판이면 적용을 건너뛰고 busy도 푼다.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ExtendedLinkStatus } from '../src/shared/connect'
import { NO_DATA } from '../src/shared/game'
import { GameLink } from '../src/main/gameLink'
import { saveWithVersion } from './helpers/saveBundle'

let dir: string
const at = (name: string): string => join(dir, name)

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'fmb-restore-'))
  writeFileSync(at('확인한판.fm'), saveWithVersion('26.3.2+2329565'))
  writeFileSync(at('새판.fm'), saveWithVersion('26.4.0+1000'))
})
afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

/** 적용에 쓰는 세계의 가짜: 적용한 경로를 기록한다(tests/gameLinkVersion.test.ts와 같은 꼴) */
function fakeWorld(applied: string[]): never {
  return {
    path: null,
    status: () => NO_DATA,
    extras: () => ({ check: { ok: true, problems: [] }, teamNote: '' }),
    apply: (path: string) => {
      applied.push(path)
      return { teamId: 1, count: 1234 }
    },
    blocked: () => null
  } as never
}

function newLink(applied: string[], seen: ExtendedLinkStatus[]): GameLink {
  return new GameLink(fakeWorld(applied), () => dir, (status) => seen.push(status))
}

describe('앱을 켤 때 지난 세이브 다시 적용하기(restore)', () => {
  it('지난 세이브가 없거나 파일이 없어졌으면 아무것도 하지 않고 읽는 중도 아니다', async () => {
    const applied: string[] = []
    const seen: ExtendedLinkStatus[] = []
    const link = newLink(applied, seen)
    await link.restore(null, 0)
    await link.restore(undefined, 0)
    await link.restore(at('없는세이브.fm'), 0)
    expect(applied).toEqual([])
    expect(seen).toEqual([])
    expect(link.status().busy).toBe(false)
  })

  it('기다리는 동안부터 읽는 중으로 알리고, 다 적용하면 푼다', async () => {
    const applied: string[] = []
    const seen: ExtendedLinkStatus[] = []
    const link = newLink(applied, seen)
    const done = link.restore(at('확인한판.fm'), 30)
    // 부르자마자(창이 처음 상태를 물을 때) 이미 읽는 중이다. 세이브는 아직 적용하지 않았다
    expect(link.status().busy).toBe(true)
    expect(link.status().data.save).toBeNull()
    expect(seen[0]?.busy).toBe(true)
    expect(applied).toEqual([])
    await done
    expect(applied).toEqual([at('확인한판.fm')])
    expect(link.status().busy).toBe(false)
    expect(seen.at(-1)?.busy).toBe(false)
    // 알린 상태 가운데 마지막 것 말고는 모두 읽는 중이다(적용하는 동안 busy가 한 번 풀렸다 다시 켜지는 깜빡임이 없다)
    expect(seen.slice(0, -1).every((status) => status.busy)).toBe(true)
  })

  it('앱이 확인하지 않은 게임 판이면 적용을 건너뛰고 읽는 중도 풀며, 까닭을 상태 글에 싣는다', async () => {
    const applied: string[] = []
    const seen: ExtendedLinkStatus[] = []
    const link = newLink(applied, seen)
    await link.restore(at('새판.fm'), 0)
    expect(applied).toEqual([])
    expect(link.status().busy).toBe(false)
    expect(link.status().data.note).toBeTruthy()
  })
})
