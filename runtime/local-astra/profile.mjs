
import {createHash, randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {mkdir, readFile, open, rename, unlink, realpath} from "node:fs/promises";
import {createServer} from "node:net";
import {join} from "node:path";
import {AstraError} from "./oauth.mjs";

const dpapi = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$scope = [Security.Cryptography.DataProtectionScope]$env:MISS_LEA_DPAPI_SCOPE
$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
if ($env:MISS_LEA_DPAPI_OP -eq 'protect') {
  $result = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, $scope)
} else {
  $result = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, $scope)
}
[Console]::Out.Write([Convert]::ToBase64String($result))
`;

export function protectWindows(op, bytes, scope="CurrentUser") {
  if(!["CurrentUser","LocalMachine"].includes(scope))throw new AstraError("windows_vault_scope");
  const bin = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ["-NoProfile", "-NonInteractive", "-Command", dpapi], {
      env:{...process.env,MISS_LEA_DPAPI_OP:op,MISS_LEA_DPAPI_SCOPE:scope}, windowsHide:true, stdio:["pipe","pipe","ignore"],
      signal:AbortSignal.timeout(10_000)
    });
    let encoded = "";
    child.stdout.setEncoding("ascii");
    child.stdout.on("data", text => {encoded += text;});
    child.once("error", () => reject(new AstraError("windows_vault_unavailable")));
    child.stdin.on("error", () => reject(new AstraError("windows_vault_unavailable")));
    child.once("close", code => {
      if (code !== 0 || !encoded || !/^[A-Za-z0-9+/=]+$/.test(encoded)) reject(new AstraError("windows_vault_unavailable"));
      else resolve(Buffer.from(encoded, "base64"));
    });
    child.stdin.end(bytes.toString("base64"));
  });
}

const aclCheck=String.raw`
$ErrorActionPreference = 'Stop'
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$system = 'S-1-5-18'
$acl = Get-Acl -LiteralPath $env:MISS_LEA_PRIVATE_PATH
if ((Get-Item -LiteralPath $env:MISS_LEA_PRIVATE_PATH).Attributes -band [IO.FileAttributes]::ReparsePoint) { exit 3 }
if ($env:MISS_LEA_PRIVATE_ROOT -eq 'yes' -and -not $acl.AreAccessRulesProtected) { exit 3 }
if ($env:MISS_LEA_SET_OWNER -eq 'yes') {
  $acl.SetOwner([Security.Principal.SecurityIdentifier]::new($sid))
  Set-Acl -LiteralPath $env:MISS_LEA_PRIVATE_PATH -AclObject $acl
  $acl = Get-Acl -LiteralPath $env:MISS_LEA_PRIVATE_PATH
}
$owner = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
if ($owner -ne $sid -and $owner -ne $system) { exit 3 }
$rules = @($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
foreach ($rule in $rules) {
  if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -ne $sid -and $rule.IdentityReference.Value -ne $system) { exit 3 }
}
if (-not @($rules | Where-Object { $_.AccessControlType -eq 'Allow' -and $_.IdentityReference.Value -eq $sid }).Count) { exit 3 }
`;

export function verifyPrivateAcl(path,root=false,setOwner=false){
 const bin=join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe");
 const modulePath=join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","Modules");
 return new Promise((resolve,reject)=>{
   const child=spawn(bin,["-NoProfile","-NonInteractive","-Command",aclCheck],{windowsHide:true,stdio:"ignore",
     env:{...process.env,PSModulePath:modulePath,MISS_LEA_PRIVATE_PATH:path,MISS_LEA_PRIVATE_ROOT:root?"yes":"no",MISS_LEA_SET_OWNER:setOwner?"yes":"no"},signal:AbortSignal.timeout(10_000)});
   child.once("error",()=>reject(new AstraError("private_acl_required")));
   child.once("close",code=>code===0?resolve():reject(new AstraError("private_acl_required")));
 });
}

export async function openWindowsProfile() {
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA || !process.env.SystemRoot) {
    throw new AstraError("requires_windows_profile");
  }
  const root = join(await realpath(process.env.LOCALAPPDATA), "MissLeaAstra");
  await mkdir(root, {recursive:true});
  if ((await realpath(root)).toLowerCase() !== root.toLowerCase()) throw new AstraError("profile_redirected");
  const name = createHash("sha256").update(root.toLowerCase()).digest("hex").slice(0, 24);
  // Windows releases the named pipe when the owner process exits, including after a crash.
  const lock = createServer(socket => socket.destroy());
  await new Promise((yes, no) => {
    lock.once("error", () => no(new AstraError("profile_in_use")));
    lock.listen("\\\\.\\pipe\\misslea-astra-profile-" + name, yes);
  });
  const userPath = join(root, "profile.dpapi");
  const machinePath = join(root,"profile.machine.dpapi");
  let path=userPath,scope="CurrentUser";
  let value;
  let writing = Promise.resolve();
  function save(next) {
    const result = writing.then(async () => {
      const updated = typeof next === "function" ? next(value) : next;
      if(scope==="LocalMachine")await verifyPrivateAcl(root,true);
      const cipher = await protectWindows("protect", Buffer.from(JSON.stringify(updated)),scope);
      const temporaryPath = join(root, randomUUID() + ".tmp");
      try {
        const file = await open(temporaryPath, "wx", 0o600);
        try { await file.writeFile(cipher); await file.sync(); }
        finally { await file.close(); }
        if(scope==="LocalMachine")await verifyPrivateAcl(temporaryPath,false,true);
        await rename(temporaryPath, path);
        value = updated;
      } finally {
        await unlink(temporaryPath).catch(() => {});
      }
    });
    writing = result.catch(() => {});
    return result;
  }
  try {
    try {
      let bytes;
      try{bytes=await readFile(machinePath);path=machinePath;scope="LocalMachine";await verifyPrivateAcl(root,true);await verifyPrivateAcl(path);}
      catch(error){if(error.code!=="ENOENT")throw error;bytes=await readFile(userPath);}
      value = JSON.parse((await protectWindows("unprotect",bytes,scope)).toString("utf8"));
      if (value?.version !== 1 || typeof value.hostId !== "string") throw new AstraError("invalid_profile");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await save({version:1, hostId:"urn:uuid:" + randomUUID()});
    }
    return {get value(){return value;},get scope(){return scope;},save,async convertToMachine(){
      if(scope==="LocalMachine")return;
      await verifyPrivateAcl(root,true);
      await writing;
      const cipher=await protectWindows("protect",Buffer.from(JSON.stringify(value)),"LocalMachine");
      const temporaryPath=join(root,randomUUID()+".tmp");
      try{
        const file=await open(temporaryPath,"wx",0o600);
        try{await file.writeFile(cipher);await file.sync();}finally{await file.close();}
        await verifyPrivateAcl(temporaryPath,false,true);
        await rename(temporaryPath,machinePath);
        path=machinePath;scope="LocalMachine";
        await unlink(userPath).catch(error=>{if(error.code!=="ENOENT")throw error;});
      }finally{await unlink(temporaryPath).catch(()=>{});}
    },async close(){await writing; await new Promise(resolve => lock.close(resolve));}};
  } catch (error) {
    lock.close();
    throw error;
  }
}
