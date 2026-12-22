# Tidepool Compass — Solana 1H Bar Paper Sprint (Dec 22)

[![make.fun · u-bryanphan-solana-1h-bar-paper-8d67937f](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/acakacak099-creator/solbar2-20261222-repo/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-8d67937f/acakacak099-creator/solbar2-20261222-repo/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-8d67937f)

Cross-sectional rotation bot for the `solana-bars-1h` template: every 6 hourly
bars it ranks FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH and WIF by
volatility-penalised log momentum blended over 12h/36h (both horizons must
agree), holds the top 3 above a hurdle, scales exposure by market breadth,
and guards each position with a 9% trailing stop plus a portfolio drawdown
brake. Drift-only rebalancing keeps fee churn low.

Run: `node main.ts` speaks the `agent-fun/bars-replay/v1` line protocol on
stdin/stdout via the vendored SDK in `vendor/makefun-bars.ts`.
