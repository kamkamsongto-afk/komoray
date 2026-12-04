"""The final video's side of `npm run check`: runs modal_app/render.py's own functions on the cases from run.mjs
(JSON on stdin) and prints what they give (JSON on stdout). Nothing is sent anywhere and no video is made."""
import json
import math
import re
import sys
import types
from pathlib import Path

try:
    import modal  # noqa: F401
except ImportError:  # only the app's decorators need it, and none of the functions checked here use them
    from unittest.mock import MagicMock

    sys.modules["modal"] = MagicMock()

source = Path(__file__).resolve().parents[2] / "modal_app" / "render.py"
r = types.ModuleType("render")
r.__file__ = str(source)
exec(compile(source.read_text(encoding="utf-8"), str(source), "exec"), r.__dict__)

FUNCS = {"min": min, "max": max, "sin": math.sin, "cos": math.cos, "pow": pow, "PI": math.pi, "abs": abs,
         "clip": lambda v, a, b: min(b, max(a, v)), "lt": lambda a, b: 1 if a < b else 0, "gte": lambda a, b: 1 if a >= b else 0,
         "mod": math.fmod, "ceil": math.ceil}


def ffmpeg_value(expr: str, **names) -> float:
    """An FFmpeg expression worked out here. `if(a,b,c)` and `in` are not Python names, so they are renamed."""
    code = re.sub(r"\bif\(", "iff(", expr).replace("in-1", "IN-1")
    return eval(code, {"__builtins__": {}}, {**FUNCS, "iff": lambda c, a, b: a if c else b, **names})


def constants(_):
    return {
        "FPS": r.FPS,
        "formats": {k: list(v) for k, v in r.FORMATS.items()},
        "fonts": sorted(r.FONTS),
        "bannerTop": r.BANNER_TOP,
        "bannerAnims": sorted(r.BANNER_ANIMS),
        "bannerFit": r.BANNER_FIT,
        "frameFade": r.FRAME_FADE,
        "frameRatio": r.FRAME_RATIO,
        "layoutSlide": r.LAYOUT_SLIDE,
        "layoutFlash": r.LAYOUT_FLASH,
        "layoutJoin": r.LAYOUT_JOIN,
        "layoutFill": r.LAYOUT_FILL,
        "layoutFileSize": [r.LAYOUT_FILE_SIZE["least"], r.LAYOUT_FILE_SIZE["slider"], r.LAYOUT_FILE_SIZE["max"]],
        "partHold": r.PART_HOLD,
        "partGlide": r.PART_GLIDE,
        "pop": [list(k) for k in r.POP],
        "bounce": [list(k) for k in r.BOUNCE],
        "bounceGap": r.BOUNCE_WORD_GAP,
        "behindBar": r.BEHIND_BAR,
        "slide": r.SLIDE,
        "insertFitLeast": r.INSERT_FIT_LEAST,
        "barLead": r.BAR_LEAD,
        "unrollText": r.UNROLL_TEXT,
        "logo": [r.LOGO_MOTION[k] for k in ("show", "zoom_from", "flash", "glow")],
    }


def segments(cases):
    return [r.frame_segments(r.keep_segments(c["duration"], c["cuts"])) for c in cases]


