import assert from "node:assert/strict";
import { createCipheriv, createHash, createHmac } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-sms-automation-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
writeFileSync(join(dir, "mock.mjs"), `let count = 0; const original = globalThis.fetch; globalThis.fetch = async (url, options) => { if (!String(url).includes('api.twilio.com')) return original(url, options); return Response.json({sid: 'SM' + String(++count).padStart(32, '0')}); };`);
const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const origin = "https://incoming.example.test";
const authToken = "test-token";
const encryptionSecret = "test-sms-automation-key-not-for-production-use";
const accountSid = `AC${"1".repeat(32)}`;
const server = spawn(process.execPath, ["--import", pathToFileURL(join(dir, "mock.mjs")).href, "server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: origin, OPEN_DIALER_ENCRYPTION_KEY: encryptionSecret, NODE_ENV: "development" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
let cookie = "";
async function api(path, method = "GET", data) {
  const response = await fetch(base + path, { method, headers: { cookie, ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}
async function webhook(url, params) {
  const signature = createHmac("sha1", authToken).update(url + Object.keys(params).sort().map((key) => key + params[key]).join("")).digest("base64");
  const target = new URL(url);
  const response = await fetch(base + target.pathname + target.search, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": signature }, body: new URLSearchParams(params) });
  assert.equal(response.status, 200);
}
try {
  for (let i = 0; i < 50; i++) { try { await api("/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  await api("/api/setup", "POST", { name: "Demo", email: "demo@example.test", company: "Demo", password: "demo-password-123" });
  const iv = Buffer.alloc(12, 1);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(encryptionSecret).digest(), iv);
  const encrypted = Buffer.concat([cipher.update(authToken), cipher.final()]);
  writeFileSync(join(dir, "data", "open-dialer.json"), JSON.stringify({ leads: [{ id: "lead_test", name: "Test Lead", phone: "+12025550100", campaigns: ["Demo"], dnc: false }, { id: "blocked", name: "Blocked", phone: "+12025550102", campaigns: ["Demo"], dnc: true }, { id: "shared1", name: "Shared 1", phone: "+12025550103" }, { id: "shared2", name: "Shared 2", phone: "+12025550103" }], connection: { selectedNumber: "+12025550101", accountSid, tokenCiphertext: encrypted.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") } }));
  const flow = { id: "au_sms", name: "Text reply", on: true, trigger: "sms_received", campaigns: ["Demo"], nodes: [{ id: "trigger", step: null }, { id: "if", step: { type: "if", field: "message", op: "contains", value: "yes" } }, { id: "sms", step: { type: "sms", text: "Received: {{message}}" } }, { id: "wait", step: { type: "wait", amount: 1, unit: "days" } }, { id: "after", step: { type: "followup", days: 1 } }], edges: [{ from: "trigger", port: "out", to: "if" }, { from: "if", port: "yes", to: "sms" }, { from: "sms", port: "out", to: "wait" }, { from: "wait", port: "out", to: "after" }] };
  const outcome = { id: "au_outcome", name: "Outcome text", on: true, trigger: "outcome", outcomes: ["Callback"], nodes: [{ id: "trigger", step: null }, { id: "sms", step: { type: "sms", text: "Outcome text" } }], edges: [{ from: "trigger", port: "out", to: "sms" }] };
  const saved = await api("/api/automations", "PUT", { automations: [flow, outcome] });
  assert.equal(saved[0].trigger, "sms_received");
  const { smsUrl } = await api("/api/twilio/incoming-setup");
  const sms = { AccountSid: accountSid, MessageSid: `SM${"5".repeat(32)}`, From: "+12025550100", To: "+12025550101", Body: "Yes please", NumMedia: "0" };
  await webhook(smsUrl, sms);
  await webhook(smsUrl, sms);
  let state = await api("/api/state");
  assert.equal(state.messages.filter((item) => item.direction === "outgoing").length, 1);
  assert.equal(state.messages.find((item) => item.direction === "outgoing").body, "Received: Yes please");
  assert.equal(state.messages.find((item) => item.direction === "outgoing").leadId, "lead_test");
  assert.equal(state.scheduled[0].ctx.message, "Yes please");
  await webhook(smsUrl, { ...sms, MessageSid: `SM${"6".repeat(32)}`, Body: "No thanks" });
  await webhook(smsUrl, { ...sms, MessageSid: `SM${"7".repeat(32)}`, Body: "STOP" });
  await webhook(smsUrl, { ...sms, MessageSid: `SM${"8".repeat(32)}`, From: "+12025550199" });
  await webhook(smsUrl, { ...sms, MessageSid: `SM${"9".repeat(32)}`, From: "+12025550103" });
  await webhook(smsUrl, { ...sms, MessageSid: `SM${"a".repeat(32)}`, From: "+12025550102" });
  state = await api("/api/state");
  assert.equal(state.messages.filter((item) => item.direction === "outgoing").length, 1);
  assert(state.activity.some((item) => item.action === "Automation text skipped"));
  await api("/api/calls/record", "POST", { leadId: "lead_test", outcome: "Callback", note: "" });
  state = await api("/api/state");
  assert(state.messages.some((item) => item.direction === "outgoing" && item.body === "Outcome text"));
  console.log("SMS automations: received-text condition, history, deduplication, opt-outs, matching, suppression and other triggers passed.");
} finally { server.kill(); }
