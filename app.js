'use strict'
// UI: renders the card skeletons once per structural change, then repaints values in place every second.
const {
  BUSINESS_TYPES, NIGHTCLUB_GOODS, getType, isFull, isEmpty, formatDuration, xToLevel, initialState, activeMs,
  paramsFor, advanceInstance, levelsFor, projectFor, toggleSession, addInstance, removeInstance, setLevels, sold,
  resupplied, nudge, setTier, setMultiplier, setGlobalMultiplier, setOverrides, setNightclub, boostAvailable,
  lastDailyReset, startBoost, cancelBoost, setSoundOn, setNotified, parseState,
} = Core

const KEY = 'gta-business-watcher:v1'
const $ = (s, el = document) => el.querySelector(s)
const grid = $('#grid')

let state = parseState(localStorage.getItem(KEY) || '') || initialState()
let now = Date.now()
const open = new Set() // cards with their settings panel expanded
const fired = new Set() // full/empty alerts already shown in this page load

// ---- alerts ----
let audio = null
function primeAudio() {
  audio ??= new AudioContext()
  if (audio.state === 'suspended') audio.resume()
}
function beep() {
  if (!audio) return
  const t = audio.currentTime
  for (let i = 0; i < 2; i++) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'square'
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, t + i * 0.25)
    gain.gain.exponentialRampToValueAtTime(0.15, t + i * 0.25 + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.25 + 0.2)
    osc.connect(gain).connect(audio.destination)
    osc.start(t + i * 0.25)
    osc.stop(t + i * 0.25 + 0.22)
  }
}
const canNotify = typeof Notification !== 'undefined'
function notify(title, body) {
  if (canNotify && Notification.permission === 'granted') new Notification(title, { body })
}

/** Notify once per full/empty condition; clear the flag when the condition ends. */
function checkAlerts() {
  for (const inst of state.instances) {
    const type = getType(inst.typeId)
    const l = levelsFor(state, inst, now)
    const cond = { full: isFull(l), empty: isEmpty(l, paramsFor(state, inst)) }
    for (const kind of ['full', 'empty']) {
      const key = `${inst.id}:${kind}`
      if (!cond[kind]) fired.delete(key)
      else if (!inst.notified[kind] && !fired.has(key)) {
        fired.add(key)
        notify(
          kind === 'full' ? `${type.name}: product full` : `${type.name}: supplies empty`,
          kind === 'full' ? 'Storage is full — time to sell.' : 'Production has stopped — resupply.',
        )
        if (state.soundOn) beep()
      }
    }
    if (cond.full !== inst.notified.full || cond.empty !== inst.notified.empty) state = setNotified(state, inst.id, cond)
  }
}

// ---- state changes ----
/** Apply a pure transition. `structural` rebuilds the card skeletons; otherwise values are repainted in place. */
function commit(f, structural = false) {
  primeAudio()
  state = f(state, Date.now())
  structural ? render() : update()
}

// ---- skeletons ----
const SEGS = '<div class="seg"><div class="fill"></div></div>'.repeat(5)
const tierOf = (inst) => {
  const t = getType(inst.typeId)
  return t.tiers.find((x) => x.id === inst.tierId) ?? t.tiers[0]
}
const barRow = (label, kind, wide) =>
  `<div class="row"><span class="lbl${wide ? ' wide' : ''}">${label}</span>
    <div class="segbar ${kind}" data-bar="${kind}" role="slider" tabindex="0" aria-label="${label}" aria-valuemin="0" aria-valuemax="100">${SEGS}</div>
    <span class="val" data-k="${kind}val"></span></div>`
const nudges = (bar) =>
  `<button data-act="nudge" data-bar="${bar}" data-n="-1">−1</button><button data-act="nudge" data-bar="${bar}" data-n="1">+1</button>`

function ovField(label, key, inst, builtIn) {
  const v = inst.overrides[key]
  return `<label class="field"><span>${label}</span><input type="number" min="0" step="any" data-f="ov" data-key="${key}" value="${v ?? ''}" placeholder="${builtIn}"></label>`
}

