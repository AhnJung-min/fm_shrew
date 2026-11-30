import { activeCatalog } from '@shared/catalogs'
import { FALLBACK_NORM, type RoleNorms } from '@shared/norms'
import { tacticSaveFailed } from '@shared/tacticApi'
import { saveKeyOf, validateTacticSet } from '@shared/tacticModel'
import type { Api, Settings } from '@shared/types'

/**
 * 미리보기(`npm run web`)의 전술 창구 목업. 본체가 하는 것과 같은 검사(validateTacticSet)를 거쳐 설정 상태에 쓴다:
 * 전술 저장은 그 세이브의 묶음(세이브가 없으면 기본 묶음)에 쓰고, 기준 분포는 미리보기용 대신 값(고정 기준)으로 주고,
 * 이전 알림 확인은 알림을 확인한 것으로 적는다. 미리보기의 설정은 창을 새로 열면 처음 값으로 돌아간다(파일에 쓰지 않는다).
 */
export function mockTacticsApi(state: { getSettings(): Settings; setSettings(next: Settings): void }): Pick<Api, 'tacticsSave' | 'worldNorms' | 'migrationAck'> {
  return {
    tacticsSave: async (saveKey, set) => {
      const settings = state.getSettings()
      const key = saveKey === null ? null : saveKeyOf(saveKey)
      if (saveKey !== null && key === null) return tacticSaveFailed('세이브 파일 이름이 올바르지 않아 전술을 저장하지 못했습니다.')
      const problems = validateTacticSet(set, activeCatalog(settings))
      if (problems.length > 0) {
        const more = problems.length > 1 ? ` 고칠 곳이 모두 ${problems.length}곳입니다.` : ''
        return { ok: false, message: `전술을 저장하지 못했습니다. ${problems[0].message}${more}`, problems }
      }
      const clean = structuredClone(set)
      const next: Settings = key === null ? { ...settings, tacticsDefault: clean } : { ...settings, tactics: { ...(settings.tactics ?? {}), [key]: clean } }
      state.setSettings(next)
      return { ok: true, problems: [], settings: next }
    },
    worldNorms: async (profiles) => {
      const catalog = activeCatalog(state.getSettings())
      const norms: RoleNorms = {}
      for (const profile of profiles) norms[catalog.normKey(profile)] = FALLBACK_NORM
      return { ok: true, norms }
    },
    migrationAck: async () => {
      const settings = state.getSettings()
      if (!settings.migration && !settings.settingsProblem) return { ok: true, settings }
      const next: Settings = { ...settings, settingsProblem: undefined, ...(settings.migration ? { migration: { ...settings.migration, acknowledged: true } } : {}) }
      state.setSettings(next)
      return { ok: true, settings: next }
    }
  }
}
