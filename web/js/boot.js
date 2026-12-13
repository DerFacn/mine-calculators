// Classic (non-module) script: if the app modules fail to load (for example a
// stale copy cached by a browser or proxy), tell the user how to recover
// instead of leaving an empty page.
(function () {
  function check() {
    if (window.__appReady) return;
    var main = document.getElementById('main');
    if (!main || main.childElementCount) return;
    var uk = /^uk/i.test(navigator.language || '');
    main.innerHTML =
      '<div class="notice bad boot-error"><div>' +
      (uk
        ? '<b>Не вдалося завантажити сайт.</b><br>Найчастіше це застарілі файли в кеші. Оновіть сторінку з очищенням кешу: <b>Ctrl+F5</b> (macOS: <b>Cmd+Shift+R</b>). Якщо сайт стоїть за Nginx Proxy Manager, вимкніть для нього «Cache Assets».'
        : '<b>The site failed to load.</b><br>This is usually stale files in a cache. Reload without cache: <b>Ctrl+F5</b> (macOS: <b>Cmd+Shift+R</b>). If the site is behind Nginx Proxy Manager, turn off "Cache Assets" for it.') +
      '</div></div>';
  }
  window.addEventListener('load', function () { setTimeout(check, 2500); });
})();
