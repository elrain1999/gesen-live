(function(root, factory) {
  const api = factory();
  if (typeof module === 'object') module.exports = api;
  else root.RetroRing = api;
})(typeof globalThis === 'object' ? globalThis : this, function() {
  'use strict';
  const vampireTitles = new RegExp([
    /(?:ヴァ|バ)ンパイ[アヤ][\s・-]*(?:ハンター|セイ(?:ヴァ|バ)ー)|セイヴァー/,
    // The original Japanese title needs a title boundary or gameplay context.
    /(?:^|初代\s*|[\s【】\[\]「」『』(）)・/])(?:ヴァ|バ)ンパイ[アヤ](?=$|[\s]*[】\]」』)]|[\s・]*(?:初代|対戦|大会|配信|野試合|段位戦))/,
    /\b(?:dark[\s-]*stalkers(?:[\s:-]*[1-3])?|night[\s-]+warriors|vampire[\s-]+(?:hunter|saviou?r)(?:\s*(?:2|ii))?|vsav2?)\b/
  ].map(pattern=>pattern.source).join('|'), 'i');
  // Match game names rather than generic words such as "パズル" or "大会".
  const puzzleTitles = new RegExp([
    /テトリス|ビッ?グテト|ぷよぷよ|ぷよ通|ぱずるだま|パズルダマ/,
    /パズル[・\s]*(?:ボブル|ファイター)|パズファイ|ストリート[・\s]*ファイター[・\s]*パズル/,
    /クレオパトラ[・\s]*フォーチュン|マジカル[・\s]*ドロップ|マジドロ|戦球王|ソルダム|マネーアイドル[・\s]*エクスチェンジャー/,
    /\b(?:tetris|puyo[\s-]*puyo|puzzle[\s-]*(?:bobble|fighter)|bust[\s-]*a[\s-]*move|puzzle[\s-]*dama|street[\s-]*fighter[\s-]*puzzle)(?![a-z])/,
    /\b(?:spf2x|spf2t|cleopatra['’]?s?[\s-]*fortune|magical[\s-]*drop|soldam|money[\s-]*idol[\s-]*exchanger|money[\s-]*puzzle[\s-]*exchanger)(?![a-z])/
  ].map(pattern=>pattern.source).join('|'), 'i');
  const games = [
    ['garousp','餓狼伝説SPECIAL', /餓狼伝説\s*(?:special|スペシャル|sp\b)|ガロスペ|fatal\s+fury\s+special/i, 'fatalfury'],
    ['shinsam','真サムライスピリッツ', /真サム|真[・\s]*侍魂|\bsamurai\s+shodown\s*(?:ii|2)\b/i, 'samuraispirits'],
    ['third','ストリートファイターIII 3rd STRIKE', /街(?:霸|頭霸王)\s*3\.3|\bsfiii\s*3rd\b|3rd\s*strike|スト(?:リートファイター)?(?:III|3)(?:\s*3rd|サード)|ストIII|サード|\b3rd\b/i],
    ['cvs2','CAPCOM VS. SNK 2', /capcom\s*vs\.?\s*snk\s*2|カプエス\s*2|\bcvs\s*2\b/i],
    ['savior','ヴァンパイアシリーズ', vampireTitles],
    ['sf2','ストリートファイターIIシリーズ', /街(?:霸|頭霸王)\s*(?:2|II(?!I))|ストリートファイター(?:ii(?!i)|2(?!\d))|(?<![ァ-ヺー])(?:スパ|スト)(?:2(?!\d)|ii(?!i))|street fighter\s*ii(?!i)|super turbo|\bssf2x\b/i],
    ['hokuto','北斗の拳', /北斗の拳|hokuto no ken|fist of the north star/i],
    ['sfzero','ストリートファイターZEROシリーズ', /(?:ストリートファイター|(?<![ァ-ヺー])スト)\s*(?:zero|ゼロ)|\bstreet\s+fighter\s+(?:zero[123]?|alpha[123]?)(?![a-z0-9])|\b(?:zero[123]|sf[az][123])(?![a-z0-9])/i],
    ['kof','ザ・キング・オブ・ファイターズシリーズ', /拳皇|(?:ザ[・\s]*)?キング[・\s]*オブ[・\s]*ファイターズ|\b(?:the\s+)?king\s+of\s+fighters|\bkof(?:[\s'’.-]*(?:(?:19)?(?:9[4-9])|(?:20)?0[0-3]|1[1-5]|xi{1,3}|xiv|xv|neowave|maximum\s*impact)(?:um|fe|unlimited\s*match)?)?(?![a-z0-9])/i],
    ['guiltygear','ギルティギアシリーズ', /ギルティ[・\s]*ギア|\bguilty\s*gear|\bgg(?:xrd(?:\s*rev\s*[12])?|xx(?:\s*ac(?:pr)?)?|x|st|acpr)(?![a-z0-9])/i],
    ['fatalfury','餓狼伝説シリーズ', /餓狼伝説|餓狼\s*(?:mow|[-–\s]*garou)|\bfatal\s+fury\b|\bgarou\s*[:–-]?\s*mark\s+of\s+the\s+wolves|\breal[\s-]*bout(?:\s+special|\s*2)\b|リアル[\s・-]*バウト|\brb(?:sp|2|[\s・-]*special)\b/i],
    ['samuraispirits','サムライスピリッツシリーズ', /サムライ[・\s]*スピリッツ|\bsamurai\s+(?:shodown|spirits)\b|(?:零|三)サム/i],
    ['eneins','エヌアイン', /アカツキ|エヌ[・\s-]*アイン|アナスタシス|\bakatsuki\s*blitzkampf\b|\ben[\s‐‑–-]*eins\b|\banastasis\b/i],
    ['puzzle','パズル',puzzleTitles]
  ];
  // Only for deep links from the guide. Keep the 14 game buttons and classify() unchanged.
  const guideSeries = [
    ['worldheroes','ワールドヒーローズ',/ワールド[・\s]*ヒーローズ|ワーヒー|\bworld[ -]*heroes/i],
    ['axelcity','アクセルシティ',/アクセル[・\s]*シティ|\baxel[ -]*city/i],
    ['lastblade','月華の剣士',/月[華下]の剣士|月華[12二幕]|\b(?:the )?last[ -]*blade/i],
    ['asuka120','あすか120%',/(?:あすか|アスカ|asuka)\s*120/i],
    ['virtua','バーチャファイター',/バーチャファイター|\bvirtua[ -]*fighter|\bvf[1-5]/i],
    ['melty','MELTY BLOOD',/メルティブラッド|メルブラ|\bmelty[ -]*blood|\bmbaacc\b/i]
  ];
  // The longer Real Bout title can contain the entire Fatal Fury Special alias.
  const realBoutTitle = /(?:(?:リアル[\s・-]*バウト|\breal[\s-]*bout\b)(?:[\s・-]*special)?|\brb(?:sp|[\s・-]*special)?\b)[\s・:()\[\]【】-]*(?:餓狼伝説\s*(?:special|スペシャル|sp\b)|fatal\s+fury\s+special|ガロスペ)/gi;
  const classify = title => {
    const normalized = String(title || '').normalize('NFKC');
    const fatalFury = normalized.replace(realBoutTitle, ' ');
    const tags = new Set();
    for (const [id,,pattern,series] of games) {
      if (!pattern.test(id === 'garousp' ? fatalFury : normalized)) continue;
      tags.add(id);
      if (series) tags.add(series);
    }
    return games.map(([id])=>id).filter(id=>tags.has(id));
  };
  function safeUrl(value, platform, image=false) {
    try {
      const u = new URL(value);
      const hosts = image ? ['i.ytimg.com','static-cdn.jtvnw.net'] : platform === 'YouTube' ? ['www.youtube.com','youtube.com','youtu.be'] : ['www.twitch.tv','twitch.tv'];
      return u.protocol === 'https:' && !u.username && !u.password && hosts.includes(u.hostname) ? u.href : null;
    } catch { return null; }
  }
  function channels(input) {
    if (input?.schema_version !== 1 || !Array.isArray(input.channels)) throw new Error('チャンネル台帳の形式が不正です');
    const seen = new Set();
    return input.channels.filter(c => {
      if (!c || c.status !== 'approved_candidate' || !['YouTube','Twitch'].includes(c.platform) || typeof c.record_id !== 'string' || !c.record_id || seen.has(c.record_id) || !safeUrl(c.channel_url,c.platform)) return false;
      seen.add(c.record_id); return true;
    });
  }
  const liveMaxAge = 65 * 60000; // Hourly collection plus a short publishing grace period.
  function listed(channelId, stream) {
    const title = stream.title.normalize('NFKC');
    if (channelId === 'q3-sachansan') {
      if (!/q\s*3(?!\d)/i.test(title) || !classify(title).includes('cvs2')) return false;
      // 店舗対戦でも「家庭用発売記念」「オンライン化」「ファイコレの強豪」への言及がある。
      return !/ランクマ|ランク戦|steam|オンライン(?!化)|ネット対戦|家庭用(?!発売)|ファイコレ2?で(?:の)?対戦|fightcade|ranked|online/i.test(title);
    }
    if (channelId === 'algo-kojun') {
      const compact = title.replace(/\s/g,'');
      return compact.includes('アルゴ') && /ggxx/i.test(compact);
    }
    if (channelId === 'hekky') {
      const japan = new Date(Date.parse(stream.starts_at) + 9 * 3600000);
      return japan.getUTCDay() === 3 && /高円寺cube/i.test(title.replace(/\s/g,''));
    }
    if (channelId === 'retrohk') {
      return /retro\s*cup|復古[盃杯]/i.test(title) && !/分享會|creators? talk|訪談|interview/i.test(title) &&
        classify(title).some(game => ['third','sf2','kof'].includes(game));
    }
    return true;
  }

  function streams(snapshot, registered, now=Date.now(), {keepUnconfirmedLive=false}={}) {
    const byId = new Map(registered.map(c => [c.record_id,c]));
    const seen = new Set();
    return (Array.isArray(snapshot?.streams) ? snapshot.streams : []).filter(s => {
      const c = byId.get(s?.channel_id);
      const key = `${c?.platform}:${s?.id}`;
      if (!c || typeof s.id !== 'string' || !s.id || seen.has(key) || !['live','upcoming','archive'].includes(s.status) || !safeUrl(s.url,c.platform) || typeof s.title !== 'string' || !Number.isFinite(Date.parse(s.starts_at)) || !Number.isFinite(Date.parse(s.fetched_at))) return false;
      if (!listed(c.record_id,s)) return false;
      if (c.platform==='Twitch' && (s.status!=='live' || s.url!==c.channel_url ||
          !c.twitch_user_id || s.source_channel_id!==c.twitch_user_id || !/^\d+$/.test(s.id))) return false;
      const fetched = Date.parse(s.fetched_at);
      if (fetched>now+300000) return false;
      // Recent uploads may rotate out long before the archive window closes.
      if (s.status!=='archive' && now-fetched>86400000) return false;
      if (s.status==='archive' && now-Date.parse(s.starts_at)>30*86400000) return false;
      if (s.status==='live' && !keepUnconfirmedLive && now-Date.parse(s.fetched_at)>=liveMaxAge) return false;
      if (s.status==='upcoming' && Date.parse(s.ends_at || s.starts_at)<now) return false;
      seen.add(key); return true;
    }).map(s => ({...s, game: classify(s.title), stale: now-Date.parse(s.fetched_at)>3600000, channel:byId.get(s.channel_id)}));
  }
  function matches(channel, game, platform, query) {
    return (!platform || channel.platform === platform) && (!query || [channel.display_name,channel.youtube_handle,channel.channel_name,...(channel.venues||[]),...(channel.events||[])].join(' ').normalize('NFKC').toLowerCase().includes(query.normalize('NFKC').toLowerCase())) &&
      (!game || (channel.games||[]).some(({title})=>{
        const tags=classify(title);
        return game==='other' ? tags.length===0 : tags.includes(game);
      }));
  }
  // Group by stable registry IDs. Unlisted channels retain their own identity.
  const archiveGroups = [
    ['tobu','ゲームコーナー東部',['CH-04-000002','CH-04-000003']],
    ['sannomiya-algo','三宮アルゴ',['sannomiya-algo','algo-kojun']],
    ['P37-cube','高円寺CUBE',['P37-cube','hekky']],
    ['big-one','BIG-ONE2nd',['CH-11-000001','CH-11-000002','CH-11-000003','CH-11-000004','P11-YT-UCgu23ULKlHOtiQEfzZm4STA']],
    ['waiwai','富士見台ワイワイ',['CH-13-000004','CH-13-000013']],
    ['will','ゲームセンターWILL',['CH-13-000006','CH-13-000007','CH-13-000008']],
    ['sporan','新宿スポラン',['CH-13-000016','CH-13-000020','CH-13-000018']],
    ['tecnopolis','テクノポリス',['CH-15-000001','CH-15-000002']],
    ['athena','アテナ',['CH-27-000001','CH-27-000003','CH-27-000006','CH-27-000007','CH-27-000009','CH-27-000010','CH-27-000011','P11-YT-UCILsvs07_VpwKgHeWXwA5FA']],
    ['port24','ポート24',['CH-23-000001','CH-22-000001']],
    ['robot','ロボット深谷',['CH-11-000006','P11-YT-UCIJmJ1fRurSYiLpOFySxk0Q']],
    ['CH-17-000003','レジャラン加賀',['CH-17-000003']],
    ['CH-17-000001','レジャラン藤江',['CH-17-000001']],
    ['CH-23-000002','ゲームセンターBOX.Q3',['CH-23-000002','grgrpon3713','q3-sachansan']],
    ['P37-nanakuma','G-stage七隈',['P37-nanakuma','nanakuma-sub','zan1dot']],
    ['kohatsu','コーハツ',['CH-27-000029','CH-27-000014','CH-27-000015','CH-27-000016','CH-27-000018','CH-27-000019']],
    ['newton','大山ニュートン',['CH-13-000002','CH-13-000003','CH-13-000010']],
    ['fantasista','ファンタジスタ岡山',['CH-33-000001','CH-33-000002']],
    ['ace','津田沼エース',['CH-12-000001']],
    ['ikebukuro-gigo','池袋GiGO',['CH-13-000017']]
  ];
  // Only the published view uses this fallback. Collection and approval stay strict.
  const unknown = {record_id:'unclassified',platform:'YouTube',display_name:'未分類'};
  function archiveCatalog(registered) {
    const labels = new Map([['','すべてのチャンネル'],[unknown.record_id,unknown.display_name]]);
    const groups = new Map();
    for (const [id,label,members] of archiveGroups) {
      labels.set(id,label);
      for (const member of members) groups.set(member,groups.has(member) ? unknown.record_id : id);
    }
    for (const c of registered) {
      if (groups.has(c.record_id)) continue;
      groups.set(c.record_id,c.record_id);
      labels.set(c.record_id,c.display_name.replace(/（(?:資料表記|主催者告知の表記)）$/,''));
    }
    return {labels,groups};
  }

  function publicStreams(snapshot, registered, now=Date.now()) {
    const issues = [];
    const records = new Map(registered.map(c=>[c.record_id,c]));
    const owners = new Map();
    const verified = new Map();
    for (const r of Array.isArray(snapshot.resolutions) ? snapshot.resolutions : []) {
      if (r?.status==='verified' && r.handle && records.get(r.channel_id)?.youtube_handle===r.handle &&
          Number.isFinite(Date.parse(r.verified_at)) && Date.parse(r.verified_at)<=now+300000)
        verified.set(r.channel_id,r.youtube_channel_id);
    }
    for (const c of registered) {
      const id = c.youtube_channel_id || verified.get(c.record_id);
      if (/^UC[\w-]{22}$/.test(id)) owners.set(id,owners.has(id) ? null : c.record_id);
    }
    const seen = new Set();
    const input = (Array.isArray(snapshot.streams) ? snapshot.streams : []).map(row=>{
      if (row?.status!=='archive') return row;
      const {id,channel_id,source_channel_id} = row;
      const report = reason => issues.push({id,channel_id,source_channel_id,reason});
      if (!id) report('missing_video_id');
      else if (seen.has(id)) report('duplicate_video_id');
      seen.add(id);
      const record = records.get(channel_id);
      if (!source_channel_id && record) return row;
      const owner = owners.get(source_channel_id);
      if (owner && owner===channel_id) return row;
      if (owner && !record) {
        report('recovered_by_youtube_id');
        return {...row,channel_id:owner};
      }
      report(owner===null ? 'ambiguous_owner' : record ? 'owner_mismatch' : 'unknown_channel');
      return {...row,channel_id:unknown.record_id};
    });
    const rows = streams({streams:input},[...registered,unknown],now);
    return {rows,issues};
  }

  function archiveSummary(archives,catalog) {
    const counts = new Map();
    const assignments = new Map();
    const issues = [];
    const items = [];
    for (const row of archives) {
      if (assignments.has(row.id)) {
        issues.push({id:row.id,reason:'duplicate_video_id'});
        continue;
      }
      const group = catalog.groups.get(row.channel_id) || unknown.record_id;
      if (group===unknown.record_id) issues.push({id:row.id,channel_id:row.channel_id,reason:'unclassified'});
      assignments.set(row.id,group);
      counts.set(group,(counts.get(group)||0)+1);
      items.push(row);
    }
    const sum = [...counts.values()].reduce((a,b)=>a+b,0);
    const consistent = sum===items.length && [...counts.keys()].every(id=>catalog.labels.has(id));
    if (!consistent) issues.push({reason:'group_count_mismatch',videos:[...assignments]});
    return {items,counts,assignments,issues,sum,consistent};
  }
  const youtubeChannels = registered => registered.filter(c=>c.platform==='YouTube');
  // Only approved accounts with numeric IDs are enabled. Other historical Twitch entries stay inactive.
  const activeChannels = registered => registered.filter(c=>c.platform==='YouTube' ||
    (c.platform==='Twitch' && /^\d+$/.test(c.twitch_user_id) && c.channel_url==='https://www.twitch.tv/'+c.twitch_login));
  return {archiveCatalog,publicStreams,archiveSummary,archiveGroups,games,guideSeries,classify,safeUrl,channels,streams,matches,youtubeChannels,activeChannels,liveMaxAge};
});
