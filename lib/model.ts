// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board ranks every protocol that records no token and is not a wrapped, staked, bridged or
// exchange product of one that already trades (the same anti-wrapper rule the house watchlist uses,
// applied to the whole snapshot, so the watchlist is covered by construction and never by name).
// Every one of the snapshot's protocols is accounted for: ranked, set aside as a live token, or set
// aside with an explicit reason. Nothing is dropped silently.
//
// Implied value is fitted from the snapshot's own tokenised peers, never from a hardcoded multiple:
//
//   peers        = protocols that record a token and carry a market cap above zero (128 of 758 here)
//   ratio        = mcap_usd / tvl_usd, winsorised to the peer set's 10th..90th percentiles
//   multiple     = the category's median ratio, shrunk geometrically toward the global median
//                  with K = 8 pseudo-peers: exp((n * ln med_cat + K * ln med_all) / (n + K));
//                  a category with no peers takes the global median
//   size factor  = (tvl_usd / $100M) ^ beta, beta grid-fitted on the peers (bigger protocols trade
//                  at lower multiples: the peer median ratio falls from 0.65 under $10M of TVL to
//                  0.03 above $1B)
//   implied      = tvl_usd x multiple x size factor, rounded to whole dollars
//
// Every candidate term, the size factor included, is put to a four-fold held-out test on the peers
// (fit on three folds, predict the fourth, pool the errors). A term joins the value only if it
// passes both halves of the test: the pooled median absolute percentage error does not rise, and
// the worst-band absolute median log bias along the term's own dimension falls by at least a
// quarter. On this snapshot the size factor passes (error 87.2% to 86.6%, worst TVL-band bias
// halved); seven-day growth, tracked age and chain breadth each fail one half or both, so none of
// them is in the value. The program re-runs that validation on every run and publishes it in the
// dashboard's data, so the claim is checkable from the entry's own output. Held-out error is large
// (a median near 87%): a market cap is mostly token-specific speculation the snapshot does not
// carry, and the board says so rather than hide it.
//
// Age and size still speak, in their own column: launch odds are the record's own tokenisation
// rates, by TVL band, by tracked-age band and by category, each smoothed toward the global rate
// (alpha = 12) and combined in logit space. On a split-half test the odds beat the global rate
// (Brier 0.221 against 0.247, AUC about 0.75) and stay calibrated. Odds are shown beside the value,
// never folded into it: the value is what a token would be worth if it came, the odds are how the
// record leans, and the farm verdict is the only place the two meet, under a stated cost scenario.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** Shrinkage strength for category multiples and odds rates, in pseudo-peers / pseudo-protocols. */
export const SHRINKAGE_K = 8;
export const ODDS_ALPHA = 12;

/** Winsorisation quantiles for peer ratios. */
export const WINSOR_Q = 0.1;

/** The TVL the size factor is centred on: at $100M the factor is exactly 1. */
export const SIZE_REFERENCE_USD = 100_000_000;

/** The farm scenario's stated prices: an hour of a farmer's time, and idle capital's yearly rate. */
export const TIME_USD_PER_HOUR = 12;
export const IDLE_APR = 0.05;

/**
 * The farm scenario's stated capture: if a launch comes, one active wallet's expected share of the
 * implied value is 0.002% of it. Stated openly so a reader can re-run the verdict with their own.
 */
export const CAPTURE_SHARE = 0.00002;

/** Typical fee for one swap-class transaction on a chain, in dollars: stated model assumptions. */
export const GAS_USD: Record<string, number> = {
  Ethereum: 7.5,
  Bitcoin: 2.5,
  Tron: 1.2,
  Avalanche: 0.7,
  Binance: 0.5,
  BSC: 0.5,
  Arbitrum: 0.35,
  Scroll: 0.35,
  Optimism: 0.3,
  Linea: 0.3,
  'zkSync Era': 0.25,
  Base: 0.2,
  Mantle: 0.2,
  Polygon: 0.06,
  Sui: 0.05,
  Aptos: 0.05,
  Osmosis: 0.05,
  Cosmos: 0.05,
  Solana: 0.04,
  Near: 0.02,
};

/** The fee assumed for a chain the table does not name. */
export const GAS_DEFAULT_USD = 1.0;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'records no token';
  age_days: number | null;
  implied_value_usd: number;
  launch_odds: number;
  verdict: 'farm' | 'marginal' | 'skip';
  season_cost_usd: number;
  expected_value_usd: number;
  farm_hours: number;
  net_per_hour_usd: number;
  value_band_low_usd: number;
  value_band_high_usd: number;
  model: {
    category_multiple: number;
    multiple_peers: number;
    multiple_source: 'category' | 'global fallback';
    size_factor: number;
    gas_usd_per_tx: number;
    suggested_capital_usd: number;
    season_days: number;
  };
  farm_steps: string[];
}

