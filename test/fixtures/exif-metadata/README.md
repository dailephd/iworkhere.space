# EXIF metadata fixtures

These are original synthetic JPEG, PNG, WebP and ICC fixtures. Their pixels
originate from an independently authored synthetic PPM and their metadata was
constructed independently of the production JPEG implementation. The manifest
pins the retained source bytes; no third-party photographs were used.

A09 retains an unqualified APP4 and is refused. Tests derive an admitted
combination by excluding only that segment. A10a carries MPF and an appended
JPEG. The first structural failure is the nonzero trailer. A pure MPF segment
without a trailer is refused independently. No transformed image from the
feasibility harness is used as an output oracle.
