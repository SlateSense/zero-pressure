const { DatabaseSync } = require("node:sqlite");
const { mkdirSync } = require("node:fs");
const { join } = require("node:path");

// Single-server queue. Claim a reply before making a network request so a
// crash leaves it eligible for another attempt after the short lease expires.
function createOutbox({ directory, webhook, request = fetch, now = Date.now }) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(directory, "replies.sqlite"));
    db.exec(`
        PRAGMA synchronous = FULL;
        PRAGMA secure_delete = ON;
        PRAGMA busy_timeout = 3000;
        CREATE TABLE IF NOT EXISTS replies (
            id TEXT PRIMARY KEY,
            body TEXT,
            due INTEGER NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            sent INTEGER
        );
        CREATE INDEX IF NOT EXISTS pending ON replies(due) WHERE sent IS NULL;
    `);
    const find = db.prepare("SELECT sent FROM replies WHERE id = ?");
    const count = db.prepare("SELECT COUNT(*) AS total FROM replies WHERE sent IS NULL");
    const insert = db.prepare("INSERT INTO replies(id, body, due) VALUES(?, ?, ?)");
    const claim = db.prepare(`UPDATE replies SET due = ?, attempts = attempts + 1
        WHERE id = (SELECT id FROM replies WHERE sent IS NULL AND due <= ? ORDER BY due LIMIT 1)
        RETURNING id, body, attempts`);
    const retry = db.prepare("UPDATE replies SET due = ? WHERE id = ?");
    const confirm = db.prepare("UPDATE replies SET sent = ?, body = NULL WHERE id = ?");
    const expire = db.prepare("DELETE FROM replies WHERE sent < ?");
    const week = 7 * 24 * 3600 * 1000;
    let paused = !/^https:\/\/discord\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(webhook);
    let busy = false;
    let resumeAt = 0;
    let cleanupAt = 0;
    if (paused) console.warn("Set DISCORD_WEBHOOK_URL and restart to resume delivery.");

    function status(id) {
        const receipt = find.get(id);
        if (!receipt) return "unknown";
        if (receipt.sent !== null) return "sent";
        return paused ? "paused" : "queued";
    }

    function enqueue(id, text) {
        const existing = status(id);
        if (existing !== "unknown") return existing;
        if (paused || count.get().total >= 100) return "unavailable";
        insert.run(id, text, now());
        return "queued";
    }

    async function deliver() {
        if (busy || paused || now() < resumeAt) return;
        busy = true;
        try {
            if (now() >= cleanupAt) {
                expire.run(now() - week);
                cleanupAt = now() + 3600000;
            }
            const item = claim.get(now() + 30000, now());
            if (!item) return;
            let delay = Math.min(300000, 5000 * 2 ** Math.min(item.attempts - 1, 6));
            let response, data;
            try {
                response = await request(webhook + "?wait=true", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        content: item.body,
                        allowed_mentions: { parse: [] },
                        flags: 4
                    }),
                    redirect: "error",
                    signal: AbortSignal.timeout(10000)
                });
                data = await response.json();
            } catch {
                // Timeouts, network errors and incomplete acknowledgements retry.
            }
            if (response?.ok && data?.id) {
                confirm.run(now(), item.id);
                return;
            }
            if (response?.status === 429) {
                const seconds = Math.max(Number(response.headers.get("retry-after")) || 0,
                    Number(data?.retry_after) || 0);
                if (Number.isFinite(seconds)) delay = Math.max(delay, Math.ceil(seconds * 1000));
                resumeAt = now() + delay;
            }
            if ([401, 403, 404].includes(response?.status)) {
                paused = true;
                console.error("Discord rejected the webhook. Update DISCORD_WEBHOOK_URL and restart.");
            }
            retry.run(now() + delay, item.id);
        } finally {
            busy = false;
        }
    }

    return { enqueue, status, deliver, close: () => db.close() };
}

module.exports = { createOutbox };
