const { describe, it, expect } = require('./expect.js')
const { xToLevel, BUSINESS_TYPES, NIGHTCLUB_GOODS, ALL_TYPES, getType, clamp01, isFull, isEmpty, advance, project, formatDuration, advanceBoosted, projectBoosted, initialState, activeMs, paramsFor, advanceInstance, levelsFor, projectFor, settle, toggleSession, addInstance, removeInstance, setLevels, sold, resupplied, nudge, setTier, setMultiplier, setGlobalMultiplier, setOverrides, setNightclub, lastDailyReset, boostAvailable, startBoost, cancelBoost, setSoundOn, setNotified, parseState } = require('../core.js')


describe('xToLevel', () => {
  // width 120, gap 4 -> segment width 20.8
  it('maps edges and clamps', () => {
    expect(xToLevel(-5, 120)).toBe(0)
    expect(xToLevel(500, 120)).toBe(1)
  })
  it('maps the middle of a segment continuously', () => {
    expect(xToLevel(10.4, 120)).toBeCloseTo(0.1, 6) // half of first segment
    expect(xToLevel(24.8 + 10.4, 120)).toBeCloseTo(0.3, 6) // half of second segment
  })
  it('snaps gaps to the segment boundary', () => {
    expect(xToLevel(22.8, 120)).toBeCloseTo(0.2, 6)
  })
})
