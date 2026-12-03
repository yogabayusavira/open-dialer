import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

// The setup wizard's one stored flag: a fresh install and every new company see it once; companies made before it
// existed never do; only a manager (or an admin who opened the company) can mark it seen.
const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-wizard-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data", "files"), { recursive: true });
mkdirSync(join(dir, "dist"));
writeFileSync(join(dir, "dist", "index.html"), "<!doctype html><title>App</title>");
const accountsFile = join(dir, "data", "files", `${createHash("sha256").update("accounts").digest("hex")}.json`);

const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: "https://example.test", OPEN_DIALER_ENCRYPTION_KEY: "test-wizard-key-not-for-production", NODE_ENV: "development", RESEND_API_KEY: "", RESEND_FROM_EMAIL: "" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
const jars = {};
async function api(who, path, method = "GET", data) {
  const response = await fetch(base + path, { method, headers: { cookie: Object.entries(jars[who] || {}).map(([key, value]) => `${key}=${value}`).join("; "), ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  for (const line of response.headers.getSetCookie()) {
    const [key, ...rest] = line.split(";")[0].split("=");
    jars[who] = { ...jars[who], [key]: rest.join("=") };
  }
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}
const seen = async (who) => (await api(who, "/api/state")).body.workspace.setupSeen;
const stored = (name) => JSON.parse(readFileSync(accountsFile, "utf8")).workspaces.find((item) => item.name === name);

try {
  for (let i = 0; i < 50; i++) { try { await api("x", "/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }

  // A fresh install: the first company starts unseen, and finishing (or closing) the wizard marks it.
  assert.equal((await api("ann", "/api/setup", "POST", { name: "Ann", email: "ann@example.test", password: "wizard-password-123", company: "Northline" })).status, 204);
  if (!jars.ann?.open_dialer_session) assert.equal((await api("ann", "/api/session", "POST", { email: "ann@example.test", password: "wizard-password-123" })).status, 204);
  assert.equal(await seen("ann"), false, "the wizard shows on a fresh install");
  assert.equal((await api("ann", "/api/workspace", "PATCH", { setupSeen: true })).status, 200);
  assert.equal(await seen("ann"), true);
  assert.equal(stored("Northline").name, "Northline", "setting the flag leaves the name alone");

  // Profile picture: a picked seed is kept and shown, anything else is refused, "" goes back to the original.
  assert.equal((await api("ann", "/api/account", "PATCH", { avatar: "k3x9q2ab" })).status, 200);
  assert.equal((await api("ann", "/api/state")).body.me.avatar, "k3x9q2ab");
  assert.equal((await api("ann", "/api/account", "PATCH", { avatar: "../x" })).status, 400);
  assert.equal((await api("ann", "/api/account", "PATCH", { avatar: "" })).status, 200);
  assert.equal((await api("ann", "/api/state")).body.me.avatar, undefined);

  // A company added later starts unseen; an admin who opens it sees the wizard there and can close it.
  const added = await api("ann", "/api/companies", "POST", { company: "Acme", name: "Bob", email: "bob@example.test" });
  assert.equal(added.status, 201);
  assert.equal(stored("Acme").setupSeen, false);
  assert.equal((await api("ann", "/api/admin/open", "POST", { id: stored("Acme").id })).status, 204);
  assert.equal(await seen("ann"), false);
  assert.equal((await api("ann", "/api/workspace", "PATCH", { setupSeen: true })).status, 200);
  assert.equal(stored("Acme").setupSeen, true);
  // Asking for it again works too.
  assert.equal((await api("ann", "/api/workspace", "PATCH", { setupSeen: false })).status, 200);
  assert.equal(stored("Acme").setupSeen, false);
  await api("ann", "/api/admin/close", "POST", {});

  // A caller can't change it.
  const caller = await api("ann", "/api/team", "POST", { name: "Cal", email: "cal@example.test", role: "caller" });
  const token = new URL(caller.body.link).hash.split("/").pop();
  assert.equal((await api("cal", "/api/welcome", "POST", { token, password: "wizard-password-456" })).status < 300, true);
  if (!jars.cal?.open_dialer_session) await api("cal", "/api/session", "POST", { email: "cal@example.test", password: "wizard-password-456" });
  assert.equal((await api("cal", "/api/workspace", "PATCH", { setupSeen: false })).status, 403);

  // Companies made before the wizard existed (no flag stored) count as seen, so existing installs never see it.
  const accounts = JSON.parse(readFileSync(accountsFile, "utf8"));
  accounts.workspaces.push({ id: "ws_old", name: "Old Co", createdAt: "2026-01-01T00:00:00.000Z" });
  writeFileSync(accountsFile, JSON.stringify(accounts));
  await api("ann", "/api/admin/open", "POST", { id: "ws_old" });
  assert.equal(await seen("ann"), true);
  console.log("Setup wizard: new installs and new companies see it once, older companies never, callers can't change it.");
} finally { server.kill(); }
