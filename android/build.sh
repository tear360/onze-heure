#!/usr/bin/env bash
# Construit l'APK Onze Heure sans Gradle : aapt2 -> javac -> d8 -> zipalign -> apksigner.
# Prérequis : JDK 17 (JAVA_HOME), Android SDK (build-tools + platform), node.
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-${LOCALAPPDATA:-$HOME}/Android/Sdk}}"
SDK="${SDK//\\//}"

if [ ! -d "$SDK" ]; then
  echo "Android SDK introuvable : $SDK" >&2
  exit 1
fi

BT_VERSION="${BUILD_TOOLS_VERSION:-$(ls "$SDK/build-tools" | sort -V | tail -1)}"
BT="$SDK/build-tools/$BT_VERSION"

API_LEVEL="${API_LEVEL:-35}"
PLATFORM="$SDK/platforms/android-$API_LEVEL/android.jar"
if [ ! -f "$PLATFORM" ]; then
  PLATFORM="$(ls -d "$SDK"/platforms/android-*/android.jar 2>/dev/null | sort -V | tail -1)"
fi
if [ ! -f "$PLATFORM" ]; then
  echo "android.jar introuvable dans $SDK/platforms" >&2
  exit 1
fi

if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/javac" ]; then
  JAVAC="$JAVA_HOME/bin/javac"
  JAVA="$JAVA_HOME/bin/java"
  JAR="$JAVA_HOME/bin/jar"
  KEYTOOL="$JAVA_HOME/bin/keytool"
else
  JAVAC="$(command -v javac || true)"
  JAVA="$(command -v java || true)"
  JAR="$(command -v jar || true)"
  KEYTOOL="$(command -v keytool || true)"
fi
if [ -z "$JAVAC" ] || [ -z "$JAVA" ]; then
  echo "JDK 17 requis : définis JAVA_HOME" >&2
  exit 1
fi

exe() { # ajoute .exe sous Windows si besoin
  if [ -f "$1.exe" ]; then echo "$1.exe"; else echo "$1"; fi
}
AAPT2="$(exe "$BT/aapt2")"
ZIPALIGN="$(exe "$BT/zipalign")"
APKSIGNER_JAR="$BT/lib/apksigner.jar"
D8_JAR="$BT/lib/d8.jar"

VERSION_CODE="$(node -e "process.stdout.write(String(require('./version.json').versionCode))")"
VERSION_NAME="$(node -e "process.stdout.write(String(require('./version.json').versionName))")"

echo "== Onze Heure v$VERSION_NAME ($VERSION_CODE) =="
echo "   SDK      : $SDK ($BT_VERSION)"
echo "   platform : $PLATFORM"

if [ ! -f app/res/mipmap-xxxhdpi/ic_launcher.png ]; then
  echo "   icônes   : génération…"
  node icons/make-icons.js
fi

rm -rf build
mkdir -p build/gen build/classes build/dex build/output dist

cat > build/gen/BuildInfo.java <<EOF
package com.onzeheure.app;

public final class BuildInfo {
    public static final int VERSION_CODE = $VERSION_CODE;
    public static final String VERSION_NAME = "$VERSION_NAME";
    public static final String UPDATE_REPO = "tear360/onze-heure";
    private BuildInfo() {}
}
EOF

echo "→ ressources"
"$AAPT2" compile --dir app/res -o build/res.zip

echo "→ link"
"$AAPT2" link \
  -o build/output/base.apk \
  -I "$PLATFORM" \
  --manifest app/AndroidManifest.xml \
  -R build/res.zip \
  --java build/gen \
  --min-sdk-version 24 \
  --target-sdk-version 35 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay

echo "→ javac"
"$JAVAC" -nowarn -source 8 -target 8 -encoding UTF-8 \
  -classpath "$PLATFORM" \
  -d build/classes \
  $(find app/src build/gen -name '*.java')

echo "→ dex (d8)"
"$JAVA" -cp "$D8_JAR" com.android.tools.r8.D8 \
  --min-api 24 \
  --lib "$PLATFORM" \
  --output build/dex \
  $(find build/classes -name '*.class')

echo "→ package"
cp build/output/base.apk build/output/app.apk
"$JAR" uf build/output/app.apk -C build/dex classes.dex

echo "→ align"
"$ZIPALIGN" -f -p 4 build/output/app.apk build/output/aligned.apk

if [ ! -f keystore/onze-heure.jks ]; then
  echo "→ keystore (première signature)"
  mkdir -p keystore
  "$KEYTOOL" -genkeypair \
    -keystore keystore/onze-heure.jks \
    -alias onzeheure \
    -keyalg RSA -keysize 2048 -validity 10950 \
    -storepass onzeheure -keypass onzeheure \
    -dname "CN=Onze Heure, OU=Apps, O=Onze Heure, L=Nantes, C=FR" >/dev/null 2>&1
fi

echo "→ signature"
"$JAVA" -jar "$APKSIGNER_JAR" sign \
  --ks keystore/onze-heure.jks \
  --ks-pass pass:onzeheure \
  --key-pass pass:onzeheure \
  --min-sdk-version 24 \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --out "dist/onze-heure-$VERSION_NAME.apk" \
  build/output/aligned.apk

cp "dist/onze-heure-$VERSION_NAME.apk" dist/onze-heure.apk

"$JAVA" -jar "$APKSIGNER_JAR" verify --print-certs "dist/onze-heure.apk" | head -4

SIZE="$(du -h dist/onze-heure.apk | cut -f1)"
echo "✅ dist/onze-heure.apk (v$VERSION_NAME, $SIZE)"
