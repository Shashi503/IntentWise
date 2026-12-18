package io.github.shashi503.intentwise.preview;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

public class MainActivity extends Activity {
    private static final String ROOT = "https://appassets.androidplatform.net/";
    private static final String PAGE = ROOT + "index.html";
    private static final String ONLINE = "https://intent-wise-silk.vercel.app/";
    private static final int SAVE_BACKUP = 1;
    private WebView web;
    private Button exportButton;
    private boolean loaded;
    private Uri pendingExport;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setBackgroundColor(Color.rgb(24, 40, 36));
        web = new WebView(this);
        layout.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));

        LinearLayout bar = new LinearLayout(this);
        exportButton = action("Export data", v -> confirmExport());
        exportButton.setEnabled(false);
        bar.addView(exportButton);
        bar.addView(action("Open online", v -> openOnline()));
        layout.addView(bar);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            layout.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                bar.setVisibility(insets.isVisible(WindowInsets.Type.ime()) ? View.GONE : View.VISIBLE);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(layout);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                loaded = PAGE.equals(url);
                exportButton.setEnabled(loaded);
                if (loaded && pendingExport != null) exportTo(pendingExport);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if ("mailto".equals(request.getUrl().getScheme()) && request.hasGesture()) {
                    try { startActivity(new Intent(Intent.ACTION_SENDTO, request.getUrl())); }
                    catch (ActivityNotFoundException ignored) {}
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (!url.startsWith(ROOT)) return null;
                String path = url.substring(ROOT.length());
                if (!path.matches("[a-zA-Z0-9_./-]+") || path.contains("..")) return null;
                String type = path.endsWith(".js") ? "text/javascript" :
                    path.endsWith(".css") ? "text/css" : path.endsWith(".png") ? "image/png" :
                    path.endsWith(".webmanifest") ? "application/manifest+json" : "text/html";
                try { return new WebResourceResponse(type, "UTF-8", getAssets().open(path)); }
                catch (IOException missing) { return null; }
            }
        });
        web.loadUrl(PAGE);
    }

    private Button action(String label, View.OnClickListener listener) {
        Button button = new Button(this, null, android.R.attr.borderlessButtonStyle);
        button.setAllCaps(false);
        button.setText(label);
        button.setTextColor(Color.rgb(237, 244, 237));
        button.setMinHeight(Math.round(48 * getResources().getDisplayMetrics().density));
        button.setOnClickListener(listener);
        button.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        return button;
    }

    private void openOnline() {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(ONLINE)).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException unavailable) {
            message("Open " + ONLINE + " in your browser.");
        }
    }

    private void confirmExport() {
        new AlertDialog.Builder(this)
            .setTitle("Export preview data?")
            .setMessage("The JSON file contains your time blocks, tasks and categories in plain text. "
                + "Choose a private location. To move this data to your account, open IntentWise online and import the file.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Choose location", (dialog, which) -> {
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, "intentwise-preview-" + LocalDate.now() + ".json");
                try { startActivityForResult(save, SAVE_BACKUP); }
                catch (ActivityNotFoundException unavailable) { message("No file picker is available."); }
            }).show();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SAVE_BACKUP || result != RESULT_OK) return;
        Uri destination = data == null ? null : data.getData();
        if (destination == null || !"content".equals(destination.getScheme())) {
            message("Please choose a writable file.");
            return;
        }
        // The system may have recreated this activity while the picker was open.
        if (!loaded) pendingExport = destination;
        else exportTo(destination);
    }

    private void exportTo(Uri destination) {
        pendingExport = null;
        if (!PAGE.equals(web.getUrl())) {
            message("Reopen the preview and try again.");
            return;
        }
        exportButton.setEnabled(false);
        // Only the two preview data keys are exported. No JS interface is installed.
        String snapshot = "(() => {"
            + "if(location.href !== '" + PAGE + "') return null;"
            + "const blocks = JSON.parse(localStorage.getItem('intent-time-blocks-v2') ?? '[]');"
            + "const {tasks,categories} = JSON.parse(localStorage.getItem('intent-kanban-v1') "
            + "?? '{\"tasks\":[],\"categories\":[]}');"
            + "if (![blocks,tasks,categories].every(Array.isArray)) return null;"
            + "return {format:'intentwise-1',blocks,tasks,categories};"
            + "})()";
        web.evaluateJavascript(snapshot, json -> {
            if (json == null || !json.startsWith("{")) {
                exportButton.setEnabled(true);
                message("Couldn't read the preview data. Your records are unchanged.");
                return;
            }
            new Thread(() -> {
                try (OutputStream output = getContentResolver().openOutputStream(destination)) {
                    if (output == null) throw new IOException();
                    output.write(json.getBytes(StandardCharsets.UTF_8));
                } catch (IOException | RuntimeException error) {
                    exportFinished("Couldn't save the file. Try another location.");
                    return;
                }
                exportFinished("Saved. Tap Open online to import the file.");
            }).start();
        });
    }

    private void exportFinished(String result) {
        runOnUiThread(() -> {
            if (isDestroyed() || isFinishing()) return;
            exportButton.setEnabled(true);
            message(result);
        });
    }

    private void message(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }
}
