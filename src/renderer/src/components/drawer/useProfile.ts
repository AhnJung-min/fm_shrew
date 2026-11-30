import { useEffect, useRef, useState } from 'react'
import type { PlayerProfile } from '@shared/world'
import { api } from '@/api'
import { profileCache, scheduleProfile } from '@/lib/playerPanel'

interface Answer {
  uid: number
  profile: PlayerProfile | null
}

/**
 * 선수 한 명의 정보(게임에 물은 답). 값은 셋 가운데 하나다: undefined는 아직 기다리는 중, null은 받지 못함(그런 선수가 없거나 게임이 대답하지 않음),
 * 그 밖에는 받은 정보다.
 *
 * - 받아 둔 정보 20명(profileCache)에 있으면 청하지 않고 바로 돌려준다(다른 선수로 넘어갈 때 깜빡이지 않게). 없을 때만 0.15초 늦춰 청한다
 *   (scheduleProfile: 줄을 빠르게 넘기면 마지막 선수만 청하고 그 선수의 답만 쓴다).
 * - key(dataKey)가 바뀌면(다른 세이브, 3분마다 새로 받은 게임 값) 받아 둔 것을 모두 비우고 지금 선수를 다시 받는다.
 *   다시 받는 동안에는 같은 선수의 앞 답을 그대로 보여 창이 접혔다 펴지지 않는다.
 * - key가 없으면(옛 부름) 받아 둔 저장소를 쓰지 않는다: 세이브가 바뀌어도 알 길이 없어 다른 사람의 정보가 남을 수 있기 때문이다.
 * name은 앞 답이 같은 사람의 것인지 확인하는 데 쓴다(세이브가 바뀌어 같은 번호가 다른 선수가 되었을 때 앞 답을 버린다).
 */
export function useProfile(uid: number | null, key: string | undefined, name: string | undefined): PlayerProfile | null | undefined {
  const [answer, setAnswer] = useState<Answer | null>(null)
  /** 마지막으로 보여 준 정보(받아 둔 저장소에서 바로 꺼낸 것도 든다). 값을 다시 받는 동안 그대로 보여 주는 데 쓴다 */
  const last = useRef<Answer | null>(null)

  let cached: PlayerProfile | undefined
  if (uid !== null && key !== undefined) {
    profileCache.use(key)
    cached = profileCache.get(uid)
  }
  const have = cached !== undefined

  useEffect(() => {
    if (uid === null || have) return
    return scheduleProfile({
      uid,
      key,
      cache: key === undefined ? undefined : profileCache,
      load: (target) => api.worldProfile(target),
      onResult: (profile) => setAnswer({ uid, profile })
    })
  }, [uid, key, have])

  if (uid === null) return null
  // 같은 선수의 앞 답이면 쓴다(이름이 다르면 세이브가 바뀐 것이라 쓰지 않는다)
  const sameOwner = (candidate: Answer | null): candidate is Answer =>
    candidate !== null && candidate.uid === uid && (candidate.profile === null || name === undefined || candidate.profile.name === name)

  let result: PlayerProfile | null | undefined
  if (cached) result = cached
  else if (sameOwner(answer)) result = answer.profile
  else if (sameOwner(last.current) && last.current.profile !== null) result = last.current.profile
  if (result) last.current = { uid, profile: result }
  return result
}
