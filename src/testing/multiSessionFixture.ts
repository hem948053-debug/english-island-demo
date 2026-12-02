import { createInitialData } from '../data/demoCourse'
import { acknowledgeThemeWarnings } from '../services/learningEngine/contentValidator'

// Used only by tests and the dedicated local QA entry. Never replaces a child's textbook.
export function multiSessionFixture() {
  const data = createInitialData()
  const vocabulary = [['pencil', '铅笔'], ['book', '书'], ['ruler', '尺子'], ['desk', '书桌'], ['bag', '书包'], ['apple', '苹果'], ['banana', '香蕉'], ['milk', '牛奶'], ['bread', '面包'], ['rice', '米饭']]
  for (const [english, chinese] of vocabulary) {
    const order = data.words.length
    data.words.push({ id: `qa-${english}`, english, chinese, unitId: 'demo-animals', order,
      wordType: order < 10 ? 'school' : 'food', exampleSource: 'auto', createdAt: data.words[0].createdAt, updatedAt: data.words[0].updatedAt })
    data.units[0].wordIds.push(`qa-${english}`)
  }
  // This old stress fixture intentionally mixes themes; explicitly acknowledge only in isolated QA data.
  return acknowledgeThemeWarnings(data, 'demo-animals')
}