def subtitles(cases):
    out = []
    for c in cases:
        style = {**r.DEFAULT_STYLE, "look": c["look"], "motion": "none", "size": c["size"], "letterSpacing": c["spacing"], "format": "9:16", "splits": c["splits"]}
        ass = r.build_subtitles(c["words"], r.keep_segments(c["duration"], c["cuts"]), style, [])
        lines = []
        for row in ass.splitlines():
            if not row.startswith("Dialogue:"):
                continue
            fields = row.split(",", 9)
            if fields[3] == "Banner" or "\\p1" in fields[9]:
                continue
            text = re.sub(r"\{[^}]*\}", "", fields[9]).replace(r.SPACING_CARRIER, "").replace("\\N", " ").replace("\\h", " ")
            h = lambda t: sum(float(x) * m for x, m in zip(t.split(":"), (3600, 60, 1)))
            start, end = h(fields[1]), h(fields[2])
            # A look that lights one word at a time writes several events per line, end to end with the same words, the
            # coloured word further along each time (two lines in a row can also have the same words).
            lit = None
            if c["look"] == "highlight":
                before = fields[9].split("{\\1c", 1)[0]
                lit = len(re.sub(r"\{[^}]*\}", "", before).replace(r.SPACING_CARRIER, ""))
            last = lines[-1] if lines else None
            if last and lit is not None and last["text"] == text and abs(last["to"] - start) < 0.02 and lit > last["lit"]:
                last["to"], last["lit"] = end, lit
            else:
                lines.append({"from": start, "to": end, "text": text, **({"lit": lit} if lit is not None else {})})
        out.append(lines)
    return out


def plan(cases):
    """The preview's own lines (linePlan) drawn by build_subtitles: the lines it writes, and any it lets libass wrap."""
    r.text_width = lambda *a, **k: 100.0  # only boxes and Bounce places need it (and uharfbuzz)
    out = []
    for c in cases:
        style = {**r.DEFAULT_STYLE, "look": c["look"], "motion": c["motion"], "size": c["size"], "letterSpacing": c["spacing"], "format": "9:16", "splits": c["splits"]}
        # serverCuts: the cuts the website hands render.py, from the hand cuts as it saved them
        ass = r.build_subtitles(c["words"], r.keep_segments(c["duration"], c.get("serverCuts", c["cuts"])), style, [], c["plan"])
        rows = [e.split(",", 9) for e in ass.splitlines() if e.startswith("Dialogue:")]
        rows = [f for f in rows if f[3] == "Default" and "\\p1" not in f[9]]
        may = [f[9][:90] for f in rows if not any("\\q2" in block for block in re.findall(r"\{[^}]*\}", f[9]))]
        lines = None
        if c["motion"] == "none":
            h = lambda t: sum(float(x) * m for x, m in zip(t.split(":"), (3600, 60, 1)))
            lines = [{"from": h(f[1]), "to": h(f[2]), "text": re.sub(r"\{[^}]*\}", "", f[9]).replace(r.SPACING_CARRIER, "").replace("\\N", " ").replace("\\h", " ")} for f in rows]
        out.append({"lines": lines, "mayWrap": may})
    return out


def zoom(cases):
    """The zoom at every frame, picked per shot as ffmpeg_command does."""
    out = []
    for c in cases:
        pieces = [tuple(s) for s in c["segments"]]
        style = c["style"]
        mode, amount, period = style["zoom"], style["zoomAmount"], style["zoomPeriod"]
        off = r.no_zoom_frames(pieces, c["noZoom"]) if mode != "off" else []
        runs = r.zoom_part_frames(pieces, c["parts"])
        ramps = r.zoom_ramps(pieces, period)
        track = {}
        for i, out_frame, trim, frames, level, run in r.zoom_shots(pieces, off, mode, amount, runs):
            if run and run[2] != "cuts":
                expr = r.part_zoom_expr(out_frame, run, run[5] or amount)
            elif not run and mode in ("smooth", "in", "out"):
                expr = r.smooth_zoom_expr(out_frame, frames, off, amount, period, mode, ramps[i])
            else:
                expr = None
            for k in range(frames):
                track[out_frame + k] = level if expr is None else ffmpeg_value(expr, IN=k + 1)
        out.append([track[f] for f in sorted(track)])
    return out


