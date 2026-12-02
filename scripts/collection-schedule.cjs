// One shared frame definition for cache reuse, Worker freshness and quota reservations.
const jstHour=time=>new Date(time+9*3600000).getUTCHours();
const collectionSlot=time=>{
  const target=time-3*60000,hourly=jstHour(target)<17;
  return `${hourly?'hour':'ten'}:${Math.floor(target/(hourly?3600000:600000))}`;
};
module.exports={jstHour,collectionSlot};
