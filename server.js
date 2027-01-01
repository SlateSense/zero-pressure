// Start with Node 22.13+ using "node server.js".
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createOutbox } = require("./api/outbox");
const outbox = createOutbox({
    directory: process.env.REPLY_DATA_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), "VaishnaviWebsite"),
    webhook: process.env.DISCORD_WEBHOOK_URL
});
const reply = require("./api/reply").createHandler(outbox);

const types = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp",
    ".avif": "image/avif", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".m4a": "audio/mp4"
};
const backgrounds = new Set(["bg.05bc5507.avif", "bg.fe2f4e97.webp"]);
const assets = new Set(["index.html", "styles.css", "script.js", "bg.png", ...backgrounds, "letter.svg", "money.gif", "batman.gif"]);
for (const dir of ["music", "fonts"]) {
    for (const file of fs.readdirSync(path.join(__dirname, dir))) {
        if (/\.(ttf|m4a|mp3)$/.test(file)) assets.add(dir + "/" + file);
    }
}

const server = http.createServer((req, res) => {
    const route = req.url.split("?")[0];
    if (route === "/api/reply") {
        return reply(req, res).catch(() => {
            console.error("Unable to access the reply queue. Check the data directory.");
            if (!res.headersSent) res.writeHead(503);
            res.end();
        });
    }
    if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
    let asset;
    try {
        asset = route === "/" ? "index.html" : decodeURIComponent(route.slice(1));
    } catch {
        return res.writeHead(400).end();
    }
    if (!assets.has(asset)) return res.writeHead(404).end();
    const file = path.join(__dirname, asset);
    fs.stat(file, (err, stat) => {
        if (err) return res.writeHead(404).end();
        const headers = {
            "Content-Type": types[path.extname(file)],
            "Cache-Control": backgrounds.has(asset) ? "public, max-age=31536000, immutable" : "no-cache",
            "Accept-Ranges": "bytes"
        };
        // Safari requests byte ranges when starting or seeking audio.
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
        const start = range ? Number(range[1]) : 0;
        const end = range?.[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
        if (start > end) return res.writeHead(416, { "Content-Range": `bytes */${stat.size}` }).end();
        if (range) headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
        headers["Content-Length"] = end - start + 1;
        res.writeHead(range ? 206 : 200, headers);
        if (req.method === "HEAD") return res.end();
        fs.createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
    });
});

server.listen(Number(process.env.PORT || 8031), process.env.HOST || "127.0.0.1", () => {
    const tick = () => outbox.deliver().catch(() => console.error("Delivery queue unavailable. Retrying."));
    tick();
    setInterval(tick, 1000).unref();
});
