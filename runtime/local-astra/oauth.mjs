
import {createHash, createPublicKey, randomBytes, timingSafeEqual, verify} from "node:crypto";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {join} from "node:path";

const issuer = "https://auth.openai.com";
export const resource = "https://api.openai.com/v1";
const dynamicClient = "dynamic_agent_client";
export const scopes = ["openid", "profile", "email", "offline_access", "resource.invoke", "chatgpt.tokens.use.direct"];
const clientIdPattern = /^[A-Za-z0-9._~-]{1,256}$/;
const timeouts = new Set(["invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired",
  "refresh_token_invalidated", "refresh_token_reused"]);

export class AstraError extends Error {
  constructor(code, status = 503, retryAt, requestId) {
    super(code);
    this.code = code;
    this.status = status;
    this.retryAt = retryAt;
    this.requestId = requestId;
  }
}

export async function* readText(response, limit) {
  if (!response.body) throw new AstraError("empty_response");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", {fatal:true});
  let size = 0;
  let finished = false;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) {
        finished = true;
        yield decoder.decode();
        return;
      }
      size += value.byteLength;
      if (size > limit) throw new AstraError("response_too_large");
      yield decoder.decode(value, {stream:true});
    }
  } finally {
    if (!finished) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function readJson(response, limit = 256_000) {
  let text = "";
  for await (const chunk of readText(response, limit)) text += chunk;
  try { return JSON.parse(text); }
  catch { throw new AstraError("invalid_json_response"); }
}

const signedFetch = (url, options, fetcher) => fetcher(url, {...options, redirect:"error",
  signal:options.signal ?? AbortSignal.timeout(15_000)});

function random() { return randomBytes(32).toString("base64url"); }
function matches(value, expected) {
  return typeof value === "string" && Buffer.byteLength(value) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}

export function prepareAuthorization(hostId, redirect, saved, consent = false) {
  const state = random(), nonce = random(), verifier = random();
  const url = new URL("/api/accounts/authorize", issuer);
  const fields = {client_id:saved?.clientId ?? dynamicClient, ext_agent_host_id:hostId,
    response_type:"code", redirect_uri:redirect, resource, scope:scopes.join(" "), state, nonce,
    code_challenge_method:"S256", code_challenge:createHash("sha256").update(verifier).digest("base64url")};
  if (!saved) fields.agent_name_hint = "Miss Lea";
  if (saved?.idToken) fields.id_token_hint = saved.idToken;
  if (consent && saved) fields.prompt = "consent";
  url.search = new URLSearchParams(fields).toString();
  return {url, nonce, state, verifier, redirect, saved};
}

export function parseCallback(target, pending) {
  if (!target.startsWith("/auth/callback?") || target.length > 8192) return null;
  const {searchParams:params} = new URL(target, pending.redirect);
  if (!matches(params.get("state"), pending.state) || [...params.keys()].some(key => params.getAll(key).length !== 1)) return null;
  if (params.has("error")) throw new AstraError("authorization_declined", 401);
  const code = params.get("code");
  const clientId = params.get("client_id") ?? pending.saved?.clientId;
  if (!code || code.length > 4096 || !clientIdPattern.test(clientId ?? "") || clientId === dynamicClient ||
      pending.saved && pending.saved.clientId !== clientId) throw new AstraError("invalid_callback", 401);
  return {code, clientId};
}

export function verifyIdentity(token, keys, clientId, nonce, now = Date.now()) {
  try {
    if (typeof token !== "string" || token.length > 32_000) throw Error();
    const parts = token.split(".");
    if (parts.length !== 3 || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) throw Error();
    const [header, claims] = parts.slice(0, 2).map(part => JSON.parse(Buffer.from(part, "base64url").toString("utf8")));
    if (header.alg !== "RS256" || typeof header.kid !== "string" || header.crit) throw Error();
    const matchesKey = keys.filter(key => key.kid === header.kid && key.kty === "RSA" &&
      (!key.alg || key.alg === "RS256") && (!key.use || key.use === "sig") && (!key.key_ops || key.key_ops.includes("verify")));
    if (matchesKey.length !== 1 || !verify("RSA-SHA256", Buffer.from(parts.slice(0, 2).join(".")),
      createPublicKey({key:matchesKey[0],format:"jwk"}), Buffer.from(parts[2], "base64url"))) throw Error();
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const nowSec = now / 1000;
    if (claims.iss !== issuer || !audience.includes(clientId) ||
        (audience.length > 1 || claims.azp !== undefined) && claims.azp !== clientId ||
        typeof claims.sub !== "string" || !claims.sub || !Number.isSafeInteger(claims.exp) || claims.exp <= nowSec ||
        !Number.isSafeInteger(claims.iat) || claims.iat > nowSec + 10 ||
        claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > nowSec + 10) ||
        nonce !== undefined && !matches(claims.nonce, nonce)) throw Error();
    return claims;
  } catch {
    throw new AstraError("invalid_openai_identity", 401);
  }
}

async function tokenRequest(fields, fetcher) {
  const response = await signedFetch(issuer + "/api/accounts/oauth/token", {method:"POST",
    body:new URLSearchParams({...fields, resource})}, fetcher);
  const payload = await readJson(response);
  if (!response.ok) {
    if (timeouts.has(payload?.error) || payload?.error === "invalid_client") throw new AstraError("sign_in_required", 401);
    throw new AstraError("token_service_unavailable");
  }
  return payload;
}

