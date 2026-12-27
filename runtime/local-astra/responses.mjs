
import {astraModel,fixedEffort} from "../src/astra-route.mjs";
import {AstraError, readJson, readText, resource} from "./oauth.mjs";

const errorCodes = new Map([
  ["context_length_exceeded", 413], ["context_capacity", 413],
  ["subscription_sharing_usage_limit_exceeded", 429], ["subscription_sharing_usage_unavailable", 503],
  ["subscription_sharing_user_unavailable", 503], ["subscription_sharing_invalid_user", 401],
  ["subscription_sharing_user_not_eligible", 403], ["subscription_sharing_route_not_supported", 403],
  ["subscription_sharing_unsupported_capability", 400], ["chatpass_v2_scope_not_authorized", 403],
  ["chatpass_v2_invalid_authorization_context", 403]
]);

const requestIdPattern = /^[A-Za-z0-9_-]{1,120}$/;

function retryTime(value) {
  if (!value) return undefined;
  const time = /^\d{1,9}$/.test(value) ? Date.now() + Number(value)*1000 : Date.parse(value);
  return Number.isFinite(time) && time > Date.now() ? time : undefined;
}

function providerError(response, payload, fallback) {
  const code = errorCodes.has(payload?.code) ? payload.code : fallback;
  const status = errorCodes.get(code) ?? response.status;
  const requestId = response.headers.get("x-request-id");
  return new AstraError(code, status, retryTime(response.headers.get("retry-after")),
    requestIdPattern.test(requestId ?? "") ? requestId : undefined);
}

async function ensureOk(response) {
  if (response.ok) return;
  const body = await readJson(response, 64_000).catch(() => undefined);
  const status = response.status;
  throw providerError(response, body?.error, status === 429 ? "astra_quota" : "astra_http_" + status);
}

export async function listModelChoices(accessToken, fetcher = fetch, signal = AbortSignal.timeout(10_000)) {
  const response = await fetcher(resource + "/models", {headers:{Authorization:"Bearer " + accessToken},
    redirect:"error", signal});
  await ensureOk(response);
  const data = await readJson(response, Infinity);
  if (!Array.isArray(data?.models)) throw new AstraError("invalid_siwc_catalog");
  return data.models.filter(row => typeof row?.slug === "string" && row.slug.trim() && row.available!==false).map(row => {
    const advertisedEfforts = [...new Set((Array.isArray(row.supported_reasoning_levels) ? row.supported_reasoning_levels : [])
      .map(level => level?.effort).filter(effort => typeof effort === "string"))];
    const window=row.max_input_tokens??row.context_window;
    return {model:row.slug,...(Number.isSafeInteger(window)&&window>0?{inputTokens:window}:{}), advertisedEfforts, efforts:advertisedEfforts.filter(fixedEffort),
      defaultEffort:fixedEffort(row.default_reasoning_level) ? row.default_reasoning_level : null};
  });
}

export async function listModels(accessToken, fetcher, signal) {
  return (await listModelChoices(accessToken,fetcher,signal)).map(row=>row.model);
}

async function* events(response) {
  let remaining = "";
  // Parse SSE records, including CRLF across network chunks and multi-line data.
  for await (const chunk of readText(response, Infinity)) {
    remaining += chunk;
    let separator;
    while ((separator = /\r?\n\r?\n/.exec(remaining))) {
      const lines = remaining.slice(0, separator.index).split(/\r?\n/);
      if (lines.some(line => line && !/^(?:[:]|(?:data|event|id|retry)(?::|$))/.test(line))) {
        throw new AstraError("malformed_sse",502);
      }
      remaining = remaining.slice(separator.index + separator[0].length);
      const data = lines.filter(line => line.startsWith("data:")).map(line => line.slice(5).replace(/^ /, "")).join("\n");
      if (!data || data === "[DONE]") continue;
      try {yield JSON.parse(data);}
      catch {throw new AstraError("malformed_sse");}
    }
  }
}

export async function requestDecision(accessToken, {system, context, model=astraModel, effort="xhigh",consultation=false}, {fetcher = fetch, signal} = {}) {
  if (!fixedEffort(effort)) throw new AstraError("unsupported_reasoning_effort", 400);
  const response = await fetcher(resource + "/responses", {
    method:"POST", redirect:"error", signal,
    headers:{Authorization:"Bearer " + accessToken, "Content-Type":"application/json", Accept:"text/event-stream"},
    body:JSON.stringify({model, reasoning:{effort}, instructions:system,
      input:[{role:"user",content:context}], store:false, stream:true})
  });
  await ensureOk(response);
  return readDecision(response,{model,effort,consultation});
}

export async function readDecision(response,{model,effort,consultation,snapshots=[]}) {
  // SIWC can return valid SSE without the expected media-type header. Require framed events and a complete response.
  for await (const event of events(response)) {
    if (event.type === "response.failed" || event.type === "error") {
      const failure = providerError(response, event.response?.error ?? event.error ?? event, "astra_stream_failed");
      if (failure.status === 200) failure.status = 502;
      throw failure;
    }
    if (event.type !== "response.completed") continue;
    const result = event.response;
    if (result?.status !== "completed" || (result.model !== model && !snapshots.includes(result.model)) || !Array.isArray(result.output)) {
      throw new AstraError("unexpected_completed_model_or_status", 422);
    }
    if(result.reasoning?.effort!=null && result.reasoning.effort!==effort){
      throw new AstraError("unexpected_completed_reasoning_effort",422);
    }
    const messages = result.output.filter(item => item?.type !== "reasoning");
    const content = messages.flatMap(m=>m.content);
    if (!messages.length || messages.some(m=>m.type!=="message"||m.role!=="assistant"||!Array.isArray(m.content)) ||
        !Array.isArray(content) || !content.length || !content.every(item => item.type === "output_text" && typeof item.text === "string")) {
      throw new AstraError("unexpected_output_items", 422);
    }
    const raw = content.map(item => item.text).join("").trim();
    if (!raw) throw new AstraError("decision_output_size", 422);
    if(!consultation)try {
      const object = JSON.parse(raw);
      if (!object || typeof object !== "object" || Array.isArray(object)) throw Error();
    } catch {throw new AstraError("decision_output_json", 422);}
    const usage = result.usage?.total_tokens;
    const requestId = response.headers.get("x-request-id");
    return {raw, model:result.model, effort, effortConfirmed:result.reasoning?.effort===effort, usage:Number.isSafeInteger(usage) && usage >= 0 ? usage : undefined,
      responseId:typeof result.id==="string" && /^resp_[A-Za-z0-9_-]{1,120}$/.test(result.id) ? result.id : undefined,
      requestId:requestIdPattern.test(requestId ?? "") ? requestId : undefined};
  }
  throw new AstraError("incomplete_sse", 502);
}
