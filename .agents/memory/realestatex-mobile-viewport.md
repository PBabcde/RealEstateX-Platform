---
name: RealEstateX mobile viewport tests
description: Diagnose Chromium mobile viewport discrepancies in RealEstateX browser checks.
---

In the Replit Chromium test environment, CDP can correctly report a 390px screen and visual viewport while `window.innerWidth` increases after rendering a page with horizontal overflow. Compare `window.innerWidth`, `documentElement.clientWidth`, `visualViewport.width`, `scrollWidth`, and overflowing element bounds before changing emulation flags. Explicitly assert the requested width and fix the overflowing layout rather than relaxing the viewport assertion.

**Why:** Adding window-size and screen metrics alone did not resolve the mismatch; an existing Sales Engine grid expanded beyond the 390px layout viewport.

**How to apply:** For RealEstateX mobile browser tests, assert the actual layout viewport both before and after rendering, and use overflowing element bounds to distinguish a harness issue from a responsive-layout issue.
