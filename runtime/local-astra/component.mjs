
import {astraModel,astraModes,fixedEffort,inferenceDeadline,dreamDeadline} from "../src/astra-route.mjs";
import {AstraError,refreshSession} from "./oauth.mjs";
import {listModelChoices,requestDecision} from "./responses.mjs";

const minute = 60_000, hour = 60*minute;
const reviewCodes = new Set(["unexpected_completed_model_or_status","wrong_chatgpt_account"]);


function enabled(profile, mode) {
  const {session,modes,authorizedClientId,billing} = profile.value;
  // Older encrypted profiles stored the consent binding alongside billing metadata.
  return session?.refreshToken && (authorizedClientId??billing?.clientId)===session.clientId && modes?.includes(mode);
}

export function createLocalAstra(profile, {fetcher = fetch, now = Date.now, onError = () => {}} = {}) {
  let tail=Promise.resolve();
  let refreshing;
  let refreshRetryAt = 0;
  let catalog;
  let storageHealthy = true;

  async function save(change) {
    try {await profile.save(change);}
    catch {
      storageHealthy = false;
      throw new AstraError("local_profile_unavailable");
    }
  }

  async function refresh() {
    const {session} = profile.value;
    if (!storageHealthy || !session?.refreshToken || now() < session.refreshAt || now() < refreshRetryAt) return;
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try {
        const updated = await refreshSession(session, fetcher);
        await save(current => ({...current,session:updated}));
        refreshRetryAt = 0;
      } catch (error) {
        if (error.code === "sign_in_required" || error.code === "wrong_chatgpt_account") {
          const {clientId,subject} = session;
          await save(current => ({...current,session:{clientId,subject},billing:null,authorizedClientId:null,modes:[]}));
          catalog = undefined;
        }
        refreshRetryAt = now() + 5*minute;
        onError({code:error instanceof AstraError ? error.code : "refresh_transport"});
      }
    })();
    try {await refreshing;}
    finally {refreshing = undefined;}
  }

  async function readCatalog(mode, signal=AbortSignal.timeout(10_000), refreshCatalog=true) {
    if (!storageHealthy || !enabled(profile,mode)) throw new AstraError("astra_local_permission_required",403);
    await refresh();
    const session=profile.value.session;
    if (!enabled(profile,mode) || session.expiresAt<=now()+1000) throw new AstraError("astra_sign_in_required",401);
    if (refreshCatalog || catalog?.accessToken !== session.accessToken) {
      const models = await listModelChoices(session.accessToken,fetcher,signal);
      catalog = {accessToken:session.accessToken,models};
    }
    const pause=profile.value.pause;
    return {models:catalog.models, available:!pause?.requiresReview && !(pause?.retryAt>now()),
      ...(pause?.retryAt>now()?{retryAt:pause.retryAt}:{}), transport:"siwc_responses"};
  }

  function complete(job, callerSignal) {
    // Queue time counts against the caller's lease. Recheck consent, expiry
    // and quota when the operation reaches the head, not at enqueue time.
    const signal=AbortSignal.any([AbortSignal.timeout(job.mode==="dreaming"?dreamDeadline:inferenceDeadline),...(callerSignal?[callerSignal]:[])]);
    const task=tail.then(()=>{signal.throwIfAborted();return run(job,signal);});
    tail=task.catch(()=>{});
    return task;
  }
  async function run({mode,system,context,model=astraModel,effort="xhigh"}, signal) {
    if (!astraModes.includes(mode) || typeof model!=="string" || !fixedEffort(effort) || typeof system !== "string" || !system.length ||
        typeof context !== "string") {
      throw new AstraError("invalid_local_decision", 400);
    }
    if (!storageHealthy) throw new AstraError("local_profile_unavailable");
    if (!enabled(profile,mode)) throw new AstraError("astra_local_permission_required", 403);
    const paused = profile.value.pause;
    if (paused?.requiresReview) throw new AstraError(paused.reason, 403);
    if (paused?.retryAt > now()) throw new AstraError(paused.reason, paused.status, paused.retryAt);
    try {
      await refresh();
      const session = profile.value.session;
      if (!storageHealthy) throw new AstraError("local_profile_unavailable");
      if (!enabled(profile, mode)) throw new AstraError("astra_sign_in_required", 401);
      if (session.expiresAt <= now()+1000 || paused?.authRecovery && session.refreshAt<=now()) {
        throw new AstraError("astra_refresh_pending",503,refreshRetryAt);
      }
      signal.throwIfAborted();
      let choices=await readCatalog(mode,signal,false);
      if(!choices.models.some(row=>row.model===model && row.efforts.includes(effort)))choices=await readCatalog(mode,signal,true);
      if (!choices.models.some(row=>row.model===model && row.efforts.includes(effort))) {
        throw new AstraError("subscription_model_effort_unavailable",422);
      }
      // A restart while a request is in flight must not immediately resubmit it.
      await save(current => ({...current,pause:{reason:"astra_interrupted",status:503,retryAt:now()+inferenceDeadline,
        failures:paused?.failures ?? 0}}));
      signal.throwIfAborted();
      const result = await requestDecision(session.accessToken, {system,context,model,effort}, {fetcher,signal});
      signal.throwIfAborted();
      await save(current => ({...current,pause:null}));
      return result;
    } catch (cause) {
      const error = cause instanceof AstraError ? cause : new AstraError(signal.aborted ? "astra_deadline" : "astra_transport");
      // A malformed selection is a local rejection. It must not pause other
      // eligible model/effort choices or consume a request.
      if(error.code==="subscription_model_effort_unavailable")throw error;
      const failures = (paused?.failures ?? 0) + 1;
      const quota = error.status === 429;
      const previousSession = profile.value.session;
      const recoverAuth = !paused?.authRecovery && previousSession?.refreshToken &&
        ["astra_http_401","subscription_sharing_invalid_user"].includes(error.code);
      if([400,404,413,422].includes(error.status)&&!reviewCodes.has(error.code)){
        catalog=undefined;
        await save(current=>({...current,pause:null}));
        throw error;
      }
      const denied = !recoverAuth && ([401,403].includes(error.status)||reviewCodes.has(error.code));
      const delay = Math.min(hour,(quota?minute:1000)*2**Math.min(failures-1,12));
      const refreshAt = recoverAuth ? Math.max(now(),previousSession.refreshNotBefore??0) : 0;
      const retryAt = Math.max(error.retryAt>now()?error.retryAt:now()+delay,refreshAt);
      const status = recoverAuth ? 503 : error.status;
      onError({code:error.code,status,requestId:error.requestId,retryAt:denied ? undefined : retryAt});
      if (storageHealthy) await save(current => ({...current,
        ...(recoverAuth?{session:{...current.session,refreshAt}}:{}),pause:{reason:error.code,
          status,failures,authRecovery:Boolean(recoverAuth||paused?.authRecovery),requiresReview:denied,retryAt:denied?null:retryAt}}));
      throw new AstraError(error.code,status,denied ? undefined : retryAt);
    }
  }

  async function binding(request) {
    const catalogRequest=request.url === "http://misslea-astra.internal/catalog";
    if (request.method !== "POST" || (!catalogRequest && request.url !== "http://misslea-astra.internal/decision")) {
      return new Response(null,{status:404});
    }
    try {
      // Only the enrolled local host binds this service.
      const job = await request.json();
      if (!job || typeof job!=="object" || Object.keys(job).some(key=>!(catalogRequest?["mode","model","cached"]:["mode","system","context","model","effort"]).includes(key))) {
        throw new AstraError("invalid_local_decision",400);
      }
      return Response.json(catalogRequest?await readCatalog(job.mode,request.signal,!job.cached):await complete(job,request.signal));
    } catch (error) {
      return Response.json({resource:error instanceof AstraError ? error.code : "astra_unavailable",
        retryAt:error instanceof AstraError ? error.retryAt : undefined},
      {status:error instanceof AstraError ? error.status : 503});
    }
  }

  return {complete,binding,refresh,readCatalog,async dispose(){await tail;await refreshing;}};
}
