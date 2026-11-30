import { Search } from 'lucide-react'
import type { CSSProperties } from 'react'
import { CATEGORY_HELP, CATEGORY_LABEL, type CandidateCategory } from '@shared/world'
import { NEED_TONE, Tag } from '@/components/ui/Tag'
import { Toggle } from '@/components/ui/Toggle'
import { termTip } from '@/lib/glossary'
import type { RoleGroup } from '@/lib/tacticView'
import { AGE_MIN, AGE_NO_LIMIT, ageFromSlider, ageSliderValue, ageWord, type SlotCard } from '@/lib/targetsList'
import '@/styles/targets-list.css'

const CATEGORIES: CandidateCategory[] = ['all', 'starter', 'rotation', 'prospect', 'free']

/** 역할 고르기의 맨 위 칸(자리를 보는 동안): 아직 역할을 고르지 않았다는 값 */
const NO_ROLE = ''

/**
 * 영입 후보 '추천 순서' 보기의 왼쪽 칸. 위 카드는 어느 자리를 보강할지(보강이 급한 순의 자리 카드, 또는 역할 직접 고르기),
 * 아래 카드는 어떤 선수를 찾는지(유형 칩, 나이, 조건 셋, 이름 찾기)다. 고른 것은 표 보기와 같은 저장소에 있어 보기를 바꿔도 그대로다.
 */
