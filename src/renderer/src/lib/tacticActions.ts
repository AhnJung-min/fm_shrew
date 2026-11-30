import { useCallback, useState } from 'react'
import type { Phase } from '@shared/slotProfile'
import { legacySlotRolePatch, withPreset, type TacticSet } from '@shared/tacticModel'
import type { Settings } from '@shared/types'
import { api } from '@/api'
import { confirmDialog } from '@/components/float/Dialog'
import { settingsBus } from './settingsBus'
import { changedFromPreset, withBoardRole, type TacticContext } from './tacticView'

/** 전술을 고치는 동작들. 전술판과 뎁스 차트가 같은 동작을 쓴다 */
export interface TacticActions {
  /** 저장하는 중 */
  saving: boolean
  /** 저장하지 못한 까닭(화면이 한 줄로 보인다). 없으면 null */
  error: string | null
  /** 자리의 한 국면 역할을 바꾼다 */
  setRole(index: number, phase: Phase, roleId: string): void
  /** 포메이션(프리셋)을 바꾼다. 고친 전술이면 먼저 묻는다 */
  setPreset(presetId: string): void
  /** 전술 묶음을 저장한다(전술 편집 화면이 쓴다). 저장했으면 참 */
  saveSet(next: TacticSet): Promise<boolean>
}

/**
 * 주 전술을 고치는 길. 쓰는 역할 목록에 따라 저장하는 곳이 다르다:
 * 옛 14역할은 옛 설정(포메이션, 자리별 역할)을 고치고, FM26 역할은 그 세이브의 전술 묶음을 본체의 전술 창구로 저장한다
 * (본체가 다시 검사하고, 돌려준 설정을 화면 전체가 받는다).
 */
export function useTacticActions(settings: Settings, ctx: TacticContext, onSettings: (patch: Partial<Settings>) => void): TacticActions {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const saveSet = useCallback(
    async (next: TacticSet): Promise<boolean> => {
      if (next === ctx.set) return true
      setSaving(true)
      try {
        const result = await api.tacticsSave(ctx.saveKey, next)
        if (result.ok && result.settings) {
          settingsBus.apply(result.settings)
          setError(null)
          return true
        }
        setError(result.message ?? '전술을 저장하지 못했습니다.')
        return false
      } finally {
        setSaving(false)
      }
    },
    [ctx.set, ctx.saveKey]
  )

  const setRole = (index: number, phase: Phase, roleId: string): void => {
    if (ctx.legacy) {
      onSettings(legacySlotRolePatch(settings, ctx.tactic.preset ?? settings.formation, index, roleId))
      return
    }
    void saveSet(withBoardRole(ctx.set, ctx.tactic.id, index, phase, roleId))
  }

  const setPreset = (presetId: string): void => {
    if (ctx.legacy) {
      onSettings({ formation: presetId })
      return
    }
    if (presetId === ctx.tactic.preset && !changedFromPreset(ctx.tactic, ctx.catalog)) return
    void (async () => {
      if (changedFromPreset(ctx.tactic, ctx.catalog)) {
        const ok = await confirmDialog({
          title: '포메이션을 바꿀까요?',
          body: '포메이션을 바꾸면 이 전술의 자리와 역할이 새 포메이션의 기본으로 다시 놓입니다. 지금 고쳐 둔 자리와 역할은 남지 않습니다.',
          confirm: '포메이션 바꾸기',
          danger: true
        })
        if (!ok) return
      }
      await saveSet(withPreset(ctx.set, ctx.tactic.id, presetId, ctx.catalog))
    })()
  }

  return { saving, error, setRole, setPreset, saveSet }
}
