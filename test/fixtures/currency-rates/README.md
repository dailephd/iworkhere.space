# Currency rate fixtures

The daily XML starting point is the ECB euro foreign exchange reference-rate file received on 2026-12-15 at 12:11:30 UTC. The sanitized test inputs include historical and invalid responses, synthetic malformed variants, and corrected f13 revision cases. Their source identities are recorded in manifest.json. These are frozen inputs for hermetic tests.

The gzip files reproduce the independent P1 decimal and rational calculation oracle and contain 10,800 cases. The TARGET closing dates are transcribed from the P1 independently recorded 2026?2028 schedule evidence. Fixtures are test-only. Final public ECB attribution wording remains a separate publication review.
