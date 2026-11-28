/**
 * 동작 버스: 글쇠(keymap.ts), 단추, 마우스 옆 단추가 "무엇을 하자"를 이름으로만 알리고, 그것을 하는 부품이 이름으로 듣는다.
 * 부품은 서로를 가져오지 않고 이 이름으로만 이어진다(찾기 칸은 'search.open'을 부르고, 그것을 듣는 찾기 창은 따로 만들어진다).
 *
 * 동작 이름은 여기 한 곳에 다 적는다. 뒤 단위가 새 이름이 필요하면 이 파일을 고치지 말고 리드에게 알린다.
 */

export interface ActionArgs {
  /** 선수 찾기 창을 연다(Ctrl+K, 사이드바 찾기 칸) */
  'search.open': void
  'nav.back': void
  'nav.forward': void
  /** 사이드바 접기·펴기 */
  'sidebar.toggle': void
  'zoom.in': void
  'zoom.out': void
  'zoom.reset': void
  /** 에디터에서 선수를 연다(값은 선수 고유 번호) */
  'editor.open': number
  /** 연결 화면을 연다(꺼진 기능 태그의 '바꾸는 법', 연결 단추) */
  'connect.open': void
}

export type ActionId = keyof ActionArgs

type Handler = (arg: never) => void

const handlers = new Map<ActionId, Set<Handler>>()

/** 동작을 듣는다. 돌려주는 함수를 부르면 듣기를 그만둔다. 같은 동작을 여럿이 들어도 된다 */
export function onAction<K extends ActionId>(id: K, handler: (arg: ActionArgs[K]) => void): () => void {
  let set = handlers.get(id)
  if (!set) handlers.set(id, (set = new Set()))
  // 같은 함수를 두 번 등록해도 해제는 한 번에 하나씩 되도록 감싼다
  const wrapped: Handler = (arg) => handler(arg as ActionArgs[K])
  set.add(wrapped)
  return () => {
    set.delete(wrapped)
  }
}

/** 동작을 알린다. 듣는 곳이 하나도 없으면 false(아무 일도 일어나지 않았다) */
export function runAction<K extends ActionId>(id: K, ...arg: ActionArgs[K] extends void ? [] : [ActionArgs[K]]): boolean {
  const set = handlers.get(id)
  if (!set || set.size === 0) return false
  // 듣는 쪽이 듣기를 그만두거나 새로 듣더라도 이번 알림은 부를 때의 목록으로 돈다
  for (const handler of [...set]) handler(arg[0] as never)
  return true
}
