
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {astraModel,astraModes} from "../src/astra-route.mjs";
import {AstraError, revokeSession, signIn} from "./oauth.mjs";
import {openWindowsProfile} from "./profile.mjs";
import {createLocalAstra} from "./component.mjs";
import {listModelChoices} from "./responses.mjs";
import {bindLocalAstra,openLocalAstra} from "./windows.mjs";

const usage = "https://chatgpt.com/#settings/Usage";
const info = value=>console.log(JSON.stringify(value,null,2));
const args = process.argv.slice(2);
const [command, argument, selectedModel=astraModel, selectedEffort="xhigh"] = args;
const require = createRequire(import.meta.url);

async function runLocalRunner(path) {
  if (!path) throw new AstraError("local_runner_config_required");
  const {default:config} = await import(pathToFileURL(resolve(path)).href);
  const component = await openLocalAstra();
  try {
    const {Miniflare,convertV4MiniflareOptions} = createRequire(require.resolve("wrangler"))("miniflare");
    const options = bindLocalAstra(config.options,config.hostWorker,component);
    const runtime = new Miniflare(convertV4MiniflareOptions(options));
    try {
      const ready = await runtime.ready;
      info({runtime:ready.origin,transport:"siwc_responses",placement:"local"});
      await new Promise(resolve=>{
        const stop = ()=>{process.off("SIGTERM",stop);process.off("SIGINT",stop);resolve();};
        process.once("SIGTERM",stop);
        process.once("SIGINT",stop);
      });
    } finally {await runtime.dispose();}
  } finally {await component.close();}
}

async function main() {
  if (command==="run") return runLocalRunner(argument);
  const commands = ["sign-in","sign-out","status","enable","disable","check","smoke"];
  if (!commands.includes(command)) {
    console.log("Usage: node local-astra/cli.mjs sign-in [--consent] | status | enable --confirm-app-limit | check | smoke <foreground|wake|dreaming> [model effort] | disable | sign-out | run <local-host-config.mjs>");
    return;
  }
  const profile = await openWindowsProfile();
  try {
    const {session,billing,modes,pause} = profile.value;
    if (command==="sign-in") {
      const updated = await signIn(profile.value.hostId,session,{consent:argument==="--consent"});
      await profile.save(current=>({...current,session:updated,billing:null,modes:[],pause:null}));
      return info({signedIn:true,planGranted:!!updated.refreshToken,usage});
    }
    if (command==="disable") {
      await profile.save(current=>({...current,billing:null,modes:[]}));
      return info({enabled:false});
    }
    if (command==="sign-out") {
      const confirmed = await revokeSession(session).catch(()=>false);
      const registration = session ? {clientId:session.clientId,subject:session.subject} : null;
      await profile.save(current=>({...current,session:registration,billing:null,modes:[],pause:null}));
      return info({signedIn:false,revocationConfirmed:confirmed});
    }
    if (command==="status") return info({connected:!!session?.refreshToken,approvedModes:modes??[],
      confirmedCreditControls:!!billing,paused:pause?.reason,retryAt:pause?.retryAt,usage});
    if (command==="enable") {
      const creditsDisabled = ["--confirm-credits-disabled","--confirm-app-limit-and-no-credits"].includes(argument);
      const appLimitBelow100 = ["--confirm-app-limit","--confirm-app-limit-and-no-credits"].includes(argument);
      if (!session?.refreshToken || !(creditsDisabled || appLimitBelow100)) {
        throw new AstraError("sign_in_and_confirm_credit_controls_first");
      }
      await profile.save(current=>({...current,modes:astraModes,billing:{clientId:session.clientId,
        creditsDisabled,appLimitBelow100},pause:pause?.requiresReview?null:pause}));
      return info({enabled:true,modes:astraModes});
    }
    const component = createLocalAstra(profile,{onError:info});
    if (command==="check") {
      await component.refresh();
      const current = profile.value.session;
      if (!current?.accessToken || current.expiresAt<=Date.now()) throw new AstraError("astra_sign_in_required",401);
      const models = await listModelChoices(current.accessToken);
      return info({models,transport:"siwc_responses",usage});
    }
    if (!astraModes.includes(argument)) throw new AstraError("smoke_mode_required");
    const expected = argument==="dreaming" ? {keep:["e0"]} : {actions:[]};
    const result = await component.complete({mode:argument,model:selectedModel,effort:selectedEffort,
      system:"Return only the JSON object specified by this synthetic Miss Lea connectivity test.",
      context:"Return this exact JSON: "+JSON.stringify(expected)});
    if (JSON.stringify(JSON.parse(result.raw))!==JSON.stringify(expected)) throw new AstraError("smoke_response_mismatch",422);
    info({mode:argument,model:result.model,effort:result.effort,effortConfirmed:result.effortConfirmed,completed:true,usage:result.usage,
      requestId:result.requestId,responseId:result.responseId,chatgptUsage:usage});
  } finally {await profile.close();}
}
main().catch(error=>{
  console.error(error instanceof AstraError ? error.code : "local_component_unavailable");
  process.exitCode = 1;
});
