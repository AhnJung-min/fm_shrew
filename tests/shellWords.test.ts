/**
 * 껍데기와 대시보드의 화면 글에서 없어져야 하는 옛 말(디자인 적용 1차 계획 3.4, 3.10).
 * 위쪽 메뉴 줄, 화면 머리, 연결 단추, 대시보드, 경기 센터, 구단 카드, 세이브 점검 안내의 소스에 이 말이 다시 들어오면 알린다.
 * 다른 화면의 옛 말은 그 화면의 주인이 바꾼다(스쿼드·영입 후보, 에디터, 연결 화면 등).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..', 'src', 'renderer', 'src')

/** 이 단위가 맡은 화면 글의 파일들 */
const FILES = [
  'App.tsx',
  'components/shell/TopBar.tsx',
  'components/FeatureOffTag.tsx',
  'components/FirstRunGuide.tsx',
  'components/GameCards.tsx',
  'components/SeasonCenter.tsx',
  'components/SaveProblem.tsx',
  'screens/Dashboard.tsx',
  'lib/nav.ts',
  ...readdirSync(join(SRC, 'components', 'shell')).map((name) => `components/shell/${name}`)
]

/** 지금 말로 바뀐 옛 말: 단추 이름은 '세이브 고르기'와 '연결 화면 열기', 모르는 값은 '정보 없음', 게임 상태는 연결 단추의 말(linkViewOf)이다 */
const OLD_WORDS = [
  '홈으로 가기',
  '홈에서 세이브 고르기',
  '시작 화면으로',
  '시작 화면에서 세이브 고르기',
  'FM이 꺼져 있습니다',
  '확인 못 함',
  '게임에서 읽지 못함',
  'FM이 켜져 있는지 확인하고'
]

describe('껍데기와 대시보드 화면 글: 옛 말이 없다', () => {
  for (const file of FILES) {
    it(file, () => {
      const text = readFileSync(join(SRC, file), 'utf8')
      for (const word of OLD_WORDS) expect(text, `${file}에 옛 말 '${word}'가 있다`).not.toContain(word)
    })
  }
})
