'use strict';
const C = window.Core;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

/* ---------------- storage ---------------- */
const lang = navigator.language || 'en';
const guessCurrency = () => (/-(US|CA|AU|NZ)$/.test(lang) ? '$' : /-GB$/.test(lang) ? '£' : '€');
/* All GitHub Pages sites of one account share this storage, hence the specific name */
const KEY = 'trip-planner';
function load() {
  const text = localStorage.getItem(KEY);
  if (!text) return C.normalize({ currency: guessCurrency() });
  try { return C.normalize(JSON.parse(text)); } catch (e) {
    localStorage.setItem(KEY + '-broken', text); /* set aside, so the next save doesn't overwrite it */
    return C.normalize({ currency: guessCurrency() });
  }
}
let state = load();
let undo = null;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Could not save. Is the phone out of storage?'); }
}
/* Every change goes through here, so undo always restores the state right before the latest one */
function change(fn, message) {
  const before = message ? JSON.stringify(state) : null;
  fn();
  undo = before; save(); render();
  if (message) toast(message, true); else hideToast();
}

/* ---------------- formatting ---------------- */
const today = () => C.localToday();
const fmtD = (d, o) => new Intl.DateTimeFormat(lang, { timeZone: 'UTC', ...o }).format(new Date(d + 'T00:00:00Z'));
const dShort = d => fmtD(d, { day: 'numeric', month: 'short' });
const dDay = d => fmtD(d, { weekday: 'short', day: 'numeric', month: 'short' });
const dLong = d => fmtD(d, { weekday: 'long', day: 'numeric', month: 'long' });
const dFull = d => fmtD(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const dRange = (a, b) => (a === b ? dShort(a) : dShort(a) + ' to ' + dShort(b));
const cash = n => { const v = n.toLocaleString(lang, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return state.currency.length > 1 ? v + ' ' + state.currency : state.currency + v; };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const weekStart = (() => { try { const l = new Intl.Locale(lang); return ((l.getWeekInfo ? l.getWeekInfo() : l.weekInfo).firstDay) % 7; } catch (e) { return 1; } })();

const P = {
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  bag: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M9 12v4M15 12v4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', list: '<path d="M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  dots: '<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="3.4"/>', pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
  road: '<circle cx="6" cy="19" r="2.500"/><circle cx="18" cy="5" r="2.500"/><path d="M8.500 19H15a3.500 3.500 0 0 0 0-7H9a3.500 3.500 0 0 1 0-7h6.500"/>',
  out: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  share: '<path d="M12 15V4M8 7.500L12 4l4 3.500M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  down: '<path d="M12 4v11M8 11.500l4 3.500 4-3.500M5 19h14"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
};
const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

/* ---------------- routing ---------------- */
let here = location.hash || '#/';
const route = () => {
  const [, page = '', id = '', tab = '', date = ''] = here.split('/');
  const trip = page === 'trip' && state.trips.find(t => t.id === id);
  return trip ? { page, trip, tab: tab || 'plan', date } : { page: ['trips', 'todos'].includes(page) ? page : '' };
};
let home = '#/';
const go = h => { here = h; history.replaceState(history.state, '', h); render(); };
const tripUrl = (t, tab = 'plan', date) => `#/trip/${t.id}/${tab}${date ? '/' + date : ''}`;
/* One step back: closes the top sheet, or goes up a level */
function goBack() {
  if ($('#ask').open) return $('#ask').close();
  if ($('#sheet').open) return closeSheet();
  const r = route();
  if (r.page === 'trip') go(r.tab === 'plan' ? home : tripUrl(r.trip));
  else if (r.page) go('#/');
  else if (pick) { pick = null; render(); }
}

/* The phone's back button. The browser history always holds as many entries as there are steps back,
   so each press takes one step and a press on the first screen leaves the app. */
function depth() {
  const r = route();
  return $('#ask').open + $('#sheet').open + (r.page === 'trip' ? 1 + (r.tab !== 'plan') + (home !== '#/') : r.page ? 1 : 0) + (pick ? 1 : 0);
}
let pushed = (history.state && history.state.depth) || 0, unwinding = false, queued = false;
function sync() {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    if (unwinding) return;
    const d = depth();
    if (pushed > d) { unwinding = true; history.go(d - pushed); }
    while (pushed < d) history.pushState({ depth: ++pushed }, '', here);
  });
}
window.addEventListener('popstate', ev => {
  pushed = (ev.state && ev.state.depth) || 0;
  history.replaceState(ev.state, '', here);
  if (unwinding) unwinding = false;
  else while (depth() > pushed) { const d = depth(); goBack(); if (depth() >= d) break; }
  sync();
});

/* ---------------- views ---------------- */
let month = today().slice(0, 7), pick = null, lastView = '';

function render() {
  const r = route();
  if (r.page !== 'trip') home = here;
  sync();
  const strip = $('.days'), sx = strip ? strip.scrollLeft : 0;
  const view = r.page + (r.trip ? r.trip.id + r.tab : '');
  $('#app').innerHTML = r.page === 'trip' ? tripView(r)
    : (r.page === 'trips' ? tripsView() : r.page === 'todos' ? todosView() : calView()) + tabs(r.page);
  if (view !== lastView) window.scrollTo(0, 0);
  const cur = $('.days [aria-current]');
  if (cur) {
    const s = $('.days'), mid = cur.offsetLeft - s.offsetLeft - s.clientWidth / 2 + cur.offsetWidth / 2;
    if (view === lastView) { s.scrollLeft = sx; s.scrollTo({ left: mid, behavior: 'smooth' }); } else s.scrollLeft = mid;
  }
  lastView = view;
  const day = $('[data-map]');
  if (day) DayMap.show(r.trip, day.dataset.map);
}
const tabs = p => `<nav class="tabs">${[['', 'cal', 'Calendar'], ['trips', 'bag', 'Trips'], ['todos', 'list', 'To-dos']]
  .map(([k, i, l]) => `<a href="#/${k}" ${p === k ? 'aria-current="page"' : ''}>${ic(i)}${l}</a>`).join('')}</nav>`;

