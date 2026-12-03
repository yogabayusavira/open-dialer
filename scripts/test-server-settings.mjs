import assert from "node:assert/strict";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

// Admin settings → Server: the public address and the Google app are saved in the app, win over .env, and the
// Google secret never comes back out.
const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-server-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data", "files"), { recursive: true });
mkdirSync(join(dir, "dist"));
writeFileSync(join(dir, "dist", "index.html"), "<!doctype html><title>App</title>");

const password = "server-password-123";
const hash = () => { const salt = randomBytes(16); return `scrypt$${salt.toString("base64")}$${scryptSync(password, salt, 64).toString("base64")}`; };
const person = (id, role, extra = {}) => ({ id, email: `${id}@example.test`, name: id, role, workspace: "workspace", passwordHash: hash(), sessionVersion: 0, createdAt: "2026-01-01T00:00:00.000Z", ...extra });
const blobFile = (id) => join(dir, "data", "files", `${createHash("sha256").update(id).digest("hex")}.json`);
writeFileSync(blobFile("accounts"), JSON.stringify({ users: [person("ann", "owner", { serverRole: "owner", admin: true }), person("bob", "owner")], workspaces: [{ id: "workspace", name: "Northline" }] }));

const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const env = { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: "https://env.example.test", OPEN_DIALER_ENCRYPTION_KEY: "test-server-key-not-for-production", NODE_ENV: "development", RESEND_API_KEY: "", RESEND_FROM_EMAIL: "", GMAIL_CLIENT_ID: "env-client.apps.googleusercontent.com", GMAIL_CLIENT_SECRET: "env-secret", GMAIL_REDIRECT_URI: "https://env.example.test/api/gmail/callback" };
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
const cookies = {};
async function api(who, path, method = "GET", data) {
  const response = await fetch(base + path, { method, headers: { cookie: cookies[who] || "", ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  const session = response.headers.getSetCookie().find((line) => line.startsWith("open_dialer_session="));
  if (session) cookies[who] = session.split(";")[0];
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, text };
}

try {
  for (let i = 0; i < 50; i++) { try { await api("x", "/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  for (const id of ["ann", "bob"]) assert.equal((await api(id, "/api/session", "POST", { email: `${id}@example.test`, password })).status, 204);

  // Only server admins; .env shows through until something is saved.
  assert.equal((await api("bob", "/api/admin/server")).status, 403);
  let info = (await api("ann", "/api/admin/server")).body;
  assert.equal(info.publicUrl, "");
  assert.equal(info.publicUrlEnv, "https://env.example.test");
  assert.equal(info.gmail.env, true);
  assert.equal(info.gmail.saved, false);
  assert.equal(info.redirect, "https://env.example.test/api/gmail/callback");

  // Public address: refused unless https (or http on localhost) and only an origin.
  for (const bad of ["dialer.example.test", "ftp://dialer.example.test", "http://dialer.example.test", "https://dialer.example.test/app", "https://dialer.example.test/?x=1"])
    assert.equal((await api("ann", "/api/admin/server/url", "PUT", { publicUrl: bad })).status, 400, bad);
  assert.equal((await api("bob", "/api/admin/server/url", "PUT", { publicUrl: "https://evil.example.test" })).status, 403);
  // Saved on 127.0.0.1 so Gmail's "open the app at its public address" check passes from this test.
  const saved = (await api("ann", "/api/admin/server/url", "PUT", { publicUrl: `${base}/` })).body;
  assert.equal(saved.publicUrl, base, "trailing slash dropped");
  info = (await api("ann", "/api/admin/server")).body;
  assert.equal(info.redirect, `${base}/api/gmail/callback`, "the saved address wins over GMAIL_REDIRECT_URI");
  const invite = (await api("ann", "/api/team", "POST", { name: "Cy", email: "cy@example.test" })).body;
  assert.ok(invite.link.startsWith(`${base}/#welcome/`), "sign-in links use the saved address");

  // Google app: checked, saved sealed, never returned, and used over the one in .env.
  assert.equal((await api("ann", "/api/admin/server/gmail", "PUT", { clientId: "nope", secret: "x" })).status, 400);
  assert.equal((await api("ann", "/api/admin/server/gmail", "PUT", { clientId: "saved-client.apps.googleusercontent.com" })).status, 400, "secret needed the first time");
  const secret = "GOCSPX-saved-secret-1234";
  const put = await api("ann", "/api/admin/server/gmail", "PUT", { clientId: "saved-client.apps.googleusercontent.com", secret });
  assert.equal(put.status, 200);
  assert.equal(put.body.secretHint, "1234");
  const after = await api("ann", "/api/admin/server");
  assert.ok(!after.text.includes(secret), "the secret never comes back");
  assert.ok(!after.text.includes("env-secret"));
  assert.ok(!readFileSync(blobFile("server"), "utf8").includes(secret), "stored sealed");
  assert.equal(after.body.gmail.saved, true);
  assert.equal((await api("ann", "/api/state")).body.gmailConfigured, true);
  // Changing only the Client ID keeps the saved secret.
  assert.equal((await api("ann", "/api/admin/server/gmail", "PUT", { clientId: "saved-client.apps.googleusercontent.com" })).status, 200);
  assert.equal((await api("ann", "/api/admin/server")).body.gmail.secretHint, "1234");
  const start = await api("ann", "/api/gmail/start", "POST", {});
  assert.equal(start.status, 200, start.text);
  const auth = new URL(start.body.url);
  assert.equal(auth.searchParams.get("client_id"), "saved-client.apps.googleusercontent.com");
  assert.equal(auth.searchParams.get("redirect_uri"), `${base}/api/gmail/callback`);

  // Removing it hands back to .env.
  assert.equal((await api("ann", "/api/admin/server/gmail", "DELETE")).status, 204);
  assert.equal((await api("ann", "/api/admin/server")).body.gmail.saved, false);
  assert.equal(new URL((await api("ann", "/api/gmail/start", "POST", {})).body.url).searchParams.get("client_id"), "env-client.apps.googleusercontent.com");
  // Clearing the address hands back to .env too.
  assert.equal((await api("ann", "/api/admin/server/url", "PUT", { publicUrl: "" })).status, 200);
  assert.equal((await api("ann", "/api/admin/server")).body.redirect, "https://env.example.test/api/gmail/callback");
  console.log("Server settings: public address and Google app saved in the app, .env fallback, secret never returned.");
} finally { server.kill(); }
