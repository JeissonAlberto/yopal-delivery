#!/usr/bin/env bash
# Build the unified Lupin Expres APK using Android SDK 36 and the JDK, without a WebView.
set -euo pipefail
cd "$(dirname "$0")"
HOST="${LUPIN_MOBILE_HOST:?Define LUPIN_MOBILE_HOST con el dominio HTTPS del piloto, sin esquema ni ruta.}"
# Only a fully-qualified DNS hostname can enter the APK; the app always uses HTTPS.
if (( ${#HOST} > 253 )) || [[ ! "$HOST" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]; then
  echo "LUPIN_MOBILE_HOST no es un nombre DNS válido en minúsculas." >&2
  exit 2
fi
if [[ "${LUPIN_BUILD_TEST:-0}" == 1 ]]; then
  [[ "$HOST" == *.invalid ]] || { echo "La compilación de prueba requiere un dominio .invalid." >&2; exit 2; }
else
  [[ "$HOST" != *.invalid && -n "${PILOT_KEYSTORE:-}" && -f "$PILOT_KEYSTORE" ]] || {
    echo "El piloto requiere su dominio real y un almacén de firma existente." >&2; exit 2;
  }
fi
BT="${BUILD_TOOLS:-${ANDROID_HOME:-}/build-tools/36.0.0}"
PLATFORM="${ANDROID_JAR:-${ANDROID_HOME:-}/platforms/android-36/android.jar}"
OUT="${APK_OUTPUT:-$PWD/out}"
mkdir -p "$OUT"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
KEY="${PILOT_KEYSTORE:-$WORK/test.jks}"
if [[ ! -f "$KEY" ]];then
  [[ "${LUPIN_BUILD_TEST:-0}" == 1 ]] || { echo "No se encontró el almacén de firma del piloto." >&2; exit 2; }
  export PILOT_PASSWORD="${PILOT_PASSWORD:-$(openssl rand -hex 24)}"
  keytool -genkeypair -alias piloto -dname 'CN=Lupin Expres Pilot' -keystore "$KEY" -storetype PKCS12 -storepass:env PILOT_PASSWORD -keyalg RSA -keysize 3072 -validity 3650 >/dev/null
fi
: "${PILOT_PASSWORD:?Define PILOT_PASSWORD para el almacén de pruebas}"
mkdir -p "$WORK"/{classes,assets,dex}

printf '%s\n' "$HOST" > "$WORK/assets/servidor.txt"
java -m jdk.compiler/com.sun.tools.javac.Main -encoding UTF-8 -source 8 -target 8 -bootclasspath "$BT/core-lambda-stubs.jar:$PLATFORM" -d "$WORK/classes" src/co/lupin/app/*.java
"$BT/d8" --min-api 26 --lib "$PLATFORM" --output "$WORK/dex" "$WORK"/classes/co/lupin/app/*.class
# Preserve the package and signing identity of the buyer app for in-place upgrades.
DIR="$WORK/express"
mkdir -p "$DIR/res/drawable"
cat > "$DIR/res/drawable/logo.xml" <<XML
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="72dp" android:height="72dp" android:viewportWidth="72" android:viewportHeight="72">
<path android:fillColor="#006047" android:pathData="M0,0 H72 V72 H0 Z"/>
<path android:fillColor="#FF813F" android:pathData="M20,29 L52,29 L55,52 L17,52 Z"/>
<path android:strokeColor="#FFFFFF" android:strokeLineCap="round" android:strokeWidth="4" android:pathData="M28,29 V26 A8,8 0,0 1,44,26 V29 M28,37 Q36,49 44,37"/>
</vector>
XML
cat > "$DIR/AndroidManifest.xml" <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="co.lupin.comprador" android:versionCode="9" android:versionName="0.8.2">
 <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="36"/>
 <uses-permission android:name="android.permission.INTERNET"/>
 <application android:label="Lupin Expres" android:icon="@drawable/logo" android:theme="@android:style/Theme.Material.Light.NoActionBar" android:allowBackup="false" android:usesCleartextTraffic="false" android:debuggable="false">
  <activity android:name="co.lupin.app.MainActivity" android:exported="true" android:configChanges="orientation|screenSize|keyboardHidden" android:windowSoftInputMode="adjustResize">
 <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter>
  </activity>
 </application>
</manifest>
XML
"$BT/aapt2" compile --dir "$DIR/res" -o "$DIR/resources.zip"
"$BT/aapt2" link -o "$DIR/raw.apk" --manifest "$DIR/AndroidManifest.xml" -I "$PLATFORM" -A "$WORK/assets" "$DIR/resources.zip"
(cd "$WORK/dex";zip -q "$DIR/raw.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$DIR/raw.apk" "$DIR/aligned.apk"
APK="$OUT/LUPIN_Express.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias piloto --ks-pass env:PILOT_PASSWORD --v4-signing-enabled false --out "$APK" "$DIR/aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "$APK"
[[ "$(unzip -Z1 "$APK" | grep '^assets/[^/].*[^/]
"$BT/zipalign" -c -p 4 "$APK"
"$BT/aapt" dump badging "$APK"|grep -E '^(package:|sdkVersion|targetSdkVersion|application-label:|launchable-activity:|uses-permission:)'
sha256sum "$APK"
)" == 'assets/servidor.txt' ]]
[[ "$(unzip -p "$APK" assets/servidor.txt)" == "$HOST" ]]
"$BT/zipalign" -c -p 4 "$APK"
"$BT/aapt" dump badging "$APK"|grep -E '^(package:|sdkVersion|targetSdkVersion|application-label:|launchable-activity:|uses-permission:)'
sha256sum "$APK"
