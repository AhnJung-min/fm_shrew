import { Download, Upload } from 'lucide-react'
import { useState } from 'react'
import type { RoleBundlePreview } from '@shared/tacticApi'
import { api } from '@/api'
import { Dialog, DialogText } from '@/components/float/Dialog'
import { settingsBus } from '@/lib/settingsBus'
import '@/styles/role-tools.css'

/** 파일 고르는 창을 닫았을 때 본체가 돌려주는 글(실패가 아니라 그만둔 것이라 화면에 알리지 않는다) */
const CANCELLED = /취소했습니다|고르지 않았습니다/

/**
 * 역할 가중치 묶음의 내보내기와 가져오기(A-45). 고친 가중치를 파일 하나로 남겨 두었다가 다시 불러온다(다른 PC로 옮기거나 되돌릴 때).
 * 파일을 고르는 창은 본체가 연다(화면은 경로를 주지도 받지도 않는다). 가져오기는 먼저 무엇이 바뀌는지 보여 주고,
 * 지금 값에 합칠지 통째로 바꿀지 고른 뒤에만 설정을 바꾼다.
 */
export function RoleTools() {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null)
  const [preview, setPreview] = useState<RoleBundlePreview | null>(null)

  const exportNow = async (): Promise<void> => {
    setBusy(true)
    const result = await api.roleBundleExport()
    setBusy(false)
    // 파일 고르는 창을 그냥 닫은 것은 알릴 일이 아니다
    if (result.message && !CANCELLED.test(result.message)) setNote({ text: result.message, error: !result.ok })
  }
  const importNow = async (): Promise<void> => {
    setBusy(true)
    const result = await api.roleBundlePreview()
    setBusy(false)
    if (result.ok && result.token) {
      setNote(null)
      setPreview(result)
    } else if (result.message && !CANCELLED.test(result.message)) setNote({ text: result.message, error: true })
  }
  const apply = async (mode: 'merge' | 'replace'): Promise<void> => {
    if (!preview?.token) return
    setBusy(true)
    const result = await api.roleBundleApply(preview.token, mode)
    setBusy(false)
    if (result.ok && result.settings) settingsBus.apply(result.settings)
    setNote({ text: result.message ?? (result.ok ? '가중치를 가져왔습니다.' : '가중치를 가져오지 못했습니다.'), error: !result.ok })
    setPreview(null)
  }

  return (
    <div className="role-tools">
      <h3 className="role-tools-title">가중치를 파일로 남기고 불러오기</h3>
      <p className="muted">고친 가중치를 파일 하나로 남겨 두었다가 다시 불러옵니다. 다른 PC로 옮기거나, 고치기 전으로 되돌리고 싶을 때 씁니다.</p>
      <div className="role-tools-acts">
        <button type="button" className="btn" disabled={busy} onClick={() => void exportNow()}>
          <Download size={15} aria-hidden="true" />
          파일로 내보내기
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void importNow()}>
          <Upload size={15} aria-hidden="true" />
          파일에서 가져오기
        </button>
      </div>
      {note && (
        <p className={note.error ? 'chat-caution' : 'backup-notice'} role={note.error ? 'alert' : 'status'}>
          {note.text}
        </p>
      )}

      <Dialog open={preview !== null} label="가중치 가져오기" title="가중치 가져오기" size="m" initialFocus="cancel" onClose={() => setPreview(null)} className="role-tools-dialog">
        {preview && (
          <>
            <DialogText>{preview.message}</DialogText>
            {preview.changes.length > 0 && (
              <>
                <h4 className="role-tools-sub">바뀌는 역할</h4>
                <ul className="role-tools-list">
                  {preview.changes.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              </>
            )}
            {preview.warnings.length > 0 && (
              <>
                <h4 className="role-tools-sub">알아 둘 것</h4>
                <ul className="role-tools-list">
                  {preview.warnings.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              </>
            )}
            <DialogText>합치면 파일에 든 역할만 그 값으로 바꾸고 나머지는 그대로 둡니다. 모두 바꾸면 지금 고쳐 둔 값을 지우고 파일의 값만 남깁니다.</DialogText>
          </>
        )}
        <div className="float-dialog-actions">
          <button type="button" className="btn" data-dialog-cancel disabled={busy} onClick={() => setPreview(null)}>
            취소
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => void apply('replace')}>
            모두 바꾸기
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void apply('merge')}>
            합쳐서 가져오기
          </button>
        </div>
      </Dialog>
    </div>
  )
}
