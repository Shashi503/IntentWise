#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
export PATH="$JAVA_HOME/bin:$BUILD_TOOLS:$PATH"
out=$(mktemp -d)
node_modules/.bin/vite build --configLoader runner --outDir "$out/www"
aapt2 compile --dir android-preview/res -o "$out/res.zip"
aapt2 link -I "$ANDROID_JAR" --manifest android-preview/AndroidManifest.xml -A "$out/www" -o "$out/base.apk" "$out/res.zip"
javac --release 8 -cp "$ANDROID_JAR" -d "$out/classes" android-preview/MainActivity.java
jar cf "$out/code.jar" -C "$out/classes" .
d8 --min-api 26 --lib "$ANDROID_JAR" --output "$out" "$out/code.jar"
zip -jq "$out/base.apk" "$out/classes.dex"
zipalign -f 4 "$out/base.apk" "$out/aligned.apk"
apksigner sign --ks "$PREVIEW_KEY" --ks-pass env:PREVIEW_PASSWORD --out "$APK" "$out/aligned.apk"
apksigner verify --verbose "$APK"
aapt dump badging "$APK" | head -6
