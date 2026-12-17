# Background removal fixtures

The manifest records each file’s byte size, SHA-256, and provenance. The numbered fixtures are exact copies of the synthetic assets from the private P1 C qualification. The P1 geometry generated the reference masks independently of the model. No photographs or model weights are included.

- C01 has one shaded disk on a uniform background. C02 uses a more complex synthetic background. C05 contains three shapes. Its label image assigns a separate nonzero sample to each object.
- C04s labels the core and thin strands separately. C06 contains both an opaque region and a partially transparent region. The alpha invariant and thresholded IoU address different properties.
- C07 supplies uniform black, gray, and white images. C08 supplies empty, invalid, and truncated inputs. C09 supplies a 12 MP image and two above-cap images.
- The JPEG has a 3 × 2 encoded grid and EXIF Orientation 6. Its decoded dimensions are 2 × 3. The opaque WebP is a 4 × 3 uniform lossless image. The 2 × 2 straight-RGBA PNG has source samples [17,19,23,0], [101,203,251,1], [66,78,29,128], and [11,12,13,255]. These three files were generated from fixed synthetic pixels with the existing local Sharp installation.

The grayscale reference PNGs use 255 for expected foreground and 0 for background. The supplied label PNGs add distinct regions for per-object or per-detail comparisons. The independent tests also use malformed header bytes, literal RGBA and mask vectors, and bounded synthetic stream payloads.
