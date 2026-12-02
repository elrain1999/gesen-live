// One shared frame definition for cache reuse, Worker freshness and quota reservations.
const jstHour=time=>new Date(time+9*3600000).getUTCHours();
const collectionSlot=time=>`${jstHour(time)<17?'hour':'ten'}:${Math.floor(time/(jstHour(time)<17?3600000:600000))}`;
module.exports={jstHour,collectionSlot};
