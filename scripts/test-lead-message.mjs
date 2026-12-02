import assert from "node:assert/strict";
import { createCipheriv, createHash } from "node:crypto";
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
writeFileSync(join(dir, "mock.mjs"), `let count = 0; globalThis.fetch = async (url) => { if (String(url).includes('api.twilio.com')) return Response.json({sid: 'SM' + String(++count).padStart(32, '0')}); if (String(url).includes('api.resend.com')) return Response.json({id: 'email-test'}); throw Error('Unexpected provider'); };`);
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
const server = spawn(process.execPath, ["--import", pathToFileURL(join(dir, "mock.mjs")).href, "server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: "https://example.test", OPEN_DIALER_ENCRYPTION_KEY: encryptionSecret, NODE_ENV: "development" }, stdio: "pipe" });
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
  const sms = { leadId: "lead_test", channel: "sms", to: "+12025550100", text: "Hello", campaign: "Roofing" };
  assert.equal((await api("/api/lead-message", sms)).status, 200);
  const state = (await api("/api/state")).body;
  assert.equal(state.email.effectiveFrom, "Demo Sender <demo@example.test>");
  assert.equal(state.email.key, undefined);
  assert.equal(state.messages[0].direction, "outgoing");
  assert.equal(state.messages[0].body, "Hello");
  assert.equal(state.messages[0].campaign, "Roofing", "a text sent from a campaign is tagged with it");
  assert.equal((await api("/api/unibox/reply", { messageSid: state.messages[0].sid, text: "Reply" })).status, 200);
  assert.equal((await api("/api/state")).body.messages.find((item) => item.body === "Reply").campaign, "Roofing", "a reply keeps the conversation's campaign");
  assert.equal((await api("/api/lead-message", { ...sms, text: "Wrong campaign", campaign: "Not hers" })).status, 200);
  assert.equal((await api("/api/state")).body.messages.find((item) => item.body === "Wrong campaign").campaign, "", "a campaign the lead isn't in is dropped");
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
