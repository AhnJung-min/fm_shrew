import { Check, CircleAlert, Info, RotateCcw, Search, Trash2, Zap } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { EditorApplyReport, EditorPlayerResult } from '@shared/connect'
import { versionOlder, type LinkStatus } from '@shared/game'
import { EDITOR_SAFE_PLUGIN } from '@shared/pluginGates'
import {
  abilityWord,
  footSummary,
  footValues,
  formatDate,
  growthRoom,
  HIDDEN_HELP,
  hiddenAttributes,
  hiddenBand,
  isGoalkeeper,
  shortRange,
  visibleAttributes
} from '@shared/playerView'
import { GOALKEEPER_AXES, OUTFIELD_AXES, profileOf } from '@shared/profile'
import type { AttributeValue } from '@shared/roles'
import {
  SAVE_ATTRIBUTE_ORDER,
  shownValue,
  type EditorListItem,
  type EditorPlayer,
  type PlayerProfile
} from '@shared/world'
import { api } from '@/api'
import { AttributeColumns } from '@/components/AttributeColumns'
import { confirmDialog } from '@/components/float/Dialog'
import { ClubLogo } from '@/components/ClubLogo'
import { MetaLine } from '@/components/MetaLine'
import { PlayerFace } from '@/components/PlayerFace'
import { PositionMap } from '@/components/PositionMap'
import { RadarChart } from '@/components/RadarChart'
import { Stepper } from '@/components/Stepper'
import { PageHead } from '@/components/shell/PageHead'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { Tag } from '@/components/ui/Tag'
import { draftOf, editorStore, editsOf, entryCells, pendingCounts, pendingLines, playerResultLine, saveStatusLine, useEditorState, type Draft } from '@/lib/editorStore'
import { attrBand } from '@/lib/format'
import { sceneParam } from '@/lib/preview'
import { TRUST } from '@/lib/trust'
import '@/styles/player.css'

const INDEX = new Map<string, number>(SAVE_ATTRIBUTE_ORDER.map((id, i) => [id, i]))

/**
 * 에디터의 선수 카드. 맨 위의 띠(얼굴, 이름, 현재 능력과 잠재 능력의 −/값/+)가 가장 먼저 읽는 덩어리이고,
 * 그 아래에 능력치 카드 셋(묶음마다 한 장), 숨은 능력치와 포지션 숙련도, 성향 그림과 기본 정보가 카드로 놓인다.
 * 고친 칸은 노란 테두리이고, 능력치 줄에는 그 칸만 되돌리는 '원래 N' 단추가 붙는다.
 */
