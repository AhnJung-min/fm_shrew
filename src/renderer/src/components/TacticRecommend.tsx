import { useEffect, useState } from 'react'
import { withJosa } from '@shared/korean'
import { signed } from '@shared/numberFormat'
import type { SlotProfile } from '@shared/slotProfile'
import type { SlotSuggestion, TacticCandidate, TacticRecommendResult } from '@shared/tacticApi'
import { TACTIC_SLOTS } from '@shared/limits'
import { api } from '@/api'
import { Dialog, DialogText } from '@/components/float/Dialog'
import { Loading } from '@/components/ui/Loading'
import { Tag } from '@/components/ui/Tag'
import { newSession, tacticDraftStore } from '@/lib/tacticDraftStore'
import { chooseRole, draftFromCopy, draftFromTactic, uniqueTacticId } from '@/lib/tacticEdit'
import { BOARD_VIEW_LABEL, UNCONFIRMED_TIP, type TacticContext } from '@/lib/tacticView'
import '@/styles/tactic-tools.css'

/** '주전 전력 합'의 뜻(표준편차라는 말을 쓰지 않는다) */
const STRENGTH_TIP = '주전 11명이 같은 자리 상위권 평균보다 얼마나 나은지를 더한 값입니다. 클수록 선수와 전술이 잘 맞습니다.'
const fixed2 = (value: number): string => (Math.round(value * 100) / 100).toFixed(2)

/**
 * 전술 추천 창. 지금 선수단에 맞는 전술을 찾아 준다: 지금 전술에서 한 자리의 역할만 바꿔 보는 제안과, 포메이션 다섯 개를 견준 순위.
 * 선수에게 맞는 전술이라는 뜻이지 강한 전술이라는 뜻은 아니라는 말을 늘 위에 적는다. 고른 제안이나 전술은 바로 저장하지 않고 편집 화면의 초안으로 연다.
 */
export function TacticRecommend(props: { open: boolean; ctx: TacticContext; savePath: string; onClose: () => void }) {
  const { open, ctx, savePath, onClose } = props
  const { catalog, set, tactic, signature } = ctx
  const [result, setResult] = useState<TacticRecommendResult | null>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    setResult(null)
    void api.tacticRecommend(tactic).then((next) => {
      if (alive) setResult(next)
    })
    return () => {
      alive = false
    }
    // tactic은 signature가 같으면 같은 전술이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, signature])

  const roleName = (id: string): string => catalog.role(id)?.label ?? id
  /** 제안이 바꾸는 것을 국면마다 한 줄로: '공 소유 시 역할을 ○○로 (지금은 △△)'. 바뀌지 않는 국면은 적지 않는다 */
  const changeLines = (from: SlotProfile, to: SlotProfile): string[] =>
    (['ip', 'oop'] as const)
      .filter((phase) => from[phase].roleId !== to[phase].roleId)
      .map((phase) => `${BOARD_VIEW_LABEL[phase]} 역할을 ${withJosa(roleName(to[phase].roleId), '으로/로')} (지금은 ${roleName(from[phase].roleId)})`)
  const current = result?.ranked.find((candidate) => candidate.current) ?? null

  /** 제안 하나를 넣은 초안으로 편집 화면을 연다(지금 전술을 고치는 초안) */
  const trySuggestion = (suggestion: SlotSuggestion): void => {
    let draft = draftFromTactic(tactic)
    draft = chooseRole(draft, catalog, 'ip', suggestion.index, suggestion.to.ip.roleId).draft
    draft = chooseRole(draft, catalog, 'oop', suggestion.index, suggestion.to.oop.roleId).draft
    tacticDraftStore.open({ ...newSession(draft, savePath, set, { makeMain: false }), selected: suggestion.index })
    onClose()
  }
  /** 추천한 전술을 새 전술의 초안으로 연다(저장하면 주 전술이 된다) */
  const editCandidate = (candidate: TacticCandidate): void => {
    tacticDraftStore.open(newSession(draftFromCopy(candidate.tactic, uniqueTacticId(set, Date.now()), candidate.tactic.name), savePath, set, { makeMain: true }))
    onClose()
  }

  return (
    <Dialog open={open} label="전술 추천" title="전술 추천" size="l" onClose={onClose} className="tr-dialog">
      {!result && (
        <div className="tr-wait">
          <Loading busy what="전술 추천" />
        </div>
      )}
      {result && !result.ok && <DialogText>{result.message ?? '전술 추천을 만들지 못했습니다.'}</DialogText>}
      {result?.ok && (
        <>
          {result.message && <DialogText>{result.message}</DialogText>}

          <h3 className="tr-title">이 전술에서 한 자리의 역할만 바꿔 보기</h3>
          {result.suggestions.length === 0 ? (
            <p className="tr-empty">역할을 바꿔서 눈에 띄게 나아지는 자리가 없습니다. 지금 역할이 선수들에게 잘 맞습니다.</p>
          ) : (
            <ul className="tr-list">
              {result.suggestions.map((suggestion) => (
                <li key={suggestion.index} className="tr-row">
                  <span className="tr-who">
                    <strong className="tr-name">{suggestion.label}</strong>
                    {changeLines(suggestion.from, suggestion.to).map((line) => (
                      <span key={line} className="tr-change">
                        {line}
                      </span>
                    ))}
                  </span>
                  {suggestion.unconfirmed && <Tag tip={UNCONFIRMED_TIP}>확인 전 역할</Tag>}
                  <span className="tr-gain num" data-tip={STRENGTH_TIP}>
                    주전 전력 합 {signed(Math.round(suggestion.gain * 100) / 100)}
                  </span>
                  <button type="button" className="btn" onClick={() => trySuggestion(suggestion)}>
                    넣어 보기
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3 className="tr-title">포메이션을 바꿔 견주기</h3>
          <ul className="tr-list">
            {result.ranked.map((candidate, rank) => (
              <li key={candidate.tactic.id} className="tr-row" data-current={candidate.current ? 'true' : undefined}>
                <span className="tr-rank num">{rank + 1}</span>
                <span className="tr-who">
                  <strong className="tr-name">{candidate.tactic.name}</strong>
                  <span className="tr-change">
                    채운 자리 {candidate.filled}/{TACTIC_SLOTS}
                    {candidate.temporary > 0 ? `, 임시 주전 ${candidate.temporary}명` : ''}
                  </span>
                </span>
                {candidate.current && <Tag tone="mine">지금 전술</Tag>}
                {candidate.unconfirmed > 0 && <Tag tip={UNCONFIRMED_TIP}>확인 전 역할 {candidate.unconfirmed}자리</Tag>}
                <span className="tr-gain num" data-tip={STRENGTH_TIP}>
                  주전 전력 합 {fixed2(candidate.strength)}
                  {current && !candidate.current ? ` (지금보다 ${signed(Math.round((candidate.strength - current.strength) * 100) / 100)})` : ''}
                </span>
                {!candidate.current && (
                  <button type="button" className="btn" onClick={() => editCandidate(candidate)}>
                    이 전술로 편집
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="float-dialog-actions">
        <button type="button" className="btn" data-dialog-cancel onClick={onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  )
}
