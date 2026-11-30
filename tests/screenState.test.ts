import { describe, expect, it, vi } from 'vitest'
import { createScreenStore, squadScreen, targetsScreen } from '../src/renderer/src/lib/screenState'

interface Demo {
  category: string
  search: string
  openUid: number | null
}
const initial = (): Demo => ({ category: 'starter', search: '', openUid: null })

describe('screenState: 화면 밖 작은 저장소', () => {
  it('화면이 사라졌다 다시 그려져도 값이 남는다(저장소는 화면 밖이라 구독자가 없어도 값을 든다)', () => {
    const store = createScreenStore<Demo>(initial())
    const off = store.subscribe(() => undefined)
    store.set({ category: 'rotation', openUid: 1010 })
    off()
    // 화면을 떠났다 다시 온 것: 새 구독자가 같은 값을 본다
    expect(store.get()).toEqual({ category: 'rotation', search: '', openUid: 1010 })
  })

  it('set은 고친 칸만 바꾸고 구독자에게 알린다', () => {
    const store = createScreenStore<Demo>(initial())
    const listener = vi.fn()
    store.subscribe(listener)
    store.set({ search: '한' })
    expect(store.get()).toEqual({ category: 'starter', search: '한', openUid: null })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('같은 값을 다시 넣으면 알리지 않고, 값 객체도 그대로다(화면이 다시 그려지지 않는다)', () => {
    const store = createScreenStore<Demo>(initial())
    const listener = vi.fn()
    store.set({ search: '한' })
    const before = store.get()
    store.subscribe(listener)
    store.set({ search: '한' })
    store.set({})
    expect(listener).not.toHaveBeenCalled()
    expect(store.get()).toBe(before)
  })

  it('구독을 풀면 더는 알리지 않는다', () => {
    const store = createScreenStore<Demo>(initial())
    const listener = vi.fn()
    const off = store.subscribe(listener)
    off()
    store.set({ search: '한' })
    expect(listener).not.toHaveBeenCalled()
  })

  it('reset은 처음 값으로 되돌린다', () => {
    const store = createScreenStore<Demo>(initial())
    store.set({ category: 'free', openUid: 7 })
    store.reset()
    expect(store.get()).toEqual(initial())
  })

  it('scope: 처음 받는 세이브 경로는 비우지 않는다(처음 값을 지우지 않는다)', () => {
    const store = createScreenStore<Demo>(initial())
    store.set({ openUid: 1010 })
    store.scope('C:/saves/a.fm')
    expect(store.get().openUid).toBe(1010)
  })

  it('scope: 같은 경로를 되풀이해 불러도 그대로다(화면이 다시 그려질 때마다 불러도 된다)', () => {
    const store = createScreenStore<Demo>(initial())
    store.scope('C:/saves/a.fm')
    store.set({ openUid: 1010 })
    store.scope('C:/saves/a.fm')
    expect(store.get().openUid).toBe(1010)
  })

  it('scope가 바뀌면(다른 세이브) 비운다: 선수 번호가 다른 사람을 가리킬 수 있다', () => {
    const store = createScreenStore<Demo>(initial())
    store.scope('C:/saves/a.fm')
    store.set({ category: 'free', search: '한', openUid: 1010 })
    const listener = vi.fn()
    store.subscribe(listener)
    store.scope('C:/saves/b.fm')
    expect(store.get()).toEqual(initial())
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('scope: 경로가 비어 있으면(아직 읽는 중) 아무것도 하지 않는다', () => {
    const store = createScreenStore<Demo>(initial())
    store.scope('C:/saves/a.fm')
    store.set({ openUid: 1010 })
    store.scope('')
    expect(store.get().openUid).toBe(1010)
    // 비어 있다가 같은 세이브로 돌아와도 비우지 않는다
    store.scope('C:/saves/a.fm')
    expect(store.get().openUid).toBe(1010)
  })

  it('되돌릴 때마다 새로 읽는 처음 값(fresh)을 쓴다', () => {
    let remembered = 'all'
    const store = createScreenStore({ positionView: remembered, query: '' }, () => ({ positionView: remembered, query: '' }))
    remembered = 'defender'
    store.reset()
    expect(store.get().positionView).toBe('defender')
  })
})

describe('스쿼드와 영입 후보의 저장소', () => {
  it('처음 값: 스쿼드는 선수 목록 보기(적합도 높은 순, 모든 선수)·전체 포지션·골키퍼와 계약 열 접음, 영입 후보는 추천 순서 보기·즉시 전력·조건 하나만 켬(열린 선수와 보강할 자리는 여기 없다: playerPanel, slotStore)', () => {
    // 미리보기 장면 열쇠가 없는 시험 환경(주소가 없다)의 처음 값이다
    expect(squadScreen.get()).toEqual({ view: 'list', listSort: 'fit', listFilter: 'all', positionView: 'all', query: '', insightsOpen: false, hiddenGroups: ['goalkeeping', 'contract'], sort: null })
    expect(targetsScreen.get()).toEqual({
      view: 'list',
      category: 'starter',
      maxAge: '',
      onlyEligible: true,
      includeUnknownClub: false,
      expiringSoon: false,
      search: '',
      roleId: 'cb',
      sort: null
    })
  })

  it('화면을 옮겼다 와도 유형·조건·정렬·가린 열 묶음이 남고, 세이브가 바뀌면 비워진다', () => {
    targetsScreen.scope('C:/saves/a.fm')
    targetsScreen.set({ category: 'prospect', expiringSoon: true, sort: { header: '나이', dir: 'asc' }, roleId: 'st' })
    squadScreen.scope('C:/saves/a.fm')
    squadScreen.set({ view: 'depth', query: '한', hiddenGroups: ['technical', 'mental', 'physical', 'goalkeeping', 'key', 'support'] })
    // 다른 화면(스쿼드)에 갔다 오는 사이에도 영입 후보의 값은 그대로다
    expect(targetsScreen.get()).toMatchObject({ category: 'prospect', expiringSoon: true, sort: { header: '나이', dir: 'asc' }, roleId: 'st' })
    expect(squadScreen.get()).toMatchObject({ view: 'depth', query: '한', hiddenGroups: ['technical', 'mental', 'physical', 'goalkeeping', 'key', 'support'] })
    targetsScreen.scope('C:/saves/b.fm')
    squadScreen.scope('C:/saves/b.fm')
    expect(targetsScreen.get().category).toBe('starter')
    expect(targetsScreen.get().roleId).toBe('cb')
    expect(squadScreen.get().view).toBe('list')
    expect(squadScreen.get().query).toBe('')
    // 열 보기(가린 열 묶음)는 처음 모양으로 돌아온다(이 PC에 기억한 보기가 있으면 그것으로)
    expect(squadScreen.get().hiddenGroups).toEqual(['goalkeeping', 'contract'])
  })
})
