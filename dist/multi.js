(() => {
  'use strict';
  const M = window.RetroRing, byId = id => document.getElementById(id);
  const status = byId('multi-status'), picker = byId('picker');
  let registered;
  try { registered = M.activeChannels(M.channels(window.CHANNEL_DATA)); }
  catch { status.textContent = '配信元一覧を読み込めませんでした。'; return; }
  let snapshot = {}, error = '', pending = false, selected = null, apiPromise;
  const mobile = matchMedia('(max-width:540px)');
  const slots = [];
  function button(text, action) {
    const element = document.createElement('button');
    element.type = 'button'; element.textContent = text; element.onclick = action;
    return element;
  }
  function audio(slot) {
    if (!slot.ready) return;
    slot.player.setVolume(slot.volume);
    if (slot.muted) slot.player.mute(); else slot.player.unMute();
  }
  function audioLabel(slot) {
    slot.mute.textContent = slot.muted ? '音声OFF' : '音声ON';
    slot.mute.setAttribute('aria-label', `画面${slot.number}のミュート`);
    slot.mute.setAttribute('aria-pressed', String(slot.muted));
  }
  function captions(player) {
    // Apply again when YouTube makes the captions module available.
    try { player.setOption('captions', 'track', {}); } catch { /* Not all videos have captions. */ }
  }
  function wake(slot) {
    slot.root.classList.remove('quiet');
    clearTimeout(slot.timer);
    slot.timer = setTimeout(() => {
      if (slot.dragging) { wake(slot); return; }
      slot.root.classList.add('quiet');
    }, 4000);
  }
  function loadAPI() {
    if (window.YT?.Player) return Promise.resolve();
    if (apiPromise) return apiPromise;
    apiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(fail, 12000);
      function fail() {
        clearTimeout(timer); script.remove(); apiPromise = null;
        reject(Error('player unavailable'));
      }
      window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); resolve(); };
      script.onerror = fail;
      script.src = 'https://www.youtube.com/iframe_api';
      document.head.append(script);
    });
    return apiPromise;
  }
  function clear(slot) {
    slot.version++;
    slot.player?.destroy(); slot.player = null; slot.ready = false; slot.item = null;
    slot.holder.replaceChildren(); slot.overlay.hidden = true; slot.empty.hidden = false;
    slot.message.textContent = ''; slot.reveal.hidden = true;
  }
  async function assign(slot, item) {
    clear(slot); slot.item = item;
    const version = slot.version;
    slot.empty.hidden = true; slot.overlay.hidden = false; slot.reveal.hidden = false;
    slot.name.textContent = `${slot.number} · ${item.channel.display_name} — ${item.title}`;
    slot.message.textContent = 'プレイヤーを読み込み中…';
    wake(slot);
    try {
      await loadAPI();
      if (slot.version !== version) return;
      const frame = document.createElement('iframe');
      frame.title = item.title; frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      // Keep the page referrer: YouTube requires an origin for embedded playback.
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      const params = new URLSearchParams({enablejsapi:'1',origin:location.origin,playsinline:'1',autoplay:'1',mute:'1',cc_load_policy:'0'});
      frame.src = 'https://www.youtube.com/embed/' + item.id + '?' + params;
      slot.holder.replaceChildren(frame);
      slot.player = new window.YT.Player(frame, {events:{
        onReady: event => {
          if (slot.version !== version) return;
          slot.player = event.target; slot.ready = true; audio(slot); captions(event.target);
          if (slot.number === 4 && mobile.matches) event.target.pauseVideo();
          else event.target.playVideo();
          slot.message.textContent = '';
        },
        onApiChange: event => captions(event.target),
        onError: event => {
          if (slot.version !== version) return;
          slot.message.replaceChildren(document.createTextNode(`再生できません（${event.data}）。`));
          const link = document.createElement('a');
          link.href = 'https://www.youtube.com/watch?v=' + item.id;
          link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'YouTubeで開く';
          slot.message.append(link);
        },
        onAutoplayBlocked: () => { if (slot.version === version) slot.message.textContent = '映像内の再生ボタンを押してください。'; }
      }});
    } catch {
      if (slot.version === version) slot.message.textContent = 'プレイヤーを読み込めませんでした。「変更」から再選択してください。';
    }
  }
  function open(slot) {
    selected = slot;
    byId('picker-title').textContent = `画面${slot.number}のライブを選択`;
    byId('clear-slot').disabled = !slot.item;
    renderOptions(); picker.showModal();
  }
  for (let number = 1; number <= 4; number++) {
    const root = document.createElement('section'); root.className = 'slot';
    root.setAttribute('aria-label', `画面${number}`);
    const slot = {root, number, version:0, muted:true, volume:100};
    slot.holder = document.createElement('div'); slot.holder.className = 'player';
    slot.empty = button(`画面${number}：ライブを選択`, () => open(slot)); slot.empty.className = 'slot-empty';
    slot.overlay = document.createElement('div'); slot.overlay.className = 'slot-overlay'; slot.overlay.hidden = true;
    slot.name = document.createElement('p'); slot.name.className = 'slot-name';
    const actions = document.createElement('div'); actions.className = 'slot-actions';
    slot.mute = button('', () => { slot.muted = !slot.muted; audio(slot); audioLabel(slot); });
    audioLabel(slot);
    const label = document.createElement('label'); label.textContent = '音量';
    const volume = document.createElement('input'); volume.type = 'range'; volume.min = '0'; volume.max = '100'; volume.value = '100';
    volume.setAttribute('aria-label', `画面${number}の音量`);
    volume.oninput = () => { slot.volume = Number(volume.value); audio(slot); wake(slot); };
    volume.onpointerdown = () => { slot.dragging = true; };
    label.append(volume);
    actions.append(button('変更', () => open(slot)), slot.mute, label);
    slot.overlay.append(slot.name, actions);
    slot.message = document.createElement('p'); slot.message.className = 'slot-error'; slot.message.setAttribute('role','status');
    slot.reveal = button('操作を表示', () => wake(slot));
    slot.reveal.className = 'reveal-controls'; slot.reveal.hidden = true;
    slot.reveal.setAttribute('aria-label', `画面${number}の操作を表示`);
    root.append(slot.holder, slot.empty, slot.overlay, slot.message, slot.reveal);
    for (const type of ['pointermove','pointerdown','focusin','keydown']) root.addEventListener(type, event => {
      if (!event.target.closest?.('.reveal-controls')) wake(slot);
    });
    slots.push(slot); byId('slots').append(root);
  }
  for (const type of ['pointerup','pointercancel']) document.addEventListener(type, () => {
    for (const slot of slots) if (slot.dragging) { slot.dragging = false; wake(slot); }
  });
  mobile.addEventListener('change', () => {
    // Do not leave a hidden fourth player playing audio on portrait phones.
    const slot = slots[3];
    if (mobile.matches && slot.ready) slot.player.pauseVideo();
  });
  byId('picker-close').onclick = () => picker.close();
  byId('clear-slot').onclick = () => { clear(selected); picker.close(); };
  function renderOptions() {
    const rows = M.streams(snapshot,registered).filter(item => item.status === 'live' && /^[A-Za-z0-9_-]{11}$/.test(item.id))
      .sort((a,b) => (b.concurrent_viewers ?? -1) - (a.concurrent_viewers ?? -1) || Date.parse(b.starts_at)-Date.parse(a.starts_at) || a.id.localeCompare(b.id));
    byId('live-options').replaceChildren();
    byId('picker-empty').textContent = rows.length ? '' : '現在選択できるライブはありません。';
    for (const item of rows) {
      const option = button('', () => { assign(selected,item); picker.close(); }); option.className = 'live-option';
      const thumbnail = M.safeUrl(item.thumbnail_url,'YouTube',true);
      if (thumbnail) {
        const img = document.createElement('img'); img.src = thumbnail; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
        img.onerror = () => { img.hidden = true; }; option.append(img);
      }
      const text = document.createElement('span'); text.textContent = item.title;
      const channel = document.createElement('small'); channel.textContent = item.channel.display_name;
      text.append(channel); option.append(text); byId('live-options').append(option);
    }
    const stalled = snapshot.schema_version && Date.now()-Date.parse(snapshot.generated_at) >= M.liveMaxAge;
    status.textContent = stalled ? '更新が止まっています。現在のライブ配信状況は確認できません。' : error ||
      (!snapshot.schema_version ? '配信情報を読み込み中…' : snapshot.providers?.YouTube?.status !== 'ok' ? '一部の配信情報を確認できませんでした。' : '');
  }
  async function refresh() {
    if (pending) return;
    pending = true;
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(),12000);
    try {
      const response = await fetch('streams.json',{cache:'no-store',signal:controller.signal});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (data?.schema_version !== 1 || !Number.isFinite(Date.parse(data.generated_at)) || !Array.isArray(data.streams) ||
          !Array.isArray(data.checks) || data.checks.some(c => !c || typeof c !== 'object') ||
          (snapshot.generated_at && Date.parse(data.generated_at)<Date.parse(snapshot.generated_at)) ||
          (snapshot.last_success_at && !(Date.parse(data.last_success_at)>=Date.parse(snapshot.last_success_at)))) throw Error();
      snapshot = data; error = '';
    } catch { error = '配信情報を読み込めませんでした。'; }
    finally { clearTimeout(timer); pending = false; renderOptions(); }
  }
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); },300000);
  setInterval(renderOptions,60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
