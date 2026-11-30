/*
  여러 시나리오 묶음(scripts/scenarios/*.mjs)이 함께 쓰는 단언 식. 화면 안에서 도는 식(글자)으로 내보낸다.
*/

/**
 * 점수 색 칸(.score-block)마다 숫자가 칸 한가운데에 있는가(가로 1.5px, 세로 2px 안).
 * 칸의 크기는 맞는데 그 안의 숫자만 한쪽으로 쏠리는 일(다른 규칙이 칸 안 맞춤을 덮어쓴 경우)을 잡는다.
 * 숫자는 칸 바로 아래의 글자이거나 그 안의 한 겹(추정값의 점선 밑줄) 안에 있다. 그려지지 않은 칸은 건너뛴다.
 */
export const SCORE_CENTERED = `[...document.querySelectorAll('.score-block')].every((block) => {
  const box = block.getBoundingClientRect()
  if (box.width === 0 || box.height === 0) return true
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node && !node.textContent.trim()) node = walker.nextNode()
  if (!node) return true
  const range = document.createRange()
  range.selectNodeContents(node)
  const text = range.getBoundingClientRect()
  return Math.abs((text.left + text.right) / 2 - (box.left + box.right) / 2) <= 1.5 && Math.abs((text.top + text.bottom) / 2 - (box.top + box.bottom) / 2) <= 2
})`

/** 화면에 점수 색 칸이 하나라도 그려져 있는가(위 단언이 빈 목록으로 지나가지 않게 함께 쓴다) */
export const HAS_SCORE_BLOCK = "[...document.querySelectorAll('.score-block')].some((block) => block.getBoundingClientRect().width > 0)"