def background(cases):
    """The window a moving background is looked through: how much it is blown up, and its corner as a share."""
    out = []
    for c in cases:
        W, H = 1080, 1920
        text = r.bg_motion_filter(c["motion"], c["amount"], c["speed"], c["end"] - c["start"], (W, H))
        if not text:
            out.append([{"s": 1, "x": 0, "y": 0} for _ in c["frames"]])
            continue
        part = dict(re.findall(r"(x0|y0|x1)='([^']*)'", text))
        if "pad=iw+4" in text:  # smaller than its space: drawn on a canvas 2 px bigger (corners moved by that border)
            rows = []
            for f in c["frames"]:
                x0, x1, y0 = (ffmpeg_value(part[k], IN=f + 1) for k in ("x0", "x1", "y0"))
                s = (W + 4) / (x1 - x0)
                rows.append({"s": s, "x": (x0 - 2 + 2 / s) / W, "y": (y0 - 2 + 2 / s) / H})
            out.append(rows)
            continue
        rows = []
        for f in c["frames"]:
            x0, x1, y0 = (ffmpeg_value(part[k], IN=f + 1) for k in ("x0", "x1", "y0"))
            rows.append({"s": W / (x1 - x0), "x": x0 / W, "y": y0 / H})
        out.append(rows)
    return out


def layouts(cases):
    out = []
    for c in cases:
        size = tuple(c["size"])
        rows = []
        for l in c["layouts"]:
            boxes = r.layout_boxes(l, size)
            expr = r.layout_ease_expr(l, c["layouts"])
            rows.append({
                "other": list(boxes["other"]), "me": list(boxes["me"]), "picture": list(boxes["picture"]), "zoom": boxes["zoom"],
                "progress": [ffmpeg_value(expr, t=t) if l["start"] <= t < l["end"] else 0 for t in c["times"]],
            })
        out.append(rows)
    return out


def frames(cases):
    return [{"rect": list(r.frame_rect(c["frame"], tuple(c["size"]))), "points": [list(p) for p in r.frame_points(c["frame"]["shape"], float(c["frame"].get("round") or r.FRAME_ROUND))]} for c in cases]


def banners(cases):
    out = []
    for c in cases:
        b = c["banner"]
        rows = [(t, r.BANNER["size"]) for t in b["text"].split("\n") if t] + ([(b["sub"], r.BANNER["sub_size"])] if b.get("sub") else [])
        out.append({
            "fit": r.banner_fit(rows, float(b.get("lineGap") or 0), c["height"], float(b["padding"] if b.get("padding") is not None else r.BANNER["padding"])),
            "poses": [list(r.banner_pose(b, t)) for t in c["times"]],
        })
    return out


def behind(cases):
    return [[r.behind_motion(c["text"], t, c["width"], c["height"]) for t in c["times"]] for c in cases]


def front(cases):
    """The rows build_behind draws in front of the speaker on each frame: how solid, the outline's width, where."""
    out = []
    # A stand-in for measuring a row (the check's machine has no font files): half the size a letter.
    real_width, r.text_width = r.text_width, lambda text, style, size, *a, **k: len(text) * size * 0.5
    for c in cases:
        events = r.build_behind([c["text"]], c["shape"], front=True).splitlines()
        rows = [e.split(",", 9) for e in events if e.startswith("Dialogue:")]
        behind_rows = [e.split(",", 9) for e in r.build_behind([c["text"]], c["shape"]).splitlines() if e.startswith("Dialogue:")]
        frames = []
        for f in c["frames"]:
            at = r.ass_time(f / r.FPS)
            drawn = []
            for row in rows:
                if row[1] != at:
                    continue
                tags = row[9]
                hollow = "\\1a&HFF&" in tags
                alpha = re.search(r"\\(?:alpha|3a)&H([0-9A-F]{2})&", tags)
                edge = re.search(r"\\xbord([-0-9.]+)\\ybord([-0-9.]+)", tags)
                assert "\\shad0" in tags and "\\shad2" not in tags, "the text's shadow is drawn twice"
                assert hollow or "\\bord0" in tags, "the text's outline is drawn twice"
                drawn.append({
                    "solid": 1 - int(alpha[1], 16) / 255,
                    "line": [float(edge[1]), float(edge[2])] if edge else None,
                    "x": float(re.search(r"\\pos\(([-0-9.]+),", tags)[1]),
                    "anchor": int(re.search(r"\\an([0-9])", tags)[1]),
                    "hollow": hollow,
                })
            x = [{"x": float(re.search(r"\\pos\(([-0-9.]+),", row[9])[1]), "anchor": int(re.search(r"\\an([0-9])", row[9])[1])} for row in behind_rows if row[1] == at and "\\fn" in row[9]]
            frames.append({"x": x, "front": drawn})
        out.append(frames)
    r.text_width = real_width
    return out


