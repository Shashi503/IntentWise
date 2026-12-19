// AndroidX injects this object only on the packaged appassets origin.
// Never use a browser popup or redirect inside an Android WebView.
interface NativeChannel {
  postMessage: (request: string) => void;
  onmessage: ((event: { data: string }) => void) | null;
}
declare global {
  interface Window { IntentWiseNative?: NativeChannel }
}
export const testing = import.meta.env.DEV && import.meta.env.MODE === "emulator" && location.hostname === "127.0.0.1";
export const packaged = location.origin === "https://appassets.androidplatform.net";
const channel = (packaged || testing) && window === window.top ? window.IntentWiseNative : undefined;
export const android = !!channel;

export function googleToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!channel) return reject(new Error("Android sign-in unavailable"));
    const cleanup = () => {
      window.clearTimeout(timeout);
      channel.onmessage = null;
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Android sign-in timed out"));
    }, 120000);
    channel.onmessage = event => {
      cleanup();
      try {
        const { token, error } = JSON.parse(event.data);
        if (typeof token === "string" && token.length) resolve(token);
        else if (error === "no-account") reject({ code: "android/no-account" });
        else if (error === "cancelled") reject({ code: "auth/popup-closed-by-user" });
        else reject({ code: "android/unavailable" });
      } catch { reject(new Error("Invalid sign-in response")); }
    };
    try { channel.postMessage("signIn"); }
    catch (error) { cleanup(); reject(error); }
  });
}

export function clearGoogle() {
  channel?.postMessage("signOut");
}

export function exportBackup(json: string) {
  channel?.postMessage(JSON.stringify({ export: json }));
}
