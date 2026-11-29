import type { LinkStatus } from '@shared/game'
import { Loading } from '@/components/ui/Loading'
import { StepPath, type PathStep } from '@/components/ui/StepPath'
import { useLinkView } from '@/lib/linkState'
import { TRUST } from '@/lib/trust'

/**
 * 세이브를 적용하기 전의 대시보드(첫 실행)가 그리는 길잡이 덩어리 하나(C-20). 빈 패널을 늘어놓지 않는다.
 * 세 걸음(세이브 고르기, 내 팀 확인, 적용)을 연결 화면과 같은 점선 길 부품(StepPath)으로 보이고, 지금 할 걸음에만 주 단추가 하나 있다.
 * 걸음의 상태는 lib/linkState.ts의 종류(kind)가 정한다: 세이브가 아직 없으면 첫 걸음, 읽는 중이면 첫 걸음이 읽는 일이고,
 * 세이브는 읽었는데 내 팀을 못 찾았으면(내 팀은 게임이 켜져 있으면 저절로 정해지고 꺼져 있으면 목록에서 고른다) 둘째 걸음이다.
 * 셋째 걸음(적용)이 끝나면 이 덩어리 자리에 바로 브리핑이 온다.
 * FM이 꺼져 있어도 된다(A-14): 켜 두면 좋은 점만 아래 한 줄로 알린다.
 */
export function FirstRunGuide(props: { link: LinkStatus; onConnect(): void }) {
  const { link, onConnect } = props
  const { kind } = useLinkView(link)
  const reading = kind === 'busy'
  const teamStep = kind === 'noTeam'

  const steps: PathStep[] = [
    {
      id: 'save',
      title: '세이브 고르기',
      done: teamStep,
      current: !teamStep,
      children: teamStep ? undefined : (
        <>
          <p className="first-run-line">{TRUST.save}</p>
          {reading ? (
            <Loading busy what="세이브" />
          ) : (
            <div className="first-run-action">
              <button type="button" className="btn primary" onClick={onConnect}>
                세이브 고르기
              </button>
            </div>
          )}
        </>
      )
    },
    {
      id: 'team',
      title: '내 팀 확인',
      done: false,
      current: teamStep,
      children: (
        <>
          <p className="first-run-line">내 팀은 게임이 켜져 있으면 저절로 정해지고, 꺼져 있으면 목록에서 고릅니다.</p>
          {teamStep && (
            <div className="first-run-action">
              <button type="button" className="btn primary" onClick={onConnect}>
                내 팀 확인
              </button>
            </div>
          )}
        </>
      )
    },
    {
      id: 'apply',
      title: '적용',
      done: false,
      children: <p className="first-run-line">세이브를 적용하면 이 자리에 바로 오늘의 브리핑이 나옵니다.</p>
    }
  ]

  return (
    <>
      <section className="first-run" aria-labelledby="first-run-title">
        <h2 id="first-run-title" className="first-run-title">
          {teamStep ? '내 팀을 확인하면 대시보드가 채워집니다' : '세이브를 적용하면 대시보드가 채워집니다'}
        </h2>
        <StepPath label="처음 쓰는 순서" steps={steps} />
      </section>
      <p className="first-run-note">FM을 켜 두면 능력치가 게임의 지금 값으로 바뀝니다. 글자가 작으면 설정에서 키울 수 있습니다.</p>
    </>
  )
}
