# Sync Latency Benchmark

Measured with [`server/scripts/benchmark.mjs`](../server/scripts/benchmark.mjs) against a real MongoDB instance and the live Express + `ws` sync server using 12 concurrent stock `y-websocket` (`WebsocketProvider`) clients in one room.

## How it runs

1. Starts a local `mongod` and the Node sync server (`AUTO_SNAPSHOT_MINUTES=0`).
2. Registers 12 users (all `editor`), connects 12 `WebsocketProvider` instances (`disableBc: true` so every update goes through the WebSocket server rather than `BroadcastChannel`), and waits until all 12 are synced.
3. Sends 15 rounds × 12 editors = **180 writes** (~30 ms between rounds) and measures wall-clock time from `Y.Text.insert()` on the writer until the tagged token arrives at every other peer (**1,980 fan-out deliveries**).
4. Verifies that all 12 replicas converge to the exact same document text (`converged === true`).

## Results (`npm run benchmark`)

Run on Windows (12 simulated editors + server + MongoDB sharing one local host):

| Metric | Value |
|---|---|
| Simulated editors | 12 |
| Total writes | 180 (15 per editor) |
| Fan-out deliveries | 1,980 |
| All replicas converged | `true` |
| Total run duration | 4,073 ms |
| **p50 latency** | **338.81 ms** |
| **p95 latency** | **1,162.24 ms** |
| p99 latency | 1,371.19 ms |
| max latency | 1,510.47 ms |

> **Note:** In this single-host burst test, all 12 `WebsocketProvider` clients plus the server and `mongod` run on the same machine, and each round fires 12 synchronous `insert()` calls back-to-back (132 WebSocket broadcasts per 30 ms burst), so client event-loop queuing dominates p95/p99. You can re-run with custom parameters via `EDITORS=20 EDITS=10 npm run benchmark` in `server/`.
