package ng.siteproof.inspector;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AlertDialog;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.location.LocationManagerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * SiteProof Inspector. Hosts the inspector phone app from the SiteProof server and adds what a
 * plain browser tab can't: a clean sign-in on every launch, a location check that sends the
 * inspector to the phone's location settings, and real Android notifications.
 * The inspection rules themselves (60-second sign-out, location gate, 300 m photo check)
 * stay on the server and in the web app, so the Android app and the web app always agree.
 */
public class MainActivity extends BridgeActivity {

    private static final String PREFS = "siteproof";
    private static final String ASKED_NOTIFY = "asked_notify";

    private volatile String trustedOrigin = "";
    private volatile String currentOrigin = "";
    private boolean locationWasOff = false;
    private AlertDialog locationDialog;
    private String shim = "";

    private final ActivityResultLauncher<String> notifyPermission =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> sendNotifyResult());

    private final ActivityResultLauncher<String[]> startupPermissions =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), r -> {});

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        if (savedInstanceState == null) {
            // Sign in every time: a fresh launch never reuses an earlier session.
            CookieManager cm = CookieManager.getInstance();
            cm.removeSessionCookies(null);
            cm.removeAllCookies(null);
            cm.flush();
        }
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        Notifier.createChannel(this);
        trustedOrigin = originOf(getBridge().getServerUrl());
        shim = readAsset("siteproof-shim.js");

        WebView web = getBridge().getWebView();
        web.addJavascriptInterface(new NativeBridge(this), "SiteProofNative");
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) && !trustedOrigin.isEmpty()) {
            WebViewCompat.addDocumentStartJavaScript(web, shim, Collections.singleton(trustedOrigin));
        }
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageStarted(WebView webView) {
                currentOrigin = originOf(webView.getUrl());
            }

            @Override
            public void onPageLoaded(WebView webView) {
                currentOrigin = originOf(webView.getUrl());
                // Older WebViews without document-start scripts get the shim once the page loads.
                if (isTrustedPage()) webView.evaluateJavascript(shim, null);
            }

            @Override
            public void onReceivedError(WebView webView) {
                if (!isOnline()) showOffline();
            }
        });

        if (savedInstanceState == null) askStartupPermissions();
    }

    @Override
    public void onResume() {
        super.onResume();
        checkLocation();
    }

    // ---- Location -------------------------------------------------------------------------

    boolean isLocationOn() {
        LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        return lm != null && LocationManagerCompat.isLocationEnabled(lm);
    }

    private void checkLocation() {
        if (isLocationOn()) {
            if (locationDialog != null) locationDialog.dismiss();
            if (locationWasOff) {
                locationWasOff = false;
                // The web app shows "Turn on location" until it gets a fix; reload so it tries again.
                getBridge().getWebView().reload();
            }
            return;
        }
        locationWasOff = true;
        if (locationDialog != null && locationDialog.isShowing()) return;
        locationDialog = new AlertDialog.Builder(this)
                .setTitle(R.string.location_title)
                .setMessage(R.string.location_message)
                .setCancelable(false)
                .setPositiveButton(R.string.location_open, (d, w) -> openLocationSettings())
                .setNegativeButton(R.string.location_close, (d, w) -> finish())
                .show();
    }

    void openLocationSettings() {
        startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
    }

    // ---- Connection -----------------------------------------------------------------------

    private AlertDialog offlineDialog;

    private boolean isOnline() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void showOffline() {
        if (offlineDialog != null && offlineDialog.isShowing()) return;
        offlineDialog = new AlertDialog.Builder(this)
                .setTitle(R.string.offline_title)
                .setMessage(R.string.offline_message)
                .setCancelable(false)
                .setPositiveButton(R.string.offline_retry, (d, w) -> {
                    if (isOnline()) getBridge().getWebView().loadUrl(getBridge().getServerUrl());
                    else showOffline();
                })
                .show();
    }

    // ---- Permissions ----------------------------------------------------------------------

    private void askStartupPermissions() {
        boolean fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean cam = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
        if (fine && cam) return;
        startupPermissions.launch(new String[] {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.CAMERA
        });
    }

    String notificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
                return NotificationManagerCompat.from(this).areNotificationsEnabled() ? "granted" : "denied";
            }
            return prefs().getBoolean(ASKED_NOTIFY, false) ? "denied" : "default";
        }
        return NotificationManagerCompat.from(this).areNotificationsEnabled() ? "granted" : "denied";
    }

    void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            boolean asked = prefs().getBoolean(ASKED_NOTIFY, false);
            if (!asked || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
                prefs().edit().putBoolean(ASKED_NOTIFY, true).apply();
                notifyPermission.launch(Manifest.permission.POST_NOTIFICATIONS);
                return;
            }
        }
        if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            // Android won't ask again; take the inspector to this app's notification settings.
            Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            startActivity(i);
        }
        sendNotifyResult();
    }

    @SuppressLint("NewApi")
    private void sendNotifyResult() {
        String state = notificationPermission();
        getBridge().getWebView().evaluateJavascript(
                "window.__spNotifyPermission && window.__spNotifyPermission('" + state + "')", null);
    }

    // ---- Helpers --------------------------------------------------------------------------

    boolean isTrustedPage() {
        return !trustedOrigin.isEmpty() && trustedOrigin.equals(currentOrigin);
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private static String originOf(String url) {
        if (url == null) return "";
        Uri u = Uri.parse(url);
        if (u.getScheme() == null || u.getHost() == null) return "";
        String o = u.getScheme() + "://" + u.getHost();
        return u.getPort() > 0 ? o + ":" + u.getPort() : o;
    }

    private String readAsset(String name) {
        try (InputStream in = getAssets().open(name); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return "";
        }
    }
}
