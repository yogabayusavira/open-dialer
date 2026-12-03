import assert from "node:assert/strict";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

// Server roles (Owner > sudo admin > admin) and the protections around them, starting from an accounts file made
// before server roles existed (only `admin: true` on the installer).
const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-roles-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data", "files"), { recursive: true });
mkdirSync(join(dir, "dist"));
writeFileSync(join(dir, "dist", "index.html"), "<!doctype html><title>App</title>");

const password = "roles-password-123";
const hash = () => { const salt = randomBytes(16); return `scrypt$${salt.toString("base64")}$${scryptSync(password, salt, 64).toString("base64")}`; };
const person = (id, role, extra = {}) => ({ id, email: `${id}@example.test`, name: id, role, workspace: "workspace", passwordHash: hash(), sessionVersion: 0, createdAt: `2026-01-0${Object.keys(people).length + 1}T00:00:00.000Z`, ...extra });
const people = {};
people.ann = person("ann", "owner", { admin: true }); // installed it, before server roles existed
people.bob = person("bob", "owner");
people.eve = person("eve", "owner", { serverRole: "sudo", admin: true });
people.fay = person("fay", "owner", { serverRole: "admin", admin: true });
people.cal = person("cal", "caller");
const accountsFile = join(dir, "data", "files", `${createHash("sha256").update("accounts").digest("hex")}.json`);
writeFileSync(accountsFile, JSON.stringify({ users: Object.values(people), workspaces: [{ id: "workspace", name: "Northline" }] }));

const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: "https://example.test", OPEN_DIALER_ENCRYPTION_KEY: "test-roles-key-not-for-production", NODE_ENV: "development", RESEND_API_KEY: "", RESEND_FROM_EMAIL: "" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
const cookies = {};
async function api(who, path, method = "GET", data) {
  const response = await fetch(base + path, { method, headers: { cookie: cookies[who] || "", ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  if (response.headers.get("set-cookie")) cookies[who] = response.headers.get("set-cookie").split(";")[0];
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const patch = (who, target, data) => api(who, `/api/team/${target}`, "PATCH", data);
const roleOf = (id) => JSON.parse(readFileSync(accountsFile, "utf8")).users.find((user) => user.id === id);

try {
  for (let i = 0; i < 50; i++) { try { await api("x", "/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  for (const id of Object.keys(people)) assert.equal((await api(id, "/api/session", "POST", { email: `${id}@example.test`, password })).status, 204, `${id} signs in`);

  // The installer from before server roles becomes the Owner; stored roles stay readable by older builds.
  const annState = (await api("ann", "/api/state")).body;
  assert.equal(annState.me.serverRole, "owner");
  assert.equal((await api("ann", "/api/admin/companies")).status, 200, "the Owner sees Companies");
  assert.equal((await api("bob", "/api/admin/companies")).status, 403, "a plain manager doesn't");
  assert.equal((await api("bob", "/api/state")).body.me.serverRole, undefined);

  // A manager can't touch anyone who runs the server, including sending them a sign-in link.
  assert.equal((await patch("bob", "ann", { role: "caller" })).status, 403);
  assert.equal((await patch("bob", "fay", { role: "caller" })).status, 403);
  assert.equal((await patch("bob", "ann", { sendLink: true })).status, 403);
  assert.equal((await api("bob", "/api/team/eve", "DELETE")).status, 403);
  assert.equal((await patch("bob", "cal", { role: "manager" })).status, 200, "managers still manage normal people");
  assert.equal(roleOf("cal").role, "owner", "manager is stored as owner");
  assert.equal((await patch("bob", "cal", { role: "caller" })).status, 200);

  // An admin can't change a sudo admin or the Owner; a sudo admin can change admins and other sudos, never the Owner.
  assert.equal((await patch("fay", "eve", { role: "caller" })).status, 403);
  assert.equal((await patch("fay", "ann", { role: "caller" })).status, 403);
  assert.equal((await patch("fay", "bob", { role: "caller" })).status, 200, "admins manage normal people");
  assert.equal((await patch("eve", "ann", { role: "caller" })).status, 403, "nobody touches the Owner");
  assert.equal((await patch("eve", "ann", { sendLink: true })).status, 403);
  assert.equal((await patch("eve", "fay", { role: "caller" })).status, 200, "a sudo admin manages admins");
  assert.equal((await patch("ann", "eve", { role: "caller" })).status, 200, "the Owner manages sudo admins");
  assert.equal(roleOf("ann").role, "owner");
  assert.equal(roleOf("ann").serverRole, "owner");
  assert.equal(roleOf("ann").admin, true, "the old admin flag stays in step");

  // Inviting with the new role name, and adding companies.
  const invited = await api("ann", "/api/team", "POST", { name: "Gus", email: "gus@example.test", role: "manager" });
  assert.equal(invited.status, 201, JSON.stringify(invited.body));
  assert.equal(invited.body.user.role, "owner");
  assert.equal((await api("bob", "/api/companies", "POST", { company: "Acme", name: "Dee", email: "dee@example.test" })).status, 403, "managers can't add companies");
  assert.equal((await api("fay", "/api/companies", "POST", { company: "Acme", name: "Dee", email: "dee@example.test" })).status, 201, "admins can");
  assert.equal(roleOf(JSON.parse(readFileSync(accountsFile, "utf8")).users.find((user) => user.email === "dee@example.test").id).role, "owner");
  console.log("Roles: Owner from old data, server-role protections, manager naming and company invites passed.");
} finally { server.kill(); }
