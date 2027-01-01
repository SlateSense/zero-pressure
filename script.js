const $ = selector => document.querySelector(selector);

// Warm up the later GIFs once the first screen has loaded.
window.addEventListener("load", () => {
    document.querySelectorAll(".reason-gif").forEach(image => image.loading = "eager");
});

const reasons = [
    ["I don't cheat, and never will", "Trust is everything, and you'll have mine completely"],
    ["I will buy you McDonald's, I am hella rich 💰", "(I got 50₹ in my pocket)"],
    ["I will respect you and give fast replies", 'No "seen" without reply, I promise!'],
    ["I am Batman 🦇", "(Will protect you at all cost)"],
    ["Will stay with you till the end", "Through all seasons of life 🌸🌞🍂❄️"],
    ["Will always treat you like a princess", "Because that's exactly what you are ✨"],
    ["I’ll care about you for who you are", "Your heart, mind, and soul - all of you 💕"]
];

const reasonsNot = [
    ["I am too caring", "You might get overwhelmed by all the love and attention"],
    ["I can care about you toooo much", "Excessive compliments ahead!"],
    ["I’m a long-term relationship kinda guy", "But we can start with fries and see how it goes "],
    ["I have big biceps", "16.3 inches last time I measured. and yet I still needed a website to ask you out. ", "💪"]
];

const endings = {
    school: ["Thank you!", "See you at school! I’m so excited! 💕", "Yes, I’d love to date you! Let’s meet at school."],
    chat: ["No problem at all ❤️", "We can figure out the details another time.", "Yes, I’d like to date you. I’d rather not meet at school."],
    friends: ["Friends it is!", "I’m glad we can be friends, Vaishnavi.", "I’d like to be friends, but I’m not interested in a date."],
    no: ["I understand.", "I respect your answer. No explanation needed.", "No, thanks."]
};

let current = "landing-page";
const trail = [];
let answer = "";

const movingNo = $("#moving-no");
const noLabels = ["No", "No way!", "Still no!"];
let noTaps = 0;

function setNoTaps(count) {
    noTaps = count;
    movingNo.textContent = noLabels[count];
    movingNo.dataset.taps = count;
}

function renderReason(step) {
    const [kind, number] = step.split("-");
    const positive = kind === "reason";
    const list = positive ? reasons : reasonsNot;
    const [title, detail, icon = ""] = list[number - 1];
    const last = Number(number) === list.length;
    $("#reason .counter").textContent = positive ? `Reason #${number}` : `Reason NOT to date me #${number}`;
    $("#reason .illustration").textContent = icon;
    $(".reason-text").textContent = title;
    $(".reason-subtitle").textContent = detail;
    $("#money").hidden = step !== "reason-2";
    $("#batman").hidden = step !== "reason-4";
    $(".progress").replaceChildren(...list.map((_, i) => {
        const heart = document.createElement("span");
        heart.classList.toggle("empty", i >= Number(number));
        heart.classList.toggle("current", i === Number(number) - 1);
        return heart;
    }));
    const next = $("#reason .btn");
    $("#next-label").textContent = last ? (positive ? "What's Next? 💭" : "One little question 💌") : "Next Reason";
    next.dataset.to = last ? (positive ? "next-choice" : "question") : `${kind}-${Number(number) + 1}`;
}

// The same section displays every reason. Start a new animation on each visit.
function animateReason(section, forward) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    section.getAnimations().forEach(animation => animation.cancel());
    section.animate([
        { opacity: 0, transform: `translateY(${forward ? 14 : -14}px)` },
        { opacity: 1, transform: "translateY(0)" }
    ], { duration: 420, easing: "cubic-bezier(.22, 1, .36, 1)" });
}

function show(step, forward = true) {
    if (forward) trail.push(current);
    if (current === "yes") {
        clearInterval(celebration);
        document.querySelectorAll(".heart").forEach(heart => heart.remove());
    }
    current = step;
    const previous = $("main section:not([hidden])");
    previous.hidden = true;
    let id = step;
    if (/^(reason|extra)-/.test(step)) {
        id = "reason";
        renderReason(step);
    } else if (endings[step]) {
        id = "ending";
        const [title, detail, response, icon] = endings[step];
        const acceptedDate = step === "school" || step === "chat";
        const next = $("#ending .btn");
        next.textContent = acceptedDate ? "Continue ➡️" : "Read my last letter";
        $("#ending .illustration").textContent = icon;
        $("#ending h2").textContent = title;
        $("#ending p").textContent = detail;
        // Going back to change an answer should never carry over a different reply.
        if (response !== answer) {
            if (pending) remember(null);
            $("#message").value = "";
            rate(0);
        }
        answer = response;
    } else if (step === "question") {
        setNoTaps(0);
    } else if (step === "reply") {
        clearStatus();
    } else if (step === "thanks") {
        if (pending) remember(null);
        trail.length = 0;
        $("#message").value = "";
        answer = "";
        rate(0);
        clearStatus();
    }
    $("#back").hidden = !trail.length;
    const section = $("#" + id);
    section.hidden = false;
    if (id === "reason") animateReason(section, forward);
    const heading = section.querySelector("h1, h2");
    if (heading) heading.tabIndex = -1;
    const focusTarget = heading ?? section.querySelector("button");
    focusTarget.focus({preventScroll: true});
    window.scrollTo(0, 0);
    if (step === "yes" && forward) celebrate();
}

