#!/usr/bin/env python3
"""Opaque-box Playwright + Pillow E2E suite for SHIP OR ROT: Ponytail x Caveman.

Implements the 4-tier requirement-driven test matrix (51 tests) and DOM/debug
hook contract specified in ../TEST_INFRA.md (workspace spec doc).

Uses only Python 3.12 stdlib, pre-installed playwright (1.65.2), Pillow (13.0.0),
and /opt/ms-playwright/chromium-1255. No runtime downloads required.
"""

from __future__ import annotations

import argparse
import dataclasses
import http.server
import json
import math
import mimetypes
import os
import re
import shutil
import sys
import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

try:
    from PIL import Image, ImageChops, ImageStat
except ImportError as exc:
    sys.stderr.write(f"ERROR: Pillow (PIL) is required: {exc}\n")
    sys.exit(2)

try:
    from playwright.sync_api import (
        Browser,
        BrowserContext,
        Locator,
        Page,
        sync_playwright,
    )
    from playwright.sync_api import (
        Error as PlaywrightError,
    )
except ImportError as exc:
    sys.stderr.write(f"ERROR: Python playwright is required: {exc}\n")
    sys.exit(2)


# ---------------------------------------------------------------------------
# Constants & Launch Args
# ---------------------------------------------------------------------------

ARENA_MIN_X = -720.0
ARENA_MAX_X = 720.0
ARENA_MIN_Y = -450.0
ARENA_MAX_Y = 450.0
DEFAULT_VIEWPORT = {"width": 1280, "height": 720}
MOBILE_VIEWPORT = {"width": 390, "height": 844}
WIDE_VIEWPORT = {"width": 1920, "height": 1080}
SMALL_VIEWPORT = {"width": 800, "height": 600}

SWIFTSHADER_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader-webgl",
    "--enable-webgl",
    "--enable-webgl2",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--autoplay-policy=no-user-gesture-required",
]

FALLBACK_ARGS = [
    "--disable-webgl",
    "--disable-webgl2",
    "--disable-3d-apis",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--autoplay-policy=no-user-gesture-required",
]

CANONICAL_SCREENSHOTS = [
    "01_title_attract.png",
    "02_active_ponytail.png",
    "03_active_caveman_swap.png",
    "04_upgrade_draft.png",
    "05_duo_ult.png",
    "06_boss_encounter.png",
    "07_settings_vi.png",
    "08_summary_meta_reload.png",
    "09_mobile_touch.png",
    "10_fallback_canvas2d.png",
    "11_modes_daily.png",
    "12_boss_calendar.png",
    "13_fake_victory.png",
]


# Read-only Web Audio spy injected before app scripts run.
AUDIO_SPY_INIT_SCRIPT = r"""
(() => {
  if (window.__AUDIO_SPY__) return;
  const spy = {
    contextsCreated: 0,
    unlockCount: 0,
    states: [],
    oscillatorsCreated: 0,
    buffersCreated: 0,
    bufferSourcesCreated: 0,
    gainsCreated: 0,
    biquadsCreated: 0,
    gainEvents: [],
    destinationGainIds: [],
    lastGainById: {},
  };
  window.__AUDIO_SPY__ = spy;

  let nextNodeId = 1;
  const recordGain = (id, method, value) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return;
    spy.lastGainById[id] = num;
    if (spy.gainEvents.length < 400) {
      spy.gainEvents.push({ id, method, value: num, t: performance.now() });
    }
  };

  const NativeAudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!NativeAudioCtx) {
    spy.unsupported = true;
    return;
  }

  function wrapCtx(ctx) {
    spy.contextsCreated += 1;
    spy.states.push(ctx.state);
    try {
      ctx.addEventListener('statechange', () => {
        spy.states.push(ctx.state);
        if (ctx.state === 'running') spy.unlockCount += 1;
      });
    } catch (_) {}

    const origResume = ctx.resume?.bind(ctx);
    if (origResume) {
      ctx.resume = (...args) => {
        spy.unlockCount += 1;
        return origResume(...args);
      };
    }

    const origCreateOsc = ctx.createOscillator?.bind(ctx);
    if (origCreateOsc) {
      ctx.createOscillator = (...args) => {
        spy.oscillatorsCreated += 1;
        return origCreateOsc(...args);
      };
    }

    const origCreateBuf = ctx.createBuffer?.bind(ctx);
    if (origCreateBuf) {
      ctx.createBuffer = (...args) => {
        spy.buffersCreated += 1;
        return origCreateBuf(...args);
      };
    }

    const origCreateBufSrc = ctx.createBufferSource?.bind(ctx);
    if (origCreateBufSrc) {
      ctx.createBufferSource = (...args) => {
        spy.bufferSourcesCreated += 1;
        return origCreateBufSrc(...args);
      };
    }

    const origCreateBiquad = ctx.createBiquadFilter?.bind(ctx);
    if (origCreateBiquad) {
      ctx.createBiquadFilter = (...args) => {
        spy.biquadsCreated += 1;
        return origCreateBiquad(...args);
      };
    }

    const origCreateGain = ctx.createGain?.bind(ctx);
    if (origCreateGain) {
      ctx.createGain = (...args) => {
        const node = origCreateGain(...args);
        const id = nextNodeId++;
        spy.gainsCreated += 1;
        try {
          spy.lastGainById[id] = Number(node.gain.value);
        } catch (_) {}

        const origConnect = node.connect?.bind(node);
        if (origConnect) {
          node.connect = (dest, ...rest) => {
            if (dest === ctx.destination && !spy.destinationGainIds.includes(id)) {
              spy.destinationGainIds.push(id);
            }
            return origConnect(dest, ...rest);
          };
        }

        const param = node.gain;
        if (param) {
          try {
            const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(param), 'value');
            if (desc && desc.get && desc.set) {
              Object.defineProperty(param, 'value', {
                configurable: true,
                enumerable: true,
                get() {
                  return desc.get.call(this);
                },
                set(v) {
                  recordGain(id, 'value', v);
                  return desc.set.call(this, v);
                },
              });
            }
          } catch (_) {}

          for (const m of [
            'setValueAtTime',
            'linearRampToValueAtTime',
            'setTargetAtTime',
            'exponentialRampToValueAtTime',
          ]) {
            const origFn = param[m]?.bind(param);
            if (origFn) {
              param[m] = (v, ...rest) => {
                recordGain(id, m, v);
                return origFn(v, ...rest);
              };
            }
          }
        }
        return node;
      };
    }
    return ctx;
  }

  class SpyAudioContext extends NativeAudioCtx {
    constructor(...args) {
      super(...args);
      wrapCtx(this);
    }
  }
  window.AudioContext = SpyAudioContext;
  if (window.webkitAudioContext) {
    window.webkitAudioContext = SpyAudioContext;
  }
})();
"""


WEBGL_BLOCK_INIT_SCRIPT = r"""
(() => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
      return null;
    }
    return orig.call(this, type, ...args);
  };
})();
"""


# ---------------------------------------------------------------------------
# Static HTTP Server (127.0.0.1:0)
# ---------------------------------------------------------------------------

