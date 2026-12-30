#!/bin/sh
# Hämtar nya pinnade kopior av det SEQ.4 lånar: SEQ.3:s DSP-klossar (bfx, dsp, json, ljudfiler) och MASTER:s pluggar/mätare.
# Användning: tools/uppdatera-externt.sh <sökväg till blonda-seq-app> <sökväg till blonda-master>
# Ändra aldrig i External/ för hand: ändra i källrepot, kör det här, och kör sedan Core-testerna.
set -e
S="$1"; M="$2"; R="$(cd "$(dirname "$0")/.." && pwd)"
[ -d "$S/Core/include/blonda" ] && [ -d "$M/core" ] || { echo "ge sökvägarna till blonda-seq-app och blonda-master"; exit 1; }
cp "$S"/Core/include/blonda/dsp.hpp "$S"/Core/include/blonda/glitch.hpp "$S"/Core/include/blonda/bfx.hpp "$S"/Core/include/blonda/json.hpp "$S"/Core/include/blonda/audiofile.hpp "$S"/Core/include/blonda/flac.hpp "$R/External/seq3-core/include/blonda/"
cp "$S"/Core/src/bfx.cpp "$R/External/seq3-core/src/"
echo "blonda-seq-app $(git -C "$S" rev-parse --abbrev-ref HEAD) $(git -C "$S" rev-parse HEAD) $(date -u +%F)" > "$R/External/seq3-core/VERSION"
cp "$M"/core/filter.h "$M"/core/matare.h "$M"/core/pluggar.h "$R/External/blonda-master/core/"
echo "blonda-master $(git -C "$M" rev-parse --abbrev-ref HEAD) $(git -C "$M" rev-parse HEAD) $(date -u +%F)" > "$R/External/blonda-master/VERSION"
echo "klart – bygg och kör Core/build/seq4test"
# blonda-motor (BRIS): tools/uppdatera-externt.sh … <sökväg till blonda-motor> som tredje argument
MO="$3"; if [ -d "$MO/motorer/bris" ]; then
  cp "$MO"/include/blonda/motor.h "$MO"/include/blonda/gen_runtime.h "$R/External/blonda-motor/include/blonda/"
  cp "$MO"/motorer/bris/bris.h "$MO"/motorer/bris/bris_gen.h "$MO"/motorer/bris/bris_ljud.h "$MO"/motorer/bris/bris_motor.h "$R/External/blonda-motor/motorer/bris/"
  for m in one orgel stav kor sloja; do mkdir -p "$R/External/blonda-motor/motorer/$m"; cp "$MO"/motorer/$m/$m.h "$MO"/motorer/$m/${m}_gen.h "$MO"/motorer/$m/${m}_ljud.h "$R/External/blonda-motor/motorer/$m/"; done
  echo "blonda-motor $(git -C "$MO" rev-parse --abbrev-ref HEAD) $(git -C "$MO" rev-parse HEAD) $(date -u +%F)" > "$R/External/blonda-motor/VERSION"
fi
