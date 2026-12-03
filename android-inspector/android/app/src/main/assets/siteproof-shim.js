// Runs in the inspector web app inside the Android shell, before the page's own scripts.
// Android's WebView has no web Notification API, so this provides one backed by real
// Android notifications through window.SiteProofNative (see NativeBridge.java).
(function () {
  if (window.__spShim || !window.SiteProofNative) return;
  window.__spShim = true;
  var N = window.SiteProofNative, waiters = [];
  function SPNotification(title, opts) {
    opts = opts || {};
    this.title = String(title || "SiteProof");
    this.body = String(opts.body || "");
    try { N.notify(this.title, this.body); } catch (e) {}
  }
  SPNotification.prototype.close = function () {};
  SPNotification.prototype.addEventListener = function () {};
  SPNotification.prototype.removeEventListener = function () {};
  Object.defineProperty(SPNotification, "permission", {
    get: function () { try { return N.notificationPermission(); } catch (e) { return "default"; } }
  });
  SPNotification.requestPermission = function (cb) {
    return new Promise(function (resolve) {
      waiters.push(function (s) { if (typeof cb === "function") { try { cb(s); } catch (e) {} } resolve(s); });
      try { N.requestNotificationPermission(); } catch (e) { window.__spNotifyPermission("denied"); }
    });
  };
  window.__spNotifyPermission = function (s) { var w = waiters; waiters = []; w.forEach(function (f) { f(s); }); };
  try { Object.defineProperty(window, "Notification", { value: SPNotification, configurable: true, writable: true }); }
  catch (e) { window.Notification = SPNotification; }
})();
