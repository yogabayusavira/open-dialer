import assert from "node:assert/strict";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

// Admin settings: the companies list, adding, renaming and deleting a company (its data really goes), admin roles and
// handing over ownership.
const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-admin-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data", "files"), { recursive: true });
mkdirSync(join(dir, "dist"));
writeFileSync(join(dir, "dist", "index.html"), "<!doctype html><title>App</title>");

const password = "admin-password-123";
const hash = () => { const salt = randomBytes(16); return `scrypt$${salt.toString("base64")}$${scryptSync(password, salt, 64).toString("base64")}`; };
let made = 0;
const person = (id, workspace, role, extra = {}) => ({ id, email: `${id}@example.test`, name: id, role, workspace, passwordHash: hash(), sessionVersion: 0, createdAt: `2026-01-0${++made}T00:00:00.000Z`, ...extra });
const blobFile = (id) => join(dir, "data", "files", `${createHash("sha256").update(id).digest("hex")}.json`);
const accountsFile = blobFile("accounts");
writeFileSync(accountsFile, JSON.stringify({
  users: [
    person("ann", "workspace", "owner", { serverRole: "owner", admin: true }),
    person("sue", "workspace", "caller", { serverRole: "sudo", admin: true }),
    person("al", "workspace", "caller", { serverRole: "admin", admin: true }),
    person("bob", "ws_acme", "owner"),
    person("cal", "ws_acme", "caller"),
    person("max", "ws_held", "owner"),
    person("pat", "ws_held", "caller", { serverRole: "admin", admin: true }),
  ],
  workspaces: [{ id: "workspace", name: "Northline" }, { id: "ws_acme", name: "Acme" }, { id: "ws_held", name: "Held" }],
}));
// Acme has a lead, a voicemail recording and a script PDF stored on their own.
const acmeState = join(dir, "data", "ws_acme.json");
writeFileSync(acmeState, JSON.stringify({ leads: [{ id: "lead_1", name: "Lead", phone: "+15555550100", campaigns: ["Spring"] }], activity: [], voicemails: [{ id: "vm_1", name: "Hello" }], campaignSettings: { Spring: {} } }));
// Held has Twilio connected and an AI key, so its status reads on.
writeFileSync(join(dir, "data", "ws_held.json"), JSON.stringify({ leads: [], activity: [], connection: { accountSid: "ACtest", selectedNumber: "+15555550100" }, ai: { key: "test" } }));
writeFileSync(blobFile("ws_acme:voicemail-file:vm_1"), JSON.stringify({ type: "audio/mpeg", data: "" }));
writeFileSync(blobFile("ws_acme:script-pdf:Spring"), JSON.stringify({ name: "s.pdf", data: "" }));

