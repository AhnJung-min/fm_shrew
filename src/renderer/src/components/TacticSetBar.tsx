import { Pencil, Plus, Sparkles, X } from 'lucide-react'
import { removeTactic, setMainTactic } from '@shared/tacticModel'
import { TACTICS_PER_SAVE } from '@shared/limits'
import { confirmDialog } from '@/components/float/Dialog'
import type { TacticActions } from '@/lib/tacticActions'
import { newSession, tacticDraftStore } from '@/lib/tacticDraftStore'
import { draftFromCopy, draftFromTactic, uniqueTacticId } from '@/lib/tacticEdit'
import type { TacticContext } from '@/lib/tacticView'
import '@/styles/tactic-tools.css'

/**
 * 전술 묶음 줄(전술판의 경기장 위): 이 세이브에 저장한 전술들(세 개까지)과 그 가운데 주 전술, 그리고 전술을 고치고 만들고 추천받는 단추.
 * 주 전술은 대시보드, 전술판, 스쿼드, 영입 후보가 모두 쓰는 전술이다. 다른 전술의 이름을 누르면 그 전술이 주 전술이 된다.
 */
export function TacticSetBar(props: {
  ctx: TacticContext
  /** 적용한 세이브의 경로(초안이 어느 세이브의 것인지 적어 둔다) */
  savePath: string
  actions: TacticActions
  onRecommend: () => void
}) {
  const { ctx, savePath, actions, onRecommend } = props
  const { set, tactic } = ctx
  const full = set.tactics.length >= TACTICS_PER_SAVE

  const edit = (): void => tacticDraftStore.open(newSession(draftFromTactic(tactic), savePath, set, { makeMain: false }))
  const create = (): void => tacticDraftStore.open(newSession(draftFromCopy(tactic, uniqueTacticId(set, Date.now())), savePath, set, { makeMain: true }))
  const remove = async (id: string, name: string): Promise<void> => {
    const ok = await confirmDialog({ title: `“${name}” 전술을 지울까요?`, body: '지운 전술은 되살릴 수 없습니다. 주 전술과 다른 전술은 그대로입니다.', confirm: '전술 지우기', danger: true })
    if (ok) void actions.saveSet(removeTactic(set, id))
  }

  return (
    <div className="ts-bar">
      <ul className="ts-list" aria-label="저장한 전술">
        {set.tactics.map((each) => {
          const main = each.id === set.mainId
          return (
            <li key={each.id} className="ts-item">
              <button
                type="button"
                className="ts-chip"
                aria-pressed={main}
                disabled={actions.saving}
                data-tip={main ? '지금 쓰는 주 전술입니다. 대시보드, 스쿼드, 영입 후보가 이 전술로 계산합니다.' : '누르면 이 전술을 주 전술로 씁니다.'}
                onClick={() => {
                  if (!main) void actions.saveSet(setMainTactic(set, each.id))
                }}
              >
                <span className="ts-name">{each.name}</span>
                {main && <span className="ts-main">주 전술</span>}
              </button>
              {!main && (
                <button type="button" className="btn ghost icon ts-remove" aria-label={`${each.name} 전술 지우기`} data-tip="이 전술 지우기" disabled={actions.saving} onClick={() => void remove(each.id, each.name)}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <div className="ts-acts">
        <button type="button" className="btn" onClick={edit}>
          <Pencil size={15} aria-hidden="true" />
          전술 편집
        </button>
        <button type="button" className="btn" onClick={create} data-tip={full ? '전술은 세 개까지입니다. 새 전술을 저장할 때 지울 전술을 고릅니다.' : '지금 전술을 복사해 새 전술을 만듭니다.'}>
          <Plus size={15} aria-hidden="true" />
          새 전술
        </button>
        <button type="button" className="btn" onClick={onRecommend}>
          <Sparkles size={15} aria-hidden="true" />
          전술 추천
        </button>
      </div>
    </div>
  )
}