class StaticDistServer:
    """Serves a build directory on an ephemeral localhost port."""

    def __init__(self, dist_dir: Path) -> None:
        self.dist_dir = dist_dir.resolve()
        self.requests: list[tuple[str, int]] = []
        self._lock = threading.Lock()
        self._server: http.server.ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None
        self.port: int = 0

        mimetypes.add_type("application/javascript", ".js")
        mimetypes.add_type("application/javascript", ".mjs")
        mimetypes.add_type("text/css", ".css")
        mimetypes.add_type("application/wasm", ".wasm")
        mimetypes.add_type("image/svg+xml", ".svg")
        mimetypes.add_type("application/json", ".json")
        mimetypes.add_type("font/woff2", ".woff2")

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    def start(self) -> None:
        outer = self

        class Handler(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *args: Any, **kwargs: Any) -> None:
                super().__init__(*args, directory=str(outer.dist_dir), **kwargs)

            def log_message(self, format: str, *args: Any) -> None:
                pass

            def send_response(self, code: int, message: str | None = None) -> None:
                with outer._lock:
                    outer.requests.append((self.path, code))
                super().send_response(code, message)

            def translate_path(self, path: str) -> str:
                translated = Path(super().translate_path(path)).resolve()
                try:
                    translated.relative_to(outer.dist_dir)
                except ValueError:
                    return str(outer.dist_dir / "__blocked__")
                return str(translated)

        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.daemon_threads = True
        server.allow_reuse_address = True
        self.port = int(server.server_address[1])
        self._server = server
        self._thread = threading.Thread(target=server.serve_forever, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        if self._server is not None:
            try:
                self._server.shutdown()
                self._server.server_close()
            except OSError:
                pass
            self._server = None
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None


# ---------------------------------------------------------------------------
# Pillow Image Metrics
# ---------------------------------------------------------------------------

def analyze_image(
    path: Path,
    min_stddev: float = 3.5,
    min_colors: int = 8,
) -> dict[str, Any]:
    """Check non-blank content and basic stats via Pillow."""
    with Image.open(path) as img:
        rgb = img.convert("RGB")
        w, h = rgb.size
        stat = ImageStat.Stat(rgb)
        mean_rgb = [round(v, 2) for v in stat.mean]
        stddev_rgb = [round(v, 2) for v in stat.stddev]
        mean_stddev = sum(stat.stddev) / 3.0
        max_stddev = max(stat.stddev)

        # Downsample thumbnail for fast distinct color counting
        thumb = rgb.copy()
        thumb.thumbnail((320, 320))
        colors = thumb.getcolors(maxcolors=16384)
        distinct_colors = len(colors) if colors is not None else 16384

        non_blank = (
            (mean_stddev >= min_stddev or max_stddev >= min_stddev * 1.4)
            and distinct_colors >= min_colors
        )
        return {
            "width": w,
            "height": h,
            "mean_rgb": mean_rgb,
            "stddev_rgb": stddev_rgb,
            "mean_stddev": round(mean_stddev, 2),
            "max_stddev": round(max_stddev, 2),
            "distinct_colors": distinct_colors,
            "non_blank": bool(non_blank),
        }


def compute_frame_delta(
    path_a: Path,
    path_b: Path,
    min_mean_diff: float = 0.30,
    min_changed_ratio: float = 0.003,
) -> dict[str, Any]:
    """Compute pixel delta between two screenshots without NumPy."""
    with Image.open(path_a) as ia, Image.open(path_b) as ib:
        ra = ia.convert("RGB")
        rb = ib.convert("RGB")
        size_mismatch = ra.size != rb.size
        if size_mismatch:
            rb = rb.resize(ra.size)
        diff = ImageChops.difference(ra, rb)
        stat = ImageStat.Stat(diff)
        mean_abs_diff = sum(stat.mean) / 3.0

        gray = diff.convert("L")
        hist = gray.histogram()
        total_px = ra.size[0] * ra.size[1]
        # Pixels with intensity difference > 6 levels count as visibly changed
        changed_px = sum(hist[7:])
        changed_ratio = (changed_px / total_px) if total_px > 0 else 0.0
        animated = (mean_abs_diff >= min_mean_diff) or (
            changed_ratio >= min_changed_ratio
        )
        return {
            "mean_abs_diff": round(mean_abs_diff, 4),
            "changed_ratio": round(changed_ratio, 5),
            "size_mismatch": size_mismatch,
            "animated": bool(animated),
        }


# ---------------------------------------------------------------------------
# Per-Page Error & Network Monitor
# ---------------------------------------------------------------------------

class PageMonitor:
    """Zero-tolerance console, pageerror, failed-request, and CDN leak monitor."""

    def __init__(self, page: Page, allowed_origin: str) -> None:
        self.page = page
        self.allowed_origin = allowed_origin
        self.console_errors: list[str] = []
        self.console_warnings: list[str] = []
        self.page_errors: list[str] = []
        self.failed_requests: list[str] = []
        self.external_requests: list[str] = []
        self._closing = False

        page.on("console", self._on_console)
        page.on("pageerror", self._on_pageerror)
        page.on("requestfailed", self._on_requestfailed)
        page.on("response", self._on_response)
        page.on("request", self._on_request)

    def mark_closing(self) -> None:
        self._closing = True

    def _on_console(self, msg: Any) -> None:
        text = str(msg.text)
        if msg.type == "error":
            self.console_errors.append(text)
        elif msg.type == "warning":
            self.console_warnings.append(text)

    def _on_pageerror(self, err: Any) -> None:
        self.page_errors.append(str(err))

    def _on_requestfailed(self, req: Any) -> None:
        if self._closing:
            return
        failure = getattr(req, "failure", None) or "unknown"
        if "ERR_ABORTED" in str(failure):
            return
        self.failed_requests.append(f"FAILED {req.method} {req.url} ({failure})")

    def _on_response(self, resp: Any) -> None:
        if resp.status >= 400:
            self.failed_requests.append(f"HTTP {resp.status} {resp.url}")

    def _on_request(self, req: Any) -> None:
        url = str(req.url)
        if url.startswith((self.allowed_origin, "data:", "blob:", "about:")):
            return
        self.external_requests.append(url)

    def summary(self) -> dict[str, Any]:
        return {
            "console_errors": list(self.console_errors),
            "console_warnings": list(self.console_warnings),
            "page_errors": list(self.page_errors),
            "failed_requests": list(self.failed_requests),
            "external_requests": list(self.external_requests),
        }

    def violations(self) -> list[str]:
        out: list[str] = []
        for e in self.console_errors:
            out.append(f"console.error: {e}")
        for e in self.page_errors:
            out.append(f"pageerror: {e}")
        for e in self.failed_requests:
            out.append(f"request_error: {e}")
        for e in self.external_requests:
            out.append(f"external_request: {e}")
        return out


# ---------------------------------------------------------------------------
# Test Runner Context & Resilient Helpers
# ---------------------------------------------------------------------------

class TestSkip(Exception):
    """Raised when a test is intentionally skipped by CLI flags."""


@dataclasses.dataclass
class TestRecord:
    id: str
    tier: str
    name: str
    status: str
    duration_ms: int
    details: str = ""
    error: str | None = None


@dataclasses.dataclass
class TestCase:
    id: str
    tier: str
    name: str
    backend: str  # "swiftshader" | "fallback"
    smoke: bool
    fn: Callable[[Runner], str]


class Runner:
    """Shared runner state managing server, browser instances, and artifacts."""

    def __init__(
        self,
        dist_dir: Path,
        out_dir: Path,
        mode: str,
        timeout_ms: int,
        headed: bool,
        selected_ids: set[str] | None,
    ) -> None:
        self.dist_dir = dist_dir
        self.out_dir = out_dir
        self.tmp_dir = out_dir / "_delta_tmp"
        self.mode = mode
        self.timeout_ms = timeout_ms
        self.headed = headed
        self.selected_ids = selected_ids

        self.server = StaticDistServer(dist_dir)
        self.screenshots: dict[str, dict[str, Any]] = {}
        self.audio_snapshots: list[dict[str, Any]] = []
        self.monitors: list[PageMonitor] = []
        self.records: list[TestRecord] = []
        self.forced_webgl_null = False
        self.fallback_probe: dict[str, Any] = {}

        self._swift_browser: Browser | None = None
        self._fallback_browser: Browser | None = None

    def url(self, debug: bool = True, extra: str = "") -> str:
        qs: list[str] = []
        if debug:
            qs.append("debug=1")
        if extra:
            qs.append(extra.lstrip("?&"))
        suffix = f"?{'&'.join(qs)}" if qs else ""
        return f"{self.server.base_url}/index.html{suffix}"

    def open_session(
        self,
        backend: str = "swiftshader",
        viewport: dict[str, int] | None = None,
        has_touch: bool = False,
        is_mobile: bool = False,
        debug: bool = True,
        init_script: str | None = None,
        force_webgl_null: bool = False,
        clear_storage: bool = False,
    ) -> tuple[BrowserContext, Page, PageMonitor]:
        browser = self._swift_browser if backend == "swiftshader" else self._fallback_browser
        if browser is None:
            raise RuntimeError(f"Browser for backend '{backend}' is not launched")
        vp = viewport or DEFAULT_VIEWPORT
        ctx = browser.new_context(
            viewport=vp,
            has_touch=has_touch,
            is_mobile=is_mobile,
            device_scale_factor=1,
            reduced_motion="no-preference",
        )
        ctx.set_default_timeout(self.timeout_ms)
        ctx.add_init_script(AUDIO_SPY_INIT_SCRIPT)
        if force_webgl_null:
            ctx.add_init_script(WEBGL_BLOCK_INIT_SCRIPT)
        if init_script:
            ctx.add_init_script(init_script)

        page = ctx.new_page()
        monitor = PageMonitor(page, self.server.base_url)
        self.monitors.append(monitor)

        if clear_storage:
            page.goto(self.url(debug=debug), wait_until="domcontentloaded")
            page.evaluate("() => { try { localStorage.clear(); sessionStorage.clear(); } catch (_) {} }")
            page.reload(wait_until="domcontentloaded")
        else:
            page.goto(self.url(debug=debug), wait_until="domcontentloaded")

        # Wait for canvas and initial frame
        page.locator("#game-canvas").wait_for(state="visible", timeout=self.timeout_ms)
        self.wait_raf(page, frames=3)
        return ctx, page, monitor

    def close_session(self, ctx: BrowserContext, monitor: PageMonitor) -> None:
        monitor.mark_closing()
        try:
            page = ctx.pages[0] if ctx.pages else None
            if page is not None and not page.is_closed():
                spy = self.get_audio_spy(page)
                if spy is not None:
                    self.audio_snapshots.append(spy)
        except PlaywrightError:
            pass
        try:
            ctx.close()
        except PlaywrightError:
            pass

    def capture(
        self,
        page: Page,
        filename: str,
        min_stddev: float = 3.5,
        min_colors: int = 8,
        check_non_blank: bool = True,
    ) -> dict[str, Any]:
        self.out_dir.mkdir(parents=True, exist_ok=True)
        path = self.out_dir / filename
        page.screenshot(path=str(path), full_page=False, animations="allow")
        metrics = analyze_image(path, min_stddev=min_stddev, min_colors=min_colors)
        self.screenshots[filename] = {
            "path": str(path),
            "image_metrics": metrics,
        }
        if check_non_blank and not metrics["non_blank"]:
            raise AssertionError(
                f"Screenshot {filename} appears blank: {metrics}"
            )
        return metrics

    def capture_delta(
        self,
        page: Page,
        label: str,
        action_fn: Callable[[], None] | None = None,
        wait_ms: int = 450,
        min_mean_diff: float = 0.25,
        min_changed_ratio: float = 0.0025,
    ) -> dict[str, Any]:
        self.tmp_dir.mkdir(parents=True, exist_ok=True)
        safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", label)
        p_a = self.tmp_dir / f"{safe}_a.png"
        p_b = self.tmp_dir / f"{safe}_b.png"
        page.screenshot(path=str(p_a), full_page=False, animations="allow")
        if action_fn is not None:
            action_fn()
        page.wait_for_timeout(wait_ms)
        self.wait_raf(page, frames=2)
        page.screenshot(path=str(p_b), full_page=False, animations="allow")
        return compute_frame_delta(
            p_a, p_b, min_mean_diff=min_mean_diff, min_changed_ratio=min_changed_ratio
        )

    def wait_raf(self, page: Page, frames: int = 2) -> None:
        try:
            page.evaluate(
                f"""() => new Promise(resolve => {{
                    let left = {max(1, frames)};
                    const tick = () => {{
                        if (--left <= 0) resolve(true);
                        else requestAnimationFrame(tick);
                    }};
                    requestAnimationFrame(tick);
                }})"""
            )
        except PlaywrightError:
            page.wait_for_timeout(120)

    def debug_state(self, page: Page) -> dict[str, Any] | None:
        return page.evaluate(
            """() => {
                const d = window.__SHIP_OR_ROT_DEBUG__;
                return (d && typeof d.getState === 'function') ? d.getState() : null;
            }"""
        )

    def require_debug_state(self, page: Page) -> dict[str, Any]:
        st = self.debug_state(page)
        if st is None:
            raise AssertionError(
                "Missing ?debug=1 hook: window.__SHIP_OR_ROT_DEBUG__.getState()"
            )
        return st

    def debug_jump(self, page: Page, target: str) -> bool:
        res = page.evaluate(
            """(tgt) => {
                const d = window.__SHIP_OR_ROT_DEBUG__;
                if (!d || typeof d.jumpTo !== 'function') return null;
                return Boolean(d.jumpTo(tgt));
            }""",
            target,
        )
        if res is None:
            raise AssertionError(
                f"Missing ?debug=1 hook: window.__SHIP_OR_ROT_DEBUG__.jumpTo('{target}')"
            )
        self.wait_raf(page, frames=3)
        return bool(res)

    def get_audio_spy(self, page: Page) -> dict[str, Any] | None:
        try:
            return page.evaluate(
                """() => {
                    const s = window.__AUDIO_SPY__;
                    if (!s) return null;
                    const destGains = (s.destinationGainIds || []).map(id => s.lastGainById[id]);
                    return {
                        unsupported: Boolean(s.unsupported),
                        contextsCreated: s.contextsCreated || 0,
                        unlockCount: s.unlockCount || 0,
                        states: (s.states || []).slice(-10),
                        oscillatorsCreated: s.oscillatorsCreated || 0,
                        buffersCreated: s.buffersCreated || 0,
                        bufferSourcesCreated: s.bufferSourcesCreated || 0,
                        gainsCreated: s.gainsCreated || 0,
                        biquadsCreated: s.biquadsCreated || 0,
                        destinationGainIds: s.destinationGainIds || [],
                        destinationGains: destGains,
                        lastGainValues: Object.values(s.lastGainById || {}).slice(-10),
                        gainEventCount: (s.gainEvents || []).length,
                    };
                }"""
            )
        except PlaywrightError:
            return None

    def layout_metrics(self, page: Page) -> dict[str, Any]:
        return page.evaluate(
            """() => {
                const de = document.documentElement;
                const canvas = document.getElementById('game-canvas');
                const rect = canvas ? canvas.getBoundingClientRect() : null;
                const vw = window.innerWidth;
                const vh = window.innerHeight;
                const area = rect ? Math.max(0, rect.width) * Math.max(0, rect.height) : 0;
                const backendEl = document.querySelector('[data-testid="hud-backend"]');
                return {
                    innerWidth: vw,
                    innerHeight: vh,
                    scrollWidth: de.scrollWidth,
                    clientWidth: de.clientWidth,
                    overflowX: de.scrollWidth > de.clientWidth + 1,
                    canvasBox: rect ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null,
                    canvasCoverage: (vw * vh > 0) ? (area / (vw * vh)) : 0,
                    backendAttr: backendEl ? backendEl.getAttribute('data-backend') : null,
                };
            }"""
        )

    def assert_no_overflow(self, page: Page, label: str = "") -> dict[str, Any]:
        m = self.layout_metrics(page)
        if m["overflowX"]:
            raise AssertionError(
                f"Horizontal overflow detected {label}: scrollWidth={m['scrollWidth']} > clientWidth={m['clientWidth']}"
            )
        return m

    def wait_ticks(self, page: Page, min_delta: int = 2, timeout_ms: int = 3500) -> tuple[int, int]:
        st0 = self.debug_state(page)
        if st0 is None or "tick" not in st0:
            page.wait_for_timeout(400)
            self.wait_raf(page, frames=3)
            return (0, 0)
        start_tick = int(st0["tick"])
        deadline = time.monotonic() + timeout_ms / 1000.0
        cur_tick = start_tick
        while time.monotonic() < deadline:
            st = self.debug_state(page)
            if st is not None:
                cur_tick = int(st["tick"])
                if cur_tick - start_tick >= min_delta:
                    return (start_tick, cur_tick)
            page.wait_for_timeout(80)
        raise AssertionError(
            f"Simulation tick stalled: start={start_tick}, current={cur_tick}, wanted>={start_tick + min_delta}"
        )

    def find_first(
        self,
        page: Page,
        testids: list[str] | tuple[str, ...] = (),
        text_pattern: str | None = None,
        roles: tuple[str, ...] = ("button",),
        timeout_ms: int = 1200,
    ) -> Locator | None:
        deadline = time.monotonic() + timeout_ms / 1000.0
        while True:
            for tid in testids:
                loc = page.locator(f'[data-testid="{tid}"]').first
                try:
                    if loc.count() > 0 and loc.is_visible():
                        return loc
                except PlaywrightError:
                    pass
            if text_pattern:
                rx = re.compile(text_pattern, re.IGNORECASE)
                for role in roles:
                    loc = page.get_by_role(role, name=rx).first  # type: ignore[arg-type]
                    try:
                        if loc.count() > 0 and loc.is_visible():
                            return loc
                    except PlaywrightError:
                        pass
                loc = page.get_by_text(rx).first
                try:
                    if loc.count() > 0 and loc.is_visible():
                        return loc
                except PlaywrightError:
                    pass
            if time.monotonic() >= deadline:
                return None
            page.wait_for_timeout(60)

    def require_element(
        self,
        page: Page,
        testids: list[str] | tuple[str, ...],
        desc: str,
        text_pattern: str | None = None,
        roles: tuple[str, ...] = ("button",),
        timeout_ms: int = 2500,
    ) -> Locator:
        loc = self.find_first(
            page, testids=testids, text_pattern=text_pattern, roles=roles, timeout_ms=timeout_ms
        )
        if loc is None:
            raise AssertionError(
                f"Missing {desc} (expected data-testid in {list(testids)}"
                + (f" or text /{text_pattern}/" if text_pattern else "")
                + ")"
            )
        return loc

    def click_required(
        self,
        page: Page,
        testids: list[str] | tuple[str, ...],
        desc: str,
        text_pattern: str | None = None,
        roles: tuple[str, ...] = ("button",),
        timeout_ms: int = 2500,
    ) -> None:
        loc = self.require_element(
            page, testids=testids, desc=desc, text_pattern=text_pattern, roles=roles, timeout_ms=timeout_ms
        )
        loc.click()
        self.wait_raf(page, frames=2)

    def start_standard_run(self, page: Page) -> None:
        self.click_required(
            page,
            ("btn-play",),
            "Play/Start button",
            text_pattern=r"^(play|start|ship it|chơi|bắt đầu)",
        )
        self.require_element(
            page,
            ("hud-root", "ponytail-band"),
            "active gameplay HUD",
            timeout_ms=3000,
        )
        self.wait_raf(page, frames=3)

    def open_settings(self, page: Page) -> None:
        self.click_required(
            page,
            ("btn-settings",),
            "Settings button",
            text_pattern=r"settings|cài đặt",
        )
        self.require_element(page, ("screen-settings",), "Settings screen", timeout_ms=2500)

    def close_modal(self, page: Page) -> None:
        back = self.find_first(
            page,
            ("btn-back",),
            text_pattern=r"^(back|close|done|quay lại|đóng|xong)",
            timeout_ms=1000,
        )
        if back is not None:
            back.click()
        else:
            page.keyboard.press("Escape")
        self.wait_raf(page, frames=2)

    def hold_key(self, page: Page, key: str, ms: int = 350) -> None:
        page.keyboard.down(key)
        page.wait_for_timeout(ms)
        page.keyboard.up(key)

    def get_active_hero(self, page: Page) -> str | None:
        st = self.debug_state(page)
        if st and st.get("hero"):
            return str(st["hero"]).lower()
        el = page.locator('[data-testid="hud-active-hero"]').first
        if el.count() > 0:
            attr = el.get_attribute("data-hero")
            if attr:
                return attr.lower()
            txt = (el.inner_text() or "").lower()
            for name in ("megacave", "caveman", "ponytail"):
                if name in txt:
                    return name
        return None

    def trigger_swap(self, page: Page) -> str | None:
        before = self.get_active_hero(page)
        for key in ("q", "Tab", "Space"):
            page.keyboard.press(key)
            page.wait_for_timeout(160)
            after = self.get_active_hero(page)
            if after and after != before:
                return after
        # Fallback: try touch/HUD swap button
        btn = self.find_first(page, ("touch-swap",), text_pattern=r"swap|đổi", timeout_ms=400)
        if btn is not None:
            btn.click()
            page.wait_for_timeout(160)
        return self.get_active_hero(page)

    def aim_and_fire(self, page: Page, target_x: float = 880, target_y: float = 380, ms: int = 380) -> None:
        vp = page.viewport_size or DEFAULT_VIEWPORT
        cx = min(max(10.0, target_x), vp["width"] - 10.0)
        cy = min(max(10.0, target_y), vp["height"] - 10.0)
        page.mouse.move(cx, cy)
        page.mouse.down(button="left")
        page.wait_for_timeout(ms)
        page.mouse.up(button="left")

    def toggle_setting(self, page: Page, testid: str, desired: bool) -> None:
        loc = self.require_element(page, (testid,), f"setting toggle {testid}")
        tag = loc.evaluate("el => el.tagName.toLowerCase()")
        inp_type = loc.evaluate("el => el.getAttribute('type') || ''")
        if tag == "input" and inp_type == "checkbox":
            cur = loc.is_checked()
            if cur != desired:
                loc.click()
        else:
            aria = loc.get_attribute("aria-pressed") or loc.get_attribute("aria-checked")
            if aria in ("true", "false"):
                if (aria == "true") != desired:
                    loc.click()
            else:
                loc.click()
        self.wait_raf(page, frames=2)

    def select_language(self, page: Page, lang: str) -> None:
        tid = f"lang-{lang.lower()}"
        label = r"^vi|tiếng việt" if lang.lower() == "vi" else r"^en|english"
        loc = self.find_first(page, (tid,), text_pattern=label, timeout_ms=1000)
        if loc is not None:
            loc.click()
        else:
            sel = page.locator('[data-testid="select-lang"]').first
            if sel.count() == 0:
                raise AssertionError(f"Missing language selector for {lang} (expected {tid})")
            sel.select_option(lang.lower())
        self.wait_raf(page, frames=2)

    def select_voice(self, page: Page, voice: str) -> None:
        v = voice.lower()
        tid = f"voice-{v}"
        loc = self.find_first(page, (tid,), text_pattern=rf"\b{re.escape(v)}\b", timeout_ms=1000)
        if loc is not None:
            loc.click()
        else:
            sel = page.locator('[data-testid="select-voice"]').first
            if sel.count() == 0:
                raise AssertionError(f"Missing voice selector for {voice} (expected {tid})")
            sel.select_option(v)
        self.wait_raf(page, frames=2)

    def assert_valid_backend(self, page: Page, expected: str) -> str:
        st = self.debug_state(page)
        m = self.layout_metrics(page)
        backend = (st.get("backend") if st else None) or m.get("backendAttr")
        if backend != expected:
            raise AssertionError(
                f"Expected render backend '{expected}', got '{backend}' (debug={st is not None}, attr={m.get('backendAttr')})"
            )
        return str(backend)


# ---------------------------------------------------------------------------
# Tier 1 — Feature Coverage (22 Tests)
# ---------------------------------------------------------------------------

def t1_01_title_attract(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.require_element(page, ("screen-title",), "Title screen")
        m = r.assert_no_overflow(page, "title")
        if m["canvasCoverage"] < 0.80:
            raise AssertionError(f"Canvas coverage too small on title: {m['canvasCoverage']:.2f}")
        metrics = r.capture(page, "01_title_attract.png")
        delta = r.capture_delta(page, "t1_01_attract", wait_ms=550, min_mean_diff=0.20, min_changed_ratio=0.002)
        if not delta["animated"]:
            raise AssertionError(f"Title AI attract mode appears frozen: {delta}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"cov={m['canvasCoverage']:.2f} colors={metrics['distinct_colors']} delta={delta}"
    finally:
        r.close_session(ctx, mon)


def t1_02_start_standard(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        for tid, label in (
            ("ponytail-band", "Ponytail Band"),
            ("hud-ladder", "6-Rung Ladder"),
            ("hud-dancing-rock", "Dancing Rock mascot"),
        ):
            r.require_element(page, (tid,), label, timeout_ms=2000)
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"ticks {t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t1_03_move_aim_fire_ponytail(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        st_before = r.require_debug_state(page)
        pos0 = st_before.get("heroPos", {"x": 0, "y": 0})
        def act() -> None:
            r.hold_key(page, "d", 420)
            r.hold_key(page, "w", 240)
            r.aim_and_fire(page, 940, 320, ms=360)
        delta = r.capture_delta(page, "t1_03_move_fire", action_fn=act, wait_ms=160)
        r.capture(page, "02_active_ponytail.png")
        st_after = r.require_debug_state(page)
        pos1 = st_after.get("heroPos", {"x": 0, "y": 0})
        dist = math.hypot(float(pos1["x"]) - float(pos0["x"]), float(pos1["y"]) - float(pos0["y"]))
        if dist < 5.0:
            raise AssertionError(f"Hero barely moved: {pos0} -> {pos1} (dist={dist:.2f})")
        if not delta["animated"]:
            raise AssertionError(f"No visual delta after move/aim/fire: {delta}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"moved={dist:.1f}px hero={st_after.get('hero')} delta={delta['mean_abs_diff']}"
    finally:
        r.close_session(ctx, mon)


def t1_04_tag_swap(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        hero0 = r.get_active_hero(page)
        if hero0 is None:
            raise AssertionError("Could not determine initial active hero")
        hero1 = r.trigger_swap(page)
        if hero1 is None or hero1 == hero0:
            raise AssertionError(f"Tag-swap did not change hero: {hero0} -> {hero1}")
        r.aim_and_fire(page, 860, 380, ms=220)
        r.capture(page, "03_active_caveman_swap.png")
        # Wait brief cooldown and swap back
        page.wait_for_timeout(450)
        hero2 = r.trigger_swap(page)
        if hero2 != hero0:
            raise AssertionError(f"Second tag-swap did not restore {hero0}: got {hero2}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"{hero0}->{hero1}->{hero2}"
    finally:
        r.close_session(ctx, mon)


def t1_05_dash_and_alt_skill(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        st0 = r.require_debug_state(page)
        def act() -> None:
            page.keyboard.down("d")
            page.keyboard.press("Shift")
            page.wait_for_timeout(180)
            page.keyboard.up("d")
            page.mouse.click(860, 360, button="right")
            page.keyboard.press("f")
        delta = r.capture_delta(page, "t1_05_dash_alt", action_fn=act, wait_ms=220)
        st1 = r.require_debug_state(page)
        if int(st1["tick"]) <= int(st0["tick"]):
            raise AssertionError(f"Tick did not advance: {st0['tick']} -> {st1['tick']}")
        if not delta["animated"]:
            raise AssertionError(f"No frame delta during dash/alt-skill: {delta}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"ticks={st0['tick']}->{st1['tick']} delta={delta['mean_abs_diff']}"
    finally:
        r.close_session(ctx, mon)


def t1_06_duo_ultimate(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        r.debug_jump(page, "ult_ready")
        st0 = r.require_debug_state(page)
        before_charge = float(st0.get("ultCharge", 0))
        if before_charge <= 0:
            raise AssertionError(f"ult_ready debug jump left ultCharge={before_charge}")

        triggered = False
        for key in ("e", "r", "u"):
            page.keyboard.press(key)
            page.wait_for_timeout(180)
            cur = float(r.require_debug_state(page).get("ultCharge", before_charge))
            if cur < before_charge:
                triggered = True
                break
        if not triggered:
            btn = r.find_first(page, ("touch-ult", "btn-ult"), text_pattern=r"ult|ship it", timeout_ms=500)
            if btn is not None:
                btn.click()
                page.wait_for_timeout(180)
                cur = float(r.require_debug_state(page).get("ultCharge", before_charge))
                triggered = cur < before_charge
        r.capture(page, "05_duo_ult.png")
        st1 = r.require_debug_state(page)
        if not triggered:
            raise AssertionError(
                f"Duo Ultimate did not consume charge: before={before_charge}, after={st1.get('ultCharge')}"
            )
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"ultCharge {before_charge}->{st1.get('ultCharge')}"
    finally:
        r.close_session(ctx, mon)


def t1_07_core_and_cavecrew(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        r.require_element(page, ("hud-core-hp",), "Prod Core HP HUD")
        st = r.require_debug_state(page)
        if float(st.get("coreHp", 0)) <= 0 or float(st.get("maxCoreHp", 0)) <= 0:
            raise AssertionError(f"Invalid Core HP: {st.get('coreHp')}/{st.get('maxCoreHp')}")
        if int(st.get("coreModulesCount", -1)) < 0 or int(st.get("cavecrewCount", -1)) < 0:
            raise AssertionError(
                f"Invalid module/cavecrew telemetry: modules={st.get('coreModulesCount')}, crew={st.get('cavecrewCount')}"
            )
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"core={st['coreHp']}/{st['maxCoreHp']} modules={st.get('coreModulesCount')} crew={st.get('cavecrewCount')}"
    finally:
        r.close_session(ctx, mon)


def t1_08_wave_clear_and_draft(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        r.debug_jump(page, "draft")
        r.require_element(page, ("screen-draft",), "3-card Draft screen", timeout_ms=3000)
        for idx in range(3):
            r.require_element(page, (f"draft-card-{idx}",), f"Draft card {idx}", timeout_ms=1500)
        r.capture(page, "04_upgrade_draft.png")
        r.click_required(page, ("draft-card-0",), "Draft card 0")
        page.wait_for_timeout(200)
        if page.locator('[data-testid="screen-draft"]').is_visible():
            raise AssertionError("Draft screen remained open after picking card 0")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"picked card 0, resumed ticks {t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t1_09_ladder_progression(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        ladder = r.require_element(page, ("hud-ladder",), "6-Rung Ladder")
        txt = ladder.inner_text()
        st = r.require_debug_state(page)
        rung = int(st.get("ladderRung", 0))
        if not (0 <= rung <= 6):
            raise AssertionError(f"ladderRung out of range 0..6: {rung}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"rung={rung} text_len={len(txt)}"
    finally:
        r.close_session(ctx, mon)


def t1_10_voice_modes(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.open_settings(page)
        seen: list[str] = []
        for voice in ("normal", "caveman", "ultracave", "megacave"):
            r.select_voice(page, voice)
            st = r.require_debug_state(page)
            actual = str(st.get("voice", "")).lower()
            if actual != voice:
                raise AssertionError(f"Voice mismatch: selected {voice}, got {actual}")
            seen.append(actual)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"cycled={seen}"
    finally:
        r.close_session(ctx, mon)


def t1_11_language_vi(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.open_settings(page)
        r.select_language(page, "vi")
        r.select_voice(page, "caveman")
        st = r.require_debug_state(page)
        if str(st.get("lang", "")).lower() != "vi":
            raise AssertionError(f"Expected lang='vi', got {st.get('lang')}")
        body_text = page.locator('[data-testid="screen-settings"]').inner_text()
        if not re.search(r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]", body_text, re.IGNORECASE):
            raise AssertionError("Settings VI text missing Vietnamese diacritics")
        r.capture(page, "07_settings_vi.png")
        r.select_language(page, "en")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "VI diacritics verified + switched back EN"
    finally:
        r.close_session(ctx, mon)


def t1_12_modes_and_seeds(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.click_required(page, ("btn-modes",), "Modes button", text_pattern=r"modes|chế độ")
        r.require_element(page, ("screen-modes",), "Modes screen")
        for tid in (
            "mode-standard",
            "mode-quota_burn",
            "mode-ponytail_ultra",
            "mode-ultracave_blitz",
            "mode-boss_rush",
            "mode-endless",
            "mode-daily",
        ):
            r.require_element(page, (tid,), f"Mode option {tid}", timeout_ms=1200)
        seed_input = r.require_element(page, ("input-custom-seed",), "Custom seed input")
        seed_input.fill("bonfire-2026")
        r.capture(page, "11_modes_daily.png")
        r.click_required(page, ("btn-start-mode", "btn-play"), "Start mode button", text_pattern=r"start|launch|play|bắt đầu")
        r.require_element(page, ("hud-root", "ponytail-band"), "Active HUD after custom seed start", timeout_ms=3000)
        st = r.require_debug_state(page)
        if not isinstance(st.get("seed"), (int, float)) or not math.isfinite(float(st["seed"])):
            raise AssertionError(f"Invalid seed in state: {st.get('seed')}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"seed={st['seed']} mode={st.get('mode')}"
    finally:
        r.close_session(ctx, mon)


def t1_13_pause_resume(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        page.keyboard.press("Escape")
        r.require_element(page, ("screen-pause",), "Pause screen", timeout_ms=2000)
        t_paused_a = int(r.require_debug_state(page)["tick"])
        page.wait_for_timeout(300)
        t_paused_b = int(r.require_debug_state(page)["tick"])
        if t_paused_b != t_paused_a:
            raise AssertionError(f"Simulation kept ticking while paused: {t_paused_a} -> {t_paused_b}")
        r.click_required(page, ("btn-resume",), "Resume button", text_pattern=r"resume|tiếp tục")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"frozen={t_paused_a} resumed={t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t1_14_audio_unlock_mute(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        r.aim_and_fire(page, 900, 360, ms=200)
        spy = r.get_audio_spy(page)
        if spy is None:
            raise AssertionError("Audio spy missing")
        if not spy.get("unsupported") and spy["contextsCreated"] == 0:
            raise AssertionError(f"AudioContext was never created after user gesture + play: {spy}")
        mute_btn = r.require_element(page, ("btn-mute",), "HUD Mute button", text_pattern=r"mute|tắt tiếng|audio")
        before = bool(r.require_debug_state(page).get("muted", False))
        mute_btn.click()
        page.wait_for_timeout(150)
        after = bool(r.require_debug_state(page).get("muted", False))
        if after == before:
            raise AssertionError(f"Mute toggle did not change muted state (remained {after})")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"ctx={spy['contextsCreated']} osc={spy['oscillatorsCreated']} muted={before}->{after}"
    finally:
        r.close_session(ctx, mon)


def t1_15_refactor_lab_persist(r: Runner) -> str:
    ctx, page, mon = r.open_session(clear_storage=True)
    try:
        r.debug_jump(page, "grant_commits")
        r.click_required(page, ("btn-lab",), "Refactor Lab button", text_pattern=r"refactor lab|lab|nâng cấp")
        r.require_element(page, ("screen-lab",), "Refactor Lab screen")
        before_commits = int(r.require_debug_state(page).get("commits", 0))
        if before_commits <= 0:
            raise AssertionError(f"grant_commits left commits={before_commits}")
        nodes = page.locator('[data-testid^="lab-node-"]:not([disabled])')
        if nodes.count() == 0:
            raise AssertionError("No enabled Refactor Lab node available to purchase")
        nodes.first.click()
        r.wait_raf(page, frames=3)
        after_commits = int(r.require_debug_state(page).get("commits", 0))
        if after_commits >= before_commits:
            raise AssertionError(f"Purchasing lab node did not spend commits: {before_commits} -> {after_commits}")
        page.reload(wait_until="domcontentloaded")
        page.locator("#game-canvas").wait_for(state="visible", timeout=r.timeout_ms)
        r.wait_raf(page, frames=3)
        persisted_commits = int(r.require_debug_state(page).get("commits", -1))
        if persisted_commits != after_commits:
            raise AssertionError(f"Commits did not persist across reload: expected {after_commits}, got {persisted_commits}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"commits {before_commits}->{after_commits} (reloaded={persisted_commits})"
    finally:
        r.close_session(ctx, mon)


def t1_16_achievements_panel(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.click_required(page, ("btn-achievements",), "Achievements button", text_pattern=r"achievements|thành tựu")
        screen = r.require_element(page, ("screen-achievements",), "Achievements screen")
        items = page.locator('[data-testid="achievement-item"], [data-testid^="achievement-"]')
        count = items.count()
        txt = screen.inner_text()
        if count < 15:
            raise AssertionError(f"Expected 15 achievements, found {count}")
        for anchor in ("351", "63", "date"):
            if anchor.lower() not in txt.lower():
                raise AssertionError(f"Achievements panel missing expected lore anchor '{anchor}'")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"achievements={count}"
    finally:
        r.close_session(ctx, mon)


def t1_17_leaderboard_panel(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.click_required(page, ("btn-leaderboard",), "Leaderboard button", text_pattern=r"leaderboard|bảng xếp hạng")
        r.require_element(page, ("screen-leaderboard",), "Leaderboard screen")
        rows = page.locator('[data-testid="leaderboard-row"]').count()
        if rows > 10:
            raise AssertionError(f"Leaderboard exceeded top-10 cap: {rows}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"rows={rows}"
    finally:
        r.close_session(ctx, mon)


def t1_18_replay_export_verify(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        # Authentic diagonal movement + mouse aim + fire without debug_jump mutating state.
        page.keyboard.down("d")
        page.keyboard.down("w")
        page.wait_for_timeout(180)
        page.keyboard.up("w")
        page.keyboard.up("d")
        r.aim_and_fire(page, 850, 360, ms=220)
        r.click_required(page, ("btn-pause",), "Pause button", text_pattern=r"pause|tạm dừng")
        r.require_element(page, ("screen-pause",), "Pause screen", timeout_ms=2000)
        r.click_required(page, ("btn-quit-title",), "Quit to title button", text_pattern=r"title|menu|trang chủ")
        r.click_required(page, ("btn-replay",), "Replay button", text_pattern=r"replay|xem lại")
        r.require_element(page, ("screen-replay",), "Replay screen")
        r.click_required(page, ("replay-export-btn",), "Replay export button", text_pattern=r"export|xuất")
        ta = r.require_element(page, ("replay-textarea",), "Replay JSON textarea")
        raw = ta.input_value().strip()
        parsed = json.loads(raw) if raw else {}
        if not isinstance(parsed, dict) or not raw:
            raise AssertionError("Exported replay textarea did not contain valid JSON object")
        r.click_required(page, ("replay-verify-btn",), "Replay verify button", text_pattern=r"verify|kiểm")
        status_txt = r.require_element(page, ("replay-status",), "Replay status readout").inner_text().upper()
        status_stripped = status_txt.strip()
        if not re.match(r"^VALID\b", status_stripped) or status_stripped.startswith("INVALID"):
            raise AssertionError(f"Replay verify did not report VALID status: '{status_txt}'")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"bytes={len(raw)} status={status_stripped[:40]}"
    finally:
        r.close_session(ctx, mon)


def t1_19_accessibility_toggles(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.open_settings(page)
        for tid in ("toggle-reduced-fx", "toggle-colorblind", "toggle-slow-mo", "toggle-auto-fire"):
            r.toggle_setting(page, tid, True)
        for sid in ("slider-sfx", "slider-music"):
            sl = r.require_element(page, (sid,), f"Audio slider {sid}")
            sl.fill("40")
        st = r.require_debug_state(page)
        for flag in ("reducedFx", "colorblind", "slowMo", "autoFire"):
            if not st.get(flag):
                raise AssertionError(f"Accessibility flag '{flag}' did not turn true: {st}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "all 4 toggles ON + sliders adjusted to 40%"
    finally:
        r.close_session(ctx, mon)


def t1_20_mobile_touch_controls(r: Runner) -> str:
    ctx, page, mon = r.open_session(viewport=MOBILE_VIEWPORT, has_touch=True, is_mobile=True)
    try:
        r.assert_no_overflow(page, "mobile_title")
        r.start_standard_run(page)
        r.assert_no_overflow(page, "mobile_play")
        r.require_element(page, ("touch-controls",), "Mobile touch controls overlay", timeout_ms=2500)
        r.capture(page, "09_mobile_touch.png")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "390x844 touch controls visible, zero overflow"
    finally:
        r.close_session(ctx, mon)


def t1_21_megacave_unlock(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.debug_jump(page, "unlock_megacave")
        r.click_required(page, ("btn-modes",), "Modes button", text_pattern=r"modes|chế độ")
        r.require_element(page, ("screen-modes",), "Modes screen")
        mega = r.require_element(
            page,
            ("mode-megacave", "toggle-megacave"),
            "Megacave mode/toggle",
            text_pattern=r"megacave",
        )
        mega.click()
        r.wait_raf(page, frames=2)
        r.click_required(page, ("btn-start-mode", "btn-play"), "Start Megacave run", text_pattern=r"start|launch|play|bắt đầu")
        r.require_element(page, ("hud-root", "ponytail-band"), "Active HUD")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"megacave run active ticks {t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t1_22_boss_and_fake_victory(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        r.debug_jump(page, "boss_singularity")
        r.require_element(page, ("hud-boss-bar",), "Boss HP/phase bar", timeout_ms=2500)
        st = r.require_debug_state(page)
        if not st.get("bossId") or float(st.get("bossHp", 0)) <= 0:
            raise AssertionError(f"Boss state invalid: bossId={st.get('bossId')} bossHp={st.get('bossHp')}")
        r.capture(page, "06_boss_encounter.png")
        r.debug_jump(page, "fake_victory")
        r.require_element(page, ("hud-fake-victory",), "Fake VICTORY glitch overlay", timeout_ms=2000)
        r.wait_raf(page, frames=2)
        r.capture(page, "13_fake_victory.png")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"boss={st['bossId']} hp={st['bossHp']} fakeVictory=shown"
    finally:
        r.close_session(ctx, mon)


# ---------------------------------------------------------------------------
# Tier 2 — Boundary & Corner Cases (16 Tests)
# ---------------------------------------------------------------------------

def t2_01_empty_localstorage(r: Runner) -> str:
    ctx, page, mon = r.open_session(clear_storage=True)
    try:
        r.require_element(page, ("screen-title",), "Title screen on fresh storage")
        st = r.require_debug_state(page)
        if int(st.get("commits", -1)) < 0:
            raise AssertionError(f"Negative commits on empty storage: {st.get('commits')}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"commits={st.get('commits')} recovered={st.get('recoveredFromCorrupt')}"
    finally:
        r.close_session(ctx, mon)


def t2_02_corrupt_localstorage_recovery(r: Runner) -> str:
    corrupt_script = """
    try {
      localStorage.setItem('ship_or_rot_save_v1', '{bad json!!!');
      localStorage.setItem('ship-or-rot-save', '{"version":999,"commits":"NaN"}');
      localStorage.setItem('shipOrRot.save', 'null');
      localStorage.setItem('ship_or_rot_save', '[]');
    } catch (_) {}
    """
    ctx, page, mon = r.open_session(init_script=corrupt_script)
    try:
        r.require_element(page, ("screen-title",), "Title screen after corrupt storage")
        st = r.require_debug_state(page)
        if not isinstance(st.get("commits"), (int, float)) or not math.isfinite(float(st["commits"])):
            raise AssertionError(f"Invalid commits after corrupt recovery: {st.get('commits')}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"recovered={st.get('recoveredFromCorrupt')} commits={st.get('commits')}"
    finally:
        r.close_session(ctx, mon)


def t2_03_rapid_swap_dash_spam(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        for i in range(16):
            page.keyboard.press(("q", "Shift", "Space", "f")[i % 4])
            page.wait_for_timeout(45)
        st = r.require_debug_state(page)
        hp = float(st.get("hp", -1))
        pos = st.get("heroPos", {})
        if not (math.isfinite(hp) and math.isfinite(float(pos.get("x", float("nan")))) and math.isfinite(float(pos.get("y", float("nan"))))):
            raise AssertionError(f"NaN/Inf state after input spam: hp={hp} pos={pos}")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"pos=({pos['x']:.1f},{pos['y']:.1f}) ticks={t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t2_04_invalid_custom_seeds(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.click_required(page, ("btn-modes",), "Modes button", text_pattern=r"modes|chế độ")
        seed_input = r.require_element(page, ("input-custom-seed",), "Custom seed input")
        for sample in ("", "   ", "!@#$%^&*()", "A" * 200):
            seed_input.fill(sample)
            r.wait_raf(page, frames=1)
        # Try starting with the extreme seed — must either show validation error or safely hash
        r.click_required(page, ("btn-start-mode", "btn-play"), "Start mode", text_pattern=r"start|launch|play|bắt đầu")
        page.wait_for_timeout(200)
        err_el = r.find_first(page, ("seed-error",), timeout_ms=400)
        st = r.require_debug_state(page)
        if err_el is None:
            seed_val = st.get("seed")
            if not isinstance(seed_val, (int, float)) or not math.isfinite(float(seed_val)):
                raise AssertionError(f"Extreme seed caused invalid numeric seed: {seed_val}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"rejected={err_el is not None} seed={st.get('seed')}"
    finally:
        r.close_session(ctx, mon)


def t2_05_bad_replay_json_rejection(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.click_required(page, ("btn-replay",), "Replay button", text_pattern=r"replay|xem lại")
        ta = r.require_element(page, ("replay-textarea",), "Replay JSON textarea")
        for label, payload in (
            ("truncated", "{bad"),
            ("empty_obj", "{}"),
            ("bad_hash", json.dumps({"version": 1, "seed": 1, "hash": "00000000", "inputs": "Z99"})),
            ("oversized", "x" * 50000),
        ):
            ta.fill(payload)
            r.click_required(page, ("replay-import-btn", "replay-verify-btn"), "Replay import/verify", text_pattern=r"import|verify|nhập|kiểm")
            status_loc = r.require_element(page, ("replay-status",), "Replay status readout")
            status = status_loc.inner_text().strip().upper()
            if not status:
                vbtn = r.find_first(page, ("replay-verify-btn",), text_pattern=r"verify|kiểm", timeout_ms=600)
                if vbtn is not None:
                    vbtn.click()
                    r.wait_raf(page, frames=2)
                    status = status_loc.inner_text().strip().upper()
            if not status:
                raise AssertionError(f"Bad replay '{label}' produced empty replay-status")
            if "VALID" in status and "INVALID" not in status:
                raise AssertionError(f"Bad replay '{label}' erroneously reported VALID: '{status}'")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "all 4 malformed/oversized replays rejected"
    finally:
        r.close_session(ctx, mon)


def t2_06_arena_edge_clamping(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        r.hold_key(page, "a", 1200)
        r.hold_key(page, "w", 900)
        st = r.require_debug_state(page)
        pos = st.get("heroPos", {})
        x, y = float(pos.get("x", -9999)), float(pos.get("y", -9999))
        if not (
            ARENA_MIN_X - 20.0 <= x <= ARENA_MAX_X + 20.0
            and ARENA_MIN_Y - 20.0 <= y <= ARENA_MAX_Y + 20.0
        ):
            raise AssertionError(
                f"Hero escaped centered arena bounds ([{ARENA_MIN_X},{ARENA_MAX_X}] x [{ARENA_MIN_Y},{ARENA_MAX_Y}]): ({x}, {y})"
            )
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"clamped pos=({x:.1f},{y:.1f})"
    finally:
        r.close_session(ctx, mon)


def t2_07_mobile_zero_overflow_all_screens(r: Runner) -> str:
    ctx, page, mon = r.open_session(viewport=MOBILE_VIEWPORT, has_touch=True, is_mobile=True)
    try:
        r.assert_no_overflow(page, "title")
        r.click_required(page, ("btn-modes",), "Modes button", text_pattern=r"modes|chế độ")
        r.assert_no_overflow(page, "modes")
        r.close_modal(page)
        r.open_settings(page)
        r.assert_no_overflow(page, "settings")
        r.close_modal(page)
        r.start_standard_run(page)
        r.assert_no_overflow(page, "active_play")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "zero horizontal overflow on title/modes/settings/play at 390x844"
    finally:
        r.close_session(ctx, mon)


def t2_08_wide_desktop_1920x1080(r: Runner) -> str:
    ctx, page, mon = r.open_session(viewport=WIDE_VIEWPORT)
    try:
        m = r.assert_no_overflow(page, "wide_title")
        if m["canvasCoverage"] < 0.85:
            raise AssertionError(f"Canvas coverage low at 1920x1080: {m['canvasCoverage']:.2f}")
        r.start_standard_run(page)
        m2 = r.assert_no_overflow(page, "wide_play")
        metrics = r.capture(page, "_tmp_wide_check.png")
        (r.out_dir / "_tmp_wide_check.png").unlink(missing_ok=True)
        r.screenshots.pop("_tmp_wide_check.png", None)
        if not metrics["non_blank"]:
            raise AssertionError(f"Blank frame at 1920x1080: {metrics}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"coverage={m2['canvasCoverage']:.2f} colors={metrics['distinct_colors']}"
    finally:
        r.close_session(ctx, mon)


def t2_09_rapid_pause_resume_spam(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        for _ in range(10):
            page.keyboard.press("Escape")
            page.wait_for_timeout(50)
        # Ensure we finish resumed cleanly
        if page.locator('[data-testid="screen-pause"]').is_visible():
            r.click_required(page, ("btn-resume",), "Resume button", text_pattern=r"resume|tiếp tục")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"stable after 10 toggles, ticks {t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t2_10_muted_audio_gain_zero(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.open_settings(page)
        r.toggle_setting(page, "toggle-mute", True)
        r.close_modal(page)
        r.start_standard_run(page)
        r.aim_and_fire(page, 900, 360, ms=250)
        spy = r.get_audio_spy(page)
        if spy is None:
            raise AssertionError("Audio spy missing")
        dest_gains = [g for g in spy.get("destinationGains", []) if g is not None]
        if dest_gains and min(dest_gains) > 0.001:
            raise AssertionError(f"Expected destination master gain <= 0.001 when muted, got {dest_gains}")
        st = r.require_debug_state(page)
        if not st.get("muted"):
            raise AssertionError("Expected state.muted === true")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"muted=True destGains={dest_gains} ctx={spy['contextsCreated']}"
    finally:
        r.close_session(ctx, mon)


def t2_11_a11y_toggle_cycle_stability(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.open_settings(page)
        for desired in (True, False, True):
            r.toggle_setting(page, "toggle-reduced-fx", desired)
            r.toggle_setting(page, "toggle-colorblind", desired)
        r.close_modal(page)
        r.start_standard_run(page)
        delta = r.capture_delta(page, "t2_11_a11y", action_fn=lambda: r.aim_and_fire(page, 880, 350, 220))
        if not delta["animated"]:
            raise AssertionError(f"Rendering stalled after a11y toggles: {delta}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"delta={delta['mean_abs_diff']}"
    finally:
        r.close_session(ctx, mon)


def t2_12_mid_game_resize(r: Runner) -> str:
    ctx, page, mon = r.open_session(viewport=DEFAULT_VIEWPORT)
    try:
        r.start_standard_run(page)
        page.set_viewport_size(SMALL_VIEWPORT)
        r.wait_raf(page, frames=3)
        m_small = r.assert_no_overflow(page, "resize_800x600")
        page.set_viewport_size(DEFAULT_VIEWPORT)
        r.wait_raf(page, frames=3)
        m_restored = r.assert_no_overflow(page, "resize_1280x720")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"small_cov={m_small['canvasCoverage']:.2f} restored_cov={m_restored['canvasCoverage']:.2f} ticks={t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t2_13_xss_custom_seed(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        dialogs: list[str] = []
        page.on("dialog", lambda d: (dialogs.append(d.message), d.dismiss()))
        r.click_required(page, ("btn-modes",), "Modes button", text_pattern=r"modes|chế độ")
        inp = r.require_element(page, ("input-custom-seed",), "Custom seed input")
        inp.fill('<img src=x onerror="window.__XSS__=1">"\'&<script>window.__XSS__=2</script>')
        r.click_required(page, ("btn-start-mode", "btn-play"), "Start mode", text_pattern=r"start|launch|play|bắt đầu")
        page.wait_for_timeout(200)
        xss = page.evaluate("() => window.__XSS__")
        if xss is not None or dialogs:
            raise AssertionError(f"XSS executed! __XSS__={xss}, dialogs={dialogs}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "no script execution or dialog"
    finally:
        r.close_session(ctx, mon)


def t2_14_zero_commit_lab_blocked(r: Runner) -> str:
    ctx, page, mon = r.open_session(clear_storage=True)
    try:
        r.click_required(page, ("btn-lab",), "Refactor Lab button", text_pattern=r"refactor lab|lab|nâng cấp")
        r.require_element(page, ("screen-lab",), "Refactor Lab screen")
        before = int(r.require_debug_state(page).get("commits", 0))
        node = page.locator('[data-testid^="lab-node-"]').first
        if node.count() == 0:
            raise AssertionError("No lab-node-* buttons rendered")
        if not node.is_disabled():
            node.click()
            r.wait_raf(page, frames=2)
        after = int(r.require_debug_state(page).get("commits", 0))
        if after < 0 or after < before:
            raise AssertionError(f"Zero-commit purchase altered commits illegally: {before} -> {after}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"commits stayed {after} (disabled={node.is_disabled()})"
    finally:
        r.close_session(ctx, mon)


def t2_15_draft_key_bounds(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        r.debug_jump(page, "draft")
        r.require_element(page, ("screen-draft",), "Draft screen")
        for bad_key in ("9", "0"):
            page.keyboard.press(bad_key)
            page.wait_for_timeout(120)
        if not page.locator('[data-testid="screen-draft"]').is_visible():
            raise AssertionError("Invalid draft key (9/0) dismissed the draft screen")
        page.keyboard.press("1")
        page.wait_for_timeout(200)
        if page.locator('[data-testid="screen-draft"]').is_visible():
            raise AssertionError("Valid draft key '1' did not select card 0")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "invalid keys ignored, key '1' picked card"
    finally:
        r.close_session(ctx, mon)


def t2_16_no_debug_hook_in_prod_url(r: Runner) -> str:
    ctx, page, mon = r.open_session(debug=False)
    try:
        present = page.evaluate("() => typeof window.__SHIP_OR_ROT_DEBUG__ !== 'undefined'")
        if present:
            raise AssertionError("window.__SHIP_OR_ROT_DEBUG__ leaked without ?debug=1")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "debug hook absent on clean URL"
    finally:
        r.close_session(ctx, mon)


# ---------------------------------------------------------------------------
# Tier 3 — Cross-Feature Combinations (8 Tests, Pairwise)
# ---------------------------------------------------------------------------

def t3_01_lang_x_voice_matrix(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.open_settings(page)
        checked = 0
        for lang in ("en", "vi"):
            r.select_language(page, lang)
            for voice in ("normal", "caveman", "ultracave", "megacave"):
                r.select_voice(page, voice)
                txt = page.locator('[data-testid="screen-settings"]').inner_text()
                if "undefined" in txt.lower() or "[object " in txt.lower():
                    raise AssertionError(f"Broken localization string in ({lang},{voice})")
                st = r.require_debug_state(page)
                if str(st.get("lang", "")).lower() != lang or str(st.get("voice", "")).lower() != voice:
                    raise AssertionError(f"State mismatch ({lang},{voice}): {st.get('lang')}/{st.get('voice')}")
                checked += 1
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"verified {checked}/8 (lang x voice) combos"
    finally:
        r.close_session(ctx, mon)


def t3_02_swap_plus_linted_shatter(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        r.debug_jump(page, "linted_cluster")
        def combo() -> None:
            r.aim_and_fire(page, 720, 360, ms=220)
            r.trigger_swap(page)
            r.aim_and_fire(page, 720, 360, ms=260)
        delta = r.capture_delta(page, "t3_02_shatter", action_fn=combo, wait_ms=200)
        st = r.require_debug_state(page)
        pos = st.get("heroPos", {})
        if not math.isfinite(float(pos.get("x", float("nan")))):
            raise AssertionError(f"Invalid heroPos after combo: {pos}")
        if not delta["animated"]:
            raise AssertionError(f"No animation during LINTED->SHATTER combo: {delta}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"score={st.get('score')} delta={delta['mean_abs_diff']}"
    finally:
        r.close_session(ctx, mon)


def t3_03_reduced_fx_plus_boss(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.open_settings(page)
        r.toggle_setting(page, "toggle-reduced-fx", True)
        r.close_modal(page)
        r.start_standard_run(page)
        r.debug_jump(page, "boss_hydra")
        r.require_element(page, ("hud-boss-bar",), "Boss bar under Reduced FX")
        delta = r.capture_delta(page, "t3_03_reduced_boss", wait_ms=420)
        if not delta["animated"]:
            raise AssertionError(f"Reduced FX boss frame frozen: {delta}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"reducedFx=True boss={r.require_debug_state(page).get('bossId')} delta={delta['mean_abs_diff']}"
    finally:
        r.close_session(ctx, mon)


def t3_04_fallback_canvas2d_active_play(r: Runner) -> str:
    ctx, page, mon = r.open_session(
        backend="fallback",
        force_webgl_null=r.forced_webgl_null,
    )
    try:
        backend = r.assert_valid_backend(page, "canvas2d")
        r.start_standard_run(page)
        delta = r.capture_delta(
            page,
            "t3_04_fallback",
            action_fn=lambda: (r.hold_key(page, "d", 300), r.aim_and_fire(page, 900, 360, 220), r.trigger_swap(page)),
            wait_ms=180,
        )
        r.capture(page, "10_fallback_canvas2d.png")
        if not delta["animated"]:
            raise AssertionError(f"Canvas2D fallback appears frozen: {delta}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"backend={backend} forcedNull={r.forced_webgl_null} delta={delta['mean_abs_diff']}"
    finally:
        r.close_session(ctx, mon)


def t3_05_autofire_slowmo_mobile(r: Runner) -> str:
    ctx, page, mon = r.open_session(viewport=MOBILE_VIEWPORT, has_touch=True, is_mobile=True)
    try:
        r.open_settings(page)
        r.toggle_setting(page, "toggle-auto-fire", True)
        r.toggle_setting(page, "toggle-slow-mo", True)
        r.close_modal(page)
        r.start_standard_run(page)
        r.assert_no_overflow(page, "t3_05_mobile")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"mobile autoFire+slowMo ticks={t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t3_06_lab_persist_plus_daily_seed(r: Runner) -> str:
    ctx, page, mon = r.open_session(clear_storage=True)
    try:
        r.debug_jump(page, "grant_commits")
        r.click_required(page, ("btn-lab",), "Refactor Lab button", text_pattern=r"refactor lab|lab|nâng cấp")
        nodes = page.locator('[data-testid^="lab-node-"]:not([disabled])')
        if nodes.count() == 0:
            raise AssertionError("No affordable Refactor Lab node")
        nodes.first.click()
        r.wait_raf(page, frames=2)
        after_buy = int(r.require_debug_state(page).get("commits", 0))
        page.reload(wait_until="domcontentloaded")
        page.locator("#game-canvas").wait_for(state="visible", timeout=r.timeout_ms)
        r.wait_raf(page, frames=3)
        reloaded = int(r.require_debug_state(page).get("commits", -1))
        if reloaded != after_buy:
            raise AssertionError(f"Lab spend lost on reload: {after_buy} -> {reloaded}")
        r.click_required(page, ("btn-modes",), "Modes button", text_pattern=r"modes|chế độ")
        r.click_required(page, ("mode-daily",), "Daily Seed option", text_pattern=r"daily")
        r.click_required(page, ("btn-start-mode", "btn-play"), "Start Daily run", text_pattern=r"start|launch|play|bắt đầu")
        r.require_element(page, ("hud-root", "ponytail-band"), "Active HUD")
        st = r.require_debug_state(page)
        if int(st.get("seed", 0)) == 0:
            raise AssertionError("Daily Seed produced seed=0")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"commits={reloaded} daily_seed={st.get('seed')}"
    finally:
        r.close_session(ctx, mon)


def t3_07_mute_play_unmute_cycle(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        btn = r.require_element(page, ("btn-mute",), "Mute button", text_pattern=r"mute|audio|tắt tiếng")
        # Mute
        if not r.require_debug_state(page).get("muted"):
            btn.click()
            page.wait_for_timeout(120)
        if not r.require_debug_state(page).get("muted"):
            raise AssertionError("Failed to enter muted state")
        r.aim_and_fire(page, 880, 360, ms=200)
        r.trigger_swap(page)
        spy_muted = r.get_audio_spy(page)
        # Unmute
        btn.click()
        page.wait_for_timeout(120)
        if r.require_debug_state(page).get("muted"):
            raise AssertionError("Failed to exit muted state")
        r.aim_and_fire(page, 880, 360, ms=200)
        spy_unmuted = r.get_audio_spy(page)
        muted_gains = [g for g in (spy_muted.get("destinationGains", []) if spy_muted else []) if g is not None]
        unmuted_gains = [g for g in (spy_unmuted.get("destinationGains", []) if spy_unmuted else []) if g is not None]
        if muted_gains and min(muted_gains) > 0.001:
            raise AssertionError(f"Expected destination gain <= 0.001 while muted, got {muted_gains}")
        if unmuted_gains and max(unmuted_gains) <= 0.001:
            raise AssertionError(f"Expected destination gain > 0.001 after unmute, got {unmuted_gains}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"muted_gains={muted_gains} unmuted_gains={unmuted_gains}"
    finally:
        r.close_session(ctx, mon)


def t3_08_colorblind_combat_draft(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.open_settings(page)
        r.toggle_setting(page, "toggle-colorblind", True)
        r.close_modal(page)
        r.start_standard_run(page)
        r.aim_and_fire(page, 880, 360, ms=200)
        r.debug_jump(page, "draft")
        r.require_element(page, ("screen-draft",), "Draft screen in colorblind mode")
        r.click_required(page, ("draft-card-1",), "Draft card 1")
        st = r.require_debug_state(page)
        if not st.get("colorblind"):
            raise AssertionError("Colorblind mode cleared after draft")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "colorblind persisted through combat + draft"
    finally:
        r.close_session(ctx, mon)


# ---------------------------------------------------------------------------
# Tier 4 — Real-World Application Scenarios (5 Full Journeys)
# ---------------------------------------------------------------------------

def t4_01_full_standard_journey(r: Runner) -> str:
    ctx, page, mon = r.open_session(clear_storage=True)
    try:
        # 1. Fresh boot + attract mode alive
        r.require_element(page, ("screen-title",), "Title screen")
        d0 = r.capture_delta(page, "t4_01_attract", wait_ms=420, min_mean_diff=0.20, min_changed_ratio=0.002)
        if not d0["animated"]:
            raise AssertionError(f"Attract battle not animating: {d0}")

        # 2. Start standard run + combat
        r.start_standard_run(page)
        r.hold_key(page, "d", 300)
        r.aim_and_fire(page, 900, 340, ms=280)
        r.trigger_swap(page)
        page.keyboard.press("Shift")
        page.keyboard.press("f")

        # 3. Duo Ult
        r.debug_jump(page, "ult_ready")
        page.keyboard.press("e")
        page.wait_for_timeout(160)

        # 4. Draft
        r.debug_jump(page, "draft")
        r.click_required(page, ("draft-card-0",), "Draft card 0")

        # 5. Pause -> Settings -> VI + CAVEMAN -> Resume
        page.keyboard.press("Escape")
        r.require_element(page, ("screen-pause",), "Pause screen")
        r.open_settings(page)
        r.select_language(page, "vi")
        r.select_voice(page, "caveman")
        r.close_modal(page)
        r.click_required(page, ("btn-resume",), "Resume button", text_pattern=r"resume|tiếp tục")

        # 6. Boss Singularity + Fake Victory Glitch
        r.debug_jump(page, "boss_singularity")
        r.require_element(page, ("hud-boss-bar",), "Boss bar")
        r.debug_jump(page, "fake_victory")
        r.require_element(page, ("hud-fake-victory",), "Fake victory glitch overlay")

        # 7. Summary ASCII /ponytail-gain scoreboard
        r.debug_jump(page, "summary_victory")
        r.require_element(page, ("screen-summary",), "Summary screen")
        ascii_el = r.require_element(page, ("summary-ascii-gain",), "ASCII /ponytail-gain scoreboard")
        ascii_txt = ascii_el.inner_text()
        if not re.search(r"[█▓▒░#=|·\.]+", ascii_txt) or ("%" not in ascii_txt and not re.search(r"\d", ascii_txt)):
            raise AssertionError(f"ASCII gain scoreboard looks empty/malformed: {ascii_txt!r}")
        r.capture(page, "08_summary_meta_reload.png")

        # 8. Refactor Lab purchase + reload persistence
        r.debug_jump(page, "grant_commits")
        lab_shortcut = r.find_first(page, ("summary-btn-lab",), timeout_ms=400)
        if lab_shortcut is not None:
            lab_shortcut.click()
        else:
            r.click_required(page, ("btn-quit-title",), "Quit to title", text_pattern=r"title|menu|trang chủ")
            r.click_required(page, ("btn-lab",), "Refactor Lab", text_pattern=r"refactor lab|lab|nâng cấp")
        r.require_element(page, ("screen-lab",), "Refactor Lab screen")
        before = int(r.require_debug_state(page).get("commits", 0))
        page.locator('[data-testid^="lab-node-"]:not([disabled])').first.click()
        r.wait_raf(page, frames=3)
        after = int(r.require_debug_state(page).get("commits", 0))
        if after >= before:
            raise AssertionError(f"Lab purchase failed in journey: {before} -> {after}")
        page.reload(wait_until="domcontentloaded")
        page.locator("#game-canvas").wait_for(state="visible", timeout=r.timeout_ms)
        r.wait_raf(page, frames=3)
        reloaded = int(r.require_debug_state(page).get("commits", -1))
        if reloaded != after:
            raise AssertionError(f"Journey persistence failed: {after} -> {reloaded}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"full journey ok, commits {before}->{after} persisted={reloaded}"
    finally:
        r.close_session(ctx, mon)


def t4_02_boss_rush_calendar(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.click_required(page, ("btn-modes",), "Modes button", text_pattern=r"modes|chế độ")
        r.click_required(page, ("mode-boss_rush",), "Boss Rush mode", text_pattern=r"boss rush|audit")
        r.click_required(page, ("btn-start-mode", "btn-play"), "Start Boss Rush", text_pattern=r"start|launch|play|bắt đầu")
        r.require_element(page, ("hud-root", "ponytail-band"), "Active HUD")
        seen_bosses: list[str] = []
        for target in ("boss_hydra", "boss_calendar", "boss_leviathan", "boss_singularity"):
            r.debug_jump(page, target)
            r.require_element(page, ("hud-boss-bar",), f"Boss bar for {target}")
            st = r.require_debug_state(page)
            bid = str(st.get("bossId") or "")
            if not bid or float(st.get("bossHp", 0)) <= 0:
                raise AssertionError(f"Invalid boss state on {target}: id={bid} hp={st.get('bossHp')}")
            seen_bosses.append(bid)
            if target == "boss_calendar":
                r.capture(page, "12_boss_calendar.png")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"bosses={seen_bosses}"
    finally:
        r.close_session(ctx, mon)


def t4_03_replay_roundtrip_tamper(r: Runner) -> str:
    ctx, page, mon = r.open_session()
    try:
        r.start_standard_run(page)
        # Authentic diagonal movement + mouse aim + fire without debug_jump mutating state.
        page.keyboard.down("d")
        page.keyboard.down("s")
        page.wait_for_timeout(190)
        page.keyboard.up("s")
        page.keyboard.up("d")
        r.aim_and_fire(page, 870, 350, ms=240)
        r.click_required(page, ("btn-pause",), "Pause button", text_pattern=r"pause|tạm dừng")
        r.require_element(page, ("screen-pause",), "Pause screen", timeout_ms=2000)
        r.click_required(page, ("btn-quit-title",), "Quit to title", text_pattern=r"title|menu|trang chủ")
        r.click_required(page, ("btn-replay",), "Replay button", text_pattern=r"replay|xem lại")
        r.click_required(page, ("replay-export-btn",), "Export replay", text_pattern=r"export|xuất")
        ta = r.require_element(page, ("replay-textarea",), "Replay textarea")
        clean_json = ta.input_value().strip()
        if not clean_json:
            raise AssertionError("Empty exported replay")
        r.click_required(page, ("replay-verify-btn",), "Verify clean replay", text_pattern=r"verify|kiểm")
        status_clean = r.require_element(page, ("replay-status",), "Replay status").inner_text().upper().strip()
        if not re.match(r"^VALID\b", status_clean) or status_clean.startswith("INVALID"):
            raise AssertionError(f"Clean replay failed verify: {status_clean}")

        # Tamper JSON hash / score / seed
        data = json.loads(clean_json)
        for key in ("hash", "finalHash", "checksum", "expectedHash"):
            if key in data and isinstance(data[key], str):
                data[key] = "deadbeef" if data[key] != "deadbeef" else "cafebabe"
                break
        else:
            data["seed"] = int(data.get("seed", 0)) + 1337
        ta.fill(json.dumps(data))
        r.click_required(page, ("replay-import-btn",), "Import tampered replay", text_pattern=r"import|nhập")
        r.click_required(page, ("replay-verify-btn",), "Verify tampered replay", text_pattern=r"verify|kiểm")
        status_bad = r.require_element(page, ("replay-status",), "Replay status").inner_text().upper()
        if "INVALID" not in status_bad and "FAIL" not in status_bad and "MISMATCH" not in status_bad and "ERROR" not in status_bad:
            raise AssertionError(f"Tampered replay was not rejected: {status_bad}")

        # Re-import clean JSON
        ta.fill(clean_json)
        r.click_required(page, ("replay-import-btn",), "Re-import clean replay", text_pattern=r"import|nhập")
        r.click_required(page, ("replay-verify-btn",), "Verify restored replay", text_pattern=r"verify|kiểm")
        status_ok2 = r.require_element(page, ("replay-status",), "Replay status").inner_text().upper().strip()
        if not re.match(r"^VALID\b", status_ok2) or status_ok2.startswith("INVALID"):
            raise AssertionError(f"Restored clean replay failed verify: {status_ok2}")
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return "export->verify(VALID)->tamper(REJECT)->restore(VALID)"
    finally:
        r.close_session(ctx, mon)


def t4_04_mobile_portrait_session(r: Runner) -> str:
    ctx, page, mon = r.open_session(viewport=MOBILE_VIEWPORT, has_touch=True, is_mobile=True)
    try:
        r.assert_no_overflow(page, "mobile_boot")
        r.start_standard_run(page)
        r.assert_no_overflow(page, "mobile_run")
        r.require_element(page, ("touch-controls",), "Touch controls")
        for tid in ("touch-swap", "touch-dash", "touch-alt"):
            el = r.find_first(page, (tid,), timeout_ms=800)
            if el is not None:
                el.tap()
                page.wait_for_timeout(120)
        r.click_required(page, ("btn-pause",), "HUD Pause button", text_pattern=r"pause|tạm dừng")
        r.require_element(page, ("screen-pause",), "Pause screen on mobile")
        r.click_required(page, ("btn-resume",), "Resume button", text_pattern=r"resume|tiếp tục")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"mobile touch session resumed ticks {t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


def t4_05_fallback_full_journey(r: Runner) -> str:
    ctx, page, mon = r.open_session(
        backend="fallback",
        force_webgl_null=r.forced_webgl_null,
    )
    try:
        backend = r.assert_valid_backend(page, "canvas2d")
        r.start_standard_run(page)
        r.hold_key(page, "d", 250)
        r.aim_and_fire(page, 880, 360, ms=220)
        r.trigger_swap(page)
        r.debug_jump(page, "boss_hydra")
        r.require_element(page, ("hud-boss-bar",), "Boss bar in Canvas2D fallback")
        page.keyboard.press("Escape")
        r.require_element(page, ("screen-pause",), "Pause screen in fallback")
        r.click_required(page, ("btn-resume",), "Resume in fallback", text_pattern=r"resume|tiếp tục")
        t0, t1 = r.wait_ticks(page, min_delta=2)
        v = mon.violations()
        if v:
            raise AssertionError("; ".join(v))
        return f"backend={backend} boss+pause+resume ticks={t0}->{t1}"
    finally:
        r.close_session(ctx, mon)


# ---------------------------------------------------------------------------
# Test Registry (51 Cases: 22 T1 + 16 T2 + 8 T3 + 5 T4)
# ---------------------------------------------------------------------------

TESTS: list[TestCase] = [
    # Tier 1 (22)
    TestCase("T1-01", "T1", "Title & Live AI Attract Mode", "swiftshader", True, t1_01_title_attract),
    TestCase("T1-02", "T1", "Start Standard Run & Canvas Render", "swiftshader", True, t1_02_start_standard),
    TestCase("T1-03", "T1", "Move, Aim & Fire (Ponytail One-Liner)", "swiftshader", True, t1_03_move_aim_fire_ponytail),
    TestCase("T1-04", "T1", "Tag-Swap Ponytail <-> Caveman", "swiftshader", True, t1_04_tag_swap),
    TestCase("T1-05", "T1", "Dash & Alt-Skill Execution", "swiftshader", False, t1_05_dash_and_alt_skill),
    TestCase("T1-06", "T1", "Duo Ultimate (SHIP IT! / ZERO-BLOAT)", "swiftshader", False, t1_06_duo_ultimate),
    TestCase("T1-07", "T1", "Prod Core Defense, Turret Sockets & Cavecrew", "swiftshader", False, t1_07_core_and_cavecrew),
    TestCase("T1-08", "T1", "Wave Clear & 3-Card Upgrade Draft", "swiftshader", False, t1_08_wave_clear_and_draft),
    TestCase("T1-09", "T1", "6-Rung Ladder Progression Display", "swiftshader", False, t1_09_ladder_progression),
    TestCase("T1-10", "T1", "Voice Mode Toggle (4 Modes)", "swiftshader", False, t1_10_voice_modes),
    TestCase("T1-11", "T1", "Language Switch (EN <-> VI)", "swiftshader", False, t1_11_language_vi),
    TestCase("T1-12", "T1", "Game Modes, Daily Seed & Custom Seed", "swiftshader", False, t1_12_modes_and_seeds),
    TestCase("T1-13", "T1", "Pause & Resume", "swiftshader", True, t1_13_pause_resume),
    TestCase("T1-14", "T1", "Audio Unlock & Mute Toggle", "swiftshader", False, t1_14_audio_unlock_mute),
    TestCase("T1-15", "T1", "Refactor Lab Purchase & Persistence", "swiftshader", False, t1_15_refactor_lab_persist),
    TestCase("T1-16", "T1", "Achievements Panel (15 Lore Achievements)", "swiftshader", False, t1_16_achievements_panel),
    TestCase("T1-17", "T1", "Local Top-10 Leaderboard", "swiftshader", False, t1_17_leaderboard_panel),
    TestCase("T1-18", "T1", "Replay Export / Import / Verify", "swiftshader", False, t1_18_replay_export_verify),
    TestCase("T1-19", "T1", "Accessibility Toggles & Audio Sliders", "swiftshader", False, t1_19_accessibility_toggles),
    TestCase("T1-20", "T1", "Mobile Portrait Viewport & Touch Controls", "swiftshader", False, t1_20_mobile_touch_controls),
    TestCase("T1-21", "T1", "Unlockable MEGACAVE Form / Mode", "swiftshader", False, t1_21_megacave_unlock),
    TestCase("T1-22", "T1", "Multi-Phase Boss Encounter & Fake Victory Glitch", "swiftshader", False, t1_22_boss_and_fake_victory),
    # Tier 2 (16)
    TestCase("T2-01", "T2", "Empty localStorage Fresh Boot", "swiftshader", False, t2_01_empty_localstorage),
    TestCase("T2-02", "T2", "Corrupt / Truncated localStorage Recovery", "swiftshader", False, t2_02_corrupt_localstorage_recovery),
    TestCase("T2-03", "T2", "Rapid Tag-Swap & Dash Spam", "swiftshader", False, t2_03_rapid_swap_dash_spam),
    TestCase("T2-04", "T2", "Invalid / Empty / Extreme Custom Seed", "swiftshader", False, t2_04_invalid_custom_seeds),
    TestCase("T2-05", "T2", "Malformed / Tampered / Oversized Replay JSON", "swiftshader", False, t2_05_bad_replay_json_rejection),
    TestCase("T2-06", "T2", "Edge-of-Arena Movement Clamping", "swiftshader", False, t2_06_arena_edge_clamping),
    TestCase("T2-07", "T2", "Narrow Mobile 390x844 Zero Overflow", "swiftshader", False, t2_07_mobile_zero_overflow_all_screens),
    TestCase("T2-08", "T2", "Wide Desktop 1920x1080 Fill", "swiftshader", False, t2_08_wide_desktop_1920x1080),
    TestCase("T2-09", "T2", "Rapid Pause / Resume Toggle Spam", "swiftshader", False, t2_09_rapid_pause_resume_spam),
    TestCase("T2-10", "T2", "Muted Web Audio Gain = 0 Verification", "swiftshader", False, t2_10_muted_audio_gain_zero),
    TestCase("T2-11", "T2", "Reduced FX & Colorblind Toggle Stability", "swiftshader", False, t2_11_a11y_toggle_cycle_stability),
    TestCase("T2-12", "T2", "Mid-Game Viewport Resize", "swiftshader", False, t2_12_mid_game_resize),
    TestCase("T2-13", "T2", "XSS / Special Chars in Custom Seed", "swiftshader", False, t2_13_xss_custom_seed),
    TestCase("T2-14", "T2", "Zero-Commit Refactor Lab Purchase Blocked", "swiftshader", False, t2_14_zero_commit_lab_blocked),
    TestCase("T2-15", "T2", "Draft Key Bounds (9/0 ignored, 1 picks)", "swiftshader", False, t2_15_draft_key_bounds),
    TestCase("T2-16", "T2", "Debug Hook Absent Without ?debug=1", "swiftshader", False, t2_16_no_debug_hook_in_prod_url),
    # Tier 3 (8)
    TestCase("T3-01", "T3", "EN/VI x All 4 Voice Modes Matrix", "swiftshader", False, t3_01_lang_x_voice_matrix),
    TestCase("T3-02", "T3", "Tag-Swap + LINTED->SHATTER Combo", "swiftshader", False, t3_02_swap_plus_linted_shatter),
    TestCase("T3-03", "T3", "Reduced FX + Boss Encounter", "swiftshader", False, t3_03_reduced_fx_plus_boss),
    TestCase("T3-04", "T3", "--disable-webgl Canvas2D Fallback + Active Play", "fallback", False, t3_04_fallback_canvas2d_active_play),
    TestCase("T3-05", "T3", "Auto-Fire + Slow-Mo + Mobile Touch", "swiftshader", False, t3_05_autofire_slowmo_mobile),
    TestCase("T3-06", "T3", "Persisted Lab Upgrade + Daily Seed Run", "swiftshader", False, t3_06_lab_persist_plus_daily_seed),
    TestCase("T3-07", "T3", "Mute -> Gameplay -> Unmute Audio Spy Cycle", "swiftshader", False, t3_07_mute_play_unmute_cycle),
    TestCase("T3-08", "T3", "Colorblind High-Contrast + Combat + Draft", "swiftshader", False, t3_08_colorblind_combat_draft),
    # Tier 4 (5)
    TestCase("T4-01", "T4", "Full Standard Player Journey", "swiftshader", False, t4_01_full_standard_journey),
    TestCase("T4-02", "T4", "Boss Rush (The Audit) + 335-Line Calendar", "swiftshader", False, t4_02_boss_rush_calendar),
    TestCase("T4-03", "T4", "Replay Round-Trip & Tamper Integrity", "swiftshader", False, t4_03_replay_roundtrip_tamper),
    TestCase("T4-04", "T4", "Mobile Portrait Play Session", "swiftshader", False, t4_04_mobile_portrait_session),
    TestCase("T4-05", "T4", "Full Canvas2D Fallback Journey", "fallback", False, t4_05_fallback_full_journey),
]


# ---------------------------------------------------------------------------
# CLI & Execution Orchestrator
# ---------------------------------------------------------------------------

def should_run(tc: TestCase, mode: str, selected: set[str] | None) -> tuple[bool, str]:
    if selected is not None and tc.id not in selected:
        return (False, "filtered by --test")
    if mode == "smoke" and not tc.smoke:
        return (False, "excluded by --mode smoke")
    if mode == "swiftshader" and tc.backend != "swiftshader":
        return (False, "excluded by --mode swiftshader")
    if mode == "fallback" and tc.backend != "fallback":
        return (False, "excluded by --mode fallback")
    return (True, "")


def probe_fallback_webgl(browser: Browser) -> dict[str, Any]:
    ctx = browser.new_context(viewport={"width": 320, "height": 240})
    try:
        page = ctx.new_page()
        page.goto("about:blank")
        return page.evaluate(
            """() => {
                const c1 = document.createElement('canvas');
                const c2 = document.createElement('canvas');
                return {
                    webgl2: Boolean(c1.getContext('webgl2')),
                    webgl1: Boolean(c2.getContext('webgl')),
                };
            }"""
        )
    finally:
        ctx.close()


def build_report(r: Runner) -> dict[str, Any]:
    by_tier: dict[str, dict[str, int]] = {}
    passed = failed = skipped = 0
    for rec in r.records:
        bucket = by_tier.setdefault(rec.tier, {"PASS": 0, "FAIL": 0, "SKIP": 0})
        bucket[rec.status] = bucket.get(rec.status, 0) + 1
        if rec.status == "PASS":
            passed += 1
        elif rec.status == "FAIL":
            failed += 1
        else:
            skipped += 1

    all_console_errors = [e for m in r.monitors for e in m.console_errors]
    all_page_errors = [e for m in r.monitors for e in m.page_errors]
    all_failed_requests = [e for m in r.monitors for e in m.failed_requests]
    all_external_requests = [e for m in r.monitors for e in m.external_requests]

    max_osc = max((s.get("oscillatorsCreated", 0) for s in r.audio_snapshots), default=0)
    max_ctx = max((s.get("contextsCreated", 0) for s in r.audio_snapshots), default=0)
    max_gains = max((s.get("gainsCreated", 0) for s in r.audio_snapshots), default=0)
    max_buf = max((s.get("buffersCreated", 0) for s in r.audio_snapshots), default=0)

    return {
        "timestamp_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "mode": r.mode,
        "dist_dir": str(r.dist_dir.resolve()),
        "out_dir": str(r.out_dir.resolve()),
        "fallback_probe": r.fallback_probe,
        "forced_webgl_null": r.forced_webgl_null,
        "summary": {
            "total": len(r.records),
            "passed": passed,
            "failed": failed,
            "skipped": skipped,
            "by_tier": dict(sorted(by_tier.items())),
            "console_errors": len(all_console_errors),
            "page_errors": len(all_page_errors),
            "failed_requests": len(all_failed_requests),
            "external_requests": len(all_external_requests),
        },
        "errors": {
            "console_errors": all_console_errors,
            "page_errors": all_page_errors,
            "failed_requests": all_failed_requests,
            "external_requests": all_external_requests,
        },
        "audio_spy": {
            "sessions_sampled": len(r.audio_snapshots),
            "max_contexts_created": max_ctx,
            "max_oscillators_created": max_osc,
            "max_buffers_created": max_buf,
            "max_gains_created": max_gains,
        },
        "screenshots": r.screenshots,
        "canonical_screenshots_missing": [
            name for name in CANONICAL_SCREENSHOTS if name not in r.screenshots
        ],
        "tests": [dataclasses.asdict(rec) for rec in r.records],
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    default_out = str(Path(__file__).resolve().parent / "artifacts")
    parser = argparse.ArgumentParser(
        description="SHIP OR ROT E2E suite (Playwright + Pillow, Tiers 1-4).",
    )
    parser.add_argument(
        "--dist",
        default="dist",
        help="Path to built Vite dist/ directory containing index.html (default: dist).",
    )
    parser.add_argument(
        "--mode",
        choices=("all", "swiftshader", "fallback", "smoke"),
        default="all",
        help="Execution mode (default: all).",
    )
    parser.add_argument(
        "--out",
        default=default_out,
        help=f"Output directory for screenshots and results.json (default: {default_out}).",
    )
    parser.add_argument(
        "--test",
        default=None,
        help="Comma-separated test IDs to run (e.g. T1-01,T1-04,T4-01).",
    )
    parser.add_argument(
        "--timeout-ms",
        type=int,
        default=8000,
        help="Default Playwright locator timeout in ms (default: 8000).",
    )
    parser.add_argument(
        "--headed",
        action="store_true",
        help="Launch Chromium headed (for local debugging).",
    )
    parser.add_argument(
        "--fail-fast",
        action="store_true",
        help="Stop immediately on the first failing test.",
    )
    parser.add_argument(
        "--list-tests",
        action="store_true",
        help="Print all registered tests and exit 0 without launching a browser.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if args.list_tests:
        counts: dict[str, int] = {}
        for tc in TESTS:
            counts[tc.tier] = counts.get(tc.tier, 0) + 1
            print(f"{tc.id}\t{tc.tier}\t{tc.backend}\t{'smoke' if tc.smoke else '-'}\t{tc.name}")
        print(f"TOTAL={len(TESTS)} " + " ".join(f"{k}={v}" for k, v in sorted(counts.items())))
        return 0

    dist_dir = Path(args.dist).resolve()
    if not dist_dir.is_dir() or not (dist_dir / "index.html").is_file():
        sys.stderr.write(f"ERROR: --dist directory must exist and contain index.html: {dist_dir}\n")
        return 2

    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    selected = (
        {item.strip().upper() for item in args.test.split(",") if item.strip()}
        if args.test
        else None
    )

    runner = Runner(
        dist_dir=dist_dir,
        out_dir=out_dir,
        mode=args.mode,
        timeout_ms=args.timeout_ms,
        headed=args.headed,
        selected_ids=selected,
    )

    # Ensure pre-installed browsers path is visible
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/ms-playwright")

    runner.server.start()
    print(f"[E2E] Serving {dist_dir} at {runner.server.base_url} (mode={args.mode})")

    need_swift = any(
        should_run(tc, args.mode, selected)[0] and tc.backend == "swiftshader"
        for tc in TESTS
    )
    need_fallback = any(
        should_run(tc, args.mode, selected)[0] and tc.backend == "fallback"
        for tc in TESTS
    )

    try:
        with sync_playwright() as pw:
            if need_swift:
                runner._swift_browser = pw.chromium.launch(
                    headless=not args.headed,
                    args=SWIFTSHADER_ARGS,
                )
            if need_fallback:
                runner._fallback_browser = pw.chromium.launch(
                    headless=not args.headed,
                    args=FALLBACK_ARGS,
                )
                probe = probe_fallback_webgl(runner._fallback_browser)
                runner.fallback_probe = probe
                if probe.get("webgl2") or probe.get("webgl1"):
                    # Some Chromium builds still expose SwiftShader even with --disable-webgl;
                    # enforce null getContext() so Canvas2D fallback is genuinely exercised.
                    runner.forced_webgl_null = True
                    print(f"[E2E] Fallback note: Chromium reported {probe}; enabling getContext null guard.")

            for tc in TESTS:
                run_flag, skip_reason = should_run(tc, args.mode, selected)
                if not run_flag:
                    runner.records.append(
                        TestRecord(tc.id, tc.tier, tc.name, "SKIP", 0, details=skip_reason)
                    )
                    continue
                t0 = time.monotonic()
                try:
                    details = tc.fn(runner)
                    ms = int((time.monotonic() - t0) * 1000)
                    runner.records.append(
                        TestRecord(tc.id, tc.tier, tc.name, "PASS", ms, details=details)
                    )
                    print(f"  PASS {tc.id} ({ms}ms) {tc.name} — {details}")
                except TestSkip as exc:
                    ms = int((time.monotonic() - t0) * 1000)
                    runner.records.append(
                        TestRecord(tc.id, tc.tier, tc.name, "SKIP", ms, details=str(exc))
                    )
                    print(f"  SKIP {tc.id} ({ms}ms) {tc.name} — {exc}")
                except Exception as exc:  # noqa: BLE001
                    ms = int((time.monotonic() - t0) * 1000)
                    msg = f"{type(exc).__name__}: {exc}"
                    runner.records.append(
                        TestRecord(tc.id, tc.tier, tc.name, "FAIL", ms, error=msg)
                    )
                    print(f"  FAIL {tc.id} ({ms}ms) {tc.name} — {msg}")
                    if args.fail_fast:
                        break
    except PlaywrightError as exc:
        sys.stderr.write(f"ERROR: Playwright runtime failure: {exc}\n")
        return 2
    finally:
        for b in (runner._swift_browser, runner._fallback_browser):
            if b is not None:
                try:
                    b.close()
                except PlaywrightError:
                    pass
        runner.server.stop()
        if runner.tmp_dir.exists():
            shutil.rmtree(runner.tmp_dir, ignore_errors=True)

    report = build_report(runner)
    report_path = out_dir / "results.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    s = report["summary"]
    print(
        f"[E2E] Summary: PASS={s['passed']} FAIL={s['failed']} SKIP={s['skipped']} "
        f"| console_err={s['console_errors']} page_err={s['page_errors']} "
        f"req_err={s['failed_requests']} ext_req={s['external_requests']}"
    )
    print(f"[E2E] Report written to {report_path}")

    zero_tol_fail = (
        s["console_errors"] > 0
        or s["page_errors"] > 0
        or s["failed_requests"] > 0
        or s["external_requests"] > 0
    )
    return 1 if (s["failed"] > 0 or zero_tol_fail) else 0


if __name__ == "__main__":
    raise SystemExit(main())
