/*!
 * Chatbot widget: one file, no dependencies, works on any site.
 *
 * Add before </body>:
 *   <script src="/chatbot-widget.js"
 *           data-endpoint="/api/chat"
 *           data-title="Ask about my work"
 *           data-greeting="Hi, I'm the assistant for this site. Ask about projects, skills, or how to get in touch."
 *           data-accent="#3d5afe"></script>
 *
 * Backend contract (you build this part, see the serverless function):
 *   POST {endpoint}  body: { "messages": [{ "role": "user"|"assistant", "content": "..." }] }
 *   Response: { "reply": "..." }
 *
 * Leave data-endpoint empty to preview the UI without a backend.
 */
(function () {
  "use strict";

  var script = document.currentScript;
  var d = (script && script.dataset) || {};
  var cfg = {
    endpoint: d.endpoint || "",
    title: d.title || "Ask about my work",
    greeting:
      d.greeting ||
      "Hi, I'm the assistant for this site. Ask about projects, skills, or how to get in touch.",
    accent: d.accent || "#3d5afe",
    maxHistory: 20,
    maxLength: 500,
  };

  var STORE_KEY = "site-chatbot-history";
  var messages = [];
  var busy = false;

  try {
    var saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || "[]");
    if (Array.isArray(saved)) messages = saved;
  } catch (e) {}

  function persist() {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-cfg.maxHistory)));
    } catch (e) {}
  }

  // Shadow DOM keeps the widget's CSS and your site's CSS from affecting each other.
  var host = document.createElement("div");
  host.id = "site-chatbot";
  var root = host.attachShadow({ mode: "open" });

  root.innerHTML =
    "<style>" +
    ":host{all:initial}" +
    "*{box-sizing:border-box}" +
    ".w{--accent:" + cfg.accent + ";--bg:#fff;--fg:#161a23;--muted:#667085;--line:#e4e7ec;--bot:#f2f4f7;" +
    "position:fixed;right:20px;bottom:20px;z-index:2147483000;font:15px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:var(--fg)}" +
    "@media (prefers-color-scheme:dark){.w{--bg:#12161f;--fg:#eceff4;--muted:#9aa4b5;--line:#262c39;--bot:#1d2331}}" +
    ".fab{width:56px;height:56px;border-radius:50%;border:0;background:var(--accent);color:#fff;cursor:pointer;display:grid;place-items:center;box-shadow:0 6px 20px rgba(0,0,0,.25)}" +
    ".fab:focus-visible,.send:focus-visible,.close:focus-visible{outline:3px solid var(--fg);outline-offset:2px}" +
    ".fab svg{width:26px;height:26px}" +
    ".panel{position:absolute;right:0;bottom:70px;width:min(380px,calc(100vw - 40px));height:min(540px,calc(100vh - 110px));background:var(--bg);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.28);display:none;flex-direction:column;overflow:hidden}" +
    ".panel.open{display:flex;animation:pop .16s ease-out}" +
    "@keyframes pop{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}" +
    ".head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;background:var(--accent);color:#fff}" +
    ".head h2{margin:0;font-size:15px;font-weight:600}" +
    ".close{background:none;border:0;color:#fff;font-size:22px;line-height:1;cursor:pointer;padding:2px 6px;border-radius:6px}" +
    ".log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px}" +
    ".m{max-width:85%;padding:9px 12px;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}" +
    ".m.bot{align-self:flex-start;background:var(--bot);border-bottom-left-radius:4px}" +
    ".m.user{align-self:flex-end;background:var(--accent);color:#fff;border-bottom-right-radius:4px}" +
    ".m.err{align-self:flex-start;color:#b42318;background:transparent;padding-left:0;font-size:13px}" +
    ".dots{display:inline-flex;gap:4px;align-items:center;height:1.2em}" +
    ".dots i{width:6px;height:6px;border-radius:50%;background:var(--muted);animation:b 1s infinite ease-in-out}" +
    ".dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}" +
    "@keyframes b{0%,80%,100%{opacity:.3}40%{opacity:1}}" +
    "form{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line)}" +
    "textarea{flex:1;resize:none;height:42px;max-height:110px;padding:9px 11px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--fg);font:inherit}" +
    "textarea:focus{outline:2px solid var(--accent);outline-offset:0}" +
    ".send{border:0;border-radius:10px;padding:0 14px;background:var(--accent);color:#fff;font:inherit;font-weight:600;cursor:pointer}" +
    ".send:disabled{opacity:.5;cursor:default}" +
    "@media (prefers-reduced-motion:reduce){.panel.open{animation:none}.dots i{animation:none;opacity:.6}}" +
    "</style>" +
    '<div class="w">' +
    '<section class="panel" id="panel" role="dialog" aria-label="' + esc(cfg.title) + '">' +
    '<div class="head"><h2>' + esc(cfg.title) + '</h2><button class="close" type="button" aria-label="Close chat">&times;</button></div>' +
    '<div class="log" role="log" aria-live="polite"></div>' +
    '<form><textarea rows="1" maxlength="' + cfg.maxLength + '" placeholder="Type a question" aria-label="Your message"></textarea>' +
    '<button class="send" type="submit">Send</button></form>' +
    "</section>" +
    '<button class="fab" type="button" aria-label="Open chat" aria-expanded="false" aria-controls="panel">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>' +
    "</button></div>";

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var panel = root.getElementById("panel");
  var fab = root.querySelector(".fab");
  var closeBtn = root.querySelector(".close");
  var log = root.querySelector(".log");
  var form = root.querySelector("form");
  var input = root.querySelector("textarea");
  var sendBtn = root.querySelector(".send");

  function addBubble(role, text) {
    var el = document.createElement("div");
    el.className = "m " + role;
    el.textContent = text; // textContent, never innerHTML: replies can't inject HTML
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function render() {
    log.textContent = "";
    addBubble("bot", cfg.greeting);
    messages.forEach(function (m) {
      addBubble(m.role === "user" ? "user" : "bot", m.content);
    });
  }

  function setOpen(open) {
    panel.classList.toggle("open", open);
    fab.setAttribute("aria-expanded", String(open));
    fab.setAttribute("aria-label", open ? "Close chat" : "Open chat");
    if (open) input.focus();
    else fab.focus();
  }

  fab.addEventListener("click", function () {
    setOpen(!panel.classList.contains("open"));
  });
  closeBtn.addEventListener("click", function () {
    setOpen(false);
  });
  root.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && panel.classList.contains("open")) setOpen(false);
  });

  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  input.addEventListener("input", function () {
    input.style.height = "42px";
    input.style.height = Math.min(input.scrollHeight, 110) + "px";
  });

  function reply(text) {
    if (!cfg.endpoint) {
      return Promise.resolve(
        "Preview mode: no backend is connected yet. Set data-endpoint on the script tag to get real answers."
      );
    }
    return fetch(cfg.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messages.slice(-cfg.maxHistory) }),
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json().then(function (data) {
        if (!data || typeof data.reply !== "string") throw new Error("Bad response");
        return data.reply;
      });
    });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || busy) return;

    busy = true;
    sendBtn.disabled = true;
    input.value = "";
    input.style.height = "42px";

    messages.push({ role: "user", content: text });
    persist();
    addBubble("user", text);

    var typing = addBubble("bot", "");
    typing.innerHTML = '<span class="dots" aria-label="Assistant is typing"><i></i><i></i><i></i></span>';

    reply(text)
      .then(function (answer) {
        typing.remove();
        messages.push({ role: "assistant", content: answer });
        persist();
        addBubble("bot", answer);
      })
      .catch(function () {
        typing.remove();
        // Drop the unanswered question so history keeps alternating user/assistant.
        messages.pop();
        persist();
        addBubble("err", "The assistant didn't respond. Check your connection and send the message again.");
      })
      .then(function () {
        busy = false;
        sendBtn.disabled = false;
        input.focus();
      });
  });

  function mount() {
    document.body.appendChild(host);
    render();
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
