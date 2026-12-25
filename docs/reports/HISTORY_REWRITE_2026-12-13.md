# Repository history rewrite, 2026-12-13

The repository history was rewritten to remove internal documents that were not
intended for publication. All branches and the 12 release tags were replaced.

## What changed and what did not

- Every surviving commit keeps its author, dates and files, except the removed
  documents. Commits that contained nothing else were dropped. Commit hashes
  and GitHub commit signatures changed.
- This was checked commit by commit against a private copy of the original
  history before the branches and tags were replaced.

## Reading older records

Release notes, reports and status entries written before 2026-12-13 quote the
commit hashes of the original history. Those hashes are left as written: tests,
builds, deployments and acceptance runs were performed against those original
commits. They were not repeated against the rewritten ones, so a record must not
be read as validation of a current hash.

Each release tag now points to the commit below, which is the rewritten
equivalent of the release commit named in the historical records.

| Release | Current tag commit |
|---|---|
| `v0.2.0` | `62c7d04225c1596c5e2528db39e94653c76c5e8b` |
| `v0.3.0` | `46b6e0f0494b4e5c615797b38cbc02ad53cbf264` |
| `v0.3.1` | `5b603d1f35f561fd0c1029ad0c095eec75218a91` |
| `v0.4.0` | `774103cb1e2dec15b03112336ffe59bd7ce2d2fe` |
| `v0.4.1` | `8a5307fd0675a483cbc5138389e0818f4b77d46f` |
| `v0.4.2` | `9f33e6e4106ad14c103a5876c14c49a17cc2e596` |
| `v0.4.3` | `a3289a3e3ed3e19f8998dbe4c75f9528f698ac8f` |
| `v0.4.4` | `786dbfde37379f3cc47a16d53845413804f53b90` |
| `v0.5.0` | `e421c2fb42ef3e8bde4319a8558719e115dc24c6` |
| `v0.6.0` | `2d97b30160fb8307944bcff4ad53221e65ab166f` |
| `v0.6.1` | `7ad803e8c411f27c4fe71b2ffd4597eb70ca48a6` |
| `v0.7.0` | `d92cf6dd8d449a5bb891cfa5cc3af53fb4e7f33a` |

Mappings for other commits are retained privately by the maintainer.
