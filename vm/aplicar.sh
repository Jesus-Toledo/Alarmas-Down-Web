#!/bin/bash
# Corre en la VM. Lo llama actualizar.bat despues de copiar los archivos.
cd "$(dirname "$0")/.." || exit 1
RUTA="$(pwd)"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: la VM no tiene python3. Instalalo con:  sudo apt install python3   (o dnf/yum)"
  exit 1
fi
mkdir -p datos

UNIDAD="$HOME/.config/systemd/user/portal-noc.service"
if [ ! -f "$UNIDAD" ]; then
  echo "Primera vez: instalando el servicio portal-noc..."
  mkdir -p "$HOME/.config/systemd/user"
  cat > "$UNIDAD" <<UNIT
[Unit]
Description=Portal NOC
After=network.target

[Service]
WorkingDirectory=$RUTA
Environment=PORTAL_HOST=0.0.0.0
Environment=PORTAL_PUERTO=8765
Environment=PORTAL_SIN_NAVEGADOR=1
Environment=PYTHONUNBUFFERED=1
ExecStart=/usr/bin/env python3 $RUTA/servidor.py
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable portal-noc
  echo "Para que arranque solo al reiniciar la VM (pide tu contraseña de sudo):"
  sudo loginctl enable-linger "$USER"
fi

systemctl --user restart portal-noc
sleep 3
systemctl --user --no-pager --lines=8 status portal-noc | head -14
echo
IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
if curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8765/ | grep -q 200; then
  echo "LISTO. Abre en tu navegador:  http://${IP:-IP_DE_LA_VM}:8765/"
else
  echo "El servicio no responde todavia. Revisa:  journalctl --user -u portal-noc -n 30"
fi
