const test = require('node:test');
const eq = require('node:assert').deepStrictEqual;
const C = require('../site/core.js');
const trip = p => C.newTrip({ name: 'Alps', start: '2027-06-01', end: '2027-06-05', ...p });
const todo = p => ({ id: C.uid(), kind: 'other', title: 'x', from: '', to: '', due: '', done: false, cost: null, ...p });

test('dates survive month ends, leap years and DST', () => {
  eq(C.addDays('2028-02-28', 1), '2028-02-29');
  eq(C.diffDays('2027-03-27', '2027-03-29'), 2);
  eq(C.addMonths('2027-01', -1), '2026-12');
  eq(C.isDate('2027-02-30'), false);
});
test('month grid covers the month and respects week start', () => {
  for (const ws of [0, 1, 6]) for (let m = 0; m < 24; m++) {
    const ym = C.addMonths('2027-01', m), g = C.monthGrid(ym, ws), flat = g.flat();
    eq(g.every(w => w.length === 7), true);
    eq(new Date(flat[0] + 'T00:00Z').getUTCDay(), ws);
    eq(flat.filter(d => d.startsWith(ym)).length, new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate());
  }
});
test('open nights: checkout day needs a new stay, last day needs none', () => {
  eq(C.openNights(trip()), [{ from: '2027-06-01', to: '2027-06-05' }]);
  eq(C.openNights(trip({ todos: [todo({ kind: 'stay', from: '2027-06-02', to: '2027-06-03' })] })),
    [{ from: '2027-06-01', to: '2027-06-02' }, { from: '2027-06-03', to: '2027-06-05' }]);
  eq(C.openNights(trip({ end: '2027-06-01' })), []);
});
test('items sort by time, untimed last', () => {
  const t = trip({ items: ['', '14:00', '09:30'].map((time, i) => ({ id: i, date: '2027-06-01', time })) });
  eq(C.dayItems(t, '2027-06-01').map(i => i.time), ['09:30', '14:00', '']);
});
test('shifting a trip moves everything', () => {
  const t = trip({ items: [{ date: '2027-06-01' }], dayNotes: { '2027-06-02': 'n' }, todos: [todo({ from: '2027-06-01', to: '2027-06-03', due: '2027-05-01' })] });
  C.shiftPlans(t, 7);
  eq([t.items[0].date, t.dayNotes, t.todos[0].from, t.todos[0].to, t.todos[0].due],
    ['2027-06-08', { '2027-06-09': 'n' }, '2027-06-08', '2027-06-10', '2027-05-08']);
});
test('route links', () => {
  eq(C.routeUrl(['Bern', 'Thun', 'Interlaken & co'], 'driving'),
    'https://www.google.com/maps/dir/?api=1&origin=Bern&destination=Interlaken%20%26%20co&waypoints=Thun&travelmode=driving');
  eq(C.routeUrl(['', 'Thun'], 'walking'), 'https://www.google.com/maps/dir/?api=1&destination=Thun&travelmode=walking');
  eq(C.routeUrl(['Bern', ''], 'driving'), '');
  eq(C.parseShared(C.routeUrl(['A', 'B', 'C'], 'transit')).stops, ['A', 'B', 'C']);
});
test('understands Google Maps shares', () => {
  let p = C.parseShared('https://www.google.com/maps/dir/Bern/Thun,+Switzerland/Interlaken/@46.7,7.5,10z/data=!3m1!4b1');
  eq([p.type, p.stops, p.title], ['route', ['Bern', 'Thun, Switzerland', 'Interlaken'], 'Bern to Interlaken']);
  p = C.parseShared('Eiffel Tower\nAv. Gustave Eiffel, Paris\nhttps://maps.app.goo.gl/abc123');
  eq([p.type, p.title, p.place, p.link], ['activity', 'Eiffel Tower', 'Eiffel Tower, Av. Gustave Eiffel, Paris', 'https://maps.app.goo.gl/abc123']);
  p = C.parseShared('Directions from Bern to Thun https://maps.app.goo.gl/x');
  eq([p.type, p.maps, p.title], ['route', true, 'Bern to Thun']);
  p = C.parseShared('https://www.google.com/maps/place/Caf%C3%A9+X/@1,2,3z');
  eq([p.type, p.title], ['activity', 'Café X']);
  p = C.parseShared('Louvre tickets https://ticket.louvre.fr/a');
  eq([p.maps, p.title, p.link], [false, 'Louvre tickets', 'https://ticket.louvre.fr/a']);
  eq(C.parseShared('just text').link, '');
});
test('urls: only http(s) gets through', () => {
  eq(C.safeUrl('javascript:alert(1)'), '');
  eq(C.safeUrl('intent://x#Intent;end'), '');
  eq(C.safeUrl('booking.com/x'), 'https://booking.com/x');
});
test('money accepts both decimal styles', () => {
  eq(['12,50', '1.234,50', '1,234.50', '1,234', '80', '', 'abc'].map(C.parseMoney), [12.5, 1234.5, 1234.5, 1234, 80, null, null]);
});
test('budget', () => {
  const b = C.budget(trip({ todos: [todo({ kind: 'stay', cost: 100, done: true }), todo({ kind: 'ticket', cost: 20 })], items: [{ type: 'route', cost: 30 }] }));
  eq([b.total, b.booked, b.cat.Transport], [150, 100, 30]);
});
test('calendar link is an all-day event on the due date', () => {
  eq(C.calendarUrl(todo({ title: 'Hotel & car', due: '2027-05-31' }), trip()),
    'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Hotel%20%26%20car%20(Alps)&dates=20270531/20270601');
});
test('calendar file has one event per activity, route and stay', () => {
  const act = p => ({ id: 'a', type: 'activity', date: '2027-06-02', time: '', title: 'x', place: '', link: '', stops: [], mode: 'driving', notes: 'secret', ...p });
  const file = p => C.calendarFile(trip(p), new Date('2027-05-20T10:00:00.123Z'));
  eq(file({ items: [act({ date: '2027-07-01' })], todos: [todo({ due: '2027-05-01' })] }), '');
  const raw = file({
    todos: [todo({ id: 's', kind: 'stay', title: 'Hut', from: '2027-06-01', to: '2027-06-03', ref: 'secret', link: '' })],
    items: [act({ id: 'b', time: '23:30', title: 'Bar; late, \\o/\nnext', place: 'Bern, CH' }), act({ id: 'c' }), act({ id: 'd', type: 'route', stops: ['', 'Flåm'] })] });
  eq(raw.split('\r\n').every(l => Buffer.byteLength(l) <= 75 && !l.includes('\n')), true);
  const l = raw.replace(/\r\n /g, '').split('\r\n');
  eq(l.filter(x => x === 'BEGIN:VEVENT').length, 4);
  const has = (...x) => x.forEach(y => eq([y, l.includes(y)], [y, true]));
  has('DTSTAMP:20270520T100000Z', 'UID:s@trip-planner', 'DTSTART;VALUE=DATE:20270601', 'DTEND;VALUE=DATE:20270604'); /* check-out day included */
  has('DTSTART:20270602T233000', 'DTEND:20270603T003000', 'SUMMARY:Bar\\; late\\, \\\\o/\\nnext', 'LOCATION:Bern\\, CH');
  has('DTSTART;VALUE=DATE:20270602', 'DTEND;VALUE=DATE:20270603', 'DESCRIPTION:Alps\\n' + C.routeUrl(['', 'Flåm'], 'driving'));
  eq(raw.includes('secret'), false);
});
test('calendar file folds long lines without breaking characters', () => {
  const title = '🏔️å'.repeat(60);
  const raw = C.calendarFile(trip({ todos: [todo({ kind: 'stay', title, from: '2027-06-01', to: '2027-06-02' })] }));
  eq(raw.split('\r\n').every(l => Buffer.byteLength(l) <= 75 && l.isWellFormed()), true);
  eq(raw.replace(/\r\n /g, '').includes('SUMMARY:Stay: ' + title + '\r\n'), true);
});
test('normalize survives junk and round-trips good data', () => {
  eq(C.normalize(null).trips, []);
  eq(C.normalize({ trips: [{ start: 'x' }, 5, { start: '2027-01-02', end: '2027-01-01' }] }).trips, []);
  const good = C.normalize({ currency: '€', trips: [trip({ items: [{ date: '2027-06-01', title: 'A', link: 'javascript:1' }], todos: [todo({})] })] });
  eq(good.trips[0].items[0].link, '');
  eq(C.normalize(JSON.parse(JSON.stringify(good))), good);
});
test('map pins follow the plan, one per place', () => {
  const item = p => ({ id: C.uid(), type: 'activity', date: '2027-06-02', time: '', title: 'x', place: '', link: '', stops: [], ...p });
  const t = trip({
    todos: [todo({ id: 'out', kind: 'stay', title: 'Hut', place: 'Hut, Bern', from: '2027-06-01', to: '2027-06-02' }),
      todo({ id: 'in', kind: 'stay', title: 'Inn', from: '2027-06-02', to: '2027-06-03' })],
    items: [item({ id: 'r', type: 'route', time: '12:00', title: 'Drive', stops: ['', 'Thun', 'hut, bern '] }), item({ id: 'a', time: '09:00', title: 'Museum', place: 'Museum' }),
      item({ title: 'Relax' }), item({ title: 'Shared', type: 'route', link: 'https://maps.app.goo.gl/x' })] });
  const { pins, missing, numbers } = C.dayPins(t, '2027-06-02');
  eq(pins.map(p => [p.query, p.stops.map(s => s.label).join()]), [['Hut, Bern', '1,3b'], ['Museum', '2'], ['Thun', '3a']]);
  eq([missing, numbers], [['Shared', 'Inn'], { out: 1, a: 2, r: 3 }]);
});
test('map and website links stay separate', () => {
  const a = { type: 'activity', place: 'Louvre', link: 'https://ticket.louvre.fr/' };
  eq([C.mapUrl(a), C.webUrl(a)], [C.searchUrl('Louvre'), a.link]);
  eq([C.isMaps('https://maps.app.goo.gl/x'), C.isMaps('https://www.google.com/search?q=x'), C.isMaps('https://google.com.evil.io/maps')], [true, false, false]);
});
