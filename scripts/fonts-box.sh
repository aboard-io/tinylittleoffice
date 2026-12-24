#!/usr/bin/env bash
# Installs the site's fonts on this machine, for browser tests that measure text. The tests load the site's stylesheet;
# this covers text that falls through to a system font. It copies public/fonts/ to ~/.fonts/plex/ and makes fontconfig
# prefer IBM Plex Sans for sans-serif and system-ui. Run it again when public/fonts/ changes.
#
#   scripts/fonts-box.sh        install the fonts and /etc/fonts/local.conf (sudo where the file needs it)
#
# FONTS_DIR and FONTS_CONF change where they go.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
dest=${FONTS_DIR:-$HOME/.fonts/plex}
conf=${FONTS_CONF:-/etc/fonts/local.conf}

mkdir -p "$dest"
rm -f "$dest"/*.woff2
cp "$root"/public/fonts/*.woff2 "$root"/public/fonts/LICENSE.txt "$dest"/

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
cat >"$tmp" <<'EOF'
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<!-- Written by Tiny Little Office's scripts/fonts-box.sh. sans-serif and system-ui are IBM Plex Sans, from
     ~/.fonts/plex/, so tests measure text in the site's own font. The Noto fonts (fonts-noto-core, fonts-noto-cjk,
     fonts-noto-extra) draw scripts Plex is not shipped for: Bengali, Urdu, Korean, Chinese, Japanese. -->
<fontconfig>
  <alias binding="strong"><family>sans-serif</family><prefer><family>IBM Plex Sans</family></prefer></alias>
  <alias binding="strong"><family>system-ui</family><prefer><family>IBM Plex Sans</family></prefer></alias>
</fontconfig>
EOF
if ! cmp -s "$tmp" "$conf" 2>/dev/null; then
  if [ -w "$conf" ] || { [ ! -e "$conf" ] && [ -w "$(dirname "$conf")" ]; }; then
    install -m 644 "$tmp" "$conf"
  else
    sudo install -m 644 "$tmp" "$conf"
  fi
fi

fc-cache -f "$dest" >/dev/null
families=$(fc-scan --format '%{family[0]}\n' "$dest" | sort -u)
for family in 'IBM Plex Sans' 'IBM Plex Serif' 'IBM Plex Mono' 'IBM Plex Sans Arabic' 'IBM Plex Sans Hebrew' 'IBM Plex Sans Devanagari'; do
  grep -qx "$family" <<<"$families" || {
    echo "fontconfig reads no $family in $dest" >&2
    exit 1
  }
done
if [ "$conf" = /etc/fonts/local.conf ]; then
  echo "sans-serif is $(fc-match -f '%{family[0]}' sans-serif), system-ui is $(fc-match -f '%{family[0]}' system-ui)"
fi
