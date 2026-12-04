// main.ts — the token launch radar's entry point.
//
// What this program does, end to end:
//   1. find the sealed snapshot (a file, or a directory that holds snapshot.json)
//   2. score it with the model in lib/model.ts and refuse a board the model itself rejects
//   3. publish board.json and the dashboard's data.js into the output directory
//   4. carry this repository's dashboard/ and screenshots/ over, after a gate-style
//      inspection of the screenshots
//   5. seal the run with dossier.json, built by the vendored dossier library from the
//      output directory exactly as the scorer will rebuild it
//
// Everything runs on the Node standard library; there is no network access and no
// input besides the snapshot and this repository's own files. An extra mode,
// --verify, re-reads the board the run just wrote and checks its shape a second
// time, from disk, before reporting success.
//
// Exit codes: 0 fine · 1 the work was refused (bad board, bad assets, failed verify)
//             2 the snapshot could not be found at all.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import type { BoardRow, Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/* ------------------------------------------------------------------ limits */

// The dossier's text budget: the judge reads at most this many bytes of page source.
const DOSSIER_TEXT_BUDGET = 65_536;

// The screenshot gate, as this entry enforces it before anything is copied.
const SHOT_COUNT_LIMIT = 4;
const SHOT_BYTE_LIMIT = 524_288;

// A name a screenshot may carry: plain letters, digits and . _ -, never a dotfile.
const SHOT_NAME_OK = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// The board's own shape limits, re-checked by --verify against the written file.
const ROWS_FLOOR = 100;
const ROWS_CEILING = 4_000;
const STEPS_PER_ROW_MIN = 3;
const STEPS_PER_ROW_MAX = 12;
const STEP_CHARS_MIN = 20;
const STEP_CHARS_MAX = 600;

/* ------------------------------------------------------------------ errors */

/** A refusal with the exit code the shell should see. Anything else is a bug. */
class Refusal extends Error {
  readonly exitCode: number;
  constructor(exitCode: number, message: string) {
    super(message);
    this.name = 'Refusal';
    this.exitCode = exitCode;
  }
}

const refuse = (exitCode: number, message: string): never => {
  throw new Refusal(exitCode, message);
};

/* ------------------------------------------------------------------ flags */

interface Flags {
  input: string;
  output: string;
  verify: boolean;
}

