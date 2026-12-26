#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""通用视频工具（只调用本机 ffmpeg / ffprobe，不联网、不读凭据、不调用任何生成模型）

用法：
  video_tools.py probe <视频>
  video_tools.py frames <视频> [数量 1-20] [输出目录] [文件名前缀]
  video_tools.py last-frame <视频> [输出png]
  video_tools.py concat <输出.mp4> <分段1> <分段2> [...]
所有命令成功时输出一段 JSON（stdout，UTF-8），失败时 exit 1 并输出 {"ok": false, "code": ...}
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def emit(obj, code=0):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False, indent=1) + "\n")
    sys.exit(code)


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def need_tools():
    for t in ("ffmpeg", "ffprobe"):
        if not shutil.which(t):
            emit({"ok": False, "code": "FFMPEG_MISSING", "message": f"找不到 {t}，请装 ffmpeg 并加入 PATH"}, 1)


def probe_file(p: Path):
    r = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(p)])
    if r.returncode != 0:
        return None
    try:
        j = json.loads(r.stdout or "{}")
    except Exception:
        return None
    fmt = j.get("format", {})
    vs = [s for s in j.get("streams", []) if s.get("codec_type") == "video"]
    aus = [s for s in j.get("streams", []) if s.get("codec_type") == "audio"]
    v = vs[0] if vs else {}
    a = aus[0] if aus else {}
    fps = 0.0
    if v.get("r_frame_rate") and "/" in str(v.get("r_frame_rate")):
        num, den = str(v["r_frame_rate"]).split("/")
        try:
            fps = round(float(num) / float(den), 3) if float(den) else 0.0
        except Exception:
            fps = 0.0
    return {
        "duration": round(float(fmt.get("duration") or v.get("duration") or 0), 3),
        "width": int(v.get("width") or 0),
        "height": int(v.get("height") or 0),
        "fps": fps,
        "vcodec": v.get("codec_name") or "",
        "pix_fmt": v.get("pix_fmt") or "",
        "acodec": a.get("codec_name") or "",
        "sample_rate": int(a.get("sample_rate") or 0),
        "channels": int(a.get("channels") or 0),
        "size_bytes": int(fmt.get("size") or 0),
    }


def spec_key(info):
    return (info["vcodec"], info["width"], info["height"], info["pix_fmt"], round(info["fps"], 2), info["acodec"], info["sample_rate"], info["channels"])


def cmd_probe(args):
    if not args:
        emit({"ok": False, "code": "BAD_ARGS", "message": "用法: probe <视频>"}, 1)
    p = Path(args[0])
    if not p.exists():
        emit({"ok": False, "code": "FILE_NOT_FOUND", "message": f"文件不存在: {p}"}, 1)
    info = probe_file(p)
    if not info:
        emit({"ok": False, "code": "PROBE_FAILED", "message": f"ffprobe 读取失败: {p}"}, 1)
    emit({"ok": True, "file": str(p.resolve()), **info})


def cmd_frames(args):
    if not args:
        emit({"ok": False, "code": "BAD_ARGS", "message": "用法: frames <视频> [数量 1-20] [输出目录] [前缀]"}, 1)
    p = Path(args[0])
    if not p.exists():
        emit({"ok": False, "code": "FILE_NOT_FOUND", "message": f"文件不存在: {p}"}, 1)
    try:
        n = int(args[1]) if len(args) > 1 else 4
    except ValueError:
        emit({"ok": False, "code": "BAD_COUNT", "message": "抽帧数量必须是 1~20 的整数"}, 1)
    if n < 1 or n > 20:
        emit({"ok": False, "code": "BAD_COUNT", "message": f"抽帧数量必须在 1~20 之间，收到 {n}"}, 1)
    outdir = Path(args[2]) if len(args) > 2 else p.parent
    outdir.mkdir(parents=True, exist_ok=True)
    prefix = args[3] if len(args) > 3 else p.stem
    info = probe_file(p)
    if not info or info["duration"] <= 0:
        emit({"ok": False, "code": "PROBE_FAILED", "message": "读不到时长"}, 1)
    dur = info["duration"]
    files = []
    for i in range(n):
        t = dur * (i + 0.5) / n
        out = outdir / f"{prefix}-f{i + 1}.png"
        r = run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", str(p), "-frames:v", "1", str(out)])
        if r.returncode != 0 or not out.exists() or out.stat().st_size == 0:
            emit({"ok": False, "code": "FRAME_FAILED", "message": f"第 {i + 1} 帧抽取失败: {(r.stderr or '')[-300:]}"}, 1)
        files.append({"time": round(t, 2), "file": str(out.resolve()), "bytes": out.stat().st_size})
    emit({"ok": True, "video": str(p.resolve()), "duration": dur, "count": n, "frames": files})


def cmd_last_frame(args):
    if not args:
        emit({"ok": False, "code": "BAD_ARGS", "message": "用法: last-frame <视频> [输出png]"}, 1)
    p = Path(args[0])
    if not p.exists():
        emit({"ok": False, "code": "FILE_NOT_FOUND", "message": f"文件不存在: {p}"}, 1)
    out = Path(args[1]) if len(args) > 1 else p.with_name(p.stem + "-last.png")
    out.parent.mkdir(parents=True, exist_ok=True)
    info = probe_file(p)
    dur = info["duration"] if info else 0
    seek = max(0.0, dur - 0.5)
    r = run(["ffmpeg", "-y", "-loglevel", "error", "-sseof", "-0.5", "-i", str(p), "-update", "1", "-frames:v", "1", str(out)])
    if r.returncode != 0 or not out.exists() or out.stat().st_size == 0:
        # 退化方案：按精确时间点抽一帧
        r2 = run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{seek:.3f}", "-i", str(p), "-frames:v", "1", str(out)])
        if r2.returncode != 0 or not out.exists() or out.stat().st_size == 0:
            emit({"ok": False, "code": "LAST_FRAME_FAILED", "message": (r.stderr or r2.stderr or "")[-300:]}, 1)
    emit({"ok": True, "video": str(p.resolve()), "duration": dur, "file": str(out.resolve()), "bytes": out.stat().st_size})


