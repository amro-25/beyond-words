import { predict, gesturesNeeded, positionOf, hourDistance, routinePrior } from '../lib/ai/predictor'
import { computeMetrics } from '../lib/ai/metrics'
import { generateDemoHistory } from '../lib/ai/demo-history'
import { cleanEvents } from '../lib/ai/usage-store'
import { patientReducer, initialPatientState } from '../lib/patient-state'
let pass = 0, fail = 0
const t = (name: string, ok: boolean, info: unknown = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name, ok ? '' : info) }
const at = (h: number, m = 0) => { const d = new Date(2026, 11, 6, h, m); return d }

t('hour distance wraps midnight', hourDistance(23, 1) === 2)
t('gestures same page', gesturesNeeded({page:0,index:0},{page:0,index:3}) === 1)
t('gestures other page', gesturesNeeded({page:0,index:2},{page:1,index:2}) === 3)
t('gestures to self = 0', gesturesNeeded(positionOf('pain'), positionOf('pain')) === 0)

const none = predict([], at(12, 30))
t('no history: LEARNING uses routine, food first at lunch', none[0].tileId === 'food', none.slice(0,3))
t('scores sum to ~1', Math.abs(none.reduce((s,p)=>s+p.score,0) - 1) < 1e-9)
t('no history at night: rest first', predict([], at(22))[0].tileId === 'rest')

const demo = generateDemoHistory(at(12, 30))
t('demo is labelled simulated', demo.length > 50 && demo.every(e => e.simulated === true), demo.length)
const p1230 = predict(demo, at(12, 30))
t('demo at 12:30 -> food first', p1230[0].tileId === 'food', p1230.slice(0,3))
t('reason mentions meal/12:00', p1230[0].reasons.some(r => /meal|12:30/.test(r)), p1230[0].reasons)
t('demo at 22:00 -> rest first', predict(demo, at(22, 0))[0].tileId === 'rest', predict(demo, at(22,0)).slice(0,3))
t('demo at 16:30 -> water first', predict(demo, at(16, 30))[0].tileId === 'water', predict(demo, at(16,30)).slice(0,3))
const m = computeMetrics(demo)
console.log('demo metrics', m)
t('metrics flagged simulated', m.simulated === true)
t('AI saves gestures on demo', m.avgGesturesWithAI < m.avgGesturesWithoutAI)

// validation of stored data
const now = Date.now()
const good = { tileId:'water', time: now - 1000, gesturesUsed: 2, startTileId:'food', predictedTop3:['food','water','rest'] }
t('valid event kept', cleanEvents([good]).length === 1)
t('unknown tile dropped', cleanEvents([{...good, tileId:'hack'}]).length === 0)
t('extra key dropped', cleanEvents([{...good, bed:'Bed 1'}]).length === 0)
t('future time dropped', cleanEvents([{...good, time: now + 3600e3}]).length === 0)
t('old (>30d) dropped', cleanEvents([{...good, time: now - 31*864e5}]).length === 0)
t('bad gesture count dropped', cleanEvents([{...good, gesturesUsed: 999}]).length === 0)
t('garbage input -> []', cleanEvents('{{oops').length === 0)

// SET_HIGHLIGHT safety
let s = patientReducer(initialPatientState, { type:'SET_HIGHLIGHT', page:1, index:9 })
t('SET_HIGHLIGHT clamps index', s.page === 1 && s.selectedIndex === 3)
s = patientReducer({ ...initialPatientState, phase:'CONFIRMING' }, { type:'SET_HIGHLIGHT', page:1, index:2 })
t('SET_HIGHLIGHT ignored while confirming', s.phase === 'CONFIRMING' && s.page === 0)
t('routine prior: pain never zero', routinePrior('pain', 3) > 0 && routinePrior('help', 12) > 0)
console.log(`\n${pass}/${pass+fail} passed`)