def framing(cases):
    """The face to frame and where the whole picture then goes."""
    out = []
    for c in cases:
        focus = r.focus_for(c["faces"], c["start"], c["end"])
        out.append({"focus": list(focus) if focus else None, "rect": list(r.frame_piece(c["aspect"], focus, c["zoom"], tuple(c["size"])))})
    return out


def logo(cases):
    """How far in the logo is: render.py's own sum, and the expression FFmpeg is given for a part starting at `start`."""
    out = []
    for c in cases:
        expr = r.logo_phases(c["style"], c["start"], "T")[0]
        effect, speed, every = r.logo_motion(c["style"])
        out.append({"sum": [r.logo_in(c["start"] + t, effect, speed, every) for t in c["times"]],
                    "ffmpeg": [ffmpeg_value(expr, T=t) for t in c["times"]]})
    return out


def words(cases):
    """How big a popping line and a bouncing word are, ms after they start."""
    return [[r.scale_at(r.POP, ms), r.scale_at(r.BOUNCE, ms)] for ms in cases]


def layout_file(cases):
    """Where a Layout's picture lands in its part, read from the filters layout_filters writes: px from the part's corner."""
    out = []
    for c in cases:
        size, l = tuple(c["size"]), c["layout"]
        parts = []
        r.layout_filters(parts, "[b]", size, [l], [1])
        text = ";".join(parts)
        ow, oh = r.layout_boxes(l, size)["other"][2:]
        iw, ih = c["picture"]
        grow = re.search(r"scale=w='ceil\(iw\*(.+?)/2\)\*2'", text).group(1)
        factor = ffmpeg_value(grow, iw=iw, ih=ih)
        sw, sh = math.ceil(iw * factor / 2) * 2, math.ceil(ih * factor / 2) * 2
        laid = re.search(r"overlay=x='([^']+)':y='([^']+)':shortest=1", text)
        if laid:
            # fileSize: laid on a canvas of the part's colour, its corner where overlay puts it.
            out.append([ffmpeg_value(laid.group(1), overlay_w=sw, overlay_h=sh), ffmpeg_value(laid.group(2), overlay_w=sw, overlay_h=sh), sw, sh])
            continue
        found = re.search(r"crop=(\d+):(\d+):x='([^']+)':y='([^']+)'", text)
        x = ffmpeg_value(found.group(3), iw=sw, ih=sh)
        y = ffmpeg_value(found.group(4), iw=sw, ih=sh)
        out.append([-x, -y, sw, sh])
    return out


def frame_back(cases):
    """Frame Me's background with a size or place of its own: how much bigger, and its middle away from the screen's, px."""
    out = []
    for c in cases:
        f = c["frame"]
        parts = []
        r.frame_filters(parts, "[b]", tuple(c["size"]), [f], [{"mask": 1, "border": None, "file": 2}], None)
        text = ";".join(parts)
        moved = re.search(r"overlay=x=\(main_w-overlay_w\)/2\+(-?[\d.]+):y=\(main_h-overlay_h\)/2\+(-?[\d.]+)", text)
        if not moved:
            out.append({"moved": False})
            continue
        grow = float(re.search(r"scale=iw\*([\d.]+):ih\*", text).group(1))
        out.append({"moved": True, "grow": grow, "dx": float(moved.group(1)), "dy": float(moved.group(2))})
    return out


