/* Askly — AI answer engine.
 * Plain-JS single page app. Talks directly from the browser to OpenRouter.
 * The user's API key, threads and spaces live ONLY in localStorage.
 */
"use strict";

/* ================= constants ================= */

var MODELS = [
  { id: "auto", label: "Auto (by mode)" },
  { id: "perplexity/sonar", label: "Sonar — fast" },
  { id: "perplexity/sonar-pro", label: "Sonar Pro — deeper" },
  { id: "perplexity/sonar-reasoning-pro", label: "Sonar Reasoning Pro" },
  { id: "openai/gpt-4o-mini:online", label: "GPT-4o mini (web)" },
  { id: "anthropic/claude-sonnet-4:online", label: "Claude Sonnet 4 (web)" }
];

var MODE_MODELS = {
  search: "perplexity/sonar",
  pro: "perplexity/sonar-pro",
  research: "perplexity/sonar-reasoning-pro"
};

var FOCUSES = [
  { id: "web", label: "🌐 Web" },
  { id: "academic", label: "🎓 Academic" },
  { id: "social", label: "💬 Social" },
  { id: "video", label: "🎬 Video" },
  { id: "finance", label: "💹 Finance" },
  { id: "writing", label: "✍️ Writing" }
];

var DOMAIN_FILTERS = {
  academic: ["arxiv.org", "pubmed.ncbi.nlm.nih.gov", "scholar.google.com", "nature.com", "science.org", "ieee.org", "acm.org", "plos.org", "frontiersin.org", "mdpi.com"],
  social: ["reddit.com", "x.com", "twitter.com", "news.ycombinator.com", "quora.com"],
  video: ["youtube.com", "vimeo.com"],
  finance: ["finance.yahoo.com", "bloomberg.com", "reuters.com", "wsj.com", "cnbc.com", "marketwatch.com", "investopedia.com", "seekingalpha.com"]
};

var FOCUS_GUIDANCE = {
  web: "Search the whole web and prefer recent, authoritative sources.",
  academic: "Favor peer-reviewed papers, journals and scholarly sources. Use precise, academic language and note study dates where relevant.",
  social: "Favor real user discussions and opinions from forums and social platforms. Reflect the range of views people express, not just official positions.",
  video: "Favor video content. Reference specific videos, channels and timestamps where the sources provide them.",
  finance: "Favor current financial news and market data. Include concrete figures and dates, and note that prices move — state when the data is from.",
  writing: "Do not search the web. Write directly from your own knowledge, in a polished, ready-to-use form."
};

var DISCOVER = [
  { cat: "Tech", q: "What are the biggest AI announcements this week, and why do they matter?" },
  { cat: "Tech", q: "Which smartphones are worth buying in 2026?" },
  { cat: "Science", q: "What have scientists recently discovered about deep sleep and memory?" },
  { cat: "Science", q: "Is nuclear fusion actually getting close to powering homes?" },
  { cat: "Sports", q: "Who are the favorites for the next World Cup, and who's in form right now?" },
  { cat: "Sports", q: "What were the most surprising sports results this week?" },
  { cat: "Finance", q: "What moved the stock market today, in plain English?" },
  { cat: "Finance", q: "Are high-yield savings accounts still worth it at current rates?" },
  { cat: "Health", q: "What does current research say about creatine for people who don't lift weights?" }
];

var STATUS_LINES = ["Searching the web…", "Reading sources…", "Writing answer…"];
var ATTACH_CAP = 20000;
var LS_SETTINGS = "askly_settings";
var LS_THREADS = "askly_threads";
var LS_SPACES = "askly_spaces";

/* ================= state ================= */

function loadJSON(key, fallback) {
  try {
    var raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full/blocked */ }
}

var settings = Object.assign(
  { key: "", model: "auto", defaultMode: "search" },
  loadJSON(LS_SETTINGS, {})
);
var threads = loadJSON(LS_THREADS, []);
var spaces = loadJSON(LS_SPACES, []);

var currentView = "home";
var currentThreadId = null;
var currentSpaceId = null;      // space detail currently open
var homeSpaceId = null;         // space context for the next thread started from Home
var editingSpaceId = null;
var generating = false;

function persist() {
  saveJSON(LS_THREADS, threads);
  saveJSON(LS_SPACES, spaces);
  renderSidebarRecent();
}
function persistSettings() { saveJSON(LS_SETTINGS, settings); }

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function getThread(id) {
  for (var i = 0; i < threads.length; i++) if (threads[i].id === id) return threads[i];
  return null;
}
function getSpace(id) {
  for (var i = 0; i < spaces.length; i++) if (spaces[i].id === id) return spaces[i];
  return null;
}

/* ================= small helpers ================= */

