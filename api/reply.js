const validId = id => typeof id === "string" && /^[0-9a-f]{32}$/.test(id);

async function readSubmission(req) {
    // Vercel may have already parsed the JSON body.
    if (req.body !== undefined) {
        return typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 12000) return null;
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function createHandler(outbox) {
    let nextSubmission = 0;
    return async function reply(req, res) {
        function finish(code, state) {
            res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
            res.end(JSON.stringify({ state, sent: state === "sent" }));
        }
        function receipt(state) {
            const codes = { unknown: 404, unavailable: 503, queued: 202, paused: 202, sent: 200 };
            finish(codes[state], state);
        }
        if (req.headers["sec-fetch-site"] === "cross-site") return finish(403);
        if (req.method === "GET") {
            const id = req.headers["x-reply-id"];
            if (!validId(id)) return finish(400);
            return receipt(outbox.status(id));
        }
        if (req.method !== "POST") return finish(405);
        if (req.headers["content-type"]?.split(";")[0] !== "application/json") return finish(415);
        let submission;
        try {
            submission = await readSubmission(req);
        } catch {
            return finish(400);
        }
        const { id, reply: text } = submission || {};
        if (!validId(id) || typeof text !== "string" || !text.trim() || text.length > 1800) {
            return finish(400);
        }
        // A lost HTTP response must not cause a second delivery or a rate limit.
        const previous = outbox.status(id);
        if (previous !== "unknown") return receipt(previous);
        if (Date.now() < nextSubmission) {
            res.setHeader("Retry-After", "5");
            return finish(429);
        }
        nextSubmission = Date.now() + 5000;
        const state = await outbox.enqueue(id, text.trim());
        return receipt(state);
    };
}

// Vercel functions cannot rely on the local server's persistent SQLite worker.
// Wait for Discord inside the request and retain only IDs in this instance.
function createHostedSender(webhook, request = fetch) {
    const configured = /^https:\/\/discord\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(webhook);
    const receipts = new Set();
    return {
        status(id) {
            return receipts.has(id) ? "sent" : "unknown";
        },
        async enqueue(id, text) {
            if (!configured) return "unavailable";
            try {
                const response = await request(webhook + "?wait=true", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ content: text, allowed_mentions: { parse: [] }, flags: 4 }),
                    signal: AbortSignal.timeout(6000),
                    redirect: "error"
                });
                if (!response.ok || !(await response.json())?.id) return "unavailable";
                receipts.add(id);
                if (receipts.size > 1000) receipts.delete(receipts.keys().next().value);
                return "sent";
            } catch {
                return "unavailable";
            }
        }
    };
}

module.exports = createHandler(createHostedSender(process.env.DISCORD_WEBHOOK_URL));
module.exports.createHandler = createHandler;
module.exports.createHostedSender = createHostedSender;
