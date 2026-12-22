// Offline support for the hosted web build only. The Android app and the
// single-file preview never load this file.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("./sw.js").catch(function () {
      // Bocal still works online without it.
    });
  });
}
