# FFmpeg WASM Builder

> Builder 1.10.3 adds explicit Video Compressor ST/MT runtimes with MP4 and WebM output. The existing Compressor release filename remains the portable ST alias. See [Compressor threading](profiles/video-compressor/README.md#threading-variants-builder-1103).


Video Contact Sheet also samples MPEG-TS and finite WebM recordings without stored duration, and honors mirrored video display matrices.

## Video Speed Changer ST/MT (Builder 1.10.6)

Video Speed Changer now explicitly builds both `dist/video-speed-changer/single-thread/` and `dist/video-speed-changer/multi-thread/`. ST retains portable file:// support; MT requires SharedArrayBuffer and cross-origin isolation. The MT pool/decoder/encoder/lookahead budget is 8/2/4/1, with audio and filter graphs kept single-threaded. The legacy release filename remains a byte-identical ST alias. See [Speed Changer threading](profiles/video-speed-changer/README.md#threading-variants-builder-1106).

## Video Audio Extractor Phase 4 MP3 / LAME

`video-audio-extractor` keeps the stream-copy matrix plus AAC/M4A and PCM16/WAV conversion, and Phase 4 adds MP3 encoding through pinned LAME 4.0 / libmp3lame. MP3 supports 128 / 192 / 256 / 320 kbps and mono/stereo output. Large browser `File`/`Blob` inputs continue to use WORKERFS. LAME is built and linked only for this profile. AC-3 and E-AC-3 remain deferred.

## v1.9.8 Filter Builder drawtext

`ffmpeg-filter-builder` now includes FFmpeg `drawtext` with Emscripten FreeType/HarfBuzz support. Fonts are supplied by the consuming app as local virtual-filesystem assets; the shared runtime does not fetch or bundle a font.

Build small, task-specific browser FFmpeg WebAssembly cores from pinned FFmpeg and Emscripten sources. Prebuilt `@ffmpeg/ffmpeg` / `@ffmpeg/core` binaries are not consumed, and the upstream `ffmpeg` CLI is not linked. Each profile uses a public `libav*` runner.

## v1.9.7 profiles

The remaining single-thread profiles keep their previous `dist/<profile>/` contract: `lossless-video-cutter`, `media-inspector`, `video-contact-sheet`, `video-to-gif`, and `video-to-webp`.

`ffmpeg-filter-builder` is the first dual-runtime profile. Its initial MT contract prewarms an 8-worker pthread pool and limits codec work to 4 threads. One build produces:

- `dist/ffmpeg-filter-builder/single-thread/`: no SharedArrayBuffer or COOP/COEP requirement; intended for portable offline/single-HTML use including `file://`.
- `dist/ffmpeg-filter-builder/multi-thread/`: pthread-enabled FFmpeg/x264/Emscripten output that reuses `ffmpeg.js` as the pthread Worker program; requires SharedArrayBuffer and cross-origin isolation.

Build it with `build-ffmpeg-filter-builder.bat`, `build.bat ffmpeg-filter-builder`, or `./build.sh ffmpeg-filter-builder`. The build runs the ST smoke test with the existing portable path and the MT smoke test through a local COOP/COEP HTTP server.

The Filter Builder runner exposes `BrowserFFmpeg.ffmpegFilterBuilderArgs(...)` and accepts compiled `--video-filter` / `--audio-filter` chains. v1.9.5 added the video `trim` filter plus runner-level `--start-time` / `--duration` range rendering. The runner automatically pairs video `trim + setpts` with audio `atrim + asetpts`; those audio/timestamp companion filters, together with `volume` and `aresample`, were already enabled in v1.9.4. It intentionally does not claim full multi-input `filter_complex` support yet; that remains a later Filter Builder application milestone.

For embedded MT use, `BrowserFFmpeg.loadEmbedded(...)` accepts `threading: "multi-thread"`. Emscripten 6.x reuses the generated main JS as its pthread Worker program, so the runtime passes the Blob-hosted `ffmpeg.js` through `mainScriptUrlOrBlob` and refuses MT startup when cross-origin isolation is unavailable.

## v1.10.9 Video Speed Changer

Both ST and MT now keep the last video frame visible in MP4 playback. The [speed profile](profiles/video-speed-changer/README.md) checks video timing separately from audio, including a variable-rate clip with a distinct final interval.

## v1.10.8 Lossless Video Cutter

Addresses truncated trailing H.264 B-frame and AAC packets by respecting
decode order, while preserving compatible additional audio/subtitle streams.
Output starts at a decodable keyframe and may retain necessary end references.
The runtime remains a local WORKERFS-based, LGPL stream-copy profile.

## Public releases

v1.10.2 fixes final video-frame durations and half-open preview endpoints in FFmpeg Filter Builder, for both single-thread and multi-thread runtimes. It covers original/VFR, one-frame, explicit-FPS and app-generated constant-speed chains, while keeping the v1.10.1 profile set and dependency pins, including **Video Audio Extractor**. The tag workflow rebuilds and real-browser smoke-tests every release profile before publishing.

The release includes `ffmpeg-wasm-video-audio-extractor-v1.10.2.zip`, its `BUILDINFO-video-audio-extractor.txt`, `SHA256SUMS.txt`, the existing profile ZIPs, both FFmpeg Filter Builder variants, and one exact corresponding-source archive. The extractor bundle carries the applicable LAME 4.0 notice, and the source archive includes the SHA-256-verified LAME source used for MP3 encoding.

Production consumers should pin the exact v1.10.2 profile asset and SHA-256 rather than using `latest`.

## Licensing

The root MIT license covers this repository's original builder/runtime source. It does **not** relicense generated `ffmpeg.wasm`. Profiles that enable GPL FFmpeg components and link x264, including `ffmpeg-filter-builder`, produce GPL-2.0-or-later cores. See `THIRD_PARTY_NOTICES.md` and `docs/LICENSES.md`.


### v1.9.7 Filter Builder speed timestamp fix

Filter Builder runner 0.2.2 gives video filter graphs a minimum 90 kHz time base and rescales decoded frame PTS into that clock before `setpts` is evaluated. The H.264 encoder uses the same fine-grained time base, so speed-up chains such as `setpts=PTS/1.5` no longer collapse adjacent timestamps or trigger non-monotonic DTS errors in the MP4 muxer. The ST/MT browser smoke test now renders and inspects a real 1.5x speed graph.

### v1.9.6 Filter Builder fixes

The Filter Builder runner 0.2.1 treats `trim` / `atrim` filter-source EOF as successful bounded completion and probes the compiled video graph before encoder creation. As a result, long-input previews finalize normally and dimension-changing filters such as `scale`, `crop`, `pad`, and `transpose` are preserved in the encoded output.