function $(sel, root) { return (root || document).querySelector(sel); }
function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
}
function faviconUrl(url) {
  var d = domainOf(url);
  return d ? "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(d) + "&sz=64" : "";
}
function sourceTitle(src) {
  if (src.title && src.title.trim()) return src.title.trim();
  try {
    var u = new URL(src.url);
    var path = decodeURIComponent(u.pathname).replace(/[-_]+/g, " ").replace(/\//g, " ").trim();
    return domainOf(src.url) + (path ? " — " + path.slice(0, 60) : "");
  } catch (e) { return src.url; }
}
function timeLabel(ts) {
  var d = new Date(ts);
  var now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
function scrollThreadToBottom() {
  var sc = $("#thread-scroll");
  if (sc) sc.scrollTop = sc.scrollHeight;
}

/* ================= markdown ================= */

function renderInline(text) {
  var s = escapeHtml(text);
  var stash = [];
  s = s.replace(/`([^`\n]+)`/g, function (m, code) {
    stash.push("<code>" + code + "</code>");
    return "\u0001" + (stash.length - 1) + "\u0002";
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  s = s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(/\u0001(\d+)\u0002/g, function (m, i) { return stash[Number(i)]; });
  return s;
}

function renderMarkdown(md) {
  var lines = String(md || "").split("\n");
  var out = [];
  var i = 0;
  function isTableSep(line) { return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.indexOf("-") !== -1; }

  while (i < lines.length) {
    var line = lines[i];

    // fenced code block
    if (/^\s*```/.test(line)) {
      var buf = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) { buf.push(lines[i]); i++; }
      i++;
      out.push("<pre><code>" + escapeHtml(buf.join("\n")) + "</code></pre>");
      continue;
    }
    // table
    if (line.indexOf("|") !== -1 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      var cells = function (l) {
        return l.trim().replace(/^\||\|$/g, "").split("|").map(function (c) { return c.trim(); });
      };
      var head = cells(line);
      i += 2;
      var rows = [];
      while (i < lines.length && lines[i].indexOf("|") !== -1 && lines[i].trim() !== "") {
        rows.push(cells(lines[i])); i++;
      }
      var t = "<table><thead><tr>" + head.map(function (c) { return "<th>" + renderInline(c) + "</th>"; }).join("") + "</tr></thead><tbody>";
      rows.forEach(function (r) {
        t += "<tr>" + r.map(function (c) { return "<td>" + renderInline(c) + "</td>"; }).join("") + "</tr>";
      });
      out.push(t + "</tbody></table>");
      continue;
    }
    // headings
    var h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) { out.push("<h" + h[1].length + ">" + renderInline(h[2]) + "</h" + h[1].length + ">"); i++; continue; }
    // hr
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { out.push("<hr>"); i++; continue; }
    // blockquote
    if (/^\s*>\s?/.test(line)) {
      var qb = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { qb.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
      out.push("<blockquote>" + renderInline(qb.join(" ")) + "</blockquote>");
      continue;
    }
    // lists
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      var ordered = /^\s*\d+[.)]\s+/.test(line);
      var items = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, "")); i++;
      }
      var tag = ordered ? "ol" : "ul";
      out.push("<" + tag + ">" + items.map(function (it) { return "<li>" + renderInline(it) + "</li>"; }).join("") + "</" + tag + ">");
      continue;
    }
    // blank line
    if (line.trim() === "") { i++; continue; }
    // paragraph: gather until blank or a block starter
    var pb = [line]; i++;
    while (i < lines.length && lines[i].trim() !== "" &&
           !/^(#{1,3})\s/.test(lines[i]) && !/^\s*```/.test(lines[i]) &&
           !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i]) && !/^\s*>\s?/.test(lines[i])) {
      pb.push(lines[i]); i++;
    }
    out.push("<p>" + renderInline(pb.join(" ")) + "</p>");
  }
  return out.join("\n");
}

/* Turn [n] markers in rendered HTML into citation pills. Runs on the HTML
 * string; markers that came from the model are plain text at this point. */
function linkCitations(html, sources) {
  if (!sources || !sources.length) return html;
  return html.replace(/\[(\d{1,3})\]/g, function (m, n) {
    var idx = Number(n) - 1;
    if (idx < 0 || idx >= sources.length) return m;
    return '<a class="cite" href="' + escapeHtml(sources[idx].url) + '" target="_blank" rel="noopener">' + n + "</a>";
  });
}

function renderAnswerHtml(rawText, sources) {
  return linkCitations(renderMarkdown(rawText), sources);
}

/* ================= ask box ================= */

var boxStates = new Map(); // element -> {focus, mode, attachment, spaceId, recognition}

function buildAskBox(el, opts) {
  opts = opts || {};
  var st = {
    focus: "web",
    mode: settings.defaultMode || "search",
    attachment: null,
    spaceId: null,
    recognition: null
  };
  boxStates.set(el, st);

  el.innerHTML =
    '<div class="ask-space-tag" hidden></div>' +
    '<div class="ask-attach-note"><span class="aan-name"></span><button type="button" class="aan-x" aria-label="Remove attachment">✕</button></div>' +
    '<textarea rows="1" placeholder="' + (opts.placeholder || "Ask anything…") + '"></textarea>' +
    '<div class="ask-controls">' +
      '<div class="focus-row">' +
        FOCUSES.map(function (f) {
          return '<button type="button" class="focus-chip' + (f.id === st.focus ? " is-on" : "") + '" data-focus="' + f.id + '">' + f.label + "</button>";
        }).join("") +
      "</div>" +
      '<div class="ask-bottom">' +
        '<div class="mode-seg" role="group" aria-label="Search mode">' +
          '<button type="button" data-mode="search">Search</button>' +
          '<button type="button" data-mode="pro">Pro</button>' +
          '<button type="button" data-mode="research">Research</button>' +
        "</div>" +
        '<div class="ask-actions">' +
          '<select class="model-mini" aria-label="Model"></select>' +
          '<button type="button" class="tool-btn btn-attach" aria-label="Attach a text file" title="Attach a .txt or .md file">📎</button>' +
          '<button type="button" class="tool-btn btn-mic" aria-label="Voice input" title="Voice input">🎤</button>' +
          '<button type="button" class="send-btn" aria-label="Send">↑</button>' +
        "</div>" +
      "</div>" +
    "</div>";

  var ta = $("textarea", el);
  var segBtns = $all(".mode-seg button", el);
  function syncSeg() {
    segBtns.forEach(function (b) { b.classList.toggle("is-on", b.dataset.mode === st.mode); });
  }
  syncSeg();
  segBtns.forEach(function (b) {
    b.addEventListener("click", function () { st.mode = b.dataset.mode; syncSeg(); ta.focus(); });
  });

  $all(".focus-chip", el).forEach(function (chip) {
    chip.addEventListener("click", function () {
      st.focus = chip.dataset.focus;
      $all(".focus-chip", el).forEach(function (c) { c.classList.toggle("is-on", c === chip); });
      ta.focus();
    });
  });

  var mini = $(".model-mini", el);
  fillModelSelect(mini);
  mini.value = settings.model;
  mini.addEventListener("change", function () {
    settings.model = mini.value;
    persistSettings();
    syncModelSelects();
  });

  ta.addEventListener("input", function () {
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 180) + "px";
  });
  ta.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitAsk(el);
    }
  });
  $(".send-btn", el).addEventListener("click", function () { submitAsk(el); });

  $(".aan-x", el).addEventListener("click", function () {
    st.attachment = null;
    syncAttachNote(el);
  });

  $(".btn-attach", el).addEventListener("click", function () {
    pendingAttachBox = el;
    $("#file-input").click();
  });

  var micBtn = $(".btn-mic", el);
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    micBtn.style.display = "none";
  } else {
    micBtn.addEventListener("click", function () { toggleVoice(el, micBtn); });
  }

  return st;
}

