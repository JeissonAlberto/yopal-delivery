#!/usr/bin/env bash
# Build two independent native APKs using Android SDK 36 and the JDK, without a WebView.
set -euo pipefail
cd "$(dirname "$0")"
BT="${BUILD_TOOLS:-${ANDROID_HOME:-}/build-tools/36.0.0}"
PLATFORM="${ANDROID_JAR:-${ANDROID_HOME:-}/platforms/android-36/android.jar}"
OUT="${APK_OUTPUT:-$PWD/out}"
mkdir -p "$OUT"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
KEY="${PILOT_KEYSTORE:-$WORK/test.jks}"
if [[ ! -f "$KEY" ]];then
  export PILOT_PASSWORD="${PILOT_PASSWORD:-$(openssl rand -hex 24)}"
  keytool -genkeypair -alias piloto -dname 'CN=LUPIN Express Pilot' -keystore "$KEY" -storetype PKCS12 -storepass:env PILOT_PASSWORD -keyalg RSA -keysize 3072 -validity 3650 >/dev/null
fi
: "${PILOT_PASSWORD:?Define PILOT_PASSWORD para el almacén de pruebas}"
mkdir -p "$WORK"/{classes,assets,dex}
cp ../data/comercios.json "$WORK/assets/"
printf '%s\n' "${LUPIN_MOBILE_HOST:-$(cat servidor.txt)}" > "$WORK/assets/servidor.txt"
java -m jdk.compiler/com.sun.tools.javac.Main -encoding UTF-8 -source 8 -target 8 -bootclasspath "$BT/core-lambda-stubs.jar:$PLATFORM" -d "$WORK/classes" src/co/lupin/app/*.java
"$BT/d8" --min-api 26 --lib "$PLATFORM" --output "$WORK/dex" "$WORK"/classes/co/lupin/app/*.class
for NAME in Comprador Repartidor; do
  ROLE=$(printf %s "$NAME"|tr A-Z a-z)
  DIR="$WORK/$ROLE"
  mkdir -p "$DIR/res/drawable"
  COLOR='#FF6D36'
  SHAPE='M21,32 H51 L54,55 H18 Z M28,32 V27 A8,8 0,0 1,44,27 V32'
  if [[ "$ROLE" == repartidor ]];then COLOR='#006B54';SHAPE='M15,34 L58,15 L39,57 L34,38 Z M34,38 L58,15';fi
  cat > "$DIR/res/drawable/logo.xml" <<XML
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="72dp" android:height="72dp" android:viewportWidth="72" android:viewportHeight="72">
<path android:fillColor="$COLOR" android:pathData="M0,0 H72 V72 H0 Z"/>
<path android:strokeColor="#FFFFFF" android:strokeLineJoin="round" android:strokeLineCap="round" android:strokeWidth="4.5" android:pathData="$SHAPE"/>
</vector>
XML
  cat > "$DIR/AndroidManifest.xml" <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="co.lupin.$ROLE" android:versionCode="7" android:versionName="0.7.0">
 <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="36"/>
 <uses-permission android:name="android.permission.INTERNET"/>
 <application android:label="LUPIN $NAME" android:icon="@drawable/logo" android:theme="@android:style/Theme.Material.Light.NoActionBar" android:allowBackup="false" android:usesCleartextTraffic="false" android:debuggable="false">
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
  APK="$OUT/LUPIN_${NAME}.apk"
  "$BT/apksigner" sign --ks "$KEY" --ks-key-alias piloto --ks-pass env:PILOT_PASSWORD --v4-signing-enabled false --out "$APK" "$DIR/aligned.apk"
  "$BT/apksigner" verify --verbose "$APK"
  "$BT/zipalign" -c -p 4 "$APK"
  "$BT/aapt" dump badging "$APK"|grep -E '^(package:|sdkVersion|targetSdkVersion|application-label:|launchable-activity:|uses-permission:)'
  sha256sum "$APK"
done
