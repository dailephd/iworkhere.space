# AVIF still-image encoder notices

The applicable software licenses permit commercial use and redistribution of
the identified implementation, subject to the documented license conditions.
This notice covers the single-thread encoder. AVIF decoding uses the installed
browser. The jSquash WASM decoder, multithreaded encoder and feature-detection
wrapper are outside this delivery.

| Encoder input | Bytes | SHA256 |
| --- | ---: | --- |
| `codec/enc/avif_enc.js` | 39,621 | `c6805e62cae5c1b9870fcc0448437da9e4edfc58c3da264af52361281082c63c` |
| `codec/enc/avif_enc.wasm` | 3,485,872 | `d9f2a95164362af48558d176e619becfd49dd97b50b86c679b47100860522b3d` |

These inputs are from `@jsquash/avif 2.1.1` at jSquash revision
`b7fa9ac9ec02f224847ad23d19d115f9e296a368`. The application bundles the JS
input and preserves the WASM bytes. [jSquash source](https://github.com/jamsinclair/jSquash/tree/b7fa9ac9ec02f224847ad23d19d115f9e296a368/packages/avif) ·
[Apache-2.0 license](../jsquash-avif-LICENSE.txt).

## Codec attribution

- **libavif 1.0.1.** Joe Drago and contributors. BSD-2-Clause with per-file
  terms included in the notice, including VideoLAN and dav1d authors for the
  OBU code. The encoder uses libavif's library build. The upstream license's
  app and example attributions are also retained. [Exact upstream text](https://raw.githubusercontent.com/AOMediaCodec/libavif/v1.0.1/LICENSE).
- **libaom 3.7.0.** Alliance for Open Media and contributors. BSD-2-Clause
  copyright conditions and the separate Alliance for Open Media Patent License
  1.0. The recipe disables the decoder and multithreading for this encoder.
  [Copyright license](https://aomedia.googlesource.com/aom/+/refs/tags/v3.7.0/LICENSE) ·
  [Patent license](https://aomedia.googlesource.com/aom/+/refs/tags/v3.7.0/PATENTS).
- **SharpYUV.** Google Inc. and libwebp contributors at
  `e2c85878f6a33f29948b43d3492d9cdaf801aa54`. BSD-3-Clause, with Google's
  separate additional patent grant on its stated scope. [Copyright license](https://raw.githubusercontent.com/webmproject/libwebp/e2c85878f6a33f29948b43d3492d9cdaf801aa54/COPYING) ·
  [Patent text](https://raw.githubusercontent.com/webmproject/libwebp/e2c85878f6a33f29948b43d3492d9cdaf801aa54/PATENTS).

[Full third-party notices](../jsquash-avif-THIRD-PARTY-NOTICES.txt) ·
[Combined patent notices](../jsquash-avif-PATENTS.txt) ·
[Verbatim libaom patent license](AOMedia-PATENTS.txt) ·
[Verbatim SharpYUV patent notices](SharpYUV-PATENTS.txt).

## SDK attribution

The [AVIF build entry](https://raw.githubusercontent.com/jamsinclair/jSquash/b7fa9ac9ec02f224847ad23d19d115f9e296a368/packages/avif/codec/package.json)
selects Emscripten SDK 3.1.57. The SDK release manifest maps it to
`523b29e1b99a61069a2fa9f9d3cc9be1c4c53d4d`. Its DEPS file pins Emscripten
`1df9c1977b49926c1efca672c31414da45c0c7bb`, LLVM
`ccdebbae4d77d3efc236af92c22941de5d437e01` and Binaryen
`f0dd9941de2df62e0a29f2faeadf007e37a425a9`. Binaryen is a build tool in the
published SDK. [SDK release manifest](https://raw.githubusercontent.com/emscripten-core/emsdk/3.1.57/emscripten-releases-tags.json) ·
[SDK release DEPS](https://chromium.googlesource.com/emscripten-releases/+/523b29e1b99a61069a2fa9f9d3cc9be1c4c53d4d/DEPS).

The retained third-party notices contain the exact Emscripten MIT/NCSA terms
and musl copyright notices. The following supplemental texts carry attribution
for the selected SDK and its relevant runtime families. The inventory retains
the applicable notices conservatively for the optimized build, whose stripped
binary lacks a per-object link map.

- Emscripten authors, generated glue and Embind. [Authors](emscripten-AUTHORS) ·
  [Native Embind notice](emscripten-embind-SOURCE-NOTICE.txt) ·
  [JavaScript Embind notice](emscripten-embind-js-SOURCE-NOTICE.txt) ·
  [Syscall stubs notice](emscripten-syscall-stubs-SOURCE-NOTICE.txt) ·
  [Emscripten license](https://raw.githubusercontent.com/emscripten-core/emscripten/1df9c1977b49926c1efca672c31414da45c0c7bb/LICENSE).
- Rich Felker and the musl contributors. [Pinned musl copyright](https://raw.githubusercontent.com/emscripten-core/emscripten/1df9c1977b49926c1efca672c31414da45c0c7bb/system/lib/libc/musl/COPYRIGHT).
- Doug Lea's dlmalloc 2.8.6 and Emscripten integration. [Allocator attribution](dlmalloc-SOURCE-NOTICE.txt) ·
  [Pinned source](https://raw.githubusercontent.com/emscripten-core/emscripten/1df9c1977b49926c1efca672c31414da45c0c7bb/system/lib/dlmalloc.c).
- LLVM contributors, Apache-2.0 with LLVM Exceptions and the detailed
  component notices. [libc++](llvm-libcxx-LICENSE.TXT) ·
  [libc++abi](llvm-libcxxabi-LICENSE.TXT) ·
  [compiler-rt](llvm-compiler-rt-LICENSE.TXT) · [libunwind](llvm-libunwind-LICENSE.TXT) ·
  [Pinned LLVM source](https://github.com/llvm/llvm-project/tree/ccdebbae4d77d3efc236af92c22941de5d437e01).

This notice and its linked texts accompany the binary distribution of the
identified encoder. AOM Patent License 1.0 §1.2.1(b) covers reproduction of
the license with binary distributions. The direct grant also conditions
coverage on availability of the licensee's Necessary Claims and is subject
to the defensive termination terms in §1.3.
[AOM Patent License 1.0](https://aomedia.org/license/patent-license/).