$("main").addEventListener("click", event => {
    const button = event.target.closest("[data-to]");
    if (!button) return;
    // Keyboard activation and reduced motion go straight to the answer.
    if (button === movingNo && event.detail > 0 && noTaps < 2 &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setNoTaps(noTaps + 1);
        return;
    }
    if (startMusicOnTap) play();
    show(button.dataset.to);
});
$("#back").onclick = $("#think").onclick = () => show(trail.pop(), false);
$("#restart").onclick = () => show("landing-page", false);

// Keep the draft on this device until the visitor explicitly sends it.
let sending = false;
let rating = 0;
for (let i = 1; i <= 10; i++) {
    const star = document.createElement("button");
    star.textContent = "★";
    star.setAttribute("aria-label", i + " out of 10");
    star.onclick = () => rate(rating === i ? 0 : i);
    $("#stars").append(star);
}

function rate(value) {
    rating = value;
    $("#rating").textContent = value ? `${value}/10 · Tap again to clear` : "Tap a star to rate out of 10";
    document.querySelectorAll("#stars button").forEach((star, index) => {
        star.classList.toggle("active", index < value);
        star.setAttribute("aria-pressed", index + 1 === value);
    });
    clearStatus();
}

function clearStatus() {
    $("#status").textContent = "";
}

function reply() {
    return [answer, $("#message").value.trim(), rating ? `Rating: ${rating}/10` : ""].filter(Boolean).join("\n\n");
}

// Only retain a submitted draft in this tab until the server acknowledges it.
const pendingKey = "pendingWebsiteReply";
let pending = null;

function remember(submission) {
    pending = submission;
    try {
        if (submission) sessionStorage.setItem(pendingKey, JSON.stringify(submission));
        else sessionStorage.removeItem(pendingKey);
    } catch {
        // In-memory retries still work if browser storage is disabled.
    }
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function send(submission) {
    for (let attempt = 0; attempt < 4; attempt++) {
        let delay = 1000 * 2 ** attempt;
        try {
            const response = await fetch("./api/reply", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: submission.id, reply: submission.reply }),
                keepalive: true,
                signal: AbortSignal.timeout(8000)
            });
            if (response.ok) {
                const { state, sent } = await response.json();
                if (sent === true) return "sent";
                if (["queued", "paused"].includes(state)) return state;
            } else if (response.status === 429) {
                delay = Math.max(delay, Number(response.headers.get("Retry-After")) * 1000);
            } else if (response.status < 500 && response.status !== 408) {
                break;
            }
        } catch {
            // The server may have accepted the first attempt. Reuse its ID.
        }
        if (!navigator.onLine || attempt === 3) break;
        $("#status").textContent = "Connection interrupted. Retrying…";
        await wait(delay);
    }
    return null;
}

$("#message").oninput = clearStatus;
async function finishReply() {
    if (sending || current !== "reply") return;
    const text = reply();
    if (pending?.reply !== text) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        const id = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
        const step = Object.keys(endings).find(key => endings[key][2] === answer);
        remember({ id, reply: text, step, message: $("#message").value, rating, time: Date.now() });
    }
    sending = true;
    const controls = document.querySelectorAll("#reply button, #message, #back");
    controls.forEach(control => control.disabled = true);
    clearStatus();
    try {
        const state = await send(pending);
        if (state) {
            show("thanks");
        } else {
            $("#status").textContent = navigator.onLine
                ? "Couldn’t confirm delivery. Keep this tab open and tap Finish to retry."
                : "You’re offline. Keep this tab open and we’ll retry when you reconnect.";
        }
    } finally {
        sending = false;
        controls.forEach(control => control.disabled = false);
    }
}
$("#finish").onclick = finishReply;
rate(0);

window.addEventListener("online", () => {
    if (pending && current === "reply" && pending.reply === reply()) finishReply();
});

function restorePending() {
    let draft;
    try {
        draft = JSON.parse(sessionStorage.getItem(pendingKey));
    } catch { return; }
    if (!draft) return;
    if (!Object.hasOwn(endings, draft.step) || Date.now() - draft.time > 86400000) {
        remember(null);
        return;
    }
    show(draft.step, false);
    show("reply");
    $("#message").value = draft.message;
    rate(draft.rating);
    pending = draft;
    $("#status").textContent = "Your last send wasn’t confirmed. Tap Finish to retry.";
}
restorePending();

