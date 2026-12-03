import assert from "node:assert/strict";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

// Opening a company from Admin settings: a server admin works inside it as its manager, nobody else can, and it ends
// when the admin role or the company goes.
const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-opening-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data", "files"), { recursive: true });
mkdirSync(join(dir, "dist"));
writeFileSync(join(dir, "dist", "index.html"), "<!doctype html><title>App</title>");

const password = "opening-password-123";
const hash = () => { const salt = randomBytes(16); return `scrypt$${salt.toString("base64")}$${scryptSync(password, salt, 64).toString("base64")}`; };
let made = 0;
const person = (id, workspace, role, extra = {}) => ({ id, email: `${id}@example.test`, name: id, role, workspace, passwordHash: hash(), sessionVersion: 0, createdAt: `2026-01-0${++made}T00:00:00.000Z`, ...extra });
const accountsFile = join(dir, "data", "files", `${createHash("sha256").update("accounts").digest("hex")}.json`);
writeFileSync(accountsFile, JSON.stringify({
  users: [
    person("ann", "workspace", "owner", { serverRole: "owner", admin: true }),
    person("sue", "workspace", "owner", { serverRole: "sudo", admin: true }),
    person("al", "workspace", "caller", { serverRole: "admin", admin: true }), // only a caller at home
    person("bob", "ws_acme", "owner"),
    person("cal", "ws_acme", "caller"),
    person("max", "ws_gone", "owner"),
  ],
  workspaces: [{ id: "workspace", name: "Northline" }, { id: "ws_acme", name: "Acme" }, { id: "ws_gone", name: "Gone" }],
}));
const lead = (id, name) => ({ id, name, phone: "+15555550100", campaigns: [] });
writeFileSync(join(dir, "data", "open-dialer.json"), JSON.stringify({ leads: [lead("home_1", "Home lead")], activity: [] }));
writeFileSync(join(dir, "data", "ws_acme.json"), JSON.stringify({ leads: [lead("acme_1", "Acme lead"), lead("acme_2", "Acme lead 2")], activity: [] }));

const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: "https://example.test", OPEN_DIALER_ENCRYPTION_KEY: "test-opening-key-not-for-production", NODE_ENV: "development", RESEND_API_KEY: "", RESEND_FROM_EMAIL: "" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
// Each person's cookies by name, so the session and the opened-company cookie are kept apart.
const jars = {};
const cookieHeader = (who) => Object.entries(jars[who] || {}).map(([key, value]) => `${key}=${value}`).join("; ");
async function api(who, path, method = "GET", data, extraCookie = "") {
  const response = await fetch(base + path, { method, headers: { cookie: [cookieHeader(who), extraCookie].filter(Boolean).join("; "), ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const [key, ...rest] = pair.split("=");
    jars[who] = { ...jars[who], [key]: rest.join("=") };
    if (!rest.join("=")) delete jars[who][key];
  }
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const state = async (who) => (await api(who, "/api/state")).body;
const leadIds = async (who) => (await state(who)).leads.map((item) => item.id).sort();

try {
  for (let i = 0; i < 50; i++) { try { await api("x", "/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  for (const id of ["ann", "sue", "al", "bob"]) assert.equal((await api(id, "/api/session", "POST", { email: `${id}@example.test`, password })).status, 204, `${id} signs in`);

  // At home, a caller-admin sees only their own assigned leads (none) and no acting line.
  assert.deepEqual(await leadIds("al"), []);
  assert.equal((await state("al")).acting, null);

  // Opening Acme: its leads, team and name, with manager rights, and the way home.
  assert.equal((await api("al", "/api/admin/open", "POST", { id: "nope" })).status, 404);
  assert.equal((await api("al", "/api/admin/open", "POST", { id: "ws_acme" })).status, 204);
  const inside = await state("al");
  assert.deepEqual(inside.leads.map((item) => item.id).sort(), ["acme_1", "acme_2"]);
  assert.equal(inside.workspace.name, "Acme");
  assert.equal(inside.me.role, "owner", "works as Acme's manager");
  assert.equal(inside.me.home, "workspace");
  assert.deepEqual(inside.acting, { id: "ws_acme", home: "Northline" });
  assert.deepEqual(inside.team.map((item) => item.id).sort(), ["bob", "cal"], "Acme's team, not the admin's");
  assert.equal((await api("al", "/api/leads", "POST", { name: "Made inside", phone: "+15555550111" })).status, 201);
  assert.ok(JSON.parse(readFileSync(join(dir, "data", "ws_acme.json"), "utf8")).leads.some((item) => item.name === "Made inside"), "saved to Acme");
  assert.equal((await api("al", "/api/workspace", "PATCH", { name: "Acme Co" })).status, 200, "manager-only actions work");
  assert.equal(JSON.parse(readFileSync(accountsFile, "utf8")).workspaces.find((item) => item.id === "ws_acme").name, "Acme Co");

  // Nobody else gets in: a manager can't open, and an admin's cookie doesn't work for anyone else.
  assert.equal((await api("bob", "/api/admin/open", "POST", { id: "workspace" })).status, 403);
  const stolen = `open_dialer_company=${jars.al.open_dialer_company}`;
  assert.deepEqual(await leadIds("bob"), ["acme_1", "acme_2", (await state("bob")).leads.find((item) => item.name === "Made inside").id].sort(), "bob stays in Acme");
  const sue = await api("sue", "/api/state", "GET", undefined, stolen);
  assert.equal(sue.body.workspace.id, "workspace", "a cookie made for someone else is ignored");
  assert.equal(sue.body.acting, null);

  // Going back.
  assert.equal((await api("al", "/api/admin/close", "POST", {})).status, 204);
  assert.equal((await state("al")).workspace.id, "workspace");
  assert.equal((await state("al")).acting, null);
  // Opening your own company is just being home.
  await api("ann", "/api/admin/open", "POST", { id: "workspace" });
  assert.equal((await state("ann")).acting, null);

  // It ends when the admin role is taken away...
  await api("al", "/api/admin/open", "POST", { id: "ws_acme" });
  assert.equal((await state("al")).workspace.id, "ws_acme");
  assert.equal((await api("sue", "/api/admin/people", "PATCH", { id: "al", serverRole: null })).status, 200);
  const after = await state("al");
  assert.equal(after.workspace.id, "workspace", "back home at once");
  assert.equal(after.acting, null);
  assert.equal(after.me.role, "caller");
  // ...or when the company is deleted.
  await api("ann", "/api/admin/open", "POST", { id: "ws_gone" });
  assert.equal((await state("ann")).workspace.id, "ws_gone");
  assert.equal((await api("sue", "/api/admin/companies/ws_gone", "DELETE", { name: "Gone" })).status, 204);
  assert.equal((await state("ann")).workspace.id, "workspace");
  console.log("Opening a company: admin works inside as its manager, others can't, and it ends with the role or the company.");
} finally { server.kill(); }
