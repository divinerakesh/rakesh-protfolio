/**
 * Cloudflare Pages Function: POST /api/chat
 *
 * Receives { messages: [{ role, content }] } from chatbot-widget.js,
 * calls the Claude API with your secret key, returns { reply }.
 *
 * Environment variables (Cloudflare dashboard, never in GitHub):
 *   ANTHROPIC_API_KEY  (secret, required)
 *   ALLOWED_ORIGIN     (recommended; comma-separated list of your site addresses,
 *                       e.g. https://rakesh.party,https://tech.rakesh.party)
 *   MODEL              (optional, defaults to claude-haiku-5-5)
 */

// Edit this: it tells the bot who it is and what it should talk about.
const SYSTEM_PROMPT = `You are the assistant on Rakesh's personal tech website (tech.rakesh.party).
Answer questions about Rakesh's projects, skills, and how to contact him.
Keep replies short and friendly. If you don't know something about Rakesh, say so
instead of guessing, and suggest using the site's contact details.
Politely decline requests that have nothing to do with the site or Rakesh's work.`;

const MAX_MESSAGES = 20;
const MAX_CHARS = 500;

// Returns { list, allowed }: the configured origins, and the one to echo back.
function resolveOrigins(request, env) {
  const list = (env.ALLOWED_ORIGIN || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const requestOrigin = request.headers.get("Origin") || "";
  const allowed = list.includes(requestOrigin) ? requestOrigin : list[0] || "";
  return { list, requestOrigin, allowed };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin || "*",
      "Vary": "Origin",
    },
  });
}

export async function onRequestOptions({ request, env }) {
  const { allowed } = resolveOrigins(request, env);
  const origin = allowed || request.headers.get("Origin") || "*";
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    },
  });
}

export async function onRequestPost({ request, env }) {
  const { list, requestOrigin, allowed } = resolveOrigins(request, env);

  // Block other sites from using your key through your endpoint.
  if (list.length && requestOrigin && !list.includes(requestOrigin)) {
    return json({ error: "Forbidden" }, 403, allowed);
  }
  if (!env.ANTHROPIC_API_KEY) {
    return json({ error: "Server is missing ANTHROPIC_API_KEY" }, 500, allowed);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400, allowed);
  }

  // Validate and trim what the browser sent: it can't be trusted.
  let messages = Array.isArray(body && body.messages) ? body.messages : [];
  messages = messages
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim()
    )
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));

  // The API needs the conversation to start with a user message.
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) return json({ error: "No message" }, 400, allowed);

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: env.MODEL || "claude-haiku-5-5",
        max_tokens: 400,
        system: SYSTEM_PROMPT,
        messages,
      }),
    });

    if (!res.ok) {
      return json({ error: "Upstream error " + res.status }, 502, allowed);
    }

    const data = await res.json();
    const reply = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();

    return json({ reply: reply || "I don't have an answer for that." }, 200, allowed);
  } catch {
    return json({ error: "Request failed" }, 502, allowed);
  }
}
