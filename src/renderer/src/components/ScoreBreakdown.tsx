import { ChevronDown, ChevronRight } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Dialog } from '@/components/float/Dialog'
import { HelpTip } from '@/components/ui/HelpTip'
import { Tag, UnknownTag, type Tone } from '@/components/ui/Tag'
import { biggestLoss, formulaLine, lossLine, pointsText, SKIPPED_ROW_WORD, UNKNOWN_ROW_WORD, type BreakdownFormula, type BreakdownRow } from '@/lib/breakdown'
import '@/styles/breakdown.css'

export type { BreakdownFormula, BreakdownRow } from '@/lib/breakdown'

/**
 * 점수 풀이 부품(C-07). 접힌 한 줄(이름, 색 없는 굵은 총점, 등급 태그, 점수를 가장 많이 깎은 항목)에서, 펼치면 같은 네 칸 줄(항목, 중립색 막대, 받은 점수 / 만점, 한 줄 설명)과
 * 합계식, 등급 한 문장, 모르는 몫이 나온다. 펼치기는 한 번까지이고 '계산 방법'은 안에 또 접이식을 두지 않고 창(MethodDialog)으로 연다.
 * 추천 점수와 보강 필요도가 같이 쓰고, 2단계의 자리 풀이(두 역할, 비중, 두 숙련)도 이 부품을 쓴다.
 *
 * 몸통은 흐름 안에 그려진다(덮어 얹는 자리는 쓰는 쪽의 CSS가 정한다). 몸통의 폭이 640px 이상이면 한 줄에 네 칸, 좁으면 설명만 아랫줄이다.
 */
export interface ScoreBreakdownProps {
  /** '선수 가나다의 추천 점수' */
  title: string
  /** 표의 총점과 같은 값 */
  total: number
  tag?: { text: string; tone: Tone }
  /** 네 칸: 이름, 중립색 막대, 44 / 50, 한 줄 설명. 'unknown'은 빗금 막대와 '정보 없음, 보통으로 봄 5 / 10' */
  rows: BreakdownRow[]
  formula?: BreakdownFormula
  /** '자격 후보 412명 가운데 상위 5%까지 강력 추천, 20%까지 추천, 50%까지 고려' */
  tierLine?: string
  /** 등급이 내려간 까닭 */
  downgrade?: string[]
  /** 모르는 몫이 얼마인지 한 문장 */
  unknownLine?: string
  open: boolean
  onToggle(open: boolean): void
  /** 머리의 물음표(HelpTip) 풍선 글 */
  help?: string
  /** '계산 방법'은 창(MethodDialog)으로 연다(펼쳤을 때 머리 오른쪽에 단추로 보인다). 펼친 안에 또 접이식을 두지 않는다 */
  more?: { label: string; onOpen(): void }
  /** 총점의 소수 자릿수. 기본은 1(추천 점수 90.5), 보강 필요도는 0(화면의 다른 곳과 같은 82) */
  totalDigits?: number
  /** 접힌 줄의 한마디. 없으면 점수를 가장 많이 깎은 항목을 적고, null이면 적지 않는다(보강 필요도처럼 '깎는' 점수가 아닌 풀이) */
  summary?: string | null
  /** 목록 머리의 점수 칸 이름. 기본은 '받은 점수 / 만점' */
  pointsHead?: string
  /** 접힌 줄의 등급 태그 옆에 더하는 표지(예: 영입 현실성 낮음) */
  badges?: ReactNode
  /** 펼친 몸통 끝에 더하는 글(예: 숙련 감점 설명, 주의 줄) */
  children?: ReactNode
}

