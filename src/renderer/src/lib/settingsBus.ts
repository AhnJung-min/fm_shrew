import { useSyncExternalStore } from 'react'
import type { Settings } from '@shared/types'
import { api } from '@/api'

/**
 * 설정을 화면 전체가 하나로 보는 작은 저장소. 설정을 고치는 곳(설정 화면, 스쿼드의 표 간격, 글쇠로 바꾸는 글자 크기)이 모두
 * 여기에 update로 쓰고, 읽는 곳은 useSettings로 읽는다. 본체가 설정을 바꿨을 때는
 * api.onSettingsChanged로 들어와 같은 값이 된다. 본체가 돌려준 값만 믿고, 화면이 따로 어림해 앞질러 바꾸지 않는다.
 */

let current: Settings | null = null
/** 값이 바뀔 때마다 하나씩 올라가는 번호(느리게 도착한 옛 값이 새 값을 덮지 않게) */
let version = 0
const listeners = new Set<() => void>()

function put(next: Settings): void {
  current = next
  version++
  for (const listener of [...listeners]) listener()
}

export const settingsBus = {
  /** 지금 설정. 아직 받지 못했으면 null */
  get(): Settings | null {
    return current
  },
  /** 본체가 돌려준 설정으로 바뀐다. 본체가 걸러낸 칸(본체만 쓰는 칸)은 patch에 있어도 반영되지 않는다 */
  async update(patch: Partial<Settings>): Promise<Settings> {
    const next = await api.setSettings(patch)
    put(next)
    return next
  },
  /**
   * 본체가 다른 창구(전술 저장, 이전 알림 확인, 역할 가중치 묶음 적용)의 답으로 돌려준 설정을 그대로 받는다.
   * 그 창구들은 본체만 쓰는 칸(전술 묶음, 사용자 역할, 이전 기록)을 바꾸므로 update로는 쓸 수 없다
   */
  apply(next: Settings): void {
    put(next)
  },
  /** 앱이 한 번 부른다: 처음 설정을 받고, 본체가 바꾼 설정 알림을 이어 듣는다. 돌려주는 함수를 부르면 그만둔다 */
  start(): () => void {
    let active = true
    const seen = version
    void api.getSettings().then((settings) => {
      // 그 사이에 더 새로운 값이 들어왔으면 그것을 둔다
      if (active && version === seen) put(settings)
    })
    const stop = api.onSettingsChanged((settings) => {
      if (active) put(settings)
    })
    return () => {
      active = false
      stop()
    }
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
}

/** 지금 설정(받기 전에는 null). 설정이 바뀌면 다시 그려진다 */
export function useSettings(): Settings | null {
  return useSyncExternalStore(settingsBus.subscribe, settingsBus.get)
}