function settingsHTML(inst, type) {
  const tier = tierOf(inst)
  const p = paramsFor(state, inst)
  const tiers = type.tiers
    .map((t) => `<option value="${t.id}"${t.id === tier.id ? ' selected' : ''}>${t.label}${t.derived ? ' ~' : ''}</option>`)
    .join('')
  return `<div class="settings">
    <label class="field"><span>Upgrades</span><select data-f="tier">${tiers}</select></label>
    <label class="field"><span>Boost ×</span><input type="number" min="0" step="0.25" data-f="mult" value="${inst.multiplier}"></label>
    ${ovField('Min / unit', 'minutesPerUnit', inst, tier.minutesPerUnit)}
    ${ovField('Capacity', 'capacity', inst, type.capacity)}
    ${ovField('Units / bar', 'unitsPerBar', inst, tier.unitsPerBar)}
    <p class="hint">Effective: ${p.minutesPerUnit} min/unit × speed ${p.speed} (global ×${state.globalMultiplier}).${
      tier.derived ? ' “~” = derived estimate, not confirmed by a source.' : ''
    } Blank override = built-in value.</p>
    <button class="danger" data-act="remove">Remove business</button></div>`
}

function boostHTML(type) {
  return `<div class="boost"><span class="lbl">BOOST</span>
    <strong data-k="bon" hidden></strong>
    <button class="primary" data-act="bstart" data-k="bstart" title="Press when you use the table of chemicals in the lab">Start daily boost (×${type.dailyBoost.coefficient})</button>
    <span class="eta" data-k="binfo"></span>
    <button data-act="bcancel" data-k="bcancel" hidden>Cancel</button></div>`
}

function cardHTML(inst) {
  const type = getType(inst.typeId)
  return `<section class="card" data-id="${inst.id}">
    <header><h2>${type.name}</h2><button class="ghost" data-act="toggle">${open.has(inst.id) ? 'Close' : 'Settings'}</button></header>
    <div class="banner" data-k="bfull" hidden>PRODUCT FULL — go sell it</div>
    <div class="banner" data-k="bempty" hidden>SUPPLIES EMPTY — resupply</div>
    ${barRow('PRODUCT', 'product')}
    <div class="buttons">${nudges('product')}<button class="primary" data-act="sold">Sold (reset product)</button><span class="eta" data-k="full"></span></div>
    ${barRow('SUPPLIES', 'supply')}
    <div class="buttons">${nudges('supply')}<button class="primary" data-act="resupplied">Resupplied (fill)</button><span class="eta" data-k="empty"></span></div>
    ${type.dailyBoost ? boostHTML(type) : ''}
    ${open.has(inst.id) ? settingsHTML(inst, type) : ''}
  </section>`
}

function nightclubHTML() {
  const nc = state.nightclub
  const goods = state.instances.filter((i) => getType(i.typeId).group === 'nightclub')
  const missing = NIGHTCLUB_GOODS.filter((t) => !goods.some((g) => g.typeId === t.id))
  const floors = [1, 2, 3, 4, 5].map((n) => `<option${n === nc.floors ? ' selected' : ''}>${n}</option>`).join('')
  const add = missing.length
    ? `<label class="field"><span>Add goods</span><select data-f="addgoods"><option value="">Choose…</option>${missing
        .map((t) => `<option value="${t.id}">${t.name}</option>`)
        .join('')}</select></label>`
    : ''
  const rows = goods
    .map((g) => {
      const name = getType(g.typeId).name
      return `<div class="goods" data-id="${g.id}">
        <div class="banner" data-k="bfull" hidden>${name.toUpperCase()} FULL — go sell it</div>
        ${barRow(name, 'product', true)}
        <div class="buttons">${nudges('product')}<button class="primary" data-act="sold">Sold</button>
          <button class="ghost" data-act="remove">Remove</button><span class="eta" data-k="full"></span></div></div>`
    })
    .join('')
  return `<section class="card wide" id="nc"><header><h2>Nightclub Warehouse</h2></header>
    <div class="settings inline">
      <label class="field"><span>Floors</span><select data-f="floors">${floors}</select></label>
      <label class="check"><input type="checkbox" data-f="equip"${nc.equipment ? ' checked' : ''}> Equipment upgrade (2× speed)</label>
      <label class="field"><span>Boost ×</span><input type="number" min="0" step="0.25" data-f="ncmult" value="${nc.multiplier}"></label>
      ${add}
    </div>
    ${rows || '<p class="hint">Add the goods types you have technicians for.</p>'}</section>`
}

