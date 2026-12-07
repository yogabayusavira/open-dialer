import assert from "node:assert/strict";
import { createCipheriv, createHash, createHmac } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-lead-message-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
mkdirSync(join(dir, "dist"));
writeFileSync(join(dir, "dist", "index.html"), "<!doctype html><title>App</title>");
writeFileSync(join(dir, "mock.mjs"), `import {writeFileSync} from 'node:fs'; let count = 0; globalThis.fetch = async (url, options) => { if (String(url).includes('api.twilio.com')) { if (String(url).includes('/Messages/SM')) return Response.json({status: 'delivered'}); writeFileSync('twilio-request.txt', String(options.body)); return Response.json({sid: 'SM' + String(++count).padStart(32, '0'), status: 'queued'}); } if (String(url).includes('api.resend.com')) return Response.json({id: 'email-test'}); throw Error('Unexpected provider'); };`);
const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const encryptionSecret = "test-lead-message-key-not-for-production";
const seal = (value) => {
  const iv = Buffer.alloc(12, 1);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(encryptionSecret).digest(), iv);
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  return { tokenCiphertext: encrypted.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
};
const noPublicUrl = process.env.SMS_TEST_NO_PUBLIC === "1";
const server = spawn(process.execPath, ["--import", pathToFileURL(join(dir, "mock.mjs")).href, "server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: noPublicUrl ? "" : "https://example.test", OPEN_DIALER_ENCRYPTION_KEY: encryptionSecret, NODE_ENV: "development" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
let cookie = "";
async function api(path, data) {
  const response = await fetch(base + path, { method: data ? "POST" : "GET", headers: { cookie, ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
try {
  for (let i = 0; i < 50; i++) { try { await api("/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  const setup = await api("/api/setup", { name: "Demo", email: "demo@example.test", company: "Demo", password: "demo-password-123" });
  assert.equal(setup.status, 204, JSON.stringify(setup.body));
  writeFileSync(join(dir, "data", "open-dialer.json"), JSON.stringify({ leads: [{ id: "lead_test", name: "Test", phone: "+12025550100", dnc: false, campaigns: ["Roofing"] }, { id: "blocked", name: "Blocked", phone: "+12025550102", dnc: true }], activity: [], connection: { accountSid: `AC${"1".repeat(32)}`, selectedNumber: "+12025550101", ...seal("token") }, email: { key: seal("re_test"), from: "Demo Sender <demo@example.test>" } }));
  assert.equal((await fetch(base + "/api/calls/quick-lead", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: "+12025550104" }) })).status, 401);
  assert.equal((await api("/api/calls/quick-lead", { phone: "123" })).status, 400);
  assert.equal((await api("/api/calls/quick-lead", { phone: "+12025550102" })).status, 403);
  const existingLead = await api("/api/calls/quick-lead", { phone: "+12025550100" });
  assert.equal(existingLead.body.id, "lead_test");
  assert.deepEqual(existingLead.body.campaigns, ["Roofing", "No campaign"]);
  const quickLead = await api("/api/calls/quick-lead", { phone: "+12025550104" });
  assert.equal(quickLead.status, 201);
  assert.deepEqual(quickLead.body.campaigns, ["No campaign"]);
  assert.equal((await api("/api/calls/quick-lead", { phone: "2025550104" })).body.id, quickLead.body.id);
  assert.equal((await api("/api/calls/browser-start", { leadId: quickLead.body.id })).status, 201, "one-off numbers use the existing browser call flow");
  const sms = { leadId: "lead_test", channel: "sms", to: "+12025550100", text: "Hello", campaign: "Roofing" };
  const submitted = await api("/api/lead-message", sms);
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.statusTracking, true);
  const state = (await api("/api/state")).body;
  assert.equal(state.email.effectiveFrom, "Demo Sender <demo@example.test>");
  assert.equal(state.email.key, undefined);
  assert.equal(state.messages[0].direction, "outgoing");
  assert.equal(state.messages[0].body, "Hello");
  assert.equal(state.messages[0].campaign, "Roofing", "a text sent from a campaign is tagged with it");
  assert.equal(state.messages[0].status, "queued");
  const callbackAddress = new URLSearchParams(readFileSync(join(dir, "twilio-request.txt"), "utf8")).get("StatusCallback");
  assert.equal(Boolean(callbackAddress), !noPublicUrl, "callbacks are only registered for public HTTPS addresses");
  const callbackUrl = new URL(callbackAddress || "https://example.test/unused");
  assert.equal(callbackUrl.origin, "https://example.test");
  const callbackPath = callbackUrl.pathname + callbackUrl.search;
  const callback = async (status, signed = true, sid = submitted.body.sid) => {
    const params = { AccountSid: `AC${"1".repeat(32)}`, MessageSid: sid, MessageStatus: status };
    const payload = callbackUrl.origin + callbackPath + Object.keys(params).sort().map((key) => key + params[key]).join("");
    const signature = createHmac("sha1", "token").update(payload).digest("base64");
    return fetch(base + callbackPath, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": signed ? signature : "invalid" }, body: new URLSearchParams(params) });
  };
  if (!noPublicUrl) {
    assert.equal((await callback("sent", false)).status, 403, "unsigned status is rejected");
    assert.equal((await callback("sent")).status, 200);
    assert.equal((await api("/api/state")).body.messages.find((item) => item.sid === submitted.body.sid).status, "sent");
    assert.equal((await callback("delivered")).status, 200);
    assert.equal((await callback("sent")).status, 200, "out-of-order callbacks are acknowledged");
    assert.equal((await api("/api/state")).body.messages.find((item) => item.sid === submitted.body.sid).status, "delivered", "older callbacks cannot undo delivery");
  }
  assert.equal((await api("/api/unibox/reply", { messageSid: state.messages[0].sid, text: "Reply" })).status, 200);
  assert.equal((await api("/api/state")).body.messages.find((item) => item.body === "Reply").campaign, "Roofing", "a reply keeps the conversation's campaign");
  assert.equal((await fetch(base + "/api/messages/refresh-sms-status", { method: "POST" })).status, 401, "status refresh requires a signed-in user");
  assert.equal((await api("/api/messages/refresh-sms-status", {})).status, 200);
  assert.equal((await api("/api/state")).body.messages.find((item) => item.body === "Reply").status, "delivered", "a missed webhook is recovered from Twilio");
  assert.equal((await api("/api/state")).body.messages.find((item) => item.sid === submitted.body.sid).status, "delivered", "status lookup works without a public callback URL");
  const failedText = await api("/api/lead-message", { ...sms, text: "Wrong campaign", campaign: "Not hers" });
  assert.equal(failedText.status, 200);
  assert.equal((await api("/api/state")).body.messages.find((item) => item.body === "Wrong campaign").campaign, "", "a campaign the lead isn't in is dropped");
  if (!noPublicUrl) {
    assert.equal((await callback("failed", true, failedText.body.sid)).status, 200);
    assert.equal((await api("/api/state")).body.messages.find((item) => item.sid === failedText.body.sid).status, "failed", "provider failures are recorded");
  }
  assert.equal((await api("/api/unibox/reply", { messageSid: "missing", text: "Reply" })).status, 404);
  assert.equal((await api("/api/unibox/not-a-route", { text: "Reply" })).status, 404);
  assert.equal((await api("/api/lead-message", { ...sms, leadId: "blocked" })).status, 403);
  assert.equal((await api("/api/lead-message", { ...sms, to: "123" })).status, 400);
  assert.equal((await api("/api/lead-message", { ...sms, leadId: "missing" })).status, 404);
  assert.equal((await api("/api/lead-message", { ...sms, channel: "email", to: "lead@example.test", subject: "Hello" })).status, 200);
  assert.equal((await api("/api/lead-message", { ...sms, channel: "email", to: "invalid", subject: "Hello" })).status, 400);
  assert.equal((await api("/api/lead-message", { ...sms, channel: "email", to: "lead@example.test", subject: "Formatted", text: "Hi there", html: "<b>Hi</b> <script>x</script>there" })).status, 200, "formatted email sends");
  assert.equal((await api("/api/lead-message", { ...sms, channel: "email", to: "lead@example.test", subject: "Copies", cc: "a@example.test, b@example.test", bcc: "c@example.test" })).status, 200, "cc and bcc send");
  assert.equal((await api("/api/lead-message", { ...sms, channel: "email", to: "lead@example.test", subject: "Copies", cc: "not-an-email" })).status, 400, "bad cc is refused");
  const stored = JSON.parse(readFileSync(join(dir, "data", "open-dialer.json"), "utf8"));
  stored.messages.push({ sid: "unknown", from: "+12025550103", leadId: "", body: "Incoming", at: new Date().toISOString(), mediaCount: 0 });
  stored.messages.push({ sid: "blocked-message", from: "+12025550102", leadId: "blocked", body: "Incoming", at: new Date().toISOString(), mediaCount: 0 });
  delete stored.email;
  writeFileSync(join(dir, "data", "open-dialer.json"), JSON.stringify(stored));
  assert.equal((await api("/api/unibox/reply", { messageSid: "unknown", text: "Hi there" })).status, 200);
  assert.equal((await api("/api/unibox/reply", { messageSid: "blocked-message", text: "Hi there" })).status, 403);
  assert.equal((await api("/api/state")).body.messages.find((item) => item.body === "Hi there").from, "+12025550103");
  assert.equal((await api("/api/lead-message", { ...sms, channel: "email", to: "lead@example.test", subject: "Hello" })).status, 409);
  console.log("Lead messages: text, email, history and validation passed with mocked providers.");
} finally { server.kill(); }
