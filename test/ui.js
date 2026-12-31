/* Walks through the whole app in a phone-sized browser.
   Usage: node test/ui.js [light|dark] [screenshot folder]   (needs Playwright) */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');
const theme = process.argv[2] || 'light';
const shots = process.argv[3];

/* Serves site/ under a sub-path, as GitHub Pages does */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => {
  const name = new URL(q.url, 'http://x').pathname.replace(/^\/trip_planner\//, '') || 'index.html';
  fs.readFile(path.join(__dirname, '../site', path.normalize('/' + name)), (e, data) => {
    r.writeHead(e ? 404 : 200, { 'Content-Type': TYPES[path.extname(name)] || 'text/plain' }); r.end(data);
  });
});

/* Stands in for Google's script: knows every place except "Nowhere" */
function fakeGoogle() {
  const log = window.fake = { maps: 0, searches: [], markers: [], shown: null, fail: false };
  class Marker { constructor(o) { Object.assign(this, o); log.markers.push(this); } setMap(m) { if (!m) log.markers = log.markers.filter(x => x !== this); } addListener(e, fn) { this.tap = fn; } }
  const libs = {
    maps: { Map: class { constructor(el) { log.maps++; el.textContent = 'map'; } fitBounds() {} setCenter() {} setZoom() {} }, InfoWindow: class { setContent(c) { log.shown = c.textContent; } open() {} close() {} } },
    marker: { Marker }, core: { LatLngBounds: class { extend() {} } },
    places: { Place: { searchByText: async q => {
      log.searches.push(q);
      if (log.fail) throw new Error('Places API (New) has not been used');
      return { places: q.textQuery === 'Nowhere' ? [] : [{ viewport: 'area', location: { lat: () => 60, lng: () => 5 } }] };
    } } } };
  window.google = { maps: { SymbolPath: { CIRCLE: 0 }, importLibrary: async n => libs[n] } };
  onMapsReady();
}
let scripts = 0;

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const URL_ = `http://localhost:${server.address().port}/trip_planner/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 384, height: 820 }, hasTouch: true, isMobile: true, colorScheme: theme, locale: 'en-GB' });
  const p = await ctx.newPage();
  const errors = [];
  let failed = 0;
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await ctx.route('https://maps.googleapis.com/**', r => { scripts++; return r.fulfill({ contentType: 'text/javascript', body: `(${fakeGoogle})()` }); });
  await p.clock.setFixedTime(new Date('2027-05-20T10:00:00'));
  await p.goto(URL_);

  const shot = async n => { if (shots) { await p.waitForTimeout(80); await p.screenshot({ path: path.join(shots, theme + '-' + n + '.png') }); } };
  const act = a => p.click(`[data-act="${a}"]`);
  const ok = (c, m) => { if (!c) failed++; console.log(c ? 'ok  ' : 'FAIL', m); };
  const submit = () => p.click('#sheet .sheet-foot .main');
  const state = () => p.evaluate(() => state);
  const trip = async () => (await state()).trips[0];
  const seg = n => p.click(`.seg a:nth-child(${n})`);

  await shot('00-empty');
  await p.click('[data-next]');
  await p.click('[data-d="2027-06-12"]');
  await p.click('[data-d="2027-06-18"]');
  await shot('01-pick');
  await act('plan-pick');
  await submit();
  ok(await p.isVisible('#sheet[open]'), 'trip without a name is refused');
  await p.fill('[name=name]', 'Norway road trip');
  await p.fill('[name=place]', 'Western Norway');
  await p.fill('[name=budget]', '2.500,00');
  await shot('02-trip');
  await submit();
  ok((await trip()).budget === 2500, 'trip created from calendar');
  await shot('03-empty-day');

  await act('add-stay');
  await p.fill('[name=title]', 'Hotel Oleana, Bergen');
  await p.fill('[name=to]', '2027-06-14');
  await p.fill('[name=due]', '2027-05-23');
  await p.fill('[name=cost]', '320');
  await shot('04-todo');
  await submit();

  await p.click('[data-type=activity]');
  await p.fill('[name=title]', 'Fløibanen funicular');
  await p.fill('[name=time]', '14:30');
  await p.fill('[name=place]', 'Fløibanen, Bergen');
  await p.fill('[name=cost]', '18,50');
  await p.check('[name=ticket]');
  await shot('05-activity');
  await submit();
  await p.click('[data-type=activity]');
  await p.fill('[name=title]', 'Fish market lunch');
  await p.fill('[name=time]', '12:00');
  await p.fill('[name=place]', 'Fisketorget, Bergen');
  await submit();

  await p.click('[data-type=route]');
  await p.check('[name=how][value=stops]');
  await p.locator('[name=stop]').nth(1).fill('Voss');
  await act('stop-add');
  await p.locator('[name=stop]').nth(2).fill('Flåm');
  await p.fill('[name=title]', 'Fjord drive');
  await p.fill('[name=time]', '16:00');
  await shot('06-route');
  await submit();
  await p.fill('[data-note]', 'Pick up car before noon');
  await shot('07-plan');
  await p.evaluate(() => scrollTo(0, 9999));
  await shot('08-plan-bottom');
  const links = await p.$$eval('main a.link', a => a.map(x => x.href));
  ok(links.includes('https://www.google.com/maps/dir/?api=1&destination=Fl%C3%A5m&waypoints=Voss&travelmode=driving'), 'route opens in Google Maps');
  ok(links.some(l => l.includes('origin=Fisketorget')), 'day drive follows the time order');

  ok(scripts === 0 && !(await p.$('#map')), 'nothing is sent to Google without a key');
  await p.click('[data-map] [data-act=settings]');
  await p.fill('[name=mapsKey]', 'oops');
  await submit();
  ok(await p.isVisible('#sheet[open]'), 'a wrong key is refused');
  await p.fill('[name=mapsKey]', 'AIza-test-key-0123456789-0123456789');
  await submit();
  const labels = () => p.evaluate(() => fake.markers.map(m => m.label.text).join());
  await p.waitForFunction(() => window.fake && fake.markers.length === 4);
  ok(await labels() === '1,2,3a,3b', 'numbered pins in the order of the day');
  ok((await p.$$eval('.dot', a => a.map(x => x.textContent).join())) === '1,2,3,', 'the plan shows the same numbers');
  ok((await p.textContent('#map-note')).includes('Hotel Oleana'), 'a stay without an address is mentioned');
  ok(await p.evaluate(() => fake.searches[0].textQuery === 'Western Norway' && fake.searches[1].locationBias === 'area'), 'places are looked for around the destination');
  await p.evaluate(() => fake.markers[0].tap());
  ok((await p.evaluate(() => fake.shown)).startsWith('1. Fish market lunch'), 'a pin tells what is planned there');
  await p.evaluate(() => scrollTo(0, 0));
  await shot('08a-map');
  await p.click('.stop:last-child .card button');
  await p.fill('[name=place]', 'Nowhere');
  await submit();
  await p.waitForFunction(() => /could not find: Nowhere/.test($('#map-note').textContent));
  ok(await p.evaluate(() => fake.searches.length === 6 && fake.maps === 1), 'known places and the map itself are reused');
  await p.click('.days a:nth-child(4)');
  ok(!(await p.$('#map')), 'no map on a day without places');
  await p.click('.days a:nth-child(1)');
  await p.waitForSelector('#map .map');
  ok(await labels() === '1,2,3a,3b' && await p.evaluate(() => fake.maps === 1), 'the map comes back');
  await p.evaluate(() => { fake.fail = true; });
  await p.click('.stop:last-child .card button');
  await p.fill('[name=place]', 'Elsewhere');
  await submit();
  await p.waitForFunction(() => /has not been used/.test($('#map-note').textContent));
  ok(!(await p.isVisible('#map')), 'a lookup error is explained');
  await p.evaluate(() => { fake.fail = false; render(); });
  await p.waitForFunction(() => fake.markers.length === 5);
  await p.evaluate(() => gm_authFailure());
  ok((await p.textContent('#map-note')).includes('did not accept'), 'a refused key is explained');
  ok(!(await p.evaluate(() => JSON.stringify(state))).includes('AIza'), 'the key stays out of the trips and backups');

  await act('share-trip');
  await shot('08b-share-trip');
  const [file] = await Promise.all([p.waitForEvent('download'), act('save-calendar')]);
  const ics = fs.readFileSync(await file.path(), 'utf8');
  ok(file.suggestedFilename() === 'Norway-road-trip.ics' && ics.split('BEGIN:VEVENT').length === 5, 'calendar file has every plan');
  ok(!(await p.isVisible('#sheet[open]')), 'saving the calendar file closes the sheet');
  if (shots) fs.writeFileSync(path.join(shots, 'trip.ics'), ics);

  await p.evaluate(() => receiveShare('Directions from Bergen to Ålesund\nhttps://maps.app.goo.gl/abc'));
  await shot('09-share');
  await p.selectOption('[name=date]', '2027-06-15');
  await submit();
  await p.waitForSelector('#sheet [name=link]');
  ok(await p.inputValue('#sheet [name=link]') === 'https://maps.app.goo.gl/abc', 'shared link fills the route form');
  await submit();
  ok((await trip()).items.length === 4, 'shared route saved');
  await p.click('[data-type=route]');
  await p.fill('[name=title]', 'My draft');
  await p.evaluate(() => receiveShare('https://maps.app.goo.gl/def'));
  ok(await p.inputValue('#sheet [name=link]') === 'https://maps.app.goo.gl/def' && await p.inputValue('#sheet [name=title]') === 'My draft', 'sharing into an open form keeps the draft');
  await p.evaluate(() => goBack());
  await shot('10-discard');
  await act('ask-yes');
  ok((await trip()).items.length === 4, 'discarded draft is not saved');

  await seg(2);
  await shot('11-todos');
  await p.click('.check');
  await seg(3);
  await act('pack-starter');
  await p.fill('[data-form] input', 'Rain <b>jacket</b>');
  await p.keyboard.press('Enter');
  await shot('12-packing');
  await p.click('[data-act=pack-del] >> nth=0');
  await act('undo');
  ok((await trip()).packing.length === 16, 'undo brings an item back');
  await seg(4);
  await shot('13-budget');

  await act('edit-trip');
  await p.fill('[name=start]', '2027-06-13');
  await p.dispatchEvent('[name=start]', 'change');
  ok(await p.inputValue('[name=end]') === '2027-06-19', 'moving the first day keeps the length');
  ok(await p.isVisible('#shift'), 'moving plans along is offered');
  await submit();
  ok((await trip()).items[0].date === '2027-06-13', 'plans moved with the trip');
  await act('edit-trip');
  await p.fill('[name=end]', '2027-06-14');
  await submit();
  await seg(1);
  await p.waitForSelector('.days');
  ok((await p.$$('.days a')).length === 3, 'plans outside a shortened trip stay visible');

  await act('back');
  await shot('14-home');
  await p.click('nav.tabs a:nth-child(3)');
  await shot('15-all-todos');
  await p.click('nav.tabs a:nth-child(2)');
  await shot('16-trips');
  await p.reload();
  ok((await trip()).items.length === 4, 'everything survives a restart');
  ok((await trip()).dayNotes['2027-06-13'] === 'Pick up car before noon', 'notes survive too');

  const backup = await p.evaluate(() => JSON.stringify(state));
  await p.click('.sign');
  await act('edit-trip');
  await act('sheet-del');
  ok((await state()).trips.length === 0, 'trip deleted');
  await p.evaluate(t => receiveBackup(t), backup);
  await act('ask-yes');
  ok((await state()).trips.length === 1, 'backup restored');
  await p.evaluate(() => receiveBackup('{}'));
  ok((await state()).trips.length === 1, 'a wrong file changes nothing');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling');
  await act('settings');
  await shot('17-settings');
  await p.keyboard.press('Escape');

  const at = () => p.evaluate(() => [here.split('/')[1] || '', here.split('/')[3] || '', $('#sheet').open, history.state ? history.state.depth : 0].join());
  const settle = () => p.waitForTimeout(150);
  await settle();
  await p.click('.sign'); await seg(3); await act('edit-trip'); await settle();
  ok(await at() === 'trip,packing,true,3', 'each step in adds a step back ' + await at());
  for (const want of ['trip,packing,false,2', 'trip,plan,false,1', ',,false,0']) {
    await p.goBack(); await settle();
    ok(await at() === want, 'phone back button: ' + want + ' | ' + await at());
  }

  await p.evaluate(() => navigator.serviceWorker.ready);
  await ctx.setOffline(true);
  server.closeAllConnections(); await new Promise(r => server.close(r));
  await p.goto(URL_ + '?title=&text=' + encodeURIComponent('Voss\nhttps://maps.app.goo.gl/xyz'));
  ok(await p.isVisible('#sheet[open]') && (await p.textContent('#sheet')).includes('Voss'), 'share sheet opens the app, offline');
  ok(!(await p.evaluate(() => location.search)), 'a shared link is taken only once');
  ok((await state()).trips.length === 1, 'trips are there offline');
  ok(!errors.length, 'no script errors ' + errors.join('; '));
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log(e.message); process.exit(1); });
