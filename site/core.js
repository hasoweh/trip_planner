/* Pure trip logic: no DOM, no storage. Loaded by index.html and by the Node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(this, function () {
  'use strict';
  const DAY = 86400000;
  const COLORS = ['green', 'blue', 'brown', 'purple', 'teal', 'red'];
  const KINDS = ['stay', 'ticket', 'transport', 'other'];
  const MAX_DAYS = 366;

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---- dates: always 'YYYY-MM-DD' strings, computed in UTC so DST can't skew them ---- */
  const toMs = d => Date.parse(d + 'T00:00:00Z');
  const isDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
    !isNaN(toMs(d)) && new Date(toMs(d)).toISOString().slice(0, 10) === d;
  const addDays = (d, n) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);
  const diffDays = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
  const localToday = (now = new Date()) => [now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  function range(a, b) {
    const out = [];
    for (let i = 0, n = diffDays(a, b); i <= n; i++) out.push(addDays(a, i));
    return out;
  }

  /* 'YYYY-MM' -> weeks of 7 date strings, including the neighbouring months' days */
  function monthGrid(ym, weekStart) {
    const first = ym + '-01';
    const lead = (new Date(toMs(first)).getUTCDay() - weekStart + 7) % 7;
    const start = addDays(first, -lead);
    const last = addDays(addMonths(ym, 1) + '-01', -1);
    const weeks = Math.ceil((diffDays(start, last) + 1) / 7);
    return Array.from({ length: weeks }, (_, w) => range(addDays(start, w * 7), addDays(start, w * 7 + 6)));
  }
  function addMonths(ym, n) {
    const [y, m] = ym.split('-').map(Number);
    const t = y * 12 + m - 1 + n;
    return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0');
  }

  /* ---- data ---- */
  const str = (v, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');
  const money = v => { const n = Number(v); return v !== '' && v != null && isFinite(n) && n >= 0 ? n : null; };
  /* "12,50" and "1.234,50" are what many keyboards produce */
  function parseMoney(s) {
    s = String(s == null ? '' : s).replace(/[^\d.,]/g, '');
    if (!s) return null;
    const dec = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    const decimals = s.length - dec - 1;
    if (dec >= 0 && decimals <= 2) s = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1);
    else s = s.replace(/[.,]/g, '');
    return money(s);
  }
  const safeUrl = u => {
    u = str(u, 4000).trim();
    if (!u) return '';
    if (!/^[a-z][a-z\d+.-]*:/i.test(u) && /^[^\s/]+\.[^\s]+$/.test(u)) u = 'https://' + u;
    try { return /^https?:$/.test(new URL(u).protocol) ? u : ''; } catch (e) { return ''; }
  };

  function newTrip(p) {
    return Object.assign({ id: uid(), name: '', place: '', color: 'green', budget: null,
      dayNotes: {}, items: [], todos: [], packing: [] }, p);
  }

  /* Accepts anything (old saves, imported files) and returns a state the UI can trust. */
  function normalize(raw) {
    const list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
    const s = raw && typeof raw === 'object' ? raw : {};
    const seen = new Set();
    const id = v => { let i = /^[\w-]{1,40}$/.test(v) ? v : uid(); if (seen.has(i)) i = uid(); seen.add(i); return i; };
    const trips = list(s.trips).filter(t => isDate(t.start) && isDate(t.end) &&
      t.end >= t.start && diffDays(t.start, t.end) < MAX_DAYS).map(t => {
      const trip = {
        id: id(t.id), name: str(t.name, 200) || 'Trip', place: str(t.place, 200), start: t.start, end: t.end,
        color: COLORS.includes(t.color) ? t.color : 'green', budget: money(t.budget), dayNotes: {},
        items: list(t.items).filter(i => isDate(i.date)).map(i => ({
          id: id(i.id), type: i.type === 'route' ? 'route' : 'activity', date: i.date,
          time: /^([01]\d|2[0-3]):[0-5]\d$/.test(i.time) ? i.time : '', title: str(i.title, 300), place: str(i.place, 500),
          link: safeUrl(i.link), cost: money(i.cost), notes: str(i.notes),
          stops: (Array.isArray(i.stops) ? i.stops : []).map(x => str(x, 300)),
          mode: ['driving', 'walking', 'bicycling', 'transit'].includes(i.mode) ? i.mode : 'driving' })),
        todos: list(t.todos).map(d => ({
          id: id(d.id), kind: KINDS.includes(d.kind) ? d.kind : 'other', title: str(d.title, 300),
          from: isDate(d.from) ? d.from : '', to: isDate(d.to) && isDate(d.from) && d.to >= d.from ? d.to : (isDate(d.from) ? d.from : ''),
          due: isDate(d.due) ? d.due : '', done: !!d.done, link: safeUrl(d.link), ref: str(d.ref, 200),
          place: str(d.place, 500), cost: money(d.cost), notes: str(d.notes), itemId: str(d.itemId, 40) })),
        packing: list(t.packing).map(p => ({ id: id(p.id), text: str(p.text, 200), done: !!p.done })) };
      Object.entries(t.dayNotes && typeof t.dayNotes === 'object' ? t.dayNotes : {})
        .forEach(([d, n]) => { if (isDate(d) && str(n)) trip.dayNotes[d] = str(n); });
      return trip;
    });
    return { version: 1, currency: str(s.currency, 5), trips };
  }

  const sortItems = items => items.map((x, i) => [x, i])
    .sort(([a, i], [b, j]) => (a.time || '99').localeCompare(b.time || '99') || i - j).map(x => x[0]);
  const dayItems = (trip, date) => sortItems(trip.items.filter(i => i.date === date));

  /* A stay runs check-in to check-out, so it covers nights [from, to). Everything else is inclusive. */
  const coversNight = (t, d) => t.kind === 'stay' && t.from && t.from <= d && d < t.to;
  const touchesDay = (t, d) => !!t.from && t.from <= d && d <= t.to;

  /* Consecutive nights with no stay planned: [{from: check-in, to: check-out}] */
  function openNights(trip) {
    const out = [];
    for (let d = trip.start; d < trip.end; d = addDays(d, 1)) {
      if (trip.todos.some(t => coversNight(t, d))) continue;
      const last = out[out.length - 1];
      if (last && last.to === d) last.to = addDays(d, 1);
      else out.push({ from: d, to: addDays(d, 1) });
    }
    return out;
  }

  const outside = trip => trip.items.filter(i => i.date < trip.start || i.date > trip.end);

  /* Moves the whole plan by n days. Booking deadlines move too; finished ones don't matter. */
  function shiftPlans(trip, n) {
    if (!n) return;
    trip.items.forEach(i => { i.date = addDays(i.date, n); });
    trip.todos.forEach(t => ['from', 'to', 'due'].forEach(k => { if (t[k]) t[k] = addDays(t[k], n); }));
    trip.dayNotes = Object.fromEntries(Object.entries(trip.dayNotes).map(([d, v]) => [addDays(d, n), v]));
  }

  function budget(trip) {
    const cat = { Stays: 0, Tickets: 0, Transport: 0, Activities: 0, Other: 0 };
    const name = { stay: 'Stays', ticket: 'Tickets', transport: 'Transport', other: 'Other' };
    let booked = 0;
    trip.todos.forEach(t => { cat[name[t.kind]] += t.cost || 0; if (t.done) booked += t.cost || 0; });
    trip.items.forEach(i => { cat[i.type === 'route' ? 'Transport' : 'Activities'] += i.cost || 0; });
    const total = Object.values(cat).reduce((a, b) => a + b, 0);
    return { total, booked, cat };
  }

  const sortTodos = todos => todos.map((t, i) => [t, i]).sort(([a, i], [b, j]) =>
    a.done - b.done || (a.due || a.from || '9').localeCompare(b.due || b.from || '9') || i - j).map(x => x[0]);

  /* ---- Google Maps ---- */
  const MAPS = 'https://www.google.com/maps/';
  const MAX_STOPS = 11; /* Google allows start + 9 waypoints + destination */
  const searchUrl = q => MAPS + 'search/?api=1&query=' + encodeURIComponent(q);
  /* stops[0] may be blank: Google Maps then starts from the current location */
  function routeUrl(stops, mode) {
    const start = (stops[0] || '').trim();
    const rest = stops.slice(1).map(s => s.trim()).filter(Boolean);
    if (!rest.length) return '';
    const p = ['api=1'];
    if (start) p.push('origin=' + encodeURIComponent(start));
    p.push('destination=' + encodeURIComponent(rest[rest.length - 1]));
    if (rest.length > 1) p.push('waypoints=' + rest.slice(0, -1).map(encodeURIComponent).join('%7C'));
    p.push('travelmode=' + (mode || 'driving'));
    return MAPS + 'dir/?' + p.join('&');
  }
  function isMaps(link) {
    let u; try { u = new URL(link); } catch (e) { return false; }
    const path = u.pathname.startsWith('/maps');
    return u.hostname === 'maps.app.goo.gl' || (u.hostname === 'goo.gl' && path) ||
      /^maps\.google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(u.hostname) || (/^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(u.hostname) && path);
  }
  /* Where the Maps button goes, and the item's other link (website, ticket shop) if it has one */
  const mapUrl = i => (i.type === 'route' ? i.link || routeUrl(i.stops, i.mode)
    : isMaps(i.link) ? i.link : i.place ? searchUrl(i.place) : '');
  const webUrl = i => (i.type !== 'route' && i.link && !isMaps(i.link) ? i.link : '');
  /* One drive through all the day's places, in order */
  function dayRouteUrl(trip, date) {
    const places = dayItems(trip, date).filter(i => i.type === 'activity' && i.place).map(i => i.place);
    return places.length > 1 && places.length <= MAX_STOPS ? routeUrl(places, 'driving') : '';
  }

  /* The day's places for the map, numbered in the order of the plan: the hotel you leave, activities and routes, tonight's stay.
     Each place is one pin, also when it comes up more than once. "missing" are plans that belong on a map but have no place. */
  function dayPins(trip, date) {
    const stays = trip.todos.filter(t => t.kind === 'stay' && t.from);
    const plans = [
      ...stays.filter(t => t.from < date && t.to === date).map(t => ({ id: t.id, title: 'Check out: ' + t.title, places: [t.place] })),
      ...dayItems(trip, date).map(i => ({ id: i.id, title: i.title, places: i.type === 'route' ? i.stops : [i.place], skip: i.type !== 'route' && !isMaps(i.link) })),
      ...stays.filter(t => coversNight(t, date)).slice(0, 1).map(t => ({ id: t.id, title: t.title, places: [t.place] }))];
    const pins = [], missing = [], numbers = {};
    let n = 0;
    plans.forEach(p => {
      const places = p.places.map(x => (x || '').trim()).filter(Boolean);
      if (!places.length) { if (!p.skip) missing.push(p.title); return; }
      numbers[p.id] = ++n;
      places.forEach((query, i) => {
        const stop = { label: n + (places.length > 1 ? String.fromCharCode(97 + i % 26) : ''), title: p.title };
        const same = pins.find(x => x.query.toLowerCase() === query.toLowerCase());
        if (same) same.stops.push(stop); else pins.push({ query, stops: [stop] });
      });
    });
    return { pins, missing, numbers };
  }

  const decode = s => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch (e) { return s; } };

  /* Understands what Google Maps puts on the clipboard or share sheet.
     Short links (maps.app.goo.gl) can't be expanded offline, so those rely on the text around them. */
  function parseShared(text) {
    text = str(text, 8000).trim();
    const m = text.match(/https?:\/\/[^\s<>"]+/);
    const link = m ? safeUrl(m[0].replace(/[),.]+$/, '')) : '';
    const lines = text.replace(m ? m[0] : '', '\n').split('\n').map(s => s.trim()).filter(Boolean);
    const out = { type: 'activity', title: lines[0] || '', place: '', link, stops: [], mode: 'driving', maps: false };
    if (link) {
      const u = new URL(link);
      out.maps = isMaps(link);
      if (out.maps) {
        const q = u.searchParams;
        const dir = u.pathname.match(/\/maps\/dir\/(.*)/);
        const place = u.pathname.match(/\/maps\/(?:place|search)\/([^/@]+)/);
        if (q.get('destination')) {
          out.stops = [q.get('origin') || '', ...(q.get('waypoints') || '').split('|').filter(Boolean), q.get('destination')];
          if (['walking', 'bicycling', 'transit'].includes(q.get('travelmode'))) out.mode = q.get('travelmode');
        } else if (q.get('daddr')) {
          out.stops = [q.get('saddr') || '', ...q.get('daddr').split(/\s+to:/)];
        } else if (dir && dir[1]) {
          const seg = dir[1].split('/');
          const cut = seg.findIndex(s => s.startsWith('@') || s.startsWith('data=') || s.startsWith('am='));
          const s = (cut < 0 ? seg : seg.slice(0, cut)).map(decode);
          while (s.length > 2 && !s[s.length - 1]) s.pop();
          if (s.filter(Boolean).length && s.length > 1) out.stops = s;
        } else if (place) {
          out.place = decode(place[1]);
          out.title = out.title || out.place;
        } else if (q.get('query') || q.get('q')) {
          out.place = q.get('query') || q.get('q');
          out.title = out.title || out.place;
        }
      }
    }
    if (out.stops.length || (out.maps && /\b(directions|route|drive|from .+ to )\b/i.test(lines.join(' ')))) {
      out.type = 'route';
      out.title = out.title.replace(/^directions (from )?/i, '');
      if (!out.title && out.stops.length) out.title = routeTitle(out.stops);
    } else if (out.maps && !out.place) out.place = lines.slice(0, 2).join(', ');
    return out;
  }
  const short = s => s.split(',')[0].trim();
  const routeTitle = stops => {
    const s = stops.filter(Boolean).map(short);
    return !s.length ? '' : s.length === 1 ? 'To ' + s[0] : s[0] + ' to ' + s[s.length - 1];
  };

  /* Opens Google Calendar with an all-day event on the "book by" date, ready to save */
  function calendarUrl(todo, trip) {
    const day = d => d.replace(/-/g, '');
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(todo.title + ' (' + trip.name + ')') +
      '&dates=' + day(todo.due) + '/' + day(addDays(todo.due, 1)) + (todo.link ? '&details=' + encodeURIComponent(todo.link) : '');
  }

  /* Plain-text itinerary for WhatsApp, mail, ... */
  function itinerary(trip, fmt) {
    const out = [trip.name + (trip.place ? ' (' + trip.place + ')' : ''), fmt(trip.start) + ' to ' + fmt(trip.end)];
    range(trip.start, trip.end).forEach(d => {
      const rows = dayItems(trip, d).map(i => {
        const url = webUrl(i) || mapUrl(i);
        return '- ' + (i.time ? i.time + ' ' : '') + i.title + (url ? '\n  ' + url : '');
      });
      const stay = trip.todos.find(t => coversNight(t, d));
      if (stay) rows.push('- Stay: ' + stay.title);
      if (trip.dayNotes[d]) rows.push('- Note: ' + trip.dayNotes[d]);
      if (rows.length) out.push('', fmt(d), ...rows);
    });
    return out.join('\n');
  }

  /* iCalendar limits lines to 75 bytes; longer ones continue after a line break and a space */
  function foldLine(line) {
    let out = '', size = 0;
    for (const ch of line) {
      const c = ch.codePointAt(0), n = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
      if (size + n > 75) { out += '\r\n '; size = 1; }
      out += ch; size += n;
    }
    return out;
  }

  /* The trip as an .ics file: one event per activity, route and stay, or '' if there are none.
     Times carry no time zone, as the app doesn't know it. Costs, notes and booking references
     stay out, because the file is meant to be passed on. */
  function calendarFile(trip, now = new Date()) {
    const day = d => d.replace(/-/g, '');
    const text = s => s.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ').replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
    const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
    const allDay = (from, to) => ['DTSTART;VALUE=DATE:' + day(from), 'DTEND;VALUE=DATE:' + day(addDays(to, 1)), 'TRANSP:TRANSPARENT'];
    const hour = (d, time) => { /* activities have no end time, so they get an hour */
      const h = +time.slice(0, 2), at = (x, n) => day(x) + 'T' + String(n).padStart(2, '0') + time.slice(3) + '00';
      return ['DTSTART:' + at(d, h), 'DTEND:' + (h < 23 ? at(d, h + 1) : at(addDays(d, 1), 0))];
    };
    const event = (x, title, when, place, links) => ['BEGIN:VEVENT', 'UID:' + x.id + '@trip-planner', 'DTSTAMP:' + stamp, ...when,
      'SUMMARY:' + text(title), ...(place ? ['LOCATION:' + text(place)] : []),
      'DESCRIPTION:' + text([trip.name, ...links.filter(Boolean)].join('\n')), 'END:VEVENT'];
    const events = [
      ...trip.todos.filter(t => t.kind === 'stay' && t.from && t.from <= trip.end && t.to > trip.start)
        .map(t => event(t, 'Stay: ' + t.title, allDay(t.from, t.to), t.place, [t.link])), /* up to and including check-out day */
      ...range(trip.start, trip.end).flatMap(d => dayItems(trip, d))
        .map(i => event(i, i.title, i.time ? hour(i.date, i.time) : allDay(i.date, i.date), i.type === 'route' ? '' : i.place, [webUrl(i), mapUrl(i)]))];
    if (!events.length) return '';
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Trip Planner//EN', 'CALSCALE:GREGORIAN',
      ...events.flat(), 'END:VCALENDAR'].map(l => foldLine(l) + '\r\n').join('');
  }

  return { COLORS, KINDS, MAX_DAYS, MAX_STOPS, uid, isDate, addDays, diffDays, localToday, range, monthGrid, addMonths,
    parseMoney, safeUrl, newTrip, normalize, dayItems, coversNight, touchesDay, openNights, outside, shiftPlans, budget,
    sortTodos, searchUrl, routeUrl, isMaps, mapUrl, webUrl, dayRouteUrl, dayPins, parseShared, routeTitle, calendarUrl, itinerary, calendarFile };
});