function countdown(t) {
  const n = C.diffDays(today(), t.start);
  if (n > 0) return `<strong>${n}</strong>${n === 1 ? 'day' : 'days'} to go`;
  if (t.end >= today()) return `<strong>${1 - n}</strong>of ${plural(C.diffDays(t.start, t.end) + 1, 'day')}`;
  return `<strong>${C.diffDays(t.start, t.end) + 1}</strong>${t.start === t.end ? 'day' : 'days'}`;
}
const sign = (t, tag = 'a') => `<${tag} class="sign c-${t.color}" ${tag === 'a' ? `href="${landing(t)}"` : ''}><div><div class="to">
  <b>${esc(t.name)}</b>${t.place && t.place !== t.name ? esc(t.place) + '<br>' : ''}${dRange(t.start, t.end)}</div><div class="km">${countdown(t)}</div></div></${tag}>`;
const landing = t => tripUrl(t, 'plan', today() >= t.start && today() <= t.end ? today() : t.start);
const byStart = a => a.slice().sort((x, y) => x.start.localeCompare(y.start));
const tripsOn = d => byStart(state.trips.filter(t => t.start <= d && d <= t.end));

function calView() {
  const next = byStart(state.trips.filter(t => t.end >= today()))[0];
  const inMonth = byStart(state.trips.filter(t => t.start.slice(0, 7) <= month && t.end.slice(0, 7) >= month && t !== next));
  const weeks = C.monthGrid(month, weekStart);
  const urgent = openTodos().filter(isUrgent);
  const cell = d => {
    const on = tripsOn(d), t = on[0], sel = pick && d >= pick.a && d <= (pick.b || pick.a);
    const cls = ['day', !d.startsWith(month) && 'out', t && 'trip c-' + t.color, t && t.start === d && 'first', t && t.end === d && 'last',
      d === today() && 'today', sel && 'sel'].filter(Boolean).join(' ');
    return `<button class="${cls}" data-act="day" data-d="${d}" aria-label="${esc(dLong(d) + (on.length ? ', ' + on.map(x => x.name).join(', ') : ''))}">
      <span>${+d.slice(8)}</span>${on[1] ? `<i class="c-${on[1].color}" style="--c2:var(--c)"></i>` : ''}</button>`;
  };
  const picker = pick ? `<div class="pick"><p>${pick.b ? `<b>${dRange(pick.a, pick.b)}</b><br><span class="muted small">${plural(C.diffDays(pick.a, pick.b) + 1, 'day')}</span>`
      : `<b>From ${dShort(pick.a)}</b><br><span class="muted small">Now tap the last day</span>`}</p>
      <button class="btn" data-act="unpick">Clear</button>${pick.b ? '<button class="btn main" data-act="plan-pick">Plan this trip</button>' : ''}</div>`
    : `<p class="muted small" style="padding:12px 4px 0">Tap your first day off, then your last, to plan a trip.</p>`;
  return `<header class="top"><h1>Trip Planner</h1><button class="icon" data-act="settings" aria-label="Settings">${ic('gear')}</button></header><main>
    ${next ? sign(next) : ''}
    ${urgent.length ? `<div class="section" style="margin-top:20px"><h2>Due this week</h2></div><ul class="rows">${urgent.map(x => todoRow(x.trip, x, true)).join('')}</ul>` : ''}
    <section class="cal" data-swipe><header><button class="icon" data-act="month" data-n="-1" data-prev aria-label="Previous month">${ic('left')}</button>
      <h2>${fmtD(month + '-01', { month: 'long', year: 'numeric' })}</h2>
      <button class="icon" data-act="month" data-n="1" data-next aria-label="Next month">${ic('right')}</button></header>
      <div class="grid">${weeks[0].map(d => `<div class="wd">${fmtD(d, { weekday: 'short' })}</div>`).join('')}${weeks.flat().map(cell).join('')}</div></section>
    ${picker}
    ${inMonth.length ? `<div class="section"><h2>Also this month</h2></div>${inMonth.map(t => sign(t)).join('')}` : ''}</main>`;
}

function tripsView() {
  const all = byStart(state.trips), up = all.filter(t => t.end >= today()), past = all.filter(t => t.end < today()).reverse();
  return `<header class="top"><h1>Trips</h1><button class="btn main" data-act="new-trip" style="margin-right:8px">${ic('plus')}New trip</button></header><main>
    ${up.map(t => sign(t)).join('') || '<div class="empty"><b>No trips coming up</b>Add one here, or tap its days in the calendar.</div>'}
    ${past.length ? `<div class="section"><h2>Past trips</h2></div>${past.map(t => sign(t)).join('')}` : ''}</main>`;
}

function todoRow(t, x, showTrip) {
  const late = !x.done && x.due && x.due < today(), soon = !x.done && x.due && C.diffDays(today(), x.due) <= 7;
  const meta = [showTrip && t.name, x.from && dRange(x.from, x.to), x.cost != null && cash(x.cost), x.ref && 'Ref ' + x.ref].filter(Boolean).map(esc).join(' • ');
  const due = !x.done && x.due ? (late || soon ? `<span class="tag ${late ? 'late' : ''}">${late ? 'Was due' : 'Due'} ${dShort(x.due)}</span>` : `<span class="muted small">Due ${dShort(x.due)}</span>`) : '';
  return `<li class="row ${x.done ? 'done' : ''}"><button class="check" role="checkbox" aria-checked="${x.done}" aria-label="${esc(x.title)}" data-act="tick" data-t="${t.id}" data-id="${x.id}"><i>${ic('check')}</i></button>
    <button class="body" data-act="edit-todo" data-t="${t.id}" data-id="${x.id}"><b>${esc(x.title)}</b>${meta ? `<span class="muted small">${meta}</span>` : ''}${due ? (meta ? '<br>' : '') + due : ''}</button>
    ${x.link ? `<a class="icon" href="${esc(x.link)}" target="_blank" rel="noopener" aria-label="Open link">${ic('out')}</a>` : ''}</li>`;
}
const openTodos = () => C.sortTodos(state.trips.filter(t => t.end >= today()).flatMap(t => t.todos.filter(x => !x.done).map(x => ({ ...x, trip: t }))));
const isUrgent = x => !!x.due && C.diffDays(today(), x.due) <= 7;
function todosView() {
  const rows = openTodos(), soon = rows.filter(isUrgent), rest = rows.filter(x => !soon.includes(x));
  const ul = l => `<ul class="rows">${l.map(x => todoRow(x.trip, x, true)).join('')}</ul>`;
  return `<header class="top" style="min-height:72px"><h1>To-dos</h1></header><main>
    ${!rows.length ? '<div class="empty"><b>Nothing left to book</b>To-dos from all your upcoming trips show up here.</div>' : ''}
    ${soon.length ? `<h2 style="margin-bottom:10px">Due this week</h2>${ul(soon)}` : ''}
    ${rest.length ? `${soon.length ? '<div class="section"><h2>Later</h2></div>' : ''}${ul(rest)}` : ''}</main>`;
}

