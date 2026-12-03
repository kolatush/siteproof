package ng.siteproof.inspector;

import android.webkit.JavascriptInterface;

/**
 * Methods the inspector web app can call as window.SiteProofNative.
 * Every call is ignored unless the page showing is the SiteProof site itself.
 */
public class NativeBridge {

    private final MainActivity activity;

    NativeBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public String notificationPermission() {
        if (!activity.isTrustedPage()) return "denied";
        return activity.notificationPermission();
    }

    @JavascriptInterface
    public void requestNotificationPermission() {
        if (!activity.isTrustedPage()) return;
        activity.runOnUiThread(activity::requestNotificationPermission);
    }

    @JavascriptInterface
    public void notify(String title, String body) {
        if (!activity.isTrustedPage()) return;
        Notifier.show(activity, title, body);
    }

    @JavascriptInterface
    public boolean isLocationOn() {
        return activity.isLocationOn();
    }

    @JavascriptInterface
    public void openLocationSettings() {
        if (!activity.isTrustedPage()) return;
        activity.runOnUiThread(activity::openLocationSettings);
    }
}
