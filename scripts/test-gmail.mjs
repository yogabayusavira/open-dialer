import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-gmail-test-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
const mock = `const old = globalThis.fetch; const interval = globalThis.setInterval; globalThis.setInterval = (fn, ms, ...args) => interval(fn, ms === 60000 ? 1000 : ms, ...args); let sent = 0; globalThis.fetch = async (url, opts = {}) => { url = String(url); if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token:'test-access', refresh_token:'test-refresh',scope:'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly' }); if (url.endsWith('/profile')) return Response.json({emailAddress:'owner@example.test'}); if (url.endsWith('/settings/sendAs')) return Response.json({sendAs:[{sendAsEmail:'owner@example.test',isPrimary:true,isDefault:true},{sendAsEmail:'alias@example.test',verificationStatus:'accepted'},{sendAsEmail:'pending@example.test',verificationStatus:'pending'}]}); if (url.includes('/messages/send')) { const body = JSON.parse(opts.body); const mime = Buffer.from(body.raw,'base64url').toString(); if (!mime.includes('From: alias@example.test')) throw Error('Wrong sender'); return Response.json({id:'out'+(++sent),threadId:body.threadId || 'thread'+sent}); } if (url.includes('/messages/')) return Response.json({payload:{headers:[{name:'Message-ID',value:'<test@example.test>'}]}}); if (url.includes('/threads/')) return Response.json({messages:[{id:'reply'+url.split('/threads/')[1].split('?')[0].replace('thread',''), internalDate:String(Date.now()+100), labelIds:['INBOX'],payload:{mimeType:'text/plain',body:{data:Buffer.from('Thanks!').toString('base64url')},headers:[{name:'From',value:'Lead <lead@example.test>'},{name:'Subject',value:'Hello'}]}}]}); return old(url,opts); };`;
writeFileSync(join(dir, "mock.mjs"), mock);
const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const base = `http://localhost:${port}`;
const server = spawn(process.execPath, ["--import", pathToFileURL(join(dir, "mock.mjs")).href, "server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_ENCRYPTION_KEY: "test-gmail-encryption-key-not-for-production", GMAIL_CLIENT_ID: "test-client", GMAIL_CLIENT_SECRET: "test-secret", GMAIL_REDIRECT_URI: `${base}/api/gmail/callback`, NODE_ENV: "development" }, stdio: "pipe" });
let session = "";
async function api(path, method = "GET", data, cookie = session) {
  const response = await fetch(base + path, { method, redirect: "manual", headers: { cookie, ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  return { status: response.status, cookies: response.headers.get("set-cookie") || "", body: await response.json().catch(() => null) };
}
try {
  for (let i = 0; i < 50; i++) { try { await api("/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  const setup = await api("/api/setup", "POST", { name: "Owner", email: "owner@example.test", company: "Test", password: "test-password-123" });
  assert.equal(setup.status, 204); session = setup.cookies.split(";")[0];
  const lead = (await api("/api/leads", "POST", { name: "Lead", phone: "+12025550100", details: { email: "lead@example.test" } })).body;
  const start = await api("/api/gmail/start", "POST");
  assert.equal(start.status, 200);
  const auth = new URL(start.body.url); const state = auth.searchParams.get("state");
  assert(auth.searchParams.get("code_challenge"));
  assert.equal((await api(`/api/gmail/callback?state=${state}&code=test`, "GET", null, session)).status, 400);
  const retry = await api("/api/gmail/start", "POST");
  const retryState = new URL(retry.body.url).searchParams.get("state");
  const oauthCookie = retry.cookies.split(";")[0];
  assert.equal((await api(`/api/gmail/callback?state=${retryState}&code=test`, "GET", null, oauthCookie)).status, 200);
  assert.equal((await api(`/api/gmail/callback?state=${retryState}&code=test`, "GET", null, oauthCookie)).status, 401);
  let current = (await api("/api/state")).body;
  assert.deepEqual(current.gmail.aliases.map((alias) => alias.email), ["owner@example.test", "alias@example.test"]);
  assert(!JSON.stringify(current).includes("test-refresh"));
  assert.equal((await api("/api/gmail/sender", "POST", { from: "pending@example.test" })).status, 400);
  assert.equal((await api("/api/gmail/sender", "POST", { from: "alias@example.test" })).status, 200);
  const sent = await api("/api/lead-message", "POST", { leadId: lead.id, channel: "email", to: "lead@example.test", subject: "Hello", text: "Test email" });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  current = (await api("/api/state")).body;
  const outgoing = current.messages.find((item) => item.channel === "email");
  assert.equal(outgoing.sender, "alias@example.test");
  assert.equal(outgoing.provider, "gmail");
  for (let i = 0; i < 30; i++) { current = (await api("/api/state")).body; if (current.messages.some((item) => item.sid === "gmail:reply1")) break; await new Promise((done) => setTimeout(done, 100)); }
  assert(current.messages.some((item) => item.sid === "gmail:reply1" && item.body === "Thanks!" && item.provider === "gmail"));
  assert.equal((await api("/api/unibox/reply", "POST", { messageSid: "gmail:reply1", text: "Thanks back" })).status, 200);
  const flow = { id: "au_email", name: "Follow up", on: true, trigger: "outcome", outcomes: ["Callback"], nodes: [{ id: "trigger", step: null }, { id: "email", step: { type: "email", from: "alias@example.test", to: "detail:email", subject: "Hello", body: "Following up" } }, { id: "wait", step: { type: "wait", amount: 1, unit: "minutes" } }, { id: "stage", step: { type: "stage", stage: "Won" } }], edges: [{ from: "trigger", port: "out", to: "email" }, { from: "email", port: "out", to: "wait" }, { from: "wait", port: "out", to: "stage" }] };
  assert.equal((await api("/api/automations", "PUT", { automations: [flow] })).status, 200);
  assert.equal((await api("/api/calls/record", "POST", { leadId: lead.id, outcome: "Callback", note: "" })).status, 201);
  current = (await api("/api/state")).body;
  assert.equal(current.scheduled.length, 1);
  assert.equal(current.scheduled[0].ctx.emailThread, "thread3");
  const storedPath = join(dir, "data", "open-dialer.json");
  const stored = JSON.parse(readFileSync(storedPath, "utf8"));
  stored.scheduled[0].runAt = Date.now() - 1;
  writeFileSync(storedPath, JSON.stringify(stored));
  for (let i = 0; i < 30; i++) { current = (await api("/api/state")).body; if (!current.scheduled.length) break; await new Promise((done) => setTimeout(done, 100)); }
  assert.equal(current.scheduled.length, 0);
  assert.notEqual(current.leads.find((item) => item.id === lead.id).status, "Won");
  assert(!readFileSync(join(dir, "data", "open-dialer.json"), "utf8").includes("test-refresh"));
  assert.equal((await api("/api/calls/record", "POST", { leadId: lead.id, outcome: "Callback", note: "" })).status, 201);
  const pending = JSON.parse(readFileSync(storedPath, "utf8"));
  assert.equal(pending.scheduled.length, 1);
  pending.scheduled[0].runAt = Date.now() - 1;
  writeFileSync(storedPath, JSON.stringify(pending));
  assert.equal((await api("/api/gmail/connection", "DELETE")).status, 200);
  await new Promise((done) => setTimeout(done, 1800));
  current = (await api("/api/state")).body;
  assert.equal(current.scheduled.length, 1, "a disconnected mailbox must hold a waiting follow-up");
  console.log("Gmail: OAuth state, encrypted token, aliases, send, reply sync, stop-on-reply and disconnected mailbox passed with a mocked provider.");
} finally { server.kill(); }