function PlayerCard(props: {
  player: EditorPlayer
  draft: Draft
  info: PlayerProfile | null
  changed: boolean
  caProblem: string | null
  onRevert: () => void
  update: (change: (draft: Draft) => void) => void
}) {
  const { player, draft, info, changed, caProblem, onRevert, update } = props
  const editable = player.source === 'game'
  const goalkeeper = isGoalkeeper(player.positions)
  const shown = useMemo(() => draft.attributes.map(shownValue), [draft.attributes])
  const originalShown = useMemo(() => player.attributes.map(shownValue), [player.attributes])
  const originalById = useMemo(() => Object.fromEntries(SAVE_ATTRIBUTE_ORDER.map((id, i) => [id, originalShown[i]])), [originalShown])

  const attributes = useMemo(() => visibleAttributes(shown, goalkeeper), [shown, goalkeeper])
  const others = useMemo(
    () => visibleAttributes(shown, !goalkeeper).filter((attribute) => attribute.group === (goalkeeper ? 'technical' : 'goalkeeping')),
    [shown, goalkeeper]
  )
  const hidden = useMemo(() => hiddenAttributes(shown), [shown])
  const feet = footValues(shown)
  const originalFeet = footValues(originalShown)
  const foot = footSummary(feet.left, feet.right)
  const room = growthRoom(draft.ca, draft.pa)

  /** 게임 표시값(1~20)으로 고치고, 저장값(1~100)은 그 다섯 배로 적는다. 원래 값으로 돌아오면 저장값도 원래대로 둔다 */
  const setAttribute = (id: string, value: number): void => {
    const index = INDEX.get(id)
    if (index === undefined) return
    update((d) => (d.attributes[index] = value === shownValue(player.attributes[index]) ? player.attributes[index] : value * 5))
  }

  /** 성향 그림: 고친 값은 실선 면, 원래 값은 점선 윤곽(C-22). 고치지 않았으면 지금 값 하나만 실선으로 그린다 */
  const radar = useMemo(() => {
    const axes = goalkeeper ? GOALKEEPER_AXES : OUTFIELD_AXES
    const toRecord = (values: number[]): Record<string, AttributeValue> =>
      Object.fromEntries(SAVE_ATTRIBUTE_ORDER.map((id, i) => [id, { value: values[i], ranged: false }]))
    const now = profileOf(toRecord(shown), axes)
    const before = profileOf(toRecord(originalShown), axes)
    const differs = now.some((value, i) => value !== before[i])
    return {
      axes: axes.map((axis) => axis.label),
      subject: { name: differs ? '고친 값' : '지금 값', values: now },
      basis: differs ? { name: '원래 값', values: before } : undefined
    }
  }, [shown, originalShown, goalkeeper])

  const unknown = <span className="faint">정보 없음</span>
  const facts: Array<[string, ReactNode]> = [
    ['나이', player.age !== null ? `${player.age}세` : unknown],
    ['생년월일', info?.birth ? formatDate(info.birth) : unknown],
    [
      '소속',
      player.club ? (
        <span className="with-logo">
          <ClubLogo uid={player.clubUid} size={18} />
          {player.club}
        </span>
      ) : (
        unknown
      )
    ],
    ['국적', info?.nation || unknown],
    ['몸값', info?.value ? <span className="money">{shortRange(info.value)}</span> : unknown],
    ['주급', info?.wage ? <span className="money">{info.wage}</span> : unknown],
    ['계약 만료', info?.contractEnd ? formatDate(info.contractEnd) : unknown],
    ['계약상 입지', info?.squadStatus || unknown],
    ['주발', `${foot.main} (${foot.mainNote})`],
    ['약발', foot.weak ? `${foot.weak} (${foot.weakNote})` : '없음']
  ]

  return (
    <article className="ed-card" aria-label={`${player.name} 카드`}>
      <header className="ed-hero">
        <PlayerFace uid={player.uid} name={player.name} size={72} className="ed-portrait" />
        <div className="ed-name">
          <h2 className="ed-name-big">{player.name}</h2>
          <p className="ed-name-meta">
            <MetaLine
              items={[
                player.position,
                player.age !== null && `${player.age}세`,
                player.club && (
                  <span key="club" className="with-logo">
                    <ClubLogo uid={player.clubUid} size={20} />
                    {player.club}
                  </span>
                )
              ]}
            />
          </p>
          <button className="btn hero-soft ed-revert" disabled={!changed} onClick={onRevert}>
            <RotateCcw size={15} />이 선수 되돌리기
          </button>
        </div>
        <div className="ed-ability" role="group" aria-label="능력">
          <div className={`ed-stat ${draft.ca !== player.ca ? 'changed' : ''}`}>
            <span className="ed-stat-label">
              현재 능력
              {draft.ca !== player.ca && <small className="pl-orig">원래 값 {player.ca}</small>}
            </span>
            <Stepper label="현재 능력" value={draft.ca} original={player.ca} min={1} max={200} big disabled={!editable} onChange={(value) => update((d) => (d.ca = value))} />
            <span className="pl-bar" aria-hidden="true">
              <i style={{ width: `${(draft.ca / 200) * 100}%` }} />
            </span>
          </div>
          <div className={`ed-stat pot ${draft.pa !== player.pa ? 'changed' : ''}`}>
            <span className="ed-stat-label">
              잠재 능력
              {draft.pa !== player.pa && <small className="pl-orig">원래 값 {player.pa}</small>}
            </span>
            <Stepper label="잠재 능력" value={draft.pa} original={player.pa} min={1} max={200} big disabled={!editable} onChange={(value) => update((d) => (d.pa = value))} />
            <span className="pl-bar" aria-hidden="true">
              <i style={{ width: `${(draft.pa / 200) * 100}%` }} />
            </span>
          </div>
        </div>
      </header>

      {player.source === 'game' ? (
        <p className="note-idle" role="status">
          <span className="dot on" aria-hidden="true" />
          켜져 있는 게임에서 읽은 지금 값입니다.
        </p>
      ) : (
        <p className="note-idle" role="status">
          <span className="dot idle" aria-hidden="true" />
          {player.sourceNote} 이 상태에서는 고친 값을 게임에 넣을 수 없습니다.
        </p>
      )}
      <p className="ed-hint">
        <Info size={15} aria-hidden="true" />
        <span>
          능력치를 크게 올렸다면 현재 능력도 함께 올려 주세요. 게임은 시간이 지나면 능력치를 현재 능력에 맞춰 다시 조정합니다. 현재 능력과 잠재 능력은 1~200입니다.
          {room !== null && <b className="ed-room"> 성장 여지 +{room}</b>}
        </span>
      </p>
      {caProblem && (
        <p className="chat-caution" role="alert">
          <CircleAlert size={15} />
          {caProblem}
        </p>
      )}

      <section className="ed-attrs" aria-label="능력치">
        <AttributeColumns mode="edit" attributes={attributes} original={originalById} onChange={setAttribute} disabled={!editable} />
        <details className="ed-more">
          <summary>{goalkeeper ? '필드 플레이어용 기술 능력치도 고치기' : '골키퍼 능력치도 고치기'}</summary>
          <AttributeColumns mode="edit" attributes={others} original={originalById} onChange={setAttribute} disabled={!editable} />
        </details>
        <div className="ed-feet">
          <h4>발</h4>
          {(
            [
              ['leftFoot', '왼발', feet.left, originalFeet.left],
              ['rightFoot', '오른발', feet.right, originalFeet.right]
            ] as const
          ).map(([id, label, value, original]) => (
            <div key={id} className={value !== original ? 'ed-foot changed' : 'ed-foot'}>
              <span className="ed-foot-name">
                {label}
                <small className="faint"> {abilityWord(value)}</small>
                {value !== original && <small className="pl-orig">원래 값 {original}</small>}
              </span>
              <Stepper label={label} value={value} original={original} min={1} max={20} band={attrBand(value)} disabled={!editable} onChange={(next) => setAttribute(id, next)} />
            </div>
          ))}
        </div>
        <p className="pl-legend">
          {(['a1', 'a2', 'a3', 'a4'] as const).map((band, i) => (
            <span key={band}>
              <span className={`attr-chip ${band}`}>{['1~5', '6~10', '11~15', '16~20'][i]}</span> {['약함', '보통', '좋음', '뛰어남'][i]}
            </span>
          ))}
        </p>
      </section>

      <div className="ed-pair">
        <section className="ed-panel" aria-label="숨은 능력치">
          <h3 className="pl-h">숨은 능력치</h3>
          <p className="pl-note first">
            게임 화면에는 나오지 않지만 선수의 활약과 부상에 영향을 주는 값입니다. 부상 빈도와 비매너 플레이는 낮을수록 좋습니다.
          </p>
          <ul className="pl-hidden">
            {hidden.map((each) => {
              const help = HIDDEN_HELP[each.id as keyof typeof HIDDEN_HELP]
              const original = originalById[each.id]
              return (
                <li key={each.id} className={each.value !== original ? 'changed' : ''}>
                  <div>
                    <b>{each.label}</b>
                    {help && <span className="faint">{help.help}</span>}
                    {each.value !== original && <small className="pl-orig">원래 값 {original}</small>}
                  </div>
                  <Stepper
                    label={each.label}
                    value={each.value}
                    original={original}
                    min={1}
                    max={20}
                    band={hiddenBand(each.value, help?.higherIsBetter ?? true)}
                    disabled={!editable}
                    onChange={(value) => setAttribute(each.id, value)}
                  />
                </li>
              )
            })}
          </ul>
        </section>

        <section className="ed-panel" aria-label="포지션">
          <h3 className="pl-h">포지션 숙련도</h3>
          <p className="pl-note first">
            1~20. 15 이상이면 그 자리에서 능숙하게 뛰고, 20이면 주 포지션입니다. 그림의 자리를 누르면 그 칸으로 이동합니다.
          </p>
          <PositionMap
            ratings={draft.positions}
            edit={{
              original: player.positions,
              disabled: !editable,
              onChange: (index, value) => update((d) => (d.positions[index] = value))
            }}
          />
        </section>
      </div>

      <div className="ed-pair">
        <section className="ed-panel" aria-label="성향 그림">
          <h3 className="pl-h">성향</h3>
          <RadarChart axes={radar.axes} subject={radar.subject} basis={radar.basis} />
          <p className="pl-note">각 축은 관련 능력치의 평균입니다. 능력치를 고치면 실선이 바로 따라 움직이고, 점선은 원래 값입니다.</p>
        </section>
        <section className="ed-panel" aria-label="기본 정보">
          <h3 className="pl-h">기본 정보</h3>
          <dl className="pl-info">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="pl-note">키는 세이브에 없어 보여 주지 않습니다. 발은 위의 “발” 칸을 고치면 바로 바뀝니다.</p>
        </section>
      </div>
    </article>
  )
}

