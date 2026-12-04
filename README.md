<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/logo.png">
  <img src="docs/logo-light.png" alt="Open Dialer" height="72">
</picture>

# Open Dialer (OpenDialer)

**A self-hosted, open-source calling CRM for sales teams.**

[![Latest release](https://shieldcn.dev/badge/Release-1.2.0-f59e0b.svg?mode=dark)](https://github.com/yogabayusavira/open-dialer/releases/latest)
[![Installer build](https://shieldcn.dev/github/ci/yogabayusavira/open-dialer.svg?workflow=installer.yml&mode=dark)](https://github.com/yogabayusavira/open-dialer/actions/workflows/installer.yml)
[![License](https://shieldcn.dev/github/license/yogabayusavira/open-dialer.svg?mode=dark)](NOTICE.md)
<br>
[![Windows installer](https://shieldcn.dev/badge/Windows-installer-0078D6.svg?logo=windows&mode=dark)](https://github.com/yogabayusavira/open-dialer/releases/latest)
[![Node.js 22+](https://shieldcn.dev/badge/Node.js-22%2B-339933.svg?logo=nodedotjs&mode=dark)](https://nodejs.org)
[![PostgreSQL 17](https://shieldcn.dev/badge/PostgreSQL-17-4169E1.svg?logo=postgresql&mode=dark)](https://www.postgresql.org)
[![Twilio Voice](https://shieldcn.dev/badge/Twilio-Voice-F22F46.svg?logo=twilio&mode=dark)](https://www.twilio.com/voice)

[Download for Windows](https://github.com/yogabayusavira/open-dialer/releases/latest) · [Deploy on a server](#deploy-on-a-server) · [Install with an AI agent](#install-it-with-an-ai-agent)

</div>

Open Dialer (also written OpenDialer) is an open-source sales dialer and CRM you can run on your own computer or server.
Call leads from your browser with your own Twilio account, manage campaigns and follow-ups, send texts and emails, and
build automations. It brings calling, lead management, a sales pipeline and a shared inbox together in one workspace.
Optional paid services and their costs are listed in Settings.

## Features

- **Calling:** call from the browser (or ring your phone or a VoIP app first), from your own Twilio number. Mic
  picker, mute, keypad, booking link.
- **Campaigns:**
  - scripts with `{{variables}}` filled from each lead
  - "only if" lines per lead
  - pinned lead details
  - optional AI cleanup of messy values
  - qualifiers to check before booking, with Yes/No answers saved for each lead
- **Voicemail drop:** record once, drop at the beep, pick a recording per lead.
- **Leads and pipeline:** CSV import with column mapping, stages, follow-ups and tasks, do-not-call list, call history
  with export.
- **Automations:** triggers like a received text from a matched lead, call outcome, finished transcript or answered qualifiers, then steps such as wait,
  send email, send text, Ask AI, move stage and follow up. Branch on individual qualifier answers or whether all were met.
- **Unibox:** texts and Gmail conversations with your leads in one inbox. Each conversation shows the lead, the campaign it
  was sent from and the lead's stage; replies keep the campaign. Text media attachments and email from outside Open
  Dialer threads are not imported.
- **Email:** a Gmail-style composer (full view, minimize, Cc/Bcc, formatting bar with fonts, sizes, colours, lists and
  links). Send from your own Gmail and its send-as aliases, or through Resend. Messages sent during a call are tagged
  with that call's campaign.
- **Live transcription (optional):** captions during a call and transcripts afterwards, through Twilio. Nothing is
  recorded.
- **Teams and companies:** invite-only accounts with Managers and Callers, and several companies on one install. Server
  admins add, open and manage every company from Settings → Admin (see [Roles and Admin settings](#roles-and-admin-settings)).
- **Guided setup:** after you create your account, a one-question-at-a-time wizard connects Twilio, email, Gmail and
  AI. Skip any step and finish it later in Settings.
- **Themes:** Light (default), Dark, Cubes and Hacker, switchable from the sidebar. Optional Liquid Glass and custom WebP wallpapers are available in Settings → Appearance on each device.

Incoming calls are enabled by default for new settings; a manager can switch them off in Settings → Incoming calls and texts.
Choose **Connect calls and texts** there to configure Twilio's incoming webhooks.
Open Dialer then updates them when its public address changes, provided routing has not been changed elsewhere.
The server and its public HTTPS address must be
reachable by Twilio; keep a manager's browser open and listening to answer calls.
Browsers may require interaction before they can play an incoming call's ringtone.

Changing a Twilio number's incoming voice webhook replaces its existing voice routing; review any existing Function
and plan a fallback first. A separately hosted Twilio Function can alert Discord or forward calls when the primary
webhook is unavailable, but Open Dialer does not configure or sync that fallback. A webhook fallback alone does
not cover a browser that fails to answer while the server is online. Incoming SMS is stored only when the server
receives Twilio's webhook; email replies are synced from Gmail only for threads Open Dialer started, about once a minute while the server runs. A Twilio Messaging Service may have its own
incoming message routing that needs separate configuration.

## Screenshots

<p align="center"><img src="docs/screenshots/dialer.jpg" alt="The dialer: analog clocks for each time zone, the lead list, and the selected lead with their local time and opening hours" width="900"></p>
<p align="center"><sub>The dialer: a clock for each time zone your leads are in (drag to reorder, sort, or hide), who you're calling, their local time and opening hours, pinned details and the script.</sub></p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/dashboard.jpg" alt="The dashboard with today's numbers, what's due and calls per day"><br><sub>Dashboard: today's calls, what's due, lead weather and calls per day.</sub></td>
    <td width="50%"><img src="docs/screenshots/tasks.jpg" alt="Tasks with callbacks and follow-ups"><br><sub>Tasks: callbacks, follow-ups and your own to-dos in one list.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/unibox.jpg" alt="Unibox with text and email filters"><br><sub>Unibox: texts and email replies in one inbox, with an unread count in the sidebar.</sub></td>
    <td width="50%"><img src="docs/screenshots/automations.jpg" alt="The automations page with follow-up workflows"><br><sub>Automations: connect nodes into branches, like an If that texts each kind of lead differently.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/campaigns.jpg" alt="Campaign cards"><br><sub>Campaigns: each with its script, leads and settings.</sub></td>
    <td width="50%"><img src="docs/screenshots/leads.jpg" alt="The leads list"><br><sub>Leads: who to call next, follow-ups and the do-not-call list.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/pipeline.jpg" alt="The pipeline board with stages"><br><sub>Pipeline: drag leads between stages; deal values add up.</sub></td>
    <td width="50%"><img src="docs/screenshots/scripts.jpg" alt="A campaign script and its performance"><br><sub>Scripts: several per campaign, each with its own calls, connects and meeting rate.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/analytics.jpg" alt="Analytics: calls, connects and connect rate, calls per day, how calls ended and calls by person"><br><sub>Analytics: calls and connects over time, how calls ended, and who made them.</sub></td>
    <td width="50%"><img src="docs/screenshots/voicemails.jpg" alt="The voicemail vault with recordings"><br><sub>Voicemails: record once, tag the campaign, see what each one says.</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/calls.jpg" alt="Call history with outcomes and follow-ups"><br><sub>Calls: review conversations and call outcomes.</sub></td>
  </tr>
</table>

### Themes

Light is the default. Switch themes or toggle Liquid Glass from the sidebar. In Settings → Account → Appearance, you can choose a wallpaper; it is converted to WebP and stored in your browser on that device.

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/theme-dark.jpg" alt="The dashboard in Dark theme"><br><sub>Dark</sub></td>
    <td width="33%"><img src="docs/screenshots/theme-cubes.jpg" alt="The dashboard in Cubes theme"><br><sub>Cubes</sub></td>
    <td width="33%"><img src="docs/screenshots/theme-hacker.jpg" alt="The dashboard in Hacker theme"><br><sub>Hacker</sub></td>
  </tr>
  <tr>
    <td width="33%"><img src="docs/screenshots/theme-dark-glass.jpg" alt="The dashboard in Dark Liquid Glass"><br><sub>Dark · Liquid Glass</sub></td>
    <td width="33%"><img src="docs/screenshots/theme-cubes-glass.jpg" alt="The dashboard in Cubes Liquid Glass"><br><sub>Cubes · Liquid Glass</sub></td>
    <td width="33%"><img src="docs/screenshots/theme-hacker-glass.jpg" alt="The dashboard in Hacker Liquid Glass"><br><sub>Hacker · Liquid Glass</sub></td>
  </tr>
</table>

<sub>Screenshots use made-up businesses and 555 numbers.</sub>

## What you need

| | What for | Get it |
|---|---|---|
| **Windows 10/11** (or macOS/Linux, see below) | Running the app | |
| **Node.js 22 or newer** | Runs the app | https://nodejs.org |
| **PostgreSQL 17** | The database for your leads, calls and settings | https://www.postgresql.org/download/ |
| **cloudflared** (not needed on a server) | A tunnel so Twilio can reach your computer | https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/ |
| **A Twilio account** with a voice-capable number | Placing calls | https://www.twilio.com/try-twilio |
| A **Resend** account and **your own domain** | Emails team invites and password resets, sent from your domain (you verify the domain in Resend) | https://resend.com |
| Optional: a **Google Cloud OAuth client** (free) | Send lead emails from your Gmail and see replies in Unibox. Setup steps: [Connecting Gmail](#connecting-gmail-for-lead-email), also in Settings → Admin → Server | https://console.cloud.google.com |
| Optional: a **Groq** or **OpenRouter** key | AI features | https://console.groq.com/keys |

### Connecting Gmail for lead email

Gmail is optional. A server admin sets it up once in Google Cloud (about 10 minutes); the same steps are in the app under Settings → Admin → Server, and in the setup wizard.

1. Go to [console.cloud.google.com](https://console.cloud.google.com/) and sign in.
2. **Create a new project:** at the top left, next to the "Google Cloud" logo, click the project picker button (it shows the current project or "Select a project"). Click **New project**, name it `Open Dialer`, click **Create**, then pick it in the same picker so it is the selected project.
3. **Enable the Gmail API:** search `Gmail API` in the top search bar, open it, click **Enable**.
4. **Start the credentials:** click **Create credentials** on the Gmail API page. "Which API are you using?" → **Gmail API**; "What data will you be accessing?" → **User data**; **Next**.
5. **Project configuration** (Google Auth Platform): App information (name `Open Dialer`, your support email) → Audience **External** → Contact information (your email) → Finish: tick the User Data Policy box, **Continue**, **Create**.
6. **Data Access** → **Add or remove scopes**: add `https://www.googleapis.com/auth/gmail.send` and `https://www.googleapis.com/auth/gmail.readonly`, then **Update** and **Save**.
7. **Audience** (in Google Auth Platform; to get back there use **APIs & Services → OAuth consent screen**) → scroll to **Test users** → **+ Add users**: add the exact Gmail address you will connect and **Save**. Leave the app in Testing. Without this Google shows "Access blocked: Open Dialer has not completed the Google verification process" (Error 403: access_denied); if you just added it, wait a minute and retry.
8. **Clients** → **Create client**: type **Web application**, name `Open Dialer`, and under **Authorized redirect URIs** add the exact address shown in Settings → Admin → Server (it is your Open Dialer address + `/api/gmail/callback`, like `http://localhost:3000/api/gmail/callback`). Click **Create** and copy the **Client ID** and **Client secret** (the secret may be shown only once).
9. Paste them into Settings → Admin → Server → Gmail app and **Save**. No restart needed. (`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and `GMAIL_REDIRECT_URI` in `.env` still work as a fallback; what you save in the app wins.)
10. Open Open Dialer at that same address, go to Settings → Email → Gmail and click **Connect Gmail**. Pick the test-user account. Google warns "Google hasn't verified this app": click **Continue**, tick both permissions (send and read email) and **Continue**. Settings → Email → Gmail then shows **Connected**, and the email window's From line lists your Gmail send-as addresses.

The redirect URI must match exactly (http/https and port). A hosted installation needs a stable HTTPS address.

In Settings → Email, a manager can connect Gmail and choose an accepted Gmail send-as address. This sender is shared with users of the workspace. Lead emails use Gmail when connected; Resend remains available for app invitations and password resets. Unibox syncs replies to email threads started through Open Dialer while the server runs, approximately once per minute. Gmail attachments and unrelated mailbox messages are not imported. A waiting automation stops when a reply to its own previously sent Gmail thread is found; if Gmail cannot be checked, that waiting step is held until checking succeeds.

Google may require verification and a security assessment for public apps using mailbox-read access. Google OAuth projects in testing can issue refresh tokens that expire after seven days. See [Google's Gmail authorization requirements](https://developers.google.com/workspace/gmail/api/auth/scopes) and [OAuth token expiration](https://developers.google.com/identity/protocols/oauth2).

Resend is how Open Dialer sends team invites and password resets. Verify your domain in Resend, create an API key, then
add the key and a sender on that domain in the setup wizard, or later in Settings → Integrations → Email.

The Windows setup wizard installs Node.js, PostgreSQL and cloudflared for you. What each part costs is listed in
[PRICES.md](PRICES.md) and in the app under Settings, Features & costs. The app itself is free.

## Install on Windows

1. Download **`OpenDialerSetup.exe`** from the [latest release](https://github.com/yogabayusavira/open-dialer/releases/latest).
2. Run it. Windows may say "Windows protected your PC" because the installer isn't code-signed yet: click
   **More info → Run anyway**.
3. The wizard shows what it will install (each with a link to read more) and asks where to install. Pick a drive with
   room: your database lives there too, in the `data\postgres` folder. It then installs what's missing (Windows asks
   for permission for Node.js and PostgreSQL), creates the `opendialer` database, runs `npm install` and writes
   `.env` with the database address and a freshly generated encryption key. You never edit `.env` by hand.
4. Leave **Start Open Dialer now** ticked and click Finish. Later, start it from the Start menu or desktop shortcut.
5. In the browser, **create your account** (the first visit asks for it; you become the install's Owner). The setup
   wizard then asks one question at a time: Twilio (Account SID, Auth Token, a number), email (Resend or Gmail) and
   AI. Skip anything with **Do this later**; it stays in Settings → Setup.

Already have PostgreSQL? Setup asks for its admin password once to create Open Dialer's own database and user. Keep
the Open Dialer window open while you call. Uninstalling keeps your `data` folder and `.env`. More detail and
troubleshooting: [RUNNING-LOCALLY.md](RUNNING-LOCALLY.md).

## Install from a terminal (Windows, macOS, Linux)

Install Node.js 22+, PostgreSQL 17 and cloudflared (macOS:
`brew install node postgresql@17 cloudflared && brew services start postgresql@17`), then in the downloaded folder:

```bash
npm install
npm run setup             # creates the opendialer database and writes .env (on Windows it installs PostgreSQL if missing)
npm run local             # starts everything; open http://localhost:3000
```

Prefer PostgreSQL in Docker? Install Docker and run `npm run setup -- --docker` instead.

## Install it with an AI agent

Using Claude Code, Codex or another coding agent? Paste this:

> Install Open Dialer on this computer from https://github.com/yogabayusavira/open-dialer. Clone it into a folder I choose (ask me where; avoid the C: drive if
> it's low on space). Install anything missing: Node.js 22 or newer, PostgreSQL 17 and cloudflared. Run
> `npm install`, then `npm run setup`, which creates the `opendialer` database and writes `.env` with its address and
> new secrets (if PostgreSQL was already installed, it asks for the admin password: ask me for it, don't guess).
> Never print or share what's in `.env`. Then run `npm run local`, open http://localhost:3000, and tell me to create
> my account and follow the setup wizard. If a step fails, show me the error and explain it
> before trying something else.

## Deploy on a server

Open Dialer runs just as well on a server, so your team can use it from anywhere and nothing needs to stay open on your
computer. A server has a fixed public address, so it needs no tunnel and no cloudflared.

### Hosting and availability

The current Open Dialer application requires a running Node.js service and PostgreSQL. Its server listens for
requests and runs scheduled jobs in the same process; deploying this application unchanged as an event-only
serverless function is not supported. If the application or its public connection is unavailable, its calling
webhooks and scheduled jobs cannot run reliably. Choose hosting that keeps the service available, including when
idle. For incoming calls in the app, a browser must also be open and listening.

A serverless function can still handle Twilio call and SMS webhooks: Twilio runs the call and the function supplies
instructions or processes an event. This is separate from hosting the full Open Dialer application. Cloudflare Tunnel
can make a locally running Open Dialer reachable by Twilio, but it cannot keep the app online when the computer,
app, internet connection, or tunnel is off. Temporary tunnel addresses can change on restart.

For a local installation, a possible future offline inbox would use hosted functions to receive events and durable
storage to retain them, then let Open Dialer sync them when it next runs. Gmail itself stores received email and the
Gmail API can sync it; Twilio provides message and call records subject to its account settings and retention.
Discord notifications can complement that storage, but syncing Discord messages would require a separate authorized
integration. No offline inbox, Discord sync button, or hosted fallback is included yet. Review existing Twilio
Functions and routing before making changes.

You need:

- a server or hosting platform that runs Docker (a VPS with Dokploy or Coolify, Railway, Render, Fly.io…),
- a PostgreSQL database (most platforms can create one for you),
- a domain or subdomain for the app, like `dialer.yourcompany.com`, with HTTPS,
- Resend with your domain verified, so invites and password resets go out by email.

Steps:

1. Create an application from this repository. It builds with the included `Dockerfile` and listens on port `3000`.
2. Set these environment variables (see [.env.example](.env.example)):
   - `DATABASE_URL`: your PostgreSQL connection string.
   - `OPEN_DIALER_ENCRYPTION_KEY`: a long random secret. Generate one with
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and never change it afterwards.
   - Optional: `OPEN_DIALER_PUBLIC_URL`, the app's HTTPS address, like `https://dialer.yourcompany.com`. Twilio and
     email links use it. You can leave it out and enter it in the setup wizard or Settings → Admin → Server instead.
3. Point your domain at it and deploy. The app creates its database table on first start.
4. Open the address and create your account. Pick **On a server** in the setup wizard; it asks for the public
   address, then Twilio, email and AI.

With plain Docker on a server:

```bash
docker build -t open-dialer .
docker run -d --name open-dialer --restart unless-stopped -p 3000:3000   -e DATABASE_URL="postgres://user:password@db-host:5432/opendialer"   -e OPEN_DIALER_ENCRYPTION_KEY="your-long-random-secret"   -e OPEN_DIALER_PUBLIC_URL="https://dialer.yourcompany.com"   open-dialer
```

Then put it behind HTTPS (your platform's proxy, Caddy or nginx).

Before real calls, check consent and calling rules for where you call. Some US states also require consent for call
transcription.

## Roles and Admin settings

Each account has a role inside its company, and some accounts also have a role over the whole install.

| Role | Can do |
|---|---|
| **Caller** | Calls and works the leads assigned to them. |
| **Manager** | Everything in their company: Twilio, email, AI, team, imports, scripts, automations, all leads. |
| **Admin** | Settings → Admin: add, rename, open and delete companies, and set up the Server page. Inside a company they open, they act as its Manager. |
| **Sudo admin** | What an admin can do, plus making other people admins or sudo admins. |
| **Owner** | One per install: the person who created it. Nobody can remove or demote them. They can hand ownership to someone else and become a sudo admin. |

- **Companies:** each company has its own leads, calls, numbers and settings. A new company starts with an invite for
  its Manager and gets the setup wizard on first sign-in.
- **Opening a company:** Settings → Admin → Companies → **Open**. A line at the top shows which company you are in,
  with a way back to your own. Incoming calls never ring an admin who is visiting.
- **Protections:** a company keeps at least one Manager, Managers can't remove someone who runs the server, and a
  company that holds an admin can't be deleted.
- **Server page:** the public address and the Google (Gmail) app, saved in the app. No restart needed.

### What `.env` still needs

Only what the server needs before it can read its own settings: `DATABASE_URL`, `OPEN_DIALER_ENCRYPTION_KEY`, and
optionally `PORT` and `NODE_ENV`. The installer and `npm run setup` write these for you. Everything else (public address, Gmail
app, Resend, AI keys) is set in the app; the matching `.env` values still work as fallbacks.

## Security

- Twilio Auth Tokens and AI/email keys are encrypted (AES-256-GCM with `OPEN_DIALER_ENCRYPTION_KEY`) and never sent
  back to the browser. Keep `.env` private and never commit it.
- Accounts are invite-only after the first owner, with scrypt-hashed passwords and rate-limited sign-in. Each company
  has its own workspace; callers only see leads assigned to them.
- Back up your database regularly (on Windows installs, the `data\postgres` folder; or use `pg_dump`).

## License

Open Dialer is © 2026 Yoga Bayu Savira, released under the [GNU AGPL-3.0](LICENSE) with the additional terms in
[NOTICE.md](NOTICE.md): keep the "Powered by Open Dialer" credit visible and the full attribution available, don't use the Open
Dialer name or logo for your own version, and share the source of any changed version you let others use.
White-label and commercial licenses: [COMMERCIAL.md](COMMERCIAL.md). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).
Contributors: [CONTRIBUTORS.md](CONTRIBUTORS.md).
