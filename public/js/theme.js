(function () {
  var KEY = 'gps.theme';
  function get() {
    try {
      var v = localStorage.getItem(KEY);
      return v === 'dark' ? 'dark' : 'light';
    } catch (e) {
      return 'light';
    }
  }
  function apply(theme) {
    var t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#1B1511' : '#F5EAD8');
  }
  function set(theme) {
    var t = theme === 'dark' ? 'dark' : 'light';
    try { localStorage.setItem(KEY, t); } catch (e) {}
    apply(t);
    window.dispatchEvent(new CustomEvent('gps-theme-change', { detail: { theme: t } }));
    return t;
  }
  function toggle() {
    return set(get() === 'dark' ? 'light' : 'dark');
  }
  apply(get());
  window.gpsTheme = { get: get, set: set, apply: apply, toggle: toggle };
})();
