// Verified Responses API capabilities. Standard text rates in USD per million tokens.
// https://developers.openai.com/api/docs/models/all
// https://developers.openai.com/api/docs/pricing
const fixed = ["low","medium","high","xhigh","max"];
const all = ["none",...fixed];
const standard = ["none","low","medium","high","xhigh"];
const pro = ["medium","high","xhigh"];
const legacy = ["none"]; // No reasoning parameter on GPT-4.
const families = [
  // ID, efforts, input, cached input, output, optional snapshot
  ["gpt-6.3-astra",fixed,8,0.4,40],
  ["gpt-6.2-astra",fixed,8,0.4,40],
  ["gpt-6.2-sol",fixed,2,0.1,10],
  ["gpt-6.1-sol",fixed,2,0.1,10],
  ["gpt-6.1-terra",all,1,0.05,5],
  ["gpt-6-astra",fixed,10,1,50],
  ["gpt-6-sol",all,2,0.2,10],
  ["gpt-6-luna",all,0.1,0.01,0.5],
  ["gpt-5.6-sol",all,5,0.5,30],
  ["gpt-5.6-terra",all,2,0.2,12],
  ["gpt-5.6-luna",all,0.2,0.02,1.2],
  ["gpt-5.5",standard,5,0.5,30,"2026-04-23"],
  ["gpt-5.5-pro",pro,30,null,180,"2026-04-23"],
  ["gpt-5.4",standard,2.5,0.25,15,"2026-03-05"],
  ["gpt-5.4-pro",pro,30,null,180,"2026-03-05"],
  ["gpt-5.4-mini",standard,0.75,0.075,4.5,"2026-03-17"],
  ["gpt-5.4-nano",standard,0.2,0.02,1.25,"2026-03-17"],
  ["gpt-5.3-codex",["low","medium","high","xhigh"],1.75,0.175,14],
  ["gpt-5.2",standard,1.75,0.175,14,"2025-12-11"],
  ["gpt-5.2-pro",pro,21,null,168,"2025-12-11"],
  ["gpt-5.1",["none","low","medium","high"],1.25,0.125,10,"2025-11-13"],
  ["chat-latest",["medium"],5,0.5,30],
  ["gpt-4.1",legacy,2,0.5,8,"2025-04-14"],
  ["gpt-4.1-mini",legacy,0.4,0.1,1.6,"2025-04-14"],
  ["gpt-4o",legacy,2.5,1.25,10,"2024-08-06","2024-11-20"],
  ["gpt-4o-mini",legacy,0.15,0.075,0.6,"2024-07-18"]
];

export const apiModels = new Map();
const prices = {};
for(const [id,efforts,input,cached,output,...dates] of families){
  const snapshots = dates.map(date=>id+"-"+date);
  const inputTokens = id.startsWith("gpt-4o") ? 111616 : id.startsWith("gpt-4.1") ? 1014808 :
    /^(chat-latest|gpt-5\.[123]|gpt-5\.4-(mini|nano))/.test(id) ? 272000 : 922000;
  const outputTokens = id.startsWith("gpt-4o") ? 16384 : id.startsWith("gpt-4.1") ? 32768 : 128000;
  prices[id] = [input,cached,output,outputTokens];
  for(const name of [id,...snapshots]){
    const model = "openai-api/"+name;
    apiModels.set(model,{model,efforts,inputTokens,
      ...(name===id && snapshots.length ? {snapshots} : {})});
  }
}

export const apiInfo = {
  configured:true,
  transport:"openai_api",billing:"api_credits",
  checked:"2026-12-27",
  prices,
  units:"Standard USD/1M [input,cached input,output incl reasoning] then max output tokens. Null: no cache discount. Snapshots inherit family prices.",
  longContext:"Over 272k input: GPT-6, GPT-5.6, GPT-5.5 (base), GPT-5.4 and 5.4 Pro charge 2x input/cache and 1.5x output for the whole request.",
  modelPage:"https://developers.openai.com/api/docs/models/{family}",
  pricing:"https://developers.openai.com/api/docs/pricing",
  legacy:"GPT-4: none omits reasoning. GPT-4 entries retire Jan 14 2027, GPT-5.1, GPT-5.3 Codex and GPT-5.4 nano Apr 1 2027."
};

