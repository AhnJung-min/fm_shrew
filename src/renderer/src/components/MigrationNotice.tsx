import { useState } from 'react'
import type { Settings } from '@shared/types'
import { api } from '@/api'
import { Dialog, DialogText } from '@/components/float/Dialog'
import { settingsBus } from '@/lib/settingsBus'

/**
 * 한 번만 보이는 알림: 앱이 설정을 새 역할 체계(FM26 역할)로 옮겼을 때 무엇을 어떻게 옮겼는지, 그리고 설정 파일이 깨져 기본값으로 시작했을 때 그 사실을 알린다.
 * '확인했습니다'를 누르면 본체에 확인했다고 적어 다시 뜨지 않는다(두 알림이 함께 닫힌다). Esc나 바깥을 눌러 닫으면 이번에만 닫히고 다음에 앱을 켤 때 다시 보인다.
 */
export function MigrationNotice(props: { settings: Settings }) {
  const { migration, settingsProblem } = props.settings
  const [dismissed, setDismissed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const moved = migration && migration.acknowledged !== true ? migration : null
  if (dismissed || (!moved && !settingsProblem)) return null

  const acknowledge = async (): Promise<void> => {
    setBusy(true)
    const result = await api.migrationAck()
    setBusy(false)
    if (result.ok && result.settings) settingsBus.apply(result.settings)
    else setError(result.message ?? '확인을 기록하지 못했습니다. 다음에 앱을 켤 때 이 알림이 다시 보입니다.')
    if (result.ok) setDismissed(true)
  }

  const title = moved ? '설정을 FM26 역할에 맞춰 옮겼습니다' : '설정 파일을 읽지 못했습니다'
  return (
    <Dialog open label={title} title={title} size="m" onClose={() => setDismissed(true)} className="migration-notice">
      {moved && (
        <>
          <DialogText>
            이제 역할을 게임(FM26)과 같은 이름으로, 공 소유 시와 공 미소유 시를 나누어 봅니다. 지금까지 쓰던 포메이션과 자리 역할, 고친 가중치를 새 역할에 맞춰 옮겼습니다. 옮기면서
            달라진 것은 아래와 같습니다.
          </DialogText>
          <ul className="migration-notes">
            {moved.notes.map((note, index) => (
              <li key={index} data-kind={note.kind}>
                {note.text}
              </li>
            ))}
          </ul>
        </>
      )}
      {settingsProblem && (
        <DialogText>
          설정 파일이 깨져 있어 기본값으로 시작했습니다. 읽지 못한 파일은 지우지 않고 {settingsProblem.file} 이름으로 남겨 두었습니다. {settingsProblem.message}
        </DialogText>
      )}
      {error && (
        <p className="chat-caution" role="alert">
          {error}
        </p>
      )}
      <div className="float-dialog-actions">
        <button type="button" className="btn primary" data-dialog-first="" disabled={busy} onClick={() => void acknowledge()}>
          확인했습니다
        </button>
      </div>
    </Dialog>
  )
}