function tripView({ trip: t, tab, date }) {
  const openN = t.todos.filter(x => !x.done).length;
  const segs = [['plan', 'Plan'], ['todos', 'To-dos' + (openN ? ' ' + openN : '')], ['packing', 'Packing'], ['budget', 'Budget']];
  const body = { todos: tripTodos, packing: packingView, budget: budgetView }[tab] || planView;
  return `<header class="top" style="padding-left:4px"><button class="icon" data-act="back" aria-label="Back">${ic('left')}</button><span style="flex:1"></span>
    <button class="icon" data-act="share-trip" aria-label="Share trip">${ic('share')}</button><button class="icon" data-act="edit-trip" aria-label="Edit trip">${ic('edit')}</button></header>
    <main class="c-${t.color}">${sign(t, 'div')}<nav class="seg">${segs.map(([k, l]) => `<a href="${tripUrl(t, k)}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>${body(t, date)}</main>`;
}

function planView(t, date) {
  const days = C.range(t.start, t.end);
  const lost = C.outside(t);
  const d = days.includes(date) || lost.some(i => i.date === date) ? date : (days.includes(today()) ? today() : t.start);
  const items = C.dayItems(t, d);
  const stay = t.todos.find(x => C.coversNight(x, d)), out = t.todos.filter(x => x.kind === 'stay' && x.from < d && x.to === d);
  const todos = C.sortTodos(t.todos.filter(x => x.kind !== 'stay' && C.touchesDay(x, d)));
  const dr = C.dayRouteUrl(t, d), i = days.indexOf(d);
  const where = C.dayPins(t, d), no = x => (DayMap.key() && where.numbers[x.id]) || '';
  const lostDays = [...new Set(lost.map(x => x.date))].sort();
  const strip = [...days, ...lostDays].sort();
  return `<nav class="days" aria-label="Days">${strip.map(x => `<a href="${tripUrl(t, 'plan', x)}" class="${t.items.some(y => y.date === x) ? 'has' : ''}" ${x === d ? 'aria-current="date"' : ''} aria-label="${esc(dLong(x))}">
      ${fmtD(x, { weekday: 'short' })}<b>${+x.slice(8)}</b>${fmtD(x, { month: 'short' })}<u></u></a>`).join('')}</nav>
    <div data-map="${d}">${DayMap.html(where)}</div>
    <section data-swipe>
    ${i > 0 ? `<a hidden data-prev href="${tripUrl(t, 'plan', days[i - 1])}"></a>` : ''}${i >= 0 && i < days.length - 1 ? `<a hidden data-next href="${tripUrl(t, 'plan', days[i + 1])}"></a>` : ''}
    <div class="section" style="margin:14px 0 4px"><h2>${i < 0 ? '' : `Day ${i + 1}: `}${dLong(d)}</h2></div>
    ${i < 0 ? '<p class="small muted">This day is outside the trip dates. Move these plans, or change the trip dates.</p>' : ''}
    ${items.length || out.length || stay ? `<div class="road">${out.map(x => stop('', 'route', 'edit-todo', x, 'Check out: ' + x.title, '', '', no(x))).join('')}${items.map(x => itemCard(t, x, no(x))).join('')}
      ${stay ? stop('Night', '', 'edit-todo', stay, stay.title, [stay.place, stay.done ? 'Booked' : 'Not booked yet', stay.ref && 'Ref ' + stay.ref].filter(Boolean).join(' • '),
        lnk(C.searchUrl(stay.place || stay.title + (t.place ? ', ' + t.place : '')), 'pin', 'Find on map') + (stay.link ? lnk(stay.link, 'out', 'Booking') : ''), no(stay)) : ''}</div>`
    : '<div class="empty"><b>Nothing planned yet</b>Add an activity or a drive for this day.</div>'}
    ${dr ? `<div>${lnk(dr, 'road', 'Drive to all places in order')}</div>` : ''}
    ${!stay && i >= 0 && d < t.end ? `<button class="warn" data-act="add-stay" data-d="${d}"><span>No place to stay this night</span><u>Add</u></button>` : ''}
    <div class="add"><button class="btn" data-act="add-item" data-type="activity" data-d="${d}">${ic('plus')}Activity</button><button class="btn" data-act="add-item" data-type="route" data-d="${d}">${ic('road')}Route</button>
      <button class="btn" data-act="add-todo" data-d="${d}">${ic('check')}To-do</button></div>
    ${todos.length ? `<div class="section"><h2>To-dos for this day</h2></div><ul class="rows">${todos.map(x => todoRow(t, x)).join('')}</ul>` : ''}
    <label class="f" style="margin-top:22px"><span>Notes for this day</span><textarea data-note="${d}" data-t="${t.id}" placeholder="Opening hours, ideas, rainy-day plan">${esc(t.dayNotes[d] || '')}</textarea></label></section>`;
}
const lnk = (u, i, l) => `<a class="link" href="${esc(u)}" target="_blank" rel="noopener">${ic(i)}${l}</a>`;
const stop = (time, cls, act, x, title, sub, links, n = '') => `<div class="stop ${cls}"><span class="t">${time}</span><span class="dot${n && ' n'}">${n}</span><div class="card">
  <button data-act="${act}" data-id="${x.id}"><b>${esc(title)}</b>${sub ? `<span class="muted small">${esc(sub)}</span>` : ''}</button>${links ? `<div class="acts">${links}</div>` : ''}</div></div>`;
function itemCard(t, x, n) {
  const map = C.mapUrl(x), web = C.webUrl(x), linked = t.todos.find(y => y.itemId === x.id);
  const stops = x.stops.map((s, i) => s || (i ? '' : 'Current location')).filter(Boolean);
  const sub = [x.type === 'route' ? stops.join(' → ') : x.place, linked && (linked.done ? 'Tickets booked' : 'Tickets not booked yet'),
    x.cost != null && cash(x.cost), x.notes].filter(Boolean).join(' • ');
  return stop(x.time, x.type, 'edit-item', x, x.title, sub, (map ? lnk(map, x.type === 'route' ? 'road' : 'pin', x.type === 'route' ? 'Open in Google Maps' : 'Map') : '') + (web ? lnk(web, 'out', 'Website') : ''), n);
}

