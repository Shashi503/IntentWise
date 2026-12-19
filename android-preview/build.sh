#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME}" "${JAVA_HOME:?Set JAVA_HOME}"
: "${PREVIEW_KEY:?Provide the original signing keystore}" "${PREVIEW_PASSWORD:?Set the signing password}" "${APK:?Set the output path}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/build-tools/35.0.0:$PATH"
gradle --console=plain :app:assembleRelease
apksigner sign --ks "$PREVIEW_KEY" --ks-pass env:PREVIEW_PASSWORD --out "$APK" app/build/outputs/apk/release/app-release-unsigned.apk
apksigner verify --verbose --print-certs "$APK"
aapt dump badging "$APK" | head -6