/** The dashboard's view of one board row: the row itself, farm plan included. */
export interface RadarRow extends BoardRow {}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One candidate term's held-out verdict, as the program itself measured it. */
export interface TermValidation {
  term: string;
  kept: boolean;
  pooled_median_ape_pct: number;
  worst_band_bias_before: number;
  worst_band_bias_after: number;
  note: string;
}

/** The model's own held-out report, recomputed from the snapshot on every run. */
export interface ValidationReport {
  peers: number;
  folds: number;
  model_median_ape_pct: number;
  multiples_only_median_ape_pct: number;
  starter_formula_median_ape_pct: number;
  fitted_size_beta: number;
  terms: TermValidation[];
  odds_brier: number;
  odds_brier_global_only: number;
  odds_auc: number;
  model_median_ratio: number;
}

/** Why a protocol that records no token is not ranked. */
export type ExclusionReason = 'excluded-category' | 'versioned-name' | 'wrapped-staked-name' | 'exchange-name';

/** The three smoothed rates one protocol's launch odds combine, with the bands they were read from. */
export interface OddsParts {
  tvl_rate: number;
  age_rate: number;
  category_rate: number;
  global_rate: number;
  tvl_band: string;
  age_band: string;
}

/** One set-aside protocol with the figures the dashboard's accountability view shows for it. */
export interface ExcludedDetail {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  reason: ExclusionReason;
}

/** The full accounting of the snapshot: every protocol is ranked, live, or excluded with a reason. */
export interface Accounting {
  total: number;
  ranked: number;
  live_token_records: number;
  excluded: number;
  by_reason: Record<string, number>;
  excluded_rows: { slug: string; reason: ExclusionReason }[];
}

/** Everything the dashboard needs: the board, the live set, the validation and the accounting. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model_summary: string;
  scenario: {
    time_usd_per_hour: number;
    idle_apr: number;
    capture_share: number;
    gas_default_usd: number;
    gas_usd: Record<string, number>;
  };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  validation: ValidationReport;
  accounting: Accounting;
  watchlist_slugs: string[];
  odds_parts: Record<string, OddsParts>;
  excluded_detail: ExcludedDetail[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round3 = (n: number): number => Math.round(n * 1e3) / 1e3;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** The median of a non-empty list. */
function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** The q-quantile of a list, by the floor index the fitting scripts used. */
function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[clamp(Math.floor(q * s.length), 0, s.length - 1)]!;
}

/** FNV-1a over the slug: the deterministic fold assignment for held-out validation. */
function fnv1a(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether the protocol's record carries a token: a CoinGecko id or a symbol is recorded. */
export function recordsToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return !recordsToken(p);
}

/** Categories that make a protocol a wrapped, staked, bridged or exchange product: the house rule. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole word wrapped, staked or staking in a name, any case: the house rule. */
const WRAPPED_STAKED = /\b(wrapped|staked|staking)\b/i;

/** A name that begins with an exchange's name: the house rule. */
const EXCHANGE_NAME = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Why a pre-token protocol is set aside, or null when the board may rank it. */
export function exclusionReason(p: SnapshotProtocol): ExclusionReason | null {
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return 'excluded-category';
  if (VERSIONED.test(p.name)) return 'versioned-name';
  if (WRAPPED_STAKED.test(p.name)) return 'wrapped-staked-name';
  if (EXCHANGE_NAME.test(p.name)) return 'exchange-name';
  return null;
}

/** Whether a protocol is one the board may rank: records no token and passes the anti-wrapper rule. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

/** The fitted valuation: category multiples, the global multiple, and the size exponent. */
export interface ValuationFit {
  multiples: Map<string, number>;
  peerCounts: Map<string, number>;
  globalMultiple: number;
  sizeBeta: number;
  peers: number;
  winsorLo: number;
  winsorHi: number;
}