function tripTodos(t) {
  const gaps = C.openNights(t), rows = C.sortTodos(t.todos);
  return `${gaps.map(g => `<button class="warn" data-act="add-stay" data-d="${g.from}" data-to="${g.to}"><span>No place to stay ${dRange(g.from, g.to)}<br><span class="small">${plural(C.diffDays(g.from, g.to), 'night')}</span></span><u>Add</u></button>`).join('')}
    <div class="section" style="margin-top:16px"><h2>To-dos</h2><button class="btn" data-act="add-todo">${ic('plus')}Add</button></div>
    ${rows.length ? `<ul class="rows">${rows.map(x => todoRow(t, x)).join('')}</ul>` : '<div class="empty"><b>No to-dos yet</b>Hotels, tickets, car hire: anything to arrange before you go.</div>'}`;
}

const STARTER = ['Passport or ID', 'Wallet and cards', 'Phone charger', 'Travel adapter', 'Toothbrush and toiletries', 'Medication', 'Underwear and socks',
  'Tops', 'Trousers or shorts', 'Sleepwear', 'Jacket', 'Comfortable shoes', 'Sunglasses and sunscreen', 'Driving licence', 'Water bottle'];
function packingView(t) {
  const left = t.packing.filter(p => !p.done).length;
  return `<form class="inline" data-form="pack"><input name="text" placeholder="Add something to pack" aria-label="Add something to pack" autocomplete="off" enterkeyhint="done"><button class="btn main" aria-label="Add">${ic('plus')}</button></form>
    ${t.packing.length ? `<p class="muted small" style="margin-bottom:8px">${left ? left + ' of ' + t.packing.length + ' left to pack' : 'All packed'}</p><ul class="rows">${t.packing.map(p => `<li class="row ${p.done ? 'done' : ''}">
      <button class="check" role="checkbox" aria-checked="${p.done}" aria-label="${esc(p.text)}" data-act="pack-tick" data-id="${p.id}"><i>${ic('check')}</i></button><button class="body" data-act="pack-tick" data-id="${p.id}" tabindex="-1"><b>${esc(p.text)}</b></button>
      <button class="icon muted" data-act="pack-del" data-id="${p.id}" aria-label="Remove ${esc(p.text)}">${ic('x')}</button></li>`).join('')}</ul>`
    : `<div class="empty"><b>Nothing on the list</b>Type items above, or begin with the basics.<br><br><button class="btn" data-act="pack-starter">Add ${STARTER.length} basics</button></div>`}`;
}

function budgetView(t) {
  const b = C.budget(t), over = t.budget != null && b.total > t.budget;
  return `<div style="margin:20px 0"><p class="muted">Planned so far</p><p class="big">${cash(b.total)}</p>
    ${t.budget != null ? `<div class="bar ${over ? 'over' : ''}"><i style="width:${t.budget ? Math.min(100, b.total / t.budget * 100) : (b.total ? 100 : 0)}%"></i></div><p>${over ? `<b>${cash(b.total - t.budget)} over</b> your ${cash(t.budget)} budget` : `${cash(t.budget - b.total)} left of ${cash(t.budget)}`}</p>`
      : '<button class="link" data-act="edit-trip">Set a budget</button>'}</div>
    <div class="rows">${Object.entries(b.cat).map(([k, v]) => `<div class="money"><span>${k}</span><b>${cash(v)}</b></div>`).join('')}<div class="money"><span>Booked (finished to-dos)</span><b>${cash(b.booked)}</b></div></div>
    <p class="muted small" style="margin-top:12px">Adds up the costs you enter on activities, routes and to-dos.</p>`;
}

/* ---------------- sheets ---------------- */
let sheet = null; /* {submit, clean} */
const f = (label, input) => `<label class="f"><span>${label}</span>${input}</label>`;
const inp = (name, v, attrs = '') => `<input name="${name}" value="${esc(v)}" autocomplete="off" ${attrs}>`;
const moneyInp = (n, v) => inp(n, v == null ? '' : String(v), 'inputmode="decimal" placeholder="0"');
const notes = v => f('Notes', `<textarea name="notes">${esc(v)}</textarea>`);
const opts = (name, list, v, cls = '') => `<fieldset class="opts ${cls}">${list.map(([k, l, c]) => `<label class="${c || ''}"><input type="radio" name="${name}" value="${k}" ${k === v ? 'checked' : ''} aria-label="${esc(l || k)}"><span>${cls ? '' : l}</span></label>`).join('')}</fieldset>`;
const formData = () => Object.fromEntries(new FormData($('#sheet form')));

function openSheet(title, body, submit, { del, button = 'Save', ready } = {}) {
  const el = $('#sheet');
  el.innerHTML = `<form novalidate><div class="sheet-head"><h2 id="sheet-title">${title}</h2><button type="button" class="icon" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <div class="fields">${body}</div>${submit ? `<div class="sheet-foot">${del ? `<button type="button" class="btn danger" data-act="sheet-del">${ic('bin')}Delete</button>` : ''}<button class="btn main">${button}</button></div>` : ''}</form>`;
  sheet = { submit, del };
  if (!el.open) el.showModal();
  sync();
  if (ready) ready($('form', el));
  sheet.clean = submit ? JSON.stringify([...new FormData($('form', el))]) : null;
  /* Focusing a field would pop the keyboard over the form */
  document.activeElement.blur();
}
function closeSheet(force) {
  const el = $('#sheet');
  if (!force && sheet && sheet.clean && JSON.stringify([...new FormData($('form', el))]) !== sheet.clean)
    return ask('Discard your changes?', 'What you typed here has not been saved.', 'Discard', () => closeSheet(true));
  sheet = null; el.close(); sync();
}
function ask(title, text, button, yes) {
  const el = $('#ask');
  el.innerHTML = `<div class="sheet-head" style="padding-top:18px"><h2 id="ask-title">${title}</h2></div><p style="padding:0 16px 16px">${text}</p>
    <div class="sheet-foot"><button class="btn" data-act="ask-no">Cancel</button><button class="btn main" data-act="ask-yes">${button}</button></div>`;
  ask.yes = yes; el.showModal(); sync();
}
/* Shows the browser's own hint next to the field */
function bad(name, msg) {
  const el = $(`#sheet [name="${name}"]`);
  el.setCustomValidity(msg); el.reportValidity();
  el.addEventListener('input', () => el.setCustomValidity(''), { once: true });
  return false;
}
const linkOk = (v, name) => !v.trim() || !!C.safeUrl(v) || bad(name, 'This does not look like a web link');

