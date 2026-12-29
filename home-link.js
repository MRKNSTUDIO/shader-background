// The way back to the overview of all tools. In the HTML the link is hidden. It shows only where this page really lies
// below that overview: a file tools-start.svg lies next to it. Opened from the repo or on another website: no link.
(function () {
  "use strict";
  var link = document.querySelector("[data-home]");
  var up = link.dataset.home, folders = location.pathname.split("/").length - 2;
  if (!/^https?:$/.test(location.protocol) || folders < up.split("../").length - 1) return;
  link.href = up;
  fetch(link.href + "tools-start.svg", { method: "HEAD" }).then(function (r) {
    link.hidden = !(r.ok && /svg/.test(r.headers.get("content-type")));
  }, function () {});
})();