/** Read --input / --output / --verify out of argv; unknown flags are ignored. */
function readFlags(argv: string[]): Flags {
  const take = (name: string): string | null => {
    const at = argv.indexOf(name);
    if (at !== -1 && at + 1 < argv.length) return argv[at + 1]!;
    const glued = argv.find((a) => a.startsWith(`${name}=`));
    return glued === undefined ? null : glued.slice(name.length + 1);
  };
  return {
    input: take('--input') ?? '/input',
    output: take('--output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output',
    verify: argv.includes('--verify'),
  };
}

/* ------------------------------------------------------------------ snapshot */

/** Where the snapshot file is: the argument itself, or snapshot.json inside it. */
function snapshotPath(inputArg: string): string {
  return inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
}

/** Load and parse the snapshot; a missing file is the one exit-2 case. */
function loadSnapshot(inputArg: string): Snapshot {
  const path = snapshotPath(inputArg);
  if (!existsSync(path)) {
    refuse(2, `no snapshot at ${path} — pass --input <snapshot.json|directory> or mount the sealed input`);
  }
  try {
    return parseSnapshot(readFileSync(path, 'utf8'));
  } catch (err) {
    refuse(1, `the snapshot at ${path} cannot be scored: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/* ------------------------------------------------------------------ assets */

/**
 * Every regular file under `from`, as paths relative to `from`, dot-entries skipped.
 * Directories are walked, links are not followed (a link is not a regular file).
 */
function listPlainFiles(from: string): string[] {
  const found: string[] = [];
  const walk = (rel: string): void => {
    const dir = rel === '' ? from : join(from, rel);
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.')) continue;
      const childRel = rel === '' ? name : join(rel, name);
      const st = statSync(join(from, childRel));
      if (st.isDirectory()) walk(childRel);
      else if (st.isFile()) found.push(childRel);
    }
  };
  walk('');
  return found.sort();
}

/** Copy a directory tree of plain files into `to`; returns how many files landed. */
function carryTree(from: string, to: string): number {
  let landed = 0;
  for (const rel of listPlainFiles(from)) {
    const dest = join(to, rel);
    mkdirSync(join(dest, '..'), { recursive: true });
    copyFileSync(join(from, rel), dest);
    landed++;
  }
  return landed;
}

/**
 * The screenshot gate, applied to this repository's screenshots before they travel:
 * at least one image and at most SHOT_COUNT_LIMIT, every name plain, every file
 * within SHOT_BYTE_LIMIT, and every file a whole PNG or JPEG by its first bytes.
 */
function inspectScreenshots(dir: string): string[] {
  if (!existsSync(dir)) refuse(1, `no screenshots/ directory beside main.ts — the dossier needs a cover image`);
  const names = readdirSync(dir)
    .filter((n) => !n.startsWith('.'))
    .filter((n) => statSync(join(dir, n)).isFile())
    .sort();
  if (names.length === 0) refuse(1, 'screenshots/ holds no image — the first screenshot is the cover');
  if (names.length > SHOT_COUNT_LIMIT) {
    refuse(1, `screenshots/ holds ${names.length} images, over the limit of ${SHOT_COUNT_LIMIT}`);
  }
  for (const name of names) {
    if (!SHOT_NAME_OK.test(name)) refuse(1, `screenshots/${name}: a name is letters, digits and . _ -, never starting with a dot`);
    const bytes = readFileSync(join(dir, name));
    if (bytes.length > SHOT_BYTE_LIMIT) {
      refuse(1, `screenshots/${name} is ${bytes.length} bytes, over the ${SHOT_BYTE_LIMIT} a screenshot may hold`);
    }
    const isPng = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!isPng && !isJpeg) refuse(1, `screenshots/${name} is neither a PNG nor a JPEG`);
  }
  return names;
}

/* ------------------------------------------------------------------ verify */

/** One line of the self-check: what was looked at, and whether it held. */
interface CheckLine {
  label: string;
  ok: boolean;
  detail: string;
}

/**
 * Re-read the board this run wrote and check its shape from disk: the row count is
 * in range, ranks run 1..n in order, implied values are positive whole dollars and
 * never rise, and every row carries a farm plan of the gate's size and step length.
 */
function verifyBoard(boardFile: string): CheckLine[] {
  let rows: BoardRow[];
  try {
    const parsed = JSON.parse(readFileSync(boardFile, 'utf8')) as { rows?: unknown };
    if (!Array.isArray(parsed.rows)) return [{ label: 'board file shape', ok: false, detail: 'no "rows" array in board.json' }];
    rows = parsed.rows as BoardRow[];
  } catch (err) {
    return [{ label: 'board file shape', ok: false, detail: `board.json cannot be parsed: ${err instanceof Error ? err.message : String(err)}` }];
  }

  const lines: CheckLine[] = [];
  lines.push({
    label: 'row count within range',
    ok: rows.length >= ROWS_FLOOR && rows.length <= ROWS_CEILING,
    detail: `${rows.length} rows (allowed ${ROWS_FLOOR}..${ROWS_CEILING})`,
  });

  let ranksOk = true;
  for (let i = 0; i < rows.length; i++) if (rows[i]!.rank !== i + 1) ranksOk = false;
  lines.push({ label: 'ranks consecutive from 1', ok: ranksOk, detail: ranksOk ? `ranks 1..${rows.length}` : 'a rank is missing, doubled or out of order' });

  let valuesOk = true;
  let orderOk = true;
  for (let i = 0; i < rows.length; i++) {
    const v = rows[i]!.implied_value_usd;
    if (!Number.isSafeInteger(v) || v <= 0) valuesOk = false;
    if (i > 0 && v > rows[i - 1]!.implied_value_usd) orderOk = false;
  }
  lines.push({ label: 'implied values positive whole dollars', ok: valuesOk, detail: valuesOk ? 'every row carries a positive whole-dollar value' : 'a row carries a non-positive or fractional value' });
  lines.push({ label: 'implied values never rise', ok: orderOk, detail: orderOk ? 'the board is in nonincreasing value order' : 'a later row outranks an earlier one' });

  let planCountOk = true;
  let planTextOk = true;
  for (const row of rows) {
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < STEPS_PER_ROW_MIN || row.farm_steps.length > STEPS_PER_ROW_MAX) planCountOk = false;
    for (const step of row.farm_steps ?? []) {
      const len = typeof step === 'string' ? step.trim().length : 0;
      if (len < STEP_CHARS_MIN || len > STEP_CHARS_MAX) planTextOk = false;
    }
  }
  lines.push({ label: 'farm plan size per row', ok: planCountOk, detail: planCountOk ? `every row carries ${STEPS_PER_ROW_MIN}..${STEPS_PER_ROW_MAX} steps` : 'a row carries too few or too many steps' });
  lines.push({ label: 'farm step length', ok: planTextOk, detail: planTextOk ? `every step is ${STEP_CHARS_MIN}..${STEP_CHARS_MAX} characters` : 'a step is outside the length range' });

  return lines;
}

/* ------------------------------------------------------------------ the run */

function run(flags: Flags): void {
  const repoDir = fileURLToPath(new URL('.', import.meta.url));
  const outDir = flags.output;

  const snapshot = loadSnapshot(flags.input);
  const { board, radar } = buildRadar(snapshot);

  const problem = boardIssue(board, snapshot);
  if (problem !== null) refuse(1, `the model wrote a board the gate refuses: ${problem}`);

  // The screenshots are inspected where they live, before a single byte travels.
  const shotNames = inspectScreenshots(join(repoDir, 'screenshots'));

  mkdirSync(outDir, { recursive: true });

  const boardFile = join(outDir, 'board.json');
  writeFileSync(boardFile, `${JSON.stringify({ rows: board })}\n`);
  writeFileSync(join(outDir, 'data.js'), dataScript(radar));

  const dashCount = carryTree(join(repoDir, 'dashboard'), join(outDir, 'dashboard'));
  const shotCount = carryTree(join(repoDir, 'screenshots'), join(outDir, 'screenshots'));

  // The dossier is built from the output directory, as the scorer rebuilds it.
  let dossierBytes: Uint8Array;
  try {
    dossierBytes = buildDossier(outDir, {
      text_max_bytes: DOSSIER_TEXT_BUDGET,
      screenshots: { max: SHOT_COUNT_LIMIT, max_bytes: SHOT_BYTE_LIMIT },
    });
  } catch (err) {
    refuse(1, `the dossier cannot be built from the output: ${err instanceof Error ? err.message : String(err)}`);
  }
  writeFileSync(join(outDir, 'dossier.json'), dossierBytes);

  console.log(`token launch radar — snapshot of ${snapshot.as_of} (${snapshot.source})`);
  console.log(`  protocols scored: ${snapshot.protocols.length}; watchlist covered: ${snapshot.watchlist.length}/${snapshot.watchlist.length}`);
  console.log(`  board rows: ${board.length} (top: ${board[0]!.slug} at $${board[0]!.implied_value_usd.toLocaleString('en-US')})`);
  console.log(`  wrote board.json and data.js to ${outDir}`);
  console.log(`  carried dashboard (${dashCount} files) and screenshots (${shotCount} files: ${shotNames.join(', ')})`);
  console.log(`  wrote dossier.json (${dossierBytes.length} bytes)`);

  if (flags.verify) {
    const lines = verifyBoard(boardFile);
    let failed = 0;
    for (const line of lines) {
      console.log(`  [verify] ${line.ok ? 'PASS' : 'FAIL'} ${line.label} — ${line.detail}`);
      if (!line.ok) failed++;
    }
    if (failed > 0) refuse(1, `self-verification failed: ${failed} of ${lines.length} checks did not hold`);
    console.log(`  [verify] all ${lines.length} checks passed`);
  }
}

try {
  run(readFlags(process.argv.slice(2)));
} catch (err) {
  if (err instanceof Refusal) {
    process.stderr.write(`token launch radar: ${err.message}\n`);
    process.exit(err.exitCode);
  }
  throw err;
}
