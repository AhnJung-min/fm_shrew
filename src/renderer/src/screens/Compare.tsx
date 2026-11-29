import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { bestRoleOf } from '@shared/depth'
import { GROUP_LABEL } from '@shared/fields'
import type { LinkStatus } from '@shared/game'
import { keyAttributesOf } from '@shared/keyAttributes'
import { parsePositions } from '@shared/positions'
import { GOALKEEPER_AXES, OUTFIELD_AXES, profileOf } from '@shared/profile'
import { attributesOf } from '@shared/roles'
import type { ColumnGroup, Settings, SquadResult } from '@shared/types'
import { api } from '@/api'
import { RadarChart } from '@/components/RadarChart'
import { PageHead } from '@/components/shell/PageHead'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { Tag } from '@/components/ui/Tag'
import { runAction } from '@/lib/actions'
import { clampSubjectIndex, compareShapes } from '@/lib/compareChart'
import { MAX_COMPARE } from '@/lib/compareStore'
import { attrBand, attrText } from '@/lib/format'
import { useLinkView } from '@/lib/linkState'
import { sceneParam } from '@/lib/preview'

/** 한 번에 비교하는 선수의 수는 담은 목록(lib/compareStore.ts)이 정한다. 옛 import가 그대로 돌도록 여기서도 다시 내보낸다 */
export { MAX_COMPARE }
const ATTR_GROUPS: ColumnGroup[] = ['technical', 'mental', 'physical', 'goalkeeping']

/** 연결 화면을 연다. 그 동작을 듣는 곳이 아직 없으면 주소로 옮긴다(세이브를 고르는 곳은 연결 화면이다) */
function openConnect(): void {
  if (!runAction('connect.open')) window.location.hash = '#home'
}

