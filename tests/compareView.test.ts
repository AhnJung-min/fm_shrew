/**
 * 선수 비교 화면의 계산(lib/compareView.ts): 영역 막대와 앞선 선수, 한눈에 보기의 한 문장, 능력치 줄, 사실 표.
 */
import { describe, expect, it } from 'vitest'
import { OUTFIELD_AXES, type ProfileAxis } from '@shared/profile'
import type { ColumnInfo, PlayerRow } from '@shared/types'
import { mockSquad } from '../src/renderer/src/lib/mockWorld'
import { AREA_EDGE, areaRows, ATTR_EDGE, ATTR_MAX, attrGroups, dotAt, factRows, verdictLine, type AreaRow } from '../src/renderer/src/lib/compareView'

const AXES: ProfileAxis[] = [
  { id: 'defending', label: '수비', attrs: [] },
  { id: 'aerial', label: '공중', attrs: [] },
  { id: 'creativity', label: '창의', attrs: [] },
  { id: 'speed', label: '속도', attrs: [] }
]
const area = (label: string, lead: number | null): AreaRow => ({ id: label, label, values: [], lead })

describe('areaRows: 영역마다의 값과 앞선 선수', () => {
  it('가장 높은 값이 둘째보다 AREA_EDGE 이상 높으면 그 선수가 앞선다', () => {
    const rows = areaRows(AXES, [
      [15, 16.5, 10, 13],
      [14, 12, 14.3, 12.5]
    ])
    expect(rows.map((row) => row.lead)).toEqual([0, 0, 1, null])
    expect(rows.map((row) => row.label)).toEqual(['수비', '공중', '창의', '속도'])
    expect(rows[0].values).toEqual([15, 14])
  })

  it('차이가 꼭 AREA_EDGE이면 앞선 것이고, 그보다 작으면 아니다', () => {
    expect(areaRows(AXES.slice(0, 1), [[12 + AREA_EDGE], [12]])[0].lead).toBe(0)
    expect(areaRows(AXES.slice(0, 1), [[12 + AREA_EDGE - 0.1], [12]])[0].lead).toBeNull()
  })

  it('세 명이면 가장 높은 값을 둘째와 견준다', () => {
    const rows = areaRows(AXES.slice(0, 2), [
      [10, 15],
      [12, 14.5],
      [14, 9]
    ])
    expect(rows[0].lead).toBe(2)
    expect(rows[1].lead).toBeNull()
  })

  it('혼자이거나 값을 모르는 선수가 있으면 앞선 선수가 없다', () => {
    expect(areaRows(AXES.slice(0, 1), [[15]])[0].lead).toBeNull()
    expect(areaRows(AXES.slice(0, 1), [[15], [null]])[0].lead).toBeNull()
  })
})

describe('verdictLine: 한눈에 보기의 한 문장', () => {
  it('영역마다 앞선 선수를 모아 말한다', () => {
    expect(verdictLine(['서도현', '윤도현'], [area('수비', 0), area('공중', 0), area('창의', 1), area('정신', 1), area('속도', null)])).toBe(
      '수비와 공중은 서도현 쪽이, 창의와 정신은 윤도현 쪽이 낫습니다.'
    )
  })

  it('영역 이름의 받침에 맞는 조사를 쓰고, 셋부터는 쉼표로 잇는다', () => {
    expect(verdictLine(['가', '나'], [area('신체', 0), area('공격', 1)])).toBe('신체는 가 쪽이, 공격은 나 쪽이 낫습니다.')
    expect(verdictLine(['가', '나'], [area('수비', 0), area('공중', 0), area('신체', 0), area('공격', 1)])).toBe('수비, 공중, 신체는 가 쪽이, 공격은 나 쪽이 낫습니다.')
    expect(verdictLine(['가', '나'], [area('기술', 0), area('창의', 0), area('공격', 1)])).toBe('기술과 창의는 가 쪽이, 공격은 나 쪽이 낫습니다.')
  })

  it('이름 뒤에는 쪽이를 붙여서 로마자 이름의 받침을 가리지 않는다', () => {
    expect(verdictLine(['Émile Vaubrunel', '윤도현'], [area('수비', 0), area('창의', 1)])).toBe('수비는 Émile Vaubrunel 쪽이, 창의는 윤도현 쪽이 낫습니다.')
  })

  it('한 선수만 앞선 영역이 있으면 나머지는 비슷하다고 덧붙이고, 모든 영역에서 앞서면 그렇게 말한다', () => {
    expect(verdictLine(['가', '나'], [area('수비', 0), area('공중', 0), area('창의', null)])).toBe('수비와 공중은 가 쪽이 낫고, 나머지는 비슷합니다.')
    expect(verdictLine(['가', '나'], [area('수비', 1), area('공중', 1)])).toBe('모든 영역에서 나 쪽이 낫습니다.')
  })

  it('앞선 영역이 없으면 비슷하다고 적는다', () => {
    expect(verdictLine(['가', '나'], [area('수비', null), area('공중', null)])).toBe(`영역마다 차이가 ${AREA_EDGE}점 안쪽이라 비슷합니다.`)
  })

  it('세 명: 앞선 영역이 있는 선수만 담은 차례대로 말한다', () => {
    expect(verdictLine(['가', '나', '다'], [area('수비', 2), area('공중', 0), area('창의', null)])).toBe('공중은 가 쪽이, 수비는 다 쪽이 낫습니다.')
  })

  it('한 명만 담겼으면 한 명 더 넣으라고 적고, 아무도 없으면 빈 글자다', () => {
    expect(verdictLine(['가나다'], [area('수비', null)])).toBe('가나다 한 명만 담겨 있습니다. 한 명 더 넣으면 나란히 견줍니다.')
    expect(verdictLine([], [])).toBe('')
  })
})

