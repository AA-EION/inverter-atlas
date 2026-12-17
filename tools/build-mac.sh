#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
if [ "$(uname -s)" != Darwin ]; then
  echo "The macOS app requires a Mac. Use make build for the browser." >&2
  exit 1
fi
# Keep intermediates and the completed app out of source archives.
mkdir -p dist/mac-build/modules
work="$(mktemp -d "$PWD/dist/mac-build/run.XXXXXXXX")"
trap 'rm -rf "$work"' EXIT
target="$PWD/dist/Inverter Atlas.app"
bundle="$work/Inverter Atlas.app"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources"
cp dist/index.html dist/equipment-room.html src/macos/study.html "$bundle/Contents/Resources/"
cat > "$bundle/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>InverterAtlas</string>
<key>CFBundleIdentifier</key><string>org.inverter-atlas.research</string>
<key>CFBundleName</key><string>Inverter Atlas</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>0.1</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
export MACOSX_DEPLOYMENT_TARGET=13.0
for part in src/settings/settings src/macos/Study; do
  xcrun clang -std=c99 -Wall -Wextra -Werror -O2 -c "$part.c" -o "$work/${part##*/}.o"
done
xcrun swiftc -parse-as-library -swift-version 5 -O -module-cache-path "$PWD/dist/mac-build/modules" \
  -import-objc-header src/macos/Study.h src/macos/App.swift "$work/Study.o" "$work/settings.o" \
  -o "$bundle/Contents/MacOS/InverterAtlas"
plutil -lint "$bundle/Contents/Info.plist"
codesign --force --sign - "$bundle"
codesign --verify --strict "$bundle"
if [ -e "$target" ]; then
  if [ -L "$target" ] || [ "$(plutil -extract CFBundleIdentifier raw "$target/Contents/Info.plist")" != org.inverter-atlas.research ]; then
    echo "Unexpected existing bundle. Move it before rebuilding." >&2
    exit 1
  fi
  mv "$target" "$work/previous.app"
fi
if ! mv "$bundle" "$target"; then
  if [ -d "$work/previous.app" ]; then mv "$work/previous.app" "$target"; fi
  exit 1
fi
echo "Built dist/Inverter Atlas.app"
