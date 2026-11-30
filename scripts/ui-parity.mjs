/*
  두 기록(단위 Z의 results.json 둘: 개발 서버에서 돌린 것과 빌드본에서 돌린 것)을 견줘, 같은 화면의 요소가 다르게 그려진 곳을 찾는다.
  개발 서버와 빌드본은 CSS가 합쳐지는 순서가 달라서, 순서에 기대던 규칙은 실제 앱에서만 모양이 달라진다(scripts/scenarios/Z.mjs의 머리말).

    node scripts/ui-parity.mjs <개발 서버 기록>/results.json <빌드본 기록>/results.json [--max 화면마다 보여 줄 줄 수]

  다른 곳이 하나라도 있으면 1로 끝난다. 줄 하나는 '이름 | x | y | 폭 | 높이 | 글자색 | 바탕색 | 글자 크기 | 굵기'다.
*/
import { readFileSync } from 'node:fs'

const args = process.argv.slice(2)
const maxAt = args.indexOf('--max')
const max = maxAt >= 0 ? Number(args[maxAt + 1]) : 12
const files = args.filter((arg, at) => !arg.startsWith('--') && at !== maxAt + 1)
if (files.length !== 2) {
  console.error('쓰는 법: node scripts/ui-parity.mjs <기록 A>/results.json <기록 B>/results.json [--max 12]')
  process.exit(2)
}
const [a, b] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')).measures ?? {})

const FIELDS = ['이름', 'x', 'y', '폭', '높이', '글자색', '바탕색', '글자 크기', '굵기']
/** 두 줄에서 다른 칸의 이름 */
const changed = (left, right) => {
  const l = left.split(' | ')
  const r = right.split(' | ')
  return FIELDS.filter((_, at) => l[at] !== r[at])
}

let screens = 0
let different = 0
for (const key of Object.keys(a).sort()) {
  if (!(key in b)) {
    console.log(`${key}: 둘째 기록에 없습니다`)
    different++
    continue
  }
  screens++
  const left = a[key]
  const right = b[key]
  const lines = []
  if (left.length !== right.length) lines.push(`  요소 수가 다릅니다: ${left.length}개와 ${right.length}개`)
  const count = Math.min(left.length, right.length)
  let found = 0
  for (let at = 0; at < count; at++) {
    if (left[at] === right[at]) continue
    found++
    if (found <= max) lines.push(`  [${changed(left[at], right[at]).join(', ')}]\n    A ${left[at]}\n    B ${right[at]}`)
  }
  if (found > max) lines.push(`  … 그 밖에 ${found - max}곳`)
  if (lines.length > 0) {
    different++
    console.log(`${key}: 다른 곳 ${found}곳`)
    for (const line of lines) console.log(line)
  }
}
for (const key of Object.keys(b)) if (!(key in a)) console.log(`${key}: 첫째 기록에 없습니다`)
console.log(different === 0 ? `화면 ${screens}개가 두 기록에서 똑같이 그려졌습니다.` : `화면 ${screens}개 가운데 ${different}개가 다르게 그려졌습니다.`)
process.exit(different === 0 ? 0 : 1)