function syncAttachNote(el) {
  var st = boxStates.get(el);
  var note = $(".ask-attach-note", el);
  if (st && st.attachment) {
    $(".aan-name", el).textContent = "📎 " + st.attachment.name;
    note.classList.add("show");
  } else {
    note.classList.remove("show");
  }
}

function setBoxSpace(el, spaceId) {
  var st = boxStates.get(el);
  if (!st) return;
  st.spaceId = spaceId;
  var tag = $(".ask-space-tag", el);
  var space = spaceId ? getSpace(spaceId) : null;
  if (space) {
    tag.hidden = false;
    tag.style.cssText = "background:var(--accent-soft);color:var(--accent-dark);border-radius:8px;padding:6px 10px;font-size:12.5px;margin-bottom:8px;display:flex;align-items:center;gap:8px;";
    tag.innerHTML = "<span>▦ Asking in Space: <strong>" + escapeHtml(space.name) + "</strong></span>" +
      '<button type="button" style="margin-left:auto;background:none;border:0;color:inherit;font-size:14px;">✕</button>';
    $("button", tag).addEventListener("click", function () {
      if (el.id === "askbox-home") homeSpaceId = null;
      setBoxSpace(el, null);
    });
  } else {
    tag.hidden = true;
    tag.innerHTML = "";
  }
}

function fillModelSelect(sel) {
  sel.innerHTML = MODELS.map(function (m) {
    return '<option value="' + escapeHtml(m.id) + '">' + escapeHtml(m.label) + "</option>";
  }).join("");
}
function syncModelSelects() {
  $all(".model-mini").forEach(function (s) { s.value = settings.model; });
  var setModel = $("#set-model");
  if (setModel) setModel.value = settings.model;
}

var pendingAttachBox = null;
document.getElementById("file-input").addEventListener("change", function (e) {
  var file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!file || !pendingAttachBox) return;
  var box = pendingAttachBox;
  pendingAttachBox = null;
  var reader = new FileReader();
  reader.onload = function () {
    var text = String(reader.result || "").slice(0, ATTACH_CAP);
    var st = boxStates.get(box);
    if (st) {
      st.attachment = { name: file.name, text: text };
      syncAttachNote(box);
    }
  };
  reader.readAsText(file);
});

function toggleVoice(el, btn) {
  var st = boxStates.get(el);
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR || !st) return;
  if (st.recognition) {
    try { st.recognition.stop(); } catch (e) {}
    st.recognition = null;
    btn.classList.remove("is-live");
    return;
  }
  var rec = new SR();
  rec.lang = "en-US";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  st.recognition = rec;
  btn.classList.add("is-live");
  rec.onresult = function (ev) {
    var text = ev.results[0][0].transcript;
    var ta = $("textarea", el);
    ta.value = (ta.value ? ta.value + " " : "") + text;
    ta.dispatchEvent(new Event("input"));
    ta.focus();
  };
  rec.onend = function () {
    st.recognition = null;
    btn.classList.remove("is-live");
  };
  rec.onerror = rec.onend;
  try { rec.start(); } catch (e) { rec.onend(); }
}

/* ================= navigation ================= */

function showView(name) {
  currentView = name;
  $all(".view").forEach(function (v) { v.classList.remove("is-active"); });
  var sec = $("#view-" + name);
  if (sec) sec.classList.add("is-active");
  $all("[data-nav]").forEach(function (b) {
    b.classList.toggle("is-active", b.dataset.nav === name);
  });
  if (name === "library") renderLibrary();
  if (name === "spaces") renderSpaces();
  if (name === "discover") renderDiscover();
  window.scrollTo(0, 0);
}

function newThread() {
  currentThreadId = null;
  homeSpaceId = null;
  var homeBox = $("#askbox-home");
  setBoxSpace(homeBox, null);
  var ta = $("textarea", homeBox);
  ta.value = "";
  ta.dispatchEvent(new Event("input"));
  showView("home");
  setTimeout(function () { ta.focus(); }, 60);
}

