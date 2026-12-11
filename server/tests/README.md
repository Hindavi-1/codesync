# `server/tests/` - folder guide

**Purpose:** Automated tests (run with `npm test`, no DB needed).

## Already here (done)
- `convergence.test.js` random concurrent edits converge
- `sync.test.js` fake sockets: edit propagation, viewers cannot write, role downgrade, persistence round-trip

## Expected / TODO for TRAE
- REST integration tests (supertest + mongodb-memory-server): auth, rooms, permissions matrix
- Load/benchmark script: N simulated clients, report p95 sync latency (put numbers in README)

> Keep this file updated when you add or finish things in this folder.
