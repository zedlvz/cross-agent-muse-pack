# 跨平台桥接：封装上游 detect.py / report.py，避免 shell 重定向和 /tmp 写死
# 用法:
#   node scripts/py-run.mjs scripts/bridge.py detect <文件> [--workdir .less-ai-tone] [--max-hits 5]
#   node scripts/py-run.mjs scripts/bridge.py candidates <文件或目录> [--workdir .less-ai-tone] [--max-hits 5]
#   node scripts/py-run.mjs scripts/bridge.py before <文件> [--out before.json] [--workdir .less-ai-tone]
#   node scripts/py-run.mjs scripts/bridge.py report <改前.txt> <改后.txt> <before.json> <after.json> [--out 报告.md] [--semantic 标注.json] [--format md|html]
#   node scripts/py-run.mjs scripts/bridge.py after <改前.txt> <改后.txt> [--out 报告.md] [--workdir .less-ai-tone] [--semantic 标注.json] [--format md]
# 所有结果都是 UTF-8 无 BOM 的 JSON 文件，不经过 shell 的 > 重定向。
import argparse
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DETECT = HERE / "detect.py"
REPORT = HERE / "report.py"


def emit(obj, code=0):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False, indent=1) + "\n")
    sys.exit(code)


def run_py(script, args):
    cmd = [sys.executable, "-X", "utf8", str(script), *args]
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def workdir_of(raw):
    d = Path(raw or ".less-ai-tone").resolve()
    d.mkdir(parents=True, exist_ok=True)
    return d


def cmd_detect(target, out, max_hits=5, quiet=False):
    p = Path(target)
    if not p.exists():
        return {"ok": False, "code": "INPUT_NOT_FOUND", "message": f"路径不存在：{p}"}
    r = run_py(DETECT, [str(p), "--json", "--max-hits", str(max_hits)])
    if r.returncode != 0:
        msg = (r.stderr or r.stdout or "").strip()
        if "汉字过少" in msg or "汉字过少" in (r.stderr or ""):
            return {"ok": False, "code": "TEXT_TOO_SHORT", "message": msg or "原文少于 500 汉字，检测无意义"}
        return {"ok": False, "code": "DETECT_FAILED", "exit": r.returncode, "message": msg[-800:]}
    try:
        data = json.loads(r.stdout)
    except Exception as e:
        return {"ok": False, "code": "DETECT_BAD_JSON", "message": str(e), "stdout_preview": r.stdout[:300]}
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    meta = data.get("meta", {})
    return {"ok": True, "code": "OK", "json": str(out.resolve()), "meta": meta}


def cmd_candidates(target, out, max_hits=5):
    p = Path(target)
    if not p.exists():
        return {"ok": False, "code": "INPUT_NOT_FOUND", "message": f"路径不存在：{p}"}
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    r = run_py(DETECT, [str(p), "--candidates", "--max-hits", str(max_hits), "--out", str(out)])
    if r.returncode != 0:
        return {"ok": False, "code": "CANDIDATES_FAILED", "exit": r.returncode, "message": ((r.stderr or r.stdout or "").strip())[-800:]}
    if not out.exists():
        return {"ok": False, "code": "CANDIDATES_NO_FILE", "message": "detect.py 未生成候选文件"}
    try:
        data = json.loads(out.read_text(encoding="utf-8"))
    except Exception as e:
        return {"ok": False, "code": "CANDIDATES_BAD_JSON", "message": str(e)}
    return {"ok": True, "code": "OK", "json": str(out.resolve()), "meta": data.get("meta", {})}


def cmd_report(before_txt, after_txt, before_json, after_json, out=None, semantic=None, fmt="md"):
    for f in (before_txt, after_txt, before_json, after_json):
        if not Path(f).exists():
            return {"ok": False, "code": "INPUT_NOT_FOUND", "message": f"文件不存在：{f}"}
    args = [str(before_txt), str(after_txt), str(before_json), str(after_json), "--format", fmt]
    if semantic:
        if not Path(semantic).exists():
            return {"ok": False, "code": "INPUT_NOT_FOUND", "message": f"语义标注文件不存在：{semantic}"}
        args += ["--semantic", str(semantic)]
    if out:
        args += ["--out", str(out)]
    r = run_py(REPORT, args)
    if r.returncode != 0:
        return {"ok": False, "code": "REPORT_FAILED", "exit": r.returncode, "message": ((r.stderr or r.stdout or "").strip())[-800:]}
    return {"ok": True, "code": "OK", "report": r.stdout.strip() or None, "out": str(Path(out).resolve()) if out else None}


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("detect", "before"):
        s = sub.add_parser(name)
        s.add_argument("target")
        s.add_argument("--workdir", default=".less-ai-tone")
        s.add_argument("--out", default=None)
        s.add_argument("--max-hits", type=int, default=5)
    s = sub.add_parser("candidates")
    s.add_argument("target")
    s.add_argument("--workdir", default=".less-ai-tone")
    s.add_argument("--out", default=None)
    s.add_argument("--max-hits", type=int, default=5)
    s = sub.add_parser("report")
    s.add_argument("before_txt")
    s.add_argument("after_txt")
    s.add_argument("before_json")
    s.add_argument("after_json")
    s.add_argument("--out", default=None)
    s.add_argument("--semantic", default=None)
    s.add_argument("--format", default="md", choices=["md", "html"])
    s = sub.add_parser("after")
    s.add_argument("before_txt")
    s.add_argument("after_txt")
    s.add_argument("--workdir", default=".less-ai-tone")
    s.add_argument("--out", default=None)
    s.add_argument("--semantic", default=None)
    s.add_argument("--format", default="md", choices=["md", "html"])
    a = ap.parse_args()

    if a.cmd in ("detect", "before"):
        wd = workdir_of(a.workdir)
        out = a.out or str(wd / ("before.json" if a.cmd == "before" else "detect.json"))
        res = cmd_detect(a.target, out, a.max_hits)
        emit(res, 0 if res["ok"] else 1)
    elif a.cmd == "candidates":
        wd = workdir_of(a.workdir)
        out = a.out or str(wd / "candidates.json")
        res = cmd_candidates(a.target, out, a.max_hits)
        emit(res, 0 if res["ok"] else 1)
    elif a.cmd == "report":
        res = cmd_report(a.before_txt, a.after_txt, a.before_json, a.after_json, a.out, a.semantic, a.format)
        emit(res, 0 if res["ok"] else 1)
    elif a.cmd == "after":
        wd = workdir_of(a.workdir)
        rb = cmd_detect(a.before_txt, str(wd / "before.json"), 5)
        if not rb["ok"]:
            emit(rb, 1)
        ra = cmd_detect(a.after_txt, str(wd / "after.json"), 5)
        if not ra["ok"]:
            emit(ra, 1)
        out = a.out or str(wd / ("去AI味报告.html" if a.format == "html" else "去AI味报告.md"))
        rr = cmd_report(a.before_txt, a.after_txt, rb["json"], ra["json"], out, a.semantic, a.format)
        if rr["ok"]:
            rr["before_json"] = rb["json"]
            rr["after_json"] = ra["json"]
        emit(rr, 0 if rr["ok"] else 1)


if __name__ == "__main__":
    main()