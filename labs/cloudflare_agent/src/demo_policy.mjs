import {requestFor} from "./demo_operator.mjs";
// Pure, deterministic first-Demo limits and decision validation.
export const MINUTE = 60_000;
export const DAY = 1_440 * MINUTE;
export const NEUTRAL_DELAY = 120 * MINUTE;
export const MIN_DELAY = 10 * MINUTE;
export const MAX_DELAY = 720 * MINUTE;
export const LEASE = 2 * MINUTE;
export const MAX_WAKES = 24;
export const MAX_ROUTE_CALLS = 24;
export const MAX_EVENTS = 64;
export const MAX_QUEUE = 4;
export const MAX_MEMORIES = 512;

export const safeIncrement = n => Number.isSafeInteger(n) && n>=0 ?
  Math.min(Number.MAX_SAFE_INTEGER,n+1) : 1;

export const utcDay = time => new Date(time).toISOString().slice(0,10);
export const nextDay = time => (Math.floor(time / DAY) + 1) * DAY;
export const dailyLimits = time => ({
  date:utcDay(time), wakes:0, cloudflare:0, gemini:0, ingress:0
});

export function initialState(now) {
  return {
    version:1, mode:"new", nextAt:null, sequence:0, pending:null, queue:[], seen:[],
    daily:dailyLimits(now), routeProbes:{}, memoryWrites:0, replyAttempts:0, replies:0,
    wakes:0, wakeDays:[], outcomes:{}, lastOutcome:null, lastWake:null, lastRoute:null
  };
}
export function rollDay(state, now) {
  if(state.daily.date !== utcDay(now)) state.daily = dailyLimits(now);
  return state;
}
export function outcome(state, code) {
  state.lastOutcome = code;
  state.outcomes[code] = safeIncrement(state.outcomes[code] ?? 0);
}
export function decision(raw, event, enabledContextIds) {
  if(typeof raw !== "string" || raw.length > 4096) return null;
  let d;
  try {d = JSON.parse(raw);} catch {return null;}
  if(!d || typeof d !== "object" || Array.isArray(d)) return null;
  const exact = (...keys) => keys.length === Object.keys(d).length && keys.every(k => Object.hasOwn(d,k));
  const validText = (v, cap) => typeof v === "string" && v.trim().length > 0 && v.length <= cap;
  const inRange = (n,min,max) => Number.isSafeInteger(n) && n >= min && n <= max;
  switch(d.action) {
    case "operator":return requestFor(d)?d:null;
    case "none": case "pause": return exact("action") ? d : null;
    case "sleep": return exact("action","minutes") && inRange(d.minutes,10,720) ? d : null;
    case "remember": return exact("action","text") && validText(d.text,500) ? d : null;
    case "revise": return exact("action","id","revision","text") &&
      inRange(d.revision,1,MAX_MEMORIES) && d.revision === enabledContextIds.get(d.id) &&
      validText(d.text,500) ? d : null;
    case "reply": return event !== null && exact("action","text") && validText(d.text,500) ? d : null;
    default: return null;
  }
}
export function safeReceipt(s, physicalAlarm, now) {
  const {mode,lastOutcome,lastWake,lastRoute,wakes,wakeDays,outcomes,daily,memoryWrites,replyAttempts,replies} = s;
  const scheduleLost = mode === "active" && (
    physicalAlarm === null || (s.nextAt !== null && s.nextAt + LEASE < now) ||
    (s.pending !== null && s.pending.expires < now));
  return {demo:"first-goal-free-v1",mode,status:scheduleLost?"blocked":mode,
    issue:scheduleLost?"alarm_missing_or_stale":null,lastOutcome,lastWake,lastRoute,
    wakes,wakeDays,outcomes,daily,memoryWrites,replyAttempts,replies,nextAt:s.nextAt,
    physicalAlarm,hasInFlight:s.pending!==null,queuedEvents:s.queue.length,routeProbes:s.routeProbes??{}};
}
