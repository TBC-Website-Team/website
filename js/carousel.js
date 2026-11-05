/* Photo carousel — loaded ONLY by who-we-are-preview.html.
   Dependency-free. Reads the photo list from the manifest built by
   scripts/build-carousel-manifest.mjs. The section stays hidden unless at
   least one usable photo loads. */
(function () {
  "use strict";

  var root = document.querySelector("[data-photo-carousel]");
  if (!root) return;

  var section = root.closest("section");
  var track = root.querySelector(".photo-carousel__track");
  var dotsEl = root.querySelector(".photo-carousel__dots");
  var prevBtn = root.querySelector(".photo-carousel__btn--prev");
  var nextBtn = root.querySelector(".photo-carousel__btn--next");
  var pauseBtn = root.querySelector(".photo-carousel__pause");
  var live = root.querySelector(".photo-carousel__live");

  var MIN_LONG_EDGE = 1000;                        // px; matches the build script
  var INTERVAL = parseInt(root.getAttribute("data-interval"), 10) || 4000;
  var PORTRAIT_MODE = root.getAttribute("data-portrait") || "fit"; // "fit" | "crop"
  // Reduced-motion users still get autoplay, but slides crossfade in place
  // instead of moving sideways ("fade" mode). Everyone else gets the slide.
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  function isFade() { return reduceMotion.matches; }

  var slides = [];          // [{ el, img, backdrop, src }]
  var index = 0;
  var timer = null;
  var state = { userPaused: false, hover: false, focus: false, touching: false, onScreen: true };
  var touchX = null;

  /* ---------- Load manifest ---------- */
  var url = root.getAttribute("data-manifest") + "?v=" + (window.ASSET_VERSION || Date.now());
  fetch(url, { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(build, function (err) {
      console.info("[carousel] No photo manifest (" + err.message + "). Run: node scripts/build-carousel-manifest.mjs");
    })
    .catch(function (err) { console.error("[carousel]", err); });

  function build(manifest) {
    var photos = (manifest && manifest.photos) || [];
    var skipped = ((manifest && manifest.skipped) || []).slice();

    // Belt and braces: re-check size in case the manifest was hand-edited.
    photos = photos.filter(function (p) {
      var ok = Math.max(p.width || 0, p.height || 0) >= MIN_LONG_EDGE;
      if (!ok) skipped.push({ file: p.src, width: p.width, height: p.height, reason: "below " + MIN_LONG_EDGE + "px (manifest)" });
      return ok;
    });
    reportSkipped(skipped);
    if (!photos.length) return;

    photos.forEach(function (p) { addSlide(p); });
    renumber();
    section.hidden = false;
    applyMode();
    loadAround(0);
    wire();
    sync();
  }

  function reportSkipped(list) {
    if (!list.length) return;
    console.groupCollapsed("[carousel] " + list.length + " photo(s) skipped");
    list.forEach(function (s) {
      console.warn(s.file + (s.width ? " (" + s.width + "×" + s.height + ")" : "") + " — " + s.reason);
    });
    console.groupEnd();
  }

  /* ---------- Slides ---------- */
  function addSlide(p) {
    var li = document.createElement("li");
    li.className = "photo-carousel__slide";
    li.setAttribute("role", "group");
    li.setAttribute("aria-roledescription", "slide");

    var img = document.createElement("img");
    img.className = "photo-carousel__img";
    img.alt = p.alt || "Life at Thatcham Baptist Church";
    img.decoding = "async";
    img.draggable = false;
    if (p.width && p.height) { img.width = p.width; img.height = p.height; }

    var slide = { el: li, img: img, backdrop: null, src: p.src };
    li.appendChild(img);
    if (p.height > p.width) setPortrait(slide, true);

    img.addEventListener("load", function () {
      // Browsers apply EXIF rotation, so natural size is the true orientation.
      var w = img.naturalWidth, h = img.naturalHeight;
      if (Math.max(w, h) < MIN_LONG_EDGE) {
        reportSkipped([{ file: p.src, width: w, height: h, reason: "below " + MIN_LONG_EDGE + "px (actual)" }]);
        return removeSlide(slide);
      }
      setPortrait(slide, h > w);
      img.classList.add("is-loaded");
    });
    img.addEventListener("error", function () {
      reportSkipped([{ file: p.src, reason: "failed to load" }]);
      removeSlide(slide);
    });

    track.appendChild(li);
    slides.push(slide);
  }

  function setPortrait(slide, portrait) {
    var fit = portrait && PORTRAIT_MODE === "fit";
    slide.el.classList.toggle("is-portrait", fit);
    if (fit && !slide.backdrop) {
      var b = document.createElement("img");
      b.className = "photo-carousel__backdrop";
      b.alt = "";
      b.setAttribute("aria-hidden", "true");
      b.decoding = "async";
      if (slide.img.getAttribute("src")) b.src = slide.img.src;
      slide.el.insertBefore(b, slide.img);
      slide.backdrop = b;
    } else if (!fit && slide.backdrop) {
      slide.backdrop.remove();
      slide.backdrop = null;
    }
  }

  function load(i) {
    var s = slides[i];
    if (!s || s.img.getAttribute("src")) return;
    s.img.src = s.src;
    if (s.backdrop) s.backdrop.src = s.src;
  }
  function loadAround(i) {
    var n = slides.length;
    if (!n) return;
    load(i); load((i + 1) % n); load((i - 1 + n) % n);
  }

  function removeSlide(slide) {
    var i = slides.indexOf(slide);
    if (i === -1) return;
    slides.splice(i, 1);
    slide.el.remove();
    if (!slides.length) { section.hidden = true; stop(); return; }
    renumber();
    goTo(Math.min(index, slides.length - 1), { instant: true });
  }

  function renumber() {
    var n = slides.length;
    dotsEl.innerHTML = "";
    slides.forEach(function (s, i) {
      s.el.setAttribute("aria-label", (i + 1) + " of " + n);
      var li = document.createElement("li");
      var b = document.createElement("button");
      b.type = "button";
      b.className = "photo-carousel__dot";
      b.setAttribute("aria-label", "Show photo " + (i + 1) + " of " + n);
      b.addEventListener("click", function () { userGo(i); });
      li.appendChild(b);
      dotsEl.appendChild(li);
    });
    root.classList.toggle("is-single", n < 2);
    markCurrent();
  }

  function markCurrent() {
    var dots = dotsEl.querySelectorAll(".photo-carousel__dot");
    for (var i = 0; i < dots.length; i++) {
      if (i === index) dots[i].setAttribute("aria-current", "true");
      else dots[i].removeAttribute("aria-current");
    }
    slides.forEach(function (s, i) {
      s.el.setAttribute("aria-hidden", i === index ? "false" : "true");
      s.el.classList.toggle("is-active", i === index);
    });
  }

  /* ---------- Navigation ---------- */
  function goTo(i, opts) {
    var n = slides.length;
    if (!n) return;
    index = ((i % n) + n) % n;
    loadAround(index);
    if (!isFade()) {
      var instant = opts && opts.instant;
      track.scrollTo({ left: index * track.clientWidth, behavior: instant ? "auto" : "smooth" });
    }
    markCurrent();   // in fade mode the .is-active class drives the crossfade
  }

  function userGo(i) {
    goTo(i);
    if (live) live.textContent = "Photo " + (index + 1) + " of " + slides.length;
    sync(); // restarts the countdown so a manual move gets a full interval
  }

  // Follow native swipes / trackpad scrolling.
  var rafPending = false;
  function onScroll() {
    if (rafPending || isFade()) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      var w = track.clientWidth || 1;
      var i = Math.round(track.scrollLeft / w);
      if (i !== index && i >= 0 && i < slides.length) {
        index = i;
        loadAround(index);
        markCurrent();
      }
    });
  }

  /* ---------- Slide vs fade mode ---------- */
  function applyMode() {
    root.classList.toggle("is-fade", isFade());
    if (!isFade()) track.scrollTo({ left: index * track.clientWidth, behavior: "auto" });
    markCurrent();
  }

  /* ---------- Autoplay ---------- */
  function canAutoplay() {
    return slides.length > 1 && !state.userPaused &&
      !state.hover && !state.focus && !state.touching && state.onScreen && !document.hidden;
  }
  function stop() { clearTimeout(timer); timer = null; }
  function sync() {
    stop();
    if (canAutoplay()) timer = setTimeout(function () { goTo(index + 1); sync(); }, INTERVAL);
    if (pauseBtn) pauseBtn.hidden = slides.length < 2;
  }

  /* ---------- Events ---------- */
  function wire() {
    track.addEventListener("scroll", onScroll, { passive: true });
    prevBtn.addEventListener("click", function () { userGo(index - 1); });
    nextBtn.addEventListener("click", function () { userGo(index + 1); });

    root.addEventListener("keydown", function (e) {
      var k = e.key;
      if (k === "ArrowLeft") userGo(index - 1);
      else if (k === "ArrowRight") userGo(index + 1);
      else if (k === "Home") userGo(0);
      else if (k === "End") userGo(slides.length - 1);
      else return;
      e.preventDefault();
    });

    root.addEventListener("mouseenter", function () { state.hover = true; sync(); });
    root.addEventListener("mouseleave", function () { state.hover = false; sync(); });
    root.addEventListener("focusin", function () { state.focus = true; sync(); });
    root.addEventListener("focusout", function (e) {
      if (!root.contains(e.relatedTarget)) { state.focus = false; sync(); }
    });
    track.addEventListener("touchstart", function (e) {
      state.touching = true;
      touchX = e.touches[0].clientX;
      sync();
    }, { passive: true });
    track.addEventListener("touchend", function (e) {
      state.touching = false;
      // Slide mode swipes natively via scroll-snap; fade mode has no scrolling,
      // so turn a horizontal swipe into prev/next (photos fade, nothing moves).
      if (isFade() && touchX !== null) {
        var dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 40) { userGo(dx < 0 ? index + 1 : index - 1); touchX = null; return; }
      }
      touchX = null;
      sync();
    }, { passive: true });
    track.addEventListener("touchcancel", function () { state.touching = false; touchX = null; sync(); }, { passive: true });

    if (pauseBtn) {
      pauseBtn.addEventListener("click", function () {
        state.userPaused = !state.userPaused;
        pauseBtn.setAttribute("aria-pressed", state.userPaused ? "true" : "false");
        pauseBtn.setAttribute("aria-label", state.userPaused ? "Play slideshow" : "Pause slideshow");
        sync();
      });
    }

    document.addEventListener("visibilitychange", sync);
    var onModeChange = function () { applyMode(); sync(); };
    if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", onModeChange);
    else if (reduceMotion.addListener) reduceMotion.addListener(onModeChange);

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        state.onScreen = entries[0].isIntersecting;
        sync();
      }, { threshold: 0.5 }).observe(root);
    }

    // Keep the current slide snapped after resizes / rotation.
    var resizeT;
    window.addEventListener("resize", function () {
      clearTimeout(resizeT);
      resizeT = setTimeout(function () { if (!isFade()) goTo(index, { instant: true }); }, 120);
    });
  }
})();
