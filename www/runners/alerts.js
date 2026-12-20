// FreeCharts background alert checker (Capacitor Background Runner).
// Runs about every 15 minutes while the app is closed and pushes a status-bar notification when a price alert is hit.
const URLS = {
  bin: s => 'https://api.binance.com/api/v3/ticker/price?symbol=' + s,
  fut: s => 'https://fapi.binance.com/fapi/v1/ticker/price?symbol=' + s,
  bq: s => 'https://biquote.io/api/' + s
};
const readList = k => {
  try { const r = CapacitorKV.get(k); const v = r && r.value !== undefined ? r.value : r; return v ? JSON.parse(v) : []; }
  catch (e) { return []; }
};
const writeList = (k, v) => CapacitorKV.set(k, JSON.stringify(v));
const fmt = n => (n >= 100 ? n.toFixed(2) : n.toFixed(5));

async function price(a) {
  const r = await fetch(URLS[a.s](a.y));
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (a.s === 'bq') return j.marketState === 'closed' ? null : +j.mid;
  return +j.price;
}

// the app sends its active alerts here whenever they change
addEventListener('setAlerts', (resolve, reject, args) => {
  try {
    const fired = readList('fired');
    writeList('alerts', ((args && args.list) || []).filter(a => !fired.includes(a.id)));
    resolve();
  } catch (e) { reject(e); }
});

// the app asks which alerts fired while it was closed, so it can mark them as hit
addEventListener('takeFired', (resolve, reject) => {
  try { const fired = readList('fired'); writeList('fired', []); resolve({ fired }); }
  catch (e) { reject(e); }
});

// scheduled run
addEventListener('checkAlerts', async (resolve, reject) => {
  try {
    const list = readList('alerts');
    if (!list.length) return resolve();
    const cache = {}, left = [], fired = readList('fired'), notes = [];
    for (const a of list) {
      const key = a.s + '|' + a.y;
      let p = null;
      try { if (!(key in cache)) cache[key] = await price(a); p = cache[key]; } catch (e) { p = null; }
      if (p == null || isNaN(p)) { left.push(a); continue; }
      if ((a.dir === 'up' && p >= a.p) || (a.dir === 'down' && p <= a.p)) {
        fired.push(a.id);
        notes.push({
          id: (Date.now() + notes.length) % 2147483647,
          title: 'FreeCharts alert',
          body: a.y.replace('_', '/') + ' ' + (a.dir === 'up' ? 'crossed above ' : 'dropped to ') + a.p + ' (price ' + fmt(p) + ')',
          scheduleAt: new Date(Date.now() + 1000),
          smallIcon: 'ic_stat_freecharts',
          largeIcon: 'ic_notif_large'
        });
      } else left.push(a);
    }
    writeList('alerts', left);
    writeList('fired', fired);
    if (notes.length) CapacitorNotifications.schedule(notes);
    resolve();
  } catch (e) { reject(e); }
});
