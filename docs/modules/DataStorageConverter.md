# Module: Data Storage Converter

`src/module/tool/converter/dataStorageConverter.ts` is the pure domain module
for `data-storage-converter` (v0.7.0 B4). It has no React or browser dependency
and uses [Converter Arithmetic](ConverterArithmetic.md) unchanged. It is not a
file-size formatter: the rounded `formatPdfBytes` and `formatImageFileBytes`
display helpers stay private to the document and image tools and are not used.

## Units

| Id | Label | Symbol | Bits |
|---|---|---|---|
| `bit` | Bit (bit) | bit | 1 |
| `B` | Byte (B) | B | 8 |
| `kB` | Kilobyte (kB) | kB | 8 × 1000 |
| `MB` | Megabyte (MB) | MB | 8 × 1000² |
| `GB` | Gigabyte (GB) | GB | 8 × 1000³ |
| `TB` | Terabyte (TB) | TB | 8 × 1000⁴ |
| `PB` | Petabyte (PB) | PB | 8 × 1000⁵ |
| `KiB` | Kibibyte (KiB) | KiB | 8 × 1024 |
| `MiB` | Mebibyte (MiB) | MiB | 8 × 1024² |
| `GiB` | Gibibyte (GiB) | GiB | 8 × 1024³ |
| `TiB` | Tebibyte (TiB) | TiB | 8 × 1024⁴ |
| `PiB` | Pebibyte (PiB) | PiB | 8 × 1024⁵ = 2⁵³ |

`DATA_STORAGE_UNIT_LIST` holds them in that order. Ids are case-sensitive and the
result symbol is the id itself, so a result keeps the exact destination case.
The tool's default is GB to GiB.

## Factors and provenance

The bit is the canonical base. 1 byte is 8 bits. Decimal (SI) prefixes use
powers of 1000 bytes and binary (IEC) prefixes use powers of 1024 bytes:
1 kB = 1000 B, 1 MB = 1000000 B, 1 GB = 1000000000 B, 1 TB = 1000000000000 B,
1 PB = 1000000000000000 B; 1 KiB = 1024 B, 1 MiB = 1048576 B,
1 GiB = 1073741824 B, 1 TiB = 1099511627776 B, 1 PiB = 1125899906842624 B.

Each factor is built on demand from strings by repeated `BigInt`
multiplication (no bigint literal, no bigint exponentiation, no `Number`) and
held as an exact rational. A conversion is `value × from-factor ÷ to-factor`.
Binary prefixes are separate units, not spellings of decimal ones; there is no
KB, Kb, Mb or any other synonym or case folding.

Sources (no runtime request is made to any of them):

- NIST SP 330, SI prefixes:
  https://www.nist.gov/pml/special-publication-330/sp-330-section-3
- NIST summary of the IEC binary prefixes:
  https://pml.nist.gov/cuu/Units/binary.html

## Interface

`convertDataStorage(raw: string, from: DataStorageUnit, to: DataStorageUnit)`
returns `{ ok: true, text, rounded }` or `{ ok: false, code, field }`. The checks
run in the same order as the other converters: source unit, destination unit
(including same-unit requests), input grammar, negative value, then arithmetic
and display bounds. The input grammar is the shared one: at most 64 UTF-16 code
units before trimming, an optional ASCII sign, 1 to 30 integer digits and an
optional point with 1 to 24 fractional digits, leading zeros counted. Negative
amounts are rejected and every spelling of zero, including `-0`, returns `0`.
Missing `BigInt` returns `unsupported-arithmetic` before any factor is built.

## Exact output

Every factor has only 2 and 5 as prime factors, and every accepted decimal
input has a denominator of the form 2ᵃ5ᵇ, so every valid result terminates. The
shared formatter therefore writes it exactly and `rounded` is always `false`;
the 18-significant-digit rule, which applies only to results that never end, is
never reached. Results keep every integer digit, use no exponent or grouping and
drop trailing fractional zeros.

Bounds: the largest ratio is 2⁵³ (PiB to bit). The largest input,
10³⁰ − 10⁻²⁴, gives at most 46 integer digits
(`9007199254740991999999999999999999999999999999.999999990992800745259008`).
The smallest positive input, 10⁻²⁴, divided by 2⁵³ needs 77 fractional digits.
Both fit the arithmetic owner's 48 integer and 100 fractional digit bounds, and
intermediate parts stay far below its 256-digit cap, so no accepted input
produces `result-out-of-range`. A displayed result may be longer than the input
grammar allows; entering it again is refused, never shortened.

## Fractions and scope

Fractional bits and bytes are mathematical quantities: 0.5 B = 4 bit and
1 bit = 0.125 B. They do not claim that a fraction of a bit can be addressed or
stored, and nothing is rounded to whole bytes or bits. The module converts
stored quantities only. There is no throughput or bits per second, transfer
time, file-system allocation, compression, device efficiency, exabyte or
exbibyte unit, or other prefix.

## Tests

`dataStorageConverter.test.ts` (384 tests) covers:

- labels, symbols and order;
- the 23 required reference vectors and further decimal/binary inverses
  (1 TiB = 1.099511627776 TB, 1 PB = 0.88817841970012523233890533447265625 PiB);
- decimal versus binary prefixes at every power;
- 1.5 PiB and 1 PiB plus 10⁻²⁴ PiB in bits;
- adjacent integers around `Number.MAX_SAFE_INTEGER`;
- identity, zero, signed zero and negative input in all 144 ordered pairs;
- the largest and smallest inputs, and an output-bound proof that the widest
  integer part over all pairs is 46 digits and the longest fraction 77;
- grammar errors, unknown and incorrectly cased units (KB, Kb, Mb, gib, b, EB
  and others) and missing `BigInt`.

An independent oracle uses literal bit counts per unit and its own exact
decimal writer. Over all 144 pairs and 13 inputs it requires the exact text and
`rounded: false`. It also checks that each shown value times the reverse ratio
is exactly the input, and that the reverse conversion returns the canonical
input when the shown text fits the input grammar and is refused when it does not.

Mutation controls were each detected: a wrong bit-to-byte factor, decimal
prefixes using 1024, binary prefixes using 1000, a reversed ratio, exact
integers routed through `Number`, an omitted negative check, premature rounding
to whole bits, fractional precision lost through `Number`, long exact results
marked as rounded, and case-insensitive unit folding.

`guideExample.test.tsx` recomputes the guide's examples through
`convertDataStorage`.
