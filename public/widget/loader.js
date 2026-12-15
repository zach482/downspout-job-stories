/* Downspout Services embeddable widgets.
   Drop a container into Webflow, then load this script once:
   <div id="ds-job-map" data-town="warwick"></div>
   <div id="ds-featured-projects" data-service="house-wash" data-limit="6"></div>
   <div id="ds-neighborhood-widget"></div>
   <div id="ds-job-carousel" data-service="gutter-cleaning" data-limit="8"></div>
   <div id="ds-town-feed" data-town="warwick" data-service="window-cleaning" data-limit="4"></div>
   <div id="ds-seo-jobs"></div>
   <script src="https://jobs.downspoutservices.com/widget/loader.js" async></script>
*/
(function () {
  var script = document.currentScript;
  if (!script) {
    var found = document.querySelectorAll('script[src*="/widget/loader.js"]');
    script = found[found.length - 1];
  }
  var origin = script ? new URL(script.src, window.location.href).origin : window.location.origin;

  var CSS = `
    :host {
      --ds-teal: #093e52;
      --ds-teal-deep: #0d526b;
      --ds-cyan: #00b2e2;
      --ds-navy: #093e52;
      --ds-coast: #17314c;
      --ds-ink: #093e52;
      --ds-slate: #4a453e;
      --ds-paper: #f7f6ef;
      --ds-mist: #f8fafb;
      --ds-line: #e3ddd2;
      --ds-foam: #e7f6fc;
      --ds-radius: 0.5rem;
      --ds-radius-card: 1.5rem;
      display: block;
      color: var(--ds-ink);
      font-family: "Outfit Variable", ui-sans-serif, system-ui, sans-serif;
      line-height: 1.5;
      background: transparent;
    }
    * { box-sizing: border-box; }
    button, input { font: inherit; color: inherit; }
    a { color: #007b9e; }
    .bar, .filters { display: flex; gap: 0.4rem; flex-wrap: wrap; margin: 0 0 0.7rem; }
    .chip { display: inline-flex; align-items: center; gap: 0.35rem; border: 1px solid var(--ds-line); background: #fff; border-radius: 999px; padding: 0.32rem 0.7rem; cursor: pointer; color: var(--ds-teal); font-weight: 600; font-size: 13px; }
    .chip.on { background: var(--ds-cyan); color: var(--ds-teal); border-color: var(--ds-cyan); }
    .ico { width: 16px; height: 16px; display: inline-block; vertical-align: -3px; }
    .chip .ico, .avatar .ico { width: 16px; height: 16px; display: block; }
    .compare { position: relative; height: 260px; background: var(--ds-coast); overflow: hidden; }
    .compare img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .compare .badge.after { left: auto; right: 0.7rem; }
    .compare .handle { position: absolute; top: 0; bottom: 0; width: 3px; margin-left: -1px; background: #fff; pointer-events: none; }
    .compare input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: ew-resize; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; background: var(--ds-coast); }
    .pair figure { margin: 0; position: relative; }
    .pair img { width: 100%; height: 220px; object-fit: cover; display: block; }
    .pair .badge { top: 0.45rem; left: 0.45rem; }
    .map { height: 560px; border-radius: var(--ds-radius-card); overflow: hidden; background: var(--ds-stone, #e7e2d8); border: 1px solid var(--ds-line); }
    .layout { display: grid; grid-template-columns: 1fr; position: relative; }
    .drawer { position: absolute; top: 0; right: 0; height: 100%; width: min(420px, 100%); background: var(--ds-paper); border-left: 1px solid var(--ds-line); box-shadow: -18px 0 44px -28px rgba(9,62,82,0.55); overflow: auto; z-index: 2000; }
    .drawer header, .drawer .pad { padding: 0.9rem 1rem 1.2rem; }
    .drawer h3 { font-family: inherit; font-weight: 500; font-size: 1.65rem; margin: 0.35rem 0; letter-spacing: -0.035em; }
    .muted { color: var(--ds-slate); font-size: 0.92rem; }
    .stage { position: relative; background: var(--ds-coast); }
    .stage img { width: 100%; height: 240px; object-fit: cover; display: block; }
    .badge { position: absolute; left: 0.7rem; top: 0.7rem; background: var(--ds-cyan); color: var(--ds-teal); border-radius: 999px; padding: 0.15rem 0.55rem; font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
    .thumbs { display: flex; gap: 0.4rem; overflow: auto; padding: 0.6rem 1rem 0; }
    .thumbs button { border: 2px solid transparent; padding: 0; border-radius: 8px; background: none; cursor: pointer; }
    .thumbs img { width: 72px; height: 54px; object-fit: cover; display: block; border-radius: 6px; }
    .stars { color: var(--ds-teal); letter-spacing: 0.08em; }
    .cta { display: flex; justify-content: center; margin-top: 0.9rem; background: var(--ds-teal); color: #fff; text-decoration: none; font-weight: 600; letter-spacing: -0.01em; border-radius: 999px; min-height: 2.75rem; align-items: center; padding: 0.8rem 1.4rem; }
    .cta:hover { background: var(--ds-teal-deep); }
    .contact { display: grid; gap: 0.5rem; margin-top: 0.9rem; }
    .contact .cta { margin-top: 0; }
    .phone-desk { display: none; margin: 0; font-weight: 600; }
    .phone-desk a { color: var(--ds-teal); text-decoration: none; }
    .reach { display: none; gap: 0.45rem; }
    .reach a { display: flex; align-items: center; justify-content: center; min-height: 2.75rem; border-radius: 999px; border: 1px solid var(--ds-line); background: #fff; color: var(--ds-teal); font-weight: 600; text-decoration: none; }
    @media (max-width: 720px) {
      .reach { display: grid; grid-template-columns: 1fr 1fr; }
    }
    @media (min-width: 721px) {
      .phone-desk { display: block; }
    }
    .stars .dim { color: var(--ds-line); }
    .feed { display: grid; gap: 0.8rem; }
    .post { background: var(--ds-paper); border: 1px solid var(--ds-line); border-radius: var(--ds-radius-card); overflow: hidden; }
    .post header { display: flex; gap: 0.7rem; align-items: center; padding: 0.75rem 0.9rem 0.4rem; }
    .avatar { width: 38px; height: 38px; border-radius: 50%; background: var(--ds-teal); color: var(--ds-cyan); display: grid; place-items: center; flex: none; }
    .avatar .ico { width: 18px; height: 18px; }
    .post h3 { margin: 0; font-size: 1rem; }
    .post img.cover { width: 100%; height: 210px; object-fit: cover; display: block; }
    .post .pad { padding: 0.7rem 0.9rem 0.9rem; }
    .drawer-top { display: flex; justify-content: flex-end; padding: 0.55rem 0.7rem; position: sticky; top: 0; background: var(--ds-paper); z-index: 3; border-bottom: 1px solid var(--ds-line); }
    .close { border: 1px solid var(--ds-line); background: #fff; color: var(--ds-teal); border-radius: var(--ds-radius); padding: 0.35rem 0.75rem; cursor: pointer; font-weight: 600; }
    .review { background: #fff; border: 1px solid var(--ds-line); border-radius: var(--ds-radius-card); padding: 0.85rem 1rem; margin-top: 0.8rem; }
    .empty, .error { padding: 1rem; background: #fff; border: 1px solid var(--ds-line); border-radius: var(--ds-radius-card); }
    .search { display: flex; gap: 0.5rem; background: var(--ds-paper); color: var(--ds-ink); border: 1px solid var(--ds-line); border-radius: var(--ds-radius-card); padding: 0.9rem; align-items: center; }
    .search input { flex: 1; border: 1px solid var(--ds-line); border-radius: var(--ds-radius); padding: 0.65rem 0.8rem; min-width: 0; background: #fff; }
    .search button, .panel button.primary { background: var(--ds-teal); color: #fff; border: 0; border-radius: 999px; padding: 0.65rem 0.9rem; font-weight: 600; cursor: pointer; }
    .panel { position: fixed; inset: 0; z-index: 2147483000; display: none; }
    .panel.open { display: block; }
    .panel .shade { position: absolute; inset: 0; background: rgba(2, 40, 51, 0.45); }
    .panel .sheet { position: absolute; top: 0; right: 0; height: 100%; width: min(440px, 100%); background: var(--ds-paper); overflow: auto; padding: 1rem; }
    .card { display: grid; grid-template-columns: 112px 1fr; gap: 0.7rem; background: #fff; border-radius: var(--ds-radius-card); overflow: hidden; text-decoration: none; color: inherit; margin: 0.6rem 0; border: 1px solid var(--ds-line); }
    .card img { width: 112px; height: 100%; object-fit: cover; min-height: 88px; }
    .card div { padding: 0.55rem 0.7rem 0.65rem 0; }
    .card strong { display: block; }
    .row { display: flex; gap: 0.8rem; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 0.4rem; }
    .tile { flex: 0 0 260px; scroll-snap-align: start; background: transparent; border-radius: 0; overflow: hidden; text-decoration: none; color: inherit; border: 0; }
    .tile img { width: 100%; height: 160px; object-fit: cover; display: block; border-radius: var(--ds-radius-card); }
    .tile div { padding: 0.75rem 0.85rem 0.9rem; }
    .seo { display: grid; gap: 0.7rem; }
    .seo a { display: block; background: transparent; border: 0; border-top: 1px solid var(--ds-ink); border-radius: 0; padding: 0.85rem 0; text-decoration: none; color: inherit; }
    .seo h3 { margin: 0.15rem 0; font-family: inherit; font-weight: 500; letter-spacing: -0.03em; font-size: 1.25rem; }
    .pin { background: transparent; border: 0; }
    .pin span { display: block; width: 18px; height: 18px; border-radius: 50% 50% 50% 0; background: var(--ds-cyan); border: 2px solid var(--ds-teal); transform: rotate(-45deg); box-shadow: 0 4px 10px rgba(9,62,82,.3); }
    .job-pin { background: transparent; border: 0; }
    .job-pin span { display: block; width: 12px; height: 12px; border-radius: 50%; background: rgba(9, 62, 82, 0.55); box-shadow: 0 0 0 4px rgba(9, 62, 82, 0.16); }
    .job-heat { background: transparent; border: 0; }
    .job-heat strong { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: rgba(9, 62, 82, 0.72); color: #fff; font-size: 12px; font-weight: 600; }
    .cluster { background: transparent; border: 0; }
    .cluster strong { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; background: var(--ds-teal); color: #fff; font-size: 14px; }
    .count { margin: 0 0 0.5rem; font-weight: 600; color: var(--ds-teal); }
    .near { margin: 0 0 0.75rem; }
    .near-title { margin: 0 0 0.35rem; font-weight: 600; color: var(--ds-teal); font-size: 1.05rem; }
    .near-row { display: flex; gap: 0.4rem; flex-wrap: wrap; }
    .near-row input { flex: 1 1 12rem; min-width: 0; font: inherit; font-size: 16px; padding: 0.55rem 0.7rem; border: 1px solid var(--ds-line); border-radius: 0.5rem; background: #fff; }
    .near-row button { font: inherit; font-size: 16px; padding: 0.55rem 0.8rem; border-radius: 0.5rem; border: 0; background: var(--ds-teal); color: #fff; cursor: pointer; }
    .near-row button.clear { background: #fff; color: var(--ds-teal); border: 1px solid var(--ds-line); }
    .suggest { list-style: none; margin: 0.35rem 0 0; padding: 0; background: #fff; border: 1px solid var(--ds-line); border-radius: 0.5rem; max-height: 14rem; overflow: auto; }
    .suggest button { display: block; width: 100%; text-align: left; background: #fff; border: 0; border-bottom: 1px solid var(--ds-line); padding: 0.6rem 0.7rem; font: inherit; font-size: 16px; cursor: pointer; }
    .near-count { margin: 0.45rem 0 0; font-weight: 600; }
    .you-pin { background: transparent; border: 0; }
    .you-pin span { display: inline-block; background: #093e52; color: #fff; font-size: 12px; font-weight: 700; line-height: 1; padding: 0.28rem 0.45rem; border-radius: 999px; }
    .leaflet-popup-content img { width: 220px; max-width: 100%; height: auto; display: block; border-radius: 0.4rem; }
    .leaflet-popup-content a { color: #00b2e2; }
  `;

  function api(path) {
    return fetch(origin + path, { credentials: "omit" }).then(function (response) {
      if (!response.ok) throw new Error("Request failed");
      return response.json();
    });
  }

  function stars(rating) {
    if (!rating) return "";
    var n = Math.max(0, Math.min(5, Math.round(rating)));
    return '<span class="stars" aria-label="' + n + " out of 5 stars\">" + "★★★★★".slice(0, n) + '<span class="dim">' + "★★★★★".slice(n) + "</span></span>";
  }

  function iconSvg(name) {
    var paths = {
      wash: '<path d="M12 3c2 3 6 5 6 9a6 6 0 0 1-12 0c0-4 4-6 6-9z" fill="#00b2e2"/>',
      gutter: '<path d="M3 6h18v3H3zM5 9v8h3V9M16 9v8h3V9" fill="#00b2e2"/>',
      guard: '<path d="M4 8h16v3H4zM6 11l2 8h2l-1-8M14 11l1 8h2l-2-8" fill="#00b2e2"/>',
      lights: '<path d="M4 8c4 3 12-3 16 2" fill="none" stroke="#00b2e2" stroke-width="2"/><circle cx="7" cy="10" r="1.4" fill="#fff"/><circle cx="12" cy="8" r="1.4" fill="#fff"/><circle cx="17" cy="11" r="1.4" fill="#fff"/>',
      takedown: '<path d="M5 7h14M8 7l1 12h6l1-12" fill="none" stroke="#00b2e2" stroke-width="2"/>',
      window: '<rect x="5" y="4" width="14" height="16" rx="1" fill="none" stroke="#00b2e2" stroke-width="2"/><path d="M12 4v16M5 12h14" stroke="#00b2e2"/>',
      paver: '<path d="M3 14h7v6H3zM12 14h9v6h-9zM3 6h18v6H3z" fill="#00b2e2"/>',
      seal: '<path d="M12 3l7 3v6c0 5-3 7-7 9-4-2-7-4-7-9V6z" fill="#00b2e2"/>',
    };
    return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + (paths[name] || paths.wash) + "</svg>";
  }

  var DEFAULT_PHONE = "(401) 246-7709";
  var DEFAULT_E164 = "+14012467709";

  function contactHtml(config, town) {
    var label = (config && config.ctaLabel) || "Get a Free Quote";
    var href = (config && config.ctaUrl) || "https://www.downspoutservices.com";
    var display = (config && config.phone) || DEFAULT_PHONE;
    var e164 = (config && config.phoneE164) || DEFAULT_E164;
    var place = String(town || "Rhode Island").replace(/\s+/g, " ").trim() || "Rhode Island";
    var body = "Hi Downspout, I saw your work in " + place + " and would like a quote.";
    return (
      '<div class="contact"><a class="cta" href="' +
      esc(href) +
      '">' +
      esc(label) +
      '</a><p class="phone-desk"><a href="tel:' +
      esc(e164) +
      '">' +
      esc(display) +
      '</a></p><div class="reach"><a href="tel:' +
      esc(e164) +
      '">Call</a><a href="sms:' +
      esc(e164) +
      "?&body=" +
      encodeURIComponent(body) +
      '">Text</a></div></div>'
    );
  }

  function attrLimit(host, fallback) {
    var raw = parseInt(host.getAttribute("data-limit") || "", 10);
    if (!raw || raw < 1) return fallback;
    return Math.min(raw, 48);
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shadow(host) {
    host.dataset.dsReady = "1";
    var root = host.shadowRoot || host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + CSS + "</style>";
    return root;
  }

  function filters(root, payload, state, onChange, lockTown, lockService) {
    var bar = document.createElement("div");
    bar.className = "filters";
    function add(label, key, value, active) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "chip" + (active ? " on" : "");
      button.textContent = label;
      button.addEventListener("click", function () {
        state[key] = value;
        onChange();
      });
      bar.appendChild(button);
    }
    if (!lockTown) {
      add("All towns", "town", "", !state.town);
      (payload.towns || []).forEach(function (town) {
        add(town.name, "town", town.slug, state.town === town.slug);
      });
    }
    if (!lockService) {
      var types = payload.jobTypes && payload.jobTypes.length ? payload.jobTypes : payload.services || [];
      add("All services", "service", "", !state.service);
      types.forEach(function (service) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "chip" + (state.service === service.slug ? " on" : "");
        button.innerHTML = (service.icon ? iconSvg(service.icon) : "") + "<span>" + esc(service.label) + "</span>";
        button.addEventListener("click", function () {
          state.service = service.slug;
          onChange();
        });
        bar.appendChild(button);
      });
    }
    root.appendChild(bar);
  }

  function roleLabel(role) {
    if (role === "before") return "Before";
    if (role === "after") return "After";
    return "Project";
  }

  function renderStory(drawer, story, config) {
    var photos = story.photos || [];
    var before = null;
    var after = null;
    photos.forEach(function (photo) {
      if (photo.role === "before" && !before) before = photo;
      if (photo.role === "after" && !after) after = photo;
    });
    var review = (story.reviews && story.reviews[0]) || null;
    var primary = (story.serviceLabels && story.serviceLabels[0]) || "Project";
    var stage = "";
    if (before && after && story.compareMode === "pair") {
      stage =
        '<div class="pair">' +
        '<figure><img alt="' + esc(before.alt) + '" src="' + esc(before.url) + '"><span class="badge">Before</span></figure>' +
        '<figure><img alt="' + esc(after.alt) + '" src="' + esc(after.url) + '"><span class="badge">After</span></figure>' +
        "</div>";
    } else if (before && after && story.compareMode !== "single") {
      stage =
        '<div class="compare" data-compare="1">' +
        '<img class="after" alt="' + esc(after.alt) + '" src="' + esc(after.url) + '">' +
        '<img class="before" alt="' + esc(before.alt) + '" src="' + esc(before.url) + '" style="clip-path:inset(0 44% 0 0)">' +
        '<span class="badge">Before</span><span class="badge after">After</span>' +
        '<span class="handle" style="left:56%"></span>' +
        '<input type="range" min="8" max="92" value="56" aria-label="Before and after comparison">' +
        "</div>";
    } else if (photos[0]) {
      stage =
        '<div class="stage"><img alt="' + esc(photos[0].alt) + '" src="' + esc(photos[0].url) + '"><span class="badge">' +
        roleLabel(photos[0].role) +
        "</span></div>";
    }
    drawer.innerHTML =
      '<div class="drawer-top"><button class="close" type="button">Close</button></div>' +
      stage +
      '<div class="pad"><div class="muted">' +
      iconSvg(iconForLabel(primary)) +
      " " +
      esc(primary) +
      "</div><h3>" +
      esc(story.title) +
      "</h3><div>" +
      stars(review && review.rating) +
      '</div><div class="muted">' +
      esc(story.locationLabel) +
      (story.completedLabel ? " · " + esc(story.completedLabel) : "") +
      "</div><p>" +
      esc(story.description || story.excerpt || "") +
      "</p>" +
      (review
        ? '<div class="review"><p>' +
          esc(review.text) +
          '</p><div class="muted">' +
          esc(review.reviewerName) +
          " · " +
          esc(review.source) +
          "</div>" +
          (review.ownerResponse ? "<p><strong>Downspout: </strong>" + esc(review.ownerResponse) + "</p>" : "") +
          "</div>"
        : "") +
      contactHtml(config, story.town) +
      "</div>";
    var range = drawer.querySelector(".compare input");
    if (range) {
      range.addEventListener("input", function () {
        var value = Number(range.value);
        var beforeImage = drawer.querySelector(".compare .before");
        var handle = drawer.querySelector(".compare .handle");
        if (beforeImage) beforeImage.style.clipPath = "inset(0 " + (100 - value) + "% 0 0)";
        if (handle) handle.style.left = value + "%";
      });
    }
  }

  function iconForLabel(label) {
    var value = String(label || "").toLowerCase();
    if (value.indexOf("takedown") >= 0) return "takedown";
    if (value.indexOf("light") >= 0) return "lights";
    if (value.indexOf("guard") >= 0) return "guard";
    if (value.indexOf("gutter") >= 0) return "gutter";
    if (value.indexOf("window") >= 0) return "window";
    if (value.indexOf("seal") >= 0) return "seal";
    if (value.indexOf("paver") >= 0 || value.indexOf("patio") >= 0) return "paver";
    return "wash";
  }

  function openDrawer(layout, pin, config) {
    var existing = layout.querySelector(".drawer");
    if (existing) {
      if (existing._dsClose) document.removeEventListener("keydown", existing._dsClose);
      existing.remove();
    }
    var drawer = document.createElement("aside");
    drawer.className = "drawer";
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", pin.locationLabel || "Job story");
    function closeDrawer() {
      document.removeEventListener("keydown", onKey);
      drawer.remove();
    }
    function onKey(event) {
      if (event.key === "Escape") closeDrawer();
    }
    drawer._dsClose = onKey;
    drawer.addEventListener("click", function (event) {
      if (event.target.closest && event.target.closest(".close")) closeDrawer();
    });
    document.addEventListener("keydown", onKey);
    layout.appendChild(drawer);
    var jobs = pin.jobs || [];
    var current = jobs[0];
    function show(job) {
      drawer.innerHTML = '<p class="pad muted">Loading…</p>';
      api("/api/public/stories/" + encodeURIComponent(job.id))
        .then(function (data) {
          renderStory(drawer, data.job, config);
          if (jobs.length > 1) {
            var pad = drawer.querySelector(".pad");
            var picker = document.createElement("div");
            picker.className = "bar";
            jobs.forEach(function (item) {
              var button = document.createElement("button");
              button.type = "button";
              button.className = "chip" + (item.id === job.id ? " on" : "");
              button.textContent = item.title;
              button.addEventListener("click", function () {
                show(item);
              });
              picker.appendChild(button);
            });
            pad.insertBefore(picker, pad.firstChild);
          }
        })
        .catch(function () {
          renderStory(drawer, job, config);
        });
    }
    if (current) show(current);
  }

  function mountMap(host) {
    var root = shadow(host);
    var lockTown = host.getAttribute("data-town") || "";
    var lockService = host.getAttribute("data-service") || "";
    var state = { town: lockTown, service: lockService };
    var layout = document.createElement("div");
    layout.className = "layout";
    var mapEl = document.createElement("div");
    mapEl.className = "map";
    var count = document.createElement("p");
    count.className = "count";
    root.appendChild(count);
    root.appendChild(layout);

    var map;
    var markers = [];
    var config = { ctaUrl: origin, ctaLabel: "Get a Free Quote", maxZoom: 15, mapProvider: "osm", googleMapsApiKey: null };
    var leafletPromise;

    function loadLeaflet() {
      if (window.L) return Promise.resolve(window.L);
      if (!leafletPromise) {
        leafletPromise = new Promise(function (resolve, reject) {
          var link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = origin + "/vendor/leaflet/leaflet.css";
          root.appendChild(link);
          var tag = document.createElement("script");
          tag.src = origin + "/vendor/leaflet/leaflet.js";
          tag.onload = function () {
            resolve(window.L);
          };
          tag.onerror = reject;
          document.head.appendChild(tag);
        });
      }
      return leafletPromise;
    }

    var pinCache = [];
    var jobCache = [];
    var didFit = false;
    function clearMarkers() {
      markers.forEach(function (marker) { marker.remove(); });
      markers = [];
    }
    function pointInside(lat, lng) {
      if (!map || !map.getBounds) return true;
      var bounds = map.getBounds();
      if (!bounds) return true;
      if (config.mapProvider === "google") return bounds.contains({ lat: lat, lng: lng });
      return bounds.contains([lat, lng]);
    }
    function homesInView() {
      var covered = {};
      var total = 0;
      jobCache.forEach(function (pin) {
        if (!pointInside(pin.lat, pin.lng)) return;
        covered[String(pin.town || "").toLowerCase()] = true;
        total += 1;
      });
      pinCache.forEach(function (pin) {
        if (covered[String(pin.town || "").toLowerCase()]) return;
        if (!pointInside(pin.lat, pin.lng)) return;
        total += pin.jobCount || 1;
      });
      return total;
    }
    function setCount() {
      var node = root.querySelector(".count");
      if (!node) return;
      var n = homesInView();
      node.textContent = n ? n + (n === 1 ? " home cleaned near you" : " homes cleaned near you") : "No homes in this view yet";
    }
    function renderClusters() {
      if (!map || !window.L) return;
      clearMarkers();
      var zoom = map.getZoom();
      var individual = zoom >= 15;
      var radius = 56;
      var groups = [];
      if (individual) {
        pinCache.forEach(function (pin) { groups.push({ lat: pin.lat, lng: pin.lng, pins: [pin] }); });
      } else {
        var used = {};
        pinCache.forEach(function (pin, index) {
          if (used[index]) return;
          var group = [pin];
          used[index] = true;
          var point = map.latLngToContainerPoint([pin.lat, pin.lng]);
          pinCache.forEach(function (other, otherIndex) {
            if (used[otherIndex]) return;
            var otherPoint = map.latLngToContainerPoint([other.lat, other.lng]);
            var dx = point.x - otherPoint.x;
            var dy = point.y - otherPoint.y;
            if (dx * dx + dy * dy < radius * radius) {
              group.push(other);
              used[otherIndex] = true;
            }
          });
          var lat = group.reduce(function (sum, item) { return sum + item.lat; }, 0) / group.length;
          var lng = group.reduce(function (sum, item) { return sum + item.lng; }, 0) / group.length;
          groups.push({ lat: lat, lng: lng, pins: group });
        });
      }
      groups.forEach(function (group) {
        if (group.pins.length === 1) {
          var icon = window.L.divIcon({ className: "pin", html: "<span></span>", iconSize: [18, 18], iconAnchor: [9, 18] });
          var marker = window.L.marker([group.lat, group.lng], { icon: icon }).addTo(map);
          marker.on("click", function () { openDrawer(layout, group.pins[0], config); });
          markers.push(marker);
          return;
        }
        var clusterIcon = window.L.divIcon({
          className: "cluster",
          html: "<strong>" + group.pins.length + "</strong>",
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        });
        var cluster = window.L.marker([group.lat, group.lng], { icon: clusterIcon }).addTo(map);
        cluster.on("click", function () {
          map.flyTo([group.lat, group.lng], Math.min(zoom + 2, config.maxZoom || 18), { duration: 0.7 });
        });
        markers.push(cluster);
      });
      setCount();
      renderJobPins();
    }
    function gridGroups(items, radius) {
      var buckets = {};
      items.forEach(function (pin) {
        var point = map.latLngToContainerPoint([pin.lat, pin.lng]);
        var key = Math.round(point.x / radius) + ":" + Math.round(point.y / radius);
        if (!buckets[key]) buckets[key] = [];
        buckets[key].push(pin);
      });
      return Object.keys(buckets).map(function (key) {
        var group = buckets[key];
        return {
          lat: group.reduce(function (sum, item) { return sum + item.lat; }, 0) / group.length,
          lng: group.reduce(function (sum, item) { return sum + item.lng; }, 0) / group.length,
          pins: group,
        };
      });
    }
    function jobPopup(pin) {
      var node = document.createElement("div");
      var title = document.createElement("strong");
      title.textContent = pin.serviceLabel || "Project";
      var meta = document.createElement("div");
      meta.textContent = [pin.town, pin.state].filter(Boolean).join(", ") + (pin.month ? " · " + pin.month : "");
      node.appendChild(title);
      node.appendChild(meta);
      if (pin.beforeAfterUrl) {
        var img = document.createElement("img");
        img.alt = "Before and after";
        img.width = 220;
        img.height = 110;
        img.style.width = "220px";
        img.style.height = "110px";
        img.style.objectFit = "cover";
        img.loading = "lazy";
        img.src = pin.beforeAfterUrl;
        img.addEventListener("load", function () {
          img.style.height = "auto";
        });
        node.appendChild(img);
      }
      if (pin.storyUrl) {
        var link = document.createElement("a");
        link.href = pin.storyUrl;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "View story";
        node.appendChild(link);
      }
      return node;
    }
    function bindJobPopup(marker, pin) {
      var node = jobPopup(pin);
      marker.bindPopup(node, { maxWidth: 260, autoPan: true, autoPanPadding: [28, 28], keepInView: true });
      var img = node.querySelector("img");
      if (img) img.addEventListener("load", function () { marker.getPopup().update(); });
      marker.on("mouseover", function () { marker.openPopup(); });
      marker.on("click", function () { marker.openPopup(); });
    }
    function renderJobPins() {
      if (!map || !window.L || !jobCache.length) return;
      var zoom = map.getZoom();
      var spread = zoom >= 14;
      var groups = gridGroups(jobCache, spread ? 8 : 72);
      groups.forEach(function (group) {
        var total = group.pins.length;
        if (spread || group.pins.length === 1 && zoom >= 13) {
          group.pins.forEach(function (pin) {
            var dot = window.L.divIcon({ className: "job-pin", html: "<span></span>", iconSize: [12, 12], iconAnchor: [6, 6] });
            var marker = window.L.marker([pin.lat, pin.lng], { icon: dot }).addTo(map);
            var el = marker.getElement();
            if (el && pin.beforeAfterUrl) el.setAttribute("data-photo", "1");
            bindJobPopup(marker, pin);
            markers.push(marker);
          });
          return;
        }
        var heat = window.L.divIcon({
          className: "job-heat",
          html: "<strong>" + total + "</strong>",
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });
        var bubble = window.L.marker([group.lat, group.lng], { icon: heat }).addTo(map);
        if (group.pins.length === 1) bindJobPopup(bubble, group.pins[0]);
        else bubble.on("click", function () { map.flyTo([group.lat, group.lng], Math.min(zoom + 2, 15), { duration: 0.5 }); });
        markers.push(bubble);
      });
    }
    function draw(pins, jobPins, maxZoom) {
      pinCache = pins || [];
      jobCache = jobPins || [];
      if (!map) return;
      map.setMaxZoom(maxZoom);
      renderClusters();
      var placed = pinCache.concat(jobCache);
      if (placed.length && !didFit) {
        var bounds = window.L.latLngBounds(placed.map(function (pin) { return [pin.lat, pin.lng]; }));
        map.invalidateSize();
        map.flyToBounds(bounds, { padding: [24, 24], maxZoom: Math.min(13, maxZoom), duration: 0.9 });
        didFit = true;
      } else if (!placed.length) {
        map.setView([41.58, -71.48], 9);
      }
      if (!lockTown && navigator.geolocation && !draw.located) {
        draw.located = true;
        navigator.geolocation.getCurrentPosition(function (position) {
          map.flyTo([position.coords.latitude, position.coords.longitude], Math.min(13, maxZoom), { duration: 0.9 });
        });
      }
    }

    function drawGoogle(pins, jobPins, maxZoom) {
      markers.forEach(function (marker) {
        marker.setMap(null);
      });
      markers = [];
      pinCache = pins || [];
      jobCache = jobPins || [];
      pins.forEach(function (pin) {
        var marker = new window.google.maps.Marker({
          position: { lat: pin.lat, lng: pin.lng },
          map: map,
          title: pin.locationLabel,
        });
        marker.addListener("click", function () {
          openDrawer(layout, pin, config);
        });
        markers.push(marker);
      });
      (jobPins || []).forEach(function (pin) {
        var marker = new window.google.maps.Marker({
          position: { lat: pin.lat, lng: pin.lng },
          map: map,
          title: pin.serviceLabel || pin.town,
          icon: {
            path: window.google.maps.SymbolPath.CIRCLE,
            scale: 5,
            fillColor: "#093e52",
            fillOpacity: 0.55,
            strokeWeight: 0,
          },
        });
        var info = new window.google.maps.InfoWindow();
        function openInfo() {
          info.setContent(jobPopup(pin));
          info.open({ map: map, anchor: marker });
        }
        marker.addListener("click", openInfo);
        marker.addListener("mouseover", openInfo);
        markers.push(marker);
      });
      var placed = (pins || []).concat(jobPins || []);
      if (placed.length) {
        var bounds = new window.google.maps.LatLngBounds();
        placed.forEach(function (pin) {
          bounds.extend({ lat: pin.lat, lng: pin.lng });
        });
        map.fitBounds(bounds);
        window.google.maps.event.addListenerOnce(map, "idle", function () {
          if (map.getZoom() > Math.min(12, maxZoom)) map.setZoom(Math.min(12, maxZoom));
          setCount();
        });
      }
      setCount();
    }

    var youMarker = null;
    var searchFocus = null;
    var near = document.createElement("form");
    near.className = "near";
    near.innerHTML = '<p class="near-title">We\'re in your neighborhood</p><div class="near-row"><input name="q" placeholder="Enter your address" aria-label="Your address" autocomplete="off" enterkeyhint="search" /><button type="submit">Search</button><button type="button" class="clear">Clear</button></div><ul class="suggest" hidden></ul><p class="near-count" aria-live="polite"></p>';
    root.insertBefore(near, layout);
    var nearInput = near.querySelector("input");
    var suggestList = near.querySelector(".suggest");
    var nearCount = near.querySelector(".near-count");
    function milesBetween(a, b) {
      var radius = 3958.7613;
      var dLat = ((b.lat - a.lat) * Math.PI) / 180;
      var dLng = ((b.lng - a.lng) * Math.PI) / 180;
      var lat1 = (a.lat * Math.PI) / 180;
      var lat2 = (b.lat * Math.PI) / 180;
      var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
      return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    function jobsNear(point) {
      return jobCache.filter(function (pin) { return milesBetween(point, pin) <= 2; }).length;
    }
    function showYou(point) {
      searchFocus = point;
      if (youMarker && youMarker.remove) youMarker.remove();
      if (youMarker && youMarker.setMap) youMarker.setMap(null);
      var countNear = jobsNear(point);
      nearCount.textContent = "We've done " + countNear + (countNear === 1 ? " job" : " jobs") + " within 2 miles of you in 2026";
      var half = 1.4;
      var dLat = half / 69;
      var dLng = half / (69 * Math.max(0.2, Math.cos((point.lat * Math.PI) / 180)));
      if (config.mapProvider === "google" && window.google && map) {
        youMarker = new window.google.maps.Marker({ position: point, map: map, label: "You", title: "You" });
        map.fitBounds({ east: point.lng + dLng, west: point.lng - dLng, north: point.lat + dLat, south: point.lat - dLat });
        return;
      }
      if (!window.L || !map) return;
      var icon = window.L.divIcon({ className: "you-pin", html: "<span>You</span>", iconSize: [42, 22], iconAnchor: [21, 11] });
      youMarker = window.L.marker([point.lat, point.lng], { icon: icon, zIndexOffset: 800 }).addTo(map);
      map.fitBounds([[point.lat - dLat, point.lng - dLng], [point.lat + dLat, point.lng + dLng]]);
    }
    function clearSearch() {
      nearInput.value = "";
      suggestList.hidden = true;
      suggestList.innerHTML = "";
      nearCount.textContent = "";
      searchFocus = null;
      if (youMarker && youMarker.remove) youMarker.remove();
      if (youMarker && youMarker.setMap) youMarker.setMap(null);
      youMarker = null;
      didFit = false;
      if (map && window.L && config.mapProvider !== "google") draw(pinCache, jobCache, config.maxZoom || 15);
    }
    var suggestTimer = 0;
    nearInput.addEventListener("input", function () {
      window.clearTimeout(suggestTimer);
      var value = nearInput.value.trim();
      if (value.length < 3) {
        suggestList.hidden = true;
        return;
      }
      suggestTimer = window.setTimeout(function () {
        api("/api/public/geocode?suggest=1&q=" + encodeURIComponent(value)).then(function (payload) {
          suggestList.innerHTML = "";
          (payload.suggestions || []).forEach(function (item) {
            var li = document.createElement("li");
            var button = document.createElement("button");
            button.type = "button";
            button.textContent = item.label;
            button.addEventListener("click", function () {
              nearInput.value = item.label;
              suggestList.hidden = true;
              api("/api/public/geocode?placeId=" + encodeURIComponent(item.placeId)).then(function (point) {
                if (point && point.lat != null) showYou(point);
              }).catch(function () { nearCount.textContent = "That address could not be found."; });
            });
            li.appendChild(button);
            suggestList.appendChild(li);
          });
          suggestList.hidden = !(payload.suggestions || []).length;
        }).catch(function () { suggestList.hidden = true; });
      }, 250);
    });
    near.addEventListener("submit", function (event) {
      event.preventDefault();
      suggestList.hidden = true;
      var value = nearInput.value.trim();
      if (!value) return;
      api("/api/public/geocode?q=" + encodeURIComponent(value)).then(function (point) {
        if (point && point.lat != null) showYou(point);
        else nearCount.textContent = "That address could not be found.";
      }).catch(function () { nearCount.textContent = "Address search is unavailable."; });
    });
    near.querySelector(".clear").addEventListener("click", clearSearch);

    function refresh(payload) {
      didFit = false;
      var stale = layout.querySelector(".empty");
      if (stale) stale.remove();
      config.maxZoom = payload.maxZoom || config.maxZoom;
      if (config.mapProvider === "google" && window.google) drawGoogle(payload.pins || [], payload.jobPins || [], config.maxZoom);
      else draw(payload.pins || [], payload.jobPins || [], config.maxZoom);
      if (searchFocus) showYou(searchFocus);
      if (!(payload.pins || []).length && !(payload.jobPins || []).length) {
        var note = document.createElement("p");
        note.className = "empty";
        note.textContent = "No 2026 jobs are on the map yet.";
        layout.appendChild(note);
      }
    }

    function load() {
      var query = new URLSearchParams();
      if (state.town) query.set("town", state.town);
      return api("/api/public/map?" + query.toString()).then(function (payload) {
        refresh(payload);
        return payload;
      });
    }

    api("/api/public/config")
      .then(function (next) {
        config = next;
        if (next.mapProvider === "google" && next.googleMapsApiKey) {
          return new Promise(function (resolve, reject) {
            if (window.google && window.google.maps) return resolve();
            var tag = document.createElement("script");
            tag.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(next.googleMapsApiKey);
            tag.onload = function () { resolve(); };
            tag.onerror = reject;
            document.head.appendChild(tag);
          }).then(function () {
            layout.appendChild(mapEl);
            map = new window.google.maps.Map(mapEl, {
              center: { lat: 41.58, lng: -71.48 },
              zoom: 9,
              maxZoom: next.maxZoom || 15,
              mapTypeControl: false,
              streetViewControl: false,
            });
            map.addListener("idle", function () { setCount(); });
          });
        }
        return loadLeaflet().then(function (L) {
          layout.appendChild(mapEl);
          map = L.map(mapEl, { maxZoom: next.maxZoom || 15, scrollWheelZoom: false }).setView([41.58, -71.48], 9);
          L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: next.maxZoom || 15,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          }).addTo(map);
          map.on("focus", function () { map.scrollWheelZoom.enable(); });
          map.on("zoomend moveend", function () { renderClusters(); });
        });
      })
      .then(load)
      .catch(function () {
        root.innerHTML = '<p class="error">The job map could not be loaded.</p>';
      });
  }

  function jobCard(job) {
    var link = document.createElement("a");
    link.className = "card";
    link.href = job.href;
    link.innerHTML =
      (job.coverUrl ? '<img alt="' + esc(job.coverAlt || "") + '" src="' + esc(job.coverUrl) + '">' : "<div></div>") +
      "<div><strong>" +
      esc(job.title) +
      '</strong><div class="muted">' +
      esc(job.locationLabel) +
      "</div>" +
      stars(job.rating) +
      "</div>";
    return link;
  }

  function mountNeighborhood(host) {
    var root = shadow(host);
    var config = { ctaUrl: origin, ctaLabel: "Get a Free Quote" };
    api("/api/public/config").then(function (next) { config = next; }).catch(function () {});
    var form = document.createElement("form");
    form.className = "search";
    form.innerHTML =
      '<label class="muted" style="color:#d7f4fb">Jobs near you</label><input name="q" placeholder="Town, neighborhood, or ZIP" aria-label="Town, neighborhood, or ZIP" required><button type="submit">Browse</button>';
    root.appendChild(form);
    var panel = document.createElement("div");
    panel.className = "panel";
    panel.innerHTML =
      '<div class="shade"></div><div class="sheet" role="dialog" aria-label="Jobs near you"><button class="close" type="button" aria-label="Close">×</button><h2 style="font-weight:500;letter-spacing:-0.035em">Jobs near you</h2><div class="results"></div><div class="contact-slot"></div></div>';
    root.appendChild(panel);
    function close() {
      panel.classList.remove("open");
      document.removeEventListener("keydown", onKey);
    }
    function onKey(event) {
      if (event.key === "Escape") close();
    }
    function paintContact(town) {
      var slot = panel.querySelector(".contact-slot");
      if (slot) slot.innerHTML = contactHtml(config, town);
    }
    paintContact("");
    panel.querySelector(".close").addEventListener("click", close);
    panel.querySelector(".shade").addEventListener("click", close);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var q = new FormData(form).get("q");
      var results = panel.querySelector(".results");
      results.innerHTML = "<p>Looking up " + esc(q) + "…</p>";
      panel.classList.add("open");
      document.removeEventListener("keydown", onKey);
      document.addEventListener("keydown", onKey);
      paintContact(String(q || ""));
      api("/api/public/search?q=" + encodeURIComponent(String(q)))
        .then(function (data) {
          results.innerHTML = "";
          if (!data.jobs.length) {
            results.innerHTML = "<p>No published jobs matched that town, neighborhood, or ZIP yet.</p>";
            return;
          }
          data.jobs.forEach(function (job) { results.appendChild(jobCard(job)); });
        })
        .catch(function () {
          results.innerHTML = "<p>Search is unavailable right now.</p>";
        });
    });
  }

  function mountCarousel(host) {
    var root = shadow(host);
    var town = host.getAttribute("data-town") || "";
    var service = host.getAttribute("data-service") || "";
    var query = new URLSearchParams({ limit: String(attrLimit(host, 12)) });
    if (town) query.set("town", town);
    if (service) query.set("service", service);
    api("/api/public/jobs?" + query.toString())
      .then(function (data) {
        var row = document.createElement("div");
        row.className = "row";
        (data.jobs || []).forEach(function (job) {
          var tile = document.createElement("a");
          tile.className = "tile";
          tile.href = job.href;
          tile.innerHTML =
            (job.coverUrl ? '<img alt="' + esc(job.coverAlt || "") + '" src="' + esc(job.coverUrl) + '">' : "") +
            "<div><strong>" +
            esc(job.title) +
            '</strong><div class="muted">' +
            esc(job.locationLabel) +
            "</div>" +
            stars(job.rating) +
            "</div>";
          row.appendChild(tile);
        });
        if (!data.jobs.length) root.innerHTML += '<p class="empty">No published jobs yet.</p>';
        else root.appendChild(row);
      })
      .catch(function () {
        root.innerHTML += '<p class="error">The job carousel could not be loaded.</p>';
      });
  }

  function mountSeo(host) {
    var root = shadow(host);
    var town = host.getAttribute("data-town") || "";
    var service = host.getAttribute("data-service") || "";
    var query = new URLSearchParams({ limit: String(attrLimit(host, 8)) });
    if (town) query.set("town", town);
    if (service) query.set("service", service);
    api("/api/public/jobs?" + query.toString())
      .then(function (data) {
        var list = document.createElement("div");
        list.className = "seo";
        (data.jobs || []).forEach(function (job) {
          var link = document.createElement("a");
          link.href = job.href;
          link.innerHTML =
            "<h3>" +
            esc(job.title) +
            "</h3><div class='muted'>" +
            esc(job.locationLabel) +
            (job.completedLabel ? " · " + esc(job.completedLabel) : "") +
            "</div><p>" +
            esc(job.excerpt) +
            "</p>";
          list.appendChild(link);
        });
        root.appendChild(list);
      })
      .catch(function () {
        root.innerHTML += '<p class="error">The job list could not be loaded.</p>';
      });
  }

  function mountTownFeed(host) {
    var root = shadow(host);
    var town = host.getAttribute("data-town") || "";
    var service = host.getAttribute("data-service") || "";
    var config = { ctaUrl: "https://www.downspoutservices.com/quote", ctaLabel: "Get a Free Quote", jobTypes: [] };
    function load(nextTown) {
      var query = new URLSearchParams({ limit: String(attrLimit(host, 8)) });
      if (nextTown) query.set("town", nextTown);
      if (service) query.set("service", service);
      api("/api/public/jobs?" + query.toString())
        .then(function (data) {
          var existing = root.querySelector(".feed");
          if (existing) existing.remove();
          var feed = document.createElement("div");
          feed.className = "feed";
          var heading = document.createElement("h3");
          heading.textContent = nextTown ? "Recent jobs in " + nextTown.replace(/-/g, " ") : "Recent jobs";
          heading.style.margin = "0 0 0.2rem";
          heading.style.textTransform = "capitalize";
          feed.appendChild(heading);
          (data.jobs || []).forEach(function (job) {
            var article = document.createElement("article");
            article.className = "post";
            var label = (job.serviceLabels && job.serviceLabels[0]) || "Project";
            article.innerHTML =
              "<header><span class='avatar'>" +
              iconSvg(iconForLabel(label)) +
              "</span><div><h3>" +
              esc(job.title) +
              "</h3><div class='muted'>" +
              esc(job.locationLabel) +
              (job.completedLabel ? " · " + esc(job.completedLabel) : "") +
              "</div></div></header>" +
              (job.coverUrl ? '<img class="cover" alt="' + esc(job.coverAlt || "") + '" src="' + esc(job.coverUrl) + '">' : "") +
              "<div class='pad'>" +
              stars(job.rating) +
              "<p>" +
              esc(job.excerpt || "") +
              "</p>" +
              contactHtml(config, job.town || nextTown) +
              "</div>";
            feed.appendChild(article);
          });
          if (!(data.jobs || []).length) {
            var empty = document.createElement("p");
            empty.className = "empty";
            empty.textContent = "No published jobs in this town yet.";
            feed.appendChild(empty);
          }
          root.appendChild(feed);
        })
        .catch(function () {
          root.innerHTML += '<p class="error">The town feed could not be loaded.</p>';
        });
    }
    api("/api/public/config")
      .then(function (next) {
        config = next;
        if (!town && next) {
          return api("/api/public/map").then(function (payload) {
            var bar = document.createElement("div");
            bar.className = "filters";
            (payload.towns || []).forEach(function (item, index) {
              var button = document.createElement("button");
              button.type = "button";
              button.className = "chip" + (index === 0 ? " on" : "");
              button.textContent = item.name;
              button.addEventListener("click", function () {
                bar.querySelectorAll(".chip").forEach(function (chip) { chip.classList.remove("on"); });
                button.classList.add("on");
                load(item.slug);
              });
              bar.appendChild(button);
            });
            root.appendChild(bar);
            load((payload.towns && payload.towns[0] && payload.towns[0].slug) || "");
          });
        }
        load(town);
      })
      .catch(function () {
        load(town);
      });
  }

  function mountFeatured(host) {
    var root = shadow(host);
    var town = host.getAttribute("data-town") || "";
    var service = host.getAttribute("data-service") || "";
    var examples = host.getAttribute("data-examples") === "1";
    var config = { ctaUrl: "https://www.downspoutservices.com/quote", ctaLabel: "Get a Free Quote" };
    api("/api/public/config").then(function (next) { config = next; }).catch(function () {});
    var query = new URLSearchParams({ limit: String(attrLimit(host, 12)) });
    if (town) query.set("town", town);
    if (service) query.set("service", service);
    if (examples) query.set("examples", "1");
    api("/api/public/featured?" + query.toString())
      .then(function (data) {
        var list = document.createElement("div");
        list.className = "feed";
        var projects = data.projects || [];
        projects.forEach(function (project) {
          var article = document.createElement("article");
          article.className = "post";
          var photo = project.heroPhoto || project.afterPhoto || project.beforePhoto;
          var review = project.reviewQuote;
          article.innerHTML =
            (photo ? '<a href="' + esc(project.storyUrl) + '"><img class="cover" alt="' + esc(photo.alt || project.title) + '" src="' + esc(photo.url) + '"></a>' : "") +
            "<div class='pad'><h3><a href=\"" +
            esc(project.storyUrl) +
            "\">" +
            esc(project.title) +
            "</a></h3><div class='muted'>" +
            esc(project.serviceLabel || "") +
            (project.isExample ? " · Example" : "") +
            " · " +
            esc(project.town + (project.state ? ", " + project.state : "")) +
            (project.completedDate ? " · " + esc(project.completedDate) : "") +
            "</div>" +
            stars(review && review.rating) +
            "<p>" +
            esc(project.summary || "") +
            "</p>" +
            (review ? "<blockquote class='review'><p>" + esc(review.text) + "</p><div class='muted'>" + esc(review.authorInitials) + " · Google</div></blockquote>" : "") +
            contactHtml(config, project.town) +
            "</div>";
          list.appendChild(article);
        });
        if (!projects.length) {
          var empty = document.createElement("p");
          empty.className = "empty";
          empty.textContent = "No confirmed projects in this category yet.";
          list.appendChild(empty);
        }
        root.appendChild(list);
      })
      .catch(function () {
        root.innerHTML = '<p class="error">Featured projects could not be loaded.</p>';
      });
  }

  var mounts = {
    "ds-job-map": mountMap,
    "ds-neighborhood-widget": mountNeighborhood,
    "ds-job-carousel": mountCarousel,
    "ds-seo-jobs": mountSeo,
    "ds-town-feed": mountTownFeed,
    "ds-featured-projects": mountFeatured,
  };

  function boot() {
    Object.keys(mounts).forEach(function (id) {
      var host = document.getElementById(id);
      if (!host || host.dataset.dsReady) return;
      try {
        mounts[id](host);
      } catch (error) {
        host.textContent = "This Downspout widget could not start.";
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  var observer = new MutationObserver(boot);
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
