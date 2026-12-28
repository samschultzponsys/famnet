#!/bin/bash
# Runs after an uninstall, but also after an update, when the new version is already in place. Only tidy up if it is really gone.
if [ ! -e /opt/FamNet/famnet ]; then
  rm -f /usr/bin/famnet /usr/bin/famnet-session /usr/share/wayland-sessions/famnet-locked.desktop /etc/apparmor.d/famnet
fi
exit 0
