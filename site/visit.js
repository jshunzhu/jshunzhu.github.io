
// The visit identifier lives only in this document. The only persistent preference is opting out.
(() => {
  const player = document.querySelector('#player');
  const toggle = document.querySelector('#privacy-toggle');
  const pref = 'film-analytics-off';
  const endpoint = window.FILM_ANALYTICS_ORIGIN;
  if (!player || !toggle || !endpoint) return;
  const language = () => document.documentElement.lang.startsWith('zh') ? 'zh' : 'en';
  function preference() {
    try { return localStorage.getItem(pref)==='1'; } catch { return false; }
  }
  let off = preference() || navigator.globalPrivacyControl === true;
  let visit, last, head, visible, advancing, rate, ranges;

  function reset() {
    visit = {id:crypto.randomUUID(),seq:0,age:0,visible:0,en:0,zh:0,played:0,intent:null,entry:null,ranges:[]};
    last = performance.now();
    visit.began = last;
    head = player.currentTime || 0;
    visible = !document.hidden;
    advancing = !player.paused && !player.seeking && !player.ended && player.readyState>=3;
    rate = player.playbackRate;
    ranges = [];
  }

  function addRange(a,b) {
    if (!(b>a)) return;
    const merged = [];
    for (const pair of [...ranges,[a,b]].sort((x,y)=>x[0]-y[0])) {
      const prev = merged[merged.length-1];
      if (prev && pair[0]<=prev[1]+0.15) prev[1] = Math.max(prev[1],pair[1]);
      else merged.push(pair);
    }
    if (merged.length>80) {
      const shortest = merged.reduce((x,y)=>x[1]-x[0] < y[1]-y[0] ? x : y);
      merged.splice(merged.indexOf(shortest),1);
    }
    ranges = merged;
  }

  function sample(discontinuity=false) {
    if (off) return;
    const now = performance.now();
    const elapsed = Math.max(0,now-last);
    const position = player.currentTime || 0;
    if (visible) {
      visit.visible += elapsed;
      const progress = position-head;
      if (advancing && !discontinuity && rate>0 && progress>0 && progress<=elapsed*rate/1000+0.35) {
        visit[language()] += Math.min(elapsed,1000*progress/rate);
        visit.played = 1;
        addRange(head,position);
      }
    }
    head = position;
    last = now;
    rate = player.playbackRate;
    visible = !document.hidden;
  }

  function send() {
    if (off) return;
    const {began,...data} = visit;
    data.seq = ++visit.seq;
    data.age = Math.round(performance.now()-began);
    for (const k of ['visible','en','zh']) data[k] = Math.floor(data[k]);
    data.ranges = ranges.map(([a,b])=>[Math.round(a),Math.round(b)]).filter(([a,b])=>b>a);
    const body = JSON.stringify(data);
    const url = endpoint+'/v1/visit';
    // A simple text/plain request also works in browsers that disallow credentialed cross-site beacons.
    fetch(url,{method:'POST',body,keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>{});
  }

  function renderToggle() {
    toggle.querySelector('[lang="en"]').textContent = off ? 'Enable visit statistics' : 'Turn off visit statistics';
    toggle.querySelector('[lang="zh-CN"]').textContent = off ? '开启访问统计' : '关闭访问统计';
    toggle.disabled = navigator.globalPrivacyControl === true;
    toggle.hidden = false;
  }

  function setOff(next) {
    if (off === next) return;
    off = next;
    if (!off) { reset(); send(); }
    renderToggle();
  }
  toggle.addEventListener('click',()=>{
    const next = !off;
    try { if (next) localStorage.setItem(pref,'1'); else localStorage.removeItem(pref); } catch {}
    setOff(next);
  });
  window.addEventListener('storage',e=>{ if (e.key===pref || e.key===null) setOff(preference() || navigator.globalPrivacyControl===true); });
  reset();
  renderToggle();
  if (!off && !document.hidden) send();
  player.addEventListener('film-intent',e=>{
    if (off || visit.intent) return;
    visit.intent = e.detail.fromChapters ? 'chapter' : 'cover';
    visit.entry = Math.round(e.detail.seconds || 0);
    sample(); send();
  });
  player.addEventListener('playing',()=>{
    if (off) return;
    sample();
    advancing = true;
    if (!visit.intent) { visit.intent='controls'; visit.entry=Math.round(player.currentTime || 0); }
    if (!visit.played) { visit.played=1; send(); }
  });
  for (const event of ['pause','ended','waiting','seeking','emptied','film-source-change','error']) {
    player.addEventListener(event,()=>{
      if (off) return;
      sample(event==='seeking' || event==='emptied');
      advancing=false;
      if (event==='pause' || event==='ended') send();
    });
  }
  player.addEventListener('ratechange',()=>sample());
  document.addEventListener('visibilitychange',()=>{ sample(); send(); });
  window.addEventListener('pagehide',()=>{ sample(); visible=false; send(); });
  window.addEventListener('pageshow',()=>{ sample(); });
  setInterval(()=>{ if (!document.hidden && !off && advancing) sample(); },1000);
  setInterval(()=>{ if (!document.hidden && !off) { sample(); send(); } },15000);
})();