$all("[data-nav]").forEach(function (b) {
  b.addEventListener("click", function () { showView(b.dataset.nav); });
});
$("#btn-new-thread").addEventListener("click", newThread);
$("#btn-new-mobile").addEventListener("click", newThread);
document.addEventListener("keydown", function (e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    newThread();
  }
});
$all(".hint-chip").forEach(function (chip) {
  chip.addEventListener("click", function () {
    var ta = $("textarea", $("#askbox-home"));
    ta.value = chip.dataset.q;
    ta.dispatchEvent(new Event("input"));
    submitAsk($("#askbox-home"));
  });
});

/* ================= discover ================= */

function renderDiscover() {
  var grid = $("#discover-grid");
  grid.innerHTML = DISCOVER.map(function (d, i) {
    return '<button type="button" class="discover-card" data-i="' + i + '">' +
      '<span class="dc-cat">' + escapeHtml(d.cat) + "</span>" +
      '<span class="dc-q">' + escapeHtml(d.q) + "</span>" +
      '<span class="dc-go">Ask this →</span></button>';
  }).join("");
  $all(".discover-card", grid).forEach(function (card) {
    card.addEventListener("click", function () {
      var d = DISCOVER[Number(card.dataset.i)];
      askQuestion(d.q, { focus: "web", mode: settings.defaultMode || "search", spaceId: null });
    });
  });
}

/* ================= library ================= */

function threadRowHtml(t) {
  var space = t.spaceId ? getSpace(t.spaceId) : null;
  var meta = timeLabel(t.updatedAt) + " · " + t.turns.filter(function (x) { return x.role === "user"; }).length + " question(s)" +
    (space ? " · ▦ " + escapeHtml(space.name) : "");
  return '<div class="thread-row" data-id="' + t.id + '">' +
    '<button type="button" class="thread-row-main">' +
      '<div class="thread-row-title">' + escapeHtml(t.title || "Untitled thread") + "</div>" +
      '<div class="thread-row-meta">' + meta + "</div>" +
    "</button>" +
    '<button type="button" class="icon-btn row-rename" aria-label="Rename">✎</button>' +
    '<button type="button" class="icon-btn row-delete" aria-label="Delete">🗑</button>' +
  "</div>";
}

function wireThreadRows(container) {
  $all(".thread-row", container).forEach(function (row) {
    var id = row.dataset.id;
    $(".thread-row-main", row).addEventListener("click", function () { openThread(id); });
    $(".row-rename", row).addEventListener("click", function () { renameThread(id); });
    $(".row-delete", row).addEventListener("click", function () { deleteThread(id); });
  });
}

function renderLibrary() {
  var q = ($("#library-search").value || "").toLowerCase();
  var list = threads.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });
  if (q) {
    list = list.filter(function (t) {
      if ((t.title || "").toLowerCase().indexOf(q) !== -1) return true;
      return t.turns.some(function (turn) { return (turn.content || "").toLowerCase().indexOf(q) !== -1; });
    });
  }
  var el = $("#library-list");
  el.innerHTML = list.length
    ? list.map(threadRowHtml).join("")
    : '<div class="list-empty">' + (q ? "No threads match your search." : "No threads yet — ask your first question from Home.") + "</div>";
  wireThreadRows(el);
  renderSidebarRecent();
}
$("#library-search").addEventListener("input", renderLibrary);

function renderSidebarRecent() {
  var wrap = $("#side-recent");
  if (!wrap) return;
  var list = threads.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; }).slice(0, 5);
  if (!list.length) { wrap.innerHTML = ""; return; }
  wrap.innerHTML = '<div class="side-recent-label">Recent</div>' + list.map(function (t) {
    return '<button type="button" class="side-recent-item" data-id="' + t.id + '">' + escapeHtml(t.title || "Untitled thread") + "</button>";
  }).join("");
  $all(".side-recent-item", wrap).forEach(function (b) {
    b.addEventListener("click", function () { openThread(b.dataset.id); });
  });
}

function renameThread(id) {
  var t = getThread(id);
  if (!t) return;
  var name = window.prompt("Rename thread:", t.title || "");
  if (name === null) return;
  name = name.trim();
  if (!name) return;
  t.title = name;
  persist();
  if (currentView === "library") renderLibrary();
  if (currentView === "spaces") renderSpaces();
  if (currentThreadId === id && currentView === "thread") renderThreadHead(t);
}
function deleteThread(id) {
  var t = getThread(id);
  if (!t) return;
  if (!window.confirm("Delete this thread?\n\n“" + (t.title || "Untitled thread") + "”")) return;
  threads = threads.filter(function (x) { return x.id !== id; });
  persist();
  if (currentThreadId === id) {
    currentThreadId = null;
    showView("library");
  } else {
    if (currentView === "library") renderLibrary();
    if (currentView === "spaces") renderSpaces();
  }
}

/* ================= spaces ================= */