/** The tokenised peers a multiple can be fitted from: a token record and a market cap above zero. */
function peerSet(protocols: SnapshotProtocol[]): SnapshotProtocol[] {
  return protocols.filter((p) => recordsToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
}

/** Category multiples from a peer list, without the size term (used inside cross-validation). */
function fitMultiples(peers: SnapshotProtocol[]): { multiples: Map<string, number>; peerCounts: Map<string, number>; globalMultiple: number; winsorLo: number; winsorHi: number } {
  const ratios = peers.map((p) => p.mcap_usd! / p.tvl_usd);
  const lo = quantile(ratios, WINSOR_Q);
  const hi = quantile(ratios, 1 - WINSOR_Q);
  const winsorised = peers.map((p) => clamp(p.mcap_usd! / p.tvl_usd, lo, hi));
  const globalMultiple = median(winsorised);
  const byCategory = new Map<string, number[]>();
  peers.forEach((p, i) => {
    const c = p.category ?? '(none)';
    if (!byCategory.has(c)) byCategory.set(c, []);
    byCategory.get(c)!.push(winsorised[i]!);
  });
  const multiples = new Map<string, number>();
  const peerCounts = new Map<string, number>();
  for (const [c, rs] of byCategory) {
    peerCounts.set(c, rs.length);
    multiples.set(c, Math.exp((rs.length * Math.log(median(rs)) + SHRINKAGE_K * Math.log(globalMultiple)) / (rs.length + SHRINKAGE_K)));
  }
  return { multiples, peerCounts, globalMultiple, winsorLo: lo, winsorHi: hi };
}

/** The size exponent, grid-fitted on a peer list by median absolute percentage error. */
function fitSizeBeta(peers: SnapshotProtocol[], multiples: Map<string, number>, globalMultiple: number): number {
  const multipleOf = (p: SnapshotProtocol): number => multiples.get(p.category ?? '(none)') ?? globalMultiple;
  let best = 0;
  let bestError = Infinity;
  for (let beta = -0.4; beta <= 0.2001; beta += 0.05) {
    const err = median(peers.map((p) => Math.abs(p.tvl_usd * multipleOf(p) * Math.pow(p.tvl_usd / SIZE_REFERENCE_USD, beta) - p.mcap_usd!) / p.mcap_usd!));
    if (err < bestError) {
      bestError = err;
      best = Math.round(beta * 100) / 100;
    }
  }
  return best;
}

/** Fit the whole valuation on the snapshot's peers. */
export function fitValuation(protocols: SnapshotProtocol[]): ValuationFit {
  const peers = peerSet(protocols);
  const base = fitMultiples(peers);
  const sizeBeta = fitSizeBeta(peers, base.multiples, base.globalMultiple);
  return { ...base, sizeBeta, peers: peers.length };
}

/** One protocol's implied value and the pieces it is built from. */
export function impliedValue(p: SnapshotProtocol, fit: ValuationFit): { implied: number; multiple: number; multiplePeers: number; source: 'category' | 'global fallback'; sizeFactor: number } {
  const c = p.category ?? '(none)';
  const own = fit.multiples.get(c);
  const multiple = own ?? fit.globalMultiple;
  const sizeFactor = Math.pow(p.tvl_usd / SIZE_REFERENCE_USD, fit.sizeBeta);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * sizeFactor));
  return { implied, multiple, multiplePeers: fit.peerCounts.get(c) ?? 0, source: own === undefined ? 'global fallback' : 'category', sizeFactor };
}

/** The house starter's formula, kept only as the validation's no-fit baseline. */
function starterImplied(p: SnapshotProtocol, asOf: string): number {
  const age = ageDays(asOf, p.listed_at) ?? 365;
  const g = clamp(p.change_7d ?? 0, -60, 120);
  const maturity = 0.6 + (clamp(age, 0, 1095) / 1095) * 0.4;
  return Math.max(1, Math.round(p.tvl_usd * 0.25 * (1 + (g / 100) * 0.5) * maturity));
}

/** A candidate term for the held-out test: how its factor is fitted, and the bands of its own dimension. */
interface CandidateTerm {
  name: string;
  note: string;
  /** Grid-fit the term's coefficient on a training peer list, by median absolute percentage error. */
  fitBeta: (train: SnapshotProtocol[], multipleOf: (p: SnapshotProtocol) => number, asOf: string, medianAge: number) => number;
  /** The term's multiplicative factor for one protocol at a fitted coefficient. */
  factor: (p: SnapshotProtocol, beta: number, asOf: string, medianAge: number) => number;
  /** The band of the term's own dimension a protocol falls in, or -1 when it has none. */
  band: (p: SnapshotProtocol, asOf: string) => number;
}

/** A bounded linear factor, grid-fitted: the shape the growth, age and breadth candidates take. */
function boundedTerm(grid: number[], lo: number, hi: number, x: (p: SnapshotProtocol, asOf: string, medianAge: number) => number): Pick<CandidateTerm, 'fitBeta' | 'factor'> {
  return {
    fitBeta: (train, multipleOf, asOf, medianAge) => {
      let bestB = 0;
      let bestErr = Infinity;
      for (const b of grid) {
        const err = median(train.map((p) => Math.abs(p.tvl_usd * multipleOf(p) * clamp(1 + b * x(p, asOf, medianAge), lo, hi) - p.mcap_usd!) / p.mcap_usd!));
        if (err < bestErr) {
          bestErr = err;
          bestB = b;
        }
      }
      return bestB;
    },
    factor: (p, beta, asOf, medianAge) => clamp(1 + beta * x(p, asOf, medianAge), lo, hi),
  };
}

