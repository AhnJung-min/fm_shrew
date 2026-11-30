import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { RoleNorm } from '@shared/norms'
import {
  componentHelp,
  COMPONENT_LABEL,
  COMPONENT_ORDER,
  REALISM_LABEL,
  RECOMMEND_TIER_LABEL,
  TERM_HELP,
  TIER_MEANING,
  type Recommendation,
  type SquadMoney
} from '@shared/recommend'
import { formatPounds } from '@shared/playerView'
import { CATEGORY_LABEL, type CandidateCategory, type CandidateRow } from '@shared/world'
import { K } from '@shared/ledger'
import { MethodDialog, ScoreBreakdown } from '@/components/ScoreBreakdown'
import { Tag, TIER_TONE } from '@/components/ui/Tag'
import { markEstimates, recommendFormula, recommendRows, recommendTierLine, unknownLine } from '@/lib/breakdown'
import { hasOpenLayer } from '@/lib/floating'
import { termTip } from '@/lib/glossary'
import { sceneParam } from '@/lib/preview'

const percent = (share: number): number => Math.round(share * 100)

/** 유망주 탭 위에 한 줄로 알린다: 성장 예측이 한 시점의 세이브로 어림한 값이라는 것(5회차) */
export const PROSPECT_UNCERTAINTY_LINE = '성장 예측은 한 시점의 세이브로 어림한 값이라, 조금만 달라져도 이 탭 위쪽 순위가 크게 바뀔 수 있습니다.'

/**
 * 계산 방법 창의 안쪽: 점수가 어떻게 계산되는지(유형별 가중치 표와 등급, 영입 현실성, 비용 기준).
 * 점수 차이를 재는 눈금처럼 어려운 통계 말('표준편차')은 화면의 다른 곳이 아니라 이 창 안에만 쓴다.
 */
