#!/bin/sh
# ExecStopPost of zuil-kiosk.service, run as root.
#
# Brings the desktop up, but only when the stop was asked for with
# "Kioskmodus afsluiten" in the admin panel (the backend writes the flag first).
# A crash or Ctrl+Q leaves the screen on the kiosk console until systemd has
# started the kiosk again, so a visitor never gets the desktop.
#
# The desktop is restarted rather than switched back to: once the kiosk has
# had the screen, GNOME comes back frozen (no mouse, keyboard or touch). A
# fresh start of the display manager logs in again automatically and works.
FLAG=/var/lib/zuil/kiosk-exit-requested

[ -e "$FLAG" ] || exit 0
rm -f "$FLAG"

systemctl restart --no-block display-manager.service
