'use strict'
// Pure logic: data, simulation, state transitions. A classic script in the browser, require()d by the tests.
const Core = (() => {
/**
 * Built-in production data.
 *
 * Source: gta.wiki (Disruption Logistics, The Open Road, Acid Product,
 * Nightclubs/Warehouse Management), cross-checked with gtaboss.gg and
 * gamers.wiki; researched 2026-12-10. Figures marked `derived` are arithmetic
 * from sourced numbers, not stated by any source — they are editable in the UI.
 *
 * Production only advances while the owner is in a GTA Online session.
 */

const NO_EQ = 'none'
const EQ = 'equipment'
const BOTH = 'both'

/** MC business: none / Equipment / Equipment + Staff. barsBoth = units per full bar with Equipment. */
function mc(
  id,
  name,
  unit,
  capacity,
  minutes,
  unitsPerBarEquipped,
) {
  return {
    id,
    name,
    group: 'standard',
    unit,
    capacity,
    hasSupplies: true,
    tiers: [
      { id: NO_EQ, label: 'No upgrades', minutesPerUnit: minutes[0], unitsPerBar: unitsPerBarEquipped / 2, derived: true },
      { id: EQ, label: 'Equipment', minutesPerUnit: minutes[1], unitsPerBar: unitsPerBarEquipped, derived: true },
      { id: BOTH, label: 'Equipment + Staff', minutesPerUnit: minutes[2], unitsPerBar: unitsPerBarEquipped },
    ],
  }
}

const BUSINESS_TYPES = [
  {
    id: 'bunker',
    name: 'Bunker',
    group: 'standard',
    unit: 'units',
    capacity: 100,
    hasSupplies: true,
    tiers: [
      { id: NO_EQ, label: 'No upgrades', minutesPerUnit: 10, unitsPerBar: 10 },
      { id: 'staff', label: 'Staff', minutesPerUnit: 8.5, unitsPerBar: 10 },
      { id: EQ, label: 'Equipment', minutesPerUnit: 8.5, unitsPerBar: 20 },
      { id: BOTH, label: 'Equipment + Staff', minutesPerUnit: 7, unitsPerBar: 20 },
    ],
  },
  mc('coke', 'Coke Lockup', 'stacks', 10, [50, 40, 30], 4),
  mc('math', 'Math Lab', 'bins', 20, [30, 24, 18], 8),
  mc('cash', 'Cash Factory', 'stacks', 40, [12, 10, 8], 20),
  mc('grass', 'Grass Farm', 'bundles', 80, [6, 5, 4], 50),
  mc('document', 'Document Office', 'boxes', 60, [5, 4, 3], 50),
  {
    id: 'acid',
    name: 'Acid Lab',
    group: 'standard',
    unit: 'units',
    capacity: 160,
    hasSupplies: true,
    // Table of chemicals in the lab: 135 s -> 67.5 s (no Equipment), 90 s -> 45 s (Equipment);
    // once per real-time day (resets 06:00 GMT); ends after 80 units or 24 real-time hours.
    dailyBoost: { coefficient: 2, units: 80, hours: 24 },
    tiers: [
      // 135 s per unit, 2 supply per unit, 100 supply per full bar -> 50 units per bar.
      { id: NO_EQ, label: 'No upgrades', minutesPerUnit: 2.25, unitsPerBar: 50 },
      // 90 s per unit; supply use with Equipment is unconfirmed (1 per unit -> 100 units per bar).
      { id: EQ, label: 'Equipment', minutesPerUnit: 1.5, unitsPerBar: 100, derived: true },
    ],
  },
]

/** Nightclub warehouse goods. Capacity is per floor; no supplies. Equipment doubles the rate. */
function club(id, name, perFloor, minNone) {
  return {
    id: `nc-${id}`,
    name,
    group: 'nightclub',
    unit: 'crates',
    capacity: perFloor,
    hasSupplies: false,
    tiers: [
      { id: NO_EQ, label: 'No Equipment', minutesPerUnit: minNone, unitsPerBar: 1 },
      { id: EQ, label: 'Equipment', minutesPerUnit: minNone / 2, unitsPerBar: 1 },
    ],
  }
}

const NIGHTCLUB_GOODS = [
  club('cargo', 'Cargo and Shipments', 10, 140),
  club('sporting', 'Sporting Goods', 20, 80),
  club('coke', 'South American Imports', 2, 240),
  club('math', 'Pharmaceutical Research', 4, 120),
  club('grass', 'Organic Produce', 16, 40),
  club('document', 'Printing and Copying', 12, 30),
  club('cash', 'Cash Creation', 8, 60),
]

const ALL_TYPES = [...BUSINESS_TYPES, ...NIGHTCLUB_GOODS]

function getType(id) {
  const t = ALL_TYPES.find((x) => x.id === id)
  if (!t) throw new Error(`Unknown business type: ${id}`)
  return t
}

const EPS = 1e-9
const MIN_MS = 60_000

const clamp01 = (x) => Math.min(1, Math.max(0, x))

function snap(x) {
  if (x <= EPS) return 0
  if (x >= 1 - EPS) return 1
  return x
}

/** Units produced per millisecond. */
function unitsPerMs(p) {
  return p.speed / (p.minutesPerUnit * MIN_MS)
}

function isFull(l) {
  return l.product >= 1 - EPS
}

function isEmpty(l, p) {
  return p.unitsPerBar !== null && l.supply <= EPS
}

/** Advance levels by `elapsedMs` of active time. Production halts when storage is full or supplies are empty. */
function advance(l, p, elapsedMs) {
  const product = clamp01(l.product)
  const supply = clamp01(l.supply)
  if (elapsedMs <= 0 || p.speed <= 0) return { product, supply }
  const upms = unitsPerMs(p)
  const productRate = upms / p.capacity
  const supplyRate = p.unitsPerBar === null ? 0 : upms / p.unitsPerBar
  let runMs = Math.min(elapsedMs, (1 - product) / productRate)
  if (supplyRate > 0) runMs = Math.min(runMs, supply / supplyRate)
  runMs = Math.max(0, runMs)
  return {
    product: snap(product + productRate * runMs),
    supply: snap(supply - supplyRate * runMs),
  }
}

function project(l, p) {
  const upms = unitsPerMs(p)
  if (upms <= 0) return { fullInMs: isFull(l) ? 0 : null, emptyInMs: isEmpty(l, p) ? 0 : null }
  const fullMs = isFull(l) ? 0 : (1 - l.product) / (upms / p.capacity)
  const emptyMs =
    p.unitsPerBar === null ? Infinity : isEmpty(l, p) ? 0 : l.supply / (upms / p.unitsPerBar)
  if (fullMs === 0 && emptyMs === 0) return { fullInMs: 0, emptyInMs: 0 }
  // Production stops at whichever comes first; the other event never happens without user action.
  if (fullMs <= emptyMs) return { fullInMs: fullMs, emptyInMs: emptyMs === fullMs ? emptyMs : null }
  return { fullInMs: null, emptyInMs: emptyMs }
}

function formatDuration(ms) {
  const totalMin = Math.max(0, Math.round(ms / MIN_MS))
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return `${m}m`
  return `${h}h ${String(m).padStart(2, '0')}m`
}

/**
 * Like `advance`, but the first part of the interval runs at `coef` x speed, until the boost's
 * real-time window or unit allowance runs out. Returns how many boost units remain.
 */
function advanceBoosted(
  l,
  p,
  elapsedMs,
  b,
) {
  const start = { product: clamp01(l.product), supply: clamp01(l.supply) }
  if (elapsedMs <= 0 || p.speed <= 0) return { levels: start, unitsLeft: b.unitsLeft }
  const bp = { ...p, speed: p.speed * b.coef }
  const boostedMs = Math.max(0, Math.min(elapsedMs, b.wallRemainingMs, b.unitsLeft / unitsPerMs(bp)))
  const l1 = advance(start, bp, boostedMs)
  const produced = (l1.product - start.product) * p.capacity
  return {
    levels: advance(l1, p, elapsedMs - boostedMs),
    unitsLeft: Math.max(0, b.unitsLeft - produced),
  }
}

/** `project`, with a boost that is active from now. */
function projectBoosted(l, p, b) {
  const bp = { ...p, speed: p.speed * b.coef }
  const boostedMs = Math.max(0, Math.min(b.wallRemainingMs, b.unitsLeft / unitsPerMs(bp)))
  const pb = project(l, bp)
  const events = [pb.fullInMs, pb.emptyInMs].filter((x) => x !== null)
  if (events.length > 0 && events.every((x) => x <= boostedMs)) return pb
  const l1 = advance(l, bp, boostedMs)
  const pn = project(l1, p)
  const shift = (x) => (x === null ? null : x + boostedMs)
  return { fullInMs: shift(pn.fullInMs), emptyInMs: shift(pn.emptyInMs) }
}

function initialState() {
  return {
    version: 1,
    session: { accMs: 0, runningSince: null },
    globalMultiplier: 1,
    soundOn: true,
    nightclub: { floors: 5, equipment: false, multiplier: 1 },
    instances: [],
  }
}

function activeMs(s, now) {
  return s.accMs + (s.runningSince === null ? 0 : Math.max(0, now - s.runningSince))
}

function tierFor(state, inst) {
  const type = getType(inst.typeId)
  const id = type.group === 'nightclub' ? (state.nightclub.equipment ? 'equipment' : 'none') : inst.tierId
  return type.tiers.find((t) => t.id === id) ?? type.tiers[0]
}

function paramsFor(state, inst) {
  const type = getType(inst.typeId)
  const tier = tierFor(state, inst)
  const nc = type.group === 'nightclub'
  const capacity = nc ? type.capacity * state.nightclub.floors : (inst.overrides.capacity ?? type.capacity)
  const own = nc ? state.nightclub.multiplier : inst.multiplier
  return {
    capacity,
    minutesPerUnit: inst.overrides.minutesPerUnit ?? tier.minutesPerUnit,
    unitsPerBar: type.hasSupplies ? (inst.overrides.unitsPerBar ?? tier.unitsPerBar) : null,
    speed: state.globalMultiplier * own,
  }
}

/** The instance advanced to `now`: levels brought up to date and any finished boost cleared. */
function advanceInstance(state, inst, now) {
  const at = activeMs(state.session, now)
  const elapsed = at - inst.atMs
  const p = paramsFor(state, inst)
  const from = { product: inst.product, supply: inst.supply }
  if (!inst.boost) {
    const l = advance(from, p, elapsed)
    return { ...inst, product: l.product, supply: l.supply, atMs: at }
  }
  // Intervals are contiguous in real time because toggling the session settles first.
  const window = {
    coef: inst.boost.coef,
    wallRemainingMs: inst.boost.endsAtWall - (now - Math.max(0, elapsed)),
    unitsLeft: inst.boost.unitsLeft,
  }
  const r = advanceBoosted(from, p, elapsed, window)
  const boost = r.unitsLeft > 1e-6 && inst.boost.endsAtWall > now ? { ...inst.boost, unitsLeft: r.unitsLeft } : undefined
  return { ...inst, product: r.levels.product, supply: r.levels.supply, atMs: at, boost }
}

function levelsFor(state, inst, now) {
  const i = advanceInstance(state, inst, now)
  return { product: i.product, supply: i.supply }
}

/** Time until full / empty (active ms), accounting for an active boost. */
function projectFor(state, inst, now) {
  const cur = advanceInstance(state, inst, now)
  const l = { product: cur.product, supply: cur.supply }
  const p = paramsFor(state, cur)
  if (!cur.boost) return project(l, p)
  return projectBoosted(l, p, {
    coef: cur.boost.coef,
    wallRemainingMs: cur.boost.endsAtWall - now,
    unitsLeft: cur.boost.unitsLeft,
  })
}

/** Bring every instance's stored levels up to `now`, so settings can change without rewriting history. */
function settle(state, now) {
  return { ...state, instances: state.instances.map((i) => advanceInstance(state, i, now)) }
}

function mapInstance(state, id, f) {
  return { ...state, instances: state.instances.map((i) => (i.id === id ? f(i) : i)) }
}

function toggleSession(prev, now) {
  // Settle first so every rebase interval is a single contiguous stretch of real time.
  const state = settle(prev, now)
  const { accMs, runningSince } = state.session
  return {
    ...state,
    session:
      runningSince === null
        ? { accMs, runningSince: now }
        : { accMs: accMs + Math.max(0, now - runningSince), runningSince: null },
  }
}

function addInstance(state, typeId, id, now) {
  const type = getType(typeId)
  if (type.group === 'nightclub' && state.instances.some((i) => i.typeId === typeId)) return state
  const s = settle(state, now)
  const inst = {
    id,
    typeId,
    tierId: type.tiers[0].id,
    multiplier: 1,
    product: 0,
    supply: type.hasSupplies ? 1 : 0,
    atMs: activeMs(s.session, now),
    overrides: {},
    notified: { full: false, empty: false },
  }
  return { ...s, instances: [...s.instances, inst] }
}

function removeInstance(state, id) {
  return { ...state, instances: state.instances.filter((i) => i.id !== id) }
}

function setLevels(
  state,
  id,
  patch,
  now,
) {
  const s = settle(state, now)
  return mapInstance(s, id, (i) => ({
    ...i,
    product: patch.product === undefined ? i.product : clamp01(patch.product),
    supply: patch.supply === undefined ? i.supply : clamp01(patch.supply),
  }))
}

const sold = (s, id, now) => setLevels(s, id, { product: 0 }, now)
const resupplied = (s, id, now) => setLevels(s, id, { supply: 1 }, now)

function nudge(
  state,
  id,
  bar,
  segments,
  now,
) {
  const s = settle(state, now)
  const inst = s.instances.find((i) => i.id === id)
  if (!inst) return s
  return setLevels(s, id, { [bar]: inst[bar] + segments * 0.2 }, now)
}

function setTier(state, id, tierId, now) {
  const s = settle(state, now)
  return mapInstance(s, id, (i) => ({ ...i, tierId }))
}

function setMultiplier(state, id, multiplier, now) {
  const s = settle(state, now)
  return mapInstance(s, id, (i) => ({ ...i, multiplier: Math.max(0, multiplier) }))
}

function setGlobalMultiplier(state, multiplier, now) {
  return { ...settle(state, now), globalMultiplier: Math.max(0, multiplier) }
}

/** Changing capacity keeps the number of units constant, not the fraction. */
function keepUnits(before, after) {
  return {
    ...after,
    instances: after.instances.map((a) => {
      const b = before.instances.find((i) => i.id === a.id)
      if (!b) return a
      const oldCap = paramsFor(before, b).capacity
      const newCap = paramsFor(after, a).capacity
      if (oldCap === newCap) return a
      return { ...a, product: clamp01((a.product * oldCap) / newCap) }
    }),
  }
}

function setOverrides(state, id, overrides, now) {
  const s = settle(state, now)
  const next = mapInstance(s, id, (i) => ({ ...i, overrides }))
  return keepUnits(s, next)
}

function setNightclub(state, patch, now) {
  const s = settle(state, now)
  const nightclub = { ...s.nightclub, ...patch }
  nightclub.floors = Math.min(5, Math.max(1, Math.round(nightclub.floors)))
  nightclub.multiplier = Math.max(0, nightclub.multiplier)
  return keepUnits(s, { ...s, nightclub })
}

const DAY_RESET_HOUR_UTC = 6

/** Most recent 06:00 GMT at or before `now`. */
function lastDailyReset(now) {
  const d = new Date(now)
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), DAY_RESET_HOUR_UTC)
  if (t > now) t -= 86_400_000
  return t
}

