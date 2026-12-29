(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  function save() {
    const query=params.toString();
    history.replaceState(null,'',location.pathname+(query?'?'+query:''));
  }
  const scope=document.querySelector('.scope');
  if(scope){
    const buttons=[...scope.querySelectorAll('button')];
    const maps=[...document.querySelectorAll('[data-map]')];
    const places=document.getElementById('places');
    function show() {
      const query=new URLSearchParams(location.search);
      const value=buttons.find(b=>b.dataset.scope===query.get('region'))?.dataset.scope||'全国';
      const current=maps.find(m=>m.dataset.map===value)||maps[0];
      for(const map of maps)map.hidden=map!==current;
      for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.scope===value));
      const near=location.hash.slice(1)||(query.get('region')==='海外'?'near-s36':'');
      const selected=[...current.querySelectorAll('.pin')].find(a=>a.hash==='#'+near);
      for(const cluster of document.querySelectorAll('.near')){
        cluster.classList.toggle('selected',Boolean(selected)&&cluster.id===near);
      }
      places.hidden=Boolean(selected);
      for(const section of places.querySelectorAll('section')){
        const r=section.dataset.region;
        section.hidden=value==='全国'?r==='海外':r!==value;
      }
    }
    function choose(region,hash=''){
      const url=new URL(location.href);
      url.hash=hash;
      url.searchParams.set('region',region);
      history.pushState(null,'',url);
      show();
    }
    scope.hidden=false;
    show();
    window.addEventListener('popstate',show);
    for(const button of buttons)button.onclick=()=>choose(button.dataset.scope);
    for(const pin of document.querySelectorAll('.pin[href^="#"]')){
      pin.onclick=event=>{
        if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        const zoom=pin.dataset.zoom;
        choose(zoom||pin.closest('[data-map]').dataset.map,zoom?'':pin.hash);
        if(zoom)scope.querySelector('[aria-pressed=true]').focus({preventScroll:true});
      };
    }
    return;
  }

  const root=document.getElementById('filters');
  const items=[...document.querySelectorAll('li[data-day]')];
  const filters={day:'曜日',area:'地域',venue:'店舗',game:'タイトル'};
  const selections={},controls=[],headings={};
  function element(parent,tag,text=''){
    const node=document.createElement(tag);
    node.textContent=text;
    parent.append(node);
    return node;
  }
  // One option per value. Within one facet use OR, across facets use AND.
  function group(rows,key) {
    const map=new Map();
    for(const row of rows){
      const value=key(row);
      if(!map.has(value))map.set(value,[]);
      map.get(value).push(row);
    }
    return [...map];
  }
  const popular=(a,b)=>b[1].length-a[1].length;
  // Shorten button text only. URL parameters and result rows retain the original labels.
  const shortTitles=new Map([
    ['ストリートファイター6','スト6'],
    ['ウルトラストリートファイターIV','ウル4'],
    ['ストリートファイターZERO3','ストZERO3'],
    ['ストリートファイターシリーズ','ストリートファイター']
  ]);
  function compact(key,label){
    return key==='game' ? shortTitles.get(label) || label : label;
  }
  function option(parent,key,label,values,rows){
    const btn=element(parent,'button');
    const selected=selections[key];
    element(btn,'span',compact(key,label));
    if(compact(key,label)!==label)btn.title=label;
    element(btn,'small',rows.length+'件');
    controls.push({btn,selected,values});
    btn.onclick=()=>{
      const remove=values.every(v=>selected.has(v));
      for(const v of values)remove?selected.delete(v):selected.add(v);
      update();
    };
  }
  const reset=element(root,'button','すべて解除');
  reset.className='reset-filters';
  const tabs=element(root,'div');
  tabs.className='tabs';
  const panels=[];
  for(const [key,label] of Object.entries(filters)){
    const valid=new Set(items.map(row=>row.dataset[key]));
    selections[key]=new Set(params.getAll(key).filter(v=>valid.has(v)));
    const toggle=element(tabs,'button',label);
    headings[key]=toggle;
    const panel=element(root,'div');
    panel.className='choices';
    panel.hidden=true;
    panel.id='options-'+key;
    toggle.setAttribute('aria-controls',panel.id);
    toggle.setAttribute('aria-expanded','false');
    panels.push({panel,toggle});
    toggle.onclick=()=>{
      const open=panel.hidden;
      for(const part of panels){
        part.panel.hidden=part.panel!==panel||!open;
        part.toggle.setAttribute('aria-expanded',String(!part.panel.hidden));
      }
    };
    const groups=group(items,r=>key==='game'&&r.dataset.series?r.dataset.series:r.dataset[key]);
    if(key!=='day')groups.sort(popular);
    for(const [value,rows] of groups){
      if(key==='game' && rows[0].dataset.series){
        const branch=element(panel,'div');
        branch.className='branch';
        const children=group(rows,r=>r.dataset.game).sort(popular);
        option(branch,key,value,children.map(([title])=>title),rows);
        const expand=element(branch,'button','▾');
        expand.setAttribute('aria-label',value+'の作品一覧');
        const tree=element(branch,'div');
        tree.className='tree';
        tree.hidden=!children.some(([title])=>selections[key].has(title));
        expand.setAttribute('aria-expanded',String(!tree.hidden));
        expand.onclick=()=>{
          tree.hidden=!tree.hidden;
          expand.setAttribute('aria-expanded',String(!tree.hidden));
        };
        for(const [title,subset] of children)
          option(tree,key,title===value?'シリーズ共通枠':title,[title],subset);
      }else{
        const name=key==='venue'?rows[0].querySelector('small a').textContent:
          key==='day'&&value!=='不定'?value+'曜日':value;
        option(panel,key,name,[value],rows);
      }
    }
  }
  const tags=element(root,'div');
  tags.className='filter-tags';
  const venues=new Map(items.map(row=>[row.dataset.venue,row.querySelector('small a').textContent]));
  reset.onclick=()=>{
    for(const set of Object.values(selections))set.clear();
    update();
  };
  function update(write=true) {
    tags.replaceChildren();
    for(const [key,label] of Object.entries(filters)){
      const set=selections[key];
      headings[key].textContent=label+(set.size?' ('+set.size+')':'');
      params.delete(key);
      for(const value of set){
        params.append(key,value);
        const name=key==='venue'?venues.get(value):key==='day'&&value!=='不定'?value+'曜日':value;
        const tag=element(tags,'button',compact(key,name)+' ×');
        tag.setAttribute('aria-label',label+'「'+name+'」を解除');
        tag.onclick=()=>{
          set.delete(value);
          update();
          headings[key].focus({preventScroll:true});
        };
      }
    }
    reset.disabled=!tags.childElementCount;
    if(write)save();
    for(const {btn,selected,values} of controls){
      const count=values.filter(v=>selected.has(v)).length;
      btn.setAttribute('aria-pressed',count===values.length?'true':count?'mixed':'false');
    }
    for(const row of items)
      row.hidden=Object.entries(selections).some(([k,s])=>s.size&&!s.has(row.dataset[k]));
    for(const section of document.querySelectorAll('.schedule'))
      section.hidden=!section.querySelector('li:not([hidden])');
    const count=items.filter(r=>!r.hidden).length;
    document.querySelector('output').textContent=count?count+'件 ／ 全'+items.length+'件':'該当なし。条件を変更してください。';
  }
  update(false);
  root.hidden=false;
})();
