// One JST frame definition for Worker dispatch, cache reuse and quota reservations.
const minute=60000;
const jstHour=time=>new Date(time+9*60*minute).getUTCHours();
const collectionInterval=time=>{
  const jst=new Date(time+9*60*minute),hour=jst.getUTCHours(),day=jst.getUTCDay();
  if(hour>=18)return 10;
  return (day===0||day===6)&&hour>=10?30:60;
};
const collectionSlot=time=>{
  const target=time-5*minute,interval=collectionInterval(target);
  const prefix=interval===60?'hour':interval===30?'half':'ten';
  return `${prefix}:${Math.floor(target/(interval*minute))}`;
};
module.exports={jstHour,collectionInterval,collectionSlot};
