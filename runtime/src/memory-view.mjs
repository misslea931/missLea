// One functional projection for recall, Dreaming, exports and the SQL reader.
// Stamps originate in the host, never in the agent's SQL.
export const day=86400000;
export const horizons=6;
export function lifetime(stamp,{seedsOnly=false}={}){
 const {now,experience}=stamp;
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(experience))throw Error("invalid_memory_clock");
 const age=`max(0,${now}-coalesce(strength_at,round(unixepoch(updated_at,'subsec')*1000),0))
   /86400000.0/coalesce(half_days,7*pow(100,stability))
   +max(0,${experience}-experience_anchor)*1.0/coalesce(half_events,32*pow(1024,stability))`;
 const edgeAge=`max(0,${now}-born_at)/86400000.0/half_days+max(0,${experience}-experience_anchor)*1.0/half_events`;
 // Every positive-strength record is already a seed. Paginating direct
 // candidates does not require traversing the entire graph for each page.
 const membership=seedsOnly?"main.living_memory m JOIN aged a ON a.id=m.id WHERE a.strength>0 AND a.age<"+horizons:
   "reachable r JOIN main.living_memory m ON m.id=r.id JOIN aged a ON a.id=m.id";
 // UNION terminates cycles. An entire cold component needs one live cue.
 return `WITH RECURSIVE aged AS (
   SELECT seq,id,sensitivity,${age} AS age,strength FROM main.living_memory
   WHERE (valid_from IS NULL OR valid_from<=${now}) AND (valid_until IS NULL OR valid_until>=${now})
 ), live_edges AS (
   SELECT source,target,type,confidence,weight*pow(2,-(${edgeAge})) AS weight
   FROM main.living_memory_edges WHERE weight>0 AND (${edgeAge})<${horizons}
 ), paths AS (
   SELECT e.* FROM live_edges e JOIN aged a ON a.id=e.source JOIN aged b ON b.id=e.target
   WHERE a.sensitivity=b.sensitivity
 ), reachable(id) AS (
   SELECT id FROM aged WHERE strength>0 AND age<${horizons}
   UNION SELECT p.target FROM reachable r JOIN paths p ON p.source=r.id
   UNION SELECT p.source FROM reachable r JOIN paths p ON p.target=r.id
 ), available AS (
   SELECT m.seq,m.id,m.revision,m.kind,m.origin,m.strength,m.confidence,m.significance,m.accessibility,m.stability,
    m.strength_at,m.experience_anchor,m.half_days,m.half_events,m.created_at,m.updated_at,m.observed_at,
    m.valid_from,m.valid_until,m.sensitivity,m.derived_from,a.age,
    CASE WHEN a.age<${horizons} THEN m.strength*pow(2,-a.age) ELSE 0 END AS current_strength,
    CASE WHEN a.age<1 THEN m.content
     WHEN a.age>=2 AND m.gist IS NOT NULL THEN m.gist
     ELSE substr(m.content,1,max(1,cast(length(m.content)*max(0.18,1-a.age/6) AS INTEGER)))||'...' END AS content,
    CASE WHEN a.age<1 THEN 'full' WHEN a.age>=2 AND m.gist IS NOT NULL THEN 'gist' ELSE 'fragment' END AS fidelity
   FROM ${membership}
 )`;
}

// Keep the research tables and the raw FTS index out of the agent's namespace.
export function functionalSql(stamp){
 const projection=lifetime(stamp);
 return `WITH living_memory AS (${projection}
   SELECT seq,id,revision,kind,content,current_strength AS strength,confidence,significance,
    accessibility,stability,derived_from,created_at,updated_at,origin,sensitivity,observed_at,valid_from,
    valid_until,fidelity FROM available),
 living_memory_edges AS (${projection}
   SELECT * FROM paths WHERE source IN (SELECT id FROM reachable)),
 experience_stream AS (
   SELECT sequence,id,kind,wake,iteration,causal_id,origin,at,
    CASE WHEN detail_until>${stamp.now} THEN detail END AS detail,compact,
    CASE WHEN detail_until>${stamp.now} THEN source_ref END AS source_ref,eligible,material,detail_until,expires_at
   FROM main.experience_stream WHERE expires_at>${stamp.now}
 ) `;
}
