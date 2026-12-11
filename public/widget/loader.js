/* Downspout Services embeddable widgets.
   Drop a container into Webflow, then load this script once:
   <div id="ds-job-map" data-town="warwick" data-service="roof-wash"></div>
   <div id="ds-neighborhood-widget"></div>
   <div id="ds-job-carousel"></div>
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
    :host { display: block; color: #1d313f; font-family: "Avenir Next", "Segoe UI", "Helvetica Neue", sans-serif; line-height: 1.45; }
    * { box-sizing: border-box; }
    button, input { font: inherit; color: inherit; }
    a { color: #007b9e; }
    .bar, .filters { display: flex; gap: 0.4rem; flex-wrap: wrap; margin: 0 0 0.7rem; }
    .chip { border: 1px solid #d5e2e8; background: #fff; border-radius: 999px; padding: 0.32rem 0.7rem; cursor: pointer; }
    .chip.on { background: #003b4b; color: #fff; border-color: #003b4b; }
    .map { height: 560px; border-radius: 18px; overflow: hidden; background: #d7e8ee; }
    .layout { display: grid; grid-template-columns: 1fr; position: relative; }
    .drawer { position: absolute; top: 0; right: 0; height: 100%; width: min(420px, 100%); background: #fff; box-shadow: -16px 0 40px rgba(2,40,51,0.16); overflow: auto; z-index: 2000; }
    .drawer header, .drawer .pad { padding: 0.9rem 1rem; }
    .drawer h3 { font-family: Georgia, serif; font-size: 1.55rem; margin: 0.2rem 0; letter-spacing: -0.03em; }
    .muted { color: #5c7080; font-size: 0.92rem; }
    .stage { position: relative; background: #022833; }
    .stage img { width: 100%; height: 240px; object-fit: cover; display: block; }
    .badge { position: absolute; left: 0.7rem; top: 0.7rem; background: #fff; color: #003b4b; border-radius: 999px; padding: 0.15rem 0.55rem; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
    .thumbs { display: flex; gap: 0.4rem; overflow: auto; padding: 0.6rem 1rem 0; }
    .thumbs button { border: 2px solid transparent; padding: 0; border-radius: 8px; background: none; cursor: pointer; }
    .thumbs img { width: 72px; height: 54px; object-fit: cover; display: block; border-radius: 6px; }
    .stars { color: #e2a100; letter-spacing: 0.08em; }
    .cta { display: inline-flex; margin-top: 0.8rem; background: #00b2e2; color: #022833; text-decoration: none; font-weight: 700; border-radius: 999px; padding: 0.7rem 1rem; }
    .drawer-top { display: flex; justify-content: flex-end; padding: 0.55rem 0.7rem; position: sticky; top: 0; background: #fff; z-index: 3; border-bottom: 1px solid #d5e2e8; }
    .close { border: 0; background: #003b4b; color: #fff; border-radius: 999px; padding: 0.35rem 0.75rem; cursor: pointer; }
    .review { background: #e7f6fb; border-radius: 12px; padding: 0.7rem 0.8rem; margin-top: 0.7rem; }
    .empty, .error { padding: 1rem; background: #fff; border: 1px solid #d5e2e8; border-radius: 14px; }
    .search { display: flex; gap: 0.5rem; background: #003b4b; color: #fff; border-radius: 16px; padding: 0.9rem; align-items: center; }
    .search input { flex: 1; border: 0; border-radius: 999px; padding: 0.65rem 0.8rem; min-width: 0; }
    .search button, .panel button.primary { background: #00b2e2; color: #022833; border: 0; border-radius: 999px; padding: 0.65rem 0.9rem; font-weight: 700; cursor: pointer; }
    .panel { position: fixed; inset: 0; z-index: 2147483000; display: none; }
    .panel.open { display: block; }
    .panel .shade { position: absolute; inset: 0; background: rgba(2, 40, 51, 0.45); }
    .panel .sheet { position: absolute; top: 0; right: 0; height: 100%; width: min(440px, 100%); background: #f4f7f8; overflow: auto; padding: 1rem; }
    .card { display: grid; grid-template-columns: 112px 1fr; gap: 0.7rem; background: #fff; border-radius: 14px; overflow: hidden; text-decoration: none; color: inherit; margin: 0.6rem 0; border: 1px solid #d5e2e8; }
    .card img { width: 112px; height: 100%; object-fit: cover; min-height: 88px; }
    .card div { padding: 0.55rem 0.7rem 0.65rem 0; }
    .card strong { display: block; }
    .row { display: flex; gap: 0.8rem; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 0.4rem; }
    .tile { flex: 0 0 260px; scroll-snap-align: start; background: #fff; border-radius: 16px; overflow: hidden; text-decoration: none; color: inherit; border: 1px solid #d5e2e8; }
    .tile img { width: 100%; height: 160px; object-fit: cover; display: block; }
    .tile div { padding: 0.75rem 0.85rem 0.9rem; }
    .seo { display: grid; gap: 0.7rem; }
    .seo a { display: block; background: #fff; border: 1px solid #d5e2e8; border-radius: 14px; padding: 0.85rem 1rem; text-decoration: none; color: inherit; }
    .seo h3 { margin: 0.15rem 0; font-family: Georgia, serif; font-size: 1.25rem; }
    .pin { background: transparent; border: 0; }
    .pin span { display: block; width: 18px; height: 18px; border-radius: 50% 50% 50% 0; background: #00b2e2; border: 2px solid #003b4b; transform: rotate(-45deg); box-shadow: 0 4px 10px rgba(0,59,75,.3); }
  `;

  function api(path) {
    return fetch(origin + path, { credentials: "omit" }).then(function (response) {
      if (!response.ok) throw new Error("Request failed");
      return response.json();
    });
  }

  function stars(rating) {
    if (!rating) return "";
    var n = Math.max(1, Math.min(5, Math.round(rating)));
    return '<span class="stars" aria-label="' + n + ' star review">' + "★★★★★".slice(0, n) + "</span>";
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
      add("All services", "service", "", !state.service);
      (payload.services || []).forEach(function (service) {
        add(service.label, "service", service.slug, state.service === service.slug);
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
    var photo = (story.photos && story.photos[0]) || null;
    var review = (story.reviews && story.reviews[0]) || null;
    drawer.innerHTML =
      '<div class="drawer-top"><button class="close" type="button">Close</button></div>' +
      (photo
        ? '<div class="stage"><img alt="' + esc(photo.alt) + '" src="' + esc(photo.url) + '"><span class="badge">' +
          roleLabel(photo.role) +
          "</span></div>"
        : "") +
      '<div class="thumbs"></div><div class="pad"><h3>' +
      esc(story.title) +
      '</h3><div class="muted">' +
      esc(story.locationLabel) +
      (story.completedLabel ? " · " + esc(story.completedLabel) : "") +
      "</div><p>" +
      esc(story.description || story.excerpt || "") +
      "</p>" +
      (review
        ? '<div class="review">' +
          stars(review.rating) +
          "<p>" +
          esc(review.text) +
          '</p><div class="muted">' +
          esc(review.reviewerName) +
          " · " +
          esc(review.source) +
          "</div>" +
          (review.ownerResponse ? "<p><strong>Downspout: </strong>" + esc(review.ownerResponse) + "</p>" : "") +
          "</div>"
        : "") +
      '<a class="cta" href="' +
      esc(config.ctaUrl) +
      '">' +
      esc(config.ctaLabel) +
      "</a></div>";
    var thumbs = drawer.querySelector(".thumbs");
    (story.photos || []).forEach(function (item) {
      var button = document.createElement("button");
      button.type = "button";
      button.innerHTML = '<img alt="" src="' + esc(item.url) + '">';
      button.addEventListener("click", function () {
        var image = drawer.querySelector(".stage img");
        var badge = drawer.querySelector(".badge");
        if (image) {
          image.src = item.url;
          image.alt = item.alt || "";
        }
        if (badge) badge.textContent = roleLabel(item.role);
      });
      thumbs.appendChild(button);
    });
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
    root.appendChild(layout);

    var map;
    var markers = [];
    var config = { ctaUrl: origin, ctaLabel: "Get a Free Estimate", maxZoom: 15, mapProvider: "osm", googleMapsApiKey: null };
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

    function draw(pins, maxZoom) {
      markers.forEach(function (marker) {
        marker.remove();
      });
      markers = [];
      if (!map) return;
      var icon = window.L.divIcon({
        className: "pin",
        html: "<span></span>",
        iconSize: [18, 18],
        iconAnchor: [9, 18],
      });
      pins.forEach(function (pin) {
        var marker = window.L.marker([pin.lat, pin.lng], { icon: icon }).addTo(map);
        marker.on("click", function () {
          openDrawer(layout, pin, config);
        });
        markers.push(marker);
      });
      if (pins.length) {
        var bounds = window.L.latLngBounds(pins.map(function (pin) { return [pin.lat, pin.lng]; }));
        map.invalidateSize();
        map.fitBounds(bounds, { padding: [24, 24], maxZoom: Math.min(11, maxZoom) });
      } else {
        map.setView([41.58, -71.48], 9);
      }
    }

    function drawGoogle(pins, maxZoom) {
      markers.forEach(function (marker) {
        marker.setMap(null);
      });
      markers = [];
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
      if (pins.length) {
        var bounds = new window.google.maps.LatLngBounds();
        pins.forEach(function (pin) {
          bounds.extend({ lat: pin.lat, lng: pin.lng });
        });
        map.fitBounds(bounds);
        window.google.maps.event.addListenerOnce(map, "idle", function () {
          if (map.getZoom() > Math.min(12, maxZoom)) map.setZoom(Math.min(12, maxZoom));
        });
      }
    }

    function refresh(payload) {
      Array.from(root.children).forEach(function (child) {
        if (child.classList && child.classList.contains("filters")) child.remove();
      });
      var stale = layout.querySelector(".empty");
      if (stale) stale.remove();
      filters(root, payload, state, load, Boolean(lockTown), Boolean(lockService));
      var bar = root.querySelector(".filters");
      if (bar) root.insertBefore(bar, layout);
      config.maxZoom = payload.maxZoom || config.maxZoom;
      if (config.mapProvider === "google" && window.google) drawGoogle(payload.pins || [], config.maxZoom);
      else draw(payload.pins || [], config.maxZoom);
      if (!(payload.pins || []).length) {
        var note = document.createElement("p");
        note.className = "empty";
        note.textContent = "No published jobs match this filter yet.";
        layout.appendChild(note);
      }
    }

    function load() {
      var query = new URLSearchParams();
      if (state.town) query.set("town", state.town);
      if (state.service) query.set("service", state.service);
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
    var config = { ctaUrl: origin, ctaLabel: "Get a Free Estimate" };
    api("/api/public/config").then(function (next) { config = next; }).catch(function () {});
    var form = document.createElement("form");
    form.className = "search";
    form.innerHTML =
      '<label class="muted" style="color:#d7f4fb">Jobs near you</label><input name="q" placeholder="Town, neighborhood, or ZIP" aria-label="Town, neighborhood, or ZIP" required><button type="submit">Browse</button>';
    root.appendChild(form);
    var panel = document.createElement("div");
    panel.className = "panel";
    panel.innerHTML =
      '<div class="shade"></div><div class="sheet" role="dialog" aria-label="Jobs near you"><button class="close" type="button" aria-label="Close">×</button><h2 style="font-family:Georgia,serif">Jobs near you</h2><div class="results"></div><a class="cta" href="' +
      esc(config.ctaUrl) +
      '">' +
      esc(config.ctaLabel) +
      "</a></div>";
    root.appendChild(panel);
    function close() {
      panel.classList.remove("open");
      document.removeEventListener("keydown", onKey);
    }
    function onKey(event) {
      if (event.key === "Escape") close();
    }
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
      var cta = panel.querySelector(".cta");
      cta.href = config.ctaUrl;
      cta.textContent = config.ctaLabel;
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
    var query = new URLSearchParams({ limit: "12" });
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
    var query = new URLSearchParams({ limit: "8" });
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

  var mounts = {
    "ds-job-map": mountMap,
    "ds-neighborhood-widget": mountNeighborhood,
    "ds-job-carousel": mountCarousel,
    "ds-seo-jobs": mountSeo,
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
  window.setTimeout(function () { observer.disconnect(); }, 15000);
})();