function renderSpaces() {
  var detail = $("#space-detail");
  var listEl = $("#spaces-list");
  if (currentSpaceId && getSpace(currentSpaceId)) {
    var space = getSpace(currentSpaceId);
    listEl.style.display = "none";
    $("#btn-new-space").style.display = "none";
    detail.hidden = false;
    $("#space-detail-name").textContent = space.name;
    $("#space-detail-instructions").textContent = space.instructions || "(no instructions)";
    var st = threads.filter(function (t) { return t.spaceId === space.id; })
      .sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    var wrap = $("#space-threads");
    wrap.innerHTML = st.length ? st.map(threadRowHtml).join("") : '<div class="list-empty">No threads in this Space yet.</div>';
    wireThreadRows(wrap);
    return;
  }
  currentSpaceId = null;
  detail.hidden = true;
  listEl.style.display = "";
  $("#btn-new-space").style.display = "";
  if (!spaces.length) {
    listEl.innerHTML = '<div class="list-empty">No Spaces yet. Create one for a project or topic — its instructions shape every answer inside it.</div>';
    return;
  }
  listEl.innerHTML = spaces.map(function (s) {
    var count = threads.filter(function (t) { return t.spaceId === s.id; }).length;
    return '<button type="button" class="space-card" data-id="' + s.id + '">' +
      '<span class="space-card-name">▦ ' + escapeHtml(s.name) + "</span>" +
      '<span class="space-card-ins">' + escapeHtml(s.instructions || "") + "</span>" +
      '<span class="space-card-meta">' + count + " thread(s)</span></button>";
  }).join("");
  $all(".space-card", listEl).forEach(function (card) {
    card.addEventListener("click", function () {
      currentSpaceId = card.dataset.id;
      renderSpaces();
    });
  });
}

$("#btn-new-space").addEventListener("click", function () { openSpaceModal(null); });
$("#btn-space-back").addEventListener("click", function () { currentSpaceId = null; renderSpaces(); });
$("#btn-space-edit").addEventListener("click", function () { if (currentSpaceId) openSpaceModal(currentSpaceId); });
$("#btn-space-delete").addEventListener("click", function () {
  var space = currentSpaceId ? getSpace(currentSpaceId) : null;
  if (!space) return;
  if (!window.confirm("Delete the Space “" + space.name + "”? Its threads stay in your Library, just unfiled.")) return;
  threads.forEach(function (t) { if (t.spaceId === space.id) t.spaceId = null; });
  spaces = spaces.filter(function (s) { return s.id !== space.id; });
  currentSpaceId = null;
  persist();
  renderSpaces();
});
$("#btn-space-ask").addEventListener("click", function () {
  if (!currentSpaceId) return;
  homeSpaceId = currentSpaceId;
  currentThreadId = null;
  setBoxSpace($("#askbox-home"), homeSpaceId);
  showView("home");
  setTimeout(function () { $("textarea", $("#askbox-home")).focus(); }, 60);
});

function openSpaceModal(id) {
  editingSpaceId = id;
  var space = id ? getSpace(id) : null;
  $("#space-modal-title").textContent = space ? "Edit Space" : "New Space";
  $("#space-name").value = space ? space.name : "";
  $("#space-instructions").value = space ? space.instructions || "" : "";
  $("#space-modal").hidden = false;
  setTimeout(function () { $("#space-name").focus(); }, 50);
}
function closeSpaceModal() { $("#space-modal").hidden = true; editingSpaceId = null; }
$("#btn-space-close").addEventListener("click", closeSpaceModal);
$("#space-modal").addEventListener("click", function (e) { if (e.target === e.currentTarget) closeSpaceModal(); });
$("#btn-space-save").addEventListener("click", function () {
  var name = $("#space-name").value.trim();
  var instructions = $("#space-instructions").value.trim();
  if (!name) { window.alert("Give the Space a name first."); return; }
  if (editingSpaceId) {
    var space = getSpace(editingSpaceId);
    if (space) { space.name = name; space.instructions = instructions; }
  } else {
    spaces.unshift({ id: uid(), name: name, instructions: instructions, createdAt: Date.now() });
  }
  persist();
  closeSpaceModal();
  renderSpaces();
});

/* ================= thread view ================= */

function renderThreadHead(t) {
  $("#thread-title").textContent = t.title || "Untitled thread";
  var space = t.spaceId ? getSpace(t.spaceId) : null;
  var bits = [timeLabel(t.createdAt)];
  if (space) bits.push("▦ " + space.name);
  $("#thread-meta").textContent = bits.join(" · ");
}

function openThread(id) {
  var t = getThread(id);
  if (!t) return;
  currentThreadId = id;
  renderThreadHead(t);
  var wrap = $("#thread-messages");
  wrap.innerHTML = "";
  t.turns.forEach(function (turn, idx) {
    if (turn.role === "user") wrap.appendChild(userTurnEl(turn));
    else wrap.appendChild(assistantTurnEl(t, turn, idx));
  });
  showView("thread");
  scrollThreadToBottom();
}

$("#btn-thread-back").addEventListener("click", function () { showView("library"); });
$("#btn-thread-rename").addEventListener("click", function () { if (currentThreadId) renameThread(currentThreadId); });
$("#btn-thread-delete").addEventListener("click", function () { if (currentThreadId) deleteThread(currentThreadId); });

function userTurnEl(turn) {
  var div = document.createElement("div");
  div.className = "msg msg-user";
  var html = '<h2 class="msg-question">' + escapeHtml(turn.content) + "</h2>";
  if (turn.attachName) html += '<span class="msg-attach-tag">📎 ' + escapeHtml(turn.attachName) + "</span>";
  div.innerHTML = html;
  return div;
}

function sourcesHtml(sources) {
  if (!sources || !sources.length) return "";
  var cards = sources.map(function (s, i) {
    return '<a class="source-card" href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">' +
      '<span class="sc-top"><img src="' + escapeHtml(faviconUrl(s.url)) + '" alt="" loading="lazy">' +
      '<span class="sc-num">' + (i + 1) + '</span><span class="sc-domain">' + escapeHtml(domainOf(s.url)) + "</span></span>" +
      '<span class="sc-title">' + escapeHtml(sourceTitle(s)) + "</span></a>";
  }).join("");
  return '<div class="sources-block"><div class="sources-label">Sources</div><div class="sources-row">' + cards + "</div></div>";
}

