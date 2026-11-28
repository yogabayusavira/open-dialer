import assert from "node:assert/strict";
import { createCipheriv, createHash, createHmac } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-incoming-test-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
const probe = createServer();
await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const origin = "https://incoming.example.test";
const authToken = "test-twilio-token";
const encryptionSecret = "test-incoming-only-not-a-production-key";
const accountSid = `AC${"1".repeat(32)}`;
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: origin, OPEN_DIALER_ENCRYPTION_KEY: encryptionSecret, NODE_ENV: "development" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
let cookie = "";
async function api(path, data, method = data ? "POST" : "GET") {
  const response = await fetch(base + path, { method, headers: { ...(data ? { "content-type": "application/json" } : {}), cookie }, body: data ? JSON.stringify(data) : undefined });
  if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}
async function webhook(publicUrl, params, signed = true) {
  const url = new URL(publicUrl);
  const signature = createHmac("sha1", authToken).update(publicUrl + Object.keys(params).sort().map((key) => key + params[key]).join("")).digest("base64");
  return fetch(base + url.pathname + url.search, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...(signed ? { "x-twilio-signature": signature } : {}) }, body: new URLSearchParams(params) });
}
try {
  for (let i = 0; i < 50; i++) { try { await api("/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((resolve) => setTimeout(resolve, 100)); } }
  await api("/api/setup", { name: "Demo", email: "demo@example.test", company: "Demo", password: "demo-password-123" });
  const iv = Buffer.alloc(12, 1);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(encryptionSecret).digest(), iv);
  const encrypted = Buffer.concat([cipher.update(authToken), cipher.final()]);
  writeFileSync(join(dir, "data", "open-dialer.json"), JSON.stringify({ leads: [{ id: "lead_test", name: "Test Lead", company: "Example", phone: "+12025550100", campaigns: ["Demo"], status: "New", dnc: false }], calls: [], activity: [], connection: { selectedNumber: "+12025550101", accountSid, tokenCiphertext: encrypted.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") } }));
  assert.equal((await api("/api/state")).settings?.features?.incomingCalls, undefined);
  const { voiceUrl, smsUrl } = await api("/api/twilio/incoming-setup");
  const sms = { AccountSid: accountSid, MessageSid: `SM${"5".repeat(32)}`, From: "+12025550100", To: "+12025550101", Body: "Hello", NumMedia: "0" };
  assert.equal((await webhook(smsUrl, sms, false)).status, 403);
  assert.equal((await webhook(smsUrl, { ...sms, To: "+12025550199" })).status, 400);
  assert.equal((await webhook(smsUrl, sms)).status, 200);
  assert.equal((await webhook(smsUrl, sms)).status, 200);
  const messages = (await api("/api/state")).messages;
  assert.equal(messages.length, 1);
  assert.equal(messages[0].leadId, "lead_test");
  assert.equal(messages[0].body, "Hello");
  const callSid = `CA${"2".repeat(32)}`;
  const body = { AccountSid: accountSid, CallSid: callSid, From: "+12025550100", To: "+12025550101" };
  assert.equal((await webhook(voiceUrl, body)).status, 200);
  await api("/api/settings/features", { incomingCalls: false }, "PATCH");
  assert.equal((await webhook(voiceUrl, body)).status, 403);
  await api("/api/settings/features", { incomingCalls: true }, "PATCH");
  assert.equal((await webhook(voiceUrl, body, false)).status, 403);
  assert.equal((await webhook(voiceUrl, { ...body, To: "+12025550199" })).status, 400);
  const response = await webhook(voiceUrl, body);
  assert.equal(response.status, 200);
  const twiml = await response.text();
  assert.match(twiml, /<Client statusCallback=/);
  const statusUrl = twiml.match(/statusCallback="([^"]+)"/)[1].replaceAll("&amp;", "&");
  const resultUrl = twiml.match(/action="([^"]+)"/)[1].replaceAll("&amp;", "&");
  await webhook(voiceUrl, body);
  assert.equal((await api("/api/state")).calls.filter((call) => call.sid === callSid).length, 1);
  const status = { AccountSid: accountSid, ParentCallSid: callSid, CallSid: `CA${"3".repeat(32)}`, CallStatus: "no-answer" };
  assert.equal((await webhook(statusUrl, status, false)).status, 403);
  assert.equal((await webhook(statusUrl, status)).status, 200);
  let call = (await api("/api/state")).calls.find((item) => item.sid === callSid);
  assert.equal(call.leadId, "lead_test");
  assert.equal(call.outcome, "Missed");
  await webhook(statusUrl, { ...status, CallStatus: "in-progress" });
  await webhook(statusUrl, status);
  await webhook(resultUrl, { AccountSid: accountSid, CallSid: callSid, DialCallStatus: "completed", DialCallDuration: "12" });
  call = (await api("/api/state")).calls.find((item) => item.sid === callSid);
  assert.equal(call.outcome, "Answered");
  assert.equal(call.seconds, 12);
  const unknownSid = `CA${"4".repeat(32)}`;
  await webhook(voiceUrl, { ...body, CallSid: unknownSid, From: "+12025550999" });
  assert.equal((await api("/api/state")).calls.find((item) => item.sid === unknownSid).leadId, "");
  console.log("Incoming calls: signed webhooks, deduplication, caller matching, missed and answered callbacks passed.");
} finally { server.kill(); }
