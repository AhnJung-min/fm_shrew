/**
 * 이름 칸이 넘칠 때 어디를 줄일지(NameCell). 선수를 가려내는 것은 성(마지막 낱말)이라 성을 다 보이고 앞쪽(이름)을 줄인다.
 * 성에 딸린 말은 성과 한 덩어리로 묶는다: 앞의 작은 낱말('de', 'van', 'da', 'dos')과 뒤의 세대 표시('Jr.', 'III', 'Júnior')가 그렇다.
 * 낱말이 하나뿐이면 앞쪽이 없다(head는 빈 글자).
 */

/** 성 앞에 붙는 작은 낱말(소문자로 견준다) */
const PARTICLES = new Set(['de', 'da', 'do', 'das', 'dos', 'di', 'del', 'della', 'van', 'von', 'der', 'den', 'ten', 'ter', 'le', 'la', 'el', 'al', 'bin', 'ibn', 'mac', 'st', 'st.'])
/** 성 뒤에 붙는 세대 표시. 이름이 아니라 구별하는 말이라 앞 낱말과 함께 성으로 본다 */
const SUFFIXES = new Set(['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv', 'junior', 'júnior', 'filho', 'neto'])

export function splitName(name: string): { head: string; tail: string } {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length <= 1) return { head: '', tail: words[0] ?? '' }
  let at = words.length - 1
  if (SUFFIXES.has(words[at].toLowerCase()) && at > 0) at--
  while (at > 0 && PARTICLES.has(words[at - 1].toLowerCase())) at--
  return { head: words.slice(0, at).join(' '), tail: words.slice(at).join(' ') }
}
