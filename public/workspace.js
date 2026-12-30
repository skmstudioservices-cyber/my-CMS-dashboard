(() => {
  const root = document.getElementById('skm-workspace');
  if (!root) return;
  const $ = id => root.querySelector('#ws-' + id);
  const content = $('content'), nav = $('nav'), status = $('status'), dialog = $('dialog'), body = $('dialog-body');
  const key = 'skm-command-workspace-v1';
  const defaults = { prefs: { theme: 'light', compact: false, hover: true, widgets: ['Sites','Repositories','Tasks'] }, records: {}, tasks: [], notes: [], events: [], links: [], bookmarks: [], feeds: [], savedViews: [], drafts: [], approvals: [], incidents: [], jobs: [], decisions: [], templates: [] };
  let state;
  try { state = { ...defaults, ...JSON.parse(localStorage.getItem(key) || '{}') }; }
  catch { state = structuredClone(defaults); }
  state.prefs = { ...defaults.prefs, ...state.prefs };
  const pages = ['Overview','Sites','Growth','Repositories','Operations','Marketing','Knowledge','Sources','Settings'];
  let page = 'Overview', selected = null, cf = null, query = '', timerBusy = false;
  const now = () => new Date().toISOString();
  const fmt = v => v && !Number.isNaN(Date.parse(v)) ? new Date(v).toLocaleString() : 'Unavailable';
  const el = (tag, text = '', cls = '') => { const x = document.createElement(tag); x.textContent = text; if (cls) x.className = cls; return x; };
  const add = (parent, tag, text = '', cls = '') => { const x = el(tag,text,cls); parent.append(x); return x; };
  const button = (parent, label, fn) => { const b = add(parent,'button',label); b.type = 'button'; b.onclick = fn; return b; };
  const link = (parent, label, url) => {
    try { const u = new URL(url); if (!['https:','http:'].includes(u.protocol)) return;
      const a = add(parent,'a',label); a.href = u.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;
    } catch { return null; }
  };
  function save() {
    try { localStorage.setItem(key, JSON.stringify(state)); return true; }
    catch { status.textContent = 'Browser storage is unavailable or full.'; return false; }
  }
  function event(title, scope = 'Workspace') { state.events.unshift({ title, scope, date: now() }); state.events = state.events.slice(0,500); save(); }
  function card(parent, title, detail = '') {
    const c = add(parent,'article','','ws-card'); add(c,'h3',title);
    if (detail) add(c,'p',detail,'ws-muted'); return c;
  }
  function panel(parent, title) { const p = add(parent,'section','','ws-panel'); add(p,'h2',title); return p; }
  function grid(parent) { return add(parent,'div','','ws-grid'); }
  function field(parent, label, placeholder = '', type = 'text') {
    const l = add(parent,'label',label); const i = document.createElement('input'); i.type = type; i.placeholder = placeholder; l.append(i); return i;
  }
  function download(name, data, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([data],{type})); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  function rows(kind, site = '') {
    const list = state.records[kind]?.rows || [];
    return site ? list.filter(r => String(r.site || r.scope || '').toLowerCase() === site.toLowerCase()) : list;
  }
  function sites() {
    const map = new Map();
    for (const p of cf?.pages || []) map.set(String(p.name).toLowerCase(),p);
    for (const p of rows('sites')) if (p.name) map.set(String(p.name).toLowerCase(),{ ...map.get(String(p.name).toLowerCase()), ...p });
    return [...map.values()];
  }
  function applyPrefs() {
    root.dataset.mode = state.prefs.theme;
    root.style.setProperty('--ws-space',state.prefs.compact ? '8px' : '14px');
    root.classList.toggle('ws-no-hover', !state.prefs.hover); 
    root.classList.toggle('ws-compact', !!state.prefs.compact);
  }
  function navigate(next) { page = next; selected = null; query = ''; render(); }
  function drawNav() {
    nav.replaceChildren();
    for (const p of pages) {
      const b = button(nav,p,() => navigate(p)); b.setAttribute('aria-current',String(page === p));
    }
  }
  function filterBar(parent, placeholder, draw) {
    const i = document.createElement('input'); i.placeholder = placeholder; i.value = query; i.setAttribute('aria-label',placeholder);
    parent.append(i); i.oninput = () => { query = i.value; draw(); }; return i;
  }
  async function refresh() {
    if (timerBusy) return; timerBusy = true; status.textContent = 'Refreshing saved Cloudflare snapshot…';
    try {
      const response = await fetch('/api/cf',{cache:'no-store'}); const data = await response.json();
      if (!response.ok || !data.connected) throw Error(data.reason || 'Snapshot unavailable');
      cf = data; status.textContent = 'Cloudflare snapshot · ' + fmt(data.generatedAt) + ' · checked ' + fmt(now());
    } catch (e) { status.textContent = 'Cloudflare snapshot unavailable · ' + e.message; }
    finally { timerBusy = false; render(); }
    for (const feed of state.feeds.filter(f => f.enabled && (!f.checkedAt || Date.now() - Date.parse(f.checkedAt) >= Math.max(5,Number(f.minutes) || 60) * 60000))) await refreshFeed(feed);
    render();
  }
  async function refreshFeed(feed) {
    feed.checkedAt = now();
    try {
      const res = await fetch(feed.url,{cache:'no-store'}); if (!res.ok) throw Error('HTTP ' + res.status);
      const data = await res.json(); importData(data, false); feed.error = '';
    } catch (e) { feed.error = String(e.message || e); }
    save();
  }
  function importData(data, redraw = true) {
    if (!data || typeof data.source !== 'string' || !Array.isArray(data.rows) || data.rows.length > 10000 ||
      data.rows.some(r => !r || typeof r !== 'object' || Array.isArray(r))) throw Error('Expected source and an array of records.');
    const allowed = ['sites','repositories','gsc','analytics','deployments','workflows','vercel','sheets','supabase','notion','activity','tasks','marketing','relationships','usage','incidents','jobs','approvals','knowledge'];
    if (!allowed.includes(data.source)) throw Error('Unsupported source.');
    state.records[data.source] = { rows: data.rows, receivedAt: now(), sourceUpdatedAt: data.updatedAt || null };
    save(); if (redraw) { event('Imported ' + data.source); render(); }
  }
  function matches(value) { return String(value || '').toLowerCase().includes(query.toLowerCase()); }
  function linkRows(parent, scope) {
    const items = state.links.filter(l => l.site === scope);
    if (!items.length) add(parent,'p','No verified links recorded. Add a relationship in Sites.','ws-muted');
    for (const item of items) link(parent,(item.provider || 'Link') + ' · ' + (item.name || item.url),item.url);
    for (const r of rows('relationships',scope)) link(parent,(r.provider || 'Provider') + ' · ' + (r.name || ''),r.url);
  }
  function metricPanel(parent, kind, site = '') {
    const records = rows(kind,site).slice().sort((a,b) => String(a.date).localeCompare(String(b.date)));
    add(parent,'p',state.records[kind] ? 'Received ' + fmt(state.records[kind].receivedAt) : 'No ' + kind + ' data imported.','ws-muted');
    if (!records.length) return;
    const fields = kind === 'gsc' ? ['clicks','impressions'] : kind === 'usage' ? ['requests','bytes'] : ['visits','conversions','revenue'];
    const g = grid(parent);
    for (const f of fields) {
      const values = records.map(r => r[f]).filter(v => typeof v === 'number' && Number.isFinite(v));
      if (!values.length) continue;
      const c = card(g,f); add(c,'div',values.reduce((a,b) => a+b,0).toLocaleString(),'ws-number');
      const bars = add(c,'div','','ws-bars'); bars.setAttribute('aria-label',f + ' by record');
      const max = Math.max(1,...values.map(Math.abs));
      for (const v of values.slice(-30)) { const bar = add(bars,'span'); bar.style.height = Math.max(1,Math.abs(v)/max*100) + '%'; bar.title = String(v); }
    }
    table(parent,records.slice(-100),['date','site',...fields]);
  }
  function table(parent, records, fields) {
    if (!records.length) { add(parent,'p','No records available.','ws-muted'); return; }
    const wrap = add(parent,'div','','ws-table'), t = add(wrap,'table'), head = add(t,'thead'), hr = add(head,'tr');
    fields.forEach(f => add(hr,'th',f)); const b = add(t,'tbody');
    for (const r of records) { const tr = add(b,'tr'); fields.forEach(f => add(tr,'td',r[f] == null ? '—' : String(r[f]))); }
    button(parent,'Export CSV',() => {
      const esc = v => '"' + String(v ?? '').replace(/"/g,'""') + '"';
      download('skm-report.csv',[fields.map(esc).join(','),...records.map(r => fields.map(f => esc(r[f])).join(','))].join('\n'),'text/csv');
    });
  }
  function editRecord(collection, scope = '', after = render) {
    body.replaceChildren(); add(body,'h2','Add ' + collection);
    const title = field(body,'Title','Title'); const detail = field(body,'Details','Details');
    const priority = add(body,'select'); for (const v of ['Normal','High','Low']) { const o = add(priority,'option',v); o.value = v; }
    button(body,'Save locally',() => {
      if (!title.value.trim()) { title.focus(); return; }
      state[collection].push({ id: crypto.randomUUID(), title: title.value.trim(), detail: detail.value, scope, priority: priority.value, done: false, date: now() });
      event('Added ' + collection + ': ' + title.value.trim(),scope); dialog.close(); after();
    });
    button(body,'Cancel',() => dialog.close()); if (!dialog.open) dialog.showModal();
  }
  function collectionPanel(parent, collection, scope = '') {
    const p = panel(parent,collection[0].toUpperCase() + collection.slice(1));
    button(p,'Add ' + collection,() => editRecord(collection,scope));
    const entries = state[collection].filter(r => !scope || r.scope === scope);
    if (!entries.length) add(p,'p','No local records yet.','ws-muted');
    for (const r of entries) {
      const row = add(p,'div','','ws-row'); add(row,'strong',r.title); add(row,'p',r.detail || '', 'ws-muted');
      const label = add(row,'label','Completed '), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!r.done; label.append(cb);
      cb.onchange = () => { r.done = cb.checked; event((r.done ? 'Completed ' : 'Reopened ') + r.title,scope); };
    }
  }
  function showDialog(title) {
    body.replaceChildren(); button(body,'← Close',() => dialog.close()); add(body,'h2',title);
    if (!dialog.open) dialog.showModal();
  }
  function openSite(site, tab = 'Overview') {
    const name = String(site.name); showDialog(name);
    const tabs = add(body,'div','','ws-tabs'), area = add(body,'section','','ws-panel');
    const names = ['Overview','SEO','Analytics','Deployments','Repository','Growth','Audience','Marketing','Knowledge','Tasks','Links','History'];
    function draw(t) {
      tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-current',String(b.textContent === t)));
      area.replaceChildren(); add(area,'h3',t);
      if (t === 'Overview') {
        if (site.domain) link(area,'Visit website ↗','https://' + site.domain);
        add(area,'p','Last deployment · ' + fmt(site.latestDeployment || site.modified),'ws-muted'); linkRows(area,name);
      } else if (t === 'SEO' || t === 'Analytics') metricPanel(area,t === 'SEO' ? 'gsc' : 'analytics',name);
      else if (t === 'Deployments') { table(area,rows('deployments',name),['date','environment','status','url']); }
      else if (t === 'Repository' || t === 'Links') linkRows(area,name);
      else if (t === 'Tasks') collectionPanel(area,'tasks',name);
      else if (t === 'History') table(area,state.events.filter(e => e.scope === name),['date','title']);
      else {
        const kind = t.toLowerCase(), existing = state.drafts.find(d => d.site === name && d.kind === kind);
        const box = document.createElement('textarea'); box.value = existing?.text || ''; box.placeholder = t + ' draft'; area.append(box);
        button(area,'Save local draft',() => { if (existing) existing.text = box.value; else state.drafts.push({site:name,kind,text:box.value}); event('Updated ' + t,name); });
      }
    }
    for (const n of names) button(tabs,n,() => draw(n)); draw(tab);
  }
  function siteCards(parent, list) {
    const g = grid(parent);
    for (const s of list.filter(s => matches(s.name) || matches(s.domain))) {
      const c = card(g,s.name,s.domain || 'Domain unavailable');
      add(c,'p','Deployment · ' + fmt(s.latestDeployment),'ws-muted');
      button(c,'Open site',() => openSite(s));
      const actions = add(c,'div','','ws-tabs');
      for (const tab of ['SEO','Growth','Tasks']) button(actions,tab,() => openSite(s,tab));
    }
    if (!g.children.length) add(parent,'p','No matching sites.','ws-muted');
  }
  function repoPanel(parent) {
    const list = rows('repositories'); const p = panel(parent,'Repository workspace');
    add(p,'p','Import repository records or add a public GitHub repository.','ws-muted');
    const input = field(p,'GitHub owner/repository','owner/repository');
    button(p,'Add public repository',async () => {
      if (!/^[\w.-]+\/[\w.-]+$/.test(input.value.trim())) return;
      const name = input.value.trim();
      try {
        const res = await fetch('https://api.github.com/repos/' + name); if (!res.ok) throw Error('GitHub returned ' + res.status);
        const data = await res.json(); if (!data.html_url) throw Error('Repository unavailable');
        const all = rows('repositories').filter(r => r.url !== data.html_url);
        importData({source:'repositories',rows:[...all,{name:data.full_name,url:data.html_url,updated:data.updated_at,description:data.description}]});
        event('Added repository ' + data.full_name);
      } catch (e) { status.textContent = e.message; }
    });
    const g = grid(parent);
    for (const r of list.filter(r => matches(r.name))) {
      const c = card(g,r.name,r.description || 'Repository'); link(c,'Open GitHub ↗',r.url);
      button(c,'Recent activity',() => {
        showDialog(r.name); const a = panel(body,'Recent commits');
        if (r.commits) table(a,r.commits,['date','message','url']);
        else add(a,'p','Loading public GitHub commits…','ws-muted');
        const match = String(r.url || '').match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/?$/);
        if (!match) { a.replaceChildren(); add(a,'p','A GitHub repository URL is required.'); return; }
        fetch('https://api.github.com/repos/' + match[1] + '/' + match[2] + '/commits?per_page=10')
          .then(res => { if (!res.ok) throw Error('GitHub returned ' + res.status); return res.json(); })
          .then(data => { a.replaceChildren(); add(a,'h2','Recent commits'); for (const x of data) { const row = add(a,'div','','ws-row'); link(row,x.commit?.message?.split('\n')[0] || x.sha,x.html_url); add(row,'p',fmt(x.commit?.committer?.date),'ws-muted'); } })
          .catch(e => { a.replaceChildren(); add(a,'p',e.message,'ws-muted'); });
      });
    }
  }
  function sourcesPanel(parent) {
    const p = panel(parent,'Data sources');
    add(p,'p','Import JSON records or configure a publicly readable JSON feed. Refresh runs while this page is open.','ws-muted');
    const file = document.createElement('input'); file.type = 'file'; file.accept = '.json,application/json'; p.append(file);
    file.onchange = async () => { try { if (file.files[0]) importData(JSON.parse(await file.files[0].text())); } catch (e) { status.textContent = e.message; } };
    button(p,'Download format example',() => download('skm-feed-example.json',JSON.stringify({source:'gsc',updatedAt:null,rows:[]},null,2)));
    const url = field(p,'Feed URL','https://example.com/report.json','url');
    const interval = field(p,'Refresh interval in minutes','60','number'); interval.value = '60'; interval.min = '5';
    button(p,'Add feed',() => {
      try { const u = new URL(url.value); if (!['https:','http:'].includes(u.protocol)) throw Error('Use an HTTP URL.');
        state.feeds.push({url:u.href,minutes:Math.max(5,Number(interval.value) || 60),enabled:true}); save(); event('Added a data feed'); render();
      } catch (e) { status.textContent = e.message; }
    });
    for (const f of state.feeds) {
      const row = add(p,'div','','ws-row'); add(row,'p',f.url); add(row,'p',f.error || 'Checked ' + fmt(f.checkedAt),'ws-muted');
      const label = add(row,'label','Auto refresh '), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = f.enabled; label.append(cb);
      cb.onchange = () => { f.enabled = cb.checked; save(); };
      button(row,'Refresh now',async () => { await refreshFeed(f); render(); });
      button(row,'Remove feed',() => { f.enabled = false; state.feeds = state.feeds.filter(x => x !== f); save(); render(); });
    }
    const g = grid(parent);
    for (const [kind, data] of Object.entries(state.records)) {
      const c = card(g,kind,'Received ' + fmt(data.receivedAt)); add(c,'p','Source updated · ' + fmt(data.sourceUpdatedAt),'ws-muted');
      add(c,'p',data.rows.length + ' records');
      button(c,'View records',() => { showDialog(kind); const fields = [...new Set(data.rows.slice(0,20).flatMap(r => Object.keys(r)))].slice(0,8); table(body,data.rows.slice(0,200),fields); });
      button(c,'Export JSON',() => download(kind + '.json',JSON.stringify({source:kind,rows:data.rows,updatedAt:data.sourceUpdatedAt},null,2)));
    }
  }
  function searchDialog() {
    showDialog('Search workspace'); const input = field(body,'Search','Sites, tasks, knowledge…'); const results = add(body,'div');
    function draw() {
      results.replaceChildren(); const q = input.value.toLowerCase();
      for (const s of sites().filter(s => String(s.name).toLowerCase().includes(q)).slice(0,30)) button(results,'Site · ' + s.name,() => openSite(s));
      for (const t of state.tasks.filter(t => t.title.toLowerCase().includes(q)).slice(0,20)) button(results,'Task · ' + t.title,() => { dialog.close(); navigate('Operations'); });
      for (const r of rows('notion').filter(r => String(r.title).toLowerCase().includes(q)).slice(0,20)) link(results,'Notion · ' + r.title,r.url);
    }
    input.oninput = draw; draw(); input.focus();
  }
  function render() {
    applyPrefs(); drawNav(); content.replaceChildren();
    if (page === 'Overview') {
      const p = panel(content,'Daily briefing'); add(p,'p',state.events.slice(0,3).map(e => e.title).join(' · ') || 'No local activity recorded yet.','ws-muted');
      const g = grid(content);
      const metrics = { Sites: sites().length, Repositories: rows('repositories').length || '—', Tasks: state.tasks.filter(t => !t.done).length, Approvals: state.approvals.filter(t => !t.done).length };
      for (const [name,value] of Object.entries(metrics)) if (state.prefs.widgets.includes(name)) {
        const c = card(g,name); add(c,'div',String(value),'ws-number'); button(c,'Open',() => navigate(name === 'Sites' ? 'Sites' : name === 'Repositories' ? 'Repositories' : 'Operations'));
      }
      const attention = panel(content,'Attention queue');
      for (const t of state.tasks.filter(t => !t.done).slice(0,8)) add(attention,'p',t.title + (t.scope ? ' · ' + t.scope : ''),'ws-row');
      if (!state.tasks.some(t => !t.done)) add(attention,'p','No open local tasks.','ws-muted');
      button(attention,'Review work',() => navigate('Operations'));
    } else if (page === 'Sites') {
      const p = panel(content,'Site directory'); const list = add(p,'div');
      const draw = () => { list.replaceChildren(); siteCards(list,sites()); };
      filterBar(p,'Filter sites',draw); draw();
      button(p,'Add site',() => {
        showDialog('Add site'); const name = field(body,'Site name'), domain = field(body,'Domain','example.com');
        button(body,'Save locally',() => { if (!name.value.trim()) return; const list = rows('sites'); state.records.sites = {rows:[...list,{name:name.value.trim(),domain:domain.value.trim()}],receivedAt:now()}; event('Added site ' + name.value); dialog.close(); render(); });
      });
      button(p,'Compare sites',() => { showDialog('Site comparison'); table(body,sites(),['name','domain','latestDeployment']); metricPanel(body,'gsc'); });
    } else if (page === 'Growth') {
      const p = panel(content,'Search performance'); metricPanel(p,'gsc');
      const a = panel(content,'Traffic & conversions'); metricPanel(a,'analytics');
      const opportunities = panel(content,'Content opportunities');
      const found = rows('gsc').filter(r => typeof r.impressions === 'number' && r.impressions > 0 && typeof r.clicks === 'number' && r.clicks/r.impressions < .02);
      add(opportunities,'p','Pages or queries with CTR below 2%, based on imported rows.','ws-muted');
      table(opportunities,found,['site','page','query','clicks','impressions']);
      for (const r of found.slice(0,20)) button(opportunities,'Add task · ' + (r.page || r.query || r.site),() => {
        state.tasks.push({title:'Review ' + (r.page || r.query || r.site),scope:r.site || '',done:false,priority:'Normal',date:now()}); event('Added SEO review task',r.site); render();
      });
    } else if (page === 'Repositories') repoPanel(content);
    else if (page === 'Operations') {
      collectionPanel(content,'tasks'); collectionPanel(content,'approvals'); collectionPanel(content,'incidents'); collectionPanel(content,'jobs');
      const p = panel(content,'Activity timeline'); table(p,state.events,['date','title','scope']);
      for (const k of ['activity','workflows','deployments']) { const x = panel(content,k); table(x,rows(k),['date','site','title','status','url']); }
    } else if (page === 'Marketing') {
      collectionPanel(content,'drafts');
      const p = panel(content,'Site marketing workspaces'); siteCards(p,sites());
      const a = panel(content,'Imported assets'); table(a,rows('marketing'),['site','type','title','url']);
    } else if (page === 'Knowledge') {
      collectionPanel(content,'decisions'); collectionPanel(content,'templates');
      const p = panel(content,'Knowledge vault'); table(p,rows('knowledge').concat(rows('notion')),['title','site','url']);
      const b = panel(content,'Bookmarks'); const title = field(b,'Title'), url = field(b,'URL','','url');
      button(b,'Save bookmark',() => { try { const u = new URL(url.value); if (!['https:','http:'].includes(u.protocol)) return; state.bookmarks.push({title:title.value || u.hostname,url:u.href}); save(); render(); } catch {} });
      state.bookmarks.forEach(x => link(b,x.title,x.url));
    } else if (page === 'Sources') { sourcesPanel(content); const p = panel(content,'Cloudflare resources'); add(p,'p',cf ? 'Saved snapshot · ' + fmt(cf.generatedAt) : 'Snapshot unavailable','ws-muted'); table(p,(cf?.workers || []).map(w => ({name:w.id,modified:w.modified})),['name','modified']); }
    else if (page === 'Settings') {
      const p = panel(content,'Personal workspace');
      const density = add(p,'label',' Compact cards '), compact = document.createElement('input');
      compact.type = 'checkbox'; compact.checked = !!state.prefs.compact; density.append(compact);
      compact.onchange = () => { state.prefs.compact = compact.checked; save(); applyPrefs(); };
      const hoverLabel = add(p,'label',' Card hover effects '), hover = document.createElement('input');
      hover.type = 'checkbox'; hover.checked = !!state.prefs.hover; hoverLabel.append(hover);
      hover.onchange = () => { state.prefs.hover = hover.checked; save(); applyPrefs(); };
      const l = add(p,'label','Theme '), select = add(l,'select');
      for (const v of ['light','dark']) { const o = add(select,'option',v); o.value = v; } select.value = state.prefs.theme;
      select.onchange = () => { state.prefs.theme = select.value; save(); applyPrefs(); };
      for (const widget of ['Sites','Repositories','Tasks','Approvals']) {
        const label = add(p,'label',widget + ' '), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = state.prefs.widgets.includes(widget); label.append(cb);
        cb.onchange = () => { state.prefs.widgets = cb.checked ? [...state.prefs.widgets,widget] : state.prefs.widgets.filter(w => w !== widget); save(); };
      }
      button(p,'Export workspace JSON',() => download('skm-workspace.json',JSON.stringify(state,null,2)));
      sourcesPanel(content);
    }
  }
  // Additional workspace views use the same records and local preferences.
  pages.push('Compare','Reports');
  const baseRender = render;
  const baseOpenSite = openSite;
  const baseSearch = searchDialog;
  const baseSources = sourcesPanel;
  const originalAllowed = ['indexing','availability','agents','pullRequests','releases','campaigns','audiences','assets','attribution','sops','decisions','templates','notifications'];
  const extras = Object.fromEntries(originalAllowed.map(k => [k,[]]));
  function sourceTable(parent,kind,fields) {
    const p=panel(parent,kind[0].toUpperCase()+kind.slice(1));
    const data=rows(kind);
    add(p,'p',state.records[kind] ? 'Received '+fmt(state.records[kind].receivedAt) : 'No records imported.','ws-muted');
    table(p,data,fields);
    return p;
  }
  function freshness(parent) {
    const p=panel(parent,'Data freshness');
    for(const [kind,data] of Object.entries(state.records)){
      const age=Date.now()-Date.parse(data.sourceUpdatedAt || data.receivedAt);
      add(p,'p',kind+' · '+data.rows.length+' records · '+(age>86400000?'Older than 24 hours':'Received '+fmt(data.receivedAt)),'ws-row');
    }
    if(!Object.keys(state.records).length)add(p,'p','No imported datasets yet.','ws-muted');
    if(cf)add(p,'p','Cloudflare snapshot · '+fmt(cf.generatedAt),'ws-row');
  }
  function compareView(parent) {
    const p=panel(parent,'Compare sites'); const all=sites();
    function picker(label){const l=add(p,'label',label+' '), s=add(l,'select'); for(const x of all){const o=add(s,'option',x.name);o.value=x.name;}return s;}
    const a=picker('First site'),b=picker('Second site');if(all.length>1)b.selectedIndex=1;
    const result=add(p,'div');
    function draw(){result.replaceChildren();const selected=[a.value,b.value].map(n=>all.find(s=>s.name===n)).filter(Boolean);
      table(result,selected,['name','domain','latestDeployment','lifecycle']);
      for(const s of selected){const section=panel(result,s.name);metricPanel(section,'gsc',s.name);metricPanel(section,'analytics',s.name);button(section,'Open site',()=>openSite(s));}
    }
    a.onchange=b.onchange=draw;draw();
  }
  function knowledgeExtras(parent){
    sourceTable(parent,'sops',['title','site','url']);
    sourceTable(parent,'decisions',['title','site','date']);
    sourceTable(parent,'templates',['title','site','url']);
  }
  const extendedRender = render;
  render=function(){
    extendedRender();
    if(page==='Compare')compareView(content);
    if(page==='Reports'){
      freshness(content);
      for(const [kind,data] of Object.entries(state.records)){
        const p=panel(content,kind+' report');
        const fields=[...new Set(data.rows.slice(0,50).flatMap(r=>Object.keys(r)))].slice(0,8);
        table(p,data.rows.slice(0,500),fields);
        button(p,'Export full JSON',()=>download(kind+'.json',JSON.stringify({source:kind,rows:data.rows,updatedAt:data.sourceUpdatedAt},null,2)));
      }
    }
    if(page==='Growth'){
      sourceTable(content,'indexing',['site','page','date','status']);
      const ranked=rows('gsc').filter(r=>typeof r.position==='number'&&r.query);
      const p=panel(content,'Keyword positions');table(p,ranked,['site','query','date','position','clicks']);
      const pages=rows('gsc').filter(r=>r.page);const cp=panel(content,'Page performance');table(cp,pages,['site','page','date','clicks','impressions']);
    }
    if(page==='Operations'){
      sourceTable(content,'agents',['name','site','assignment','status']);
      sourceTable(content,'pullRequests',['repository','title','status','url']);
      sourceTable(content,'notifications',['title','site','date']);
      const p=panel(content,'Automation calendar');table(p,rows('jobs'),['title','site','schedule','nextRun']);
    }
    if(page==='Marketing'){
      sourceTable(content,'campaigns',['title','site','start','status']);
      sourceTable(content,'audiences',['title','site','segment','channel']);
      sourceTable(content,'assets',['title','site','type','url']);
      sourceTable(content,'attribution',['site','campaign','date','conversions','revenue']);
    }
    if(page==='Knowledge')knowledgeExtras(content);
    if(page==='Sources'){
      const p=panel(content,'Connector directory');
      add(p,'p','Supported imports use the source names shown below. Provider connections require a compatible feed.','ws-muted');
      const g=grid(p);
      for(const name of ['Cloudflare','GitHub','GSC','GA4','Vercel','Sheets','Supabase','Notion']){
        const c=card(g,name);add(c,'p',name==='Cloudflare'&&cf?'Saved snapshot available':'Import or feed configuration','ws-muted');
      }
      freshness(content);
    }
  };
  openSite=function(site,tab='Overview'){
    baseOpenSite(site,tab);
    const tabs=body.querySelector('.ws-tabs'), area=body.querySelector('.ws-panel');
    if(!tabs||!area)return;
    for(const name of ['Profile','Indexing','Activity']){
      button(tabs,name,()=>{
        tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',String(b.textContent===name)));
        area.replaceChildren();add(area,'h3',name);
        if(name==='Indexing')table(area,rows('indexing',site.name),['page','date','status']);
        if(name==='Activity')table(area,state.events.filter(e=>e.scope===site.name).concat(rows('activity',site.name)),['date','title']);
        if(name==='Profile'){
          const existing=state.notes.find(n=>n.site===site.name&&n.kind==='profile') || {};
          const purpose=field(area,'Purpose',existing.purpose||'');purpose.value=existing.purpose||'';
          const audience=field(area,'Audience',existing.audience||'');audience.value=existing.audience||'';
          const lifecycle=add(area,'select');for(const v of ['Planning','Building','Live','Maintenance','Archived']){const o=add(lifecycle,'option',v);o.value=v;}
          lifecycle.value=existing.lifecycle||'Live';
          button(area,'Save profile locally',()=>{
            const record={site:site.name,kind:'profile',purpose:purpose.value,audience:audience.value,lifecycle:lifecycle.value};
            if(existing.site)Object.assign(existing,record);else state.notes.push(record);
            event('Updated site profile',site.name);
          });
        }
      });
    }
  };
  // Allow additional reporting datasets in the import format.
  const importBase=importData;
  importData=function(data,redraw=true){
    if(originalAllowed.includes(data?.source)){
      if(!Array.isArray(data.rows)||data.rows.length>10000||data.rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error('Expected an array of records.');
      state.records[data.source]={rows:data.rows,receivedAt:now(),sourceUpdatedAt:data.updatedAt||null};
      save();if(redraw){event('Imported '+data.source);render();}return;
    }
    return importBase(data,redraw);
  };
  sourcesPanel=function(parent){
    baseSources(parent);
    const p=panel(parent,'Data mapping guide');
    add(p,'p','Use source, rows and optional updatedAt in each JSON file. Site-specific rows use the exact site name in the site field.','ws-muted');
    add(p,'p','Additional sources · '+originalAllowed.join(', '));
    for(const [kind,data] of Object.entries(state.records)){
      const invalid=data.rows.filter(r=>!r.site && ['gsc','analytics','indexing'].includes(kind)).length;
      if(invalid)add(p,'p',kind+' · '+invalid+' rows have no site name','ws-row');
    }
  };

  const coreRender=render;
  function localEditor(parent,title,fields,onSave){
    const p=panel(parent,title), inputs={};
    for(const [key,label] of fields){inputs[key]=field(p,label);}
    button(p,'Save locally',()=>{const values=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]));onSave(values);});
  }
  function siteLinks(parent){
    localEditor(parent,'Link an item to a site',[['site','Exact site name'],['provider','Provider'],['name','Item name'],['url','Item URL']],v=>{
      try{const u=new URL(v.url);if(!['https:','http:'].includes(u.protocol)||!v.site)return;
        state.links.push({...v,url:u.href});event('Linked '+(v.name||u.hostname),v.site);render();
      }catch{status.textContent='Enter a valid item URL.';}
    });
    const p=panel(parent,'Site relationship registry');
    for(const l of state.links){const row=add(p,'div','','ws-row');add(row,'strong',l.site+' · '+l.provider+' · '+l.name+' ');link(row,'Open item ↗',l.url);
      button(row,'Edit',()=>{showDialog('Edit local relationship');const input=field(body,'URL',l.url,'url');input.value=l.url;
        button(body,'Save',()=>{try{const u=new URL(input.value);if(!['https:','http:'].includes(u.protocol))return;l.url=u.href;event('Updated relationship',l.site);dialog.close();render();}catch{}});});}
  }
  function savedViews(parent){
    const p=panel(parent,'Saved workspace views');const title=field(p,'View name');
    const s=add(p,'select');for(const n of pages){const o=add(s,'option',n);o.value=n;}
    button(p,'Save view',()=>{if(!title.value.trim())return;state.savedViews.push({title:title.value.trim(),page:s.value});save();render();});
    for(const v of state.savedViews)button(p,v.title,()=>navigate(v.page));
  }
  function reviewApprovals(parent){
    const p=panel(parent,'Approval inbox');const pending=state.approvals.filter(r=>!r.done);
    if(!pending.length)add(p,'p','No pending local approvals.','ws-muted');
    for(const r of pending){const row=add(p,'div','','ws-row');add(row,'strong',r.title);add(row,'p',r.detail||'','ws-muted');
      for(const decision of ['Approved','Rejected'])button(row,decision,()=>{r.done=true;r.decision=decision;r.reviewedAt=now();event(decision+' · '+r.title,r.scope);render();});}
  }
  function taskDependencies(parent){
    const p=panel(parent,'Task dependencies');
    const a=add(p,'select'),b=add(p,'select');
    for(const t of state.tasks){for(const s of [a,b]){const o=add(s,'option',t.title);o.value=t.id||t.title;}}
    button(p,'Add dependency',()=>{if(!a.value||a.value===b.value)return;state.notes.push({kind:'dependency',task:a.value,requires:b.value});save();render();});
    for(const n of state.notes.filter(n=>n.kind==='dependency')){
      const task=state.tasks.find(t=>(t.id||t.title)===n.task),required=state.tasks.find(t=>(t.id||t.title)===n.requires);
      if(task&&required)add(p,'p',task.title+' → '+required.title+(required.done?' · Ready':' · Waiting'),'ws-row');
    }
  }
  function qualityReport(parent){
    const p=panel(parent,'Data quality');
    for(const [kind,data] of Object.entries(state.records)){
      const missing=data.rows.filter(r=>!Object.keys(r).length || (['gsc','analytics','indexing'].includes(kind)&&!r.site)).length;
      add(p,'p',kind+' · '+data.rows.length+' records · '+missing+' incomplete','ws-row');
    }
  }
  function fieldMapping(parent){
    const p=panel(parent,'Field mapping');const kind=add(p,'select');
    for(const k of Object.keys(state.records)){const o=add(kind,'option',k);o.value=k;}
    const from=field(p,'Existing field'),to=field(p,'Destination field');
    button(p,'Apply mapping to local copy',()=>{
      if(!kind.value||!from.value.trim()||!to.value.trim())return;
      const data=state.records[kind.value];let mapped=0;
      data.rows=data.rows.map(r=>{if(!(from.value in r))return r; mapped++;return {...r,[to.value]:r[from.value]};});
      event('Mapped '+mapped+' fields in '+kind.value);render();
    });
  }
  function healthPanel(parent){
    const p=panel(parent,'Portfolio coverage');
    add(p,'p','Coverage reflects available records, not a site health guarantee.','ws-muted');
    const g=grid(p);
    for(const [label,kind] of [['Search coverage','gsc'],['Traffic coverage','analytics'],['Deployment coverage','deployments']]){
      const covered=new Set(rows(kind).map(r=>String(r.site||'').toLowerCase()).filter(Boolean));
      const c=card(g,label);add(c,'div',covered.size+' sites','ws-number');
    }
  }
  function downloadBrief(parent){
    const p=panel(parent,'Daily briefing');
    const open=state.tasks.filter(t=>!t.done),approvals=state.approvals.filter(t=>!t.done);
    const lines=['Open tasks · '+open.length,'Pending approvals · '+approvals.length,...state.events.slice(0,5).map(e=>fmt(e.date)+' · '+e.title)];
    lines.forEach(l=>add(p,'p',l,'ws-row'));
    button(p,'Download briefing',()=>download('skm-briefing.txt',lines.join('\n'),'text/plain'));
  }
  render=function(){
    coreRender();
    if(page==='Overview'){downloadBrief(content);healthPanel(content);savedViews(content);}
    if(page==='Sites'){siteLinks(content);}
    if(page==='Operations'){reviewApprovals(content);taskDependencies(content);}
    if(page==='Sources'||page==='Settings'){qualityReport(content);fieldMapping(content);}
    if(page==='Knowledge')savedViews(content);
  };

  $('search').onclick = searchDialog; $('refresh').onclick = refresh;
  document.addEventListener('keydown',e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchDialog(); } });
  render(); refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 300000);
})();