function tripSheet(t, start, end) {
  const isNew = !t;
  t = t || { name: '', place: '', start: start || '', end: end || '', color: C.COLORS[state.trips.length % C.COLORS.length], budget: null };
  openSheet(isNew ? 'New trip' : 'Edit trip', `
    ${f('Trip name', inp('name', t.name, 'placeholder="Norway road trip" enterkeyhint="next"'))}${f('Where to', inp('place', t.place, 'placeholder="City, region or country"'))}
    <div class="two">${f('First day', inp('start', t.start, 'type="date"'))}${f('Last day', inp('end', t.end, 'type="date"'))}</div>
    ${isNew ? '' : '<label class="tick" id="shift" hidden><input type="checkbox" name="shift" checked>Move all plans along with the new first day</label>'}
    <div class="f"><span>Colour</span>${opts('color', C.COLORS.map(c => [c, c, 'c-' + c]), t.color, 'colors')}</div>
    ${f('Budget (' + esc(state.currency) + ')', moneyInp('budget', t.budget))}`, d => {
    if (!d.name.trim() && !d.place.trim()) return bad('name', 'Give your trip a name');
    if (!C.isDate(d.start)) return bad('start', 'Pick the first day');
    if (!C.isDate(d.end)) return bad('end', 'Pick the last day');
    if (d.end < d.start) return bad('end', 'The last day is before the first day');
    if (C.diffDays(d.start, d.end) >= C.MAX_DAYS) return bad('end', 'A trip can be up to a year long');
    const vals = { name: d.name.trim() || d.place.trim(), place: d.place.trim(), start: d.start, end: d.end, color: d.color, budget: C.parseMoney(d.budget) };
    if (isNew) { const n = C.newTrip(vals); change(() => { state.trips.push(n); pick = null; }); go(tripUrl(n)); }
    else {
      change(() => { if (d.shift) C.shiftPlans(t, C.diffDays(t.start, d.start)); Object.assign(t, vals); });
      const lost = C.outside(t).length;
      if (lost) toast(plural(lost, 'plan') + ' now outside the trip dates');
    }
  }, { button: isNew ? 'Create trip' : 'Save', del: isNew ? null : () => { change(() => { state.trips = state.trips.filter(x => x !== t); }, 'Trip deleted'); go(home); },
    ready: form => {
      const s = form.elements.start, e = form.elements.end;
      let was = s.value;
      s.addEventListener('change', () => {
        if (!C.isDate(s.value)) return;
        if (C.isDate(was) && C.isDate(e.value)) e.value = C.addDays(e.value, C.diffDays(was, s.value)); /* keep the length */
        else if (!e.value) e.value = s.value;
        was = s.value;
        if (!isNew) $('#shift').hidden = s.value === t.start || !(t.items.length || t.todos.length || Object.keys(t.dayNotes).length);
      });
    } });
}

const daySelect = (t, v) => { const days = C.range(t.start, t.end); if (v && !days.includes(v)) days.unshift(v);
  return `<select name="date">${days.map(d => `<option value="${d}" ${d === v ? 'selected' : ''}>${dDay(d)}</option>`).join('')}</select>`; };

function itemSheet(t, x, type, preset = {}) {
  const isNew = !x;
  x = Object.assign({ type, date: t.start, time: '', title: '', place: '', link: '', cost: null, notes: '', stops: [], mode: 'driving' }, x || preset);
  const isRoute = x.type === 'route', linked = !isNew && t.todos.find(y => y.itemId === x.id);
  const when = `<div class="two">${f('Day', daySelect(t, x.date))}${f('Time', inp('time', x.time, 'type="time"'))}</div>`;
  const own = isRoute && !x.link && x.stops.length;
  const stopRow = (v, i) => `<div><input name="stop" value="${esc(v)}" autocomplete="off" placeholder="${i ? 'Stop or destination' : 'Start (blank: current location)'}" aria-label="${i ? 'Stop ' + i : 'Start'}">${i > 1 ? `<button type="button" class="icon" data-act="stop-del" aria-label="Remove stop">${ic('x')}</button>` : ''}</div>`;
  const stops = x.stops.length > 1 ? x.stops : [x.stops[0] || '', ''];
  const body = isRoute ? `
    ${opts('how', [['link', 'Google Maps link'], ['stops', 'Type the stops']], own ? 'stops' : 'link')}
    <div data-how="link">${f('Link', inp('link', x.link, 'inputmode="url" placeholder="Paste a link from Google Maps"'))}<p class="muted small" style="margin-top:6px">Quicker: in Google Maps, tap Share on a route and choose Trip Planner.</p>${lnk('https://www.google.com/maps/dir/?api=1', 'out', 'Open Google Maps')}</div>
    <div data-how="stops" class="stops">${stops.map(stopRow).join('')}<button type="button" class="link" data-act="stop-add">${ic('plus')}Add stop</button>
      ${opts('mode', [['driving', 'Drive'], ['transit', 'Transit'], ['bicycling', 'Cycle'], ['walking', 'Walk']], x.mode)}</div>
    ${f('Name', inp('title', x.title, 'placeholder="Coast road to Bergen"'))}${when}${f('Cost, like fuel or tolls (' + esc(state.currency) + ')', moneyInp('cost', x.cost))}${notes(x.notes)}` : `
    ${f('What', inp('title', x.title, 'placeholder="Kayaking, museum, dinner"'))}${when}
    ${f('Place', inp('place', x.place, 'placeholder="Name or address, opens in Google Maps"'))}${f('Link', inp('link', x.link, 'inputmode="url" placeholder="Google Maps or website"'))}
    ${f('Cost (' + esc(state.currency) + ')', moneyInp('cost', x.cost))}
    ${linked ? `<p class="muted">Tickets: ${linked.done ? 'booked' : 'still on your to-do list'}</p>` : '<label class="tick"><input type="checkbox" name="ticket">Add a to-do to book tickets</label>'}${notes(x.notes)}`;
  openSheet((isNew ? 'New ' : 'Edit ') + (isRoute ? 'route' : 'activity'), body, d => {
    const v = { type: x.type, date: d.date, time: d.time, title: d.title.trim(), cost: C.parseMoney(d.cost), notes: d.notes.trim(), place: '', link: '', stops: [], mode: 'driving' };
    if (isRoute && d.how === 'stops') {
      const s = new FormData($('#sheet form')).getAll('stop').map(z => z.trim());
      v.stops = [s[0], ...s.slice(1).filter(Boolean)]; v.mode = d.mode;
      if (v.stops.length < 2) return bad('stop', 'Add at least one destination');
    } else {
      if (!linkOk(d.link, 'link')) return false;
      v.link = C.safeUrl(d.link);
      if (isRoute) {
        if (!v.link) return bad('link', 'Paste a link, or type the stops instead');
        const p = C.parseShared(v.link); v.stops = p.stops; v.mode = p.mode;
      } else v.place = d.place.trim();
    }
    v.title = v.title || (isRoute ? C.routeTitle(v.stops) || 'Route' : C.parseShared(v.place).title);
    if (!v.title) return bad('title', 'What are you planning?');
    change(() => {
      const id = isNew ? C.uid() : x.id;
      if (isNew) t.items.push({ id, ...v });
      else { if (linked && linked.from === x.date) linked.from = linked.to = v.date; Object.assign(x0, v); }
      if (d.ticket) t.todos.push(newTodo({ kind: 'ticket', title: 'Tickets: ' + v.title, from: v.date, to: v.date, link: C.webUrl(v), itemId: id }));
    });
    go(tripUrl(t, 'plan', v.date));
  }, { button: isNew ? 'Add to plan' : 'Save', del: isNew ? null : () => change(() => {
    t.items = t.items.filter(y => y.id !== x.id);
    t.todos = t.todos.filter(y => y.itemId !== x.id || y.done);
  }, isRoute ? 'Route deleted' : 'Activity deleted'), ready: form => {
    const sync = () => { if (isRoute) form.querySelectorAll('[data-how]').forEach(e => { e.hidden = e.dataset.how !== form.elements.how.value; }); };
    sync(); form.addEventListener('change', sync);
    form.elements.link.addEventListener('input', e => { const p = C.parseShared(e.target.value); if (p.maps) form.useLink(p); });
    form.useLink = p => {
      const el = form.elements;
      el.link.value = p.link; /* drops any text pasted along with the link */
      if (isRoute) { el.how.value = 'link'; sync(); }
      if (p.title && !el.title.value) el.title.value = p.title;
      if (el.place && p.place && !el.place.value) el.place.value = p.place;
    };
    form.stopRow = stopRow;
  } });
  const x0 = isNew ? null : t.items.find(y => y.id === x.id);
}