function Row(props: { row: BreakdownRow }) {
  const { row } = props
  const ratio = row.state !== 'skipped' && row.max > 0 ? Math.min(1, Math.max(0, row.points / row.max)) : 0
  return (
    <li className={`bd-row bd-row-${row.state}`}>
      <span className="bd-label" data-tip={row.help}>
        {row.label}
      </span>
      <span className={row.state === 'unknown' ? 'bd-bar bd-bar-unknown' : 'bd-bar'} aria-hidden="true">
        <span className="bd-fill" style={{ width: `${ratio * 100}%` }} />
      </span>
      <span className="bd-points">
        {row.state === 'unknown' && <span className="bd-points-word">{`${UNKNOWN_ROW_WORD} `}</span>}
        <span className="num">{row.state === 'skipped' ? SKIPPED_ROW_WORD : pointsText(row)}</span>
      </span>
      <span className="bd-note">
        {row.estimate && (
          <span className="bd-est">
            <UnknownTag kind="estimate" />
          </span>
        )}
        {row.note}
      </span>
    </li>
  )
}

/** 합계식은 끝 값(표의 총점과 같은 값)만 굵게 보인다 */
function Formula(props: { formula: BreakdownFormula }) {
  const text = formulaLine(props.formula)
  const at = text.lastIndexOf('= ') + 2
  return (
    <p className="bd-formula num">
      {text.slice(0, at)}
      <b className="bd-sum score-num">{text.slice(at)}</b>
    </p>
  )
}

export function ScoreBreakdown(props: ScoreBreakdownProps) {
  const { title, total, tag, rows, formula, tierLine, downgrade, unknownLine, open, onToggle, help, more, totalDigits = 1, summary, pointsHead = '받은 점수 / 만점', badges, children } = props
  const bodyId = useId()
  const Chevron = open ? ChevronDown : ChevronRight
  const loss = summary === undefined ? lossLine(biggestLoss(rows)) : (summary ?? '')
  return (
    <div className="bd">
      <div className="bd-head">
        <button type="button" className="bd-toggle" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={() => onToggle(!open)}>
          <Chevron className="bd-chevron" size={16} aria-hidden="true" />
          <span className="bd-title">{title}</span>
          <b className="bd-total score-num">{total.toFixed(totalDigits)}</b>
          {tag && (
            <Tag tone={tag.tone} className="bd-flag">
              {tag.text}
            </Tag>
          )}
          {badges}
          {loss && <span className="bd-loss">{loss}</span>}
        </button>
        {open && more && (
          <button type="button" className="btn ghost bd-more" aria-haspopup="dialog" onClick={more.onOpen}>
            {more.label}
          </button>
        )}
        {help && <HelpTip text={help} label="이 점수의 뜻" />}
      </div>

      {open && (
        <div className="bd-body" id={bodyId}>
          <div className="bd-inner">
            <div className="bd-grid">
              <div className="bd-cols">
                <span>항목</span>
                <span />
                <span className="bd-cols-points">{pointsHead}</span>
                <span className="bd-cols-note">설명</span>
              </div>
              <ul className="bd-rows">
                {rows.map((row) => (
                  <Row key={row.id} row={row} />
                ))}
              </ul>
            </div>
            {formula && <Formula formula={formula} />}
            {tierLine && <p className="bd-line">{tierLine}</p>}
            {downgrade && downgrade.length > 0 && (
              <div className="bd-down">
                <p className="bd-down-title">등급이 내려간 까닭</p>
                <ul className="bd-down-list">
                  {downgrade.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}
            {unknownLine && <p className="bd-line">{unknownLine}</p>}
            {children}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * 계산 방법 창. 점수가 어떻게 나왔는지 자세한 설명을 담는 창이고, 점수 차이를 재는 눈금 같은 어려운 통계 말은 화면의 다른 곳이 아니라 이 창 안에만 둔다.
 * Esc나 닫기 단추로 닫으면 연 단추로 초점이 돌아간다(Dialog). 닫기 단추가 맨 위에 있어서 긴 글이 맨 아래로 스크롤된 채 열리지 않는다.
 */
export function MethodDialog(props: { open: boolean; title: string; onClose(): void; children: ReactNode }) {
  const { open, title, onClose, children } = props
  return (
    <Dialog open={open} label={title} onClose={onClose} size="l" className="bd-method">
      {open && (
        <>
          <div className="bd-method-top">
            <h2 className="bd-method-title">{title}</h2>
            <button type="button" className="btn" data-dialog-first onClick={onClose}>
              닫기
            </button>
          </div>
          <div className="bd-method-body">{children}</div>
        </>
      )}
    </Dialog>
  )
}
