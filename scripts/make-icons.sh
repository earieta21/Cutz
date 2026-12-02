#!/bin/sh
# Genera los íconos PNG del panel (app instalable) a partir de public/icons/icon.svg.
# Solo macOS (usa `sips`). Uso: sh scripts/make-icons.sh
set -e
cd "$(dirname "$0")/../public/icons"
for size in 192 512; do
  sips -s format png -z $size $size icon.svg --out "icon-$size.png" >/dev/null
done
sips -s format png -z 180 180 icon.svg --out apple-touch-icon.png >/dev/null
echo "Listo: $(ls *.png | tr '\n' ' ')"
