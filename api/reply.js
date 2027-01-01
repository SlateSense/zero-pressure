const validId = id => typeof id === "string" && /^[0-9a-f]{32}$/.test(id);

async function readSubmission(req) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 12000) return null;
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

module.exports = function createHandler(outbox) {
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
        const state = outbox.enqueue(id, text.trim());
        if (state === "queued") nextSubmission = Date.now() + 5000;
        return receipt(state);
    };
};
