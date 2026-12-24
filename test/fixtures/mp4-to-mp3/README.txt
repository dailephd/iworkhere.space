Synthetic MP4 fixture provenance

The ten checked-in fixture inputs are byte-verified copies of the retained P1 D fixtures. They are synthetic media and test-only format descriptions created for feasibility. The exact native fixture recipe, stream identities and probe reports are retained in .my-dev-kit-workflow/tmp/v0.9.0/p1/d/report.txt and its fixture/native records. See the neighboring manifest for byte sizes and SHA256.

D01 has five seconds of ordinary stereo AAC under video and carries synthetic tags/chapters.
D02 has video without audio. D03 has a four-second 440 Hz first audio stream and a six-second 880 Hz second audio stream.
D04 is mono. D05 is 48 kHz stereo. D10 is 48 kHz with six channels.
D06a lacks a complete movie box. D06b is a truncated faststart input.
D07 uses an unadmitted first audio codec. DS1 is ordinary playlist text with a renamed suffix.

D08 and D09 remain in the private qualification archive and are not duplicated here. D08 exceeds the admitted byte cap at 26601114 bytes. The qualified D09 binary evidence establishes 1200 seconds of 22.05 kHz mono source and complete 44.1 kHz/192 kb/s MP3. Unit tests exercise declared size and duration neighbors, construct independent frame and container witnesses, and verify their expected behavior without a native engine.
