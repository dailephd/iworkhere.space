# Background removal fixtures

The manifest records the numbered fixtures’ byte sizes, SHA-256 hashes and
provenance. Those fixtures are exact copies of the synthetic P1 C assets.
The P1 geometry generated reference masks independently of the model.

- C01 has one shaded disk on a uniform background. C02 uses a more complex synthetic background. C05 contains three shapes. Its label image assigns a separate nonzero sample to each object.
- C04s labels the core and thin strands separately. C06 contains both an opaque region and a partially transparent region. The alpha invariant and thresholded IoU address different properties.
- C07 supplies uniform black, gray, and white images. C08 supplies empty, invalid, and truncated inputs. C09 supplies a 12 MP image and two above-cap images.
- The JPEG has a 3 × 2 encoded grid and EXIF Orientation 6. Its decoded dimensions are 2 × 3. The opaque WebP is a 4 × 3 uniform lossless image. The 2 × 2 straight-RGBA PNG has source samples [17,19,23,0], [101,203,251,1], [66,78,29,128], and [11,12,13,255]. These three files were generated from fixed synthetic pixels with the existing local Sharp installation.

The grayscale reference PNGs use 255 for expected foreground and 0 for background. The supplied label PNGs add distinct regions for per-object or per-detail comparisons. The independent tests also use malformed header bytes, literal RGBA and mask vectors, and bounded synthetic stream payloads.

The qualification directory supplies the exact low-contrast synthetic image,
its independent reference, and Jeremy Bishop’s
[Curly hair and freckles man](https://commons.wikimedia.org/wiki/File:Curly_hair_and_freckles_man_(Unsplash).jpg),
identified by Wikimedia Commons as [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
The approved 1296 × 1944 derivative uses orientation correction, Lanczos
resizing and RGB JPEG encoding. The browser specification verifies the hashes.
