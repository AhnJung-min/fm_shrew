import { ChevronDown } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { NeedLevelId } from '@shared/tactic'
import { Listbox, type ListOption } from '@/components/float/Listbox'
import { NEED_TONE, Tag } from '@/components/ui/Tag'
import { sceneParam } from '@/lib/preview'
import '@/styles/context.css'

/** 목록의 자리 하나: 자리 묶음 이름, 그 자리의 역할, 보강 필요도(0~100)와 수준 낱말 */
export interface SlotPickerOption {
  id: string
  /** '중앙 수비 (2자리)' */
  label: string
  /** 그 자리의 역할('볼 플레잉 센터백') */
  roleLabel: string
  need: number
  level: NeedLevelId
  levelLabel: string
}

/** 목록 끝의 두 칸을 가리키는 값(자리 묶음의 id와 겹치지 않는다) */
export const AUTO_SLOT = 'auto'
export const MANUAL_SLOT = 'manual'

/** 미리보기 장면 ?scene=slot-open은 처음 그린 자리 고르기 하나의 목록을 펼친 채 연다(사진용). 개발 판은 효과를 두 번 돌리므로 한 번만 하게 적어 둔다 */
let sceneOpened = false

/**
 * 보강할 자리를 고르는 단추(C-62). 자리 이름이 테두리와 아래 화살표가 있는 단추로 그려져 누르는 곳임을 보이고, 누르거나 Enter를 치면 자리 목록이 필요도 순으로 펼쳐진다
 * (자리 이름, 역할, 보강 필요도와 수준 낱말). 끝에 '가장 급한 자리'와 '직접 고르기'가 있다. 고르면 닫히고 초점이 단추로 돌아간다(Listbox).
 * options는 필요도가 높은 순이다. value는 자리 묶음의 id, 또는 가장 급한 자리('auto'), 직접 고르기('manual')다.
 * 가장 급한 자리일 때는 지금 가장 급한 자리의 이름을 단추에 적고 '가장 급한 자리'라고 덧붙인다(어느 자리인지 보이도록).
 * tip은 단추에 마우스를 올렸을 때의 풍선이다(화면 머리처럼 이름표 없이 놓일 때 무엇을 고르는 단추인지 알린다).
 */
export function SlotPicker(props: { options: SlotPickerOption[]; value: 'auto' | 'manual' | string; onChange(value: 'auto' | 'manual' | string): void; label?: string; tip?: string }) {
  const { options, value, onChange, label = '보강할 자리', tip } = props
  const holder = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (sceneOpened || sceneParam('scene') !== 'slot-open') return
    const trigger = holder.current?.querySelector('button')
    if (!trigger) return
    sceneOpened = true
    trigger.click()
  }, [])

  const picked = options.find((option) => option.id === value)
  const urgent = options[0]
  const list: ListOption<string>[] = [
    ...options.map((option) => ({
      value: option.id,
      label: option.label,
      detail: option.roleLabel,
      tag: <Tag tone={NEED_TONE[option.level]}>{`필요도 ${Math.round(option.need)} ${option.levelLabel}`}</Tag>
    })),
    { value: AUTO_SLOT, label: '가장 급한 자리', detail: urgent ? urgent.label : undefined },
    { value: MANUAL_SLOT, label: '직접 고르기', detail: '역할을 따로 고릅니다' }
  ]

  const button =
    value === MANUAL_SLOT ? (
      <span className="ctx-slot-name">직접 고르기</span>
    ) : picked ? (
      <span className="ctx-slot-name">{picked.label}</span>
    ) : (
      <>
        <span className="ctx-slot-name">{urgent ? urgent.label : '가장 급한 자리'}</span>
        {urgent && <span className="ctx-slot-auto">가장 급한 자리</span>}
      </>
    )

  return (
    <span className="ctx-slot" ref={holder}>
      <Listbox
        label={label}
        value={value}
        options={list}
        onChange={onChange}
        width={340}
        className="ctx-slot-button"
        button={
          // 풍선은 단추 안쪽 글에 단다(펼친 목록은 같은 요소 아래에 있어서 바깥에 달면 목록 위에서도 풍선이 뜬다)
          <span className="ctx-slot-content" data-tip={tip}>
            {button}
            <ChevronDown size={16} aria-hidden="true" />
          </span>
        }
      />
    </span>
  )
}