def bounce(cases):
    """The Bounce look at moments well away from any edge: how many times each word is drawn, and which is coloured."""
    h = lambda t: sum(float(x) * m for x, m in zip(t.split(":"), (3600, 60, 1)))
    out = []
    for c in cases:
        line = [{"start": w} for w in c["starts"]]
        names = [f"w{k}" for k in range(len(line))]
        events = r.bounce_events(line, c["start"], c["end"], names, [(0.0, 0.0)] * len(line), "", 0, "&H0000FF&")
        rows = []
        for row in events:
            f = row.split(",", 9)
            tags, word = f[9][1:].split("}", 1)
            rows.append((h(f[1]), h(f[2]), word, "&H0000FF&" in tags))
        seen = []
        for frame in c["frames"]:
            t = frame / r.FPS
            live = [e for e in rows if e[0] <= t < e[1]]
            seen.append({"drawn": [sum(1 for e in live if e[2] == n) for n in names], "lit": sorted(int(e[2][1:]) for e in live if e[3])})
        out.append(seen)
    return out


def wraps(cases):
    """Banner rows and the channel name: lines libass could still break onto two by itself (the preview never does)."""
    r.text_width = lambda *a, **k: 100.0  # only the box's width needs it (and uharfbuzz)
    long = "a long row with spaces that is wider than the screen allows"
    out = []
    for c in cases:
        if c.get("logo"):
            kind = "Logo"
            style = {**r.DEFAULT_STYLE, "format": "9:16", "logo": long, "logoEffect": c["logo"], "logoEvery": 5}
            events = r.build_subtitles([], [(0.0, 20.0)], style, []).splitlines()
        else:
            kind = "Banner"
            events = r.banner_events([{"text": long + "\nsecond row", "start": 0, "end": 3, "anim": c["anim"], "place": "top", "scale": 3}])
        lines = [e for e in events if e.startswith("Dialogue:") and e.split(",", 9)[3] == kind and "\\p1" not in e]
        # inside the line's own first {...}: anywhere else the tag would be drawn as letters, or not count
        kept = [e.split(",", 9)[9] for e in lines]
        out.append({"drawn": bool(lines), "mayWrap": [t[:90] for t in kept if not (t.startswith("{") and "\\q2" in t[: t.find("}")])]})
    return out


def heights(cases):
    """How far each kind of lettering is moved so it sits where the browser draws it, with stand-in font numbers
    (the check's machine has no font files), and the Box look's drawn box."""
    numbers = lambda path: (0.935, 0.265, 0.935, 0.265) if "Fira" in str(path) else (1.1, 0.395, 1.18, 0.4)
    real_box = r.rounded_box
    r.text_width = lambda *a, **k: 100.0

    def drawn(c, on):
        r.font_heights = numbers if on else (lambda path: None)
        boxes = []
        r.rounded_box = lambda w, h, radius: boxes.append(h) or real_box(w, h, radius)
        style = {**r.DEFAULT_STYLE, "format": "9:16", "size": c["size"], "look": c.get("look", "clean"), "motion": c.get("motion", "none"), "position": 0.3, "logo": c.get("logo", ""), "logoAt": c.get("logoAt", "top-left")}
        if c["kind"] == "banner":
            events = r.banner_events([{"text": c["text"], "start": 0, "end": 3, "place": "middle", "scale": 2, "noBox": True}], style=style)
        elif c["kind"] == "behind":
            events = r.build_behind([{"text": c["text"], "start": 0, "end": 0.2, "size": c["size"], "y": 0.4, "fx": "fade", "fadeIn": False, "font": "kanit"}]).splitlines()
        else:
            words = [{"text": t, "start": 0.2 * k, "end": 0.2 * k + 0.18} for k, t in enumerate(c["text"].split())]
            plan = [{"from": 0, "n": len(words), **({"row2": 1} if c.get("look") == "two" else {})}]
            events = r.build_subtitles(words, [(0.0, 5.0)], style, [], plan).splitlines()
        rows = [e.split(",", 9) for e in events if e.startswith("Dialogue:") and "\\p1" not in e]
        if c["kind"] == "logo":
            rows = [f for f in rows if f[3] == "Logo"]
        else:
            rows = [f for f in rows if f[3] != "Logo"]
        f = rows[0]
        place = re.search(r"\\(?:pos|move)\(([-0-9.]+),([-0-9.]+)", f[9])
        return {"y": float(place[2]) if place else None, "margin": int(f[7]), "box": boxes[0] if boxes else None}

    out = []
    for c in cases:
        with_it, without = drawn(c, True), drawn(c, False)
        r.rounded_box = real_box
        if c["kind"] == "logo":
            moved = (with_it["margin"] or r.LOGO["top"]) - r.LOGO["top"]
        elif with_it["y"] is None:
            moved = with_it["margin"] - without["margin"]
        else:
            moved = with_it["y"] - without["y"]
        out.append({"moved": moved, "box": with_it["box"] if c.get("look") == "box" else None})
    return out


