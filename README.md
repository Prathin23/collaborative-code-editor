# Tandem · Real-time collaborative code editor

[![Verification](https://github.com/Prathin23/collaborative-code-editor/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Prathin23/collaborative-code-editor/actions/workflows/ci.yml)

Edit the same file from three browsers, disconnect one and keep typing. When the third writer reconnects, Yjs merges the edits. Monaco renders remote cursors, and a shared debugger shows the same line and variables for everyone.

![Three writers reviewing the same program and shared debug state](docs/dashboard.png)

## Run the demo

```sh
git clone https://github.com/Prathin23/collaborative-code-editor.git
cd collaborative-code-editor
docker compose up -d --build --wait
```

1. Open [Tandem](http://localhost:8102) in three separate profiles. Choose a name in each. Each filename is a room. Use **Copy link** to join the same file.
2. Load the example once and save a version. Click **Go offline** in the third profile. Insert a different comment at the start of the file in each profile.
3. Click **Reconnect**. Download each copy and compare the text. All three comments should be present exactly once.
4. Click the gutter to share a breakpoint. Run or step through the example. The variables and console are synchronized. Open **History** and restore the saved snapshot. Restoring also saves a recovery copy of the current text.

## Verified behavior

The [GitHub Actions run](https://github.com/Prathin23/collaborative-code-editor/actions/runs/49035483675) opened three isolated Chrome profiles, disconnected one at the network layer and inserted comments at the same document position. All three downloaded files matched byte for byte after reconnection. Each writer's change appeared exactly once. The browser test also checked distinct presence colors, a remote cursor decoration and a shared console value of `965`.

After restoring the saved version, a fresh browser profile retrieved the original program from the server. See the [recorded convergence result](docs/convergence.json) for the merged SHA-256 digest.

## Architecture

```mermaid
flowchart TD
  M["React and Monaco"] <--> Y["Yjs document"]
  Y <--> I["IndexedDB"]
  Y <--> W["WebSocket"]
  W <--> J["Spring Boot room relay"]
  J --> P["PostgreSQL updates"]
  J <--> R["Redis Pub/Sub"]
  M --> H["Snapshot API"]
  H --> P
```

- **Conflict resolution.** The TypeScript client binds Monaco to a Y.Text sequence. Yjs merges edits by identity and causal order. A Y.Map stores the shared step and breakpoint lines. Awareness carries transient names and cursor selections.
- **Reconnection.** IndexedDB retains local edits. The relay subscribes a new connection before replaying the persisted update log. After the ready signal the client sends the merged Yjs state so that disconnected changes reach the room. Duplicate updates are safe. The reconnect delay grows to five seconds.
- **Durability.** Java 21 and Spring Boot persist each edit before publishing through Redis. A per-room SHA-256 constraint skips identical update blobs. Explicit text snapshots are separate from the CRDT log. A restore becomes a new shared edit.
- **Debugging.** An Acorn-based interpreter steps through a small JavaScript subset with numeric declarations, assignments, arithmetic and single-argument `console.log`. It interprets the syntax tree in the browser without evaluating arbitrary code. The editor can hold other text, but arbitrary programs, libraries and breakpoints in loops are outside the debugger's scope.

## Reproduce the tests

Run `mvn verify` with JDK 21 and Maven for the Java room-routing tests. With Docker Compose running and Google Chrome installed, run `pip install playwright==1.55.0` and `python convergence.py`. This creates a unique test room and writes a screenshot and convergence result under `artifacts/`. The production frontend build runs TypeScript checks before bundling.

The browser uses `/ws/{filename}` for edits and presence. `GET` and `POST /api/rooms/{filename}/versions` list and save snapshots. Fetch individual snapshots with `GET /api/rooms/{filename}/versions/{id}`.

## Sandbox boundaries

Designed for trusted local collaboration. Room links carry no access controls. The initial page must load online. Reconnection sends full document state and replays an append-only log, so this demo suits small source files. WebSocket messages are limited to 4 MiB. A live Redis delivery gap may require reconnecting. There is no log compaction.

`docker compose down` stops the services. Adding `-v` deletes server data. IndexedDB stays on the client until site data is cleared.
