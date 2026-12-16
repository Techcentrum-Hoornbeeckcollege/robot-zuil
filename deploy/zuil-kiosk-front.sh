#!/bin/sh
# ExecStartPost of zuil-kiosk.service, run as root.
#
# At boot the desktop's automatic login usually finishes after the kiosk has
# started, and it switches the screen to itself. Wait (at most 60 s) until a
# desktop session exists, then for 20 s put the kiosk's console (tty7) back in
# front the moment anything else takes it, so the desktop shows for at most a
# fraction of a second.
#
# That leaves GNOME unable to take the screen back later (no mouse, keyboard
# or touch), which is why zuil-kiosk-exit.sh restarts the desktop instead of
# switching back to it.
active() { cat /sys/class/tty/tty0/active 2>/dev/null; }

desktop_session() {
  for id in $(loginctl list-sessions --no-legend | awk '{print $1}'); do
    user=$(loginctl show-session "$id" -p Name --value)
    type=$(loginctl show-session "$id" -p Type --value)
    if [ "$user" != zuil ] && { [ "$type" = wayland ] || [ "$type" = x11 ]; }; then
      return 0
    fi
  done
  return 1
}

i=0
while [ $i -lt 120 ] && ! desktop_session; do
  [ "$(active)" = tty7 ] || chvt 7
  sleep 0.5
  i=$((i + 1))
done

i=0
while [ $i -lt 40 ]; do
  [ "$(active)" = tty7 ] || chvt 7
  sleep 0.5
  i=$((i + 1))
done