const newTodo = p => ({ id: C.uid(), kind: 'other', title: '', from: '', to: '', due: '', done: false, link: '', ref: '', place: '', cost: null, notes: '', itemId: '', ...p });
const HINT = { stay: 'Hotel Fjordview', ticket: 'Train tickets, museum entry', transport: 'Rental car, ferry, flight', other: 'Buy travel insurance' };
function todoSheet(t, x, preset) {
  const isNew = !x;
  const v0 = x || newTodo(preset);
  openSheet(isNew ? 'New to-do' : 'Edit to-do', `
    ${opts('kind', [['stay', 'Stay'], ['ticket', 'Tickets'], ['transport', 'Transport'], ['other', 'Other']], v0.kind)}
    ${f('What', inp('title', v0.title))}
    ${f('Address', inp('place', v0.place, 'placeholder="Address or hotel name and city, for the map"'))}
    <div class="two">${f('From', inp('from', v0.from, 'type="date"'))}${f('Until', inp('to', v0.to, 'type="date"'))}</div>
    ${f('Book or finish by', inp('due', v0.due, 'type="date"'))}${!isNew && v0.due && !v0.done ? `<div style="margin:-12px 0">${lnk(C.calendarUrl(v0, t), 'cal', 'Remind me in Google Calendar')}</div>` : ''}
    ${f('Cost (' + esc(state.currency) + ')', moneyInp('cost', v0.cost))}${f('Link', inp('link', v0.link, 'inputmode="url" placeholder="Booking or ticket page"'))}
    ${f('Booking reference', inp('ref', v0.ref))}${notes(v0.notes)}
    <label class="tick"><input type="checkbox" name="done" ${v0.done ? 'checked' : ''}>Booked or done</label>`, d => {
    if (!d.title.trim()) return bad('title', 'What needs to be done?');
    let { from, to } = d;
    if (d.kind === 'stay') {
      if (!from) return bad('from', 'Pick the check-in day');
      if (!to || to <= from) return bad('to', 'Check-out has to be after check-in');
    } else {
      if (to && !from) from = to;
      if (from && !to) to = from;
      if (to < from) return bad('to', 'This is before the first day');
    }
    if (!linkOk(d.link, 'link')) return false;
    const v = { kind: d.kind, title: d.title.trim(), from, to, due: d.due, cost: C.parseMoney(d.cost), link: C.safeUrl(d.link), ref: d.ref.trim(), place: d.kind === 'stay' ? d.place.trim() : '', notes: d.notes.trim(), done: !!d.done };
    change(() => { if (isNew) t.todos.push({ ...v0, ...v }); else Object.assign(x, v); });
  }, { button: isNew ? 'Add to-do' : 'Save', del: isNew ? null : () => change(() => { t.todos = t.todos.filter(y => y !== x); }, 'To-do deleted'), ready: form => {
    const el = form.elements;
    const sync = () => {
      const stay = el.kind.value === 'stay';
      el.from.previousElementSibling.textContent = stay ? 'Check-in' : 'From';
      el.to.previousElementSibling.textContent = stay ? 'Check-out' : 'Until';
      el.place.parentElement.hidden = !stay;
      el.title.placeholder = HINT[el.kind.value];
    };
    sync();
    form.addEventListener('change', e => {
      sync();
      if ((e.target === el.from || e.target.name === 'kind') && el.from.value) {
        const min = el.kind.value === 'stay' ? C.addDays(el.from.value, 1) : el.from.value;
        if (!el.to.value || el.to.value < min) el.to.value = min;
      }
    });
  } });
}

