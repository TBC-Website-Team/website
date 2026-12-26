/* Thatcham Baptist Church — demo interactions
   Small, dependency-free. Progressive enhancement only. */
(function () {
  "use strict";

  /* ---- Current year in footer ---- */
  function setCurrentYear(root) {
    root.querySelectorAll("[data-year]").forEach(function (el) {
      el.textContent = new Date().getFullYear();
    });
  }
  setCurrentYear(document);

  function normalizePagePath(path) {
    var normalized = path.replace(/\/index\.html$/i, "/").replace(/\.html$/i, "");
    normalized = normalized.replace(/\/+$/, "");
    return normalized || "/";
  }

  function initializeNavigation(root) {
    var currentPath = normalizePagePath(window.location.pathname);
    root.querySelectorAll("[data-nav-only]").forEach(function (link) {
      var onlyPath = normalizePagePath(new URL(link.getAttribute("data-nav-only"), document.baseURI).pathname);
      if (onlyPath !== currentPath) link.remove();
    });
    root.querySelectorAll("a[data-nav-link][href]").forEach(function (link) {
      var target = new URL(link.getAttribute("href"), document.baseURI);
      if (target.origin === window.location.origin && normalizePagePath(target.pathname) === currentPath) {
        link.setAttribute("aria-current", "page");
      }
    });
  }

  /* ---- Mobile nav drawer ---- */
  var toggle = document.querySelector(".nav-toggle");
  var drawer = document.getElementById("mobile-nav");
  if (toggle && drawer) {
    toggle.addEventListener("click", function () {
      var open = drawer.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    drawer.addEventListener("click", function (event) {
      if (event.target instanceof Element && event.target.closest("a")) {
        drawer.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* ---- Scroll-in reveal ---- */
  var revealObserver = null;
  if ("IntersectionObserver" in window) {
    revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
  }

  function observeReveals(root) {
    root.querySelectorAll(".reveal").forEach(function (el) {
      if (revealObserver) revealObserver.observe(el);
      else el.classList.add("in");
    });
  }
  observeReveals(document);

  /* ---- Shared HTML includes ---- */
  document.querySelectorAll("[data-include]").forEach(function (container) {
    var path = container.getAttribute("data-include");
    var url = new URL(path, document.baseURI);
    if (window.ASSET_VERSION) url.searchParams.set("v", window.ASSET_VERSION);
    fetch(url.href).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.text();
    }).then(function (html) {
      if (!html.trim()) throw new Error("The included file is empty");
      container.innerHTML = html;
      setCurrentYear(container);
      initializeNavigation(container);
      container.removeAttribute("aria-busy");
      observeReveals(container);
      document.dispatchEvent(new Event("tbc:include-loaded"));
    }).catch(function (error) {
      container.removeAttribute("aria-busy");
      container.setAttribute("role", "alert");
      container.textContent = "This content could not be loaded. Please try again later.";
      console.error("[includes] Failed to load " + path, error);
    });
  });

  /* ---- What's On day filter ---- */
  var filterBtns = document.querySelectorAll(".filter-btn");
  var dayGroups = document.querySelectorAll(".day-group");
  if (filterBtns.length && dayGroups.length) {
    filterBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var day = btn.getAttribute("data-day");
        filterBtns.forEach(function (b) { b.classList.remove("active"); });
        btn.classList.add("active");
        dayGroups.forEach(function (group) {
          var show = day === "all" || group.getAttribute("data-day") === day;
          group.style.display = show ? "" : "none";
        });
      });
    });
  }

  /* ---- Demo form: no backend, show a gentle confirmation ---- */
  document.querySelectorAll("form[data-demo]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var note = form.querySelector(".form-result");
      if (note) {
        note.hidden = false;
        note.textContent = "Thank you! This is a demo form — in the live site this would send your message to the welcome team. We'd love to see you soon.";
        note.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      form.reset();
    });
  });

  /* ---- Hash anchor scroll fixer (accounts for sticky header) ---- */
  function adjustHashScroll() {
    if (!location.hash) return;
    var id = location.hash.slice(1);
    if (!id) return;
    var header = document.querySelector('.site-header');
    var headerHeight = header ? header.offsetHeight : 0;
    // Prefer targets inside the weekly rhythm section to avoid matching feed-generated anchors
    var rhythm = document.querySelector('[aria-labelledby="rhythm-h"]');
    var el = null;
    if (rhythm) {
      try { el = rhythm.querySelector('#' + CSS.escape(id)); } catch (e) { el = null; }
    }
    // Fallback to any element with the id on the page
    if (!el) el = document.getElementById(id);
    if (!el) return;
    // Debug logging to help identify incorrect targets when navigating from another page
    try {
      console.debug('[hash-scroll] id=', id, 'foundInRhythm=', !!rhythm && !!rhythm.querySelector && !!rhythm.querySelector('#' + CSS.escape(id)), 'finalEl=', el, 'text=', (el.textContent || '').trim().slice(0,120));
    } catch (e) { console.debug('[hash-scroll] id=', id, 'finalEl=', el); }
    // If this element is inside a day-group, prefer scrolling to the day-group
    var dayGroup = el.closest && el.closest('.day-group');
    var scrollEl = dayGroup || el;
    // Allow layout to settle; sometimes fonts/images or feed injection shift content.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        var top = scrollEl.getBoundingClientRect().top + window.pageYOffset - headerHeight - 24;
        window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
      });
    });
  }

  window.addEventListener('load', adjustHashScroll);
  window.addEventListener('hashchange', function () { setTimeout(adjustHashScroll, 0); });
  document.addEventListener('tbc:include-loaded', function () { setTimeout(adjustHashScroll, 50); });
  // Re-run adjust after the feed renders (the feed inserts content above the rhythm)
  document.addEventListener('tbc:feed-rendered', function () { setTimeout(adjustHashScroll, 50); });
})();
