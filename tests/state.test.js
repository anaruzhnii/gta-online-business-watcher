const { describe, it, expect } = require('./expect.js')
const { xToLevel, BUSINESS_TYPES, NIGHTCLUB_GOODS, ALL_TYPES, getType, clamp01, isFull, isEmpty, advance, project, formatDuration, advanceBoosted, projectBoosted, initialState, activeMs, paramsFor, advanceInstance, levelsFor, projectFor, settle, toggleSession, addInstance, removeInstance, setLevels, sold, resupplied, nudge, setTier, setMultiplier, setGlobalMultiplier, setOverrides, setNightclub, lastDailyReset, boostAvailable, startBoost, cancelBoost, setSoundOn, setNotified, parseState } = require('../core.js')


const T0 = 1_000_000
const MIN = 60_000

function withBunker() {
  let s = initialState()
  s = addInstance(s, 'bunker', 'b1', T0)
  s = setTier(s, 'b1', 'both', T0) // 7 min/unit, 20 units/bar
  return s
}
const bunker = (s) => s.instances.find((i) => i.id === 'b1')

describe('session clock', () => {
  it('accumulates only while running', () => {
    let s = initialState()
    s = toggleSession(s, T0)
    s = toggleSession(s, T0 + 10 * MIN)
    expect(activeMs(s.session, T0 + 99 * MIN)).toBe(10 * MIN)
    s = toggleSession(s, T0 + 100 * MIN)
    expect(activeMs(s.session, T0 + 105 * MIN)).toBe(15 * MIN)
  })

  it('does not produce while out of session', () => {
    const s = withBunker()
    expect(levelsFor(s, bunker(s), T0 + 500 * MIN)).toEqual({ product: 0, supply: 1 })
  })

  it('produces while in session', () => {
    const s = toggleSession(withBunker(), T0)
    const l = levelsFor(s, bunker(s), T0 + 140 * MIN)
    expect(l.supply).toBe(0)
    expect(l.product).toBeCloseTo(0.2, 9)
  })
})

describe('actions', () => {
  it('sold resets product and keeps accrued supply use', () => {
    let s = toggleSession(withBunker(), T0)
    s = sold(s, 'b1', T0 + 70 * MIN)
    expect(bunker(s).product).toBe(0)
    expect(bunker(s).supply).toBeCloseTo(0.5, 9)
  })

  it('resupplied fills supplies without losing product', () => {
    let s = toggleSession(withBunker(), T0)
    s = resupplied(s, 'b1', T0 + 70 * MIN)
    expect(bunker(s).supply).toBe(1)
    expect(bunker(s).product).toBeCloseTo(0.1, 9)
  })

  it('setLevels accepts any 0..1 value; nudge moves by one segment', () => {
    let s = setLevels(withBunker(), 'b1', { product: 0.37, supply: 0.5 }, T0)
    expect(bunker(s).product).toBe(0.37)
    s = nudge(s, 'b1', 'supply', 1, T0)
    expect(bunker(s).supply).toBeCloseTo(0.7, 9)
    s = nudge(s, 'b1', 'supply', 9, T0)
    expect(bunker(s).supply).toBe(1)
  })
})

describe('boosts', () => {
  it('per-business and global multipliers stack', () => {
    let s = withBunker()
    s = setMultiplier(s, 'b1', 2, T0)
    s = setGlobalMultiplier(s, 1.5, T0)
    expect(paramsFor(s, bunker(s)).speed).toBe(3)
  })

  it('changing a boost mid-session does not rewrite earlier production', () => {
    let s = toggleSession(withBunker(), T0)
    s = setMultiplier(s, 'b1', 2, T0 + 70 * MIN) // 10 units made at x1
    const l = levelsFor(s, bunker(s), T0 + 105 * MIN) // 35 more minutes at x2 = 10 units
    expect(l.product).toBeCloseTo(0.2, 9)
  })
})

describe('nightclub', () => {
  it('capacity scales with floors and equipment doubles speed, preserving units on change', () => {
    let s = initialState()
    s = addInstance(s, 'nc-cargo', 'c1', T0) // 10/floor, 140 min/crate, 5 floors
    s = setLevels(s, 'c1', { product: 0.5 }, T0) // 25 crates
    s = setNightclub(s, { floors: 2 }, T0) // capacity 20 -> units preserved but capped
    const c = s.instances[0]
    expect(c.product).toBe(1)
    s = setNightclub(s, { floors: 5, equipment: true }, T0)
    expect(paramsFor(s, s.instances[0]).minutesPerUnit).toBe(70)
  })

  it('only allows one instance per goods type and has no supplies', () => {
    let s = addInstance(initialState(), 'nc-cash', 'x', T0)
    s = addInstance(s, 'nc-cash', 'y', T0)
    expect(s.instances).toHaveLength(1)
    expect(paramsFor(s, s.instances[0]).unitsPerBar).toBeNull()
  })
})

