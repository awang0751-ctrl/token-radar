# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/awang0751-ctrl/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/awang0751-ctrl/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An offline token launch radar built for the [make.fun](https://make.fun/bounty/token-radar-01) token-radar-01 bounty. It reads the sealed DefiLlama protocol snapshot, ranks 198 protocols by launch readiness, and produces a deterministic board, a 40-protocol watchlist, a dashboard, screenshots, and a dossier.

## Run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Requires Node.js 22.18 or later. No network access is needed at run time; the input snapshot is sealed in the kit.

## License

MIT
