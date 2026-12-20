
import {createLocalAstra} from "./component.mjs";
import {openWindowsProfile} from "./profile.mjs";
import {AstraError} from "./oauth.mjs";

export async function openLocalAstra() {
  const profile = await openWindowsProfile();
  const component = createLocalAstra(profile,{onError:info=>process.stderr.write(JSON.stringify({
    subsystem:"miss_lea_siwc",...info})+"\n")});
  // Renew even during quota pauses and periods with no eligible wake.
  const tick = () => component.refresh().catch(() => {});
  const maintenance = setInterval(tick,60_000);
  maintenance.unref();
  void tick();
  return {binding:component.binding, async close(){
    clearInterval(maintenance);
    await component.dispose();
    await profile.close();
  }};
}

export function bindLocalAstra(options, hostWorkerName, component) {
  const workers = options.workers;
  if (!Array.isArray(workers) || workers.filter(worker=>worker.name===hostWorkerName).length!==1) {
    throw new AstraError("local_host_worker_required");
  }
  if (workers.some(worker=>worker.serviceBindings?.LOCAL_ASTRA || worker.bindings?.LOCAL_ASTRA_CONTEXT)) {
    throw new AstraError("local_astra_binding_conflict");
  }
  return {...options,host:"127.0.0.1",workers:workers.map(worker=>worker.name!==hostWorkerName?worker:{
    ...worker,bindings:{...worker.bindings,LOCAL_ASTRA_CONTEXT:"owner-local"},
    serviceBindings:{...worker.serviceBindings,LOCAL_ASTRA:component.binding}
  })};
}