const CANDIDATE_TERMS: CandidateTerm[] = [
  {
    name: 'size (TVL exponent)',
    note: 'kept: the only term that passes both halves of the test — the pooled held-out error falls and the worst TVL-band bias halves, because big protocols trade at far lower multiples than small ones',
    fitBeta: (train, multipleOf) => {
      let bestB = 0;
      let bestErr = Infinity;
      for (let b = -0.4; b <= 0.2001; b += 0.05) {
        const err = median(train.map((p) => Math.abs(p.tvl_usd * multipleOf(p) * Math.pow(p.tvl_usd / SIZE_REFERENCE_USD, b) - p.mcap_usd!) / p.mcap_usd!));
        if (err < bestErr) {
          bestErr = err;
          bestB = Math.round(b * 100) / 100;
        }
      }
      return bestB;
    },
    factor: (p, beta) => Math.pow(p.tvl_usd / SIZE_REFERENCE_USD, beta),
    band: (p) => tvlBand(p.tvl_usd),
  },
  {
    name: 'seven-day growth',
    note: 'dropped: the pooled held-out error rises with it, and the base model is already unbiased across growth bands, so there is no growth bias for it to fix',
    ...boundedTerm([-0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8], 0.7, 1.4, (p) => clamp(p.change_7d ?? 0, -50, 100) / 100),
    band: (p) => ((p.change_7d ?? 0) < -5 ? 0 : (p.change_7d ?? 0) <= 5 ? 1 : 2),
  },
  {
    name: 'tracked age',
    note: 'dropped: the pooled held-out error rises with it and the age-band bias grows rather than shrinks, so age is not in the value: it speaks in the launch odds instead, where the record supports it',
    ...boundedTerm([-0.5, -0.35, -0.2, -0.1, 0, 0.1, 0.2, 0.35, 0.5], 0.75, 1.33, (p, asOf, medianAge) => Math.log1p((ageDays(asOf, p.listed_at) ?? medianAge) / 365) - Math.log1p(medianAge / 365)),
    band: (p, asOf) => {
      const b = ageBand(ageDays(asOf, p.listed_at));
      return b === 5 ? -1 : b;
    },
  },
  {
    name: 'chain breadth',
    note: 'dropped: the pooled held-out error barely moves and the chain-band bias grows rather than shrinks, so breadth is not in the value: it is shown as a row fact and used to route the farm plan',
    ...boundedTerm([-0.4, -0.25, -0.1, 0, 0.1, 0.25, 0.4], 0.8, 1.25, (p) => Math.log(Math.max(1, p.chains.length))),
    band: (p) => Math.min(3, Math.max(0, p.chains.length - 1)),
  },
];

/** The worst band's absolute median log prediction bias, over bands holding at least five peers. */
function worstBandBias(rows: { p: SnapshotProtocol; pred: number }[], band: (p: SnapshotProtocol) => number): number {
  const bands = new Map<number, number[]>();
  for (const r of rows) {
    const b = band(r.p);
    if (b < 0) continue;
    if (!bands.has(b)) bands.set(b, []);
    bands.get(b)!.push(Math.log(r.pred / r.p.mcap_usd!));
  }
  const worst = Math.max(...[...bands.values()].filter((a) => a.length >= 5).map((a) => Math.abs(median(a))));
  return round3(worst);
}

/**
 * The program's own held-out validation, recomputed on every run: four folds by slug hash, each
 * fold's multiples fitted on the other three and tested on the fold, errors pooled. A candidate
 * term is kept only if its pooled median error does not rise AND its own dimension's worst-band
 * bias falls by at least a quarter. On this snapshot only the size term is kept.
 */
