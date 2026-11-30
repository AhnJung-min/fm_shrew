import type { Settings } from '@shared/types'

/**
 * 시험에서 쓰는 설정 하나(화면 미리보기의 처음 설정과 같은 모양). 쓰는 역할 목록은 옛 14역할로 못 박아 둔다:
 * 기본 역할 목록이 바뀌어도 옛 14역할을 보는 시험이 그대로 돌고, FM26을 보는 시험은 `{ catalog: 'fm26' }`으로 부른다.
 */
export function previewSettings(over: Partial<Settings> = {}): Settings {
  return {
    saveDir: '',
    saveTeams: {},
    activeSave: '',
    density: 'compact',
    theme: 'blue',
    formation: '4-2-3-1',
    slotRoles: {},
    roleWeights: {},
    talkModel: 'claude-sonnet-5-5',
    talkEffort: 'medium',
    talkStats: { requests: 0, inputTokens: 0, outputTokens: 0 },
    matchPairs: [],
    keepRunning: true,
    backupEnabled: true,
    backupKeep: 3,
    catalog: 'legacy14',
    ...over
  }
}
