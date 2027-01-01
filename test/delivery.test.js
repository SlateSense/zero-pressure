const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createOutbox } = require("../api/outbox");
const { createHandler, createHostedSender } = require("../api/reply");

const id = "a".repeat(32);
const webhook = "https://discord.com/api/webhooks/123/fake";
const ok = () => Response.json({ id: "123" });

function setup(t, request) {
    const directory = mkdtempSync(join(tmpdir(), "reply-test-"));
    let clock = Date.now();
    const open = () => createOutbox({ directory, webhook, request, now: () => clock });
    let queue = open();
    t.after(() => {
        queue.close();
        rmSync(directory, { recursive: true });
    });
    return {
        queue,
        advance(ms) { clock += ms; },
        restart() { queue.close(); return queue = open(); }
    };
}

test("a saved reply survives restarts before and after Discord confirmation", async t => {
    let calls = 0;
    const db = setup(t, async (url, options) => {
        calls++;
        assert.equal(url, webhook + "?wait=true");
        const message = JSON.parse(options.body);
        assert.equal(message.content, "Test note");
        assert.deepEqual(message.allowed_mentions.parse, []);
        return ok();
    });
    assert.equal(db.queue.enqueue(id, "Test note"), "queued");
    const pending = db.restart();
    assert.equal(pending.enqueue(id, "Test note"), "queued");
    await Promise.all([pending.deliver(), pending.deliver()]);
    const confirmed = db.restart();
    assert.equal(confirmed.enqueue(id, "Test note"), "sent");
    await confirmed.deliver();
    assert.equal(calls, 1);
});

test("honors Discord retry time and retries outages and missing receipts", async t => {
    const attempts = [
        () => Response.json({ retry_after: 12.5 }, { status: 429 }),
        () => { throw new Error("network down"); },
        () => new Response("outage", { status: 503 }),
        () => Response.json({}),
        ok
    ];
    const db = setup(t, () => attempts.shift()());
    db.queue.enqueue(id, "test");
    for (const delay of [12500, 10000, 20000, 40000]) {
        await db.queue.deliver();
        assert.equal(db.queue.status(id), "queued");
        db.advance(delay - 1);
        const remaining = attempts.length;
        await db.queue.deliver();
        assert.equal(attempts.length, remaining);
        db.advance(1);
    }
    await db.queue.deliver();
    assert.equal(db.queue.status(id), "sent");
});

test("invalid webhook pauses delivery until restart", async t => {
    let calls = 0;
    const db = setup(t, () => ++calls === 1 ? new Response(null, { status: 404 }) : ok());
    db.queue.enqueue(id, "test");
    await db.queue.deliver();
    db.advance(60000);
    assert.equal(db.queue.status(id), "paused");
    await db.queue.deliver();
    assert.equal(calls, 1);
    const restarted = db.restart();
    await restarted.deliver();
    assert.equal(restarted.status(id), "sent");
});

test("the hosted handler accepts an answer without a note and confirms it only once", async () => {
    const calls = [];
    const handler = createHandler(createHostedSender(webhook, async (_, options) => {
        calls.push(JSON.parse(options.body));
        return ok();
    }));
    const req = { method: "POST", headers: { "content-type": "application/json" },
        body: { id, reply: "No, thanks." } };
    const res = {
        writeHead(code) { assert.equal(code, 200); },
        end(body) { assert.equal(JSON.parse(body).sent, true); }
    };
    await handler(req, res);
    await handler(req, res);
    assert.deepEqual(calls, [{ content: "No, thanks.", allowed_mentions: { parse: [] }, flags: 4 }]);
});

test("hosted delivery does not claim success for missing settings or a failed request", async () => {
    for (const sender of [createHostedSender("", ok), createHostedSender(webhook, async () => {
        throw new Error("offline");
    })]) {
        assert.equal(await sender.enqueue(id, "test"), "unavailable");
        assert.equal(sender.status(id), "unknown");
    }
});

test("HTTP retries reuse the receipt and status checks never return reply text", async t => {
    const { queue } = setup(t, ok);
    const server = http.createServer(createHandler(queue));
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    const url = "http://127.0.0.1:" + server.address().port + "/api/reply";
    const post = key => fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: key, reply: "private test" })
    });
    assert.equal((await post("bad")).status, 400);
    assert.equal((await post(id)).status, 202);
    assert.equal((await post(id)).status, 202);
    assert.equal((await post("b".repeat(32))).status, 429);
    await queue.deliver();
    assert.equal((await post(id)).status, 200);
    const status = await fetch(url, { headers: { "X-Reply-Id": id } });
    assert.deepEqual(await status.json(), { state: "sent", sent: true });
});
