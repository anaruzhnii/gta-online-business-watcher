const { describe, it, expect } = require('./expect.js')
const { xToLevel, BUSINESS_TYPES, NIGHTCLUB_GOODS, ALL_TYPES, getType, clamp01, isFull, isEmpty, advance, project, formatDuration, advanceBoosted, projectBoosted, initialState, activeMs, paramsFor, advanceInstance, levelsFor, projectFor, settle, toggleSession, addInstance, removeInstance, setLevels, sold, resupplied, nudge, setTier, setMultiplier, setGlobalMultiplier, setOverrides, setNightclub, lastDailyReset, boostAvailable, startBoost, cancelBoost, setSoundOn, setNotified, parseState } = require('../core.js')


const H = 3_600_000
// Bunker, both upgrades: 7 min/unit, 100 capacity, 20 units per bar.
const bunker = { capacity: 100, minutesPerUnit: 7, unitsPerBar: 20, speed: 1 }
const club = { capacity: 50, minutesPerUnit: 70, unitsPerBar: null, speed: 1 }

describe('advance', () => {
  it('drains a full supply bar in units-per-bar x minutes-per-unit (2h20m for a fully upgraded bunker)', () => {
    const l = advance({ product: 0, supply: 1 }, bunker, 140 * 60_000)
    expect(l.supply).toBe(0)
    expect(l.product).toBeCloseTo(0.2, 9)
  })

  it('stops producing once supplies are empty', () => {
    const l = advance({ product: 0, supply: 1 }, bunker, 10 * H)
    expect(l.product).toBeCloseTo(0.2, 9)
    expect(l.supply).toBe(0)
  })

  it('fills 100 units in 11h40m with enough supplies (but 5 bars needed)', () => {
    // supply of 1 bar is only 20 units; use a hypothetical params with plentiful supply
    const big = { ...bunker, unitsPerBar: 100 }
    const l = advance({ product: 0, supply: 1 }, big, (700 + 1) * 60_000)
    expect(l.product).toBe(1)
    expect(l.supply).toBeCloseTo(0, 6)
  })

  it('stops draining supplies when product is full', () => {
    const l = advance({ product: 0.9, supply: 1 }, bunker, 100 * H)
    expect(l.product).toBe(1)
    expect(l.supply).toBeCloseTo(1 - 10 / 20, 9)
  })

  it('does nothing for zero elapsed time or zero speed', () => {
    expect(advance({ product: 0.3, supply: 0.4 }, bunker, 0)).toEqual({ product: 0.3, supply: 0.4 })
    expect(advance({ product: 0.3, supply: 0.4 }, { ...bunker, speed: 0 }, H)).toEqual({ product: 0.3, supply: 0.4 })
  })

  it('applies the speed multiplier to both production and supply use', () => {
    const base = advance({ product: 0, supply: 1 }, bunker, 70 * 60_000)
    const boosted = advance({ product: 0, supply: 1 }, { ...bunker, speed: 2 }, 35 * 60_000)
    expect(boosted.product).toBeCloseTo(base.product, 9)
    expect(boosted.supply).toBeCloseTo(base.supply, 9)
  })

  it('ignores supplies for businesses without them', () => {
    const l = advance({ product: 0, supply: 0 }, club, 70 * 60_000 * 10)
    expect(l.product).toBeCloseTo(0.2, 9)
  })

  it('clamps out-of-range input', () => {
    expect(advance({ product: 2, supply: -1 }, bunker, H)).toEqual({ product: 1, supply: 0 })
  })
})

describe('project', () => {
  it('reports time to empty when supplies run out before storage fills', () => {
    const p = project({ product: 0, supply: 1 }, bunker)
    expect(p.emptyInMs).toBeCloseTo(140 * 60_000, 3)
    expect(p.fullInMs).toBeNull()
  })

  it('reports time to full when storage fills first', () => {
    const p = project({ product: 0.9, supply: 1 }, bunker)
    expect(p.fullInMs).toBeCloseTo(70 * 60_000, 3)
    expect(p.emptyInMs).toBeNull()
  })

  it('reports full time for businesses with no supplies', () => {
    const p = project({ product: 0, supply: 0 }, club)
    expect(p.fullInMs).toBeCloseTo(50 * 70 * 60_000, 3)
    expect(p.emptyInMs).toBeNull()
  })

  it('reports 0 for already-full / already-empty', () => {
    expect(project({ product: 1, supply: 1 }, bunker).fullInMs).toBe(0)
    expect(project({ product: 0.5, supply: 0 }, bunker).emptyInMs).toBe(0)
  })

  it('a boost shortens the projection', () => {
    const a = project({ product: 0, supply: 1 }, bunker).emptyInMs
    const b = project({ product: 0, supply: 1 }, { ...bunker, speed: 2 }).emptyInMs
    expect(b).toBeCloseTo(a / 2, 3)
  })
})

describe('status + format', () => {
  it('detects full and empty', () => {
    expect(isFull({ product: 1, supply: 0.5 })).toBe(true)
    expect(isEmpty({ product: 0, supply: 0 }, bunker)).toBe(true)
    expect(isEmpty({ product: 0, supply: 0 }, club)).toBe(false)
  })
  it('formats durations', () => {
    expect(formatDuration(140 * 60_000)).toBe('2h 20m')
    expect(formatDuration(5 * 60_000)).toBe('5m')
  })
})
