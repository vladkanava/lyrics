#!/bin/bash
# Що мусить бути в релізній збірці й чого там бути не повинно.
set -euo pipefail
app="$1/Products/Applications/Spivnyk.app"
plist() { /usr/libexec/PlistBuddy -c "Print :$1" "$app/Info.plist"; }
echo "Bundle ID: $(plist CFBundleIdentifier), версія $(plist CFBundleShortVersionString) ($(plist CFBundleVersion)), мінімальна iOS $(plist MinimumOSVersion), SDK $(plist DTSDKName)"
[ "$(plist CFBundleIdentifier)" = com.vladkanava.lyrics ]
[ "$(plist ITSAppUsesNonExemptEncryption)" = false ]
[ "$(plist CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconName)" = AppIcon ]
test -f "$app/PrivacyInfo.xcprivacy" && plutil -lint "$app/PrivacyInfo.xcprivacy"
test -f "$app/Assets.car"
test -f "$app/web/index.html"
[ "$(lipo -archs "$app/Spivnyk")" = arm64 ]
# Секрети, карти коду, тестові гачки.
! grep -rniE "client_secret|BEGIN (RSA |EC )?PRIVATE KEY|sk-[a-z0-9]{20}|gh[pousr]_[A-Za-z0-9]{20}" "$app/web"
! find "$app" -name '*.map' | grep .
! strings "$app/Spivnyk" | grep -- "-demo"
du -sh "$app"
