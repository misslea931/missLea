import {decisionProbe} from "./decision-protocol.mjs";
import {gateFixture,groqDreamRequest,proposalPrompt,scoreSelection} from "./dream-policy.mjs";

export async function evaluateGroq(invoke){
 const decision=await decisionProbe("groq",(_,body)=>invoke(body));
 const response=await invoke(groqDreamRequest(proposalPrompt(gateFixture.rows)));
 const dreaming=scoreSelection(response.raw,gateFixture);
 return {decision,dreaming,status:response.status,errorCode:response.errorCode,hints:response.hints};
}