function settingsSheet() {
  openSheet('Settings', `${f('Currency', inp('currency', state.currency, 'maxlength="5"'))}
    <div>${f('Google Maps key', inp('mapsKey', DayMap.key(), 'placeholder="Paste your key to see a map of each day" autocapitalize="off" spellcheck="false"'))}
      <p class="muted small" style="margin-top:6px">With a key, the names of your places are sent to Google to find them on the map. The key stays on this phone and is not part of backup files.</p></div>
    <div class="menu" style="padding:0;margin:0 -10px"><button type="button" data-act="export">${ic('down')}Save a backup file</button><button type="button" data-act="import">${ic('copy')}Restore from a backup file</button></div>
    <p class="muted small">Your trips are stored only in this browser on this phone. Clearing Chrome's site data deletes them, so save a backup file now and then.</p>`,
  d => {
    const key = d.mapsKey.trim();
    if (key && !/^[\w-]{20,}$/.test(key)) return bad('mapsKey', 'This does not look like a Google Maps key');
    DayMap.setKey(key);
    change(() => { state.currency = d.currency.trim() || state.currency; });
  });
}

function shareSheet() {
  openSheet('Share trip', `<div class="menu" style="padding:0;margin:0 -10px"><button type="button" data-act="share-text">${ic('share')}Share itinerary as text</button><button type="button" data-act="save-calendar">${ic('cal')}Save a calendar file</button></div>
    <p class="muted small">The calendar file holds your activities, routes and stays. Send it to anyone, or import it on a computer: in Google Calendar, open Settings, then Import &amp; export. Changes you make here later do not reach the calendar.</p>`);
}

