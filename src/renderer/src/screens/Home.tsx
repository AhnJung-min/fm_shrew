import { Check, CircleAlert, FolderOpen, Pause, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { extrasOf } from '@shared/connect'
import type { ApplyResult, LinkStatus, SaveFileInfo } from '@shared/game'
import { oldPluginNotice, pluginUnmetLine } from '@shared/pluginGates'
import type { AppStatus } from '@shared/types'
import { api } from '@/api'
import { confirmDialog } from '@/components/float/Dialog'
import { ClubPicker } from '@/components/ClubPicker'
import { MetaLine } from '@/components/MetaLine'
import { PageHead } from '@/components/shell/PageHead'
import type { Route } from '@/lib/nav'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading, useDelayedFlag } from '@/components/ui/Loading'
import { StepPath, type PathStep } from '@/components/ui/StepPath'
import { Tag } from '@/components/ui/Tag'
import { formatBytes, formatTime } from '@/lib/format'
import { useLinkView, type LinkView } from '@/lib/linkState'
import { sceneParam } from '@/lib/preview'
import { TRUST } from '@/lib/trust'

/** 세이브를 아직 적용하지 않았을 때 게임 쪽 말을 가리려고 linkViewOf에 끼워 넣는 빈 세이브(말에는 쓰지 않는다) */
const NO_SAVE: SaveFileInfo = { path: '', name: '', savedAt: '1970-01-01T00:00:00.000Z', bytes: 0 }

/**
 * 게임 쪽 상태의 말(C-18). linkViewOf는 세이브와 내 팀부터 따져서 그 말을 먼저 하므로, 둘을 아는 것으로 놓고 게임의 상태만 읽는다.
 * 세이브와 내 팀은 이 화면의 걸음들이 따로 말한다. 이번 실행에서 연결된 적이 있는지의 기억은 useLinkView가 함께 갱신한다.
 */
function gameViewOf(link: LinkStatus): LinkView {
  return useLinkView({ ...link, busy: false, data: { ...link.data, save: link.data.save ?? NO_SAVE, hasTeam: true } })
}

/** 상태의 아이콘: 색만으로 알리지 않는다(연결됨 체크, 꺼져 있음 멈춤, 옛 플러그인 경고) */
function StateMark(props: { icon: LinkView['icon'] }) {
  if (props.icon === 'check') return <Check size={18} className="start-mark good" aria-hidden="true" />
  if (props.icon === 'pause') return <Pause size={18} className="start-mark" aria-hidden="true" />
  if (props.icon === 'alert') return <CircleAlert size={18} className="start-mark warn" aria-hidden="true" />
  return <span className="dot idle" aria-hidden="true" />
}

/** 게임이 답하지 않는 까닭 둘과 확인하는 법(앱은 둘을 가려내지 못한다) */
function NotConnectedReasons() {
  return (
    <ol className="start-reasons">
      <li>
        <strong>FM이 꺼져 있습니다.</strong>
        <span className="muted">FM을 켜고 세이브를 불러오면 몇 초 안에 앱이 저절로 이어집니다.</span>
      </li>
      <li>
        <strong>게임 안 플러그인이 없거나 낮은 버전입니다.</strong>
        <span className="muted">
          FM이 켜져 있는데도 이 글이 계속 보이면, 게임 폴더에 이 앱의 연결 플러그인이 들어 있는지 보고 FM을 완전히 껐다가 다시 켜세요.
        </span>
      </li>
    </ol>
  )
}

/** 게임과의 연결 상태 하나: 제목, 까닭과 다음 할 일(상태마다 다르다) */
function GamePanel(props: { link: LinkStatus; view: LinkView }) {
  const { link, view } = props
  const { game } = link
  const unmet = pluginUnmetLine(game.pluginVersion)
  const pluginLine = game.connected && !game.pluginOld && (
    <p className="muted num">
      게임 안 플러그인은 {game.pluginVersion}입니다.{unmet && ` ${unmet}`}
    </p>
  )
  return (
    <section className="panel" aria-label="게임 연결">
      <div className="panel-head">
        <h2>게임</h2>
      </div>
      <div className="panel-body start-state">
        <p className="start-line">
          <StateMark icon={view.icon} />
          <strong>{view.title}</strong>
        </p>
        {view.kind === 'connected' && <p className="muted">FM이 켜져 있습니다.{game.manager && ` 감독 ${game.manager}.`}</p>}
        {view.kind === 'mainMenu' && (
          <p className="muted">FM이 켜져 있지만 아직 세이브를 불러오지 않았습니다(메인 메뉴). 게임에서 세이브를 불러오면 능력치가 지금 값으로 바뀝니다.</p>
        )}
        {view.kind === 'pluginOld' && (
          <p className="muted">
            {oldPluginNotice(game.pluginVersion)} 그 전까지는 세이브에 저장된 값만 볼 수 있고, 에디터로 값을 고칠 수 없습니다.
          </p>
        )}
        {view.kind === 'gameOff' && (
          <>
            <p className="muted">FM을 켜지 않아도 세이브에 저장된 값으로 쓸 수 있습니다. 값을 고치려면 FM을 켜야 합니다.</p>
            <p className="muted">다시 잇는 법: FM을 켜고 세이브를 불러오면 몇 초 안에 앱이 저절로 이어집니다.</p>
          </>
        )}
        {view.kind === 'notConnected' && (
          <>
            <p className="muted">FM을 켜지 않아도 세이브에 저장된 값으로 쓸 수 있습니다. 앱은 아래 두 까닭을 가려내지 못합니다.</p>
            <NotConnectedReasons />
          </>
        )}
        {pluginLine}
      </div>
    </section>
  )
}

