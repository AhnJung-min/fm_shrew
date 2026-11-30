import { CircleAlert, FolderOpen, History, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { BackupEntry, BackupList, Settings } from '@shared/types'
import { api } from '@/api'
import { confirmDialog } from '@/components/float/Dialog'
import { PageHead } from '@/components/shell/PageHead'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { Tag } from '@/components/ui/Tag'
import { Toggle } from '@/components/ui/Toggle'
import { clockWord, groupByDay, lastWord } from '@/lib/backupView'
import { formatBytes, formatTime } from '@/lib/format'
import { sceneParam } from '@/lib/preview'

const KEEP_CHOICES = [3, 5, 10, 20, 30]

/** 되돌릴 때 일어나는 일의 차례(오른쪽 카드). 실제 차례라서 번호를 붙인다 */
const RESTORE_STEPS = [
  '지금 세이브를 먼저 사본으로 남깁니다. 목록에 “되돌리기 전 상태”로 보입니다.',
  '고른 사본을 세이브 자리에 되돌립니다.',
  '게임에서 그 세이브를 다시 불러오면 그때로 돌아갑니다.'
]

/**
 * 세이브 자동 백업. 맨 위 띠에 마지막 사본의 때와 자동으로 남기기 켬/끔, '지금 사본 남기기'가 있고,
 * 그 아래 왼쪽에 사본을 날짜별로 묶은 목록(사본마다 '이때로 되돌리기'와 지우기), 오른쪽에 보관(사본 수와 용량, 보관할 개수, 폴더 열기)과
 * 되돌리면 일어나는 일의 차례가 있다.
 */
export function Backups(props: { settings: Settings; onChange: (patch: Partial<Settings>) => Promise<void> }) {
  const { settings, onChange } = props
  const [list, setList] = useState<BackupList | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)

  const refresh = useCallback(async (): Promise<void> => setList(await api.backupList()), [])

  useEffect(() => {
    void refresh()
    return api.onBackupChanged(() => void refresh())
  }, [refresh])

  const backupNow = async (): Promise<void> => {
    setBusy('now')
    const result = await api.backupNow()
    setNotice({ text: result.message ?? (result.ok ? '사본을 남겼습니다.' : '사본을 남기지 못했습니다.'), error: !result.ok })
    setBusy(null)
    await refresh()
  }

  const restore = async (entry: BackupEntry): Promise<void> => {
    const ok = await confirmDialog({
      title: `“${entry.saveName}”을 ${formatTime(entry.savedAt)}에 저장된 상태로 되돌릴까요?`,
      body: '지금 세이브 폴더에 있는 파일은 먼저 사본으로 남긴 뒤에 바꿉니다.\n게임이 켜져 있으면 게임에서 이 세이브를 다시 불러와야 반영됩니다.',
      confirm: '되돌리기'
    })
    if (!ok) return
    setBusy(entry.id)
    const result = await api.backupRestore(entry.id)
    setNotice(
      result.ok
        ? { text: `“${entry.saveName}”을 ${formatTime(entry.savedAt)} 상태로 되돌렸습니다. 게임에서 다시 불러오세요.` }
        : { text: result.message ?? '되돌리지 못했습니다.', error: true }
    )
    setBusy(null)
    await refresh()
  }

  const remove = async (entry: BackupEntry): Promise<void> => {
    const ok = await confirmDialog({
      title: `${formatTime(entry.savedAt)}에 저장된 “${entry.saveName}” 사본을 지울까요?`,
      body: '되돌릴 수 없습니다.',
      confirm: '사본 지우기',
      danger: true
    })
    if (!ok) return
    setBusy(entry.id)
    await api.backupDelete(entry.id)
    setBusy(null)
    await refresh()
  }

  const entries = list?.entries ?? []

  // 미리보기 장면 ?scene=confirm: 사본이 보이면 첫 사본의 '지우기' 확인창을 연다(사진용. 답하지 않으면 아무것도 지워지지 않는다)
  const sceneOpened = useRef(false)
  useEffect(() => {
    if (sceneParam('scene') !== 'confirm' || sceneOpened.current || entries.length === 0) return
    sceneOpened.current = true
    void remove(entries[0])
  }, [entries.length])

  const now = new Date()
  const days = groupByDay(entries, now)
  const last = entries[0] ?? null

  return (
    <>
      <PageHead>
        <h1>백업</h1>
        <span className="page-sub">게임이 저장할 때마다 세이브 사본을 남깁니다.</span>
      </PageHead>

      <div className="page-body bk-page">
        {/* 맨 위 띠: 마지막 사본, 자동으로 남기기, 지금 사본 남기기 */}
        <section className="bk-hero" aria-label="백업 상태">
          <span className="bk-hero-mark" aria-hidden="true">
            <ShieldCheck size={26} />
          </span>
          <div className="bk-hero-last">
            <span className="bk-hero-label">마지막 사본</span>
            <strong className="bk-hero-big">{list === null ? '읽는 중' : last ? lastWord(last.savedAt, now) : '아직 없음'}</strong>
            <span className="bk-hero-sub">{last ? `${last.saveName}, ${formatBytes(last.bytes)}` : '게임에서 저장하면 여기에 생깁니다.'}</span>
          </div>
          <div className="bk-hero-auto">
            <Toggle
              label="게임이 저장할 때마다 자동으로 남기기"
              checked={settings.backupEnabled}
              onChange={(next) => void onChange({ backupEnabled: next })}
              hint={settings.backupEnabled ? '켜져 있습니다. 앱이 켜져 있는 동안 동작합니다.' : '꺼져 있습니다. 사본은 직접 남길 때만 생깁니다.'}
            />
          </div>
          <button className="btn hero" disabled={busy !== null} onClick={() => void backupNow()}>
            <History size={16} />
            {busy === 'now' ? '남기는 중…' : '지금 사본 남기기'}
          </button>
        </section>

        {notice && (
          <p className={notice.error ? 'chat-caution' : 'backup-notice'} role={notice.error ? 'alert' : 'status'}>
            {notice.error && <CircleAlert size={15} />}
            {notice.text}
          </p>
        )}

        <div className="bk-body">
          <section className="bk-list" aria-label="사본 목록">
            {list === null ? (
              <Loading busy what="사본 목록" />
            ) : entries.length === 0 ? (
              <EmptyState
                reason="first"
                title="아직 사본이 없습니다"
                body="게임에서 저장하면 여기에 생깁니다. 지금 있는 세이브를 바로 남기려면 위의 “지금 사본 남기기”를 누르세요."
              />
            ) : (
              days.map((day) => (
                <div key={day.key} className="bk-day">
                  <h2 className="bk-day-title">
                    {day.label}
                    {day.date && <span>{day.date}</span>}
                  </h2>
                  <ul className="bk-rows">
                    {day.entries.map((entry) => (
                      <li key={entry.id} className="bk-row">
                        <span className="bk-time-num num">{clockWord(entry.savedAt)}</span>
                        <span className="bk-save">
                          <span className="bk-save-name">{entry.saveName}</span>
                          {entry.beforeRestore && <Tag tip="되돌리기 직전에 있던 세이브를 남겨 둔 것입니다.">되돌리기 전 상태</Tag>}
                        </span>
                        <span className="bk-size num">{formatBytes(entry.bytes)}</span>
                        <button className="btn bk-restore" disabled={busy !== null} onClick={() => void restore(entry)}>
                          <RotateCcw size={15} />
                          {busy === entry.id ? '처리 중…' : '이때로 되돌리기'}
                        </button>
                        <button
                          className="btn ghost icon danger"
                          disabled={busy !== null}
                          onClick={() => void remove(entry)}
                          data-tip="이 사본 지우기"
                          aria-label={`${formatTime(entry.savedAt)}에 저장된 사본 지우기`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>

          <aside className="bk-side">
            <section className="bk-card" aria-labelledby="bk-keep-title">
              <h2 className="bk-card-title" id="bk-keep-title">
                보관
              </h2>
              <dl className="bk-facts">
                <div>
                  <dt>남아 있는 사본</dt>
                  <dd className="num">
                    {entries.length}개, {formatBytes(list?.totalBytes ?? 0)}
                  </dd>
                </div>
                <div>
                  <dt>
                    <label htmlFor="bk-keep">세이브마다 보관할 개수</label>
                  </dt>
                  <dd>
                    <select id="bk-keep" className="field" value={settings.backupKeep} onChange={(event) => void onChange({ backupKeep: Number(event.target.value) })}>
                      {KEEP_CHOICES.map((n) => (
                        <option key={n} value={n}>
                          {n}개
                        </option>
                      ))}
                    </select>
                  </dd>
                </div>
              </dl>
              {list && (
                <button className="btn" onClick={() => void api.openPath(list.dir)} data-tip={list.dir}>
                  <FolderOpen size={16} />
                  사본 폴더 열기
                </button>
              )}
            </section>

            <section className="bk-card" aria-labelledby="bk-how-title">
              <h2 className="bk-card-title" id="bk-how-title">
                되돌리면 이렇게 됩니다
              </h2>
              <ol className="bk-steps">
                {RESTORE_STEPS.map((step, at) => (
                  <li key={step}>
                    <span className="bk-step-num num" aria-hidden="true">
                      {at + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>
      </div>
    </>
  )
}