function RecommendMethod(props: { category: CandidateCategory; baseline: SquadMoney | null; need: number | null; norm: RoleNorm | null }) {
  const { category, baseline, need, norm } = props
  const weights = K.RECOMMEND_WEIGHTS[category]
  return (
    <>
      <section className="bd-method-sec">
        <h3 className="bd-method-sub">점수의 짜임</h3>
        <p className="bd-method-text">{TERM_HELP.recommend}</p>
        <p className="bd-method-text">
          지금 고른 유형은 “{CATEGORY_LABEL[category]}”이고, 항목별 최고 점수(가중치)는 아래와 같습니다. 합하면 100점이 추천 점수입니다. 포지션 숙련이 20보다 낮거나 31세를 넘는
          선수는 항목을 매기기 전에 적합도에서 그만큼 빼고(숙련이 10 미만이면 총점에도 한 번 더 곱합니다), 값을 알 수 없는 항목은 빼지 않고 보통(0.5)으로 봅니다. 그런 항목은 풀이에
          빗금 막대와 “정보 없음, 보통으로 봄”으로 나타냅니다. “전체”와 “즉시 전력” 탭의 순위는 대부분 즉시 전력이 가르고, 나머지 항목은 비슷한 선수끼리 순서를 정합니다.
        </p>
        <table className="bd-method-table">
          <thead>
            <tr>
              <th className="bd-method-cell">항목</th>
              <th className="bd-method-cell bd-method-num">가중치</th>
              <th className="bd-method-cell">무엇을 보나</th>
            </tr>
          </thead>
          <tbody>
            {COMPONENT_ORDER.map((id) => (
              <tr key={id} className={weights[id] === 0 ? 'bd-method-off' : undefined}>
                <th scope="row" className="bd-method-cell bd-method-name">
                  {COMPONENT_LABEL[id]}
                </th>
                <td className="bd-method-cell bd-method-num num">{weights[id] === 0 ? '반영 안 함' : weights[id]}</td>
                <td className="bd-method-cell">{componentHelp(id, category)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="bd-method-sec">
        <h3 className="bd-method-sub">점수 차이를 재는 눈금</h3>
        <p className="bd-method-text">
          점수 차이는 이 역할의 보통 점수 차이(표준편차)로 잽니다
          {norm
            ? `. 이 역할은 상위권 평균 ${norm.mu.toFixed(1)}점, 표준편차 ${norm.sigma.toFixed(1)}점입니다(현재 능력 ${norm.caRef} 이상 선수의 평균에 맞췄고, ${norm.poolCa !== undefined && norm.poolCa < norm.caRef ? `표본이 모자라 현재 능력 ${norm.poolCa} 이상 ${norm.n}명으로 구한 뒤 ${Math.abs(norm.shift ?? 0).toFixed(1)}점 ${(norm.shift ?? 0) >= 0 ? '올렸습니다' : '내렸습니다'}` : `${norm.n}명 기준입니다`})`
            : ''}
          . 자리를 골라 찾을 때는 그 자리의 보강 필요도에 따라 즉시 전력의 비중이 {K.NEED_WEIGHT_LOW}배(필요도 0)에서 {K.NEED_WEIGHT_HIGH}배(필요도 100) 사이로 바뀝니다
          {need !== null ? `. 지금 자리의 보강 필요도는 ${Math.round(need)}입니다` : ''}.
        </p>
      </section>

      <section className="bd-method-sec">
        <h3 className="bd-method-sub">등급</h3>
        <p className="bd-method-text">
          등급은 점수의 절대값이 아니라, 같은 유형의 자격을 갖춘 선수 전체 안에서의 순위로 매깁니다: 상위 {percent(K.TIER_CUMULATIVE_SHARE[0])}%는 강력 추천, 다음{' '}
          {percent(K.TIER_CUMULATIVE_SHARE[1] - K.TIER_CUMULATIVE_SHARE[0])}%는 추천, 다음 {percent(K.TIER_CUMULATIVE_SHARE[2] - K.TIER_CUMULATIVE_SHARE[1])}%는 고려, 나머지는 보류입니다.
          후보 수가 적어도 모든 등급이 나오도록 인원은 올림해서 셉니다. 점수가 {K.TIER_MIN_TOTAL}점 미만이면 순위와 상관없이 보류입니다.{' '}
          {REALISM_LABEL} 선수는 순위 칸을 쓰지 않습니다. 등급의 경계는 영입이 현실적인 선수들로만 정하고, 낮은 선수는 그 안에서 같은 순위로 놓았다가 “고려”까지로 제한합니다.
        </p>
        <p className="bd-method-text">{TIER_MEANING[category]}</p>
      </section>

      {category === 'free' && (
        <section className="bd-method-sec">
          <h3 className="bd-method-sub">자유 계약 선수</h3>
          <p className="bd-method-text">
            자유 계약 선수는 세이브에 주급이 적혀 있지 않아, 같은 리그에서 현재 능력과 나이가 비슷한 선수의 기대 주급으로 어림해 비용 부담을 매깁니다(이적료는 없어 그 몫은 1).
            영입 난이도는 계약·입지는 가장 쉬운 것으로 보고, 내 약한 주전보다 현재 능력이 훨씬 높은 선수만 체급으로 깎습니다.
          </p>
        </section>
      )}
      {category === 'prospect' && (
        <section className="bd-method-sec">
          <h3 className="bd-method-sub">유망주</h3>
          <p className="bd-method-text">
            유망주는 나이가 어릴수록 점수가 높습니다(17세 이하 1, 26세 이상 0). 성숙 시 이득(잠재와 현재의 차이 × 나이별 성장 몫 × 역할의 기울기)이 {K.PROSPECT_MIN_GAIN_SIGMA} 표준편차보다
            작은 선수는 유망주로 보지 않습니다. 그런 선수도 즉시 전력·로테이션 탭에는 그대로 남습니다.
            역할의 기울기는 어린 선수가 실제로 지나가는 현재 능력 110~180 구간에서 잰 값을 쓰고, 골키퍼는 늦게 크는 별도 성장 몫 표를 씁니다.
            어릴수록 실제 성장의 편차가 큽니다(같은 잠재 능력이라도 다 컸을 때 현재 능력이 ±10쯤 달라집니다). 점수는 기대값만 쓰므로 어린 선수일수록 불확실합니다.{' '}
            {PROSPECT_UNCERTAINTY_LINE}
          </p>
        </section>
      )}

      <section className="bd-method-sec">
        <h3 className="bd-method-sub">{REALISM_LABEL}</h3>
        <p className="bd-method-text">
          소속이 있는 선수가 내 팀 최고 주급의 {K.COST_OVER_TOP_RATIO}배 이상을 받거나, 소속 팀의 핵심·중요 선수이면서 현재 능력이 내 주전보다 {K.STATURE_SPAN_CA} 이상 높거나,
          소속 구단의 주전 수준(그 팀 선수 11명의 중간 능력)이 우리와 비슷하거나({K.STATURE_CLUB_MARGIN} 이내로 낮은 것까지) 더 높은데 그 팀의 핵심·중요·주전 선수이면 붙는 표지입니다.
          소속이 없어도 다른 구단과 계약을 마친 선수에게도 붙습니다(그 선수는 자유 계약이 아니라 소속 칸에 “구단명(입단 예정)”으로 적습니다).
          이 이적 의사·평판·예산을 읽지 못하는 동안의 임시 장치로, 총점과 순서는 그대로 두고 등급만 “고려”까지로 제한합니다.
          임대 중인 선수는 원 소속 구단을 소속으로 보여 줍니다(이적료를 받는 쪽). 계약·주급은 세이브에 적힌 값 그대로입니다.
        </p>
      </section>

      <section className="bd-method-sec">
        <h3 className="bd-method-sub">비용을 견주는 기준</h3>
        <p className="bd-method-text">
          {baseline
            ? `비용은 내 팀 1군과 견줍니다: 주급은 중간 ${formatPounds(baseline.medianWage)}, 최고 ${formatPounds(baseline.topWage)}` +
              (baseline.medianValue !== null && baseline.topValue !== null
                ? `, 몸값은 중간 ${formatPounds(baseline.medianValue)}, 최고 ${formatPounds(baseline.topValue)}(세이브에 적힌 기준값)입니다.`
                : '입니다.')
            : '내 팀 1군의 주급과 몸값을 충분히 알 수 없어 비용 부담은 보통(0.5)으로 봅니다.'}{' '}
          이적 예산, 선수의 성격, 게임 안 이적 가능 표시는 세이브에서 읽지 못해 쓰지 않습니다. 이 점수는 게임의 계산이 아니라 이 앱이 정한 어림 기준입니다.
        </p>
      </section>
    </>
  )
}

/** 점수 풀이 몸통 끝에 붙는 글: 숙련·나이 감점 설명, 임대 안내, 영입이 어려울 수 있는 이유(점수에는 넣지 않은 것, 아이콘과 함께) */
function RecommendNotes(props: { row: CandidateRow; reco: Recommendation }) {
  const { row, reco } = props
  const fit = [reco.fitNote, reco.gateNote].filter(Boolean).join(' ')
  return (
    <>
      {fit && <p className="reco-fit-note">{fit}</p>}
      {row.loanedTo && <p className="reco-fit-note">임대 중: 원 소속은 {row.club}이고 지금은 {row.loanedTo}에서 뜁니다.</p>}
      {reco.warnings.length > 0 && (
        <ul className="reco-warnings" aria-label="영입이 어려울 수 있는 이유(점수에는 넣지 않음)">
          {reco.warnings.map((warning) => (
            <li key={warning}>
              <AlertTriangle size={14} aria-hidden="true" />
              <span>주의: {warning}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/**
 * 후보 한 명의 추천 점수 풀이 한 덩어리: 항목별 점수와 합계식, 등급 한 문장, 숙련·임대·주의 글(점수 풀이 부품 ScoreBreakdown).
 * 표 보기의 접힌 줄(RecommendPanel)과 추천 순서 보기의 펼친 줄(TargetsList)이 함께 쓴다. '계산 방법'은 쓰는 쪽이 창으로 연다.
 */
export function RecommendBreakdown(props: {
  row: CandidateRow
  category: CandidateCategory
  /** 이 유형의 자격 후보 전체 수(등급을 매긴 모집단) */
  ranked: number | null
  open: boolean
  onToggle: (open: boolean) => void
  onMethod: () => void
}) {
  const { row, category, ranked, open, onToggle, onMethod } = props
  const reco = row.recommend
  const rows = markEstimates(recommendRows(reco, category), { freeAgent: row.club === CATEGORY_LABEL.free, wage: row.wage })
  const tier = recommendTierLine({ qualified: ranked, tier: row.tier, realism: reco.realism, total: reco.total })
  return (
    <ScoreBreakdown
      title={`${row.name}의 추천 점수`}
      total={reco.total}
      tag={{ text: RECOMMEND_TIER_LABEL[row.tier], tone: TIER_TONE[row.tier] }}
      badges={
        reco.realism.low ? (
          <Tag tone="warn" icon={AlertTriangle} className="bd-flag" tip={`${reco.realism.reasons.join('. ')}.`}>
            {REALISM_LABEL}
          </Tag>
        ) : null
      }
      rows={rows}
      formula={recommendFormula(reco)}
      tierLine={tier.line}
      downgrade={tier.downgrade}
      unknownLine={unknownLine(rows, reco.base) ?? undefined}
      open={open}
      onToggle={onToggle}
      help={termTip('recommend')}
      more={{ label: '계산 방법', onOpen: onMethod }}
    >
      <RecommendNotes row={row} reco={reco} />
    </ScoreBreakdown>
  )
}

/** 추천 점수 계산 방법 창(유형별 가중치 표, 등급, 영입 현실성, 비용 기준). 두 보기가 같은 창을 연다 */
export function RecommendMethodDialog(props: {
  open: boolean
  onClose: () => void
  category: CandidateCategory
  baseline: SquadMoney | null
  need: number | null
  norm: RoleNorm | null
}) {
  const { open, onClose, category, baseline, need, norm } = props
  return (
    <MethodDialog open={open} title="추천 점수 계산 방법" onClose={onClose}>
      <RecommendMethod category={category} baseline={baseline} need={need} norm={norm} />
    </MethodDialog>
  )
}

/**
 * 고른 선수의 추천 점수 풀이. 접어 둔 한 줄로 시작해, 펼치면 항목별 점수와 합계식, 등급 한 문장, 경고를 보여 준다(점수 풀이 부품 ScoreBreakdown).
 * 펼친 풀이는 표를 밀어내지 않고 표 위에 덮어 얹는다(선수 정보 창이 열려 있으면 그 창의 자리는 비킨다: reco.css). 그래서 표 위에 오래 두지 않는다:
 * Esc를 누르거나 초점이 풀이 밖(표, 선수 정보 창)으로 나가면 접고(풀이 안의 글자를 마우스로 눌러도 초점은 풀이 틀에 남아 접히지 않는다),
 * 고른 선수가 바뀌면(쓰는 쪽이 key를 바꿔) 접힌 채로 다시 시작한다.
 * 점수가 어떻게 계산되는지는 '계산 방법' 단추로 여는 창에 있다.
 * 미리보기 장면: ?scene=breakdown-open은 풀이가 처음부터 펼쳐져 있고(줄을 고르면 보인다), ?scene=method는 계산 방법 창이 처음부터 열려 있다.
 */
export function RecommendPanel(props: {
  row: CandidateRow | null
  category: CandidateCategory
  baseline: SquadMoney | null
  need: number | null
  /** 이 유형의 자격 후보 전체 수(등급을 매긴 모집단) */
  ranked: number | null
  norm: RoleNorm | null
}) {
  const { row, category, baseline, need, ranked, norm } = props
  const [open, setOpen] = useState(() => ['breakdown-open', 'method'].includes(sceneParam('scene') ?? ''))
  const [methodOpen, setMethodOpen] = useState(() => sceneParam('scene') === 'method')
  return (
    <section
      className="reco"
      aria-label="추천 점수 풀이"
      // 초점이 닿지 않는 글자(항목 설명, 등급 문장)를 마우스로 누르면 브라우저는 가장 가까운 초점 받는 조상으로 초점을 보낸다.
      // 풀이 틀이 그 조상이 아니면 본문(main)으로 가서 아래의 onBlur가 풀이를 접어 버리므로, 풀이 틀이 초점을 받게 한다(Tab 차례에는 들지 않는다)
      tabIndex={-1}
      onKeyDown={(event) => {
        // Esc: 펼친 풀이를 접고 초점을 펼침 단추에 둔다(창이나 풍선이 떠 있으면 그것이 먼저 닫혀야 하므로 건드리지 않는다)
        if (event.key !== 'Escape' || !open || event.defaultPrevented || hasOpenLayer()) return
        event.preventDefault()
        setOpen(false)
        event.currentTarget.querySelector<HTMLElement>('.bd-toggle')?.focus()
      }}
      onBlur={(event) => {
        // 초점이 풀이 밖의 다른 요소(표 틀, 선수 정보 창의 단추)로 나가면 접는다: 펼친 몸통은 표 위에 얹혀 있어 표의 지금 줄과 창의 단추를 가린다
        const next = event.relatedTarget
        if (open && next instanceof Node && !event.currentTarget.contains(next)) setOpen(false)
      }}
    >
      {row ? (
        <RecommendBreakdown row={row} category={category} ranked={ranked} open={open} onToggle={setOpen} onMethod={() => setMethodOpen(true)} />
      ) : (
        <div className="reco-empty">
          <span className="muted">표에서 선수를 누르면 추천 점수가 어떻게 나왔는지 항목별로 보입니다.</span>
          <button type="button" className="btn ghost" aria-haspopup="dialog" onClick={() => setMethodOpen(true)}>
            계산 방법
          </button>
        </div>
      )}

      {category === 'prospect' && <p className="muted reco-note">{PROSPECT_UNCERTAINTY_LINE}</p>}

      <RecommendMethodDialog open={methodOpen} onClose={() => setMethodOpen(false)} category={category} baseline={baseline} need={need} norm={norm} />
    </section>
  )
}