/**
 * 연결 화면. 게임이 어떻게 이어져 있는지 보고, 쓸 세이브를 골라 적용하고, 그 세이브에서 내 팀을 확인한다.
 * 맨 위의 띠가 지금 연결 상태를 한 문장으로 말한다(위쪽 메뉴의 연결 단추와 같은 말). 세이브를 적용한 뒤에는 띠에 다음 할 일(대시보드 보기)이 있다.
 * 그 아래 왼쪽은 걸음('세이브 고르기, 내 팀 확인, 적용'), 오른쪽은 게임의 상태, 지금 쓰는 값, 이 앱이 건드리는 것이다.
 * 걸음의 끝남 표시는 실제 상태를 따르므로 내 팀 확인은 적용한 뒤에야 끝난다.
 * 믿음 문장 세 줄(TRUST)을 모두 보이는 곳은 앱에서 이 화면 하나다.
 */
export function Home(props: { status: AppStatus | null; link: LinkStatus; onNavigate: (route: Route) => void }) {
  const { status, link, onNavigate } = props
  const { data, busy } = link
  const [saves, setSaves] = useState<SaveFileInfo[] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; error?: boolean; needsConfirm?: boolean } | null>(null)
  /** 내 구단을 이미 아는데 다시 고르려고 목록을 연 상태 */
  const [repick, setRepick] = useState(false)
  const { check, teamNote } = extrasOf(link)
  const reading = useDelayedFlag(busy)
  const gameView = gameViewOf(link)
  /** 띠가 말하는 지금 연결 상태(세이브와 내 팀까지 따진 말: 위쪽 메뉴의 연결 단추와 같다) */
  const overall = useLinkView(link)

  // 미리보기 장면 ?scene=no-saves: 세이브 폴더가 비어 있는 첫 화면(목업 폴더에는 늘 세이브가 있다)
  const loadSaves = useCallback(async (): Promise<void> => setSaves(sceneParam('scene') === 'no-saves' ? [] : await api.listSaves()), [])

  // 미리보기 장면 ?scene=apply-failed: 적용에 실패한 뒤의 글과 다음 할 일 단추(다시 읽기, 세이브 폴더)를 사진으로 본다(앱에서는 sceneParam이 늘 null이다)
  useEffect(() => {
    if (sceneParam('scene') === 'apply-failed') setNotice({ text: '세이브 파일을 찾지 못했습니다.', error: true })
  }, [])

  // 게임이 저장하면 목록의 저장 시각이 바뀐다
  useEffect(() => {
    void loadSaves()
  }, [loadSaves, data.save?.savedAt])

  const applied = data.save?.path ?? null
  const chosen = picked ?? applied ?? saves?.[0]?.path ?? null
  /** 고른 세이브가 이미 적용해 둔 세이브인가(아무것도 고르지 못했으면 다시 읽을 것도 없다) */
  const rereading = chosen !== null && chosen === applied
  const saveDir = status?.saveDir.exists ? status.saveDir.dir : null
  /** 적용에 실패해서 오류 아래에 '다시 읽기'를 두는가(확인이 필요한 세이브는 다시 읽어도 같다) */
  const retryHere = notice?.error === true && notice.needsConfirm !== true

  const apply = async (): Promise<void> => {
    if (!chosen) return
    setNotice(null)
    // 미리보기 장면 ?scene=apply-fails: 적용이 잠깐 뒤 늘 실패한다(목업은 늘 성공이라 실패한 뒤의 길을 볼 수 없다). 글에 세이브 이름을 적어 '다시 읽기'가 어느 세이브를 읽는지 알 수 있다
    const result: ApplyResult =
      sceneParam('scene') === 'apply-fails'
        ? await new Promise<ApplyResult>((resolve) =>
            setTimeout(() => resolve({ ok: false, message: `“${saves?.find((save) => save.path === chosen)?.name ?? ''}”을 읽지 못했습니다.` }), 300)
          )
        : await api.applySave(chosen)
    // 앱이 확인하지 않은 게임 판의 세이브는 본체가 적용하지 않고 돌려준다. 까닭을 보이고, 그래도 쓰겠다고 하면 한 번 더 청한다(N-02)
    let done = result
    if (!result.ok && result.needsConfirm) {
      const go = await confirmDialog({
        title: '확인하지 않은 게임 버전의 세이브입니다',
        body: `${result.message}
그래도 적용하면 값이 틀리게 읽힐 수 있습니다. 읽은 값이 이상하면 앱이 점수 화면을 막고 알려 줍니다.`,
        confirm: '그래도 적용',
        danger: true
      })
      if (go) done = await api.applySave(chosen, { allowUnknownVersion: true })
    }
    setNotice({ text: done.message, error: !done.ok, needsConfirm: done.needsConfirm })
    // 실패하면 고른 세이브를 그대로 둔다: 오류 아래의 '다시 읽기'가 실패한 그 세이브를 읽고, 라디오도 거기에 남는다
    if (done.ok) setPicked(null)
    await loadSaves()
  }

  const folderButton = (
    <button className="btn ghost" onClick={() => saveDir && void api.openPath(saveDir)} data-tip={saveDir ?? undefined}>
      <FolderOpen size={16} />
      세이브 폴더
    </button>
  )

  const steps: PathStep[] = [
    {
      id: 'pick',
      title: '세이브 고르기',
      done: data.save !== null,
      current: data.save === null,
      children: (
        <>
          {saves === null ? (
            <Loading busy what="세이브 폴더" />
          ) : saves.length === 0 ? (
            <EmptyState
              compact
              reason="first"
              title="세이브 폴더에 세이브가 없습니다"
              body={`게임에서 한 번 저장해 주세요.${status && !status.saveDir.exists ? ` (${status.saveDir.dir} 폴더가 없습니다)` : ''}`}
              action={saveDir ? { label: '세이브 폴더', onClick: () => void api.openPath(saveDir) } : undefined}
            />
          ) : (
            <>
              <ul className="save-list" role="radiogroup" aria-label="세이브">
                {saves.map((save) => (
                  <li key={save.path}>
                    <label className={chosen === save.path ? 'save-row on' : 'save-row'}>
                      <input
                        type="radio"
                        name="save"
                        checked={chosen === save.path}
                        disabled={busy}
                        onChange={() => {
                          setPicked(save.path)
                          // 적용에 실패한 뒤 다른 세이브를 고르면 실패 글을 걷고 보통의 단추 줄로 돌아간다('다시 읽기'는 실패한 세이브를 읽는 단추다)
                          if (notice?.error) setNotice(null)
                        }}
                      />
                      <span className="save-name">{save.name}</span>
                      {applied === save.path && <Tag tone="mine">적용됨</Tag>}
                      {save.versionStatus === 'unsupported' && <Tag tone="warn" tip="앱이 확인하지 않은 게임 버전에서 저장한 세이브입니다. 적용하기 전에 한 번 묻습니다.">확인 안 된 버전</Tag>}
                      <span className="spacer" />
                      <span className="muted num">
                        <MetaLine items={[save.gameVersion ? `게임 ${save.gameVersion}` : null, `${formatTime(save.savedAt)} 저장`, formatBytes(save.bytes)]} />
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {saveDir && <div className="start-actions">{folderButton}</div>}
            </>
          )}
        </>
      )
    },
    {
      id: 'team',
      title: '내 팀 확인',
      done: data.save !== null && data.hasTeam,
      current: data.save !== null && !data.hasTeam,
      children: (
        <>
          {data.save === null ? (
            <p className="muted">세이브를 적용하면 그 세이브에서 내 팀을 찾습니다. 게임이 켜져 있으면 게임이 알려 준 구단을 따릅니다.</p>
          ) : (
            <>
              {data.hasTeam && (
                <p className="start-line">
                  <span>내 팀은 {data.club || '찾은 구단'}입니다.</span>
                  {!repick && (
                    <button className="btn ghost" disabled={busy} onClick={() => setRepick(true)}>
                      다시 고르기
                    </button>
                  )}
                </p>
              )}
              {teamNote && <p className="muted">{teamNote}</p>}
              {(!data.hasTeam || repick) && check.ok && (
                <ClubPicker
                  busy={busy}
                  savePath={data.save.path}
                  onChosen={() => {
                    setRepick(false)
                    onNavigate('dashboard')
                  }}
                />
              )}
            </>
          )}
        </>
      )
    },
    {
      id: 'apply',
      title: '적용',
      done: data.save !== null,
      children: (
        <>
          {/* 적용에 실패하면 이 단추 줄 대신 실패의 글과 다음 할 일(다시 읽기, 세이브 폴더)을 둔다. 확인이 필요한 세이브(needsConfirm)는 다시 읽어도 같으므로 단추 줄을 그대로 둔다 */}
          {!retryHere && (
            <div className="start-actions">
              <button className={rereading ? 'btn' : 'btn primary'} disabled={busy || !chosen} onClick={() => void apply()}>
                {reading ? '읽는 중…' : rereading ? '다시 읽기' : '적용'}
              </button>
              {reading ? (
                <Loading busy={busy} what="세이브" />
              ) : (
                <span className="muted">고른 세이브의 모든 선수를 읽어 스쿼드, 영입 후보, 에디터를 채웁니다. 몇 초 걸립니다.</span>
              )}
            </div>
          )}
          {notice && !notice.error && (
            <p className="backup-notice" role="status">
              {notice.text}
            </p>
          )}
          {notice?.error && (
            <>
              <p className="chat-caution" role="alert">
                <CircleAlert size={15} />
                {notice.text}
              </p>
              <div className="start-actions">
                {retryHere && (
                  <button className="btn" disabled={busy || !chosen} onClick={() => void apply()}>
                    다시 읽기
                  </button>
                )}
                {saveDir && folderButton}
              </div>
            </>
          )}
        </>
      )
    }
  ]

  return (
    <>
      <PageHead>
        <h1>연결</h1>
        <span className="page-sub">게임과 세이브가 어떻게 이어져 있는지 보고, 쓸 세이브를 골라 적용하세요.</span>
      </PageHead>

      <div className="page-body start-page">
        <section className="cn-hero" aria-label="연결 상태" data-tone={overall.tone}>
          <span className="cn-hero-mark" aria-hidden="true">
            <StateMark icon={overall.icon} />
          </span>
          <div className="cn-hero-text">
            <strong className="cn-hero-big">{overall.title}</strong>
            <span className="cn-hero-sub">{overall.detail}</span>
          </div>
          {data.save && (
            <div className="cn-hero-acts">
              {link.game.loaded && (
                <button className="btn hero-soft" disabled={busy} onClick={() => void api.refreshLive(true)}>
                  <RefreshCw size={15} />
                  게임에서 값 다시 받기
                </button>
              )}
              <button className="btn hero" onClick={() => onNavigate('dashboard')}>
                대시보드 보기
              </button>
            </div>
          )}
        </section>

        <div className="start">
          <section className="panel start-steps" aria-label="세이브를 쓰기까지">
            <div className="panel-head">
              <h2>세이브를 쓰기까지</h2>
            </div>
            <div className="panel-body">
              <StepPath label="세이브를 쓰기까지의 순서" steps={steps} />
            </div>
          </section>

          <div className="start-side">
          <GamePanel link={link} view={gameView} />

          {data.save && (
            <section className="panel" aria-label="지금 쓰는 값">
              <div className="panel-head">
                <h2>지금 쓰는 값</h2>
              </div>
              <div className="panel-body">
                <dl className="facts">
                  <dt>세이브</dt>
                  <dd>{data.save.name}</dd>
                  <dt>선수</dt>
                  <dd className="num">{data.players.toLocaleString()}명</dd>
                  <dt>능력치 값</dt>
                  <dd>
                    {data.source === 'game' && data.liveAt
                      ? `켜져 있는 게임의 지금 값 (${formatTime(data.liveAt)}에 받음, ${data.liveMatched.toLocaleString()}명)`
                      : `세이브에 저장된 값 (${formatTime(data.save.savedAt)} 저장)`}
                  </dd>
                </dl>
                {data.note && <p className="muted start-note">{data.note}</p>}
                {!check.ok && (
                  <div className="chat-caution ed-report" role="alert">
                    <CircleAlert size={15} />
                    <div>
                      <p>세이브 형식이 바뀐 것 같습니다. 점수 화면(대시보드, 스쿼드, 영입 후보, 선수 비교)을 막았습니다. 백업과 설정은 쓸 수 있습니다.</p>
                      <ul>
                        {check.problems.map((problem) => (
                          <li key={problem}>{problem}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                <div className="start-actions">
                  <button className="btn" onClick={() => onNavigate('squad')}>
                    스쿼드 보기
                  </button>
                  <button className="btn" onClick={() => onNavigate('targets')}>
                    영입 후보 찾기
                  </button>
                  <button className="btn" onClick={() => onNavigate('editor')}>
                    에디터 열기
                  </button>
                </div>
              </div>
            </section>
          )}

          <section className="panel" aria-label="이 앱이 건드리는 것">
            <div className="panel-head">
              <h2>이 앱이 건드리는 것</h2>
            </div>
            <div className="panel-body">
              <ul className="start-trust">
                <li>{TRUST.save}</li>
                <li>{TRUST.game}</li>
                <li>{TRUST.outbound}</li>
              </ul>
            </div>
          </section>
          </div>
        </div>
      </div>
    </>
  )
}
