// Manual preflight only. Never log an API URL, response body or key.
const M = require('../dist/model.js');
const channels = M.youtubeChannels(M.channels(require('../data/channels.public.json')));
async function verify() {
  if (!process.env.YOUTUBE_API_KEY) throw Error('YOUTUBE_API_KEY required');
  const seen = new Set(channels.map(c=>c.youtube_channel_id).filter(Boolean));
  for (const c of channels.filter(c=>!c.youtube_channel_id)) {
    const params = new URLSearchParams({part:'snippet',forHandle:c.youtube_handle});
    const response = await fetch('https://www.googleapis.com/youtube/v3/channels?'+params,
      {headers:{'X-Goog-Api-Key':process.env.YOUTUBE_API_KEY},redirect:'error',signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('HTTP '+response.status);
    const {items} = await response.json();
    const entry = items?.[0];
    const normalize = value => value?.normalize('NFC').toLowerCase();
    if (items?.length!==1 || !/^UC[\w-]{22}$/.test(entry.id) ||
        normalize(entry.snippet?.customUrl)!==normalize(c.youtube_handle) || seen.has(entry.id))
      throw Error('Unverified or duplicate '+c.record_id);
    seen.add(entry.id);
    console.log(c.record_id,c.youtube_handle,entry.id);
  }
}
verify().catch(err=>{console.error(err.message);process.exitCode=1;});