function assistantTurnEl(thread, turn, idx) {
  var div = document.createElement("div");
  div.className = "msg msg-assistant";
  div.dataset.turnIdx = idx;
  var html = "";
  if (turn.focus !== "writing") html += sourcesHtml(turn.sources);
  html += '<div class="answer-body">' + renderAnswerHtml(turn.content, turn.sources) + "</div>";
  if (turn.error) html += '<div class="error-box">' + escapeHtml(turn.error) + "</div>";
  html += '<div class="answer-actions">' +
    '<button type="button" class="act-btn act-copy">⧉ Copy</button>' +
    '<button type="button" class="act-btn act-rewrite">↻ Rewrite</button>' +
    '<button type="button" class="act-btn act-share">↗ Share</button></div>';
  if (turn.related && turn.related.length) {
    html += '<div class="related-block"><div class="related-label">Related</div>' +
      turn.related.map(function (q) {
        return '<button type="button" class="related-q"><span>' + escapeHtml(q) + '</span><span class="rq-arrow">→</span></button>';
      }).join("") + "</div>";
  }
  div.innerHTML = html;
  wireAssistantActions(div, thread, turn, idx);
  return div;
}

function wireAssistantActions(div, thread, turn, idx) {
  var copyBtn = $(".act-copy", div);
  if (copyBtn) copyBtn.addEventListener("click", function () {
    copyText(turn.content);
    copyBtn.textContent = "✓ Copied";
    setTimeout(function () { copyBtn.textContent = "⧉ Copy"; }, 1600);
  });
  var shareBtn = $(".act-share", div);
  if (shareBtn) shareBtn.addEventListener("click", function () { shareAnswer(thread, turn); });
  var rewriteBtn = $(".act-rewrite", div);
  if (rewriteBtn) rewriteBtn.addEventListener("click", function () { rewriteTurn(thread, idx); });
  $all(".related-q", div).forEach(function (b) {
    b.addEventListener("click", function () {
      var q = $("span", b).textContent;
      askQuestion(q, { threadId: thread.id });
    });
  });
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(function () { fallbackCopy(text); });
  } else fallbackCopy(text);
}
function fallbackCopy(text) {
  var ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); } catch (e) {}
  ta.remove();
}

function shareAnswer(thread, turn) {
  var q = "";
  var ti = thread.turns.indexOf(turn);
  if (ti > 0 && thread.turns[ti - 1].role === "user") q = thread.turns[ti - 1].content;
  var text = (q ? q + "\n\n" : "") + turn.content;
  if (navigator.share) {
    navigator.share({ title: thread.title || "Askly", text: text }).catch(function () {});
  } else {
    copyText(text);
    window.alert("Answer copied — share it anywhere.");
  }
}

/* ================= asking & the answer engine ================= */

function resolveModel(st) {
  if (settings.model && settings.model !== "auto") return settings.model;
  if (st.focus === "writing") return "openai/gpt-4o-mini";
  return MODE_MODELS[st.mode] || MODE_MODELS.search;
}

function buildSystemPrompt(focus, space) {
  var today = new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  var p = "You are Askly, an AI answer engine. Today is " + today + ".\n" +
    "Answer the user's question directly and completely. Lead with the answer, not with preamble. " +
    "Use markdown: short paragraphs, headings and bullet lists where they help, bold for key terms. " +
    "Write in a clear, neutral, factual tone.";
  if (focus !== "writing") {
    p += "\nCite sources inline as numbered bracket markers like [1], [2] that match the sources you used, " +
      "placed right after the claims they support. Only cite sources you actually used.";
  }
  p += "\n" + (FOCUS_GUIDANCE[focus] || FOCUS_GUIDANCE.web);
  if (space && space.instructions) {
    p += "\nAdditional instructions for this Space (\"" + space.name + "\"): " + space.instructions;
  }
  return p;
}

function apiMessages(thread, prefs) {
  var space = thread.spaceId ? getSpace(thread.spaceId) : null;
  var msgs = [{ role: "system", content: buildSystemPrompt(prefs.focus, space) }];
  var prior = thread.turns.slice(0, -1).slice(-6); // turns before the new user turn
  prior.forEach(function (t) {
    var content = t.content || "";
    if (t.role === "user" && t.attachText) {
      content += "\n\n--- Attached file: " + (t.attachName || "file") + " ---\n" + t.attachText;
    }
    msgs.push({ role: t.role, content: content });
  });
  var last = thread.turns[thread.turns.length - 1];
  var lastContent = last.content || "";
  if (last.attachText) {
    lastContent += "\n\n--- Attached file: " + (last.attachName || "file") + " ---\n" + last.attachText;
  }
  msgs.push({ role: "user", content: lastContent });
  return msgs;
}

function submitAsk(boxEl) {
  var st = boxStates.get(boxEl);
  if (!st || generating) return;
  var ta = $("textarea", boxEl);
  var q = ta.value.trim();
  if (!q) return;
  var attachment = st.attachment;
  ta.value = "";
  ta.dispatchEvent(new Event("input"));
  st.attachment = null;
  syncAttachNote(boxEl);

  if (boxEl.id === "askbox-thread" && currentThreadId) {
    askQuestion(q, { threadId: currentThreadId, focus: st.focus, mode: st.mode, attachment: attachment });
  } else {
    askQuestion(q, { focus: st.focus, mode: st.mode, spaceId: st.spaceId || homeSpaceId, attachment: attachment });
  }
}

