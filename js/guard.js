// Runs before the app itself (plain old script, no modules, so it works even when the app can't start).
// If the app doesn't start, for example because an update was half downloaded, it clears the downloaded
// files and tries once more by itself. If that fails too, people see what to do instead of a blank page.
// The block list and history are never touched.
(function () {
  var started = false, shown = false;
  function flag(v) { try { if (v === undefined) return sessionStorage.getItem('okay2eat.retry'); if (v) sessionStorage.setItem('okay2eat.retry', v); else sessionStorage.removeItem('okay2eat.retry'); } catch (e) { return '1'; } }

  window.okay2eatStarted = function () {
    started = true; flag('');
    var el = document.getElementById('crash'); if (el) el.parentNode.removeChild(el);
  };

  // Fetch everything fresh, but only when the site can be reached: offline, the saved files are all we have.
  function freshStart() {
    fetch('healthz', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('unreachable');
      var jobs = [];
      if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
      if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (x) { return x.unregister(); })); }));
      return Promise.all(jobs);
    }).catch(function () {}).then(function () { location.reload(); });
  }

  function failed(slow) {
    if (started || shown) return;
    shown = true;
    if (slow !== true && !flag() && navigator.onLine !== false) { flag('1'); freshStart(); return; }
    function show() {
      if (started) return;
      var d = document.createElement('div');
      d.id = 'crash'; d.setAttribute('role', 'alert');
      d.innerHTML = '<div><h1>Okay2Eat didn’t start</h1><p>Your block list is safe. Check your connection and try again. If it keeps happening, update your phone’s browser.</p><button class="btn wide-btn" type="button">Try again</button></div>';
      d.querySelector('button').onclick = freshStart;
      document.body.appendChild(d);
    }
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }

  // Script files that fail to load don't bubble, hence the capture flag.
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && t.tagName !== 'SCRIPT') return; // a picture that didn't load
    if (t && t.src && t.src.indexOf(location.origin) !== 0) return;
    if (t && t.src && t.src.indexOf('barcode-detector') >= 0) return; // the app runs without it
    failed();
  }, true);
  setTimeout(function () { failed(true); }, 20000); // may just be a slow connection: the message goes away once it starts
})();
