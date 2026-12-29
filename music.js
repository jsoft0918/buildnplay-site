// Background music for the home pages: a Web Audio loop with a mute button and volume at the bottom right.
(function () {
  var root = new URL('.', document.currentScript.src);
  var lang = document.documentElement.lang.slice(0, 2);
  var t = ({
    ko: { on: '음악 켜기', off: '음악 끄기', volume: '음악 크기' },
    en: { on: 'Turn music on', off: 'Turn music off', volume: 'Music volume' },
    ja: { on: 'おんがくを ながす', off: 'おんがくを とめる', volume: 'おんがくの おおきさ' },
    zh: { on: '打开音乐', off: '关闭音乐', volume: '音乐音量' }
  })[lang] || { on: 'Turn music on', off: 'Turn music off', volume: 'Music volume' };
  var AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;

  // The file holds the 32 s loop with a second of wrap-around at each end, so MP3 padding cannot reach the seam.
  var LOOP_START = 0.5, LOOP_END = 32.5, FADE = 1.5;
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  var volume = 50, muted = false;
  try {
    var stored = JSON.parse(sessionStorage.getItem('music'));
    if (stored) { volume = Math.min(100, Math.max(0, Number(stored.v) || 0)); muted = !!stored.m; }
  } catch (error) { /* no storage */ }

  var context, fade, duck, level, source, loading = false, asked = false;
  var pageLoaded = document.readyState === 'complete';
  var demoBusy = false, jingleTimer = 0, jingling = false;

  var box = document.createElement('div');
  box.className = 'music';
  box.innerHTML = '<button type="button" class="music-btn">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>' +
    '<path class="waves" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>' +
    '<path class="cross" d="m16 9.5 5 5m0-5-5 5"/></svg></button>' +
    '<div class="music-panel"><input type="range" min="0" max="100" step="5"></div>';
  var button = box.firstChild, slider = box.lastChild.firstChild;
  slider.setAttribute('aria-label', t.volume);

  function silent() { return muted || volume === 0; }

  // off: muted (or not asked for yet on a data saver); wait: the browser wants a tap first; on: playing.
  function state() {
    if (silent() || (saveData && !asked)) return 'off';
    return source && context.state === 'running' ? 'on' : 'wait';
  }

  function show() {
    var now = state();
    box.setAttribute('data-state', now);
    button.setAttribute('aria-label', now === 'on' ? t.off : t.on);
    slider.value = muted ? 0 : volume;
    slider.style.setProperty('--fill', slider.value + '%');
  }

  function save() {
    try { sessionStorage.setItem('music', JSON.stringify({ v: volume, m: muted })); } catch (error) { /* no storage */ }
  }

  function setup() {
    if (context) return;
    context = new AudioContext();
    fade = context.createGain();
    duck = context.createGain();
    level = context.createGain();
    level.gain.value = volume / 100;
    fade.connect(duck).connect(level).connect(context.destination);
    context.onstatechange = show;
    applyDuck();
  }

  function load() {
    if (source || loading || !pageLoaded) return;
    loading = true;
    fetch(new URL('audio/music-loop.mp3?v=1', root))
      .then(function (response) {
        if (!response.ok) throw new Error('music ' + response.status);
        return response.arrayBuffer();
      })
      .then(function (data) {
        return new Promise(function (done, failed) { context.decodeAudioData(data, done, failed); });
      })
      .then(function (buffer) {
        loading = false;
        source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = LOOP_START;
        source.loopEnd = LOOP_END;
        source.connect(fade);
        fadeIn();
        // A suspended context holds its clock, so the fade is still there when it starts.
        source.start(0, LOOP_START);
        show();
      })
      .catch(function (error) { loading = false; console.warn(error); });
  }

  function fadeIn() {
    var now = context.currentTime;
    fade.gain.cancelScheduledValues(now);
    fade.gain.setValueAtTime(0, now);
    fade.gain.linearRampToValueAtTime(1, now + FADE);
  }

  // Called inside gestures: iOS only lets resume() through there.
  function start() {
    if (silent() || document.hidden || trailerOn()) return;
    setup();
    if (context.state !== 'running') context.resume().then(show, function () {});
    load();
    show();
  }

  // About 6 dB down while a toy is being played, and further under the completion jingle.
  function applyDuck() {
    if (!context) return;
    var target = (demoBusy ? 0.5 : 1) * (jingling ? 0.45 : 1);
    duck.gain.setTargetAtTime(target, context.currentTime, 0.12);
  }

  function setMuted(on) {
    muted = on;
    if (!on && volume === 0) volume = 50;
    if (on) {
      if (context) context.suspend().catch(function () {});
    } else {
      asked = true;
      if (context) { level.gain.value = volume / 100; if (source) fadeIn(); }
      start();
    }
    save();
    show();
  }

  // ---------- control ----------

  // How the control was last used. A phone keeps :hover after a tap, so the mouse is tracked by hand.
  var closeTimer = 0, used = 'key', hovering = false;
  function hold() { open(used !== 'key' && !(used === 'mouse' && hovering)); }
  function open(forAWhile) {
    clearTimeout(closeTimer);
    box.classList.add('open');
    if (forAWhile) closeTimer = setTimeout(close, 4000);
  }
  function close() {
    clearTimeout(closeTimer);
    box.classList.remove('open');
  }
  box.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { hovering = true; open(); } });
  box.addEventListener('pointerleave', function (e) {
    if (e.pointerType !== 'mouse') return;
    hovering = false;
    if (!box.querySelector(':focus-visible')) { clearTimeout(closeTimer); closeTimer = setTimeout(close, 400); }
  });
  box.addEventListener('pointerdown', function (e) { used = e.pointerType; });
  box.addEventListener('keydown', function () { used = 'key'; });
  box.addEventListener('focusin', function (e) { if (e.target.matches(':focus-visible')) open(); });
  box.addEventListener('focusout', function (e) { if (!box.contains(e.relatedTarget) && !hovering) close(); });
  box.addEventListener('keydown', function (e) { if (e.key === 'Escape') { button.focus(); close(); } });
  document.addEventListener('pointerdown', function (e) { if (!box.contains(e.target)) close(); });

  button.addEventListener('click', function () {
    setMuted(state() === 'on');
    hold();
  });
  slider.addEventListener('input', function () {
    volume = Number(slider.value);
    muted = volume === 0;
    asked = true;
    if (context) level.gain.value = volume / 100;
    if (muted) { if (context) context.suspend().catch(function () {}); } else start();
    hold();
    save();
    show();
  });

  // ---------- first gesture, tab, demo ----------

  // Any gesture on the page or inside the demo starts it. The control handles its own.
  function gesture(e) {
    if (box.contains(e.target) || (saveData && !asked) || e.key === 'Escape') return;
    if (!context || context.state !== 'running') start();
  }
  function listen(target) {
    ['pointerup', 'touchend', 'click', 'keydown'].forEach(function (type) {
      target.addEventListener(type, gesture, { capture: true, passive: true });
    });
  }
  listen(document);

  var frame = document.querySelector('.demo-frame');
  function listenDemo() {
    try { if (frame.contentDocument) listen(frame.contentDocument); } catch (error) { /* not ours */ }
    place();
  }
  if (frame) {
    frame.addEventListener('load', listenDemo);
    listenDemo();
  }

  window.addEventListener('message', function (e) {
    if (!frame || e.origin !== location.origin || e.source !== frame.contentWindow || !e.data || !e.data.demo) return;
    var demo = e.data.demo;
    if (demo.state) demoBusy = demo.state !== 'choice';
    if (demo.state === 'choice' || demo.state === 'play') { clearTimeout(jingleTimer); jingling = false; }
    if (demo.jingle) {
      jingling = true;
      clearTimeout(jingleTimer);
      jingleTimer = setTimeout(function () { jingling = false; applyDuck(); }, Math.min(8, demo.jingle) * 1000);
    }
    applyDuck();
    place();
    setTimeout(place, 600);
  });

  // The trailer has its own music: stay quiet while it plays.
  var trailer = document.querySelector('.trailer');
  function trailerOn() { return !!trailer && !trailer.paused && !trailer.ended; }
  if (trailer) ['play', 'pause', 'ended'].forEach(function (type) {
    trailer.addEventListener(type, function () {
      if (!context) return;
      if (trailerOn()) context.suspend().catch(function () {});
      else if (!silent() && !document.hidden) context.resume().catch(function () {});
    });
  });

  document.addEventListener('visibilitychange', function () {
    if (!context) return;
    if (document.hidden || trailerOn()) context.suspend().catch(function () {});
    else if (!silent()) context.resume().catch(function () {});
  });

  // ---------- keep clear of the footer links and the demo's tray and buttons ----------

  var queued = false;
  function obstacles() {
    var rects = [];
    document.querySelectorAll('footer a').forEach(function (a) { rects.push(a.getBoundingClientRect()); });
    try {
      var doc = frame && frame.contentDocument, at = frame && frame.getBoundingClientRect();
      if (doc) {
        doc.querySelectorAll('#demo:not(.finished) #tray .panel, .card, .pill').forEach(function (el) {
          var r = el.getBoundingClientRect();
          if (r.width && r.height) rects.push({ left: at.left + r.left, right: at.left + r.right, top: at.top + r.top, bottom: at.top + r.bottom });
        });
      }
    } catch (error) { /* not ours */ }
    return rects;
  }
  function move() {
    queued = false;
    box.style.bottom = '';
    var base = box.getBoundingClientRect(), bottom = window.innerHeight - base.bottom, lift = 0;
    var rects = obstacles().sort(function (a, b) { return b.top - a.top; });
    for (var again = true; again;) {
      again = false;
      for (var i = 0; i < rects.length; i++) {
        var r = rects[i], top = base.top - lift, under = base.bottom - lift;
        if (r.right > base.left - 4 && r.left < base.right + 4 && r.bottom > top - 4 && r.top < under + 4) {
          lift = base.bottom - r.top + 8;
          again = true;
        }
      }
    }
    // Something too tall to clear: stay in the corner.
    if (lift && base.top - lift > 70) box.style.bottom = bottom + lift + 'px';
  }
  function place() {
    if (!queued) { queued = true; requestAnimationFrame(move); }
  }
  window.addEventListener('scroll', place, { passive: true });
  window.addEventListener('resize', place);

  function ready() {
    pageLoaded = true;
    place();
    if (silent() || saveData && !asked) return;
    // Try at once; if the browser refuses, the context stays suspended until a gesture.
    setup();
    context.resume().then(show, function () {});
    load();
  }

  document.body.appendChild(box);
  document.body.classList.add('has-music');
  show();
  if (pageLoaded) ready();
  else window.addEventListener('load', ready);
})();