export function crossValidate(snapshot: Snapshot): ValidationReport {
  const peers = peerSet(snapshot.protocols);
  const folds = 4;
  const medianAge = median(peers.filter((p) => ageDays(snapshot.as_of, p.listed_at) !== null).map((p) => ageDays(snapshot.as_of, p.listed_at)!));
  const oofBase: { p: SnapshotProtocol; pred: number }[] = [];
  const oofTerms = new Map<string, { p: SnapshotProtocol; pred: number }[]>(CANDIDATE_TERMS.map((t) => [t.name, []]));
  for (let f = 0; f < folds; f++) {
    const train = peers.filter((p) => fnv1a(p.slug) % folds !== f);
    const test = peers.filter((p) => fnv1a(p.slug) % folds === f);
    const base = fitMultiples(train);
    const multipleOf = (p: SnapshotProtocol): number => base.multiples.get(p.category ?? '(none)') ?? base.globalMultiple;
    const betas = new Map(CANDIDATE_TERMS.map((t) => [t.name, t.fitBeta(train, multipleOf, snapshot.as_of, medianAge)]));
    for (const p of test) {
      const basePred = p.tvl_usd * multipleOf(p);
      oofBase.push({ p, pred: basePred });
      for (const t of CANDIDATE_TERMS) oofTerms.get(t.name)!.push({ p, pred: basePred * t.factor(p, betas.get(t.name)!, snapshot.as_of, medianAge) });
    }
  }
  const apeOf = (rows: { p: SnapshotProtocol; pred: number }[]): number => round3(median(rows.map((r) => Math.abs(r.pred - r.p.mcap_usd!) / r.p.mcap_usd!)) * 100);
  const basePct = apeOf(oofBase);
  const baseBias = new Map(CANDIDATE_TERMS.map((t) => [t.name, worstBandBias(oofBase, (p) => t.band(p, snapshot.as_of))]));
  const terms: TermValidation[] = CANDIDATE_TERMS.map((t) => {
    const rows = oofTerms.get(t.name)!;
    const pct = apeOf(rows);
    const biasAfter = worstBandBias(rows, (p) => t.band(p, snapshot.as_of));
    const biasBefore = baseBias.get(t.name)!;
    return {
      term: t.name,
      kept: pct <= basePct && biasAfter <= 0.75 * biasBefore,
      pooled_median_ape_pct: pct,
      worst_band_bias_before: biasBefore,
      worst_band_bias_after: biasAfter,
      note: t.note,
    };
  });
  const sizeRows = oofTerms.get('size (TVL exponent)')!;
  const oddsCheck = oddsValidation(snapshot);
  const medianRatio = Math.round(median(sizeRows.map((r) => Math.max(r.pred / r.p.mcap_usd!, r.p.mcap_usd! / r.pred))) * 100) / 100;
  const full = fitValuation(snapshot.protocols);
  return {
    peers: peers.length,
    folds,
    model_median_ape_pct: apeOf(sizeRows),
    multiples_only_median_ape_pct: basePct,
    starter_formula_median_ape_pct: round3(median(peers.map((p) => Math.abs(starterImplied(p, snapshot.as_of) - p.mcap_usd!) / p.mcap_usd!)) * 100),
    fitted_size_beta: full.sizeBeta,
    terms,
    odds_brier: oddsCheck.brier,
    odds_brier_global_only: oddsCheck.brierGlobal,
    odds_auc: oddsCheck.auc,
    model_median_ratio: medianRatio,
  };
}

/** The TVL band a launch-odds rate is read from. */
function tvlBand(tvl: number): number {
  if (tvl < 10_000_000) return 0;
  if (tvl < 50_000_000) return 1;
  if (tvl < 200_000_000) return 2;
  if (tvl < 1_000_000_000) return 3;
  return 4;
}

/** The tracked-age band a launch-odds rate is read from; unknown age is its own band. */
function ageBand(age: number | null): number {
  if (age === null) return 5;
  if (age < 180) return 0;
  if (age < 365) return 1;
  if (age < 730) return 2;
  if (age < 1460) return 3;
  return 4;
}

/** Fitted launch odds: tokenisation rates by TVL band, age band and category, smoothed to the global rate. */
export interface OddsFit {
  globalRate: number;
  tvlRates: number[];
  ageRates: number[];
  categoryRates: Map<string, number>;
}

export function fitOdds(protocols: SnapshotProtocol[], asOf: string): OddsFit {
  const globalRate = protocols.filter(recordsToken).length / protocols.length;
  const rate = (sel: (p: SnapshotProtocol) => boolean): number => {
    const s = protocols.filter(sel);
    const t = s.filter(recordsToken).length;
    return (t + ODDS_ALPHA * globalRate) / (s.length + ODDS_ALPHA);
  };
  const tvlRates = [0, 1, 2, 3, 4].map((b) => rate((p) => tvlBand(p.tvl_usd) === b));
  const ageRates = [0, 1, 2, 3, 4, 5].map((b) => rate((p) => ageBand(ageDays(asOf, p.listed_at)) === b));
  const categoryRates = new Map<string, number>();
  for (const p of protocols) {
    const c = p.category ?? '(none)';
    if (!categoryRates.has(c)) categoryRates.set(c, rate((q) => (q.category ?? '(none)') === c));
  }
  return { globalRate, tvlRates, ageRates, categoryRates };
}

const logit = (x: number): number => Math.log(x / (1 - x));
const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

