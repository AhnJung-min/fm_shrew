import { Undo2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { gameReadGate } from '@shared/compat'
import { FORMATIONS } from '@shared/depth'
import type { LinkStatus } from '@shared/game'
import { SHARE_SCALE, TACTIC_NAME_MAX } from '@shared/limits'
import type { RoleNorms } from '@shared/norms'
import type { PositionKey } from '@shared/roles'
import { shareLabel, type Phase } from '@shared/slotProfile'
import { analyseTactic, POSITION_LABEL, type TacticAnalysis } from '@shared/tactic'
import { cellPosition, presetTactic, profileOf, sharePctOf, type Cell, type Lane, type Line, type Tactic, type TacticProblem } from '@shared/tacticModel'
import type { Settings, SquadResult } from '@shared/types'
import { api } from '@/api'
import { confirmDialog } from '@/components/float/Dialog'
import { Segmented } from '@/components/ui/Segmented'
import { Tag } from '@/components/ui/Tag'
import { slotStore } from '@/lib/slotStore'
import type { TacticActions } from '@/lib/tacticActions'
import { replaceDraft, sessionCheck, sessionSaveSet, tacticDraftStore, type EditorNotice, type EditorSession } from '@/lib/tacticDraftStore'
import { canUndo, chooseRole, isDirty, isKeeperSlot, moveSlot, roleOptions, setName, setShare, SHARE_STEP, swapSlots, undo, type EditResult } from '@/lib/tacticEdit'
import { BOARD_VIEW_LABEL, BOARD_VIEW_OPTIONS, tacticSignature, UNCONFIRMED_TIP, UNCONFIRMED_WORD, type TacticContext } from '@/lib/tacticView'
import '@/styles/tactic-tools.css'

/** 칸 격자의 줄(위 = 공격)과 칸(왼쪽 → 오른쪽). 게임 전술 화면의 격자와 같다 */
const LINES: readonly Line[] = ['ST', 'AM', 'M', 'DM', 'D', 'GK']
const LANES: readonly Lane[] = ['L', 'CL', 'C', 'CR', 'R']
/** 편집 동작으로는 고칠 수 없는 문제(자리 수, 골키퍼 칸, 전술의 번호·출처). 이런 초안은 포메이션에서 다시 시작하라고 권한다 */
const UNFIXABLE: ReadonlySet<string> = new Set(['goalkeeper', 'slotCount', 'id', 'source', 'preset', 'catalog'])

const sameCell = (a: Cell | undefined, b: Cell): boolean => !!a && a.line === b.line && a.lane === b.lane

/** 그 국면에서 자리마다의 이름("중앙 수비 1"). 같은 포지션이 둘 이상이면 번호를 붙인다. 칸이 올바르지 않은 자리는 '자리 N' */
function slotNames(tactic: Tactic, phase: Phase): string[] {
  const positions = tactic.slots.map((slot) => (slot?.[phase]?.cell ? cellPosition(slot[phase].cell) : null))
  const total = new Map<PositionKey, number>()
  for (const position of positions) if (position) total.set(position, (total.get(position) ?? 0) + 1)
  const seen = new Map<PositionKey, number>()
  return positions.map((position, index) => {
    if (!position) return `자리 ${index + 1}`
    const nth = (seen.get(position) ?? 0) + 1
    seen.set(position, nth)
    return (total.get(position) ?? 1) > 1 ? `${POSITION_LABEL[position]} ${nth}` : POSITION_LABEL[position]
  })
}

/**
 * 고치는 중인 전술로 본 미리 보기(누가 주전이고 적합도가 몇 점인가). 비교 기준은 본체에 따로 묻고(worldNorms), 받은 뒤에만 숫자를 보인다:
 * 대신하는 기준으로 낸 숫자를 잠깐이라도 보이지 않는다.
 */
function useDraftPreview(tactic: Tactic, snapshot: SquadResult | null, ctx: TacticContext, settings: Settings, ready: boolean): TacticAnalysis | null {
  const signature = tacticSignature(tactic)
  const [norms, setNorms] = useState<{ signature: string; norms: RoleNorms } | null>(null)
  useEffect(() => {
    if (!ready) return
    let alive = true
    // 고치는 동안 잇달아 바뀌므로 잠깐 기다렸다가 한 번만 묻는다
    const timer = window.setTimeout(() => {
      void api.worldNorms(tactic.slots.map((_, index) => profileOf(tactic, index))).then((result) => {
        if (alive && result.ok) setNorms({ signature, norms: result.norms })
      })
    }, 200)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
    // tactic은 signature가 같으면 같은 전술이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, ready])
  return useMemo(
    () =>
      ready && snapshot?.ok && norms?.signature === signature
        ? analyseTactic({ rows: snapshot.rows, columns: snapshot.columns, today: snapshot.today, tactic, catalog: ctx.catalog, roleWeights: settings.roleWeights, norms: norms.norms })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, snapshot, norms, signature, ctx.catalog, settings.roleWeights]
  )
}

/**
 * 전술 편집 화면(전술판 자리에 대신 그려진다). 왼쪽은 게임과 같은 칸 격자의 경기장이고 오른쪽은 편집 패널이다.
 * 자리를 누르면 고르고, 빈 칸을 누르면 고른 자리가 그 칸으로 옮겨 간다. 국면(공 소유 시, 공 미소유 시)마다 따로 고친다.
 * 고친 것은 '저장'을 눌러야 전술 묶음에 들어가고, 그 전에는 초안으로 남는다(다른 화면에 갔다 와도 그대로다).
 */
export function TacticEditor(props: {
  session: EditorSession
  settings: Settings
  ctx: TacticContext
  /** 내 선수 표(미리 보기 숫자에 쓴다). 아직 받지 못했으면 null */
  snapshot: SquadResult | null
  link: LinkStatus
  actions: TacticActions
}) {
  const { session, settings, ctx, snapshot, link, actions } = props
  const { draft, phase, selected } = session
  const { tactic } = draft
  const [nameText, setNameText] = useState(tactic.name)
  const [importing, setImporting] = useState(false)
  // 밖에서 이름이 바뀌면(되돌리기, 포메이션에서 다시 시작, 가져오기) 글 칸도 따라간다
  useEffect(() => setNameText(tactic.name), [tactic.name])

  const check = useMemo(() => sessionCheck(session, ctx.catalog, ctx.set), [session, ctx.catalog, ctx.set])
  const unfixable = check.blocking.some((problem) => UNFIXABLE.has(problem.code))
  const names = useMemo(() => slotNames(tactic, phase), [tactic, phase])
  const preview = useDraftPreview(tactic, snapshot, ctx, settings, check.blocking.length === 0)
  const dirty = isDirty(draft)
  const isNew = check.mode === 'add'
  const gate = gameReadGate(link.game, 'tactic')

  const patch = tacticDraftStore.patch
  /** 고치는 동작 하나의 결과를 반영한다: 초안을 바꾸고, 거절한 까닭이나 함께 바꾼 것을 알린다 */
  const apply = (result: EditResult, more: Partial<EditorSession> = {}): void => {
    const notice: EditorNotice | null = result.reason ? { kind: 'rejected', lines: [result.reason] } : result.adjustments.length > 0 ? { kind: 'adjusted', lines: result.adjustments } : null
    patch({ draft: result.draft, notice, ...more })
  }

  const clickSlot = (index: number): void => patch({ selected: selected === index ? null : index, notice: null })
  const clickCell = (cell: Cell): void => {
    if (selected === null) return
    apply(moveSlot(draft, ctx.catalog, phase, selected, cell))
  }
  const commitName = (): void => {
    if (nameText.trim() === tactic.name) return
    const result = setName(draft, nameText)
    apply(result)
    if (result.reason) setNameText(tactic.name)
  }

  const save = async (): Promise<void> => {
    const next = sessionSaveSet(session, ctx.catalog, ctx.set)
    if (!next) return
    if (await actions.saveSet(next.set)) {
      // 저장하면 자리 순서가 바뀔 수 있어(고친 전술은 위 → 아래, 왼쪽 → 오른쪽으로 다시 놓는다) 고른 자리를 가장 급한 자리로 되돌린다
      slotStore.set({ kind: 'auto' })
      tacticDraftStore.close()
    }
  }
  const discard = async (): Promise<void> => {
    if (dirty || isNew) {
      const ok = await confirmDialog({
        title: isNew ? '새 전술을 버릴까요?' : '고친 것을 버릴까요?',
        body: isNew ? '저장하지 않은 새 전술은 남지 않습니다.' : '저장하지 않은 변경은 남지 않고, 전술은 고치기 전 그대로입니다.',
        confirm: '버리기',
        danger: true
      })
      if (!ok) return
    }
    tacticDraftStore.close()
  }
  const restart = (presetId: string): void => {
    const fresh = presetTactic(presetId, ctx.catalog, tactic.id)
    patch({ draft: replaceDraft(draft, { ...fresh, sharePct: tactic.sharePct }), selected: null, imported: null, notice: { kind: 'info', lines: [`${fresh.name} 포메이션의 기본 자리와 역할로 다시 놓았습니다. 되돌리기로 돌아갈 수 있습니다.`] } })
  }
  const importFromGame = async (): Promise<void> => {
    setImporting(true)
    const result = await api.tacticImport()
    setImporting(false)
    if (!result.draft) {
      patch({ notice: { kind: 'rejected', lines: [result.message, ...result.problems] } })
      return
    }
    patch({
      draft: replaceDraft(draft, { ...result.draft, name: result.gameName?.trim() || tactic.name }),
      selected: null,
      imported: { message: result.message, problems: result.problems },
      notice: null
    })
  }

  const picked = selected !== null ? tactic.slots[selected] : undefined
  const pickedKeeper = selected !== null && isKeeperSlot(tactic, phase, selected)
  const options = selected !== null ? roleOptions(tactic, ctx.catalog, phase, selected) : []
  const other: Phase = phase === 'ip' ? 'oop' : 'ip'
  const share = sharePctOf(tactic)
  const blockedAt = new Set(check.blocking.filter((problem) => problem.index !== undefined && (problem.phase === undefined || problem.phase === phase)).map((problem) => problem.index!))
  const problemText = (problem: TacticProblem): string => problem.message

  return (
    <div className="tactics-screen te" data-editing="true">
      <div className="tb te-board">
        <p className="tb-caption">
          <span>{BOARD_VIEW_LABEL[phase]}의 자리입니다. 자리를 누른 뒤 빈 칸을 누르면 그 칸으로 옮깁니다.</span>
        </p>
        <div className="tb-pitch te-pitch" role="group" aria-label={`${tactic.name} 전술 편집, ${BOARD_VIEW_LABEL[phase]}. 위쪽이 공격 방향`}>
          <div className="tb-lines" aria-hidden="true">
            <i className="tb-box top" />
            <i className="tb-six top" />
            <i className="tb-half" />
            <i className="tb-circle" />
            <i className="tb-box bottom" />
            <i className="tb-six bottom" />
          </div>
          <div className="te-grid">
            {LINES.map((line) =>
              LANES.map((lane) => {
                const cell: Cell = { line, lane }
                const position = cellPosition(cell)
                const key = `${line}-${lane}`
                if (!position) return <span key={key} className="te-void" aria-hidden="true" />
                const index = tactic.slots.findIndex((slot) => sameCell(slot?.[phase]?.cell, cell))
                if (index < 0) {
                  // 빈 칸: 자리를 골랐고 그 자리가 올 수 있는 칸이면 누를 수 있다(골키퍼 칸에는 골키퍼만, 골키퍼는 옮기지 못한다)
                  const canMove = selected !== null && !pickedKeeper && position !== 'GK'
                  return canMove ? (
                    <button key={key} type="button" className="te-cell te-free" aria-label={`${names[selected]} 자리를 ${POSITION_LABEL[position]} 칸으로 옮기기`} onClick={() => clickCell(cell)}>
                      {POSITION_LABEL[position]}
                    </button>
                  ) : (
                    <span key={key} className="te-cell te-empty" aria-hidden="true" />
                  )
                }
                const slot = tactic.slots[index]
                const role = ctx.catalog.role(slot[phase].roleId)?.label ?? slot[phase].roleId
                const starter = preview?.slots[index]?.slot.starter ?? null
                return (
                  <button
                    key={key}
                    type="button"
                    className="te-cell te-slot"
                    aria-pressed={selected === index}
                    data-problem={blockedAt.has(index) ? 'true' : undefined}
                    data-label={names[index]}
                    aria-label={`${names[index]} 자리, ${BOARD_VIEW_LABEL[phase]} 역할 ${role}${starter ? `, 주전 ${starter.name} 적합도 ${Math.round(starter.score)}점` : ''}. ${selected === index ? '고른 자리' : '이 자리 고르기'}`}
                    onClick={() => clickSlot(index)}
                  >
                    <span className="te-role">{role}</span>
                    <span className="te-who">
                      <span className="te-name">{starter ? starter.name : names[index]}</span>
                      {starter && <span className="te-fit-num num">{Math.round(starter.score)}</span>}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
      </div>

      <aside className="tactics-aside te-side">
        <header className="sp-head te-head">
          <div className="sp-title">
            <span className="sp-label">{isNew ? '새 전술 만들기' : '전술 편집'}</span>
            <input
              className="field te-name-field"
              aria-label="전술 이름"
              value={nameText}
              maxLength={TACTIC_NAME_MAX}
              onChange={(event) => setNameText(event.target.value)}
              onBlur={commitName}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
          </div>
          <div className="te-state" data-dirty={dirty || isNew ? 'true' : undefined}>
            <span className="sp-label">{dirty || isNew ? '저장 전' : '고친 것 없음'}</span>
            <button type="button" className="btn hero-soft" disabled={!canUndo(draft)} onClick={() => patch({ draft: undo(draft), notice: null })}>
              <Undo2 size={15} aria-hidden="true" />
              되돌리기
            </button>
          </div>
        </header>

        <div className="sp-body te-body">
          <section className="te-card" aria-label="고치는 국면과 비중">
            <div className="te-row">
              <Segmented label="고치는 국면" options={BOARD_VIEW_OPTIONS} value={phase} onChange={(next) => patch({ phase: next, notice: null })} />
            </div>
            <label className="te-share">
              <span className="te-share-name">공 소유 시 비중</span>
              <input
                type="range"
                min={0}
                max={SHARE_SCALE}
                step={SHARE_STEP}
                value={share}
                aria-valuetext={shareLabel(share)}
                onChange={(event) => apply(setShare(draft, Number(event.target.value)))}
              />
              <span className="te-share-text num">{shareLabel(share)}</span>
              {tactic.sharePct === null ? (
                <Tag tip="비중을 정하지 않아 기본값을 씁니다. 근거가 있는 값이 아니라 어림한 값입니다.">기본, 추정</Tag>
              ) : (
                <button type="button" className="text-btn" onClick={() => apply(setShare(draft, null))}>
                  기본값으로
                </button>
              )}
            </label>
            <p className="te-hint">적합도를 낼 때 자리마다 두 국면의 역할을 이 비중으로 섞습니다.</p>
          </section>

          <section className="te-card" aria-label="고른 자리">
            {selected === null || !picked ? (
              <p className="te-hint">경기장에서 자리를 누르면 그 자리의 역할을 고르고 다른 칸으로 옮길 수 있습니다.</p>
            ) : (
              <>
                <h3 className="te-card-title">{names[selected]}</h3>
                <label className="te-field">
                  <span className="te-field-name">
                    {BOARD_VIEW_LABEL[phase]} 역할
                    {options.some((option) => option.unconfirmed) && <Tag tip={UNCONFIRMED_TIP}>{UNCONFIRMED_WORD}</Tag>}
                  </span>
                  <select className="field" value={picked[phase].roleId} onChange={(event) => apply(chooseRole(draft, ctx.catalog, phase, selected, event.target.value))}>
                    {!options.some((option) => option.current) && <option value={picked[phase].roleId}>{ctx.catalog.role(picked[phase].roleId)?.label ?? picked[phase].roleId}</option>}
                    {options.map((option) => (
                      <option key={option.roleId} value={option.roleId}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="te-hint">
                  {BOARD_VIEW_LABEL[other]}에는 {POSITION_LABEL[cellPosition(picked[other].cell) ?? 'DC']} 칸에서 {ctx.catalog.role(picked[other].roleId)?.label ?? picked[other].roleId} 역할입니다.
                </p>
                {pickedKeeper ? (
                  <p className="te-hint">골키퍼 자리는 옮기거나 다른 자리와 바꿀 수 없습니다.</p>
                ) : (
                  <label className="te-field">
                    <span className="te-field-name">다른 자리와 맞바꾸기</span>
                    <select
                      className="field"
                      value=""
                      onChange={(event) => {
                        if (event.target.value !== '') apply(swapSlots(draft, ctx.catalog, phase, selected, Number(event.target.value)))
                      }}
                    >
                      <option value="">맞바꿀 자리 고르기</option>
                      {tactic.slots.map((_, index) =>
                        index === selected || isKeeperSlot(tactic, phase, index) ? null : (
                          <option key={index} value={index}>
                            {names[index]}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                )}
              </>
            )}
          </section>

          {session.notice && (
            <div className="te-notice" data-kind={session.notice.kind} role={session.notice.kind === 'rejected' ? 'alert' : 'status'}>
              {session.notice.lines.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          )}
          {session.imported && (
            <section className="te-card" aria-label="게임에서 가져온 전술">
              <p className="te-hint">{session.imported.message}</p>
              {session.imported.problems.length > 0 && (
                <ul className="te-list">
                  {session.imported.problems.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {check.blocking.length > 0 && (
            <section className="te-card te-problems" aria-label="저장을 막는 것">
              <h3 className="te-card-title">이대로는 저장할 수 없습니다</h3>
              <ul className="te-list">
                {check.blocking.map((problem, index) => (
                  <li key={index}>
                    {problem.index !== undefined && problem.index >= 0 && problem.index < tactic.slots.length && !unfixable ? (
                      <button type="button" className="text-btn" onClick={() => patch({ selected: problem.index!, ...(problem.phase ? { phase: problem.phase } : {}) })}>
                        {problemText(problem)}
                      </button>
                    ) : (
                      problemText(problem)
                    )}
                  </li>
                ))}
              </ul>
              {unfixable && <p className="te-hint">자리를 옮기는 것으로는 고칠 수 없는 문제입니다. 아래의 포메이션에서 다시 시작해 주세요.</p>}
            </section>
          )}
          {check.blocking.length === 0 && (
            <p className="te-preview" role="status">
              {preview
                ? `이 전술이면 주전 적합도 평균이 ${preview.fitAverage === null ? '없음' : `${preview.fitAverage}점`}이고, 보강이 급한 자리가 ${preview.slots.filter((slot) => slot.level === 'urgent').length}곳입니다.`
                : snapshot?.ok
                  ? '이 전술로 주전과 적합도를 계산하는 중입니다…'
                  : '세이브를 적용하면 이 전술의 주전과 적합도를 미리 볼 수 있습니다.'}
            </p>
          )}
          {session.replaceId !== null && (
            <label className="te-field">
              <span className="te-field-name">전술은 세 개까지입니다. 저장하면 지울 전술</span>
              <select className="field" value={session.replaceId} onChange={(event) => patch({ replaceId: event.target.value })}>
                {ctx.set.tactics.map((each) => (
                  <option key={each.id} value={each.id}>
                    {each.name}
                    {each.id === ctx.set.mainId ? ' (주 전술)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          <section className="te-card" aria-label="다시 시작하기">
            <label className="te-field">
              <span className="te-field-name">포메이션에서 다시 시작</span>
              <select
                className="field"
                value=""
                onChange={(event) => {
                  if (event.target.value !== '') restart(event.target.value)
                }}
              >
                <option value="">포메이션 고르기</option>
                {FORMATIONS.map((each) => (
                  <option key={each.id} value={each.id}>
                    {each.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="te-row">
              <button type="button" className="btn" disabled={!gate.open || importing} data-tip={gate.open ? '게임의 지금 전술을 읽어 이 초안에 채웁니다. 저장하기 전에는 바뀌는 것이 없습니다.' : gate.reason} onClick={() => void importFromGame()}>
                {importing ? '게임에서 읽는 중…' : '게임에서 가져오기'}
              </button>
              {!gate.open && <span className="te-hint">{gate.reason}</span>}
            </div>
          </section>
        </div>

        <footer className="sp-foot">
          <button type="button" className="btn primary" disabled={!check.canSave || actions.saving || (!dirty && !isNew)} onClick={() => void save()}>
            {actions.saving ? '저장하는 중…' : isNew && session.makeMain ? '저장하고 주 전술로 쓰기' : '저장'}
          </button>
          <button type="button" className="btn" onClick={() => void discard()}>
            {dirty || isNew ? '버리기' : '닫기'}
          </button>
          {actions.error && (
            <p className="chat-caution" role="alert">
              {actions.error}
            </p>
          )}
        </footer>
      </aside>
    </div>
  )
}