def two_rows(cases):
    """Two lines with a Line spacing below 0: each row's own event, and whether libass is left to place it (it then
    pushes the rows apart, in the wrong order: the review of 28 Nov)."""
    out = []
    words = [{"text": f"word{k:02d}", "start": 0.2 * k, "end": 0.2 * k + 0.18} for k in range(6)]
    for c in cases:
        style = {**r.DEFAULT_STYLE, "format": "9:16", "look": "two", "motion": c["motion"], "lineSpacing": c["spacing"], "size": 100}
        rows = [e.split(",", 9) for e in r.build_subtitles(words, [(0.0, 5.0)], style, []).splitlines() if e.startswith("Dialogue:")]
        out.append({"drawn": bool(rows), "leftToLibass": [row[9][:90] for row in rows if not (row[9].startswith("{") and "\\pos(" in row[9][: row[9].find("}")])]})
    return out


def graphics(cases):
    out = []
    for c in cases:
        g, width, height = c["graphic"], c["width"], c["height"]
        outline = r.graphic_outline(g, width)
        rounds = r.graphic_rounds(g["start"], g["end"], g["timing"])
        out.append({
            "read": r.read_timing(c["saved"]),
            "fill": outline["fill"],
            "marks": outline["marks"],
            "rounds": [list(x) for x in rounds],
            "keys": [[list(k) for k in r.graphic_keys(g, a, b, width, height)] for a, b in rounds[:4]],
            "shine": [[list(s) for s in r.shine_sweeps(g, r.js_round(a * 100) / 100, r.js_round(b * 100) / 100)[:5]] for a, b in rounds[:3]],
            "band": [list(r.shine_band(-120, 260, 0.37, share)) for share, _ in r.SHINE["bands"]],
            "light": r.shine_colour(g["color"]),
        })
    return out


def lines(cases):
    """What line_events draws on each asked frame, and the shapes themselves."""
    out = []
    for c in cases:
        events = [e.split(",", 9) for e in r.graphic_events([c["line"]], c["width"], c["height"])]
        frames = []
        for f in c["frames"]:
            at = math.floor(f * 1000 / r.FPS + 1e-6) / 1000  # the frame's time as FFmpeg hands it to libass, whole ms
            on = [e for e in events if _seconds(e[1]) <= at + 1e-6 and at + 1e-6 < _seconds(e[2])]
            assert len(on) <= 1, f"two drawings of one line at {at}"
            if not on:
                frames.append(None)
                continue
            tags = on[0][9]
            alpha = re.search(r"\\alpha&H([0-9A-F]{2})&", tags)
            place = re.search(r"\\pos\(([-0-9.]+),([-0-9.]+)\)", tags)
            path = re.search(r"\\p4\}(.*)\{\\p0\}", tags)[1]
            frames.append({"alpha": int(alpha[1], 16) if alpha else 0, "left": float(place[1]), "top": float(place[2]), "corners": len(re.findall(r"-?[0-9]+ -?[0-9]+", path))})
        g = r.read_graphic(c["line"])
        out.append({"frames": frames, "shape": [r.line_outline(g, c["width"], drawn) for drawn in (0.01, 0.37, 0.8, 1)]})
    return out