export function TargetsSide(props: {
  /** 보강이 급한 순의 자리 카드. 전술 분석을 받지 못했으면 null(역할만 고른다) */
  cards: SlotCard[] | null
  /** 아직 보이지 않는 자리 수 */
  more: number
  allSlots: boolean
  onAllSlots: (next: boolean) => void
  onPickSlot: (card: SlotCard) => void
  /** 낡은 자리를 가장 급한 자리로 바꿔 열었을 때의 한 줄 알림 */
  note: string | null
  /** 자리 대신 역할을 직접 골라 찾는 중인가 */
  manual: boolean
  roleId: string
  /** 역할로 직접 찾을 때 고르는 역할들(포지션 묶음별) */
  roleGroups: readonly RoleGroup[]
  onRole: (roleId: string) => void
  category: CandidateCategory
  counts: Record<CandidateCategory, number> | null
  onCategory: (next: CandidateCategory) => void
  /** 나이 상한(글자, 비면 제한 없음) */
  maxAge: string
  onMaxAge: (next: string) => void
  onlyEligible: boolean
  onOnlyEligible: (next: boolean) => void
  expiringSoon: boolean
  onExpiringSoon: (next: boolean) => void
  includeUnknownClub: boolean
  onIncludeUnknownClub: (next: boolean) => void
  search: string
  onSearch: (next: string) => void
  /** 조건이 처음 값과 다른가(다를 때만 '조건 모두 풀기'가 보인다) */
  changed: boolean
  onReset: () => void
}) {
  const { cards, more, allSlots, onAllSlots, onPickSlot, note, manual, roleId, roleGroups, onRole, category, counts, onCategory, maxAge, onMaxAge } = props
  const age = ageSliderValue(maxAge)
  const fill = ((age - AGE_MIN) / (AGE_NO_LIMIT - AGE_MIN)) * 100
  const bySlot = cards !== null && !manual
  /** 좁은 창(900px 아래)에서는 보는 자리 카드 하나만 남기고 접는다(CSS). 그때 숨는 자리 수 */
  const narrowHidden = cards ? more + cards.length - (cards.some((card) => card.picked) ? 1 : 0) : 0
  return (
    <aside className="tg-side" aria-label="찾는 조건">
      <section className="tg-card" aria-labelledby="tg-slot-title">
        <h2 className="tg-card-title" id="tg-slot-title" data-tip={cards ? termTip('need') : undefined}>
          {cards ? '어느 자리를 보강할까요?' : '어떤 역할을 찾나요?'}
        </h2>
        {cards && <p className="tg-hint">{note ?? '급한 자리부터 보여 줍니다.'}</p>}
        {cards && (
          <ul className="tg-slots" data-all={allSlots}>
            {cards.map((card) => (
              <li key={card.id}>
                <button
                  type="button"
                  className="tg-slot"
                  data-level={card.level}
                  aria-pressed={card.picked}
                  aria-label={`${card.label}, ${card.roleLabel}, 보강 필요도 ${Math.round(card.need)} ${card.levelLabel}, ${card.starter}`}
                  data-tip={`${card.label}(${card.roleLabel}), 보강 필요도 ${Math.round(card.need)}`}
                  onClick={() => onPickSlot(card)}
                >
                  <span className="tg-need-num num">{Math.round(card.need)}</span>
                  <span className="tg-slot-text">
                    <span className="tg-slot-name">{card.label}</span>
                    <span className="tg-slot-sub">{card.starter}</span>
                  </span>
                  <Tag tone={NEED_TONE[card.level]}>{card.levelLabel}</Tag>
                </button>
              </li>
            ))}
          </ul>
        )}
        {cards && (more > 0 || allSlots || narrowHidden > 0) && (
          // 숨은 자리가 좁은 창에서만 있으면(넓은 창에는 모두 보인다) 단추도 좁은 창에서만 보인다
          <button
            type="button"
            className={more > 0 || allSlots ? 'text-btn tg-slot-more' : 'text-btn tg-slot-more tg-narrow-only'}
            aria-expanded={allSlots}
            onClick={() => onAllSlots(!allSlots)}
          >
            {allSlots ? (
              '급한 자리만 보기'
            ) : (
              <>
                {/* 좁은 창에서는 보는 자리 하나만 남기므로(CSS) 숨은 자리 수가 다르다 */}
                <span className="tg-wide-only">다른 자리 {more}곳 더 보기</span>
                <span className="tg-narrow-only">다른 자리 {narrowHidden}곳 더 보기</span>
              </>
            )}
          </button>
        )}
        {/* 역할로 직접 찾기는 드물게 쓰는 길이라 자리를 모두 폈을 때(또는 이미 역할로 찾는 중일 때)만 보인다. 자리를 모르면 역할만 고른다 */}
        {(!cards || manual || allSlots || more === 0) && (
          <label className="tg-role">
            <span className="tg-role-label">{cards ? '역할로 직접 찾기' : '역할'}</span>
            <select className="field" value={cards && !manual ? NO_ROLE : roleId} onChange={(event) => event.target.value !== NO_ROLE && onRole(event.target.value)}>
              {cards && !manual && <option value={NO_ROLE}>자리로 찾는 중</option>}
              {roleGroups.map((group) => (
                <optgroup key={group.id} label={group.label}>
                  {group.roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
      </section>

      <section className="tg-card" aria-labelledby="tg-cond-title">
        <h2 className="tg-card-title" id="tg-cond-title">
          어떤 선수를 찾나요?
        </h2>
        <div className="chips tg-kinds" role="group" aria-label="유형">
          {CATEGORIES.map((each) => (
            <button key={each} type="button" className="chip" aria-pressed={category === each} data-tip={CATEGORY_HELP[each]} onClick={() => onCategory(each)}>
              {CATEGORY_LABEL[each]}
              {counts && <span className="num faint"> {counts[each].toLocaleString()}</span>}
            </button>
          ))}
        </div>
        <label className="tg-age">
          <span className="tg-age-label">나이</span>
          <input
            type="range"
            className="tg-range"
            min={AGE_MIN}
            max={AGE_NO_LIMIT}
            step={1}
            value={age}
            aria-label="나이 상한"
            aria-valuetext={ageWord(maxAge)}
            style={{ '--fill': `${fill}%` } as CSSProperties}
            onChange={(event) => onMaxAge(ageFromSlider(Number(event.target.value)))}
          />
          <b className="tg-age-word num">{ageWord(maxAge)}</b>
        </label>
        <div className="tg-opts">
          <Toggle label={bySlot ? '이 자리를 뛸 수 있는 선수만' : '이 역할의 자리에서 뛸 수 있는 선수만'} checked={props.onlyEligible} onChange={props.onOnlyEligible} />
          <Toggle label="계약이 1년 안에 끝나는 선수만" checked={props.expiringSoon} onChange={props.onExpiringSoon} />
          <Toggle label="소속 구단을 모르는 선수도" checked={props.includeUnknownClub} onChange={props.onIncludeUnknownClub} />
        </div>
        <label className="search-box tg-search">
          <Search size={15} />
          <input
            className="field"
            placeholder="이름으로 찾기"
            aria-label="후보를 이름으로 찾기"
            data-tip="후보를 이름으로 찾습니다. 유형 자격과 상관없이 보여 줍니다."
            value={props.search}
            onChange={(event) => props.onSearch(event.target.value)}
          />
        </label>
        {props.changed && (
          <button type="button" className="text-btn tg-reset" onClick={props.onReset}>
            조건 모두 풀기
          </button>
        )}
      </section>
    </aside>
  )
}