function askQuestion(question, opts) {
  opts = opts || {};
  if (generating) return;
  var thread;
  if (opts.threadId) {
    thread = getThread(opts.threadId);
    if (!thread) return;
  } else {
    thread = {
      id: uid(),
      title: question.length > 64 ? question.slice(0, 64) + "…" : question,
      spaceId: opts.spaceId || null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      turns: []
    };
    threads.unshift(thread);
    currentThreadId = thread.id;
  }
  var userTurn = {
    role: "user",
    content: question,
    attachName: opts.attachment ? opts.attachment.name : null,
    attachText: opts.attachment ? opts.attachment.text : null
  };
  thread.turns.push(userTurn);
  thread.updatedAt = Date.now();
  persist();

  openThread(thread.id);
  var wrap = $("#thread-messages");
  // openThread re-rendered existing turns; the new user turn is the last one.
  // If it wasn't rendered (fresh thread), append both elements via generate.
  if (!wrap.lastElementChild || wrap.children.length < thread.turns.length) {
    wrap.appendChild(userTurnEl(userTurn));
  }
  scrollThreadToBottom();

  generateAssistant(thread, {
    focus: opts.focus || "web",
    mode: opts.mode || settings.defaultMode || "search"
  });
}

function rewriteTurn(thread, idx) {
  if (generating) return;
  var old = thread.turns[idx];
  if (!old || old.role !== "assistant") return;
  var prefs = { focus: old.focus || "web", mode: old.mode || "search" };
  thread.turns = thread.turns.slice(0, idx); // keep everything before the answer (incl. its question)
  persist();
  openThread(thread.id);
  generateAssistant(thread, prefs);
}

function friendlyError(status, apiMsg) {
  var base = "OpenRouter returned " + status + (apiMsg ? ": " + apiMsg : ".");
  if (status === 401) base += "\nThat usually means the API key is missing or incorrect — open Settings and check your OpenRouter key.";
  else if (status === 402) base += "\nThat means the account is out of credits — add a little credit at openrouter.ai, then try again.";
  else if (status === 429) base += "\nRate limit hit — wait a few seconds and try again.";
  return base;
}

async function generateAssistant(thread, prefs) {
  generating = true;
  var model = resolveModel({ focus: prefs.focus, mode: prefs.mode });
  var messages = apiMessages(thread, prefs); // build BEFORE the assistant placeholder is pushed
  var turn = {
    role: "assistant", content: "", sources: [], related: [],
    focus: prefs.focus, mode: prefs.mode, model: model, error: null
  };
  thread.turns.push(turn);

  var wrap = $("#thread-messages");
  var live = document.createElement("div");
  live.className = "msg msg-assistant";
  live.innerHTML =
    '<div class="live-sources"></div>' +
    '<div class="status-line"><span class="status-dot"></span><span class="status-text">' + STATUS_LINES[0] + "</span></div>" +
    '<div class="answer-body"></div>';
  wrap.appendChild(live);
  var sourcesEl = $(".live-sources", live);
  var statusEl = $(".status-line", live);
  var statusText = $(".status-text", live);
  var bodyEl = $(".answer-body", live);
  scrollThreadToBottom();

  var statusIdx = 0;
  var statusTimer = setInterval(function () {
    statusIdx = (statusIdx + 1) % STATUS_LINES.length;
    statusText.textContent = STATUS_LINES[statusIdx];
  }, 1600);

  function finish() {
    clearInterval(statusTimer);
    generating = false;
    thread.updatedAt = Date.now();
    persist();
    var finalEl = assistantTurnEl(thread, turn, thread.turns.indexOf(turn));
    live.replaceWith(finalEl);
    scrollThreadToBottom();
  }

  if (!settings.key) {
    turn.error = "No OpenRouter API key is set yet. Tap Settings (bottom of the sidebar, or the gear in Settings on mobile via the Home banner), paste a key from openrouter.ai/keys, and ask again — your question is saved in this thread.";
    finish();
    return;
  }

  var sources = [];
  var sourceByUrl = {};
  function addSource(url, title) {
    if (!url || typeof url !== "string") return;
    if (sourceByUrl[url]) {
      if (title && !sourceByUrl[url].title) sourceByUrl[url].title = title;
      return;
    }
    var s = { url: url, title: title || "" };
    sourceByUrl[url] = s;
    sources.push(s);
    turn.sources = sources;
    if (prefs.focus !== "writing") sourcesEl.innerHTML = sourcesHtml(sources);
  }
  function collectFrom(obj) {
    if (!obj) return;
    if (Array.isArray(obj.citations)) obj.citations.forEach(function (u) { addSource(u, ""); });
    var ann = obj.annotations;
    if (Array.isArray(ann)) {
      ann.forEach(function (a) {
        if (a && a.type === "url_citation" && a.url_citation) {
          addSource(a.url_citation.url, a.url_citation.title || "");
        }
      });
    }
  }

  var rawText = "";
  var gotToken = false;
  var renderQueued = false;
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(function () {
      renderQueued = false;
      bodyEl.innerHTML = renderAnswerHtml(rawText, sources);
      scrollThreadToBottom();
    }, 90);
  }

  try {
    var body = {
      model: model,
      messages: messages,
      stream: true
    };
    if (model.indexOf("perplexity/") === 0) {
      body.return_related_questions = true;
      var filter = DOMAIN_FILTERS[prefs.focus];
      if (filter) body.search_domain_filter = filter;
      if (prefs.focus === "finance") body.search_recency_filter = "week";
    }

    var res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + settings.key,
        "Content-Type": "application/json",
        "HTTP-Referer": location.origin,
        "X-Title": "Askly"
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      var errMsg = "";
      try {
        var errJson = await res.json();
        errMsg = (errJson && errJson.error && errJson.error.message) || "";
      } catch (e) { /* non-JSON error body */ }
      turn.error = friendlyError(res.status, errMsg);
      finish();
      return;
    }

    var reader = res.body.getReader();
    var decoder = new TextDecoder();
    var buffer = "";
    var relatedFromStream = null;

    function handleChunk(chunk) {
      collectFrom(chunk);
      if (chunk.related_questions) relatedFromStream = chunk.related_questions;
      var choice = chunk.choices && chunk.choices[0];
      if (!choice) return;
      var delta = choice.delta || choice.message || {};
      collectFrom(delta);
      collectFrom(choice.message);
      if (typeof delta.content === "string" && delta.content) {
        if (!gotToken) {
          gotToken = true;
          clearInterval(statusTimer);
          statusEl.remove();
        }
        rawText += delta.content;
        turn.content = rawText;
        queueRender();
      }
    }

    for (;;) {
      var read = await reader.read();
      if (read.done) break;
      buffer += decoder.decode(read.value, { stream: true });
      var lines = buffer.split("\n");
      buffer = lines.pop();
      for (var li = 0; li < lines.length; li++) {
        var line = lines[li].trim();
        if (line.indexOf("data:") !== 0) continue;
        var data = line.slice(5).trim();
        if (data === "[DONE]" || !data) continue;
        try { handleChunk(JSON.parse(data)); } catch (e) { /* partial line — ignore */ }
      }
    }
    if (buffer && buffer.trim().indexOf("data:") === 0) {
      var tail = buffer.trim().slice(5).trim();
      if (tail && tail !== "[DONE]") { try { handleChunk(JSON.parse(tail)); } catch (e) {} }
    }

    bodyEl.innerHTML = renderAnswerHtml(rawText, sources);

    // Related questions: stream-provided first, one fallback call otherwise.
    var related = normalizeRelated(relatedFromStream);
    if (!related.length && rawText) {
      related = await fetchRelatedFallback(thread, turn);
    }
    turn.related = related;
  } catch (err) {
    turn.error = "Couldn't reach OpenRouter (" + (err && err.message ? err.message : "network error") + "). Check your connection and try again.";
  }
  finish();
}