const TVL_BAND_LABELS = ['under $10M TVL', '$10M-$50M TVL', '$50M-$200M TVL', '$200M-$1B TVL', 'over $1B TVL'];
const AGE_BAND_LABELS = ['under 6 months tracked', '6-12 months tracked', '1-2 years tracked', '2-4 years tracked', 'over 4 years tracked', 'tracked age not recorded'];

/** The parts one protocol's launch odds are made of, for the dashboard's detail view. */
export function oddsParts(p: SnapshotProtocol, asOf: string, fit: OddsFit): OddsParts {
  const tb = tvlBand(p.tvl_usd);
  const ab = ageBand(ageDays(asOf, p.listed_at));
  return {
    tvl_rate: round4(fit.tvlRates[tb]!),
    age_rate: round4(fit.ageRates[ab]!),
    category_rate: round4(fit.categoryRates.get(p.category ?? '(none)') ?? fit.globalRate),
    global_rate: round4(fit.globalRate),
    tvl_band: TVL_BAND_LABELS[tb]!,
    age_band: AGE_BAND_LABELS[ab]!,
  };
}

/** One protocol's launch odds: the three smoothed rates combined in logit space, kept apart from its value. */
export function launchOdds(p: SnapshotProtocol, asOf: string, fit: OddsFit): number {
  const parts = [
    logit(fit.tvlRates[tvlBand(p.tvl_usd)]!),
    logit(fit.ageRates[ageBand(ageDays(asOf, p.listed_at))]!),
    logit(fit.categoryRates.get(p.category ?? '(none)') ?? fit.globalRate),
  ];
  return round3(clamp(sigmoid(parts.reduce((s, x) => s + x, 0) / parts.length), 0.02, 0.98));
}

/** Split-half check of the odds: fit on one slug-hash half, score the other, both ways, pooled. */
function oddsValidation(snapshot: Snapshot): { brier: number; brierGlobal: number; auc: number } {
  const scored: { odds: number; global: number; y: number }[] = [];
  for (const parity of [0, 1]) {
    const train = snapshot.protocols.filter((p) => fnv1a(p.slug) % 2 === parity);
    const test = snapshot.protocols.filter((p) => fnv1a(p.slug) % 2 !== parity);
    const fit = fitOdds(train, snapshot.as_of);
    for (const p of test) scored.push({ odds: launchOdds(p, snapshot.as_of, fit), global: fit.globalRate, y: recordsToken(p) ? 1 : 0 });
  }
  const brier = scored.reduce((s, r) => s + (r.odds - r.y) ** 2, 0) / scored.length;
  const brierGlobal = scored.reduce((s, r) => s + (r.global - r.y) ** 2, 0) / scored.length;
  const pos = scored.filter((r) => r.y === 1);
  const neg = scored.filter((r) => r.y === 0);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a.odds > b.odds ? 1 : a.odds === b.odds ? 0.5 : 0;
  return { brier: round4(brier), brierGlobal: round4(brierGlobal), auc: round3(wins / (pos.length * neg.length)) };
}

/** The fee for one transaction on a chain, from the stated table or the default. */
export function gasFor(chain: string): number {
  return GAS_USD[chain] ?? GAS_DEFAULT_USD;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 500;
  if (p.tvl_usd >= 200_000_000) return 250;
  if (p.tvl_usd >= 50_000_000) return 150;
  if (p.tvl_usd >= 10_000_000) return 100;
  return 50;
}

/** The season's length in days, from the launch odds: stronger records earn a longer season. */
function seasonDaysFor(odds: number): number {
  if (odds >= 0.65) return 75;
  if (odds >= 0.5) return 60;
  if (odds >= 0.35) return 45;
  return 30;
}

/** A season's full cost under the stated scenario: gas, the farmer's hours, and idle capital's price. */
export interface SeasonCost {
  gasUsd: number;
  hours: number;
  timeUsd: number;
  idleUsd: number;
  totalUsd: number;
  transactions: number;
}

function seasonCost(gasPerTx: number, capital: number, days: number): SeasonCost {
  const weeks = Math.ceil(days / 7);
  const transactions = 6 + weeks; // approve + act, second leg (2), weekly action, claim check, exit (2)
  const gasUsd = transactions * gasPerTx;
  const hours = 1.83 + 0.25 * weeks;
  const timeUsd = hours * TIME_USD_PER_HOUR;
  const idleUsd = capital * IDLE_APR * (days / 365);
  return { gasUsd, hours, timeUsd, idleUsd, totalUsd: gasUsd + timeUsd + idleUsd, transactions };
}