def topics(cases):
    """topics_frame on each asked frame, and topics_events written without fail."""
    r.text_width = lambda *a, **k: 100.0  # only Peak's label boxes need it (and uharfbuzz)
    out = []
    for c in cases:
        g = r.read_graphic(c["graphic"])
        events = r.graphic_events([c["graphic"]], c["width"], c["height"])
        # The shapes showing on each frame in the order the subtitle file has them (libass draws one layer in that
        # order): the same colours in the same order as the preview draws them (2 Dec: a lit card went over its bar).
        secs = lambda t: (lambda h, m, s: int(h) * 3600 + int(m) * 60 + float(s))(*t.split(":"))
        shapes = []
        for e in events:
            m = re.match(r"Dialogue: (\d+),([^,]+),([^,]+),.*?\\1c&H00([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})&", e)
            if m and int(m.group(1)) == r.TOPICS_LAYER:
                shapes.append((secs(m.group(2)), secs(m.group(3)), m.group(6) + m.group(5) + m.group(4)))
        order = [[colour for a, b, colour in shapes if a <= f / r.FPS + 0.001 < b] for f in c["frames"]]
        out.append({"frames": [r.topics_frame(g, f / r.FPS, c["width"], c["height"]) if g else None for f in c["frames"]], "order": order})
    return out


def draws(cases):
    """What draw_events draws on each asked frame, and the parts themselves."""
    out = []
    for c in cases:
        events = [e.split(",", 9) for e in r.graphic_events([c["arrow"]], c["width"], c["height"])]
        frames = []
        for f in c["frames"]:
            at = math.floor(f * 1000 / r.FPS + 1e-6) / 1000
            on = sorted((e for e in events if _seconds(e[1]) <= at + 1e-6 and at + 1e-6 < _seconds(e[2])), key=lambda e: int(e[0].split()[-1]))
            drawn = []
            for e in on:
                tags = e[9]
                alpha = re.search(r"\\alpha&H([0-9A-F]{2})&", tags)
                place = re.search(r"\\pos\(([-0-9.]+),([-0-9.]+)\)", tags)
                path = re.search(r"\\p4\}(.*)\{\\p0\}", tags)[1]
                drawn.append({"over": int(e[0].split()[-1]) - r.GRAPHIC_LAYER, "alpha": int(alpha[1], 16) if alpha else 0, "left": float(place[1]), "top": float(place[2]), "corners": len(re.findall(r"-?[0-9]+ -?[0-9]+", path))})
            frames.append(drawn)
        g = r.read_graphic(c["arrow"])
        out.append({"frames": frames, "shape": [r.draw_outline(g, c["width"], d) for d in (0.1, 0.5, 0.74, 0.9, 1)]})
    return out


def _seconds(ass: str) -> float:
    h, m, s = ass.split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def speaker(cases):
    out = []
    for c in cases:
        smalls, taken = r.speaker_places(c["inserts"], c["texts"])
        on = lambda layer, t: layer["start"] <= t <= layer["end"]
        out.append([{"full": not any(on(x, t) for x in taken),
                     "small": [layer["id"] for layer, over in smalls if on(layer, t) and not any(on(x, t) for x in over)]} for t in c["times"]])
    return out


