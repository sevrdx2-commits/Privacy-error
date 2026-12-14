(() => {
  "use strict";

  const defaultInstance = "https://invidious.nerdvpn.de";
  const instanceKey = "privacy-error-invidious-instance";
  const content = document.getElementById("content");
  const status = document.getElementById("status");
  const form = document.getElementById("search-form");
  const queryInput = document.getElementById("search-query");
  const instanceForm = document.getElementById("instance-form");
  const instanceInput = document.getElementById("instance-url");
  const settingsPanel = document.getElementById("settings-panel");
  const settingsToggle = document.getElementById("settings-toggle");

  function getStoredInstance() {
    try {
      return localStorage.getItem(instanceKey) || defaultInstance;
    } catch {
      return defaultInstance;
    }
  }

  function setStatus(message, kind = "") {
    status.className = kind;
    status.textContent = message;
  }

  function instanceBase() {
    return getStoredInstance().replace(/\/+$/, "");
  }

  function apiUrl(path) {
    return `${instanceBase()}${path}`;
  }

  async function api(path) {
    const response = await fetch(apiUrl(path), {
      headers: { Accept: "application/json" },
      mode: "cors"
    });

    if (!response.ok) {
      let reason = `The Invidious server returned ${response.status}.`;
      try {
        const result = await response.json();
        if (result.error) reason = String(result.error);
      } catch {
        // Keep the HTTP status message when the server response isn't JSON.
      }
      throw new Error(reason);
    }

    return response.json();
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function count(value) {
    const number = Number(value);
    return Number.isFinite(number) ? new Intl.NumberFormat().format(number) : "";
  }

  function duration(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return "";
    const hours = Math.floor(value / 3600);
    const minutes = Math.floor((value % 3600) / 60);
    const secs = Math.floor(value % 60).toString().padStart(2, "0");
    return hours
      ? `${hours}:${minutes.toString().padStart(2, "0")}:${secs}`
      : `${minutes}:${secs}`;
  }

  function imageProxy(source) {
    if (!source) return "";
    try {
      const parsed = new URL(source, instanceBase());
      if (parsed.origin === new URL(instanceBase()).origin) {
        return apiUrl(`${parsed.pathname}${parsed.search}`);
      }
      return apiUrl(`/ggpht${parsed.pathname}${parsed.search}`);
    } catch {
      return "";
    }
  }

  function videoThumb(item) {
    const id = item.videoId || item.id;
    return id ? apiUrl(`/vi/${encodeURIComponent(id)}/mqdefault.jpg`) : "";
  }

  function card(item) {
    const type = item.type || "video";
    const id = type === "video" ? item.videoId : type === "channel" ? item.authorId : item.playlistId;
    const title = type === "channel" ? item.author : item.title;
    const href = type === "channel"
      ? `#/channel/${encodeURIComponent(id || "")}`
      : type === "playlist"
        ? `#/playlist?list=${encodeURIComponent(id || "")}`
        : `#/watch?v=${encodeURIComponent(id || "")}`;
    const thumbnail = type === "channel"
      ? imageProxy(item.authorThumbnails?.at(-1)?.url)
      : type === "playlist"
        ? imageProxy(item.playlistThumbnail)
        : videoThumb(item);
    const avatar = type === "channel"
      ? imageProxy(item.authorThumbnails?.at(-1)?.url)
      : imageProxy(item.authorThumbnails?.[2]?.url);
    const subtitle = type === "channel"
      ? `${count(item.subCount)} subscribers`
      : type === "playlist"
        ? `${count(item.videoCount)} videos`
        : `${count(item.viewCount)} views${item.publishedText ? ` · ${escapeHtml(item.publishedText)}` : ""}`;
    const length = type === "video" ? duration(item.lengthSeconds) : "";

    return `<article class="video-card">
      <a class="thumb-wrap" href="${href}" tabindex="-1" aria-label="${escapeHtml(title)}">
        ${thumbnail ? `<img loading="lazy" src="${escapeHtml(thumbnail)}" alt="">` : ""}
        ${length ? `<span class="duration">${length}</span>` : ""}
      </a>
      <div class="card-info">
        ${avatar ? `<a class="card-avatar" href="${type === "channel" ? href : `#/channel/${encodeURIComponent(item.authorId || "")}`}" tabindex="-1"><img loading="lazy" src="${escapeHtml(avatar)}" alt=""></a>` : ""}
        <div class="card-text">
          <a class="card-title" href="${href}">${escapeHtml(title)}</a>
          ${type !== "channel" ? `<a class="card-channel" href="#/channel/${encodeURIComponent(item.authorId || "")}">${escapeHtml(item.author || "")}</a>` : ""}
          <p class="card-meta">${subtitle}</p>
        </div>
      </div>
    </article>`;
  }

  function renderCards(items, heading = "") {
    if (!Array.isArray(items) || items.length === 0) {
      content.innerHTML = `<p class="empty">No results found.</p>`;
      return;
    }
    content.innerHTML = `${heading ? `<h1 class="page-title">${escapeHtml(heading)}</h1>` : ""}
      <div class="video-grid">${items.map(card).join("")}</div>`;
  }

  function route() {
    const raw = location.hash.slice(1) || "/";
    const question = raw.indexOf("?");
    const pathname = question < 0 ? raw : raw.slice(0, question);
    const params = new URLSearchParams(question < 0 ? "" : raw.slice(question + 1));
    return { pathname, params };
  }

  async function loadPage() {
    const current = route();
    content.innerHTML = "";
    setStatus("Loading…", "loading");

    try {
      if (current.pathname === "/search") {
        const query = current.params.get("q") || "";
        queryInput.value = query;
        if (!query.trim()) {
          location.hash = "/";
          return;
        }
        const params = new URLSearchParams({ q: query });
        for (const key of ["type", "features", "region", "sort_by", "page"]) {
          const value = current.params.get(key);
          if (value) params.set(key, value);
        }
        const results = await api(`/api/v1/search?${params}`);
        renderCards(results, `Results for “${query}”`);
        document.title = `Search: ${query} · Invidious`;
      } else if (current.pathname === "/watch") {
        const id = current.params.get("v");
        if (!id) throw new Error("A video ID is required.");
        const video = await api(`/api/v1/videos/${encodeURIComponent(id)}`);
        renderWatch(video);
        document.title = `${video.title || "Video"} · Invidious`;
      } else if (current.pathname.startsWith("/channel/")) {
        const channelId = decodeURIComponent(current.pathname.slice("/channel/".length));
        const channel = await api(`/api/v1/channels/${encodeURIComponent(channelId)}`);
        renderChannel(channel);
        document.title = `${channel.author || "Channel"} · Invidious`;
      } else if (current.pathname === "/playlist") {
        const list = current.params.get("list");
        if (!list) throw new Error("A playlist ID is required.");
        const playlist = await api(`/api/v1/playlists/${encodeURIComponent(list)}`);
        renderCards(playlist.videos, playlist.title || "Playlist");
        document.title = `${playlist.title || "Playlist"} · Invidious`;
      } else {
        const trending = current.pathname === "/trending";
        const popular = current.pathname === "/popular";
        const label = trending ? "Trending" : popular ? "Popular" : "Videos";
        const feed = trending
          ? await api("/api/v1/trending?region=US")
          : popular
            ? await api("/api/v1/popular")
            : await api("/api/v1/trending?region=US");
        renderCards(feed, label);
        document.title = `${label} · Invidious`;
      }
      setStatus("");
    } catch (error) {
      setStatus(`${error.message} Check the instance URL and its availability, then try again.`, "error");
      document.title = "Invidious";
    }
  }

  function renderWatch(video) {
    const id = video.videoId;
    if (!id) throw new Error("The video response did not contain a video ID.");
    const videoUrl = `${instanceBase()}/embed/${encodeURIComponent(id)}`;
    const viewCount = count(video.viewCount);
    const description = video.description || "";
    content.innerHTML = `<article class="watch-layout">
      <iframe class="player" src="${escapeHtml(videoUrl)}" title="${escapeHtml(video.title)}"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerpolicy="no-referrer" allowfullscreen></iframe>
      <h1 class="watch-title">${escapeHtml(video.title)}</h1>
      <p class="watch-meta">${escapeHtml(video.author || "")} · ${viewCount} views${video.publishedText ? ` · ${escapeHtml(video.publishedText)}` : ""}</p>
      <div class="watch-description">${escapeHtml(description)}</div>
      ${video.authorId ? `<p><a href="#/channel/${encodeURIComponent(video.authorId)}">More from ${escapeHtml(video.author || "this channel")}</a></p>` : ""}
    </article>`;
  }

  function renderChannel(channel) {
    const avatar = imageProxy(channel.authorThumbnails?.at(-1)?.url);
    const videos = Array.isArray(channel.latestVideos) ? channel.latestVideos : [];
    content.innerHTML = `<header class="channel-header">
      ${avatar ? `<img src="${escapeHtml(avatar)}" alt="">` : ""}
      <div><h1 class="page-title">${escapeHtml(channel.author || "Channel")}</h1>
      <p class="card-meta">${count(channel.subCount)} subscribers</p></div>
    </header>
    ${channel.description ? `<p class="channel-description">${escapeHtml(channel.description)}</p>` : ""}
    <div class="video-grid">${videos.map(card).join("")}</div>`;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = queryInput.value.trim();
    if (query) location.hash = `/search?q=${encodeURIComponent(query)}`;
  });

  settingsToggle.addEventListener("click", () => {
    const opening = settingsPanel.hidden;
    settingsPanel.hidden = !opening;
    settingsToggle.setAttribute("aria-expanded", String(opening));
    instanceInput.value = getStoredInstance();
  });

  instanceForm.addEventListener("submit", (event) => {
    event.preventDefault();
    let url;
    try {
      url = new URL(instanceInput.value.trim());
    } catch {
      setStatus("Enter a valid HTTPS instance URL.", "error");
      return;
    }
    if (url.protocol !== "https:" || url.username || url.password) {
      setStatus("Use an HTTPS instance URL without embedded credentials.", "error");
      return;
    }
    try {
      localStorage.setItem(instanceKey, url.origin + url.pathname.replace(/\/+$/, ""));
    } catch {
      setStatus("Your browser blocked local storage; the instance URL could not be saved.", "error");
      return;
    }
    settingsPanel.hidden = true;
    settingsToggle.setAttribute("aria-expanded", "false");
    loadPage();
  });

  window.addEventListener("hashchange", loadPage);
  loadPage();
})();
