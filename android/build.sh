#!/bin/sh
# Genera dist/cabras.apk. Necesita: aapt zipalign apksigner dalvik-exchange libandroid-23-java y un JDK.
set -e
cd "$(dirname "$0")/.."
node build.js
B=$(mktemp -d); JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
mkdir -p "$B/assets" "$B/classes"; cp dist/app.html "$B/assets/cabras.html"
javac -nowarn --release 8 -cp "$JAR" -d "$B/classes" android/src/app/cabras/Main.java
dalvik-exchange --dex --min-sdk-version=26 --output="$B/classes.dex" "$B/classes"
aapt package -f -M android/AndroidManifest.xml -S android/res -A "$B/assets" -I "$JAR" -F "$B/a.apk"
(cd "$B" && aapt add a.apk classes.dex >/dev/null)
zipalign -f 4 "$B/a.apk" "$B/b.apk"
# La misma clave firma todas las versiones: sin ella no se puede actualizar la app instalada.
[ -f android/clave.jks ] || keytool -genkeypair -keystore android/clave.jks -storepass cabras -keypass cabras -alias cabras -dname CN=Cabras -keyalg RSA -keysize 2048 -validity 10000
apksigner sign --ks android/clave.jks --ks-pass pass:cabras --out dist/cabras.apk "$B/b.apk"
rm -rf "$B" dist/cabras.apk.idsig