def slant(cases):
    """slant_parts on each line: where its slanted words start and end."""
    return [[[text, lean] for text, lean in r.slant_parts(c["line"], c["slant"])] for c in cases]


def joined(cases):
    """The command join_parts runs: copied, and every part given the source's colour labels. Facebook froze a video
    whose parts were labelled differently (29 Nov). No video is read or made."""
    import tempfile

    real = r.subprocess, r.source_colours, r.duration_of
    out = []
    try:
        for c in cases:
            ran = []
            r.subprocess = types.SimpleNamespace(run=lambda cmd, **k: ran.append(cmd) or types.SimpleNamespace(returncode=0, stderr=""))
            r.source_colours = lambda _, c=c: c["colours"]
            r.duration_of = lambda _: 1.0
            with tempfile.TemporaryDirectory() as tmp:
                r.join_parts([Path(tmp, "part-0.mp4")], None, Path(tmp, "final.mp4"), r.FPS, Path(tmp, "source"))
            cmd = ran[0]
            out.append({"video": cmd[cmd.index("-c") + 1], "label": cmd[cmd.index("-bsf:v") + 1] if "-bsf:v" in cmd else "none"})
    finally:
        r.subprocess, r.source_colours, r.duration_of = real
    return out


def export(cases):
    """read_export: Make video's Settings as the final video takes them."""
    return [r.read_export(c) for c in cases]


def rates(cases):
    """How an added clip is brought to 30 fps, asked in each place one is read: Cutout (both ways), Frame Me, Layout,
    Banners. A 25 fps clip behind a frame shook when its frames were only repeated (29 Nov). No video is read."""
    real = r.clip_stream
    size = (1080, 1920)
    out = []
    try:
        for c in cases:
            r.clip_stream = lambda _, c=c: c["stream"]
            item = {"start": 0, "end": 2, "path": "clip", "file": c["file"], "media": c["media"], "kind": c["media"]}
            frame = {**item, "back": "file", "zoom": 0.5, "x": 0.5, "y": 0.5, "meX": 0.5, "meY": 0.5}
            used = {}
            parts = []
            r.cutout_filters(parts, "[b]", size, {"inserts": [item, {**item, "seeThrough": True}], "texts": []}, {"inserts": [1, 2]})
            used["cutout"] = parts
            parts = []
            r.frame_filters(parts, "[b]", size, [frame], [{"mask": 1, "border": None, "file": 2}])
            used["frame"] = parts
            parts = []
            r.layout_filters(parts, "[b]", size, [{**item, "layout": "stack", "side": "top", "split": 0.5, "color": "#000000", "enter": "none"}], [1])
            used["layout"] = parts
            parts = []
            r.banner_file_filters(parts, "[b]", size, [{**item, "x": 0.5, "y": 0.5, "width": 0.5, "anim": "none"}], [1])
            used["banner"] = parts
            reads = {}
            for name, graph in used.items():
                reads[name] = sorted({f.split(",")[0].split("]")[-1] for p in graph for f in p.split(";") if f.startswith(("[1:v]f", "[2:v]f")) and ("fps=" in f)} - ({"format=gray"} if name == "frame" else set()))
            out.append(reads)
    finally:
        r.clip_stream = real
    return out


SECTIONS = {f.__name__: f for f in (export, rates, joined, graphics, lines, draws, topics, slant, speaker, heights, plan, two_rows, bounce, constants, segments, subtitles, zoom, background, layouts, frames, banners, behind, front, framing, logo, words, layout_file, frame_back, wraps)}

if __name__ == "__main__":
    asked = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    results = {}
    for name, cases in asked.items():
        try:
            results[name] = {"ok": SECTIONS[name](cases)}
        except Exception as err:  # said by name, so one broken section doesn't hide the others
            results[name] = {"error": f"{type(err).__name__}: {err}"}
    sys.stdout.buffer.write(json.dumps(results, ensure_ascii=True).encode("ascii"))