async function identityKeys(fetcher) {
  const response = await signedFetch(issuer + "/.well-known/jwks.json", {}, fetcher);
  if (!response.ok) throw new AstraError("identity_keys_unavailable");
  return (await readJson(response)).keys;
}

export async function acceptTokens(payload, {clientId, nonce, previous, keys, now = Date.now()}) {
  const identity = verifyIdentity(payload?.id_token, keys, clientId, nonce, now);
  if (previous && previous.subject !== identity.sub) throw new AstraError("wrong_chatgpt_account", 401);
  const granted = typeof payload.scope === "string" ? payload.scope.split(/\s+/) : previous?.scopes ?? [];
  const registration = {clientId, subject:identity.sub, idToken:payload.id_token, scopes:granted};
  if (!scopes.every(scope => granted.includes(scope))) return registration;
  const validToken = value => typeof value === "string" && /^[A-Za-z0-9._~+\/=-]{1,32000}$/.test(value);
  if (!validToken(payload.access_token) || !validToken(payload.refresh_token) ||
      !Number.isSafeInteger(payload.expires_in) || payload.expires_in <= 0 ||
      typeof payload.token_type !== "string" || payload.token_type.toLowerCase() !== "bearer") {
    throw new AstraError("invalid_token_response", 401);
  }
  const expiresAt = now + payload.expires_in * 1000;
  const earliest = Number.isSafeInteger(payload.earliest_refresh_at) ? payload.earliest_refresh_at * 1000 : now;
  return {...registration, accessToken:payload.access_token, refreshToken:payload.refresh_token,
    expiresAt, refreshNotBefore:earliest, refreshAt:Math.max(now + 1000, earliest, expiresAt - 120_000)};
}

export async function refreshSession(previous, fetcher = fetch) {
  // Fetch keys before consuming a rotating refresh token.
  const keys = await identityKeys(fetcher);
  const payload = await tokenRequest({grant_type:"refresh_token", client_id:previous.clientId,
    refresh_token:previous.refreshToken}, fetcher);
  return acceptTokens(payload, {clientId:previous.clientId, previous, keys});
}

export async function revokeSession(previous, fetcher = fetch) {
  if (!previous?.refreshToken) return true;
  const metadata = await signedFetch(issuer + "/.well-known/openid-configuration", {}, fetcher);
  if (!metadata.ok) return false;
  const {revocation_endpoint:endpoint} = await readJson(metadata);
  const url = new URL(endpoint);
  if (url.origin !== issuer || url.username || url.password) return false;
  const response = await signedFetch(url, {method:"POST", body:new URLSearchParams({
    client_id:previous.clientId, token:previous.refreshToken, token_type_hint:"refresh_token"})}, fetcher);
  await response.body?.cancel();
  return response.status === 200;
}

function openBrowser(url) {
  // Avoid putting OAuth hints in the child process command line.
  const exe = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ["-NoProfile", "-NonInteractive", "-Command", "Start-Process ([Console]::In.ReadLine())"],
      {stdio:["pipe","ignore","ignore"],windowsHide:true});
    child.stdin.on("error", reject);
    child.once("error", reject);
    child.once("exit", code => code === 0 ? resolve() : reject(new AstraError("browser_unavailable")));
    child.stdin.end(url.href + "\n");
  });
}

export async function signIn(hostId, saved, {consent = false, fetcher = fetch, browse = openBrowser} = {}) {
  let pending, resolve, reject, accepted = false;
  const callback = new Promise((yes, no) => {resolve = yes; reject = no;});
  // The browser may complete the callback before its launcher exits.
  callback.catch(() => {});
  const server = createServer({requestTimeout:5000, headersTimeout:5000}, (request, response) => {
    let answer;
    let declined;
    if (!accepted && pending && request.method === "GET" && request.headers.host === new URL(pending.redirect).host) {
      try { answer = parseCallback(request.url, pending); }
      catch (error) { declined = error; }
    }
    accepted ||= Boolean(answer || declined);
    response.writeHead(answer ? 200 : 400, {"Content-Type":"text/plain; charset=utf-8",
      "Cache-Control":"no-store", "Referrer-Policy":"no-referrer", Connection:"close"});
    response.end(answer ? "Response received. Return to Miss Lea." : "Sign-in response was not accepted.");
    if (answer) resolve(answer);
    if (declined) reject(declined);
  });
  server.setTimeout(5000);
  await new Promise((yes, no) => {server.once("error", no); server.listen(0, "127.0.0.1", yes);});
  pending = prepareAuthorization(hostId, "http://127.0.0.1:" + server.address().port + "/auth/callback", saved, consent);
  const timer = setTimeout(() => reject(new AstraError("sign_in_timed_out", 401)), 300_000);
  try {
    await browse(pending.url);
    const {code, clientId} = await callback;
    const keys = await identityKeys(fetcher);
    const tokens = await tokenRequest({grant_type:"authorization_code", client_id:clientId, code,
      redirect_uri:pending.redirect, code_verifier:pending.verifier}, fetcher);
    return await acceptTokens(tokens, {clientId, nonce:pending.nonce, previous:saved, keys});
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}
