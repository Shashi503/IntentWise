package io.github.shashi503.intentwise.preview;

import android.app.Activity;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import java.util.concurrent.Executor;
import java.util.function.BiConsumer;

/** Native Google account chooser. Firebase handles token verification and session storage. */
public final class GoogleLogin {
    private final Activity activity;
    private final CredentialManager manager;
    private final Executor main = new Handler(Looper.getMainLooper())::post;
    private CancellationSignal active;
    private BiConsumer<String, String> pending;

    public GoogleLogin(Activity activity) {
        this.activity = activity;
        manager = CredentialManager.create(activity.getApplicationContext());
    }

    public void signIn(String webClientId, BiConsumer<String, String> callback) {
        activity.runOnUiThread(() -> {
            if (activity.isDestroyed() || activity.isFinishing() || active != null) {
                callback.accept(null, "cancelled");
                return;
            }
            CancellationSignal attempt = new CancellationSignal();
            active = attempt;
            pending = callback;
            try {
                // The explicit Google button flow uses the web OAuth client's audience.
                GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(new GetSignInWithGoogleOption.Builder(webClientId).build())
                    .build();
                manager.getCredentialAsync(activity, request, attempt, main,
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse response) {
                            String result = token(response.getCredential());
                            finish(attempt, result, result == null ? "unavailable" : null);
                        }

                        @Override public void onError(GetCredentialException error) {
                            String reason = error instanceof GetCredentialCancellationException ? "cancelled"
                                : error instanceof NoCredentialException ? "no-account" : "unavailable";
                            finish(attempt, null, reason);
                        }
                    });
            } catch (RuntimeException unavailable) {
                finish(attempt, null, "unavailable");
            }
        });
    }

    private static String token(Credential credential) {
        if (!(credential instanceof CustomCredential) ||
            !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
            return null;
        }
        try {
            String idToken = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
            return idToken.isEmpty() ? null : idToken;
        } catch (Exception invalidCredential) {
            // Never log the provider response or its contents.
            return null;
        }
    }

    private void finish(CancellationSignal attempt, String idToken, String reason) {
        if (attempt != active) return;
        BiConsumer<String, String> callback = pending;
        active = null;
        pending = null;
        if (activity.isDestroyed() || activity.isFinishing()) {
            callback.accept(null, "cancelled");
            return;
        }
        callback.accept(idToken, reason);
    }

    public void clear() {
        activity.runOnUiThread(() -> {
            // Ignore a late chooser response after the user signs out.
            if (active != null) {
                CancellationSignal attempt = active;
                attempt.cancel();
                finish(attempt, null, "cancelled");
            }
            try {
                manager.clearCredentialStateAsync(new ClearCredentialStateRequest(), null, main,
                    new CredentialManagerCallback<Void, ClearCredentialException>() {
                        @Override public void onResult(Void ignored) {}
                        @Override public void onError(ClearCredentialException error) {
                            clearFailed();
                        }
                    });
            } catch (RuntimeException unavailable) {
                clearFailed();
            }
        });
    }

    private void clearFailed() {
        message("Android couldn't clear the Google account selection. Check the account next time you sign in.");
    }

    private void message(String text) {
        if (!activity.isDestroyed() && !activity.isFinishing()) {
            Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
        }
    }
}
