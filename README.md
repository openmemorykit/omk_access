# omk_access

Whitelist and connection queue for FiveM, part of OMK, an open source FiveM suite written in TypeScript. It also gives each player an optional priority level that orders the queue.

## Status

Work in progress: this repository holds the skeleton, the shared vocabularies and the network exchanges. The server and client logic comes next.

## What it will do

- A whitelist of player identifiers, off by default, managed in game with the `omk_ui` kit or from the console.
- A connection queue that only acts when the server is full, with priority levels per player.
- No dependency on `omk_ui`: the connection barrier is on the server and keeps working when the kit restarts.

## Commands

```
npm ci
npm run check
```

`npm run check` runs lint, type checks, tests with coverage, the build and the bundle guard. Run it in a `node:22` container if Node is not installed.

## License

MIT, see `LICENSE`.
