// Called only by the Host binding. Credentials, account and time never come from the reader.
export function bindLiving(memory,{clock=Date.now,onCall=()=>{},purpose='owner-local'}={}){
 const generation=memory.generation,epoch=memory.epoch
 return q=>{
  const meta={generation,epoch,purpose,now:clock(),wake:q.wake,restricted:q.restricted,actionId:q.actionId}
  if(q.method==='action'&&q.actionId&& !q.actionId.startsWith(q.wake+':'))return {error:'invalid_receipt'}
  const result=memory.dispatch({...q,meta})
  onCall(q,result)
  return result
 }
}
