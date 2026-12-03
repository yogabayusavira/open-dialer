# Plan: Admin settings, companies, roles and first-time setup

Status: agreed in chat on 2026-12-03; all six phases built the same day. Build in the phase order below; each phase ships on its own.

## Goals

1. Everything a user configures lives in the app, not in `.env`. `.env` keeps only what the server needs before it can
   read its own settings (written by the installer, never edited by hand).
2. A first-time setup that works on the first try: create your account, then a wizard for Twilio, Resend, Gmail and AI,
   each skippable and finishable later in Settings.
3. GoHighLevel-style companies: the people who run the install can open any company and use its whole workspace, from
   **Admin settings**.
4. Clear roles with protections, so nobody can lock the install's owner out.

## Decisions (do not re-open)

- Self-hosted, open source, not enterprise. Server admins get full power over every company: no access banners, no
  audit log, no owner approval to open a company.
- No setup code and no first-run guard. If setup goes wrong, people reinstall.
- Existing installs keep working unchanged: an install with accounts never sees the create-account screen or the wizard.
- No "legacy" tag on accounts. One stored flag only: whether a company has seen the setup wizard. Whether each step is
  done is always checked live (is Twilio connected, is a Resend key saved...), never stored.
- The company switcher lives in **Admin settings**, not the sidebar.
- The company role "Owner" is renamed **Manager**. "Owner" now only means the install's Owner.
- One email = one account (unchanged). Leads and all other data stay per company (unchanged).

## Roles

Two independent things on each account:

| Field | Values | Meaning |
|---|---|---|
| `serverRole` (new) | `"owner"`, `"sudo"`, `"admin"`, or absent | Power over the whole install |
| `role` (existing) | `"manager"` (was `"owner"`), `"caller"` | Power inside the person's own company |

### Server roles

Rank: Owner 3 > Sudo admin 2 > Admin 1. Rule of thumb: you manage people below you; sudo admins can also manage each other.

| Action | Owner | Sudo admin | Admin |
|---|---|---|---|
| See Admin settings | yes | yes | yes |
| Open any company (full Manager rights inside it) | yes | yes | yes |
| Add company (invites its Manager) | yes | yes | yes |
| Rename company | yes | yes | yes |
| Delete company | yes | yes | yes |
| Server page (Gmail app, public address) | yes | yes | yes |
| Grant/remove **admin** | yes | yes | no |
| Grant/remove **sudo admin** | yes | yes | no |
| Be removed or demoted | never | by Owner or another sudo | by Owner or a sudo |
| Change own server role | no | no | no |
| Hand ownership to someone | yes (becomes sudo) | no | no |

- Exactly one Owner at all times. Transfer: Owner picks an existing account, that account becomes Owner, the old
  Owner becomes sudo admin. Confirm step.
- Granting a server role to someone: pick from existing accounts (any company) by email. They keep their company and
  company role.

### Company roles (inside one company)

- **Manager**: everything that is "owner only" today (Twilio, email, AI, team, imports, deletes, scripts, automations,
  voicemails, fields, features, Gmail connection, incoming calls, sees all leads).
- **Caller**: unchanged (assigned leads only, own tasks, own conversations).
- A server admin who opens a company acts as a Manager there.

### Protections