const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: "https://example.test", OPEN_DIALER_ENCRYPTION_KEY: "test-admin-key-not-for-production", NODE_ENV: "development", RESEND_API_KEY: "", RESEND_FROM_EMAIL: "" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
const cookies = {};
async function api(who, path, method = "GET", data) {
  const response = await fetch(base + path, { method, headers: { cookie: cookies[who] || "", ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  if (response.headers.get("set-cookie")) cookies[who] = response.headers.get("set-cookie").split(";")[0];
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const accounts = () => JSON.parse(readFileSync(accountsFile, "utf8"));
const user = (id) => accounts().users.find((item) => item.id === id);

try {
  for (let i = 0; i < 50; i++) { try { await api("x", "/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  for (const id of ["ann", "sue", "al", "bob"]) assert.equal((await api(id, "/api/session", "POST", { email: `${id}@example.test`, password })).status, 204, `${id} signs in`);

  // Only people with a server role reach Admin settings.
  assert.equal((await api("bob", "/api/admin/companies")).status, 403);
  assert.equal((await api("bob", "/api/admin/companies/ws_acme", "PATCH", { name: "Nope" })).status, 403);
  const list = (await api("al", "/api/admin/companies")).body.companies;
  assert.deepEqual(list.map((item) => item.name), ["Northline", "Acme", "Held"]);
  assert.equal(list.find((item) => item.id === "ws_acme").people.length, 2);
  assert.equal(list.find((item) => item.id === "ws_acme").twilio, false);
  assert.equal(list.find((item) => item.id === "ws_held").twilio, true, "status is read from each company's own record");
  assert.equal(list.find((item) => item.id === "ws_held").ai, true);

  // Add and rename.
  const added = await api("al", "/api/companies", "POST", { company: "Lopez Plumbing", name: "Lu", email: "lu@example.test" });
  assert.equal(added.status, 201);
  assert.ok(added.body.link, "no email set up, so the link comes back");
  const lopez = accounts().workspaces.find((item) => item.name === "Lopez Plumbing");
  assert.equal((await api("al", `/api/admin/companies/${lopez.id}`, "PATCH", { name: "Lopez & Sons" })).status, 200);
  assert.equal(accounts().workspaces.find((item) => item.id === lopez.id).name, "Lopez & Sons");
  assert.equal((await api("al", "/api/admin/people/link", "POST", { id: "bob" })).status, 200, "admins can resend a manager's link");
  assert.equal((await api("al", "/api/admin/people/link", "POST", { id: "sue" })).status, 403, "but not to a sudo admin");

  // Delete: needs the exact name, refused while the company holds an admin, and really removes the data.
  assert.equal((await api("al", "/api/admin/companies/ws_acme", "DELETE", { name: "acme" })).status, 400);
  assert.equal((await api("al", "/api/admin/companies/ws_held", "DELETE", { name: "Held" })).status, 409);
  assert.equal((await api("al", "/api/admin/companies/workspace", "DELETE", { name: "Northline" })).status, 409, "the Owner's company can't go");
  assert.equal((await api("al", "/api/admin/companies/ws_acme", "DELETE", { name: "Acme" })).status, 204);
  assert.equal(existsSync(acmeState), false, "workspace record gone");
  assert.equal(existsSync(blobFile("ws_acme:voicemail-file:vm_1")), false, "voicemail audio gone");
  assert.equal(existsSync(blobFile("ws_acme:script-pdf:Spring")), false, "script PDF gone");
  assert.equal(accounts().workspaces.some((item) => item.id === "ws_acme"), false);
  assert.equal(accounts().users.some((item) => item.workspace === "ws_acme"), false, "its people are gone");
  assert.equal((await api("bob", "/api/state")).status, 401, "and can't sign in");

  // Admin roles: admins can't change them; sudo admins can; nobody changes the Owner or themself.
  assert.equal((await api("al", "/api/admin/people", "PATCH", { email: "max@example.test", serverRole: "admin" })).status, 403);
  assert.equal((await api("sue", "/api/admin/people", "PATCH", { email: "max@example.test", serverRole: "owner" })).status, 400, "owner is never granted this way");
  assert.equal((await api("sue", "/api/admin/people", "PATCH", { email: "nobody@example.test", serverRole: "admin" })).status, 404);
  assert.equal((await api("sue", "/api/admin/people", "PATCH", { email: "max@example.test", serverRole: "sudo" })).status, 200);
  assert.equal(user("max").serverRole, "sudo");
  assert.equal(user("max").admin, true);
  assert.equal(user("max").role, "owner", "company role unchanged");
  assert.equal((await api("sue", "/api/admin/people", "PATCH", { id: "ann", serverRole: null })).status, 403, "nobody changes the Owner");
  assert.equal((await api("sue", "/api/admin/people", "PATCH", { id: "sue", serverRole: null })).status, 400, "nor themself");
  assert.equal((await api("sue", "/api/admin/people", "PATCH", { id: "al", serverRole: null })).status, 200);
  assert.equal(user("al").serverRole, undefined);
  assert.equal(user("al").admin, undefined, "old flag cleared too, or older builds would bring the role back");
  assert.equal((await api("al", "/api/admin/companies")).status, 403, "loses Admin settings at once");

  // Handing over ownership.
  assert.equal((await api("sue", "/api/admin/transfer", "POST", { id: "max" })).status, 403, "only the Owner");
  assert.equal((await api("ann", "/api/admin/transfer", "POST", { id: added.body.user.id })).status, 400, "not to someone who hasn't joined");
  assert.equal((await api("ann", "/api/admin/transfer", "POST", { id: "sue" })).status, 204);
  assert.equal(user("sue").serverRole, "owner");
  assert.equal(user("ann").serverRole, "sudo");
  assert.equal(accounts().users.filter((item) => item.serverRole === "owner").length, 1);
  console.log("Admin settings: companies list, add, rename, delete with data cleanup, admin roles and ownership transfer passed.");
} finally { server.kill(); }