/** "게임에 반영" 결과: 선수마다 들어간 항목과 들어가지 않은 항목. 못 들어간 선수의 고친 값은 그대로 남아 있다 */
function ApplyReport(props: { report: EditorApplyReport; onClose: () => void }) {
  const { report, onClose } = props
  const players = report.players ?? []
  const any = players.some((player) => player.written.length > 0)
  return (
    <div className={report.ok ? 'backup-notice ed-report' : 'chat-caution ed-report'} role={report.ok ? 'status' : 'alert'}>
      {!report.ok && <CircleAlert size={15} />}
      <div>
        <p>{report.ok ? report.message : players.length === 0 ? report.message : any ? '일부만 반영했습니다.' : '반영하지 못했습니다.'}</p>
        {!report.ok && players.length > 0 && (
          <ul>
            {players.map((player) => (
              <li key={player.uid}>
                <strong>{player.name}</strong> {playerResultLine(player)}
                {player.status !== 'written' && player.status !== 'skipped' && player.note && <span className="faint"> {player.note}</span>}
              </li>
            ))}
          </ul>
        )}
        {!report.ok && players.some((player) => player.status !== 'written') && (
          <p className="faint">못 들어간 선수의 고친 값은 그대로 남아 있습니다. 다시 반영하거나 버릴 수 있습니다.</p>
        )}
      </div>
      <button className="btn ghost" onClick={onClose}>
        닫기
      </button>
    </div>
  )
}

