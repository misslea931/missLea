// Use simulation time, independently of display refresh rate or audio latency.
export function contactGate(){
  const previous=new Map();
  return (key,time)=>{
    const last=previous.get(key);
    if(last!==undefined&&time>=last&&time-last<.045)return false;
    previous.set(key,time);
    return true;
  };
}
