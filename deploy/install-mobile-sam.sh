#!/usr/bin/env bash
# Convertit MobileSAM en ONNX sur le VPS et range encoder.onnx + decoder.onnx dans le dossier des modèles
# du serveur (/srv/ft-designer/modeles par défaut, lu par apps/server/src/segment.ts).
# Le venv Python (torch CPU) est temporaire et supprimé à la fin : seul le modèle reste.
# Usage : sudo bash deploy/install-mobile-sam.sh [dossier des modèles]
set -euo pipefail
DEST=${1:-/srv/ft-designer/modeles}
HERE=$(cd "$(dirname "$0")/.." && pwd)
# sur disque : /tmp est souvent un tmpfs (en RAM) et le venv torch y prendrait la mémoire de l'export
WORK=$(mktemp -d "${TMPDIR:-/var/tmp}/mobile-sam.XXXXXX")
SWAP=""
cleanup() {
  if [ -n "$SWAP" ]; then swapoff "$SWAP" 2>/dev/null || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT

# l'export torch de l'encodeur monte à ~1,5 Go : échange temporaire de 2 Go si la machine en manque
avail=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
swap=$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$((avail + swap))" -lt 4000 ]; then
  SWAP="$WORK/swapfile"
  fallocate -l 2G "$SWAP" && chmod 600 "$SWAP" && mkswap -q "$SWAP" && swapon "$SWAP" && echo "échange temporaire de 2 Go actif" || SWAP=""
fi

command -v python3 >/dev/null || { echo "python3 manquant"; exit 1; }
python3 -m venv "$WORK/venv" 2>/dev/null || { apt-get install -y python3-venv >/dev/null && python3 -m venv "$WORK/venv"; }
PIP="$WORK/venv/bin/pip"
"$PIP" install -q --upgrade pip
"$PIP" install -q --index-url https://download.pytorch.org/whl/cpu torch torchvision
"$PIP" install -q timm onnx onnxruntime numpy "git+https://github.com/ChaoningZhang/MobileSAM.git"
curl -fsSL -o "$WORK/mobile_sam.pt" https://github.com/ChaoningZhang/MobileSAM/raw/master/weights/mobile_sam.pt

"$WORK/venv/bin/python" -I "$HERE/tools/export-mobile-sam.py" "$WORK/mobile_sam.pt" "$WORK/out"

mkdir -p "$DEST"
install -m 644 "$WORK/out/encoder.onnx" "$WORK/out/decoder.onnx" "$DEST/"
chown -R ftdesigner "$DEST" 2>/dev/null || true
ls -la "$DEST"