function normalizeRelated(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (r) {
    var q = "";
    if (typeof r === "string") q = r;
    else if (r && typeof r.question === "string") q = r.question;
    q = q.trim();
    if (q && out.indexOf(q) === -1) out.push(q);
  });
  return out.slice(0, 5);
}

async function fetchRelatedFallback(thread, turn) {
  try {
    var ti = thread.turns.indexOf(turn);
    var question = ti > 0 ? thread.turns[ti - 1].content : thread.title;
    var res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + settings.key,
        "Content-Type": "application/json",
        "HTTP-Referer": location.origin,
        "X-Title": "Askly"
      },
      body: JSON.stringify({
        model: "openai/gpt-4o-mini",
        messages: [{
          role: "user",
          content: "A user asked: \"" + question + "\"\n\nSuggest exactly 3 short, specific follow-up questions they might ask next. One question per line. No numbering, no bullets, no extra text."
        }],
        stream: false
      })
    });
    if (!res.ok) return [];
    var json = await res.json();
    var content = json && json.choices && json.choices[0] && json.choices[0].message
      ? json.choices[0].message.content || "" : "";
    return content.split("\n")
      .map(function (l) { return l.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim(); })
      .filter(function (l) { return l.length > 3 && l.indexOf("?") !== -1; })
      .slice(0, 3);
  } catch (e) {
    return [];
  }
}

/* ================= settings ================= */

function updateSetupBanner() {
  $("#setup-banner").hidden = !!settings.key;
}

function openSettings() {
  $("#set-key").value = settings.key || "";
  var sel = $("#set-model");
  fillModelSelect(sel);
  sel.value = settings.model || "auto";
  $("#set-mode").value = settings.defaultMode || "search";
  $("#settings-modal").hidden = false;
}
function closeSettings() { $("#settings-modal").hidden = true; }

$("#btn-settings-side").addEventListener("click", openSettings);
$("#btn-banner-settings").addEventListener("click", openSettings);
$("#btn-settings-close").addEventListener("click", closeSettings);
$("#settings-modal").addEventListener("click", function (e) { if (e.target === e.currentTarget) closeSettings(); });
$("#btn-settings-save").addEventListener("click", function () {
  settings.key = $("#set-key").value.trim();
  settings.model = $("#set-model").value;
  settings.defaultMode = $("#set-mode").value;
  persistSettings();
  syncModelSelects();
  updateSetupBanner();
  closeSettings();
});
$("#btn-clear-data").addEventListener("click", function () {
  if (!window.confirm("Erase ALL threads and spaces stored in this browser? Your API key stays saved.")) return;
  threads = [];
  spaces = [];
  currentThreadId = null;
  currentSpaceId = null;
  try {
    localStorage.removeItem(LS_THREADS);
    localStorage.removeItem(LS_SPACES);
  } catch (e) {}
  persist();
  closeSettings();
  showView("home");
});

/* ================= init ================= */

buildAskBox($("#askbox-home"), { placeholder: "Ask anything…" });
buildAskBox($("#askbox-thread"), { placeholder: "Ask a follow-up…" });
renderDiscover();
renderSidebarRecent();
updateSetupBanner();

if ("serviceWorker" in navigator &&
    (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("sw.js").catch(function () { /* offline shell is a bonus, not a requirement */ });
  });
}
