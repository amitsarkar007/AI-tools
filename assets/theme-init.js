(function () {
  try {
    var t = localStorage.getItem('nexus-theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) {}
  document.documentElement.className += ' js';
})();
