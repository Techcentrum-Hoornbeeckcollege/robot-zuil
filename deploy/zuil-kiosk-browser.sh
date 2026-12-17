#!/bin/sh
# Runs inside Weston's kiosk shell as user zuil (deploy/zuil-kiosk.service).
#
# A brand-new Firefox profile on every start: nothing a previous visitor typed
# or opened survives a restart. user.js switches off first-run pages, password
# saving, translation pop-ups, swipe and pinch gestures, Ctrl+Q and dev tools.
set -eu

PROFILE="$HOME/kiosk-profile"
rm -rf "$PROFILE"
mkdir -p "$PROFILE"
cp /usr/local/lib/zuil/zuil-kiosk-user.js "$PROFILE/user.js"

export MOZ_ENABLE_WAYLAND=1
# GTK asks the desktop portal for settings at start-up. The portal is masked
# for this user (see installzuil.sh), so the question fails at once instead of
# hanging 25 s; this also tells GTK not to try.
export GTK_USE_PORTAL=0
export GDK_DEBUG=no-portals
exec firefox --kiosk --no-remote --profile "$PROFILE" "${ZUIL_URL:-http://localhost:5000}"