// ---- painting ----
const text = (el, k, v) => {
  const n = $(`[data-k="${k}"]`, el)
  if (n && n.textContent !== v) n.textContent = v
}
const show = (el, k, on) => {
  const n = $(`[data-k="${k}"]`, el)
  if (n) n.hidden = !on
}
function paintBar(el, kind, value) {
  const bar = $(`.segbar.${kind}`, el)
  if (!bar) return
  bar.setAttribute('aria-valuenow', Math.round(value * 100))
  bar.querySelectorAll('.fill').forEach((f, i) => (f.style.width = `${Math.min(1, Math.max(0, value * 5 - i)) * 100}%`))
}
const eta = (ms) => (ms === null ? '—' : ms === 0 ? 'now' : formatDuration(ms) + (state.session.runningSince === null ? ' (paused)' : ''))

function paint(el) {
  const inst = state.instances.find((i) => i.id === el.dataset.id)
  if (!inst) return
  const type = getType(inst.typeId)
  const p = paramsFor(state, inst)
  const l = levelsFor(state, inst, now)
  const proj = projectFor(state, inst, now)
  const full = isFull(l)
  const empty = isEmpty(l, p)
  el.classList.toggle('alert', full || empty)
  paintBar(el, 'product', l.product)
  text(el, 'productval', `${Math.round(l.product * p.capacity)}/${p.capacity}`)
  show(el, 'bfull', full)
  text(el, 'full', `full in ${eta(proj.fullInMs)}`)
  if (!type.hasSupplies) return
  show(el, 'bempty', empty)
  paintBar(el, 'supply', l.supply)
  text(el, 'supplyval', `${Math.round(l.supply * 100)}%`)
  text(el, 'empty', `empty in ${eta(proj.emptyInMs)}`)
  if (type.dailyBoost) {
    const b = advanceInstance(state, inst, now).boost
    const avail = boostAvailable(inst, now)
    show(el, 'bon', !!b)
    show(el, 'bcancel', !!b)
    show(el, 'bstart', !b)
    $('[data-k="bstart"]', el).disabled = !avail
    text(el, 'bon', b ? `×${b.coef} active` : '')
    text(
      el,
      'binfo',
      b
        ? `${Math.ceil(b.unitsLeft)} units left · ends in ${formatDuration(b.endsAtWall - now)} (real time)`
        : avail
          ? `lasts ${type.dailyBoost.units} units or ${type.dailyBoost.hours} h`
          : `used today · available after ${new Date(lastDailyReset(now) + 86_400_000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (06:00 GMT)`,
    )
  }
}

/** Repaint values and check alerts. Cheap enough to run every second and on every drag move. */
function update() {
  now = Date.now()
  checkAlerts()
  grid.querySelectorAll('[data-id]').forEach(paint)
  const nc = $('#nc')
  if (nc) nc.classList.toggle('alert', !!$('.goods.alert', nc))
  const running = state.session.runningSince !== null
  $('#session').textContent = running ? '● In session — click to pause' : '○ Out of session — click to start'
  $('#session').classList.toggle('on', running)
  $('#clock').textContent = `session time: ${formatDuration(activeMs(state.session, now))}`
  const alerts = state.instances.filter((i) => {
    const l = levelsFor(state, i, now)
    return isFull(l) || isEmpty(l, paramsFor(state, i))
  }).length
  document.title = `${alerts ? `(${alerts}) ` : ''}GTA Business Watcher`
  localStorage.setItem(KEY, JSON.stringify(state))
}

function render() {
  const standard = state.instances.filter((i) => getType(i.typeId).group === 'standard')
  grid.innerHTML = standard.map(cardHTML).join('') + nightclubHTML()
  $('#empty').hidden = standard.length > 0
  $('#gmult').value = state.globalMultiplier
  $('#sound').checked = state.soundOn
  const notif = $('#notif')
  notif.hidden = !canNotify || Notification.permission === 'granted'
  notif.textContent = canNotify && Notification.permission === 'denied' ? 'Notifications blocked in browser' : 'Enable desktop notifications'
  update()
}

// ---- events ----
const idOf = (el) => el.closest('[data-id]')?.dataset.id

