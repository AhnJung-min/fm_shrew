/**
 * 앱의 이름. 화면(메뉴 줄의 상표, 설정의 판 표시)과 본체(창 제목, 알림 영역의 풍선과 메뉴, 게임 안 칸에 돌려주는 안내)가 이 이름을 쓴다.
 * 2026-11-30에 'FM 보좌관'에서 'FManager'로 바꿨다(package.json의 productName과 실행 파일 이름도 같다).
 */
export const APP_NAME = 'FManager'

/**
 * 데이터 폴더(%APPDATA% 아래)의 이름. 앱 이름을 바꾸기 전의 이름 그대로다.
 * 앱 이름을 따라 폴더가 바뀌면 그동안의 설정, 기록, 백업이 보이지 않으므로 본체가 켜질 때 이 폴더로 고정한다(src/main/index.ts).
 */
export const DATA_DIR_NAME = 'FM 보좌관'
