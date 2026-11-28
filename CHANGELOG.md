# Changelog

## 0.2.3 (beta)

- Add campaign qualifiers before booking and use their Yes/No answers in automation branches.
- Expand automations with multiple triggers, AI steps, examples and JSON export.
- Receive Twilio SMS in Unibox and match messages to leads where possible.
- Enable incoming calls by default for new settings and attempt to start listening when an owner opens the app.
- Update the call outcome dialog and the campaign and dialer experience.

Incoming calls and SMS require a reachable public HTTPS address and Twilio voice and messaging webhooks configured for the selected number. Existing webhook routing is not changed automatically. Incoming calls require the owner's browser to be open and registered; browser audio may require a user interaction. A temporary tunnel address changes on restart and requires the webhooks to be updated.

Unibox currently shows incoming SMS as individual messages. SMS replies, media attachments and incoming email are not available yet. Incoming calls, messages and scheduled work cannot be received while the server or its public connection is unavailable.