/** 내 팀 선수를 세 명까지 나란히 놓고 본다. 처음 고른 선수가 기준(점선), 이름 칩으로 고른 한 명이 실선이다. */
export function Compare(props: {
  /** 자료가 바뀌면 달라지는 글자(다시 읽을 때를 안다) */
  dataKey: string
  /** 비교에 담은 선수들(고유 번호) */
  idxs: number[]
  onIdxs: (idxs: number[]) => void
  settings: Settings
  onGoSquad: () => void
  /** 연결 상태. 내 팀을 아직 모를 때 빈 화면의 단추를 '내 팀 확인'으로 말하려고 읽는다 */
  link: LinkStatus
}) {
  const { dataKey, idxs, onIdxs, settings, onGoSquad, link } = props
  const linkView = useLinkView(link)
  const [snapshot, setSnapshot] = useState<SquadResult | null>(null)
  /** 담은 선수들 가운데 실선으로 볼 선수의 자리(1부터. 첫째는 기준이다). 고른 사람이 빠지면 뒷사람이 그 자리로 와서 다음 사람이 된다 */
  const [subjectIndex, setSubjectIndex] = useState(1)

  useEffect(() => {
    let alive = true
    void api.worldSquad().then((loaded) => {
      if (alive) setSnapshot(loaded)
    })
    return () => {
      alive = false
    }
  }, [dataKey])

  // 미리보기 장면 ?compare=번호,번호,번호: 처음 한 번 그 선수들을 담는다(사진용. 앱에서는 sceneParam이 늘 null이다)
  const sceneDone = useRef(false)
  useEffect(() => {
    if (sceneDone.current || !snapshot || !snapshot.ok) return
    sceneDone.current = true
    const wanted = sceneParam('compare')
    if (wanted === null || idxs.length > 0) return
    const known = new Set(snapshot.rows.map((row) => row.idx))
    const uids = wanted
      .split(',')
      .map(Number)
      .filter((uid) => Number.isInteger(uid) && known.has(uid))
    if (uids.length > 0) onIdxs(uids.slice(0, MAX_COMPARE))
  }, [snapshot, idxs.length, onIdxs])

  const players = useMemo(() => {
    if (!snapshot) return []
    return idxs
      .map((idx) => snapshot.rows.find((row) => row.idx === idx))
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .map((row) => ({
        row,
        attrs: attributesOf(row, snapshot.columns),
        best: bestRoleOf(row, snapshot.columns, settings.roleWeights)
      }))
  }, [snapshot, idxs, settings.roleWeights])

  // 담은 선수가 줄면 기억한 실선 자리도 끝으로 당겨 둔다(끝을 넘은 자리가 남으면 선수를 다시 담을 때 새로 담은 선수가 실선을 가로챈다)
  useEffect(() => {
    setSubjectIndex((index) => clampSubjectIndex(players.length, index))
  }, [players.length])

  if (snapshot && !snapshot.ok) {
    return (
      <>
        <PageHead>
          <h1>선수 비교</h1>
          <span className="page-sub">내 팀 선수를 최대 {MAX_COMPARE}명까지 나란히 놓고 성향과 능력치를 비교합니다.</span>
        </PageHead>
        <div className="page-body">
          <EmptyState reason="first" title="비교할 선수가 아직 없습니다" body={snapshot.message} action={{ label: linkView.kind === 'noTeam' ? '내 팀 확인' : '세이브 고르기', onClick: openConnect, primary: true }} />
        </div>
      </>
    )
  }

  const fieldValue = (field: string, row: (typeof players)[number]['row']): string => {
    const col = snapshot?.columns.find((c) => c.field === field)
    return col ? (row.cells[col.header]?.raw ?? '') : ''
  }
  const positionsOf = (row: (typeof players)[number]['row']): string[] => parsePositions(fieldValue('position', row))
  const allGoalkeepers = players.length > 0 && players.every((p) => positionsOf(p.row).includes('GK'))
  const axes = allGoalkeepers ? GOALKEEPER_AXES : OUTFIELD_AXES
  const hasAttrs = snapshot?.columns.some((col) => col.isAttr) ?? false
  const available = snapshot?.rows.filter((row) => !idxs.includes(row.idx)) ?? []
  const full = idxs.length >= MAX_COMPARE

  // 그림: 처음 고른 선수가 기준(점선), 이름 칩으로 고른 한 명이 실선. 색은 하나다(C-22)
  const shapes = compareShapes(players, subjectIndex)
  const shapeOf = (player: (typeof players)[number] | null) =>
    player ? { name: player.row.name, values: profileOf(player.attrs, axes) } : undefined

  // 표: 기준 선수(처음 고른 선수)의 가장 맞는 역할에서 핵심 능력치 이름은 굵게, 도움은 보통 굵기로 알린다(C-04)
  const reference = players[0]
  const keyAttrs = reference?.best ? keyAttributesOf(reference.best.roleId, settings.roleWeights) : []
  const coreIds = new Set(keyAttrs.filter((key) => key.core).map((key) => key.id))
  const supportIds = new Set(keyAttrs.filter((key) => !key.core).map((key) => key.id))
  const shownCols = (snapshot?.columns ?? []).filter(
    (col) => col.isAttr && (allGoalkeepers ? col.group !== 'technical' : col.group !== 'goalkeeping')
  )
  /** 능력치 이름의 굵기: 핵심은 .attr-core(600), 도움은 .attr-support(400), 그 밖은 그대로 */
  const nameClass = (field: string | null): string | undefined =>
    field === null ? undefined : coreIds.has(field) ? 'attr-core' : supportIds.has(field) ? 'attr-support' : undefined
  const coreShown = shownCols.some((col) => nameClass(col.field) === 'attr-core')

  const picker = (
    <select
      className="field"
      aria-label="비교에 넣을 선수"
      value=""
      disabled={full || !snapshot}
      onChange={(event) => onIdxs([...idxs, Number(event.target.value)])}
      style={{ maxWidth: 240 }}
    >
      <option value="">{full ? `${MAX_COMPARE}명까지 비교합니다` : '선수 넣기'}</option>
      {available.map((row) => (
        <option key={row.idx} value={row.idx}>
          {row.name}
        </option>
      ))}
    </select>
  )

  return (
    <>
      <PageHead>
        <h1>선수 비교</h1>
        <span className="page-sub">내 팀 선수를 최대 {MAX_COMPARE}명까지 나란히 놓고 성향과 능력치를 비교합니다.</span>
        {players.length > 0 && picker}
      </PageHead>

      <div className="page-body">
        {players.length === 0 ? (
          <EmptyState
            reason="first"
            title="비교할 선수를 넣어 주세요"
            body={
              <>
                <p>
                  아래에서 고르거나, 스쿼드 표에서 선수를 누른 뒤 “비교에 담기”를 누릅니다. {MAX_COMPARE}명까지 됩니다.
                </p>
                <div className="empty-actions">{picker}</div>
                <Loading busy={!snapshot} what="선수 목록" />
              </>
            }
            action={{ label: '스쿼드로 가기', onClick: onGoSquad, primary: true }}
          />
        ) : !hasAttrs ? (
          <EmptyState reason="problem" title="이 기록에는 능력치 열이 없습니다" body="세이브에서 읽은 기록을 골라 주세요." />
        ) : (
          <div className="compare">
            <section className="panel compare-chart">
              {players.length > 2 && (
                <div className="compare-pick">
                  <span className="compare-pick-label" id="compare-subject-label">
                    실선으로 볼 선수
                  </span>
                  <div className="chips" role="group" aria-labelledby="compare-subject-label">
                    {players.slice(1).map((p, i) => (
                      <button key={p.row.idx} type="button" className="chip" aria-pressed={shapes.subject === p} onClick={() => setSubjectIndex(i + 1)}>
                        {p.row.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <ul className="compare-legend">
                {players.map((p) => {
                  const kind = p === shapes.basis ? 'basis' : p === shapes.subject ? 'subject' : null
                  return (
                    <li key={p.row.idx}>
                      <span className={kind === 'basis' ? 'radar-key dotted' : kind === 'subject' ? 'radar-key' : 'radar-key none'} aria-hidden="true" />
                      <div className="compare-who">
                        <div className="compare-who-name">
                          <strong>{p.row.name}</strong>
                          {kind === 'basis' && <Tag tip="처음 고른 선수입니다. 그림에 점선으로 그립니다.">기준, 점선</Tag>}
                          {kind === 'subject' && <Tag tip="이름 칩으로 고른 선수입니다. 그림에 실선 면으로 그립니다.">보는 선수, 실선</Tag>}
                          {kind === null && <span className="muted">그림에는 없고 값은 표에 있습니다</span>}
                        </div>
                        <div className="compare-who-meta muted">
                          <span>
                            {[fieldValue('position', p.row), fieldValue('age', p.row) && `${fieldValue('age', p.row)}세`]
                              .filter(Boolean)
                              .join(', ')}
                          </span>
                          {p.best && (
                            <span className="num">
                              {p.best.label} {Math.round(p.best.score)}점
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        className="btn ghost icon"
                        aria-label={`${p.row.name} 빼기`}
                        data-tip="비교에서 빼기"
                        onClick={() => onIdxs(idxs.filter((idx) => idx !== p.row.idx))}
                      >
                        <X size={16} />
                      </button>
                    </li>
                  )
                })}
              </ul>
              {shapes.subject && <RadarChart axes={axes.map((axis) => axis.label)} subject={shapeOf(shapes.subject)!} basis={shapeOf(shapes.basis)} />}
              <p className="faint compare-note">
                각 축은 관련 능력치의 평균입니다(예: 속도 = 주력, 가속도, 민첩성). 정확한 값은 오른쪽 표에 있습니다.
              </p>
            </section>

            <section className="panel compare-table-wrap">
              {coreShown && reference?.best && (
                <p className="compare-core-note">
                  굵은 이름은 {reference.row.name}의 가장 맞는 역할({reference.best.label})의 핵심 능력치입니다.
                </p>
              )}
              <table className="compare-table">
                <thead>
                  <tr>
                    <th>능력치</th>
                    {players.map((p) => (
                      <th key={p.row.idx} className="right">
                        {p.row.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                {ATTR_GROUPS.map((group) => {
                  const cols = snapshot!.columns.filter((col) => col.isAttr && col.group === group)
                  // 골키퍼끼리 비교할 때는 기술 대신 골키퍼 능력치를, 그 밖에는 골키퍼 능력치를 뺀다
                  const shown = allGoalkeepers ? group !== 'technical' : group !== 'goalkeeping'
                  if (cols.length === 0 || !shown) return null
                  return (
                    <tbody key={group}>
                      <tr className="compare-group">
                        <th colSpan={players.length + 1}>{GROUP_LABEL[group]}</th>
                      </tr>
                      {cols.map((col) => {
                        const values = players.map((p) => p.row.cells[col.header]?.num ?? null)
                        const top = Math.max(...values.map((v) => v ?? -1))
                        const tie = values.filter((v) => v === top).length === players.length
                        return (
                          <tr key={col.header}>
                            <td>
                              <span className={nameClass(col.field)}>{col.label}</span>
                            </td>
                            {players.map((p, i) => {
                              const cell = p.row.cells[col.header]
                              const best = players.length > 1 && !tie && values[i] === top
                              return (
                                <td key={p.row.idx} className={`right ${best ? 'best' : ''}`}>
                                  {best && <span className="best-mark" aria-label="가장 높음" data-tip="가장 높음" />}
                                  <span className={`attr-chip ${attrBand(values[i])} ${cell?.range ? 'ranged' : ''}`}>{attrText(cell)}</span>
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                    </tbody>
                  )
                })}
              </table>
            </section>
          </div>
        )}
      </div>
    </>
  )
}
