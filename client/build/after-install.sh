#!/bin/bash
# Same steps as electron-builder's own script, plus the locked session.
ln -sf /opt/FamNet/famnet /usr/bin/famnet
install -Dm755 /opt/FamNet/resources/session/famnet-session /usr/bin/famnet-session
install -Dm644 /opt/FamNet/resources/session/famnet-locked.desktop /usr/share/wayland-sessions/famnet-locked.desktop
# Chromium's sandbox: the setuid helper is only needed where the kernel won't let users make their own namespaces.
if ! { [[ -L /proc/self/ns/user ]] && unshare --user true 2>/dev/null; }; then chmod 4755 /opt/FamNet/chrome-sandbox || true; else chmod 0755 /opt/FamNet/chrome-sandbox || true; fi
# Ubuntu 24.04 and later block those namespaces unless a program has a profile.
if [ -f /opt/FamNet/resources/apparmor-profile ] && command -v apparmor_status >/dev/null 2>&1 && apparmor_status --enabled >/dev/null 2>&1 && apparmor_parser --skip-kernel-load --debug /opt/FamNet/resources/apparmor-profile >/dev/null 2>&1; then
  install -Dm644 /opt/FamNet/resources/apparmor-profile /etc/apparmor.d/famnet
  apparmor_parser --replace --write-cache --skip-read-cache /etc/apparmor.d/famnet || true
fi
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database /usr/share/applications || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q /usr/share/icons/hicolor || true
exit 0
