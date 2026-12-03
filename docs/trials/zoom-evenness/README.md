# Zoom evenness test (3 Dec 2026)

Why: the preview's zoom of an added clip shook (Frame Me, `VID20261028143211` 0:10-0:17) while the page itself was smooth
(`&debug=1` recording: 60 refreshes a second, 0 slow, 0 clip pictures dropped). The cause was how a browser moves a `<video>`
by CSS, not time. Fix: `src/components/BgMove.tsx` draws it on a canvas. Row in `docs/bugs.md`; rule in `npm run check`.

How to measure again (needs Chrome and Python with Pillow; nothing to install in the project):
1. Put any short mp4 next to `snap2.html` as `clip.mp4` and serve the folder (`python -m http.server 8765`).
2. For each mode (`plain`, `wc`, `3d`, `self`, `canvas`) and k = 0..11 take a screenshot at scale s = 1.2 + k * 0.0002:
   `chrome --headless=new --window-size=405,720 --virtual-time-budget=3000 --screenshot=out.png "http://127.0.0.1:8765/snap2.html?s=<s>&m=<mode>"`
3. Mean absolute difference between neighbouring screenshots (grey): even motion = the same number every step.
   Result 3 Dec: CSS modes 0.73 0.74 **4.68** 0.73 ... (max / median 6.4); canvas 0.31 every step (1.0).
   Repeating a screenshot at the same scale must give 0.0 (else the test is noisy).