describe('persistence', () => {
  it('round-trips and rejects junk', () => {
    const s = toggleSession(withBunker(), T0)
    expect(parseState(JSON.stringify(s))).toEqual(s)
    expect(parseState('not json')).toBeNull()
    expect(parseState('{"version":2}')).toBeNull()
  })
})

describe('acid lab daily boost', () => {
  const H = 60 * MIN
  // Standard lab: 135 s/unit = 2.25 min; plentiful supplies so only the boost matters.
  function acid() {
    let s = addInstance(initialState(), 'acid', 'a1', T0)
    s = setOverrides(s, 'a1', { unitsPerBar: 100_000 }, T0)
    return s
  }
  const lvl = (s, t) => levelsFor(s, s.instances[0], t)

  it('doubles speed for the first 80 units, then returns to normal: 160 units in 4.5h not 6h', () => {
    let s = toggleSession(acid(), T0)
    s = startBoost(s, 'a1', T0)
    expect(lvl(s, T0 + 90 * MIN).product).toBeCloseTo(0.5, 6) // 80 units at 67.5 s = 1.5h
    expect(lvl(s, T0 + 270 * MIN).product).toBe(1) // + 80 units at 135 s = 3h
    expect(lvl(s, T0 + 269 * MIN).product).toBeLessThan(1)
    // without boost 6h
    const plain = toggleSession(acid(), T0)
    expect(lvl(plain, T0 + 270 * MIN).product).toBeLessThan(1)
  })

  it('projects time to full including the boost', () => {
    let s = toggleSession(acid(), T0)
    s = startBoost(s, 'a1', T0)
    expect(projectFor(s, s.instances[0], T0).fullInMs).toBeCloseTo(270 * MIN, 0)
    expect(projectFor(s, s.instances[0], T0 + 90 * MIN).fullInMs).toBeCloseTo(180 * MIN, 0)
  })

  it('with Equipment: 3h to fill 160 units', () => {
    let s = setTier(acid(), 'a1', 'equipment', T0)
    s = toggleSession(s, T0)
    s = startBoost(s, 'a1', T0)
    expect(lvl(s, T0 + 180 * MIN).product).toBe(1)
    expect(lvl(s, T0 + 179 * MIN).product).toBeLessThan(1)
  })

  it('expires after 24 real hours even when most of that time was out of session', () => {
    let s = toggleSession(acid(), T0)
    s = startBoost(s, 'a1', T0)
    s = toggleSession(s, T0 + 30 * MIN) // 30 min boosted = 13.3 units
    // out of session for 24h, then back
    s = toggleSession(s, T0 + 30 * MIN + 24 * H)
    expect(s.instances[0].boost).toBeUndefined()
    const base = lvl(s, T0 + 30 * MIN + 24 * H).product
    // 30 minutes of normal speed now = 13.33 units, no longer doubled
    expect(lvl(s, T0 + 30 * MIN + 24 * H + 30 * MIN).product - base).toBeCloseTo(30 / 2.25 / 160, 6)
  })

  it('boost applies on top of other multipliers and can be cancelled', () => {
    let s = setMultiplier(acid(), 'a1', 1.5, T0)
    s = toggleSession(s, T0)
    s = startBoost(s, 'a1', T0)
    expect(lvl(s, T0 + 30 * MIN).product).toBeCloseTo((30 / 2.25) * 3 / 160, 6)
    s = cancelBoost(s, 'a1', T0 + 30 * MIN)
    expect(s.instances[0].boost).toBeUndefined()
  })

  it('is available once per day, resetting at 06:00 GMT', () => {
    const noon = Date.UTC(2026, 11, 10, 12)
    expect(lastDailyReset(noon)).toBe(Date.UTC(2026, 11, 10, 6))
    expect(lastDailyReset(Date.UTC(2026, 11, 10, 5))).toBe(Date.UTC(2026, 11, 9, 6))
    let s = addInstance(initialState(), 'acid', 'a1', noon)
    expect(boostAvailable(s.instances[0], noon)).toBe(true)
    s = startBoost(s, 'a1', noon)
    expect(boostAvailable(s.instances[0], noon + H)).toBe(false)
    expect(boostAvailable(s.instances[0], Date.UTC(2026, 11, 11, 6, 1))).toBe(true)
  })

  it('persists the boost', () => {
    let s = toggleSession(acid(), T0)
    s = startBoost(s, 'a1', T0)
    expect(parseState(JSON.stringify(s)) .instances[0].boost).toEqual(s.instances[0].boost)
  })

  it('other businesses have no boost', () => {
    const s = startBoost(withBunker(), 'b1', T0)
    expect(s.instances[0].boost).toBeUndefined()
  })
})