describe('attrGroups: 능력치 줄', () => {
  const squad = mockSquad(false)
  const columns = squad.columns
  const field = (id: string): ColumnInfo => columns.find((col) => col.field === id)!
  const player = (values: Record<string, number | [number, number]>, base: PlayerRow = squad.rows[0]): PlayerRow => {
    const cells = { ...base.cells }
    for (const [id, value] of Object.entries(values)) {
      const header = field(id).header
      cells[header] = Array.isArray(value) ? { raw: `${value[0]}-${value[1]}`, num: (value[0] + value[1]) / 2, range: value } : { raw: String(value), num: value }
    }
    return { ...base, cells }
  }
  const rowOf = (groups: ReturnType<typeof attrGroups>, id: string) => groups.flatMap((group) => group.rows).find((row) => row.id === id)!

  it('필드 선수끼리는 기술, 정신, 신체 묶음이고 골키퍼 능력치는 뺀다', () => {
    const groups = attrGroups(columns, [squad.rows[1], squad.rows[2]], false)
    expect(groups.map((group) => group.id)).toEqual(['technical', 'mental', 'physical'])
    expect(groups.map((group) => group.label)).toEqual(['기술', '정신', '신체'])
    expect(groups.every((group) => group.rows.length > 0)).toBe(true)
  })

  it('골키퍼끼리는 기술 대신 골키퍼 능력치가 맨 앞이다', () => {
    const groups = attrGroups(columns, [squad.rows[0], squad.rows[0]], true)
    expect(groups.map((group) => group.id)).toEqual(['goalkeeping', 'mental', 'physical'])
  })

  it('줄의 차례는 표가 받은 열 차례다', () => {
    const groups = attrGroups(columns, [squad.rows[1]], false)
    const technical = columns.filter((col) => col.isAttr && col.group === 'technical').map((col) => col.label)
    expect(groups[0].rows.map((row) => row.label)).toEqual(technical)
  })

  it('혼자 가장 높은 선수가 top이고, 가장 높은 값이 여럿이면 top이 없다', () => {
    const groups = attrGroups(columns, [player({ passing: 15, tackling: 12 }), player({ passing: 10, tackling: 12 }), player({ passing: 15, tackling: 9 })], false)
    expect(rowOf(groups, 'passing').top).toBeNull()
    expect(rowOf(groups, 'tackling').top).toBeNull()
    const two = attrGroups(columns, [player({ passing: 15 }), player({ passing: 10 })], false)
    expect(rowOf(two, 'passing').top).toBe(0)
    expect(rowOf(two, 'passing').values).toEqual([15, 10])
  })

  it('차이가 ATTR_EDGE 이상이면 wide다', () => {
    const groups = attrGroups(columns, [player({ passing: 10 + ATTR_EDGE, tackling: 10 + ATTR_EDGE - 1 }), player({ passing: 10, tackling: 10 })], false)
    expect(rowOf(groups, 'passing').wide).toBe(true)
    expect(rowOf(groups, 'tackling').wide).toBe(false)
  })

  it('한 명만 담겼으면 top도 wide도 없다', () => {
    const groups = attrGroups(columns, [player({ passing: 18 })], false)
    expect(rowOf(groups, 'passing')).toMatchObject({ top: null, wide: false, values: [18], texts: ['18'] })
  })

  it('범위로 나온 값은 가운데 값으로 견주고 글자는 범위로 적는다', () => {
    const groups = attrGroups(columns, [player({ passing: [11, 14] }), player({ passing: 12 })], false)
    const row = rowOf(groups, 'passing')
    expect(row.values).toEqual([12.5, 12])
    expect(row.texts).toEqual(['11~14', '12'])
    expect(row.ranged).toEqual([true, false])
    expect(row.top).toBe(0)
  })
})

describe('dotAt: 눈금 위의 자리', () => {
  it('값 1~20을 0~100%로 옮기고, 모르는 값은 null이다', () => {
    expect(dotAt(ATTR_MAX)).toBe(100)
    expect(dotAt(10)).toBe(50)
    expect(dotAt(12.5)).toBe(62.5)
    expect(dotAt(null)).toBeNull()
    expect(dotAt(25)).toBe(100)
  })
})

describe('factRows: 사실 표', () => {
  it('현재 능력, 잠재 능력, 나이, 주급, 계약 만료를 선수마다 적는다', () => {
    const rows = factRows([
      { age: 19, ca: 160, pa: 200, wage: 18000, contractEnd: { year: 2028, month: 6, day: 30 } },
      { age: 21, ca: 154, pa: 177, wage: null, contractEnd: null }
    ])
    expect(rows.map((row) => row.label)).toEqual(['현재 능력', '잠재 능력', '나이', '주급', '계약 만료'])
    expect(rows[0].values).toEqual(['160', '154'])
    expect(rows[2].values).toEqual(['19세', '21세'])
    expect(rows[3].values[1]).toBe('정보 없음')
    expect(rows[4].values).toEqual(['2028.6.30', '정보 없음'])
  })

  it('선수 모두가 모르는 줄은 뺀다', () => {
    const rows = factRows([{ age: 19, ca: null, pa: null, wage: null, contractEnd: null }])
    expect(rows.map((row) => row.label)).toEqual(['나이'])
  })
})

describe('영역 축', () => {
  it('필드 선수의 영역은 여덟 가지다(화면의 막대 수)', () => {
    expect(OUTFIELD_AXES).toHaveLength(8)
  })
})
