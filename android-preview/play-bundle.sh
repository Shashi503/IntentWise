#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME}" "${JAVA_HOME:?Set JAVA_HOME}"
: "${UPLOAD_KEY:?Path to upload keystore}" "${UPLOAD_PASS_FILE:?Private password file path}"
: "${BUNDLETOOL:?Path to bundletool jar}" "${AAB:?Absolute output path ending in .aab}"
export PATH="$JAVA_HOME/bin:$PATH"
gradle --console=plain -PplayRelease=true :app:bundleRelease :app:lintRelease
unsigned=app/build/outputs/bundle/release/app-release.aab
jarsigner -keystore "$UPLOAD_KEY" -storepass:file "$UPLOAD_PASS_FILE" -signedjar "$AAB" "$unsigned" upload
jarsigner -verify -keystore "$UPLOAD_KEY" -storepass:file "$UPLOAD_PASS_FILE" -strict "$AAB" upload
java -jar "$BUNDLETOOL" validate --bundle="$AAB"
package=$(java -jar "$BUNDLETOOL" dump manifest --bundle="$AAB" --xpath='/manifest/@package')
[[ "$package" == io.github.shashi503.intentwise ]] || { echo "Unexpected package: $package" >&2; exit 1; }
