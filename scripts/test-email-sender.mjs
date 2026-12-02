import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-sender-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
mkdirSync(join(dir, "dist"));
writeFileSync(join(dir, "dist", "index.html"), "<!doctype html><title>App</title>");
const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const sender = "Example Sender <sender@example.test>";
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", OPEN_DIALER_PUBLIC_URL: "https://example.test", OPEN_DIALER_ENCRYPTION_KEY: "test-only-encryption-key", NODE_ENV: "development", RESEND_API_KEY: "test-secret", RESEND_FROM_EMAIL: sender }, stdio: "pipe" });
let cookie = "";
async function api(path, data) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method: data ? "POST" : "GET", headers: { cookie, ...(data ? { "content-type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined });
  if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
try {
  for (let i = 0; i < 50; i++) { try { await api("/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((done) => setTimeout(done, 100)); } }
  assert.equal((await api("/api/setup", { name: "Demo", email: "demo@example.test", company: "Demo", password: "demo-password-123" })).status, 204);
  const state = await api("/api/state");
  assert.equal(state.status, 200);
  assert.equal(state.body.email.effectiveFrom, sender);
  assert.equal(JSON.stringify(state.body).includes("test-secret"), false);
  console.log("Server fallback sender and secret handling passed.");
} finally { server.kill(); }
