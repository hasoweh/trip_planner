'use strict';
/* The day's places on a Google map. Loaded before app.js; everything here runs after both have loaded.
   Google counts every new map as a paid map load, so there is one map, which render() puts back into each new page. */
const DayMap = (() => {
  /* Kept apart from the trips, so the key never ends up in a backup file */
  const KEY_ITEM = 'trip-planner-maps-key', FOUND_ITEM = 'trip-planner-places';
  const KEEP = 30 * 86400000; /* Google's terms: coordinates may be kept for 30 days */
  const read = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const key = () => read(KEY_ITEM);

  const box = document.createElement('div');
  box.className = 'map';
  let map = null, info = null, markers = [], loading = null, refused = false, usedKey = '', drawn = '', turn = 0;

  /* ---- finding places ---- */
  let found = null;
  const asked = new Map(); /* searches of this session, so nothing is looked up twice at the same time */
  function known() {
    if (!found) {
      try { found = JSON.parse(read(FOUND_ITEM)); } catch (e) { /* start over */ }
      if (!found || typeof found !== 'object') found = {};
      Object.keys(found).forEach(k => { if (!(Date.now() - found[k].at < KEEP)) delete found[k]; });
    }
    return found;
  }
  function once(id, fn) {
    if (!asked.has(id)) asked.set(id, fn().catch(e => { asked.delete(id); throw e; }));
    return asked.get(id);
  }
  async function search(request) {
    const { Place } = await google.maps.importLibrary('places');
    return (await Place.searchByText({ maxResultCount: 1, ...request })).places[0];
  }
  /* Where the trip goes, so that "Fish market" is looked for in the right part of the world */
  const area = near => once('area\n' + near, async () => {
    const p = near && await search({ textQuery: near, fields: ['viewport'] });
    return (p && p.viewport) || null;
  });
  /* -> {lat, lng}, or null when Google doesn't know the place */
  async function locate(query, near) {
    const id = query + '\n' + near, hit = known()[id];
    if (hit) return hit;
    return once(id, async () => {
      const bias = await area(near);
      const p = await search({ textQuery: query, fields: ['location'], ...(bias ? { locationBias: bias } : {}) });
      if (!p || !p.location) return null;
      const at = { lat: p.location.lat(), lng: p.location.lng(), at: Date.now() };
      known()[id] = at;
      try { localStorage.setItem(FOUND_ITEM, JSON.stringify(found)); } catch (e) { /* only a cache */ }
      return at;
    });
  }

  /* ---- Google's script ---- */
  function load() {
    if (loading) return loading;
    usedKey = key();
    loading = new Promise((resolve, reject) => {
      window.onMapsReady = resolve;
      const s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?v=quarterly&loading=async&callback=onMapsReady&key=' + encodeURIComponent(usedKey);
      s.onerror = () => { s.remove(); loading = null; reject(new Error('offline')); };
      document.head.append(s);
    });
    return loading;
  }
  /* Google calls this when it turns the key down */
  window.gm_authFailure = () => { refused = true; render(); };

  /* ---- showing it ---- */
  const REFUSED = 'Google did not accept your Maps key. Check that it is typed correctly, that the Maps JavaScript API is switched on, and that this website is allowed to use it.';
  const say = (text, more = '') => { const el = $('#map-note'); if (el) el.innerHTML = (text ? `<p class="muted small">${esc(text)}</p>` : '') + more; };
  const settings = '<button class="link" data-act="settings">Open settings</button>';

  function details(pin) {
    const el = document.createElement('div');
    el.className = 'pin-info';
    el.innerHTML = pin.stops.map(s => `<b>${esc(s.label + '. ' + s.title)}</b>`).join('') + `<span>${esc(pin.query)}</span>` + lnk(C.searchUrl(pin.query), 'out', 'Open in Google Maps');
    return el;
  }
  async function draw(pins, spots) {
    const [{ Map: GoogleMap, InfoWindow }, { Marker }, { LatLngBounds }] = await Promise.all(['maps', 'marker', 'core'].map(l => google.maps.importLibrary(l)));
    return () => {
      if (!map) {
        map = new GoogleMap(box, { center: spots[0], zoom: 14, gestureHandling: 'cooperative', colorScheme: 'FOLLOW_SYSTEM',
          clickableIcons: false, mapTypeControl: false, streetViewControl: false, fullscreenControl: true });
        info = new InfoWindow();
      }
      info.close();
      markers.forEach(m => m.setMap(null));
      const color = getComputedStyle($('main')).getPropertyValue('--c').trim();
      const bounds = new LatLngBounds();
      markers = pins.map((pin, i) => {
        const m = new Marker({ map, position: spots[i], title: pin.stops.map(s => s.title).join(', '), zIndex: pins.length - i,
          label: { text: pin.stops.map(s => s.label).join(','), color: '#fff', fontWeight: '700', fontSize: '14px' },
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: 15, fillColor: color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 } });
        m.addListener('click', () => { info.setContent(details(pin)); info.open({ map, anchor: m }); });
        bounds.extend(spots[i]);
        return m;
      });
      if (pins.length > 1) map.fitBounds(bounds, 40); else { map.setCenter(spots[0]); map.setZoom(14); }
    };
  }

  /* What the plan page shows for a day. show() fills it in once it is on the page. */
  function html({ pins, missing }) {
    if (!pins.length && !missing.length) return '';
    if (!key()) return pins.length ? `<button class="link" data-act="settings">${ic('pin')}Show this day on a map</button>` : '';
    return (pins.length ? '<div id="map"></div>' : '') + '<div id="map-note" role="status"></div>';
  }
  async function show(t, d) {
    const mine = ++turn; /* a newer call makes this one stop */
    if (!key() || !$('#map-note')) return;
    const { pins, missing } = C.dayPins(t, d);
    const without = missing.length ? 'Not on the map, as no place or stops are filled in: ' + missing.join(', ') + '. ' : '';
    const slot = $('#map');
    if (!slot) return say(without);
    if (refused) { slot.hidden = true; return say(REFUSED, settings); }
    slot.append(box);
    const id = JSON.stringify([t.id, t.color, t.place, d, pins]);
    if (id !== drawn) box.classList.add('busy');
    say(without);
    try {
      await load();
      const spots = await Promise.all(pins.map(p => locate(p.query, t.place)));
      const on = pins.filter((p, i) => spots[i]), at = spots.filter(Boolean);
      const put = id !== drawn && on.length ? await draw(on, at) : null;
      if (mine !== turn || refused) return;
      if (put) { put(); drawn = id; }
      box.classList.remove('busy');
      slot.hidden = !on.length;
      const lost = pins.filter((p, i) => !spots[i]).map(p => p.query);
      say(without + (lost.length ? 'Google Maps could not find: ' + lost.join(', ') + '.' : ''));
    } catch (e) {
      if (mine !== turn || refused) return;
      slot.hidden = true;
      if (e.message === 'offline' || !navigator.onLine) return say('The map needs an internet connection.');
      say('Google Maps could not look up the places. Check that your key is typed correctly and that Places API (New) is switched on for it. Google says: ' + String(e.message || e).slice(0, 300), settings);
    }
  }
  window.addEventListener('online', () => { if ($('#map-note') && !$('#sheet').open && !document.activeElement.dataset.note) render(); });

  function setKey(v) {
    if (v === key()) return;
    if (v) localStorage.setItem(KEY_ITEM, v); else localStorage.removeItem(KEY_ITEM);
    /* Google's script can't be loaded twice, so another key takes a fresh start */
    if (loading && v && v !== usedKey) setTimeout(() => location.reload(), 300);
  }
  return { key, setKey, html, show };
})();
