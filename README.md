# Running the website

Use Node.js 22.13 or newer with built-in SQLite. Set `DISCORD_WEBHOOK_URL` in the server environment, then run
`node server.js` and open [the local site](http://127.0.0.1:8031/).
On Windows, open a new terminal after changing a user environment variable.

For a shared link, run one always-on Node server on an HTTPS hosting service with
`HOST=0.0.0.0`, the host's assigned `PORT`, and the webhook in its secret settings.
Set `REPLY_DATA_DIR` to a private directory on a persistent disk outside the
website folder. Keep this directory and the webhook setting across restarts.
The site uses a same-origin `POST /api/reply` endpoint. A static-only preview
can display the pages but cannot deliver replies.

Keep the webhook out of browser code and Git. Replace any previously published
webhook before sharing the site. Use a private channel for replies.

## Reply delivery

Only **Finish** starts a submission. While waiting for the server to save it,
the browser keeps the submitted draft in the current tab's session storage
when available. If the page reloads in the same tab within 24 hours, the
visitor can retry with the same submission ID. Closing the tab before the
server receives the reply can lose it.

The server writes pending messages to `replies.sqlite`. The default folder is
`%LOCALAPPDATA%\VaishnaviWebsite` on Windows or `~/VaishnaviWebsite` elsewhere.
Keep access private because pending text is readable there. After Discord
confirms delivery the server clears the text and keeps a receipt for seven
days to recognize retries.

The thank-you page opens once the server has accepted the reply.
The server retries temporary failures with increasing delays, including
Discord's rate-limit delays. A rejected webhook pauses sending. Replace the
webhook and restart the server with the same data directory to resume.
If Discord accepts a message but loses the acknowledgement, a retry can
produce a duplicate.

Run `node --test test/delivery.test.js` to test delivery with simulated Discord
responses. These tests never post to a real channel.
