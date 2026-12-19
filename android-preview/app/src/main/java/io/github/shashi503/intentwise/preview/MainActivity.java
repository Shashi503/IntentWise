package io.github.shashi503.intentwise.preview;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Collections;

public class MainActivity extends Activity {
    // Keep the v0.1/v0.2 origin so upgrading retains the phone's local journal.
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String PAGE = ORIGIN + "/index.html";
    private static final int SAVE_BACKUP = 1, READ_BACKUP = 2;
    private static final String POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        + "img-src 'self' data:; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; "
        + "connect-src https://identitytoolkit.googleapis.com https://securetoken.googleapis.com "
        + "https://*.firebasedatabase.app wss://*.firebasedatabase.app https://*.firebaseio.com wss://*.firebaseio.com";
    private WebView web;
    private GoogleLogin google;
    private String pendingBackup;
    private ValueCallback<Uri[]> pendingRead;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout layout = new FrameLayout(this);
        layout.setBackgroundColor(Color.rgb(24, 40, 36));
        web = new WebView(this);
        layout.addView(web);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            layout.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(layout);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDomStorageEnabled(true);
        // Required by the bundled React app. No third-party frames or scripts are allowed.
        settings.setJavaScriptEnabled(true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                if (!trustedPage() || pendingRead != null) return false;
                pendingRead = callback;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json"), READ_BACKUP);
                } catch (ActivityNotFoundException unavailable) {
                    pendingRead = null;
                    callback.onReceiveValue(null);
                    message("No file picker is available.");
                }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String destination = request.getUrl().toString();
                if (request.hasGesture() && request.isForMainFrame()
                        && ("https://intent-wise-silk.vercel.app/privacy.html".equals(destination)
                            || "https://intent-wise-silk.vercel.app/delete-account.html".equals(destination))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (ActivityNotFoundException ignored) { message("Visit " + destination); }
                    return true;
                }
                if ("mailto".equals(request.getUrl().getScheme()) && request.hasGesture() && request.isForMainFrame()) {
                    try { startActivity(new Intent(Intent.ACTION_SENDTO, request.getUrl())); }
                    catch (ActivityNotFoundException ignored) { message("No email app is available."); }
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith(ORIGIN + "/")) {
                    String path = url.substring(ORIGIN.length() + 1);
                    if (path.matches("[a-zA-Z0-9_./-]+") && !path.contains("..")
                            && (!request.isForMainFrame() || PAGE.equals(url))) {
                        String type = path.endsWith(".js") ? "text/javascript" :
                            path.endsWith(".css") ? "text/css" : path.endsWith(".png") ? "image/png" :
                            path.endsWith(".webmanifest") ? "application/manifest+json" : "text/html";
                        try {
                            return new WebResourceResponse(type, "UTF-8", 200, "OK",
                                Collections.singletonMap("Content-Security-Policy", POLICY), getAssets().open(path));
                        } catch (IOException missing) { /* Never fall back to a remote app page. */ }
                    }
                } else if (!request.isForMainFrame() && "https".equals(request.getUrl().getScheme())) {
                    return null; // Network requests are further restricted by the document CSP.
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            google = new GoogleLogin(this);
            WebViewCompat.addWebMessageListener(web, "IntentWiseNative", Collections.singleton(ORIGIN),
                (view, event, origin, mainFrame, reply) -> {
                    if (!mainFrame || !"https".equals(origin.getScheme())
                            || !"appassets.androidplatform.net".equals(origin.getAuthority()) || !trustedPage()) return;
                    String command = event.getData();
                    if ("signIn".equals(command)) {
                        google.signIn(getString(R.string.web_client_id), (token, reason) -> {
                            if (!trustedPage()) return;
                            String response = token != null ? "{\"token\":" + JSONObject.quote(token) + "}"
                                : "{\"error\":" + JSONObject.quote(reason) + "}";
                            reply.postMessage(response);
                        });
                    } else if ("signOut".equals(command)) {
                        google.clear();
                    } else if (command != null && command.startsWith("{") && pendingBackup == null) {
                        try {
                            String json = new JSONObject(command).getString("export");
                            if ("intentwise-1".equals(new JSONObject(json).getString("format"))) confirmExport(json);
                        } catch (JSONException invalid) { message("Unable to export this journal."); }
                    }
                });
        }
        web.loadUrl(PAGE);
    }

    private boolean trustedPage() {
        return !isDestroyed() && !isFinishing() && web != null && PAGE.equals(web.getUrl());
    }

    private void confirmExport(String json) {
        new AlertDialog.Builder(this)
            .setTitle("Export journal?")
            .setMessage("This JSON file contains your entries in plain text. Choose a private location.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Choose location", (dialog, which) -> {
                pendingBackup = json;
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, "intentwise-" + LocalDate.now() + ".json");
                try { startActivityForResult(save, SAVE_BACKUP); }
                catch (ActivityNotFoundException unavailable) {
                    pendingBackup = null;
                    message("No file picker is available.");
                }
            }).show();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        boolean valid = uri != null && "content".equals(uri.getScheme());
        if (request == READ_BACKUP && pendingRead != null) {
            ValueCallback<Uri[]> callback = pendingRead;
            pendingRead = null;
            callback.onReceiveValue(valid && trustedPage() ? new Uri[]{uri} : null);
        } else if (request == SAVE_BACKUP) {
            String json = pendingBackup;
            pendingBackup = null;
            if (!valid) return;
            if (json == null) { message("Export interrupted. Please retry."); return; }
            new Thread(() -> {
                try (OutputStream output = getContentResolver().openOutputStream(uri)) {
                    if (output == null) throw new IOException();
                    output.write(json.getBytes(StandardCharsets.UTF_8));
                } catch (IOException | RuntimeException error) {
                    runOnUiThread(() -> message("Couldn’t save this file."));
                    return;
                }
                runOnUiThread(() -> message("Journal exported."));
            }).start();
        }
    }

    @Override protected void onDestroy() {
        if (pendingRead != null) pendingRead.onReceiveValue(null);
        web.destroy();
        web = null;
        super.onDestroy();
    }

    private void message(String text) {
        if (!isDestroyed() && !isFinishing()) Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }
}
