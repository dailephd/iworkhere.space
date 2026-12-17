#!/usr/bin/env bash
set -euo pipefail
umask 0022
export LC_ALL=C LANG=C TZ=UTC PYTHONHASHSEED=0 PYTHONDONTWRITEBYTECODE=1
export SOURCE_DATE_EPOCH=1796417605 BINARYEN_CORES=1
export EM_CACHE=/work/emcache EMCC_TEMP_DIR=/work/tmp TMPDIR=/work/tmp
mkdir -p /work/tmp /work/emcache /work/install /work/ffmpeg-5.1.11 /work/evidence

python3 /tool/archive-audit.py /archive/corresponding-source.tar.gz /archive/relink-inputs.tar.gz /archive/source-distribution-manifest.json /work > /output/archive-audit.txt
mv /work/final-objects/obj /work/obj
for library in libavformat libavfilter libavcodec libswresample libavutil; do
    mv "/work/final-objects/$library" /work/ffmpeg-5.1.11/
done
emcc --version
clang --version
make --version

cd /work/lame-3.100
if [[ "${1:-}" = --witness ]]; then
    python3 - <<'PY'
import difflib
from pathlib import Path

path = Path('libmp3lame/lame.c')
original = path.read_bytes()
include = b'#include "lame.h"'
location = b'lame_init_params(lame_global_flags * gfp)\n{\n\n    int     i;\n    int     j;\n    lame_internal_flags *gfc;\n    SessionConfig_t *cfg;'
assert original.count(location) == 1 and original.count(include) == 1
modified = original.replace(include, b'#include <stdio.h>\n' + include).replace(
    location, location + b'\n\n    fputs("IWH_B2_D_RECIPIENT_LAME_MARKER", stderr);\n    fputc(\'\\n\', stderr);')
path.write_bytes(modified)
diff = difflib.unified_diff(original.decode().splitlines(keepends=True),
                           modified.decode().splitlines(keepends=True),
                           fromfile='a/libmp3lame/lame.c', tofile='b/libmp3lame/lame.c')
Path('/output/lame-recipient-witness.diff').write_text(''.join(diff))
PY
elif [[ $# != 0 ]]; then
    exit 2
fi
export CFLAGS='-O2 -ffile-prefix-map=/work=.'
mapfile -t lame_configuration < /work/source/evidence/retry2-lame-configure-argv.txt
emconfigure ./configure "${lame_configuration[@]}"
emmake make -j3
emmake make install
sha256sum /work/final-objects/lib/libmp3lame.a /work/install/lib/libmp3lame.a
/emsdk/upstream/bin/llvm-nm --defined-only /work/install/lib/libmp3lame.a > /work/evidence/lame-symbols.txt

cd /work/ffmpeg-5.1.11
mapfile -t link < /work/source/evidence/retry2-ffmpeg-link-argv.txt
link=("${link[@]/\/recipe\/binding.js/\/work\/source\/build\/binding.js}")
link=("${link[@]/-Wl,-Map=\/evidence\/retry2-core-link-map.txt/-Wl,-Map=\/work\/evidence\/recipient-link-map.txt}")
printf '%s\n' "${link[@]}" > /output/relink-argv.txt
emcc "${link[@]}" -o /output/ffmpeg-core.js
if grep -Eq 'hip_decode|decodeMP3|decode_layer[123]_frame' /work/evidence/lame-symbols.txt /work/evidence/recipient-link-map.txt; then
    echo 'Unexpected LAME decoder symbol' >&2
    exit 1
fi
grep -E '(^|[^a-zA-Z])lame_init_params($|[^a-zA-Z])' /work/evidence/recipient-link-map.txt | head -n 4 > /output/lame-link-witness.txt
sha256sum /output/ffmpeg-core.js /output/ffmpeg-core.wasm
wc -c /output/ffmpeg-core.js /output/ffmpeg-core.wasm
cp /work/source/experiment/verify.mjs /output/verify.mjs
printf 'Recipient relink complete\n' > /output/build-complete.txt