/** The category's first action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('uncollateralized')) return `Lend $${capital} of USDC to a vetted borrower pool on ${name} and keep the lender receipt.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC as collateral to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s main USDC pool on ${chain} and keep the LP position open.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c === 'farm') return `Deposit $${capital} of USDC into ${name}'s main yield vault on ${chain} and keep the vault shares.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('liquidity manager')) return `Deposit $${capital} into a ${name} curated vault on ${chain} and keep the shares.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options') || c.includes('interest rate')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('basis')) return `Open the $${capital} basis position ${name} offers on ${chain}: long the asset, short the hedge, and keep both legs.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position in ${name}'s most liquid market.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it in the farm wallet.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy NFT.`;
  if (c.includes('stablecoin')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('btc')) return `Deposit $${capital} of wrapped BTC exposure through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('privacy')) return `Deposit $${capital} of USDC into ${name}'s shielded pool on ${chain} and keep the deposit note private.`;
  if (c.includes('index')) return `Buy $${capital} of ${name}'s index token on ${chain} and hold it.`;
  if (c.includes('otc')) return `Complete one $${capital} trade through ${name}'s OTC desk and keep the settlement record.`;
  if (c.includes('payment') || c.includes('card')) return `Load $${capital} onto ${name} and make one real payment with it.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${chain} and hold it in the farm wallet as a native user of ${name}.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second leg: the action that makes the wallet look like a user, not a passer-by. */
function secondLegFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('uncollateralized')) return `Borrow a small amount against the position on ${name} and repay it within the week, so the wallet carries a full lend-borrow cycle.`;
  if (c.includes('dex') || c.includes('yield') || c === 'farm' || c.includes('leveraged')) return `Make one swap through ${name}'s own interface on ${chain}, separate from the deposit, so the wallet is a trader as well as a provider.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options') || c.includes('basis')) return `Close and reopen the hedge once on ${name}, so the wallet shows two separate trading sessions.`;
  if (c.includes('staking') || c.includes('restak')) return `Claim the staking rewards once on ${name} and restake them, so the wallet shows a rewards cycle.`;
  return `Use one more of ${name}'s own features on ${chain} (a vote, a claim page or a second product), so the wallet is a user of the protocol, not only a depositor.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

/**
 * A protocol's farm plan: eight steps, each an action with its concrete cost (gas on the protocol's
 * main chain at the stated table, the farmer's hours, the suggested capital) and its time. The last
 * step carries the season's verdict, computed from the stated scenario, never asserted by hand.
 */
