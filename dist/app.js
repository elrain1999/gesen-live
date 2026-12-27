(() => {
  'use strict';
  const M = window.RetroRing;
  const byId = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clock = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const formatTime = value => Number.isFinite(Date.parse(value)) ? clock.format(new Date(value)) : '未取得';
  const labels = {live:'ライブ',upcoming:'予定',archive:'最新アーカイブ'};
  const states = new Set(Object.keys(labels));
  const games = new Set();
  const snapshotPreview = window.RETRO_RING_OFFLINE_SNAPSHOT;
  const multiLive = byId('multi-live');
  if (multiLive) {
    // Standalone previews have no multi.html; keep their strict CSP intact.
    multiLive.hidden = Boolean(snapshotPreview);
    if (!snapshotPreview) multiLive.addEventListener('click', () => window.open('multi.html','_blank','noopener,noreferrer'));
  }
  if (!snapshotPreview) {
    const banner = byId('top-banner');
    const sources = banner.dataset.sources.split(/\s+/).filter(Boolean);
    if (sources.length) {
      banner.addEventListener('load', () => {
        banner.hidden = false;
        banner.parentElement.classList.add('banner-ready');
      }, {once:true});
      banner.src = sources[Math.floor(Math.random() * sources.length)];
    }
  }
  let snapshot = snapshotPreview || {};
  let error = '';
  let registered;
  try { registered = M.activeChannels(M.channels(window.CHANNEL_DATA)); }
  catch { byId('fetch-status').textContent='配信元一覧を読み込めませんでした。'; return; }

  const gamePanel = byId('games');
  const archiveSearch = byId('archive-search');
  const groupPanel = byId('archive-groups');
  const groupToggle = byId('groups-toggle');
  const catalog = M.archiveCatalog(registered);
  const choices = catalog.labels;
  const byName = new Intl.Collator('ja');
  const groupButtons = new Map();
  const selectedGroups = new Set();
  const clearSeries = byId('series-clear');
  let series;
  function resetSeries(){
    if(!series)return;
    series=undefined;
    const url=new URL(location.href);
    url.searchParams.delete('game');
    history.replaceState(null,'',url);
  }
  clearSeries.onclick=()=>{resetSeries();render();byId('games-toggle').focus();};
  if (!snapshotPreview) {
    const params = new URLSearchParams(location.search);
    const state = params.get("state");
    if (Object.hasOwn(labels,state)) { states.clear(); states.add(state); }
    const game = params.get("game");
    if (M.games.some(([id])=>id===game)) games.add(game);
    else series=M.guideSeries.find(([id])=>id===game);
    for (const id of params.getAll("group")) if (id && choices.has(id)) selectedGroups.add(id);
  }
  for (const [id,label] of choices) {
    const button = document.createElement('button');
    button.dataset.group = id;
    const name = document.createElement('span');
    name.textContent = label;
    const count = document.createElement('span');
    button.append(name,count);
    groupButtons.set(id,{button,count});
    groupPanel.append(button);
  }
  function updateGroupCounts({counts,items,consistent}) {
    const total = id => id ? counts.get(id) || 0 : items.length;
    const ids = [...choices.keys()].filter(Boolean).sort((a,b)=>
      total(b)-total(a) || byName.compare(choices.get(a),choices.get(b)) || a.localeCompare(b));
    ids.unshift('');
    ids.forEach((id,index)=>{
      const {button,count} = groupButtons.get(id);
      button.hidden = !selectedGroups.has(id) && consistent && !!id && !total(id);
      const text = total(id)+'件';
      if (count.textContent !== text) count.textContent = text;
      const current = groupPanel.children[index];
      if (current !== button) groupPanel.insertBefore(button,current);
    });
  }
  groupToggle.onclick = () => {
    groupPanel.hidden = !groupPanel.hidden;
    groupToggle.setAttribute('aria-expanded',String(!groupPanel.hidden));
  };
  groupPanel.addEventListener('click',event=>{
    const id = event.target.closest('button[data-group]')?.dataset.group;
    if (id === undefined) return;
    if (id) toggle(selectedGroups,id);
    else selectedGroups.clear();
    render();
  });
  const searchText = text => text.normalize('NFKC').toLowerCase();
  for (const [id,label] of [['','すべて'],...M.games]) {
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.game = id;
    gamePanel.append(button);
  }
  function toggle(selection, value) {
    if (selection.has(value)) selection.delete(value);
    else selection.add(value);
  }
  byId('states').addEventListener('click', event => {
    if (!event.target.matches('[data-state]')) return;
    toggle(states,event.target.dataset.state);
    render();
  });
  gamePanel.addEventListener('click', event => {
    if (!event.target.matches('[data-game]')) return;
    resetSeries();
    const game = event.target.dataset.game;
    if (game) toggle(games,game);
    else games.clear();
    render();
  });
  byId('games-toggle').onclick = event => {
    gamePanel.hidden = !gamePanel.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!gamePanel.hidden));
  };
  const sortToggle=byId('sort');
  const sortOptions=byId('sort-options');
  let sort='viewers';
  function showSort(open){
    sortOptions.hidden=!open;
    sortToggle.setAttribute('aria-expanded',String(open));
  }
  sortToggle.onclick=()=>showSort(sortOptions.hidden);
  for(const option of sortOptions.children){
    option.onclick=()=>{
      sort=option.dataset.sort;
      sortToggle.textContent=option.textContent;
      for(const button of sortOptions.children)button.setAttribute('aria-pressed',String(button===option));
      showSort(false);
      sortToggle.focus({preventScroll:true});
      render();
    };
  }
  archiveSearch.addEventListener('input', render);
  byId('results').addEventListener('error', event => {
    if(event.target.matches('img')) event.target.hidden=true;
  },true);
  function hasViewers(item) {
    return Number.isSafeInteger(item.concurrent_viewers) && item.concurrent_viewers >= 0;
  }
  function viewerTotal(items) {
    const known = items.filter(hasViewers);
    const sum = known.reduce((n,item)=>n+item.concurrent_viewers,0);
    const value = known.length ? sum.toLocaleString('ja-JP')+'人' : '不明';
    const partial = known.length && known.length < items.length ? '（判明分）' : '';
    return '<span class="viewer-total">合計 '+value+partial+'</span>';
  }
  function card(item) {
    const live = item.status === 'live';
    const platform = item.channel.platform;
    const name = platform==='Twitch' && item.broadcaster_name && item.broadcaster_name!==item.channel.display_name
      ? item.channel.display_name+'（'+item.broadcaster_name+'）' : item.channel.display_name;
    const image = M.safeUrl(item.thumbnail_url,platform,true);
    const viewers = hasViewers(item) ? item.concurrent_viewers.toLocaleString('ja-JP')+'人' : '不明';
    const uncertain = item.stale || error || item.fetched_at !== snapshot.generated_at;
    const badge = labels[item.status]+(live && uncertain ? '・要再確認' : '');
    return '<a class="card '+item.status+'" data-video="'+escape(item.id)+'" href="'+escape(M.safeUrl(item.url,platform))+'" target="_blank" rel="noopener noreferrer"><div class="thumb"><small>画像なし</small>'+
      (image ? '<img src="'+escape(image)+'" loading="lazy" alt="" referrerpolicy="no-referrer">' : '')+'<span class="badge">'+badge+'</span></div><div class="body"><h3>'+escape(item.title)+'</h3>'+
      '<p class="meta">'+escape(name)+' · '+escape(platform)+'</p><p class="meta">'+(item.status==='upcoming'?'配信予定：':'配信開始：')+formatTime(item.starts_at)+'</p>'+
      (live?'<p class="meta">同時視聴者数：'+viewers+'</p>':'')+'</div></a>';
  }
  const previousResults = new Map();
  function updateResults(container, html) {
    if (previousResults.get(container) === html) return;
    const focused = container.contains(document.activeElement) && document.activeElement.dataset.video;
    container.innerHTML = html;
    if (focused) Array.from(container.querySelectorAll('.card')).find(a=>a.dataset.video===focused)?.focus({preventScroll:true});
    previousResults.set(container, html);
  }
  function render() {
    for (const b of byId('states').children) b.setAttribute('aria-pressed',String(states.has(b.dataset.state)));
    for (const b of gamePanel.children) b.setAttribute('aria-pressed',String(b.dataset.game ? games.has(b.dataset.game) : !games.size && !series));
    byId('games-toggle').textContent=games.size?'ゲーム '+games.size:'ゲーム選択';
    clearSeries.hidden=!series;
    if(series){
      clearSeries.textContent=series[1]+' ×';
      clearSeries.setAttribute('aria-label',series[1]+'の絞り込みを解除');
    }
    byId('archive').hidden = !states.has('archive');
    const keywords = searchText(archiveSearch.value).trim().split(/\s+/).filter(Boolean);
    const now = Date.now();
    const provider = snapshot.providers?.YouTube?.status;
    const generated = Date.parse(snapshot.generated_at);
    const view = M.publicStreams(snapshot,registered,now);
    const rows=view.rows.filter(s=>states.has(s.status) && (!series || series[2].test(s.title.normalize('NFKC'))) && (!games.size || s.game.some(tag=>games.has(tag))));
    const stalled = snapshot.schema_version && now - generated >= M.liveMaxAge;
    let notice = stalled ? '更新が止まっています。現在のライブ配信状況は確認できません。' : error;
    if (!notice) {
      if (!snapshot.schema_version) notice = '配信情報を読み込み中…';
      else if (provider === 'partial') {
        const checks=snapshot.checks||[];
        const limited=checks.some(check=>check.status==='deferred');
        const failed=checks.some(check=>['error','unresolved_id'].includes(check.status));
        if (limited) notice = failed
          ? '取得エラーが発生し、一部の確認を見送りました。'
          : 'API制限により、一部の確認を見送りました。';
        else notice = '一部の配信情報を確認できませんでした。';
      }
      else if (provider !== 'ok') notice = '配信情報の更新に失敗しました。';
      else if (!Number.isFinite(generated) || generated > now + 300000) notice = '取得日時を確認できません。';
      else if (!rows.length && states.size && snapshot.checks?.some(check=>states.has(check.kind) && check.status!=='ok')) {
        notice = '一部の配信元は確認範囲が限られています。';
      }
    }
    if (states.has('live') && snapshot.providers?.Twitch?.status==='error')
      notice += (notice?' ':'')+'Twitchのライブ配信状況を確認できません。';
    byId('fetch-status').textContent = notice;
    byId('updated-time').textContent = (snapshotPreview?'固定プレビュー · ':'')+
      '最終確認 '+formatTime(snapshot.generated_at);
    byId('updated').hidden = false;
    const previousSuccess = byId('updated-success');
    previousSuccess.hidden = provider === 'ok' || !snapshot.last_success_at;
    previousSuccess.textContent = previousSuccess.hidden ? '' : '最終取得成功 '+formatTime(snapshot.last_success_at);
    function itemsFor(state) {
      return rows.filter(row=>{
        if (row.status !== state) return false;
        if (state !== 'archive') return true;
        if (!keywords.length) return true;
        const title = searchText(row.title);
        return keywords.every(keyword=>title.includes(keyword));
      }).sort((a,b)=>{
        if(state==='live' && sort==='viewers'){
          const difference=(b.concurrent_viewers??-1)-(a.concurrent_viewers??-1);
          if(difference) return difference;
        }
        const difference=Date.parse(b.starts_at)-Date.parse(a.starts_at);
        return (state==='upcoming' && sort==='viewers' ? -difference : difference) || a.id.localeCompare(b.id);
      });
    }
    const archiveRows=itemsFor('archive');
    const summary=M.archiveSummary([...rows.filter(row=>row.status!=='archive'),...archiveRows],catalog);
    const matchesGroup=row=>!selectedGroups.size||selectedGroups.has(summary.assignments.get(row.id));
    const currentHtml = ['live', 'upcoming'].map(state => {
      const items = itemsFor(state).filter(matchesGroup);
      return items.length ? '<section id="'+state+'"><h2>'+labels[state]+'<small>'+items.length+'件</small>'+(state==='live'?viewerTotal(items):'')+'</h2><div class="grid">'+items.map(card).join('')+'</div></section>' : '';
    }).join('');
    if (view.issues.length || summary.issues.length) console.warn('archive audit',view.issues,summary.issues);
    updateGroupCounts(summary);
    for (const b of groupPanel.children) b.setAttribute('aria-pressed',String(b.dataset.group ? selectedGroups.has(b.dataset.group) : !selectedGroups.size));
    const selection = selectedGroups.size > 1 ? selectedGroups.size+'件' : choices.get([...selectedGroups][0] || '');
    groupToggle.textContent = selectedGroups.size ? '店舗 '+selectedGroups.size : '配信店舗';
    groupToggle.setAttribute('aria-label','配信店舗・グループ（'+selection+'）');
    const archives = archiveRows.filter(matchesGroup);
    const noArchiveMatches = states.has('archive') && snapshot.schema_version && (keywords.length || selectedGroups.size) && !archives.length;
    byId('archive-count').textContent = archives.length+'件';
    updateResults(byId('current-results'), currentHtml);
    updateResults(byId('archive-cards'), noArchiveMatches
      ? '<p>条件に該当する最新アーカイブがありません。</p>' : archives.map(card).join(''));
    const empty = byId('empty-results');
    empty.hidden = Boolean(currentHtml || archives.length || noArchiveMatches);
    empty.textContent = empty.hidden ? '' : notice && states.size
      ? '現在の配信件数は未確認です。' : '条件に該当する配信情報がありません。';
  }
  render();
  if(snapshotPreview){
    const about=byId('offline-about');
    if(about){
      function navigate(){
        const show=location.hash==='#about';
        document.querySelector('main').hidden=show;about.hidden=!show;
        byId('header-meta').hidden=show;
        document.title=(show?'このサイトについて | ':'')+'ゲーセン対戦台LIVE';
        if(show)about.focus();
      }
      window.addEventListener('hashchange',navigate);navigate();
    }
    setInterval(render,60000);
    return;
  }
  let pending=false;
  async function refresh(){
    if(pending)return;
    pending=true;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try {
      const response=await fetch('streams.json',{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(!Number.isFinite(Date.parse(data?.generated_at)) || data?.schema_version!==1 || !Array.isArray(data.streams) || !Array.isArray(data.checks) || data.checks.some(c=>!c||typeof c!=='object'))throw Error();
      if(Number.isFinite(Date.parse(snapshot.generated_at))&&
        (Date.parse(data.generated_at)<Date.parse(snapshot.generated_at)||
         (snapshot.last_success_at&&!(Date.parse(data.last_success_at)>=Date.parse(snapshot.last_success_at)))))throw Error();
      snapshot=data;error='';
    } catch {error='配信情報を読み込めませんでした。';}
    finally {clearTimeout(timer);pending=false;render();}
  }
  refresh();
  setInterval(()=>{if(!document.hidden)refresh();},300000);
  setInterval(render,60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
})();
