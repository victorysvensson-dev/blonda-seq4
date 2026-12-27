#!/bin/sh
# Allt CI kör på Linux. ./kolla.sh [--allt]  (--allt: också ASan/UBSan och ThreadSanitizer)
set -e
cd "$(dirname "$0")"
cmake -S Core -B Core/build -DCMAKE_BUILD_TYPE=Release > /dev/null && cmake --build Core/build -j 2>&1 | grep -E "error|warning" || true
Core/build/seq4test
Core/build/seq4thread
if [ "$1" = "--allt" ]; then
  cmake -S Core -B Core/build-asan -DCMAKE_BUILD_TYPE=Debug -DCMAKE_CXX_FLAGS="-O1 -g -fsanitize=address,undefined -fno-omit-frame-pointer" -DCMAKE_C_FLAGS="-O1 -g -fsanitize=address,undefined" -DCMAKE_EXE_LINKER_FLAGS="-fsanitize=address,undefined" > /dev/null && cmake --build Core/build-asan -j > /dev/null
  Core/build-asan/seq4test
  cmake -S Core -B Core/build-tsan -DCMAKE_BUILD_TYPE=Debug -DCMAKE_CXX_FLAGS="-O1 -g -fsanitize=thread" -DCMAKE_C_FLAGS="-O1 -g -fsanitize=thread" -DCMAKE_EXE_LINKER_FLAGS="-fsanitize=thread" > /dev/null && cmake --build Core/build-tsan -j > /dev/null
  setarch -R Core/build-tsan/seq4thread 2>&1 | tee /tmp/tsan.txt | tail -1; ! grep -q "ThreadSanitizer" /tmp/tsan.txt
fi
node --check Web/app.js && node --check Web/selftest.js
python3 tester/sida_test.py
echo "kolla: allt grönt"
