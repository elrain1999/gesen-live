// One shared frame definition for cache reuse, Worker freshness and quota reservations.
const jstHour=time=>new Date(time+9*3600000).getUTCHours();
const collectionSlot=time=>{
  const target=time-5*60000,hourly=jstHour(target)<18;
  return `${hourly?'hour':'quarter'}:${Math.floor(target/(hourly?3600000:900000))}`;
};
module.exports={jstHour,collectionSlot};
