# Speech distribution source and provenance

The following source and build information accompanies the bundled speech distribution.

## Distributed files

Unmodified browser eSpeak NG distribution from upstream commit `c023eaca5609b4523613f674d0ee67bd761502f1`:

https://github.com/pettarin/espeakng.js-cdn/commit/c023eaca5609b4523613f674d0ee67bd761502f1

The upstream VERSION and README identify 1.49.1. All three deployed files were compared byte-for-byte to that pinned upstream commit:

- espeakng.js: SHA-256 ca8aebbd7a38e19424412d16be3f98df208d9ed3c086e969cee3e0eff266d26c
- espeakng.worker.js: SHA-256 27dbae622e8dbd2b4f5def07208db1c557554148b83a99bacba37419031e2e2e
- espeakng.worker.data: SHA-256 a1a5de916d3f3d28babe3a0948d6eab84e793ae69e333974a918a69ddec32a67

The original wrapper copyright and GPL-3.0-or-later header are preserved.

## Source supplied with the distribution

The downloadable eSpeak NG 1.49.1 source archive is fetched by `scripts/fetch-browser-assets.sh` and served under `/licenses/espeak-ng-1.49.1-source.tar.gz`.

Archive SHA-256: 2864c8dd18032e55d0be4f944b90cd98fc66842cd56bfe24cecf5825bb8a65f4

Upstream source tag 1.49.1 resolves to commit `999ac6743337e484bf0a1631b0885d3a8bb9114d`:
https://github.com/espeak-ng/espeak-ng/tree/1.49.1

The archive contains the engine source, voice data, interface definition/glue, Emscripten Makefile, pre/post scripts and build README. The distributed readable wrapper differs from the tagged wrapper only in the copyright year ending 2017 rather than 2016; the distributed readable wrapper itself must also be retained as source. The tagged Emscripten README still labels itself 1.49.0. This stale README label is disclosed, not silently treated as proof of a different binary version.

Build instructions:
https://github.com/espeak-ng/espeak-ng/blob/1.49.1/emscripten/README.md

Build Makefile:
https://github.com/espeak-ng/espeak-ng/blob/1.49.1/emscripten/Makefile

The documented sequence is native configure/build of voice data, Emscripten configure/build of the library, then `emmake make` in `emscripten/`. Preserve the complete source archive rather than extracting only the engine source.

## Build and source correspondence

Upstream does not identify the exact Emscripten SDK version used for its 2017 prebuilt worker. No byte-identical rebuild is claimed. The source archive includes engine, voice data, glue, interface definitions and build scripts. The readable distributed JavaScript wrapper is retained alongside it, with original copyright. The repository's asset-fetch script pins the upstream distribution; the application Settings page links the license and downloadable source archive.

The application is GPL-3.0-or-later; third-party notices remain in THIRD-PARTY-NOTICES.md.
