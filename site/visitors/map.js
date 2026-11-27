(() => {
  const byId = id => document.getElementById(id);
  const translations = [...document.querySelectorAll('[data-zh]')].map(el=>[el,el.textContent,el.dataset.zh]);
  const chinaMap = document.querySelector('[data-zh-alt]');
  const chinaMapAlt = chinaMap.alt;
  const language = () => new URL(location.href).searchParams.get('lang')==='zh' ? 'zh':'en';
  let data = null, failed = false, lang = language();
  const t = (en,zh)=>lang==='zh'?zh:en;
  const regionNames = {
    TW: { en: 'Taiwan, China', zh: '中国台湾' },
    HK: { en: 'Hong Kong SAR, China', zh: '中国香港特别行政区' },
    MO: { en: 'Macao SAR, China', zh: '中国澳门特别行政区' },
  };
  const date = (iso,delta=0) => new Date(Date.parse(iso+'T00:00:00Z')+delta*86400000).toISOString().slice(0,10);
  function duration(ms) {
    const s = Math.round(ms/1000);
    if (s<60) return t(s+'s',s+' 秒');
    const m = Math.floor(s/60);
    if (m<60) return t(m+'m '+s%60+'s',m+' 分 '+s%60+' 秒');
    return t(Math.floor(m/60)+'h '+m%60+'m',Math.floor(m/60)+' 小时 '+m%60+' 分');
  }
  function countryName(code) {
    if (code==='XX' || code==='T1') return t('Unknown region','未知地区');
    if (Object.hasOwn(regionNames, code)) return regionNames[code][lang];
    try {return new Intl.DisplayNames([lang],{type:'region'}).of(code);} catch { return code; }
  }
  function row(target,values) {
    const tr = document.createElement('tr');
    values.forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.append(td);});
    target.append(tr);
    return tr;
  }
  function render() {
    lang = language(); document.documentElement.lang = lang==='zh'?'zh-CN':'en';
    document.title = t('Visitor map · Research film','访客地图 · 研究影片');
    byId('back').href = lang==='zh'?'../?lang=zh':'../';
    translations.forEach(([el,en,zh])=>{el.textContent=t(en,zh);});
    chinaMap.alt = t(chinaMapAlt,chinaMap.dataset.zhAlt);
    document.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lang===lang)));
    const status = byId('status');
    if (!data) {
      status.textContent = failed ? t('Statistics are temporarily unavailable. Reload to try again.','暂时无法读取统计，请刷新重试。') : t('Loading statistics…','正在读取统计…');
      return;
    }
    status.hidden = Boolean(data.countries.length);
    status.textContent = t('No visits have been recorded yet.','目前还没有访问记录。');
    byId('report').hidden = false;
    const total = key=>data.days.reduce((sum,r)=>sum+r[key],0);
    const visits=total('visits'), plays=total('plays');
    byId('date-range').textContent=date(data.today,-6)+' – '+data.today;
    byId('visits').textContent=visits; byId('plays').textContent=plays;
    byId('rate').textContent=visits?Math.round(100*plays/visits)+'%':'—';
    byId('watched').textContent=duration(total('watch_ms'));
    byId('dwell').textContent=visits?duration(data.median_visible_ms):'—';
    byId('watch').textContent=plays?duration(data.median_watch_ms):'—';
    const days=byId('days'),countries=byId('countries');
    days.replaceChildren(); countries.replaceChildren();
    for (let i=0;i<7;i++) {
      const day=date(data.today,-i),item=data.days.find(r=>r.day===day);
      row(days,[day,item?.visits || 0,item?.plays || 0]);
    }
    const mostVisits = Math.max(1,...data.countries.map(c=>c.visits));
    for (const c of data.countries) {
      row(countries,[countryName(c.country),c.visits]).style.setProperty('--visit-share',100*c.visits/mostVisits+'%');
    }
  }
  document.querySelectorAll('[data-lang]').forEach(button=>button.addEventListener('click',()=>{
    const url = new URL(location.href);
    if (button.dataset.lang==='zh') url.searchParams.set('lang','zh'); else url.searchParams.delete('lang');
    history.pushState(null,'',url);render();
  }));
  window.addEventListener('popstate',render);
  render();
  async function read(url) {const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'}); if(!r.ok) throw Error(); return r.json();}
  read(window.FILM_ANALYTICS_ORIGIN+'/v1/summary').then(d=>{data=d;render();}).catch(()=>{failed=true;render();});
})();