function boostAvailable(inst, now) {
  return inst.lastBoostAt === undefined || inst.lastBoostAt < lastDailyReset(now)
}

function startBoost(state, id, now) {
  const s = settle(state, now)
  return mapInstance(s, id, (i) => {
    const b = getType(i.typeId).dailyBoost
    if (!b) return i
    return {
      ...i,
      boost: { coef: b.coefficient, endsAtWall: now + b.hours * 3_600_000, unitsLeft: b.units },
      lastBoostAt: now,
    }
  })
}

function cancelBoost(state, id, now) {
  const s = settle(state, now)
  return mapInstance(s, id, (i) => ({ ...i, boost: undefined }))
}

function setSoundOn(state, soundOn) {
  return { ...state, soundOn }
}

function setNotified(
  state,
  id,
  notified,
) {
  return mapInstance(state, id, (i) => ({ ...i, notified }))
}

/** Parse and sanity-check persisted/imported JSON. Returns null if unusable. */
function parseState(raw) {
  try {
    const d = JSON.parse(raw)
    if (!d || d.version !== 1 || !Array.isArray(d.instances)) return null
    const base = initialState()
    const instances = []
    for (const i of d.instances) {
      let type
      try {
        type = getType(i.typeId)
      } catch {
        continue
      }
      instances.push({
        id: String(i.id),
        typeId: type.id,
        tierId: type.tiers.some((t) => t.id === i.tierId) ? i.tierId : type.tiers[0].id,
        multiplier: Number.isFinite(i.multiplier) ? Math.max(0, i.multiplier) : 1,
        product: clamp01(Number(i.product) || 0),
        supply: clamp01(Number(i.supply) || 0),
        atMs: Number(i.atMs) || 0,
        overrides: {
          minutesPerUnit: positive(i.overrides?.minutesPerUnit),
          capacity: positive(i.overrides?.capacity),
          unitsPerBar: positive(i.overrides?.unitsPerBar),
        },
        notified: { full: !!i.notified?.full, empty: !!i.notified?.empty },
        boost:
          type.dailyBoost && i.boost && Number.isFinite(i.boost.endsAtWall) && Number.isFinite(i.boost.unitsLeft)
            ? {
                coef: type.dailyBoost.coefficient,
                endsAtWall: i.boost.endsAtWall,
                unitsLeft: Math.max(0, i.boost.unitsLeft),
              }
            : undefined,
        lastBoostAt: Number.isFinite(i.lastBoostAt) ? i.lastBoostAt : undefined,
      })
    }
    return {
      ...base,
      session: {
        accMs: Math.max(0, Number(d.session?.accMs) || 0),
        runningSince: Number.isFinite(d.session?.runningSince) ? d.session.runningSince : null,
      },
      globalMultiplier: Number.isFinite(d.globalMultiplier) ? Math.max(0, d.globalMultiplier) : 1,
      soundOn: d.soundOn !== false,
      nightclub: {
        floors: Math.min(5, Math.max(1, Math.round(Number(d.nightclub?.floors) || 5))),
        equipment: !!d.nightclub?.equipment,
        multiplier: Number.isFinite(d.nightclub?.multiplier) ? Math.max(0, d.nightclub.multiplier) : 1,
      },
      instances,
    }
  } catch {
    return null
  }
}