- Nobody can remove, demote or edit the Owner from Team or Admin pages (server returns 403).
- A Manager cannot remove or demote anyone who has a server role (403: "This person runs the server. Ask an admin.").
- A company must keep at least one Manager: refuse demoting/removing the last Manager (unless the company is deleted).
- Nobody changes their own `serverRole` or removes themself through these pages (existing self-edit rule stays).
- A company that holds any server-role account cannot be deleted (409: "Move or remove the admins in this company
  first."). In practice: the Owner's own company can never be deleted.

## Data model changes (accounts blob `accounts`)

Decided while building phase 1: the new build shares the live database with the current `callboard` build, so stored
values stay readable by older builds.

```
users[]:      + serverRole?: "owner" | "sudo" | "admin"
              role: "owner" | "caller"              (unchanged in storage; "owner" is SHOWN as Manager)
              admin: true                           (kept, always in step: true when serverRole is set)
workspaces[]: + setupSeen?: boolean                 (phase 5)
```

### Migration (in `readAccounts()`, every read, idempotent; persisted on the next accounts write)

- No account has `serverRole: "owner"`: the oldest `admin: true` account becomes Owner, else the oldest company owner
  in `legacyWorkspace`.
- Any other `admin: true` without a server role becomes `serverRole: "admin"`; anyone with a server role gets
  `admin: true`.
- APIs accept `"manager"` and `"owner"` as the same company role (`companyRole()`).
- Phase 5: every existing workspace gets `setupSeen: true`.

Code that reads roles today and must change:
- `server.mjs`: `isOwner()` (line ~497) stays `role === "owner"` (= Manager); phase 3 adds **or** the request is a server
  admin inside an opened company. `canSee`, `visibleState`, the `ownerOnly` list (~1782) and every `isOwner()` call use it.
- `/api/setup` (~1707): creates `role: "owner"`, `serverRole: "owner"`, `admin: true`, workspace `setupSeen: false`.
- `/api/companies` (~1793): check `serverRole`, create `role: "owner"`.
- `/api/team` POST/PATCH (~1838, ~1853): accept `"manager"` or `"owner"` via `companyRole()`.
- Gmail OAuth callback session lookup (~1482) checks `role === "owner"` and `workspace === pending.ws`: must accept
  a Manager, or a server admin who started the flow in an opened company.
- `publicUser()` (~360): return `serverRole` instead of `admin`.
- `src/main.tsx`: every `me.role === "owner"` (1623, 1647, 1693, 2845, 3226, 6196, 6967, 7106, 7190), the Team role
  select (7125), `me.admin` (6282), labels "Owner"/"owner" → "Manager"/"manager", error copy "Only your company's
  owner…" → "Only your company's manager…".

## Opening a company (switching)

- Today the request's company is `store.ws = store.user.workspace` (server.mjs ~1485).
- New signed cookie `open_dialer_company=<wsId>.<signature>` (same HMAC as the session, `HttpOnly; SameSite=Strict`).
- In the request setup: if the user has a `serverRole` and the cookie names an existing workspace, `store.ws` = that
  workspace and `store.acting = true`. Otherwise their own workspace. Invalid/stale cookie → ignored and cleared.
- `POST /api/admin/open { id }` sets the cookie; `POST /api/admin/close` clears it. Losing the server role makes the
  cookie useless immediately (checked every request).
- Twilio browser calling while inside another company uses that company's Twilio (it already reads the current
  workspace's state). Incoming calls ring that company's Managers only; an acting admin does not receive them.
- The client gets `acting: { id, name } | null` in `/api/state` and shows a slim line at the top of the app:
  "Lopez Plumbing · Back to my company" (plain navigation, not a warning). Back = `/api/admin/close` + reload state.
- Leads, calls, messages created while acting belong to the opened company. Tasks assigned to the admin are not
  possible there (they are not on that team); assignment menus list only that company's people.

## Admin settings (new Settings section, visible to any `serverRole`)

Replaces the current Companies item under Workspace (main.tsx ~6282, `CompaniesSettings` ~7133).

### Companies page
- List: company name, Manager(s), people count, Twilio/Email/AI status (read live from each company's state), and an
  **Open** button. Search box when more than ~8 companies.
- **Add company**: company name, Manager name, Manager email → creates workspace (`setupSeen: false`) and invite.
  The new company has no Resend key yet, so the invite goes out through the admin's own company's Resend (or the env
  one); with neither, the existing copy-link callout (`LinkCallout`) shows the link to send by hand.
- Row menu: **Rename** (inline), **Resend invite** (if Manager not joined), **Delete**.
- **Delete**: dialog that names what is lost (leads, calls, recordings, messages, scripts, automations, people) and
  requires typing the company name. Server: refuse if it holds a server-role account; otherwise delete its state
  (file `ws_x.json` or DB row), its scoped blobs (`ws:*` prefix, see `scopedBlob`), and its users. Disconnect nothing
  at Twilio (their numbers stay theirs); note that in the dialog.

### Admins page
- List of everyone with a server role: name, email, company, role.
- **Add admin**: email of an existing account + role (Admin or Sudo admin; Sudo only offered to Owner/Sudo).
- Change role / remove server role, following the rank table. Owner row has no controls except, for the Owner
  themself, **Transfer ownership**.

### Server page
- **Gmail app**: Client ID, Client secret (saved sealed, shown as "Saved ••••abcd" with Replace/Remove), and the
  **redirect address** shown read-only with a copy button: `<public address or this browser's origin>/api/gmail/callback`.
  Contains the existing `GmailSetupGuide`. Saving needs no restart.
- **Public address**: URL field, validated (https unless localhost), saved trimmed without trailing slash.
- **Outlook app**: disabled "Soon" card (keep feature visible, see memory: show locked features).
- Storage: one blob `server` (unscoped): `{ gmail: { clientId, secret (sealed) }, publicUrl }`.
- Lookups: `gmailClient()` = saved values, else `GMAIL_CLIENT_ID/SECRET` env. Redirect = `publicUrl` or env
  `GMAIL_REDIRECT_URI` or request origin (localhost only). `appUrl()` (~378) and the other `OPEN_DIALER_PUBLIC_URL`
  reads (~775, ~889, ~2763) use `publicUrl` first, env second.
- `gmailConfigured` in `safeState` becomes "a client is available from saved or env".
- After the public address changes: re-run the automatic Twilio incoming-routing update for companies that have it on
  (same code path used when the address changes today, ~886), and show the result.

## First-time setup

### Create account (unchanged flow, new wording)
- Shown only when the install has no accounts (`firstRun`, existing). Creates the Owner + first company.

### Setup wizard
- Shown after sign-in when the current company has `setupSeen: false` and the user is its Manager (or an admin acting
  in it). Full screen, step list on the left, one step at a time:
  1. **Twilio**: reuse the existing Twilio connect form and number picker.
  2. **Resend**: reuse the Resend form + `ResendSetupGuide`. Copy explains it sends invites and password resets.
  3. **Gmail**: if a Gmail app exists (Server page or env): **Connect Gmail** button. If not and the user has a server
     role: the Server page's Gmail app fields inline, then Connect. If not and no server role: "Your server admin hasn't
     set up Gmail yet" (visible, locked).
  4. **AI transcription**: reuse the AI key form.
  5. **Done**: summary of what's connected and what was skipped.
- Every step has **Do this later**. Closing or finishing sets `setupSeen: true` (`PATCH /api/workspace { setupSeen }`).
- Settings keeps every step on its normal page; the existing `SetupChecklist` (~5926) keeps showing what's missing, and
  gets a **Run setup again** button that opens the wizard.

### What stays in `.env`
`OPEN_DIALER_ENCRYPTION_KEY`, `DATABASE_URL`, `PORT`, `NODE_ENV`. Written by `scripts/setup.mjs` / the installer.
Every other variable keeps working as a fallback; `.env.example` comments say "optional, can be set in the app".

## Phases

1. **Roles and protections** (built 2026-12-03, commit 8f4e029): migration, `serverRole`, Manager rename (server + UI), protections. No new screens except
   the renamed labels. Tests: `scripts/test-roles.mjs` (migration from an old accounts blob, every row of the rank
   table, last-Manager rule, Owner untouchable, Manager can't touch server roles).
2. **Admin settings: Companies and Admins** (built 2026-12-03; delete confirm uses a typed-name prompt, admin pages load from `GET /api/admin/companies`): list, add, rename, delete (with blob/state cleanup), admins page, transfer
   ownership. Tests: add/rename/delete company, delete refused when it holds an admin, data really gone after delete.
3. **Opening a company** (built 2026-12-03; cookie is tied to the person and lasts 12 hours, `me.home` tells the client its own company): cookie, request setup, `acting` in state, top line + Back, Open button. Tests: admin sees
   other company's leads only while open; caller/manager can't use the cookie; cookie dies when role removed.
4. **Server page** (built 2026-12-03, together with real paths: the app moved from #screen to /screen and /settings/<tab>/<page>; old # links are rewritten, invite links stay #welcome/<token> so the token never reaches the server): Gmail app + public address in the app, env fallback, redirect display, routing refresh. Tests:
   saved client used over env; secret never returned to the client; bad URL refused.
5. **Setup wizard** (built 2026-12-03 as a one-question-at-a-time flow; it first asks "this computer or a server?" and only a server install gets the public-address question; done steps are skipped, every step has "Do this later"): `setupSeen`, wizard screens reusing existing forms, Run setup again. Check in a demo install
   (fresh) and in a migrated copy of an existing install (wizard must not appear).
6. **Docs** (built 2026-12-03): README (roles, Admin settings, what `.env` still needs), CHANGELOG, `.env.example` comments, in-app copy.

All existing `scripts/test-*.mjs` must still pass after each phase.

## Out of scope (ideas for later)

- Per-person Gmail/Outlook (each caller connects their own mailbox). Today Gmail is one connection per company; this
  plan keeps that.
- Outlook sending.
- Sending invites/resets through Gmail when Resend is missing.
- Copying one company's scripts/automations into a new company (GoHighLevel "snapshots").
- Moving a person from one company to another.
- One person in several companies as a non-admin.