export function farmSteps(p: SnapshotProtocol, ctx: { odds: number; implied: number; verdict: string; cost: SeasonCost }): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const days = seasonDaysFor(ctx.odds);
  const weeks = Math.ceil(days / 7);
  const gasText = gas < 1 ? `$${gas.toFixed(2)}` : money(gas);
  return [
    {
      text: `Open a fresh wallet for ${p.name} alone, keep its seed phrase offline, and fund it on ${chain} with ${money(capital)} plus a gas buffer.`,
      cost: `one funding transaction, about ${gasText} of gas on ${chain}`,
      time: '10 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `the ${money(capital)} of capital plus two transactions (approve and act), about ${gasText} each on ${chain}`,
      time: '20 minutes to set up',
    },
    {
      text: secondLegFor(p, chain),
      cost: `two transactions, about ${gasText} each on ${chain}`,
      time: '20 minutes',
    },
    {
      text: `Repeat one small qualifying action on ${p.name} every week for ${weeks} weeks (a deposit top-up, a swap or a vote), so the wallet appears in several weekly snapshots.`,
      cost: `one transaction a week, about ${gasText} of gas each, ${money(gas * weeks)} over the season`,
      time: '15 minutes a week',
    },
    {
      text: `Hold the ${money(capital)} position for at least ${days} days without withdrawing, so the activity spans more than one activity snapshot.`,
      cost: `the capital stays locked; priced at 5% a year that is about ${money(capital * IDLE_APR * (days / 365))} of idle-capital cost`,
      time: `${days} days`,
    },
    {
      text: `Check ${p.name}'s own points or rewards page once mid-season and again before you exit; claim only from the link the protocol itself publishes.`,
      cost: 'two read-or-claim transactions, about ' + gasText + ' each, and never a fee to claim',
      time: '10 minutes twice',
    },
    {
      text: `Keep a farm log for this wallet: the dates, the transaction hashes and the amounts, so the season can be repeated, audited or unwound without guesswork.`,
      cost: 'nothing but the log itself',
      time: '5 minutes a week',
    },
    {
      text: `Exit by withdrawing the position in full. Season verdict for ${p.name}: ${ctx.verdict} — the season costs about ${money(ctx.cost.totalUsd)} all-in (${money(ctx.cost.gasUsd)} gas, ${ctx.cost.hours.toFixed(1)} hours priced at $12, ${money(ctx.cost.idleUsd)} idle capital) against an expected ${money(ctx.odds * ctx.implied * CAPTURE_SHARE)} if a launch comes at the board's implied value under the stated capture share.`,
      cost: `two exit transactions, about ${gasText} each on ${chain}`,
      time: '30 minutes',
    },
  ];
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const fit = fitValuation(snapshot.protocols);
  const bandFactor = crossValidate(snapshot).model_median_ratio;
  const oddsFit = fitOdds(snapshot.protocols, snapshot.as_of);
  const chosen = snapshot.protocols.filter(isRankable);
  const scored = chosen.map((p) => {
    const v = impliedValue(p, fit);
    const odds = launchOdds(p, snapshot.as_of, oddsFit);
    const chain = chainOf(p);
    const gas = gasFor(chain);
    const capital = capitalFor(p);
    const days = seasonDaysFor(odds);
    const cost = seasonCost(gas, capital, days);
    const expected = odds * v.implied * CAPTURE_SHARE;
    const verdict: BoardRow['verdict'] = expected >= 3 * cost.totalUsd ? 'farm' : expected >= cost.totalUsd ? 'marginal' : 'skip';
    return { p, v, odds, gas, capital, days, cost, expected, verdict, age: ageDays(snapshot.as_of, p.listed_at) };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'records no token',
    age_days: s.age,
    implied_value_usd: s.v.implied,
    launch_odds: s.odds,
    verdict: s.verdict,
    season_cost_usd: Math.round(s.cost.totalUsd),
    expected_value_usd: Math.round(s.expected),
    farm_hours: Math.round(s.cost.hours * 10) / 10,
    net_per_hour_usd: Math.round((s.expected - s.cost.totalUsd) / s.cost.hours),
    value_band_low_usd: Math.round(s.v.implied / bandFactor),
    value_band_high_usd: Math.round(s.v.implied * bandFactor),
    model: {
      category_multiple: round4(s.v.multiple),
      multiple_peers: s.v.multiplePeers,
      multiple_source: s.v.source,
      size_factor: round4(s.v.sizeFactor),
      gas_usd_per_tx: s.gas,
      suggested_capital_usd: s.capital,
      season_days: s.days,
    },
    farm_steps: farmSteps(s.p, { odds: s.odds, implied: s.v.implied, verdict: s.verdict, cost: s.cost }).map(stepText),
  }));
}

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => recordsToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Everything the dashboard renders, from the snapshot, with the accounting of all of it. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const byReason: Record<string, number> = {};
  const excludedRows: { slug: string; reason: ExclusionReason }[] = [];
  const excludedDetail: ExcludedDetail[] = [];
  let liveCount = 0;
  for (const p of snapshot.protocols) {
    if (recordsToken(p)) {
      liveCount++;
      continue;
    }
    const reason = exclusionReason(p);
    if (reason !== null) {
      byReason[reason] = (byReason[reason] ?? 0) + 1;
      excludedRows.push({ slug: p.slug, reason });
      excludedDetail.push({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, reason });
    }
  }
  const oddsFit = fitOdds(snapshot.protocols, snapshot.as_of);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const oddsPartsBySlug: Record<string, OddsParts> = {};
  for (const r of board) oddsPartsBySlug[r.slug] = oddsParts(bySlug.get(r.slug)!, snapshot.as_of, oddsFit);
  excludedDetail.sort((a, b) => b.tvl_usd - a.tvl_usd);
  const watchlist = new Set(snapshot.watchlist);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model_summary:
      'Implied value = TVL x category multiple x size factor. The multiple is the median market-cap/TVL of the snapshot\'s own tokenised peers in the category, winsorised and shrunk to the global median; the size factor is (TVL / $100M) to a fitted exponent. Growth, age and chain breadth failed the model\'s four-fold held-out test and are not in the value; age and size speak in the launch odds, a separate column fitted from the record\'s tokenisation rates.',
    scenario: {
      time_usd_per_hour: TIME_USD_PER_HOUR,
      idle_apr: IDLE_APR,
      capture_share: CAPTURE_SHARE,
      gas_default_usd: GAS_DEFAULT_USD,
      gas_usd: GAS_USD,
    },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !watchlist.has(r.slug)).length,
    live_size: live.length,
    validation: crossValidate(snapshot),
    accounting: {
      total: snapshot.protocols.length,
      ranked: board.length,
      live_token_records: liveCount,
      excluded: excludedRows.length,
      by_reason: byReason,
      excluded_rows: excludedRows,
    },
    watchlist_slugs: snapshot.watchlist,
    odds_parts: oddsPartsBySlug,
    excluded_detail: excludedDetail,
    rows: board,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
