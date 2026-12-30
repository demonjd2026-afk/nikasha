(function () {
  var saved = null;
  try { saved = localStorage.getItem("nikasha-theme"); } catch (e) { /* storage is off */ }
  var dark = saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
