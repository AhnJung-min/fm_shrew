import { Plus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { firstTeamPlayers } from '@shared/dashboard'
import { FIELD_BY_ID } from '@shared/fields'
import { bestRolesOf, type BestRole } from '@shared/depth'
import { activeCatalog } from '@shared/catalogs'
import type { LinkStatus } from '@shared/game'
import { parsePositions } from '@shared/positions'
import { GOALKEEPER_AXES, OUTFIELD_AXES, profileOf } from '@shared/profile'
import { attributesOf } from '@shared/roles'
import type { Settings, SquadResult } from '@shared/types'
import { api } from '@/api'
import { Listbox, type ListOption } from '@/components/float/Listbox'
import { PageHead } from '@/components/shell/PageHead'
import { EmptyState } from '@/components/ui/EmptyState'
import { Loading } from '@/components/ui/Loading'
import { runAction } from '@/lib/actions'
import { MAX_COMPARE } from '@/lib/compareStore'
import { areaRows, ATTR_EDGE, ATTR_MAX, attrGroups, dotAt, factRows, verdictLine } from '@/lib/compareView'
import { useLinkView } from '@/lib/linkState'
import { sceneParam } from '@/lib/preview'
import { fitKind } from '@/lib/tacticsBoard'

/** 한 번에 비교하는 선수의 수는 담은 목록(lib/compareStore.ts)이 정한다. 옛 import가 그대로 돌도록 여기서도 다시 내보낸다 */
export { MAX_COMPARE }

/** 담은 선수 칸의 풍선: 가장 맞는 역할과 적합도. FM26 역할은 국면마다 하나씩 적는다(옛 14역할은 국면이 없어 하나다) */
function bestTip(bests: { ip: BestRole | null; oop: BestRole | null }, legacy: boolean): string {
  const one = (best: BestRole): string => `${best.label}, 적합도 ${Math.round(best.score)}점`
  if (!bests.ip) return ''
  if (legacy || !bests.oop) return `가장 맞는 역할: ${one(bests.ip)}`
  return `가장 맞는 역할. 공 소유 시: ${one(bests.ip)}. 공 미소유 시: ${one(bests.oop)}`
}

/** 고르기 목록에서 아무도 고르지 않았다는 값(선수 번호와 겹치지 않는다) */
const NOBODY = ''
/** 값이 같은 선수의 점을 옆으로 비켜 놓는 폭(px) */
const DOT_SHIFT = 5

/** 연결 화면을 연다. 그 동작을 듣는 곳이 아직 없으면 주소로 옮긴다(세이브를 고르는 곳은 연결 화면이다) */
function openConnect(): void {
  if (!runAction('connect.open')) window.location.hash = '#home'
}

/**
 * 내 팀 선수를 세 명까지 나란히 놓고 본다. 맨 위에 담은 선수 칸 셋(빈 칸은 '선수 넣기'), 왼쪽에 '한눈에 보기'(한 문장, 영역 막대, 사실 표),
 * 오른쪽에 '능력치 하나하나'(능력치마다 눈금 위의 점과 값)가 있다. 선수는 담은 차례로 색이 정해진다(첫째 파랑, 둘째 호박색, 셋째 흰색).
 * 색만으로 알리지 않게 칸마다 이름이 있고, 표와 줄의 낭독 이름이 선수 이름과 값을 말한다.
 */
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
  /** 쓰는 역할 목록. 가장 맞는 역할을 이 목록에서 국면마다 고른다 */
  const catalog = useMemo(() => activeCatalog(settings), [settings])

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
    if (!snapshot || !snapshot.ok) return []
    const facts = new Map(firstTeamPlayers(snapshot.rows, snapshot.columns).map((each) => [each.uid, each]))
    return idxs
      .map((idx) => snapshot.rows.find((row) => row.idx === idx))
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .map((row) => ({
        row,
        attrs: attributesOf(row, snapshot.columns),
        bests: bestRolesOf(row, snapshot.columns, { catalog, overrides: settings.roleWeights }),
        fact: facts.get(row.idx) ?? { uid: row.idx, name: row.name, age: null, position: '', ca: null, pa: null, wage: null, contractEnd: null }
      }))
  }, [snapshot, idxs, settings.roleWeights, catalog])

  if (snapshot && !snapshot.ok) {
    return (
      <>
        <PageHead>
          <h1>선수 비교</h1>
          <span className="page-sub">내 팀 선수를 {MAX_COMPARE}명까지 나란히 놓고 봅니다.</span>
        </PageHead>
        <div className="page-body">
          <EmptyState reason="first" title="비교할 선수가 아직 없습니다" body={snapshot.message} action={{ label: linkView.kind === 'noTeam' ? '내 팀 확인' : '세이브 고르기', onClick: openConnect, primary: true }} />
        </div>
      </>
    )
  }

  const columns = snapshot?.columns ?? []
  const allGoalkeepers = players.length > 0 && players.every((player) => parsePositions(player.fact.position).includes('GK'))
  const axes = allGoalkeepers ? GOALKEEPER_AXES : OUTFIELD_AXES
  const hasAttrs = columns.some((col) => col.isAttr)
  const names = players.map((player) => player.row.name)
  const areas = areaRows(
    axes,
    players.map((player) => profileOf(player.attrs, axes))
  )
  const groups = attrGroups(
    columns,
    players.map((player) => player.row),
    allGoalkeepers
  )
  const facts = factRows(players.map((player) => player.fact))
  /** 영역이 무엇의 평균인지 보기로 드는 영역(맨 끝의 것: 속도, 골키퍼는 신체) */
  const sample = axes[axes.length - 1]

  /** 아직 담지 않은 선수들(고르기 목록) */
  const options: ListOption<string>[] = (snapshot?.rows ?? [])
    .filter((row) => !idxs.includes(row.idx))
    .map((row) => {
      const cell = (field: string): string => {
        const col = columns.find((each) => each.field === field)
        return col ? (row.cells[col.header]?.raw ?? '') : ''
      }
      return { value: String(row.idx), label: row.name, detail: [cell('age') && `${cell('age')}세`, cell('position')].filter(Boolean).join(', ') }
    })

  return (
    <>
      <PageHead>
        <h1>선수 비교</h1>
        <span className="page-sub">내 팀 선수를 {MAX_COMPARE}명까지 나란히 놓고 봅니다.</span>
      </PageHead>

      <div className="page-body cmp-page">
        {/* 담은 선수 칸: 선수마다 색 표시 줄, 이름, 가장 맞는 역할과 적합도, 빼기 단추. 빈 칸은 '선수 넣기' */}
        <ul className="cmp-slots" aria-label="비교에 담은 선수">
          {players.map((player, who) => (
            <li key={player.row.idx} className="cmp-slot" data-who={who}>
              <span className="cmp-mark" aria-hidden="true" />
              <span className="cmp-slot-who">
                <strong className="cmp-slot-name">{player.row.name}</strong>
                <span className="cmp-slot-meta">{[player.fact.age !== null && `${player.fact.age}세`, player.fact.position].filter(Boolean).join(', ')}</span>
              </span>
              {player.bests.ip && (
                <span className="cmp-slot-best" data-tip={bestTip(player.bests, catalog.id === 'legacy14')}>
                  <span className="score-block num" data-kind={fitKind(player.bests.ip.score)}>
                    {Math.round(player.bests.ip.score)}
                  </span>
                  <span className="cmp-slot-role">{player.bests.ip.label}</span>
                </span>
              )}
              <button type="button" className="btn ghost icon" aria-label={`${player.row.name} 빼기`} data-tip="비교에서 빼기" onClick={() => onIdxs(idxs.filter((idx) => idx !== player.row.idx))}>
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
          {players.length < MAX_COMPARE && (
            <li className="cmp-slot cmp-slot-empty">
              <Listbox
                label="비교에 넣을 선수"
                value={NOBODY}
                options={options}
                onChange={(next) => onIdxs([...idxs, Number(next)])}
                width={300}
                className="cmp-add"
                button={
                  <span className="cmp-add-content">
                    <span className="cmp-add-plus" aria-hidden="true">
                      <Plus size={20} />
                    </span>
                    <span className="cmp-add-text">
                      <strong>선수 넣기</strong>
                      <span>{players.length === 0 ? `${MAX_COMPARE}명까지 나란히 볼 수 있습니다` : `${MAX_COMPARE - players.length}명 더 넣을 수 있습니다`}</span>
                    </span>
                  </span>
                }
              />
            </li>
          )}
        </ul>

        {players.length === 0 ? (
          <EmptyState
            reason="first"
            title="비교할 선수를 넣어 주세요"
            body={
              <>
                <p>
                  위의 “선수 넣기”에서 고르거나, 스쿼드에서 선수를 누른 뒤 “비교에 담기”를 누릅니다. {MAX_COMPARE}명까지 됩니다.
                </p>
                <Loading busy={!snapshot} what="선수 목록" />
              </>
            }
            action={{ label: '스쿼드로 가기', onClick: onGoSquad, primary: true }}
          />
        ) : !hasAttrs ? (
          <EmptyState reason="problem" title="이 기록에는 능력치 열이 없습니다" body="세이브에서 읽은 기록을 골라 주세요." />
        ) : (
          <div className="cmp-body">
            <section className="cmp-card cmp-glance" aria-labelledby="cmp-glance-title">
              <h2 className="cmp-card-title" id="cmp-glance-title">
                한눈에 보기
              </h2>
              <p className="cmp-verdict">{verdictLine(names, areas)}</p>
              <ul className="cmp-areas">
                {areas.map((area) => (
                  <li
                    key={area.id}
                    className="cmp-area"
                    aria-label={`${area.label}: ${area.values.map((value, who) => `${names[who]} ${value === null ? '정보 없음' : value.toFixed(1)}`).join(', ')}`}
                  >
                    <span className="cmp-area-label">{area.label}</span>
                    <span className="cmp-bars" aria-hidden="true">
                      {area.values.map((value, who) => (
                        <span key={who} className="cmp-bar" data-who={who}>
                          <i style={{ width: `${dotAt(value) ?? 0}%` }} />
                        </span>
                      ))}
                    </span>
                    <span className="cmp-area-nums" aria-hidden="true">
                      {area.values.map((value, who) => (
                        <b key={who} className="cmp-area-num num" data-who={who}>
                          {value === null ? '–' : value.toFixed(1)}
                        </b>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="cmp-note">
                각 영역은 관련 능력치의 평균(1~{ATTR_MAX})입니다(예: {sample.label} = {sample.attrs.map((id) => FIELD_BY_ID[id]?.label ?? id).join(', ')}). 능력치마다의 값은 오른쪽에 있습니다.
              </p>
              {facts.length > 0 && (
                <table className="cmp-facts">
                  <thead>
                    <tr>
                      <td />
                      {players.map((player, who) => (
                        <th key={player.row.idx} scope="col" className="cmp-facts-name" data-who={who}>
                          {player.row.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {facts.map((fact) => (
                      <tr key={fact.label}>
                        <th scope="row">{fact.label}</th>
                        {fact.values.map((value, who) => (
                          <td key={who} className="num">
                            {value}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="cmp-card cmp-attrs" aria-labelledby="cmp-attrs-title">
              <div className="cmp-attrs-head">
                <h2 className="cmp-card-title" id="cmp-attrs-title">
                  능력치 하나하나
                </h2>
                {players.length > 1 && <span className="cmp-hint">{ATTR_EDGE} 이상 차이 나면 이름이 굵게 보이고, 가장 높은 값에 색 칸이 붙습니다</span>}
              </div>
              <div className="cmp-groups" data-players={players.length}>
                {groups.map((group) => (
                  <div key={group.id} className="cmp-group">
                    <h3 className="cmp-group-title">{group.label}</h3>
                    <ul className="cmp-rows">
                      {group.rows.map((row) => (
                        <li
                          key={row.id}
                          className="cmp-attr"
                          data-wide={row.wide}
                          aria-label={`${row.label}: ${row.texts.map((text, who) => `${names[who]} ${text === '–' ? '정보 없음' : text}`).join(', ')}`}
                        >
                          <span className="cmp-attr-name" data-tip={row.label}>
                            {row.label}
                          </span>
                          <span className="cmp-track" aria-hidden="true">
                            {row.values.map((value, who) => {
                              const at = dotAt(value)
                              // 값이 같은 선수의 점은 옆으로 조금 비켜 놓는다(뒤의 점이 앞의 점을 다 가리지 않게)
                              const same = row.values.slice(0, who).filter((before) => before === value).length
                              return at === null ? null : <i key={who} className="cmp-dot" data-who={who} style={{ left: `calc(${at}% + ${same * DOT_SHIFT}px)` }} />
                            })}
                          </span>
                          <span className="cmp-vals" aria-hidden="true">
                            {row.texts.map((text, who) => (
                              <span
                                key={who}
                                className={row.ranged[who] ? 'cmp-val num ranged' : 'cmp-val num'}
                                data-who={who}
                                data-top={row.top === who}
                                data-tip={row.ranged[who] ? '범위로만 아는 값입니다(가운데 값으로 견줍니다).' : undefined}
                              >
                                {text}
                              </span>
                            ))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </>
  )
}