function positive(x) {
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : undefined
}

const SEGMENTS = 5
const BAR_GAP = 4

/** Map a pointer x offset on a segmented bar to a 0..1 level, honouring the gaps between segments. */
function xToLevel(x, width) {
  const seg = (width - BAR_GAP * (SEGMENTS - 1)) / SEGMENTS
  if (x <= 0) return 0
  if (x >= width) return 1
  for (let i = 0; i < SEGMENTS; i++) {
    const start = i * (seg + BAR_GAP)
    if (x < start + seg) return (i + Math.max(0, (x - start) / seg)) / SEGMENTS
    if (x < start + seg + BAR_GAP) return (i + 1) / SEGMENTS
  }
  return 1
}

return { xToLevel, BUSINESS_TYPES, NIGHTCLUB_GOODS, ALL_TYPES, getType, clamp01, isFull, isEmpty, advance, project, formatDuration, advanceBoosted, projectBoosted, initialState, activeMs, paramsFor, advanceInstance, levelsFor, projectFor, settle, toggleSession, addInstance, removeInstance, setLevels, sold, resupplied, nudge, setTier, setMultiplier, setGlobalMultiplier, setOverrides, setNightclub, lastDailyReset, boostAvailable, startBoost, cancelBoost, setSoundOn, setNotified, parseState }
})()
if (typeof module !== 'undefined') module.exports = Core
