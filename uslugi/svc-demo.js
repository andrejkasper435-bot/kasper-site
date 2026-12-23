// Галерея демо для страниц услуг: /uslugi/<услуга>/demo
// Данные лежат в demo.json рядом со страницей. Если файла нет — показываем заглушку.
(function () {
  var body = document.body;
  var src = body.getAttribute("data-demo") || "demo.json";
  var box = document.getElementById("demo-list");
  var placeholder = document.getElementById("demo-placeholder");
  if (!box) return;

  function esc(s) {
    return String(s === undefined || s === null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function render(items) {
    if (!items || !items.length) {
      if (placeholder) placeholder.hidden = false;
      return;
    }
    if (placeholder) placeholder.hidden = true;
    var html = "";
    items.forEach(function (it) {
      html += '<div class="demo-card">';
      if (it.video) {
        html += '<video controls preload="metadata" playsinline';
        if (it.poster) html += ' poster="' + esc(it.poster) + '"';
        html += ' src="' + esc(it.video) + '"></video>';
      } else if (it.poster) {
        html += '<img src="' + esc(it.poster) + '" alt="' + esc(it.title) + '" style="width:100%;border-radius:12px">';
      }
      html += "<b>" + esc(it.title) + "</b>";
      if (it.desc) html += "<p>" + esc(it.desc) + "</p>";
      if (it.tags && it.tags.length) {
        html += '<div class="demo-tags">';
        it.tags.forEach(function (t) { html += "<span>" + esc(t) + "</span>"; });
        html += "</div>";
      }
      html += "</div>";
    });
    box.innerHTML = html;
  }

  fetch(src, { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("no demo"); return r.json(); })
    .then(function (d) { render(d.items || d); })
    .catch(function () { if (placeholder) placeholder.hidden = false; });
})();