/* ---- text shared from Google Maps or any other app ---- */
const receiveShare = text => {
  const p = C.parseShared(text);
  if ($('#ask').open) $('#ask').close();
  /* An open form with a link field (say, after "Open Google Maps") takes the link itself */
  const form = $('#sheet').open && $('#sheet form');
  if (form && form.elements.link && p.link) {
    if (form.useLink) form.useLink(p); else form.elements.link.value = p.link;
    return toast('Link added');
  }
  const trips = byStart(state.trips.filter(t => t.end >= today()));
  if (!trips.length) return ask('Plan a trip first', 'Create a trip, then share this again to add it to one of its days.', 'New trip', () => tripSheet());
  const r = route(), cur = r.trip && trips.includes(r.trip) ? r.trip : trips[0];
  const show = t => {
    openSheet('Add to a trip', `<p><b>${esc(p.title || p.place || 'Shared link')}</b>${p.link ? `<br><span class="muted small">${esc(p.link.slice(0, 80))}</span>` : ''}</p>
      ${f('Trip', `<select name="trip">${trips.map(x => `<option value="${x.id}" ${x === t ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`)}
      ${f('Day', daySelect(t, r.trip === t && r.date ? r.date : (today() >= t.start ? today() : t.start)))}
      <div class="f"><span>Add as</span>${opts('type', [['activity', 'Activity'], ['route', 'Route'], ['todo', 'To-do']], p.type)}</div>`, d => {
      const title = p.title.slice(0, 200);
      setTimeout(() => (d.type === 'todo' ? todoSheet(t, null, { title, link: p.link, from: d.date, to: d.date })
        : itemSheet(t, null, d.type, { date: d.date, title, link: p.link, place: p.place, stops: p.stops, mode: p.mode })));
    }, { button: 'Next', ready: form => form.elements.trip.addEventListener('change', e => show(trips.find(x => x.id === e.target.value))) });
  };
  show(cur);
};

/* ---- backup ---- */
const receiveBackup = text => {
  let s = null;
  try { const raw = JSON.parse(text); if (raw && Array.isArray(raw.trips)) s = C.normalize(raw); } catch (e) { /* reported below */ }
  if (!s) return toast('That file is not a Trip Planner backup');
  ask('Restore this backup?', `It has ${plural(s.trips.length, 'trip')}. ${state.trips.length ? 'It replaces the ' + plural(state.trips.length, 'trip') + ' on this phone now.' : ''}`, 'Restore', () => {
    if (sheet) closeSheet(true);
    change(() => { if (!s.currency) s.currency = state.currency; state = s; }, 'Backup restored'); go('#/');
  });
};
function saveFile(name, type, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
}
function exportBackup() {
  saveFile('trip-planner-' + today() + '.json', 'application/json', JSON.stringify(state, null, 1));
  toast('Backup saved to Downloads');
}
function importBackup() {
  const i = document.createElement('input'); i.type = 'file'; i.onchange = () => i.files[0].text().then(receiveBackup); i.click();
}

let toastTimer;
function toast(msg, canUndo) {
  $('#toast').innerHTML = `<span>${esc(msg)}</span>${canUndo ? '<button data-act="undo">Undo</button>' : ''}`;
  $('#toast').classList.add('on');
  /* Re-opening the popover lifts it above any open sheet */
  if ($('#toast').showPopover) { if ($('#toast').matches(':popover-open')) $('#toast').hidePopover(); $('#toast').showPopover(); }
  clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 7000);
}
const hideToast = () => $('#toast').classList.remove('on');

/* ---------------- events ---------------- */
const acts = {
  back: () => goBack(), close: () => closeSheet(), settings: settingsSheet, 'new-trip': () => tripSheet(),
  'ask-no': () => $('#ask').close(), 'ask-yes': () => { $('#ask').close(); ask.yes(); },
  undo: () => { if (undo) { state = C.normalize(JSON.parse(undo)); undo = null; save(); render(); } hideToast(); },
  month: e => { month = C.addMonths(month, +e.n); render(); },
  day: e => {
    if (!pick || pick.b) {
      const on = tripsOn(e.d);
      if (on.length === 1) return go(tripUrl(on[0], 'plan', e.d));
      if (on.length) return openSheet(dLong(e.d), on.map(t => `<a class="sign c-${t.color}" data-act="open-day" data-u="${tripUrl(t, 'plan', e.d)}" href="${tripUrl(t, 'plan', e.d)}"><div><div class="to"><b>${esc(t.name)}</b>${dRange(t.start, t.end)}</div></div></a>`).join(''), null);
      pick = { a: e.d };
    } else pick = e.d < pick.a ? { a: e.d, b: pick.a } : { a: pick.a, b: e.d };
    render();
  },
  'open-day': e => { closeSheet(true); go(e.u); },
  unpick: () => { pick = null; render(); }, 'plan-pick': () => tripSheet(null, pick.a, pick.b),
  'edit-trip': (e, t) => tripSheet(t),
  'share-trip': shareSheet,
  'save-calendar': (e, t) => {
    const ics = C.calendarFile(t);
    if (!ics) return toast('Add an activity, route or stay first');
    saveFile((t.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'trip') + '.ics', 'text/calendar', ics);
    closeSheet(true); toast('Calendar file saved to Downloads');
  },
  'share-text': (e, t) => {
    const text = C.itinerary(t, dFull);
    if (navigator.share) navigator.share({ title: t.name, text }).catch(() => {}); /* rejects when the user cancels */
    else navigator.clipboard.writeText(text).then(() => toast('Itinerary copied'));
    closeSheet(true);
  },
  'add-item': (e, t) => itemSheet(t, null, e.type, { date: e.d }), 'edit-item': (e, t) => itemSheet(t, t.items.find(x => x.id === e.id)),
  'add-todo': (e, t) => todoSheet(t, null, e.d ? { kind: 'ticket', from: e.d, to: e.d } : {}),
  'add-stay': (e, t) => todoSheet(t, null, { kind: 'stay', from: e.d, to: e.to || C.addDays(e.d, 1) }),
  'edit-todo': (e, t) => todoSheet(t, t.todos.find(x => x.id === e.id)),
  tick: (e, t) => change(() => { const x = t.todos.find(y => y.id === e.id); x.done = !x.done; }),
  'pack-tick': (e, t) => change(() => { const x = t.packing.find(y => y.id === e.id); x.done = !x.done; }),
  'pack-del': (e, t) => change(() => { t.packing = t.packing.filter(y => y.id !== e.id); }, 'Item removed'),
  'pack-starter': (e, t) => change(() => STARTER.forEach(text => t.packing.push({ id: C.uid(), text, done: false }))),
  'sheet-del': () => { const { del } = sheet; closeSheet(true); del(); },
  'stop-add': (e, t, el) => {
    const n = $('#sheet').querySelectorAll('[name=stop]').length;
    if (n >= C.MAX_STOPS) return toast('Google Maps allows up to ' + C.MAX_STOPS + ' stops');
    el.insertAdjacentHTML('beforebegin', $('#sheet form').stopRow('', n)); el.previousElementSibling.firstElementChild.focus();
  },
  'stop-del': (e, t, el) => el.parentElement.remove(),
  export: exportBackup, import: importBackup,
};
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (el) { ev.preventDefault(); const e = el.dataset; if (el.type !== 'submit' || e.act) acts[e.act](e, e.t ? state.trips.find(t => t.id === e.t) : route().trip, el); return; }
  const a = ev.target.closest('a[href^="#"]');
  if (a) { ev.preventDefault(); go(a.getAttribute('href')); return; }
  if (ev.target.id === 'sheet') closeSheet(); /* backdrop */
});
document.addEventListener('submit', ev => {
  ev.preventDefault();
  if (ev.target.dataset.form === 'pack') {
    const text = ev.target.elements.text.value.trim(), t = route().trip;
    if (text) { change(() => t.packing.unshift({ id: C.uid(), text, done: false })); $('[data-form=pack] input').focus(); }
    return;
  }
  const cur = sheet;
  if (cur && cur.submit(formData()) !== false && sheet === cur) closeSheet(true);
});
$('#sheet').addEventListener('cancel', ev => { ev.preventDefault(); closeSheet(); });
/* The browser may close a dialog by itself on the back button */
$('#sheet').addEventListener('close', () => { if (!$('#sheet').open) sheet = null; sync(); });
$('#ask').addEventListener('close', sync);
/* Notes save while typing, without redrawing the page under the keyboard */
document.addEventListener('input', ev => {
  const { note, t: id } = ev.target.dataset;
  if (!note) return;
  const t = state.trips.find(x => x.id === id), v = ev.target.value;
  if (v.trim()) t.dayNotes[note] = v; else delete t.dayNotes[note];
  undo = null; hideToast(); save();
});
let touch = null;
document.addEventListener('touchstart', ev => { touch = ev.touches.length === 1 && ev.target.closest('[data-swipe]') && !ev.target.closest('textarea') ? [ev.touches[0].clientX, ev.touches[0].clientY] : null; }, { passive: true });
document.addEventListener('touchend', ev => {
  if (!touch) return;
  const dx = ev.changedTouches[0].clientX - touch[0], dy = ev.changedTouches[0].clientY - touch[1];
  touch = null;
  if (Math.abs(dx) < 70 || Math.abs(dy) > 45) return;
  const el = $(`[data-swipe] ${dx < 0 ? '[data-next]' : '[data-prev]'}`);
  if (el) el.click();
}, { passive: true });

/* Theme and the current date can change while the app sits in the background */
const setDark = on => { document.documentElement.dataset.theme = on ? 'dark' : 'light'; };
const mq = matchMedia('(prefers-color-scheme: dark)');
setDark(mq.matches); mq.addEventListener('change', e => setDark(e.matches));
let shown = today();
const onResume = () => { if (today() !== shown) { shown = today(); if (!document.activeElement.dataset.note) render(); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden) onResume(); });

render();

/* ---------------- installed app ---------------- */
/* Another tab or window changed the trips */
window.addEventListener('storage', ev => { if (ev.key === KEY) { if ($('#sheet').open) closeSheet(true); state = load(); undo = null; render(); } });

/* The share sheet opens the app with ?title=&text=&url= (see manifest.webmanifest) */
function takeShare(url) {
  const q = new URL(url, location.href).searchParams;
  const title = q.get('title') || '', body = [q.get('text'), q.get('url')].filter(Boolean).join('\n');
  if (!title && !body) return;
  receiveShare(/^https?:\/\/\S+$/.test(body) && title ? title + '\n' + body : body || title);
}
const openedAt = location.href;
if (location.search) { history.replaceState(history.state, '', location.pathname + here); takeShare(openedAt); }
/* While the app is open, shares arrive here instead of reloading it, so a half-filled form survives */
if (window.launchQueue) {
  let first = true;
  launchQueue.setConsumer(p => {
    const own = first && p.targetURL === openedAt; /* the launch that loaded this page, handled above */
    first = false;
    if (!own && p.targetURL) takeShare(p.targetURL);
  });
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

