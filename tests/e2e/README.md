# E2E Test Suite — `ship-or-rot`

Standalone Python Playwright (`1.65.2`) + Pillow (`13.0.0`) opaque-box E2E suite verifying Tiers 1–4 from `../TEST_INFRA.md` (workspace spec doc). Uses only pre-installed headless Chromium (`/opt/ms-playwright/chromium-1255`) — zero downloads, zero extra Python packages.

## Quick Run

```bash
# Full run (SwiftShader WebGL2 + --disable-webgl Canvas2D fallback + 13 screenshots)
python3 tests/e2e/playtest.py --dist dist --mode all --out tests/e2e/artifacts

# Fast smoke gate
python3 tests/e2e/playtest.py --dist dist --mode smoke --out tests/e2e/artifacts

# WebGL2 SwiftShader pass only
python3 tests/e2e/playtest.py --dist dist --mode swiftshader --out tests/e2e/artifacts

# Canvas2D fallback pass only
python3 tests/e2e/playtest.py --dist dist --mode fallback --out tests/e2e/artifacts

# Filter specific test IDs
python3 tests/e2e/playtest.py --dist dist --mode all --test T1-01,T1-04,T4-01
```

## Outputs

Saved inside `--out` (default: `tests/e2e/artifacts`):
- `results.json` — per-test PASS/FAIL/SKIP status grouped by tier, image metrics, `AudioContext` spy telemetry, and zero-tolerance console/page/network error logs.
- `01_title_attract.png` … `13_fake_victory.png` — 13 structured visual inspection screenshots.

## Exit Codes

- `0` — all executed tests passed with zero `console.error`, `pageerror`, or failed HTTP requests (`status >= 400`).
- `1` — one or more tests failed or zero-tolerance error gates triggered.
- `2` — invalid arguments (`--dist` directory or `index.html` missing) or browser launch failure.
