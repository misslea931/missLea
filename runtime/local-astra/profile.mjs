
import {createHash, randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {mkdir, readFile, open, rename, unlink, realpath} from "node:fs/promises";
import {createServer} from "node:net";
import {join} from "node:path";
import {AstraError} from "./oauth.mjs";

const dpapi = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
if ($env:MISS_LEA_DPAPI_OP -eq 'protect') {
  $result = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, $scope)
} else {
  $result = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, $scope)
}
[Console]::Out.Write([Convert]::ToBase64String($result))
`;

export function protectWindows(op, bytes) {
  const bin = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ["-NoProfile", "-NonInteractive", "-Command", dpapi], {
      env:{...process.env,MISS_LEA_DPAPI_OP:op}, windowsHide:true, stdio:["pipe","pipe","ignore"],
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
  const path = join(root, "profile.dpapi");
  let value;
  let writing = Promise.resolve();
  function save(next) {
    const result = writing.then(async () => {
      const updated = typeof next === "function" ? next(value) : next;
      const cipher = await protectWindows("protect", Buffer.from(JSON.stringify(updated)));
      const temporaryPath = join(root, randomUUID() + ".tmp");
      try {
        const file = await open(temporaryPath, "wx", 0o600);
        try { await file.writeFile(cipher); await file.sync(); }
        finally { await file.close(); }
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
      value = JSON.parse((await protectWindows("unprotect", await readFile(path))).toString("utf8"));
      if (value?.version !== 1 || typeof value.hostId !== "string") throw new AstraError("invalid_profile");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await save({version:1, hostId:"urn:uuid:" + randomUUID()});
    }
    return {get value(){return value;}, save, async close(){await writing; await new Promise(resolve => lock.close(resolve));}};
  } catch (error) {
    lock.close();
    throw error;
  }
}
