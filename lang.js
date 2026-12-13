// Language switcher. Works on any sub-path (e.g. /buildnplay-site/) because it finds the
// site root from this script's own URL instead of assuming "/".
(function () {
  var me = document.currentScript;
  if (!me) return;
  var root = me.src.replace(/lang\.js(\?.*)?$/, '');
  var here = location.href.split('#')[0].split('?')[0];
  var rel = here.indexOf(root) === 0 ? here.slice(root.length) : '';

  var m = rel.match(/^(en|ja|zh)\//);
  var currentLang = m ? m[1] : 'ko';
  var page = rel.replace(/^(en|ja|zh)\//, '');
  if (!/\.html$/.test(page) || page === 'index.html') page = '';

  var langs = [
    { code: 'ko', label: '한국어', base: '' },
    { code: 'en', label: 'English', base: 'en/' },
    { code: 'ja', label: '日本語', base: 'ja/' },
    { code: 'zh', label: '中文', base: 'zh/' }
  ];

  var summary = document.querySelector('.langs > summary');
  var cur = langs.filter(function (l) { return l.code === currentLang; })[0];
  if (summary && cur) summary.textContent = cur.label;

  var ul = document.querySelector('.langs ul');
  if (!ul) return;
  while (ul.firstChild) ul.removeChild(ul.firstChild);
  langs.forEach(function (l) {
    if (l.code === currentLang) return;
    var li = document.createElement('li');
    var a = document.createElement('a');
    a.href = root + l.base + page;
    a.hreflang = l.code === 'zh' ? 'zh-Hans' : l.code;
    a.lang = a.hreflang;
    a.textContent = l.label;
    li.appendChild(a);
    ul.appendChild(li);
  });
})();
