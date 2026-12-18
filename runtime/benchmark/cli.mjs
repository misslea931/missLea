import {parseArgs} from "node:util";
import {readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {matrix,rowFor,arms} from "./matrix.mjs";
import {cases} from "./scenarios.mjs";
import {prepareTrial,runTrial,limits} from "./runner.mjs";
import {dedicatedTransport,verifyAdmission} from "./transport.mjs";
import {summarizeTrials} from "./summary.mjs";

const {positionals,values}=parseArgs({allowPositionals:true,options:{
 preview:{type:"boolean"},json:{type:"boolean"},live:{type:"boolean"},row:{type:"string"},case:{type:"string"},
 arm:{type:"string",default:"comparison"},admission:{type:"string"},transport:{type:"string"},out:{type:"string"}
}});

const command=positionals[0]??"plan";
if(command==="plan"){
 if(values.live||values.admission||values.transport)throw Error("Plan does not load a live transport");
 const rows=matrix({preview:values.preview});
 const planned=rows.flatMap(row=>cases.map(s=>prepareTrial(s.id,row,values.arm)));
 const summary={mode:"offline planning",arm:values.arm,settings:arms[values.arm],limits,rows:rows.map(r=>r.id),cases,
   trials:planned.length,contextCapacityFailures:planned.filter(t=>Object.values(t.context.omitted).some(Boolean)||t.context.coverage.inputReferences>0).length,
   groqEstimateWarnings:planned.filter(t=>t.planningBudget.estimateMayExceedMinute).length,
   modelCalls:0,planned};
 if(values.out)await writeFile(resolve(values.out),JSON.stringify(summary,null,2)+"\n",{flag:"wx"});
 if(values.json)console.log(JSON.stringify(summary,null,2));
 else console.log(`${rows.length} model/effort settings × ${cases.length} synthetic scenarios = ${planned.length} ${values.arm} trials prepared. `+
   `${summary.contextCapacityFailures} initial context omissions; ${summary.groqEstimateWarnings} conservative Groq planning warnings. No inference executed.`);
}else if(command==="compare"){
 if(values.live||values.admission||values.transport||positionals.length<2)throw Error("Compare requires existing trial result files and no live transport");
 const trials=await Promise.all(positionals.slice(1).map(async path=>JSON.parse(await readFile(resolve(path),"utf8"))));
 const summary=summarizeTrials(trials);
 if(values.out)await writeFile(resolve(values.out),JSON.stringify(summary,null,2)+"\n",{flag:"wx"});
 else console.log(JSON.stringify(summary,null,2));
}else if(command==="run"){
 // One explicitly named trial only. No implicit default live run or matrix
 // dispatch. A frozen output path prevents overwriting experimental evidence.
 if(!values.live||!values.row||!values.case||!values.out)throw Error("Live execution requires --live, --row, --case and --out");
 if(!values.admission||!arms[values.arm]||!cases.some(c=>c.id===values.case))throw Error("Invalid trial or missing free admission");
 const row=rowFor(values.row,values.preview);
 const admission=JSON.parse(await readFile(resolve(values.admission),"utf8"));
 verifyAdmission(row,admission);
 let transport;
 if(values.transport){
   const driver=await import(pathToFileURL(resolve(values.transport)));
   if(typeof driver.createTransport!=="function")throw Error("Guarded driver must export createTransport");
   transport=await driver.createTransport({row,admission});
 }else transport=dedicatedTransport(row,admission);
 const target=resolve(values.out);
 await writeFile(target,JSON.stringify({state:"started",row:row.id,scenario:values.case,arm:values.arm})+"\n",{flag:"wx"});
 const result=await runTrial({scenario:values.case,row,arm:values.arm,transport});
 await writeFile(target,JSON.stringify(result,null,2)+"\n");
 console.log(`${result.scenario} ${result.row} (${result.arm}): ${result.termination}, ${result.modelCalls} model calls, ${result.execution.confirmed} confirmed actions. Results saved.`);
}else throw Error("Commands: plan, compare or explicit run");
