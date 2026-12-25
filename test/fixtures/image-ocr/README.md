# Image OCR fixtures

These images and their independent transcripts are retained byte for byte from
the synthetic P1-B corpus. The browser generator rendered the independently
written lines into 2D OffscreenCanvas PNGs. The corpus contains original
synthetic content and no uploaded source images. The manifest gives dimensions,
generation identity and the SHA-256 of every file and reference transcript.

B01 and B02 are the clean printed-English set. Its character error rate uses
the sum of edits divided by the sum of the reference code-point counts. B03
through B06 and B08 exercise other conditions separately. B07a through B07d
cover truncated, invalid, unsupported and empty source input. The transcripts
were written before recognition and are the accuracy oracle for browser
acceptance.