/** 미리보기에서 고친 값을 미리 채워 두는 장면 열쇠(?scene=) */
const SCENES = ['editor-edits', 'editor-applied', 'editor-failed']

/** 고쳐 둔 값이 보이는 장면용: 값을 delta만큼 올리고, 끝값을 넘으면 그만큼 내린다 */
const nudge = (value: number, delta: number, min: number, max: number): number => (value + delta <= max && value + delta >= min ? value + delta : value - delta)

/**
 * 선수의 능력치·포지션 숙련도·현재/잠재 능력을 고쳐 켜져 있는 게임에 바로 반영한다.
 * 선수 목록은 세이브에서, 고칠 값은 게임의 지금 값에서 읽는다. 세이브 파일은 건드리지 않는다.
 */
export function Editor(props: {
  /** 자료가 바뀌면 달라지는 글자(다시 읽을 때를 안다) */
  dataKey: string
  link: LinkStatus
  openUid: number | null
  onOpened: () => void
  onGoHome: () => void
}) {
  const { dataKey, link, openUid, onOpened, onGoHome } = props
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<EditorListItem[] | null>(null)
  const [saveName, setSaveName] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [player, setPlayer] = useState<EditorPlayer | null>(null)
  /** 고르는 선수의 나이·국적·몸값 같은 고치지 않는 정보(못 읽으면 없다) */
  const [info, setInfo] = useState<{ uid: number; profile: PlayerProfile | null } | null>(null)
  /** 선수 고유 번호 → 원래 값과 고치는 중인 값. 화면 밖의 저장소에 있어서 다른 화면에 갔다 와도 남는다 */
  const editorState = useEditorState()
  const { pending, report, lastApply } = editorState
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)
  /** 왼쪽 목록에서 고친 선수만 보는가(칩) */
  const [onlyEdited, setOnlyEdited] = useState(false)

  const loadList = useCallback(async (text: string): Promise<void> => {
    const result = await api.editorList(text)
    setItems(result.items)
    setSaveName(result.saveName ?? null)
    setProblem(result.ok ? null : (result.message ?? '세이브를 읽지 못했습니다.'))
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadList(search), search ? 220 : 0)
    return () => window.clearTimeout(timer)
  }, [search, loadList, dataKey])

  const open = useCallback(async (uid: number): Promise<void> => {
    const loaded = await api.editorPlayer(uid)
    setPlayer(loaded)
    if (!loaded) setNotice({ text: '이 선수는 세이브에서 따로 가려낼 수 없어 고칠 수 없습니다.', error: true })
  }, [])

  // 영입 후보에서 넘어온 선수는 목록(세이브)을 읽은 뒤에 연다
  useEffect(() => {
    if (openUid === null || items === null) return
    void open(openUid)
    onOpened()
  }, [openUid, items, open, onOpened])

  // 미리보기 장면 ?scene=editor-edits, ?scene=editor-applied, ?scene=editor-failed: 사진용으로 선수 셋의 값을 고쳐 두고
  // (뒤의 둘은 게임에 반영까지 한 상태로: 모두 들어갔거나, 일부만 들어간 결과 줄까지) 시작한다.
  // 필드 플레이어 셋을 골라 현재와 잠재 능력, 능력치, 포지션 숙련도를 모두 12칸 고친다. 앱에서는 sceneParam이 늘 null이다.
  const sceneName = sceneParam('scene')
  const sceneRan = useRef(false)
  useEffect(() => {
    if (sceneRan.current || !SCENES.includes(sceneName ?? '') || items === null || items.length === 0) return
    sceneRan.current = true
    void (async () => {
      const picked = items.filter((item) => !item.position.startsWith('GK')).slice(0, 3)
      const loaded = (await Promise.all(picked.map((item) => api.editorPlayer(item.uid)))).filter((each): each is EditorPlayer => each !== null)
      const bump = (draft: Draft, ids: string[]): void => {
        for (const id of ids) {
          const at = INDEX.get(id)
          if (at !== undefined) draft.attributes[at] = nudge(draft.attributes[at], 20, 5, 100)
        }
      }
      loaded.forEach((each, order) => {
        const draft = draftOf(each)
        if (order === 0) {
          draft.ca = nudge(draft.ca, 4, 1, draft.pa)
          bump(draft, ['finishing', 'dribbling', 'passing'])
        } else if (order === 1) {
          draft.pa = nudge(draft.pa, 8, draft.ca, 200)
          draft.positions[1] = nudge(draft.positions[1], 2, 1, 20)
          draft.positions[2] = nudge(draft.positions[2], 2, 1, 20)
        } else {
          bump(draft, ['tackling', 'marking', 'heading', 'strength', 'pace'])
        }
        editorStore.setDraft(each, draft)
      })
      if (loaded[0]) setPlayer(loaded[0])
      if (sceneName === 'editor-applied') {
        editorStore.applied(await api.editorApplyReport(editsOf(editorStore.get())))
      } else if (sceneName === 'editor-failed') {
        // 일부만 들어간 결과: 첫째는 일부, 둘째는 모두, 셋째는 하나도 못 들어갔다(못 들어간 선수의 고친 값은 그대로 남는다)
        const outcome: Array<Pick<EditorPlayerResult, 'status' | 'written' | 'failed' | 'note'>> = [
          { status: 'partial', written: ['ca'], failed: ['attributes'] },
          { status: 'written', written: ['pa', 'positions'], failed: [] },
          { status: 'failed', written: [], failed: ['attributes'], note: '게임이 값을 돌려주지 않았습니다.' }
        ]
        editorStore.applied({
          ok: false,
          message: '일부만 반영했습니다.',
          players: loaded.map((each, order) => ({ uid: each.uid, name: each.name, ...outcome[order] }))
        })
      }
    })()
  }, [items, sceneName])

  const openedUid = player?.uid ?? null
  useEffect(() => {
    if (openedUid === null) return
    let cancelled = false
    api
      .worldProfile(openedUid)
      .then((profile) => !cancelled && setInfo({ uid: openedUid, profile }))
      .catch(() => !cancelled && setInfo({ uid: openedUid, profile: null }))
    return () => {
      cancelled = true
    }
  }, [openedUid])

  // 고친 선수는 처음 고칠 때의 원래 값을 기준으로 보여 준다(게임에서 다시 읽은 값이 아니라)
  const shownPlayer = player ? (pending.get(player.uid)?.player ?? player) : null
  const draft = useMemo<Draft | null>(() => (player ? (pending.get(player.uid)?.draft ?? draftOf(player)) : null), [player, pending])

  const update = (change: (draft: Draft) => void): void => {
    if (!player || !draft || player.source !== 'game') return
    const next: Draft = { ...draft, positions: [...draft.positions], attributes: [...draft.attributes] }
    change(next)
    editorStore.setDraft(player, next)
  }

  const revert = (): void => {
    if (player) editorStore.revert(player.uid)
  }

  const discardAll = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: `고친 선수 ${pending.size}명의 값을 모두 버릴까요?`,
      body: '게임에는 아무것도 넣지 않습니다.',
      confirm: '모두 버리기',
      danger: true
    })
    if (ok) {
      editorStore.discardAll()
      setNotice(null)
    }
  }

  // 온라인 게임을 가리는 플러그인(EDITOR_SAFE_PLUGIN)보다 낮으면 앱이 온라인 게임인지 알 수 없어 확인창에 경고를 더한다
  const cannotTellOnline = versionOlder(link.game.pluginVersion, EDITOR_SAFE_PLUGIN)

  const apply = async (): Promise<void> => {
    const edits = editsOf(editorStore.get())
    const names = [...pending.values()].map((each) => each.player.name).join(', ')
    const ok = await confirmDialog({
      title: `${names}의 값을 지금 켜져 있는 게임에 바로 넣을까요?`,
      body:
        '세이브 파일은 건드리지 않습니다. 게임에서 저장해야 남고, 저장하지 않고 끄면 사라집니다.\n' +
        '처음이라면 게임에서 그 선수 화면을 다시 열어 값이 맞는지 확인해 주세요.' +
        (cannotTellOnline ? '\n네트워크 게임에서는 쓰지 마세요.' : ''),
      confirm: '게임에 반영'
    })
    if (!ok) return
    setBusy(true)
    setNotice(null)
    const result = await api.editorApplyReport(edits)
    setBusy(false)
    // 모두 들어간 선수만 비우고, 못 들어간 선수는 고친 값을 남겨 다시 반영하거나 버릴 수 있게 한다
    editorStore.applied(result)
    // 게임의 지금 값을 다시 읽는다
    if (player) await open(player.uid)
  }

  const caProblem =
    draft && draft.ca > draft.pa ? '현재 능력이 잠재 능력보다 큽니다. 저장하려면 잠재 능력을 올리거나 현재 능력을 낮춰 주세요.' : null
  const anyProblem = [...pending.values()].some((each) => each.draft.ca > each.draft.pa)

  // 반영한 뒤 단추 옆 한 줄: 이 세이브에서 반영한 일만 따라간다(다른 세이브를 적용하면 비워진다)
  const savePath = link.data.save?.path ?? ''
  const statusLine = saveStatusLine(lastApply && lastApply.savePath === savePath ? lastApply : null, link.data.save?.savedAt ?? null)
  const counts = pendingCounts(editorState)
  const lines = pendingLines(editorState)
  const searching = search.trim() !== ''
  // 고친 선수가 없어지면 걸러 보기를 푼다(빈 목록에 갇히지 않게)
  const editedOnly = onlyEdited && pending.size > 0
  /** 왼쪽 목록에 보일 선수: 고친 선수만 볼 때는 고친 차례(목록에 없는 다른 구단 선수도 든다), 아니면 받은 목록 */
  const listed: EditorListItem[] | null = editedOnly ? [...pending.values()].map((entry) => entry.player) : items

  return (
    <>
      <PageHead>
        <h1>에디터</h1>
      </PageHead>

      <div className="editor">
        <aside className="editor-list" aria-label="선수 목록">
          <label className="search-box">
            <Search size={15} />
            <input
              className="field"
              placeholder="모든 구단에서 이름으로 찾기"
              aria-label="이름으로 찾기"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setOnlyEdited(false)
              }}
            />
          </label>
          <div className="chips editor-chips" role="group" aria-label="목록에 보일 선수">
            <button type="button" className="chip" aria-pressed={!editedOnly} onClick={() => setOnlyEdited(false)}>
              {searching ? '찾은 선수' : '내 팀'}
              {items && <span className="num faint"> {items.length}</span>}
            </button>
            <button type="button" className="chip" aria-pressed={editedOnly} disabled={pending.size === 0} onClick={() => setOnlyEdited(true)}>
              고친 선수<span className="num faint"> {pending.size}</span>
            </button>
          </div>
          <div className="editor-players">
            {listed === null ? (
              <Loading busy what="선수 목록" />
            ) : listed.length === 0 ? (
              problem ? (
                <EmptyState
                  compact
                  reason={saveName ? 'problem' : 'first'}
                  title="선수 목록을 볼 수 없습니다"
                  body={problem}
                  action={saveName ? undefined : { label: '세이브 고르기', onClick: onGoHome, primary: true }}
                />
              ) : searching ? (
                <EmptyState compact reason="filtered" title="그런 이름의 선수가 없습니다" />
              ) : (
                <EmptyState compact reason="first" title="내 팀을 찾지 못했습니다" body="위 칸에 이름을 쳐서 선수를 찾아 주세요." />
              )
            ) : (
              listed.map((item) => {
                const entry = pending.get(item.uid)
                return (
                  <button key={item.uid} className="editor-player" aria-current={player?.uid === item.uid ? 'true' : undefined} onClick={() => void open(item.uid)}>
                    <PlayerFace uid={item.uid} name={item.name} size={36} className="small" />
                    <span className="editor-player-who">
                      <strong>{item.name}</strong>
                      <span className="muted">
                        <MetaLine items={[item.position, item.age !== null && `${item.age}세`, item.club]} />
                      </span>
                    </span>
                    {entry && <Tag tone="edited">고침 {entryCells(entry)}칸</Tag>}
                  </button>
                )
              })
            )}
          </div>
        </aside>

        <div className="editor-main">
        <section className="editor-form">
          {saveName && (
            <>
              {/* 위쪽 안내는 믿음 문장(둘째 줄) 하나이고, 나머지는 '자세히'에 접어 둔다(C-61). 머리 줄이 길어지지 않게 머리 밑 첫 줄에 둔다 */}
              <p className="ed-trust">{TRUST.game}</p>
              <details className="ed-info">
                <summary>에디터 안내 자세히</summary>
                <ul>
                  <li>고친 값을 켜져 있는 게임에 바로 반영합니다. 값은 게임의 지금 값에서 읽고, 세이브 파일은 건드리지 않습니다.</li>
                  <li>숫자 칸 옆의 −, + 단추나 위아래 화살표 키로 1씩 바꿉니다. 마우스 휠로는 바뀌지 않습니다.</li>
                  <li>고친 값은 다른 화면에 다녀와도 남고, 앱을 끄면 사라집니다.</li>
                </ul>
              </details>
              {!link.game.loaded && (
                <p className="note-idle" role="status">
                  <span className="dot idle" aria-hidden="true" />
                  FM을 켜고 세이브를 불러와야 값을 고칠 수 있습니다. 지금은 보기만 됩니다.
                </p>
              )}
            </>
          )}
          {notice && (
            <p className={notice.error ? 'chat-caution' : 'backup-notice'} role={notice.error ? 'alert' : 'status'}>
              {notice.error && <CircleAlert size={15} />}
              {notice.text}
            </p>
          )}
          {report && <ApplyReport report={report} onClose={() => editorStore.dismissReport()} />}
          {!player || !draft || !shownPlayer ? (
            <EmptyState
              reason="first"
              title="고칠 선수를 왼쪽에서 고르세요"
              body={
                <ol className="guide-steps ed-guide-steps">
                  <li>왼쪽 목록에서 선수를 고릅니다. 다른 구단 선수는 위 칸에 이름을 쳐서 찾습니다.</li>
                  <li>능력치, 포지션 숙련도, 현재 능력과 잠재 능력을 고칩니다. 고친 칸은 노랗게 표시됩니다.</li>
                  <li>아래 띠의 “게임에 반영”을 누르면 켜져 있는 게임에 바로 들어갑니다. 게임에서 저장해야 세이브에 남습니다.</li>
                </ol>
              }
            />
          ) : (
            <PlayerCard
              player={shownPlayer}
              draft={draft}
              info={info && info.uid === player.uid ? info.profile : null}
              changed={pending.has(player.uid)}
              caProblem={caProblem}
              onRevert={revert}
              update={update}
            />
          )}
        </section>

          {/* 아래 띠: 고친 값이 있으면 몇 칸인지와 두 단추, 없고 반영한 적이 있으면 저장 상태 한 줄. 화면을 내려도 늘 보인다 */}
          {(lines || statusLine) && (
            <footer className="ed-bar" data-state={lines ? 'pending' : 'done'}>
              {lines ? (
                <>
                  <span className="ed-bar-num num" aria-hidden="true">
                    {counts.cells}
                  </span>
                  <div className="ed-bar-text">
                    <p className="ed-bar-title">{lines.title}</p>
                    <p className="ed-bar-detail">{lines.detail}</p>
                    {statusLine && (
                      <p className="ed-save-line" role="status">
                        {statusLine}
                      </p>
                    )}
                  </div>
                  <button className="btn" disabled={busy} onClick={() => void discardAll()}>
                    <Trash2 size={15} />
                    모두 버리기
                  </button>
                  <button className="btn primary" disabled={busy || anyProblem} data-tip={anyProblem ? '현재 능력이 잠재 능력보다 큰 선수가 있어 반영할 수 없습니다.' : undefined} onClick={() => void apply()}>
                    <Zap size={16} />
                    {busy ? '게임에 넣는 중…' : '게임에 반영'}
                  </button>
                </>
              ) : (
                <>
                  <span className="ed-bar-num done" aria-hidden="true">
                    <Check size={18} />
                  </span>
                  <div className="ed-bar-text">
                    <p className="ed-save-line" role="status">
                      {statusLine}
                    </p>
                  </div>
                </>
              )}
            </footer>
          )}
        </div>
      </div>
    </>
  )
}
