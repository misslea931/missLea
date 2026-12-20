import { createCipheriv, createDecipheriv, createHash, createPublicKey, privateDecrypt, publicEncrypt, randomBytes, constants } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";

const format = "misslea-portable-v1";
const hash = data => createHash("sha256").update(data).digest("hex");
const encode = data => data.toString("base64url");
const decode = value => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) throw Error("invalid_portable_envelope");
  return Buffer.from(value, "base64url");
};
const rsaPadding = {padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"};

export function sealPortable(payload, recipient) {
  const key = createPublicKey(Buffer.from(recipient, "base64url").toString("utf8"));
  if (key.asymmetricKeyType !== "rsa" || key.asymmetricKeyDetails.modulusLength < 3072) throw Error("invalid_portable_recipient");
  const fingerprint = hash(key.export({format:"der",type:"spki"}));
  const header = {format,recipient:fingerprint};
  const aad = Buffer.from(JSON.stringify(header));
  const secret = randomBytes(32);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm",secret,nonce);
  cipher.setAAD(aad);
  const packed = gzipSync(Buffer.from(JSON.stringify(payload)));
  const ciphertext = Buffer.concat([cipher.update(packed), cipher.final()]);
  const wrapped = publicEncrypt({...rsaPadding,key},secret);
  secret.fill(0);
  return Buffer.from(JSON.stringify({...header,nonce:encode(nonce),key:encode(wrapped),ciphertext:encode(ciphertext),tag:encode(cipher.getAuthTag())}));
}

export function openPortable(envelope, privateKey) {
  const value = JSON.parse(envelope);
  const recipient = hash(createPublicKey(privateKey).export({format:"der",type:"spki"}));
  if (value.format !== format || value.recipient !== recipient) throw Error("portable_recipient_mismatch");
  const secret = privateDecrypt({...rsaPadding,key:privateKey},decode(value.key));
  try {
    const decipher = createDecipheriv("aes-256-gcm",secret,decode(value.nonce));
    decipher.setAAD(Buffer.from(JSON.stringify({format,recipient})));
    decipher.setAuthTag(decode(value.tag));
    const packed = Buffer.concat([decipher.update(decode(value.ciphertext)),decipher.final()]);
    return JSON.parse(gunzipSync(packed,{maxOutputLength:512*1024*1024}).toString("utf8"));
  } finally {secret.fill(0);}
}