// The last value balances each recording for reading, around -16 dB RMS.
const playlist = [
    ["For A Reason - Karan Aujla.mp3", "For A Reason", "🌧️", "For rainy days and window seats.", 0.45],
    ["One Love - Shubh.mp3", "One Love", "☁️", "This is my headphones-on, world-off song.", 0.60],
    ["BOYFRIEND(MUSIC VIDEO) KARAN AUJLA SUNANDA IKKY Latest Punjabi Songs 2025.mp3", "Boyfriend", "🌙", "Best heard when the whole house is quiet.", 0.49],
    ["The PropheC - Kina Chir Official Video Latest Punjabi Songs.mp3", "Kina Chir", "🌈", "One for the days when nothing makes sense.", 0.85]
];

const player = $("#music-player");
const audio = $("#audio");
let track = 0;
let startMusicOnTap = true;
let shuffle = false;
let lastVolume = audio.volume;
let musicGain;

function setReadingVolume(level) {
    if (!musicGain) {
        // Respect manual volume changes across tracks.
        if (audio.volume !== lastVolume) return;
        audio.volume = level;
        lastVolume = audio.volume;
        if (lastVolume !== 1 || !window.AudioContext || location.protocol === "file:") return;

        // Some mobile browsers leave element volume at 1. Set up Web Audio on tap.
        const context = new AudioContext();
        const gain = context.createGain();
        gain.connect(context.destination);
        context.createMediaElementSource(audio).connect(gain);
        musicGain = gain;
    }
    musicGain.gain.value = level;
    if (musicGain.context.state !== "running") musicGain.context.resume().catch(() => {});
}

$("#music-toggle").onclick = () => {
    player.showModal();
    if (startMusicOnTap) play();
};
$("#close-player").onclick = () => player.close();
player.addEventListener("click", event => {
    if (event.target !== player) return;
    const rect = player.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) player.close();
});

playlist.forEach(([, title], index) => {
    const song = document.createElement("button");
    song.className = "row";
    song.textContent = title;
    song.onclick = () => selectTrack(index);
    $("#song-list").append(song);
});

function selectTrack(index, start = true) {
    track = index;
    const [file, title, emoji, message] = playlist[index];
    $("#song-name").textContent = title;
    $("#album-art").textContent = emoji;
    $("#song-message").textContent = message;
    Array.from($("#song-list").children).forEach((item, i) => item.setAttribute("aria-current", i === index));
    audio.src = `music/${file}`;
    if (start) play();
}

async function play() {
    startMusicOnTap = false;
    if (audio.error) audio.load();
    try {
        setReadingVolume(playlist[track][4]);
    } catch {
        // Keep playback available if the browser restricts audio processing.
    }
    try {
        await audio.play();
    } catch (error) {
        if (error.name !== "AbortError") playbackError();
    }
}

function updatePlayer() {
    const playing = !audio.paused && !audio.error;
    $("#music-label").textContent = playing ? "Playing" : "Music";
    $(".equalizer").hidden = !playing;
}

function playbackError() {
    startMusicOnTap = true;
    $("#song-message").textContent = "Couldn’t play this song. Try another track or press play.";
    updatePlayer();
}

function nextTrack() {
    const offset = shuffle ? 1 + Math.floor(Math.random() * (playlist.length - 1)) : 1;
    selectTrack((track + offset) % playlist.length);
}

audio.onplay = audio.onpause = updatePlayer;
audio.onerror = playbackError;
audio.onended = nextTrack;
audio.onplaying = () => {
    startMusicOnTap = false;
    $("#song-message").textContent = playlist[track][3];
    updatePlayer();
};
$("#previous").onclick = () => selectTrack((track + playlist.length - 1) % playlist.length);
$("#next").onclick = nextTrack;
$("#shuffle").onclick = () => {
    shuffle = !shuffle;
    $("#shuffle").setAttribute("aria-pressed", shuffle);
};
selectTrack(0, false);

function floatHeart() {
    if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const heart = document.createElement("span");
    heart.className = "heart";
    heart.style.left = Math.random() * 94 + "vw";
    heart.setAttribute("aria-hidden", "true");
    document.body.append(heart);
    setTimeout(() => heart.remove(), 5100);
}

let celebration;
function celebrate() {
    clearInterval(celebration);
    let remaining = 20;
    celebration = setInterval(() => {
        floatHeart();
        if (--remaining === 0) clearInterval(celebration);
    }, 75);
}

setInterval(floatHeart, 10000);
const konami = "ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight KeyB KeyA";
const keys = [];
document.addEventListener("keydown", event => {
    if (event.target.matches("textarea")) return;
    keys.push(event.code);
    if (keys.length > 10) keys.shift();
    if (keys.join(" ") === konami) celebrate();
});
