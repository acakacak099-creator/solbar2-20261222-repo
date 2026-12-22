// Tidepool Compass — cross-sectional rotation on hourly Solana bars.
// Every 8 bars, rank the 7 symbols by volatility-penalised log momentum
// blended over 12h and 36h horizons, requiring the two horizons to agree
// in sign. Hold the top 3 names that clear a small positive hurdle,
// weight them by score, and scale total exposure by market breadth
// (how many symbols trend up). A 9% trailing stop per position and a
// portfolio drawdown brake keep a bad final window survivable; drift-only
// rebalancing limits fee churn (10bps fee + 5bps slippage per fill).
import { runBars } from './vendor/makefun-bars.ts';

const REBALANCE_EVERY = 6;
const TOP_N = 3;
const MAX_WEIGHT = 0.24;
const HURDLE = 0.004;
const TRAIL = 0.09;

const history = new Map<string, number[]>();
const peaks = new Map<string, number>();
let peakEquity = 0;
let lastRebalance = -100;

function logReturn(closes: number[], bars: number): number {
  if (closes.length <= bars) return 0;
  const a = closes[closes.length - 1 - bars];
  const b = closes[closes.length - 1];
  return a > 0 && b > 0 ? Math.log(b / a) : 0;
}

function realisedVol(closes: number[], bars: number): number {
  const n = Math.min(bars, closes.length - 1);
  if (n < 4) return 0.02;
  let mean = 0;
  const rets: number[] = [];
  for (let i = closes.length - n; i < closes.length; i++) {
    const r = Math.log(closes[i] / closes[i - 1]);
    rets.push(r);
    mean += r;
  }
  mean /= rets.length;
  let varSum = 0;
  for (const r of rets) varSum += (r - mean) * (r - mean);
  return Math.sqrt(varSum / rets.length) || 0.02;
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      const sym = state.symbols.get(bar.symbol);
      if (!sym) continue;
      const price = Number(BigInt(bar.c)) / 10 ** sym.price_scale;
      if (!(price > 0)) continue;
      const arr = history.get(bar.symbol) ?? [];
      arr.push(price);
      if (arr.length > 120) arr.shift();
      history.set(bar.symbol, arr);
      const held = state.positions.get(bar.symbol);
      if (held && held.qty > 0n) {
        peaks.set(bar.symbol, Math.max(peaks.get(bar.symbol) ?? price, price));
      } else {
        peaks.delete(bar.symbol);
      }
    }
    if (state.warmingUp) return [];

    const equity = Number(state.equity) / 1e6;
    peakEquity = Math.max(peakEquity, equity);
    const drawdown = peakEquity > 0 ? 1 - equity / peakEquity : 0;

    const orders: any[] = [];

    // Trailing stops run every bar, independent of the rotation clock.
    for (const [symbol, pos] of state.positions) {
      if (pos.qty <= 0n) continue;
      const closes = history.get(symbol);
      const peak = peaks.get(symbol);
      if (!closes?.length || !peak) continue;
      const last = closes[closes.length - 1];
      if (last < peak * (1 - TRAIL)) {
        orders.push({ side: 'sell', symbol, qty: pos.qty, max_slippage_bps: 300 });
        peaks.delete(symbol);
      }
    }
    if (orders.length) return orders;

    if (state.seq - lastRebalance < REBALANCE_EVERY) return [];
    if ([...history.values()].some((a) => a.length < 37)) return [];
    lastRebalance = state.seq;

    // Score every symbol; breadth counts how many trend up on 36h.
    const scored: { symbol: string; score: number }[] = [];
    let breadth = 0;
    for (const [symbol, closes] of history) {
      const fast = logReturn(closes, 12);
      const slow = logReturn(closes, 36);
      if (slow > 0) breadth++;
      if (fast <= 0 || slow <= 0) continue;
      const vol = realisedVol(closes, 36);
      const score = (0.65 * fast + 0.35 * slow) / (0.01 + vol * 6);
      if (score > HURDLE) scored.push({ symbol, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const picks = scored.slice(0, TOP_N);

    // Exposure follows breadth, braked by drawdown.
    let exposure = 0.2 + 0.1 * breadth;
    if (drawdown > 0.06) exposure *= 0.5;
    exposure = Math.min(exposure, 0.85);

    const totalScore = picks.reduce((s, p) => s + p.score, 0) || 1;
    const target = new Map<string, number>();
    for (const p of picks) {
      target.set(p.symbol, Math.min(MAX_WEIGHT, (exposure * p.score) / totalScore));
    }

    // Sell names that dropped out or are far above target.
    for (const [symbol, pos] of state.positions) {
      if (pos.qty <= 0n) continue;
      const value = Number(state.value(symbol, pos.qty)) / 1e6;
      const weight = equity > 0 ? value / equity : 0;
      const want = target.get(symbol) ?? 0;
      if (want === 0) {
        orders.push({ side: 'sell', symbol, qty: pos.qty, max_slippage_bps: 300 });
      } else if (weight > want * 1.6) {
        const excess = (weight - want) / weight;
        const qty = (pos.qty * BigInt(Math.floor(excess * 1000))) / 1000n;
        if (qty > 0n) orders.push({ side: 'sell', symbol, qty, max_slippage_bps: 300 });
      }
    }
    if (orders.length) return orders;

    // Buy underweight picks with available cash.
    let cash = Number(state.cash) / 1e6;
    for (const p of picks) {
      const want = target.get(p.symbol) ?? 0;
      const pos = state.positions.get(p.symbol);
      const value = pos ? Number(state.value(p.symbol, pos.qty)) / 1e6 : 0;
      const weight = equity > 0 ? value / equity : 0;
      const gap = want - weight;
      if (gap < 0.03) continue;
      const spend = Math.min(gap * equity, cash * 0.98);
      if (spend < 5) continue;
      const room = Number(state.weightRoom(p.symbol)) / 1e6;
      const notional = Math.min(spend, room);
      if (notional < 5) continue;
      orders.push({
        side: 'buy',
        symbol: p.symbol,
        notional_quote_units: BigInt(Math.floor(notional * 1e6)),
        max_slippage_bps: 300,
      });
      cash -= notional;
    }
    return orders.slice(0, 16);
  },
});
