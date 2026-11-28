import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";

const directory = mkdtempSync(join(tmpdir(), "opendialer-qualifiers-"));
const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const server = spawn(process.execPath, [resolve("server.mjs")], { cwd: directory, env: { ...process.env, DATABASE_URL: "", PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString("hex") }, stdio: "ignore" });
let cookie = "";
async function request(path, method = "GET", body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json", cookie }, body: body && JSON.stringify(body) });
  if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
  return { status: response.status, body: await response.json().catch(() => null) };
}
try {
  for (let i = 0; i < 50; i++) { try { await request("/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  assert.equal((await request("/api/setup", "POST", { name: "Owner", email: "owner@example.test", company: "Test", password: "test-password-123" })).status, 204);
  const lead = (await request("/api/leads", "POST", { name: "Test", phone: "+12025550100", campaign: "Test" })).body;
  const campaign = await request("/api/campaigns/script", "PUT", { campaign: "Test", bookingCriteria: ["Right contact", "Series B"] });
  assert.deepEqual(campaign.body.bookingCriteria, ["Right contact", "Series B"], JSON.stringify(campaign));
  const flow = { id: "au_qualifier", name: "Qualifier test", on: true, trigger: "qualified", campaigns: ["Test"], nodes: [{ id: "trigger", step: null }, { id: "check", step: { type: "if", field: "qualifier:Series B", op: "is", value: "No" } }, { id: "stage", step: { type: "stage", stage: "Lost" } }], edges: [{ from: "trigger", port: "out", to: "check" }, { from: "check", port: "yes", to: "stage" }] };
  assert.equal((await request("/api/automations", "PUT", { automations: [flow] })).status, 200);
  assert.equal((await request("/api/qualifiers", "POST", { leadId: lead.id, campaign: "Test", answers: { "Right contact": true } })).status, 400);
  assert.equal((await request("/api/qualifiers", "POST", { leadId: lead.id, campaign: "Test", answers: { "Right contact": true, "Series B": false } })).status, 200);
  const updated = (await request("/api/state")).body.leads.find((item) => item.id === lead.id);
  assert.equal(updated.qualifiers.Test.answers["Series B"], false);
  assert.equal(updated.status, "Lost");
  console.log("Qualifier answers saved and No branch ran.");
} finally { server.kill(); }
