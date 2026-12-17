import {decisionProbe} from "./decision-protocol.mjs";
import {gateFixture,proposalPrompt,scoreSelection} from "./dream-policy.mjs";

export async function evaluateGroq(invoke){
 const decision=await decisionProbe("groq",(_,body)=>invoke(body));
 const prompt=proposalPrompt(gateFixture.rows);
 const response=await invoke({
   messages:[{role:"system",content:prompt.system},{role:"user",content:prompt.context}],
   response_format:{type:"json_object"},max_completion_tokens:600
 });
 const dreaming=scoreSelection(response.raw,gateFixture);
 return {decision,dreaming,status:response.status,errorCode:response.errorCode,hints:response.hints};
}
