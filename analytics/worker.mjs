
const SITE = 'https://jshunzhu.github.io';
const DAY = 86400000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const integer = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max;
const beijingDay = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);

function allowedOrigin(request, env) {
  return request.headers.get('origin') === (env.TEST_ORIGIN || SITE);
}

function response(data, status, origin, cache = 'no-store') {
  const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':cache,
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  return new Response(data == null ? null : JSON.stringify(data), {status, headers});
}

function valid(v) {
  if (!v || !UUID.test(v.id) || !integer(v.seq, 1e8) || !integer(v.age, 7*DAY) ||
      !integer(v.visible, v.age+1000) || !integer(v.en,v.visible) ||
      !integer(v.zh,v.visible) || v.en+v.zh>v.visible+10 ||
      ![0,1].includes(v.played) || (!v.played && v.en+v.zh>0) ||
      ![null,'cover','chapter','controls'].includes(v.intent) ||
      !(v.entry === null || integer(v.entry, 1305)) ||
      !Array.isArray(v.ranges) || v.ranges.length>80) return false;
  let last = -1;
  for (const pair of v.ranges) {
    if (!Array.isArray(pair) || pair.length!==2 || !integer(pair[0],1305) ||
        !integer(pair[1],1305) || pair[0]<last || pair[1]<=pair[0]) return false;
    last = pair[1];
  }
  return true;
}

async function collect(request, env) {
  const origin = env.TEST_ORIGIN || SITE;
  if (!allowedOrigin(request,env)) return response(null,403);
  if (!(request.headers.get('content-type') || '').startsWith('text/plain')) return response(null,415,origin);
  if (Number(request.headers.get('content-length')) > 4096) return response(null,413,origin);
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip && env.LIMITER && !(await env.LIMITER.limit({key:ip})).success) return response(null,429,origin);
  const reader = request.body?.getReader();
  if (!reader) return response(null,400,origin);
  const decoder = new TextDecoder();
  let text = '', bytes = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 4096) { await reader.cancel(); return response(null,413,origin); }
    text += decoder.decode(value,{stream:true});
  }
  let v;
  try { v = JSON.parse(text+decoder.decode()); } catch { return response(null,400,origin); }
  if (!valid(v)) return response(null,400,origin);
  const now = Date.now();
  const arrival = now-v.age;
  const region = request.cf?.country;
  const country = /^[A-Z]{2}$/.test(region) ? region : 'XX';
  await env.DB.prepare(`
    INSERT INTO visits(id,arrival,day,ip,country,city,seq,visible_ms,en_ms,zh_ms,intent,entry_second,played,ranges_json)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET seq=excluded.seq,visible_ms=excluded.visible_ms,
      en_ms=excluded.en_ms,zh_ms=excluded.zh_ms,intent=excluded.intent,entry_second=excluded.entry_second,
      played=excluded.played,ranges_json=excluded.ranges_json
    WHERE excluded.seq>visits.seq AND excluded.visible_ms>=visits.visible_ms
      AND excluded.en_ms>=visits.en_ms AND excluded.zh_ms>=visits.zh_ms AND excluded.played>=visits.played
      AND excluded.visible_ms<=?-visits.arrival+5000
  `).bind(v.id,arrival,beijingDay(arrival),ip,country,request.cf?.city || null,v.seq,v.visible,
    v.en,v.zh,v.intent,v.entry,v.played,JSON.stringify(v.ranges),now).run();
  return response(null,204,origin);
}

async function summary(env) {
  const now = Date.now();
  const firstDay = beijingDay(now-6*DAY);
  const median = expr => `SELECT COALESCE(ROUND(AVG(n)),0) AS ms FROM
    (SELECT n, ROW_NUMBER() OVER(ORDER BY n) AS i,COUNT(*) OVER() AS total
     FROM (SELECT ${expr} AS n FROM visits WHERE day>=? ${expr==='visible_ms'?'':'AND played=1'}))
    WHERE i IN ((total+1)/2,(total+2)/2)`;
  const [days,countries,visible,watch] = await env.DB.batch([
    env.DB.prepare('SELECT day,SUM(visits) AS visits,SUM(plays) AS plays,SUM(watch_ms) AS watch_ms FROM daily_totals WHERE day>=? GROUP BY day ORDER BY day').bind(firstDay),
    env.DB.prepare('SELECT country,SUM(visits) AS visits FROM daily_totals GROUP BY country ORDER BY visits DESC,country'),
    env.DB.prepare(median('visible_ms')).bind(firstDay),env.DB.prepare(median('en_ms+zh_ms')).bind(firstDay)
  ]);
  return {today:beijingDay(now),days:days.results,countries:countries.results,
    median_visible_ms:visible.results[0].ms,median_watch_ms:watch.results[0].ms};
}

export default {
  async fetch(request,env,ctx) {
    const path = new URL(request.url).pathname;
    try {
      if (path==='/v1/visit' && request.method==='POST') return await collect(request,env);
      if (path==='/v1/summary' && request.method==='GET') {
        const key = new Request(new URL('/v1/summary',request.url).href);
        const hit = await caches.default.match(key);
        if (hit) return hit;
        const result = response(await summary(env),200,'*','public, max-age=60');
        ctx.waitUntil(caches.default.put(key,result.clone()));
        return result;
      }
      return response(null,404);
    } catch {
      return response({error:'temporarily_unavailable'},503,path==='/v1/summary'?'*':undefined);
    }
  },
  async scheduled(_event,env) {
    await env.DB.prepare('DELETE FROM visits WHERE arrival < ?').bind(Date.now()-7*DAY).run();
  }
};
