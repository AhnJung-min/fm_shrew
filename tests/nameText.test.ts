import { describe, expect, it } from 'vitest'
import { splitName } from '../src/renderer/src/lib/table/nameText'

// 이름은 모두 지어낸 것이다(실제 선수와 겹치지 않는다)
describe('splitName: 이름 칸이 넘칠 때 줄일 앞쪽과 지킬 성', () => {
  it('낱말이 둘 이상이면 마지막 낱말(성)이 tail, 나머지가 head', () => {
    expect(splitName('Émile Vaubrunel-Castagnère')).toEqual({ head: 'Émile', tail: 'Vaubrunel-Castagnère' })
    expect(splitName('오스발도 켈리마르 벤투리노 사우다드')).toEqual({ head: '오스발도 켈리마르 벤투리노', tail: '사우다드' })
    expect(splitName('Jörgen Åkesvik-Brandtmøller')).toEqual({ head: 'Jörgen', tail: 'Åkesvik-Brandtmøller' })
  })

  it('낱말이 하나뿐이면 앞쪽이 없다', () => {
    expect(splitName('한지후')).toEqual({ head: '', tail: '한지후' })
    expect(splitName('Kelvor')).toEqual({ head: '', tail: 'Kelvor' })
  })

  it('성 앞의 작은 낱말은 성과 함께 지킨다(de, van, dos, al)', () => {
    expect(splitName('Davor de Maranhe')).toEqual({ head: 'Davor', tail: 'de Maranhe' })
    expect(splitName('Lars van der Kloostermann')).toEqual({ head: 'Lars', tail: 'van der Kloostermann' })
    expect(splitName('Odrin dos Valcarce')).toEqual({ head: 'Odrin', tail: 'dos Valcarce' })
    expect(splitName('Karim Al Nasserine')).toEqual({ head: 'Karim', tail: 'Al Nasserine' })
  })

  it('세대 표시(Jr., III, Júnior, Filho)는 앞 낱말과 함께 성이다', () => {
    expect(splitName('Dario Valquírio Jr.')).toEqual({ head: 'Dario', tail: 'Valquírio Jr.' })
    expect(splitName('Evaro Tellmanni III')).toEqual({ head: 'Evaro', tail: 'Tellmanni III' })
    expect(splitName('Kelmo Júnior')).toEqual({ head: '', tail: 'Kelmo Júnior' })
    expect(splitName('Nuno da Brevenca Filho')).toEqual({ head: 'Nuno', tail: 'da Brevenca Filho' })
  })

  it('작은 낱말만으로 된 이름은 줄이지 않는다', () => {
    expect(splitName('Van Der')).toEqual({ head: '', tail: 'Van Der' })
  })

  it('앞뒤와 사이의 여러 공백은 하나로 본다', () => {
    expect(splitName('  Sera   Mirabel  Lindqvarn ')).toEqual({ head: 'Sera Mirabel', tail: 'Lindqvarn' })
  })

  it('빈 글자도 안전하다', () => {
    expect(splitName('')).toEqual({ head: '', tail: '' })
    expect(splitName('   ')).toEqual({ head: '', tail: '' })
  })

  it('head와 tail을 공백으로 이으면 원래 이름이다(공백이 하나씩일 때)', () => {
    for (const name of ['Émile Vaubrunel-Castagnère', 'Davor de Maranhe', '한지후', 'Dario Valquírio Jr.']) {
      const { head, tail } = splitName(name)
      expect([head, tail].filter(Boolean).join(' ')).toBe(name)
    }
  })
})