def pick_encoder():
    """挑一个本机 ffmpeg 真有的 H.264/MPEG4 编码器（不同发行版带的编码器不一样，不能写死 libx264）。"""
    r = run(["ffmpeg", "-hide_banner", "-encoders"])
    text = r.stdout or ""
    for enc in ("libx264", "libopenh264", "h264_mf", "h264_nvenc", "mpeg4"):
        if enc in text:
            return enc
    return "mpeg4"


def venc_args(enc):
    if enc == "libx264":
        return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p"]
    if enc == "libopenh264":
        return ["-c:v", "libopenh264", "-b:v", "2M", "-pix_fmt", "yuv420p"]
    if enc == "h264_mf":
        return ["-c:v", "h264_mf", "-pix_fmt", "yuv420p"]
    if enc == "h264_nvenc":
        return ["-c:v", "h264_nvenc", "-pix_fmt", "yuv420p"]
    return ["-c:v", "mpeg4", "-q:v", "3", "-pix_fmt", "yuv420p"]


def _concat_list(entries, list_file: Path):
    lines = []
    for e in entries:
        esc = str(Path(e).resolve()).replace("'", "'\\''")
        lines.append(f"file '{esc}'")
    list_file.write_text("\n".join(lines) + "\n", encoding="utf-8")


def cmd_concat(args):
    if len(args) < 3:
        emit({"ok": False, "code": "BAD_ARGS", "message": "用法: concat <输出.mp4> <分段1> <分段2> [...]"}, 1)
    out = Path(args[0])
    inputs = [Path(a) for a in args[1:]]
    for p in inputs:
        if not p.exists():
            emit({"ok": False, "code": "FILE_NOT_FOUND", "message": f"文件不存在: {p}"}, 1)
    infos = []
    for p in inputs:
        info = probe_file(p)
        if not info:
            emit({"ok": False, "code": "PROBE_FAILED", "message": f"读不出视频信息: {p}"}, 1)
        infos.append(info)
    expected = round(sum(i["duration"] for i in infos), 3)
    keys = {spec_key(i) for i in infos}
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="video-concat-") as td:
        tdp = Path(td)
        if len(keys) == 1:
            method = "copy"
            lst = tdp / "list.txt"
            _concat_list(inputs, lst)
            r = run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(out)])
            if r.returncode != 0:
                emit({"ok": False, "code": "CONCAT_FAILED", "message": (r.stderr or "")[-500:]}, 1)
        else:
            method = "normalize"
            W = max(i["width"] for i in infos)
            H = max(i["height"] for i in infos)
            W -= W % 2
            H -= H % 2
            FPS = 30
            norm = []
            enc = pick_encoder()
            vargs = venc_args(enc)
            for idx, (p, info) in enumerate(zip(inputs, infos)):
                dst = tdp / f"norm-{idx + 1:03d}.mp4"
                vf = f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps={FPS}"
                cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", str(p)]
                if info["acodec"]:
                    cmd += ["-vf", vf] + vargs + ["-c:a", "aac", "-ar", "48000", "-ac", "2"]
                else:
                    cmd += ["-f", "lavfi", "-t", f"{info['duration']:.3f}", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                            "-vf", vf] + vargs + ["-c:a", "aac", "-ar", "48000", "-ac", "2", "-shortest"]
                cmd += [str(dst)]
                r = run(cmd)
                if r.returncode != 0 or not dst.exists():
                    emit({"ok": False, "code": "NORMALIZE_FAILED", "message": f"第 {idx + 1} 段统一规格失败: {(r.stderr or '')[-500:]}"}, 1)
                norm.append(dst)
            lst = tdp / "list.txt"
            _concat_list(norm, lst)
            r = run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(out)])
            if r.returncode != 0:
                emit({"ok": False, "code": "CONCAT_FAILED", "message": (r.stderr or "")[-500:]}, 1)
    info = probe_file(out)
    if not info:
        emit({"ok": False, "code": "VERIFY_FAILED", "message": "拼接完成但 ffprobe 读不出来"}, 1)
    diff = round(info["duration"] - expected, 3)
    emit({
        "ok": True, "method": method, "out": str(out.resolve()), "segments": len(inputs),
        "expected_duration": expected, "duration": info["duration"], "duration_diff": diff,
        "width": info["width"], "height": info["height"], "fps": info["fps"], "vcodec": info["vcodec"], "acodec": info["acodec"],
    })


def main():
    need_tools()
    if len(sys.argv) < 2:
        emit({"ok": False, "code": "BAD_ARGS", "message": "用法: probe|frames|last-frame|concat ..."}, 1)
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == "probe":
        cmd_probe(args)
    elif cmd == "frames":
        cmd_frames(args)
    elif cmd == "last-frame":
        cmd_last_frame(args)
    elif cmd == "concat":
        cmd_concat(args)
    else:
        emit({"ok": False, "code": "UNKNOWN_COMMAND", "message": f"未知命令: {cmd}"}, 1)


if __name__ == "__main__":
    main()