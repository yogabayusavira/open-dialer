import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "od-triggers-"));
const mock = join(dir, "mock-ai.mjs");
writeFileSync(mock, `const original = globalThis.fetch; globalThis.fetch = (url, init) => { if (String(url).startsWith('https://api.resend.com/')) { const payload = JSON.parse(init.body); if (payload.text !== 'AI says yes; outcome Callback') return Promise.resolve(new Response(JSON.stringify({message:'Wrong email content'}), {status:400})); return Promise.resolve(new Response('{}', {status:200})); } if (!String(url).startsWith('https://api.groq.com/')) return original(url, init); const messages = JSON.parse(init.body).messages; if (messages[0]?.role !== 'system' || messages[1]?.role !== 'assistant' || messages[2]?.content !== 'Lead Test; outcome Callback') return Promise.resolve(new Response(JSON.stringify({error:{message:'Unexpected AI messages'}}), {status:400})); return Promise.resolve(new Response(JSON.stringify({choices:[{message:{content:'yes'}}]}), {status:200})); };`);
const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const server = spawn(process.execPath, ["--import", pathToFileURL(mock).href, resolve("server.mjs")], { cwd: dir, env: { ...process.env, DATABASE_URL: "", GROQ_API_KEY: "test-key", RESEND_API_KEY: "test-key", RESEND_FROM_EMAIL: "test@example.test", PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString("hex") }, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;
let cookie = "";
async function request(path, method = "GET", body) {
  const response = await fetch(base + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
  if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
  return { status: response.status, body: await response.json().catch(() => null) };
}
try {
  for (let i = 0; i < 50; i++) { try { await request("/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  assert.equal((await request("/api/setup", "POST", { name: "Owner", email: "owner@example.test", company: "Test", password: "test-password-123" })).status, 204);
  const lead = (await request("/api/leads", "POST", { name: "Test", phone: "+12025550100", company: "Test", details: { email: "lead@example.test" } })).body;
  const flow = { id: "au_multi", name: "Two triggers", on: true, trigger: "transcribed", triggers: ["transcribed", "outcome"], outcomes: ["Callback"], nodes: [{ id: "trigger", step: null, x: 0, y: 0 }, { id: "ai", step: { type: "ai", system: "Be concise", assistant: "Example", prompt: "Lead {{name}}; outcome {{outcome}}", field: "Decision" }, x: 300, y: 0 }, { id: "if", step: { type: "if", field: "detail:Decision", op: "is", value: "yes" }, x: 600, y: 0 }, { id: "follow", step: { type: "followup", days: 2 }, x: 900, y: 0 }], edges: [{ from: "trigger", port: "out", to: "ai" }, { from: "ai", port: "out", to: "if" }, { from: "if", port: "yes", to: "follow" }] };
  flow.nodes[2].step.field = "output:Decision";
  flow.nodes.push({ id: "email", step: { type: "email", to: "detail:email", subject: "Follow-up", body: "AI says {{output:Decision}}; outcome {{outcome}}" }, x: 1200, y: 0 });
  flow.edges.push({ from: "follow", port: "out", to: "email" });
  flow.nodes.push({ id: "wait", step: { type: "wait", amount: 1, unit: "minutes" }, x: 600, y: 200 }, { id: "after_wait", step: { type: "followup", days: 1 }, x: 900, y: 200 }, { id: "missing", step: { type: "email", to: "detail:email", subject: "Call", body: "Called at {{call_time}}" }, x: 600, y: 300 });
  flow.edges.push({ from: "ai", port: "out", to: "wait" }, { from: "wait", port: "out", to: "after_wait" }, { from: "ai", port: "out", to: "missing" });
  const saved = await request("/api/automations", "PUT", { automations: [flow] });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body[0].triggers, ["transcribed", "outcome"]);
  const invalid = { ...flow, triggers: ["transcribed", "lead"] };
  assert.equal((await request("/api/automations", "PUT", { automations: [invalid] })).status, 400);
  assert.deepEqual((await request("/api/state")).body.automations[0].triggers, flow.triggers);
  assert.equal((await request("/api/calls/record", "POST", { leadId: lead.id, outcome: "Callback", note: "" })).status, 201);
  const state = (await request("/api/state")).body;
  assert.equal(state.leads.find((entry) => entry.id === lead.id).details.Decision, "yes");
  assert(state.activity.some((entry) => entry.action === "Automation email sent"));
  assert(state.activity.some((entry) => entry.action === "Automation email skipped" && entry.detail.includes("call_time")));
  assert.equal(state.scheduled[0].ctx.outputs.Decision, "yes");
  assert.equal(state.scheduled[0].ctx.callId, state.calls.find((entry) => entry.outcome === "Callback").id);
  assert.match(state.leads.find((entry) => entry.id === lead.id).due, /^\d{4}-\d{2}-\d{2}/);
  console.log("Multiple triggers and AI: saving, prompt roles, output handoff, incompatible actions and secondary trigger execution passed.");
} finally {
  if (server.exitCode === null) { server.kill(); await new Promise((done) => server.once("exit", done)); }
  rmSync(dir, { recursive: true, force: true });
}
