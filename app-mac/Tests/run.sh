#!/usr/bin/env bash
# Testet das Schreiben im Spieleordner (Store.swift). Arbeitet nur in einem Wegwerf-Ordner.
set -euo pipefail
cd "$(dirname "$0")"
OUT=$(mktemp -d)
swiftc -O -target "$(uname -m)-apple-macos13.0" -o "$OUT/store-test" ../Sources/Store.swift ../Sources/MediaFile.swift ../Sources/Arthur.swift ../Sources/Notes.swift main.swift
"$OUT/store-test"
