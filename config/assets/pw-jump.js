/* List -> Poster Wall jump delegation (loaded via document.head, once per page).
 * Page content is injected via innerHTML after fetch, so inline <script> in
 * widget templates never executes. This file is included in <head> instead:
 * its document-level listener registers before content arrives and survives. */
document.addEventListener("click", function (e) {
  var a = e.target.closest && e.target.closest("a[data-pw-tab]");
  if (!a) return;
  e.preventDefault();
  var btn = document.querySelectorAll(".widget-group-title")[parseInt(a.getAttribute("data-pw-tab"), 10)];
  if (btn) { btn.scrollIntoView({ block: "start" }); btn.click(); }
});