grid.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  const id = idOf(b)
  const act = {
    toggle: () => (open.has(id) ? open.delete(id) : open.add(id), render()),
    sold: () => commit((s, n) => sold(s, id, n)),
    resupplied: () => commit((s, n) => resupplied(s, id, n)),
    nudge: () => commit((s, n) => nudge(s, id, b.dataset.bar, Number(b.dataset.n), n)),
    bstart: () => commit((s, n) => startBoost(s, id, n)),
    bcancel: () => commit((s, n) => cancelBoost(s, id, n)),
    remove: () => commit((s) => removeInstance(s, id), true),
  }[b.dataset.act]
  act()
})

grid.addEventListener('change', (e) => {
  const f = e.target.dataset.f
  const id = idOf(e.target)
  const num = parseFloat(e.target.value) || 0
  const run = {
    tier: () => commit((s, n) => setTier(s, id, e.target.value, n), true),
    mult: () => commit((s, n) => setMultiplier(s, id, num, n), true),
    ov: () => {
      const o = {}
      e.target.closest('.settings').querySelectorAll('[data-f="ov"]').forEach((i) => {
        const v = parseFloat(i.value)
        if (v > 0) o[i.dataset.key] = v
      })
      commit((s, n) => setOverrides(s, id, o, n), true)
    },
    floors: () => commit((s, n) => setNightclub(s, { floors: Number(e.target.value) }, n), true),
    equip: () => commit((s, n) => setNightclub(s, { equipment: e.target.checked }, n), true),
    ncmult: () => commit((s, n) => setNightclub(s, { multiplier: num }, n), true),
    addgoods: () => e.target.value && commit((s, n) => addInstance(s, e.target.value, crypto.randomUUID(), n), true),
  }[f]
  if (run) run()
})

// Drag a bar to any level between 0% and 100%.
let dragging = null
const fromPointer = (e) => {
  const r = dragging.getBoundingClientRect()
  const level = xToLevel(e.clientX - r.left, r.width)
  const id = idOf(dragging)
  commit((s, n) => setLevels(s, id, { [dragging.dataset.bar]: level }, n))
}
grid.addEventListener('pointerdown', (e) => {
  dragging = e.target.closest('.segbar')
  if (!dragging) return
  dragging.setPointerCapture(e.pointerId)
  fromPointer(e)
})
grid.addEventListener('pointermove', (e) => dragging && fromPointer(e))
grid.addEventListener('pointerup', () => (dragging = null))
grid.addEventListener('pointercancel', () => (dragging = null))
grid.addEventListener('keydown', (e) => {
  const bar = e.target.closest('.segbar')
  const step = { ArrowRight: 0.05, ArrowLeft: -0.05 }[e.key]
  if (!bar || !step) return
  const id = idOf(bar)
  const cur = levelsFor(state, state.instances.find((i) => i.id === id), Date.now())[bar.dataset.bar]
  commit((s, n) => setLevels(s, id, { [bar.dataset.bar]: cur + step }, n))
})

// Theme is a per-device preference, so it is kept out of the exported data. THEME_KEY/applyTheme come from index.html.
$('#theme').value = localStorage.getItem(THEME_KEY) || 'auto'
$('#theme').onchange = (e) => {
  localStorage.setItem(THEME_KEY, e.target.value)
  applyTheme(e.target.value)
}
schemeQuery.addEventListener('change', () => applyTheme($('#theme').value))

$('#session').onclick = () => commit((s, n) => toggleSession(s, n))
$('#gmult').onchange = (e) => commit((s, n) => setGlobalMultiplier(s, parseFloat(e.target.value) || 0, n), true)
$('#sound').onchange = (e) => commit((s) => setSoundOn(s, e.target.checked))
$('#notif').onclick = () => Notification.requestPermission().then(render)
$('#add').innerHTML = '<option value="">Choose…</option>' + BUSINESS_TYPES.map((t) => `<option value="${t.id}">${t.name}</option>`).join('')
$('#add').onchange = (e) => {
  if (e.target.value) commit((s, n) => addInstance(s, e.target.value, crypto.randomUUID(), n), true)
  e.target.value = ''
}
$('#export').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }))
  a.download = 'gta-business-watcher.json'
  a.click()
  URL.revokeObjectURL(a.href)
}
$('#import').onchange = async (e) => {
  const parsed = parseState(await e.target.files[0].text())
  if (!parsed) return alert('That file is not a valid export.')
  state = parsed
  render()
}

setInterval(update, 1000)
render()
