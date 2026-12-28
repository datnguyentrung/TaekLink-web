#!/usr/bin/env python3
"""
Local NVIDIA GPU batch pose extractor for Photo Lab (Hybrid CUDA 33-Point 3D).
- Strictly requires a CUDA-capable NVIDIA GPU (refuses CPU fallback).
- Uses threaded sequential FFmpeg NVDEC (-hwaccel cuda) decode overlapped with GPU inference.
- Stage 1 (CUDA FP16): YOLO11-L Pose (single-person batched OR BoT-SORT multi-person tracking for 2..8 people).
- Stage 2 (CUDA ONNX): Exact Google BlazePose 33-point 3D landmark regressor
  converted from public/game/adventure/motion/v1/pose_full.task (or pose.task),
  sub-batched <= 64 crops to keep VRAM safe on 6GB+ GPUs.
- Multi-person auto-crop: optionally cuts 1 smooth person-following HD video per tracked person
  via NVIDIA NVENC (h264_nvenc -cq 18) and aligns all 33 image landmarks into each cropped video.
- Outputs 100% pure ZIPs matching Photo Lab's exact schema (zero extra files):
  - dataset_frames.csv (19 columns, stance/arm/kick blank)
  - pose_landmarks.csv (9 columns: ALL 33 landmarks 0..32 with x, y, z, world_x, world_y, world_z, visibility)
  - source or person-cropped .mp4 (ZIP_STORED level 0, optional)
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Any

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

DATASET_FRAMES_HEADER = (
    "frame_id,video_id,sequence_id,subject_id,frame_index,timestamp_ms,"
    "pose_detected,stance_label,stance_side,stance_phase,stance_event_id,"
    "arm_label,arm_side,arm_phase,arm_event_id,kick_label,kick_side,kick_phase,kick_event_id"
)
POSE_LANDMARKS_HEADER = (
    "frame_id,landmark_index,x,y,z,world_x,world_y,world_z,visibility"
)

NUM_POSE_LANDMARKS = 33
BLAZEPOSE_INPUT_SIZE = 256
BLAZEPOSE_MAX_SUBBATCH = 64
ALLOWED_MODELS = {"blazepose-full-cuda", "blazepose-lite-cuda"}
ALLOWED_ROI_MODELS = {"yolo11l-pose.pt", "yolo11m-pose.pt", "yolo11s-pose.pt"}

BOTSORT_YAML_CONTENT = """tracker_type: botsort
track_high_thresh: 0.35
track_low_thresh: 0.1
new_track_thresh: 0.45
track_buffer: 120
match_thresh: 0.85
fuse_score: True
gmc_method: none
proximity_thresh: 0.5
appearance_thresh: 0.25
with_reid: False
"""


def emit(event: dict[str, Any]) -> None:
    print(json.dumps(event, ensure_ascii=False), flush=True)


def register_torch_cuda_dlls() -> None:
    try:
        import torch  # type: ignore

        torch_lib = os.path.join(os.path.dirname(torch.__file__), "lib")
        if os.path.isdir(torch_lib):
            if hasattr(os, "add_dll_directory"):
                os.add_dll_directory(torch_lib)
            os.environ["PATH"] = torch_lib + os.pathsep + os.environ.get("PATH", "")
    except Exception:
        pass


def query_nvidia_smi() -> dict[str, Any]:
    if not shutil.which("nvidia-smi"):
        return {}
    try:
        out = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total,memory.used,utilization.gpu,driver_version",
                "--format=csv,noheader,nounits",
            ],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=3,
        ).strip()
        if not out:
            return {}
        first = out.splitlines()[0]
        parts = [p.strip() for p in first.split(",")]
        if len(parts) < 5:
            return {}
        return {
            "name": parts[0],
            "memoryTotalMb": int(float(parts[1])),
            "memoryUsedMb": int(float(parts[2])),
            "utilizationGpu": int(float(parts[3])),
            "driverVersion": parts[4],
        }
    except Exception:
        return {}


def probe_environment() -> dict[str, Any]:
    register_torch_cuda_dlls()
    result: dict[str, Any] = {
        "available": False,
        "pythonPath": sys.executable,
        "ffmpegAvailable": bool(shutil.which("ffmpeg") and shutil.which("ffprobe")),
        "cudaAvailable": False,
        "gpuName": None,
        "vramTotalMb": 0,
        "vramUsedMb": 0,
        "gpuUtilPercent": 0,
        "driverVersion": None,
        "torchVersion": None,
        "cudaVersion": None,
        "engine": "blazepose-full-33pt-3d-cuda",
        "reason": None,
    }

    smi = query_nvidia_smi()
    if smi:
        result["gpuName"] = smi.get("name")
        result["vramTotalMb"] = smi.get("memoryTotalMb", 0)
        result["vramUsedMb"] = smi.get("memoryUsedMb", 0)
        result["gpuUtilPercent"] = smi.get("utilizationGpu", 0)
        result["driverVersion"] = smi.get("driverVersion")

    try:
        import torch  # type: ignore

        result["torchVersion"] = str(torch.__version__)
        result["cudaVersion"] = str(getattr(torch.version, "cuda", None) or "")
        result["cudaAvailable"] = bool(torch.cuda.is_available())
        if result["cudaAvailable"]:
            props = torch.cuda.get_device_properties(0)
            result["gpuName"] = props.name
            result["vramTotalMb"] = round(props.total_memory / (1024 * 1024))
    except Exception as exc:
        result["reason"] = f"Không nạp được PyTorch CUDA: {exc}"
        return result

    if not result["cudaAvailable"]:
        result["reason"] = (
            "Tính năng GPU Batch yêu cầu card đồ họa NVIDIA hỗ trợ CUDA. "
            "Không tìm thấy thiết bị CUDA khả dụng (từ chối chạy CPU)."
        )
        return result

    if not result["ffmpegAvailable"]:
        result["reason"] = "Không tìm thấy ffmpeg/ffprobe trong PATH để giải mã video tốc độ cao."
        return result

    try:
        import cv2  # noqa: F401
        import numpy  # noqa: F401
        import onnxruntime as ort  # type: ignore
        import ultralytics  # noqa: F401

        if "CUDAExecutionProvider" not in ort.get_available_providers():
            result["reason"] = "onnxruntime-gpu chưa có CUDAExecutionProvider."
            return result
    except Exception as exc:
        result["reason"] = f"Thiếu thư viện CUDA (ultralytics/onnxruntime-gpu/cv2): {exc}"
        return result

    result["available"] = True
    return result


def ensure_blazepose_onnx(variant: str) -> Path:
    fp16_path = Path(f"logs/gpu-batch-weights/pose_landmarks_{variant}_fp16.onnx")
    if fp16_path.exists():
        return fp16_path
    fp32_path = Path(f"logs/gpu-batch-weights/pose_landmarks_{variant}.onnx")
    if fp32_path.exists():
        try:
            import onnx
            from onnxconverter_common import float16

            m = onnx.load(str(fp32_path))
            m_fp16 = float16.convert_float_to_float16(m, keep_io_types=True)
            onnx.save(m_fp16, str(fp16_path))
            return fp16_path
        except Exception:
            return fp32_path

    converter = Path("scripts/convert-blazepose-onnx.py")
    if not converter.exists():
        raise FileNotFoundError(f"Thiếu script chuyển đổi ONNX: {converter}")
    subprocess.run(
        [sys.executable, str(converter), "--variant", variant, "--fp16"],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    if fp16_path.exists():
        return fp16_path
    if fp32_path.exists():
        return fp32_path
    raise RuntimeError(f"Không tạo được file ONNX cho {variant}")


def ensure_botsort_yaml() -> Path:
    cfg = Path("logs/gpu-batch-weights/botsort_taekwondo.yaml")
    cfg.parent.mkdir(parents=True, exist_ok=True)
    cfg.write_text(BOTSORT_YAML_CONTENT, encoding="utf-8")
    return cfg


def ffprobe_video_meta(video_path: Path) -> dict[str, Any]:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,r_frame_rate,nb_frames,duration",
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        str(video_path),
    ]
    out = subprocess.check_output(cmd, text=True, timeout=15)
    data = json.loads(out)
    streams = data.get("streams") or []
    if not streams:
        raise RuntimeError(f"Không tìm thấy video stream trong {video_path.name}")
    s = streams[0]
    width = int(s.get("width") or 0)
    height = int(s.get("height") or 0)

    fps_raw = str(s.get("r_frame_rate") or "30/1")
    if "/" in fps_raw:
        num, den = fps_raw.split("/", 1)
        source_fps = float(num) / max(1.0, float(den))
    else:
        source_fps = float(fps_raw)
    if source_fps <= 0 or source_fps > 240:
        source_fps = 30.0

    dur_str = s.get("duration") or (data.get("format") or {}).get("duration") or "0"
    duration_sec = float(dur_str) if dur_str not in ("", "N/A", None) else 0.0
    nb_frames_raw = s.get("nb_frames")
    nb_frames = int(nb_frames_raw) if nb_frames_raw and str(nb_frames_raw).isdigit() else 0

    if width <= 0 or height <= 0:
        raise RuntimeError(f"Không đọc được kích thước khung hình của {video_path.name}")

    return {
        "width": width,
        "height": height,
        "sourceFps": source_fps,
        "durationSec": duration_sec,
        "nbFrames": nb_frames,
    }


def sanitize_stem(name: str) -> str:
    stem = Path(name).stem
    stem = re.sub(r"[^a-zA-Z0-9._-]+", "_", stem).strip("._-")
    return stem or "video"


def csv_escape(value: str) -> str:
    if "," in value or '"' in value or "\n" in value:
        return '"' + value.replace('"', '""') + '"'
    return value


def fmt_num(value: float | None) -> str:
    if value is None or not math.isfinite(value):
        return "null"
    return f"{value:.6f}"


def open_ffmpeg_reader(
    video_path: Path,
    width: int,
    height: int,
    target_fps: float | None,
    use_cuda: bool,
    pipe_width: int = 0,
    pipe_height: int = 0,
) -> subprocess.Popen[bytes]:
    cmd: list[str] = ["ffmpeg", "-hide_banner", "-loglevel", "error"]
    if use_cuda:
        cmd.extend(["-hwaccel", "cuda"])
    cmd.extend(["-i", str(video_path)])

    vf_parts: list[str] = []
    if target_fps is not None and target_fps > 0:
        vf_parts.append(f"fps={target_fps:.6f}")
    if pipe_width > 0 and pipe_height > 0 and (pipe_width != width or pipe_height != height):
        vf_parts.append(f"scale={pipe_width}:{pipe_height}:flags=fast_bilinear")
    if vf_parts:
        cmd.extend(["-vf", ",".join(vf_parts)])

    out_w = pipe_width if pipe_width > 0 else width
    out_h = pipe_height if pipe_height > 0 else height
    cmd.extend(
        [
            "-f",
            "rawvideo",
            "-pix_fmt",
            "bgr24",
            "-fps_mode",
            "passthrough" if target_fps is None else "cfr",
            "-",
        ]
    )
    return subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        bufsize=max(4 * 1024 * 1024, out_w * out_h * 3 * 16),
    )


def open_ffmpeg_nvenc_writer(
    out_path: Path,
    crop_w: int,
    crop_h: int,
    fps: float,
    use_nvenc: bool = True,
) -> subprocess.Popen[bytes]:
    cmd: list[str] = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "-s",
        f"{crop_w}x{crop_h}",
        "-r",
        f"{fps:.6f}",
        "-i",
        "-",
    ]
    if use_nvenc:
        cmd.extend(
            [
                "-c:v",
                "h264_nvenc",
                "-preset",
                "p2",
                "-rc",
                "vbr",
                "-cq",
                "18",
                "-b:v",
                "0",
                "-pix_fmt",
                "yuv420p",
            ]
        )
    else:
        cmd.extend(
            [
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "18",
                "-pix_fmt",
                "yuv420p",
            ]
        )
    cmd.extend(["-movflags", "+faststart", str(out_path)])
    return subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        bufsize=max(2 * 1024 * 1024, crop_w * crop_h * 3 * 4),
    )


class OneEuroFilterArray:
    """Vectorized One-Euro Filter for smooth, low-lag 33-landmark trajectories."""

    def __init__(self, shape: tuple[int, ...], min_cutoff: float = 1.2, beta: float = 0.08, d_cutoff: float = 1.0):
        self.shape = shape
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.x_prev: Any = None
        self.dx_prev: Any = None
        self.t_prev: float | None = None

    def reset(self) -> None:
        self.x_prev = None
        self.dx_prev = None
        self.t_prev = None

    @staticmethod
    def _alpha(cutoff: Any, dt: float) -> Any:
        tau = 1.0 / (2.0 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / dt)

    def __call__(self, x: Any, t_sec: float, np_mod: Any) -> Any:
        if self.x_prev is None or self.t_prev is None:
            self.x_prev = x.copy()
            self.dx_prev = np_mod.zeros_like(x)
            self.t_prev = t_sec
            return x

        dt = max(1e-4, t_sec - self.t_prev)
        dx = (x - self.x_prev) / dt
        a_d = self._alpha(self.d_cutoff, dt)
        dx_hat = a_d * dx + (1.0 - a_d) * self.dx_prev

        cutoff = self.min_cutoff + self.beta * np_mod.abs(dx_hat)
        a = self._alpha(cutoff, dt)
        x_hat = a * x + (1.0 - a) * self.x_prev

        self.x_prev = x_hat.copy()
        self.dx_prev = dx_hat.copy()
        self.t_prev = t_sec
        return x_hat


def compute_person_roi_from_detection(
    bx1: float,
    by1: float,
    bx2: float,
    by2: float,
    kps_xy: Any | None,
    kps_conf: Any | None,
    width: int,
    height: int,
) -> tuple[float, float, float, float]:
    """Compute MediaPipe-compatible square ROI (cx, cy, box_size, rotation_rad)."""
    bw = max(1.0, float(bx2 - bx1))
    bh = max(1.0, float(by2 - by1))
    cx = 0.5 * float(bx1 + bx2)
    cy = 0.5 * float(by1 + by2)
    rotation = 0.0
    box_size = max(bw, bh) * 1.30

    if kps_xy is not None and len(kps_xy) >= 13:
        def kp_ok(idx: int) -> bool:
            if idx >= len(kps_xy):
                return False
            c = float(kps_conf[idx]) if kps_conf is not None else 1.0
            return c >= 0.35 and (float(kps_xy[idx][0]) > 0.0 or float(kps_xy[idx][1]) > 0.0)

        if kp_ok(5) and kp_ok(6) and kp_ok(11) and kp_ok(12):
            sh_x = 0.5 * float(kps_xy[5][0] + kps_xy[6][0])
            sh_y = 0.5 * float(kps_xy[5][1] + kps_xy[6][1])
            hp_x = 0.5 * float(kps_xy[11][0] + kps_xy[12][0])
            hp_y = 0.5 * float(kps_xy[11][1] + kps_xy[12][1])

            cx = hp_x
            cy = hp_y
            dx = sh_x - hp_x
            dy = sh_y - hp_y
            if math.hypot(dx, dy) > 8.0:
                rotation = math.atan2(dy, dx) + (math.pi / 2.0)

            corners = ((bx1, by1), (bx2, by1), (bx1, by2), (bx2, by2))
            max_r = max(math.hypot(px - cx, py - cy) for px, py in corners)
            for idx in range(len(kps_xy)):
                if kp_ok(idx):
                    r = math.hypot(float(kps_xy[idx][0]) - cx, float(kps_xy[idx][1]) - cy)
                    if r > max_r:
                        max_r = r
            box_size = max(64.0, max_r * 2.25)

    box_size = max(64.0, min(float(max(width, height)) * 2.5, box_size))
    return (cx, cy, box_size, rotation)


def compute_roi_from_yolo_single(res: Any, width: int, height: int) -> tuple[float, float, float, float] | None:
    boxes = res.boxes
    if boxes is None or len(boxes) == 0:
        return None
    confs = boxes.conf.detach().float().cpu().numpy()
    xyxy = boxes.xyxy.detach().float().cpu().numpy()
    best_idx: int | None = None
    best_metric = -1.0
    for i in range(len(confs)):
        s = float(confs[i])
        if s < 0.30:
            continue
        x1, y1, x2, y2 = xyxy[i]
        area = max(0.0, float(x2 - x1)) * max(0.0, float(y2 - y1))
        metric = s * (area ** 0.5)
        if metric > best_metric:
            best_metric = metric
            best_idx = i
    if best_idx is None:
        return None

    kps_xy = res.keypoints.xy[best_idx].detach().float().cpu().numpy() if res.keypoints is not None and len(res.keypoints) > best_idx else None
    kps_conf = res.keypoints.conf[best_idx].detach().float().cpu().numpy() if res.keypoints is not None and res.keypoints.conf is not None and len(res.keypoints) > best_idx else None
    bx1, by1, bx2, by2 = xyxy[best_idx]
    return compute_person_roi_from_detection(float(bx1), float(by1), float(bx2), float(by2), kps_xy, kps_conf, width, height)


def create_botsort_tracker(fps: float) -> Any:
    """Create a fresh BoT-SORT tracker instance for decoupled batched YOLO inference."""
    from types import SimpleNamespace
    from ultralytics.trackers.bot_sort import BOTSORT

    args = SimpleNamespace(
        tracker_type="botsort",
        track_high_thresh=0.35,
        track_low_thresh=0.1,
        new_track_thresh=0.45,
        track_buffer=120,
        match_thresh=0.85,
        fuse_score=True,
        gmc_method="none",
        proximity_thresh=0.5,
        appearance_thresh=0.25,
        with_reid=False,
    )
    return BOTSORT(args)


def extract_tracked_people_from_batched_yolo(
    yres: Any,
    tracker: Any,
    img: Any,
    width: int,
    height: int,
) -> list[tuple[int, tuple[float, float, float, float], tuple[float, float, float, float]]]:
    """Update BoT-SORT with batched YOLO boxes and return (track_id, bbox_norm, roi)."""
    boxes = yres.boxes
    if boxes is None or len(boxes) == 0:
        return []

    tracks = tracker.update(boxes.cpu(), img)
    if tracks is None or len(tracks) == 0:
        return []

    kps_xy_all = yres.keypoints.xy.detach().float().cpu().numpy() if yres.keypoints is not None else None
    kps_conf_all = (
        yres.keypoints.conf.detach().float().cpu().numpy()
        if yres.keypoints is not None and yres.keypoints.conf is not None
        else None
    )

    out: list[tuple[int, tuple[float, float, float, float], tuple[float, float, float, float]]] = []
    inv_w = 1.0 / float(width)
    inv_h = 1.0 / float(height)
    for row in tracks:
        bx1, by1, bx2, by2 = float(row[0]), float(row[1]), float(row[2]), float(row[3])
        tid = int(row[4])
        conf = float(row[5])
        det_idx = int(row[7]) if len(row) > 7 else -1
        if conf < 0.25 or (bx2 - bx1) < 16.0 or (by2 - by1) < 32.0:
            continue
        kxy = kps_xy_all[det_idx] if kps_xy_all is not None and 0 <= det_idx < len(kps_xy_all) else None
        kcf = kps_conf_all[det_idx] if kps_conf_all is not None and 0 <= det_idx < len(kps_conf_all) else None
        roi = compute_person_roi_from_detection(bx1, by1, bx2, by2, kxy, kcf, width, height)
        bbox_norm = (bx1 * inv_w, by1 * inv_h, bx2 * inv_w, by2 * inv_h)
        out.append((tid, bbox_norm, roi))
    return out


def crop_rois_256_gpu(
    pipe_imgs: list[Any],
    crop_meta: list[tuple[int, int, int, tuple[float, float, float, float], tuple[float, float, float, float]]],
    img_w: int,
    img_h: int,
    torch_mod: Any,
    np_mod: Any,
) -> Any:
    """
    Batched affine crop & rotate directly on NVIDIA GPU using F.grid_sample.
    Replaces sequential CPU cv2.warpAffine loops (>10x faster in multi-person mode).
    Returns float32 numpy array [M, 256, 256, 3] in RGB [0, 1] for BlazePose ONNX.
    """
    import torch.nn.functional as F

    # Stack frames once and transfer BGR->RGB [B, 3, H, W] to GPU
    batch_np = np_mod.stack(pipe_imgs, axis=0)
    frames_gpu = (
        torch_mod.from_numpy(batch_np)
        .to(device="cuda", non_blocking=True)
        .permute(0, 3, 1, 2)
        .flip(1)  # BGR -> RGB
        .float()
        .mul_(1.0 / 255.0)
    )

    # Build normalized affine matrices theta [M, 2, 3] mapping grid [-1,1] -> source [-1,1]
    M_count = len(crop_meta)
    frame_indices_np = np_mod.empty(M_count, dtype=np_mod.int64)
    theta_np = np_mod.empty((M_count, 2, 3), dtype=np_mod.float32)

    half_w = float(img_w) * 0.5
    half_h = float(img_h) * 0.5
    for k, (_, _, pos_i, _, roi) in enumerate(crop_meta):
        cx, cy, box_size, rot = roi
        cos_r = math.cos(rot)
        sin_r = math.sin(rot)
        s = box_size * 0.5
        # Crop normalized (xn, yn) in [-1, 1] -> source pixel (X, Y) -> source normalized
        frame_indices_np[k] = pos_i
        theta_np[k, 0, 0] = (s * cos_r) / half_w
        theta_np[k, 0, 1] = (-s * sin_r) / half_w
        theta_np[k, 0, 2] = (cx - half_w) / half_w
        theta_np[k, 1, 0] = (s * sin_r) / half_h
        theta_np[k, 1, 1] = (s * cos_r) / half_h
        theta_np[k, 1, 2] = (cy - half_h) / half_h

    idx_t = torch_mod.from_numpy(frame_indices_np).to(device="cuda", non_blocking=True)
    theta_t = torch_mod.from_numpy(theta_np).to(device="cuda", non_blocking=True)

    # Process in chunks <= 64 to keep peak VRAM low even for 6 people x batch 64
    out_chunks = []
    with torch_mod.inference_mode():
        for start in range(0, M_count, BLAZEPOSE_MAX_SUBBATCH):
            end = min(M_count, start + BLAZEPOSE_MAX_SUBBATCH)
            src = frames_gpu[idx_t[start:end]]
            grid = F.affine_grid(
                theta_t[start:end],
                (end - start, 3, BLAZEPOSE_INPUT_SIZE, BLAZEPOSE_INPUT_SIZE),
                align_corners=False,
            )
            cropped = F.grid_sample(
                src,
                grid,
                mode="bilinear",
                padding_mode="zeros",
                align_corners=False,
            )
            out_chunks.append(cropped.permute(0, 2, 3, 1).contiguous().cpu().numpy())

    return np_mod.concatenate(out_chunks, axis=0) if len(out_chunks) > 1 else out_chunks[0]


def run_blazepose_subbatched(
    ort_session: Any,
    ort_input_name: str,
    crops_np: Any,
    np_mod: Any,
) -> tuple[Any, Any, Any]:
    """Run BlazePose ONNX-CUDA (FP16) in VRAM-safe chunks (<=64 crops per call)."""
    total = int(crops_np.shape[0])
    if total <= BLAZEPOSE_MAX_SUBBATCH:
        return ort_session.run(["Identity", "Identity_1", "Identity_4"], {ort_input_name: crops_np})

    ld_parts, flag_parts, world_parts = [], [], []
    for start in range(0, total, BLAZEPOSE_MAX_SUBBATCH):
        chunk = crops_np[start : start + BLAZEPOSE_MAX_SUBBATCH]
        o_ld, o_fl, o_wd = ort_session.run(["Identity", "Identity_1", "Identity_4"], {ort_input_name: chunk})
        ld_parts.append(o_ld)
        flag_parts.append(o_fl)
        world_parts.append(o_wd)
    return (
        np_mod.concatenate(ld_parts, axis=0),
        np_mod.concatenate(flag_parts, axis=0),
        np_mod.concatenate(world_parts, axis=0),
    )


def decode_blazepose_entry(
    raw_ld_flat: Any,
    raw_world_flat: Any,
    roi: tuple[float, float, float, float],
    inv_w: float,
    inv_h: float,
    np_mod: Any,
) -> tuple[Any, Any, Any]:
    cx, cy, box_size, rot = roi
    cos_r = math.cos(rot)
    sin_r = math.sin(rot)
    raw_ld = raw_ld_flat.reshape(39, 5)[:NUM_POSE_LANDMARKS]
    raw_world = raw_world_flat.reshape(39, 3)[:NUM_POSE_LANDMARKS]

    u = raw_ld[:, 0]
    v = raw_ld[:, 1]
    z_px = raw_ld[:, 2]
    vis_logits = raw_ld[:, 3]

    du = (u / float(BLAZEPOSE_INPUT_SIZE) - 0.5) * box_size
    dv = (v / float(BLAZEPOSE_INPUT_SIZE) - 0.5) * box_size
    full_x = (cx + du * cos_r - dv * sin_r) * inv_w
    full_y = (cy + du * sin_r + dv * cos_r) * inv_h
    full_z = (z_px / float(BLAZEPOSE_INPUT_SIZE)) * (box_size * inv_w)
    vis = 1.0 / (1.0 + np_mod.exp(-np_mod.clip(vis_logits, -30.0, 30.0)))

    wx = raw_world[:, 0]
    wy = raw_world[:, 1]
    wz = raw_world[:, 2]
    world_x = wx * cos_r - wy * sin_r
    world_y = wx * sin_r + wy * cos_r
    world_z = wz

    img_xyz = np_mod.stack([full_x, full_y, full_z], axis=-1).astype(np_mod.float32)
    world_xyz = np_mod.stack([world_x, world_y, world_z], axis=-1).astype(np_mod.float32)
    return img_xyz, world_xyz, vis.astype(np_mod.float32)


def stitch_and_select_tracks(
    track_records: dict[int, dict[int, tuple[tuple[float, float, float, float], Any, Any, Any]]],
    total_frames: int,
    max_people: int,
    min_presence: float,
    np_mod: Any,
) -> list[dict[int, tuple[tuple[float, float, float, float], Any, Any, Any]]]:
    """
    Stitch fragmented tracks across temporary occlusions, filter background noise,
    keep top `max_people` subjects, and order them Left -> Right (P1..PK).
    """
    if not track_records:
        return []

    # Build sortable list of track segments
    segments: list[dict[str, Any]] = []
    for tid, fmap in track_records.items():
        if not fmap:
            continue
        f_keys = sorted(fmap.keys())
        first_f, last_f = f_keys[0], f_keys[-1]
        b0 = fmap[first_f][0]
        b1 = fmap[last_f][0]
        segments.append(
            {
                "tid": tid,
                "first": first_f,
                "last": last_f,
                "start_c": (0.5 * (b0[0] + b0[2]), 0.5 * (b0[1] + b0[3])),
                "end_c": (0.5 * (b1[0] + b1[2]), 0.5 * (b1[1] + b1[3])),
                "start_h": max(1e-3, b0[3] - b0[1]),
                "end_h": max(1e-3, b1[3] - b1[1]),
                "fmap": dict(fmap),
            }
        )
    segments.sort(key=lambda s: s["first"])

    merged: list[dict[str, Any]] = []
    for seg in segments:
        best_target: dict[str, Any] | None = None
        best_dist = 1e9
        for cand in merged:
            gap = seg["first"] - cand["last"]
            if gap <= 0 or gap > 180:
                continue
            dist = math.hypot(seg["start_c"][0] - cand["end_c"][0], seg["start_c"][1] - cand["end_c"][1])
            h_ratio = seg["start_h"] / max(1e-3, cand["end_h"])
            if dist <= 0.22 and 0.55 <= h_ratio <= 1.80 and dist < best_dist:
                best_dist = dist
                best_target = cand

        if best_target is not None:
            best_target["fmap"].update(seg["fmap"])
            best_target["last"] = seg["last"]
            best_target["end_c"] = seg["end_c"]
            best_target["end_h"] = seg["end_h"]
        else:
            merged.append(seg)

    min_frames = max(15, int(round(total_frames * min_presence)))
    qualified: list[tuple[float, float, dict[int, tuple[tuple[float, float, float, float], Any, Any, Any]]]] = []
    for m in merged:
        fmap = m["fmap"]
        count = len(fmap)
        if count < min_frames:
            continue
        areas = [(v[0][2] - v[0][0]) * (v[0][3] - v[0][1]) for v in fmap.values()]
        cxs = [0.5 * (v[0][0] + v[0][2]) for v in fmap.values()]
        score = float(count) * float(np_mod.median(areas))
        med_x = float(np_mod.median(cxs))
        qualified.append((score, med_x, fmap))

    if not qualified and merged:
        # Fallback: keep the single strongest track so we never return 0 ZIPs on short clips
        best_m = max(merged, key=lambda m: len(m["fmap"]))
        cxs = [0.5 * (v[0][0] + v[0][2]) for v in best_m["fmap"].values()]
        qualified.append((float(len(best_m["fmap"])), float(np_mod.median(cxs)), best_m["fmap"]))

    # Select top max_people by prominence, then sort Left -> Right by median_x
    qualified.sort(key=lambda item: item[0], reverse=True)
    selected = qualified[:max_people]
    selected.sort(key=lambda item: item[1])
    return [item[2] for item in selected]


def compute_smooth_crop_trajectory(
    fmap: dict[int, tuple[tuple[float, float, float, float], Any, Any, Any]],
    total_frames: int,
    full_w: int,
    full_h: int,
    np_mod: Any,
) -> tuple[int, int, Any, Any]:
    """
    Compute fixed even (crop_w, crop_h) and zero-phase smoothed (crop_x0[t], crop_y0[t])
    so each person's cropped video smoothly follows their movement without clipping kicks.
    """
    bws = [(v[0][2] - v[0][0]) * full_w for v in fmap.values()]
    bhs = [(v[0][3] - v[0][1]) * full_h for v in fmap.values()]
    # Generous padding (1.55x width, 1.38x height) around 92nd percentile bbox for high kicks/punches
    raw_cw = float(np_mod.percentile(bws, 92)) * 1.55
    raw_ch = float(np_mod.percentile(bhs, 92)) * 1.38
    crop_w = max(min(256, full_w), min(full_w, int(round(raw_cw))))
    crop_h = max(min(256, full_h), min(full_h, int(round(raw_ch))))
    crop_w = max(32, (crop_w // 2) * 2)
    crop_h = max(32, (crop_h // 2) * 2)

    det_frames = sorted(fmap.keys())
    det_cx = np_mod.array([0.5 * (fmap[f][0][0] + fmap[f][0][2]) * full_w for f in det_frames], dtype=np_mod.float64)
    det_cy = np_mod.array([0.5 * (fmap[f][0][1] + fmap[f][0][3]) * full_h for f in det_frames], dtype=np_mod.float64)

    all_t = np_mod.arange(total_frames, dtype=np_mod.float64)
    cx_interp = np_mod.interp(all_t, det_frames, det_cx)
    cy_interp = np_mod.interp(all_t, det_frames, det_cy)

    # Zero-phase forward-backward EMA smoothing (ultra smooth camera follow, zero lag)
    def smooth_zero_phase(arr: Any, alpha: float = 0.08) -> Any:
        fwd = arr.copy()
        for i in range(1, len(fwd)):
            fwd[i] = alpha * fwd[i] + (1.0 - alpha) * fwd[i - 1]
        bwd = fwd.copy()
        for i in range(len(bwd) - 2, -1, -1):
            bwd[i] = alpha * bwd[i] + (1.0 - alpha) * bwd[i + 1]
        return bwd

    cx_sm = smooth_zero_phase(cx_interp, alpha=0.08)
    cy_sm = smooth_zero_phase(cy_interp, alpha=0.08)

    x0 = np_mod.clip(np_mod.round(cx_sm - crop_w * 0.5), 0, max(0, full_w - crop_w)).astype(np_mod.int32)
    y0 = np_mod.clip(np_mod.round(cy_sm - crop_h * 0.5), 0, max(0, full_h - crop_h)).astype(np_mod.int32)
    return crop_w, crop_h, x0, y0


def render_cropped_person_videos(
    video_path: Path,
    full_w: int,
    full_h: int,
    requested_fps: float | None,
    effective_fps: float,
    trajectories: list[tuple[Path, int, int, Any, Any]],
    np_mod: Any,
) -> None:
    """
    Single-pass NVDEC full-resolution read -> parallel NVENC cropped video write for all K people.
    """
    frame_bytes = full_w * full_h * 3

    def run_encode(use_cuda_decode: bool, use_nvenc: bool) -> bool:
        reader = open_ffmpeg_reader(video_path, full_w, full_h, requested_fps, use_cuda=use_cuda_decode)
        assert reader.stdout is not None
        writers = [
            open_ffmpeg_nvenc_writer(out_p, cw, ch, effective_fps, use_nvenc=use_nvenc)
            for (out_p, cw, ch, _, _) in trajectories
        ]
        frames_written = 0
        try:
            idx = 0
            while True:
                raw = reader.stdout.read(frame_bytes)
                if not raw or len(raw) < frame_bytes:
                    break
                frame = np_mod.frombuffer(raw, dtype=np_mod.uint8).reshape((full_h, full_w, 3))
                for w_i, (_, cw, ch, x0_arr, y0_arr) in enumerate(trajectories):
                    t = min(idx, len(x0_arr) - 1)
                    x0 = int(x0_arr[t])
                    y0 = int(y0_arr[t])
                    crop = np_mod.ascontiguousarray(frame[y0 : y0 + ch, x0 : x0 + cw])
                    stdin = writers[w_i].stdin
                    if stdin is not None:
                        stdin.write(crop.tobytes())
                frames_written += 1
                idx += 1
        except BrokenPipeError:
            frames_written = 0
        finally:
            try:
                reader.stdout.close()
            except Exception:
                pass
            reader.wait(timeout=15)
            writer_ok = True
            for w in writers:
                try:
                    if w.stdin is not None:
                        w.stdin.close()
                except Exception:
                    pass
                code = w.wait(timeout=30)
                if code != 0:
                    writer_ok = False
        return frames_written > 0 and writer_ok

    if run_encode(use_cuda_decode=True, use_nvenc=True):
        return
    if run_encode(use_cuda_decode=False, use_nvenc=True):
        return
    if not run_encode(use_cuda_decode=False, use_nvenc=False):
        raise RuntimeError(f"Không thể xuất video cắt bám theo người cho {video_path.name}")


def write_person_zip(
    zip_path: Path,
    video_id: str,
    sequence_id: str,
    subject_id: str,
    total_frames: int,
    effective_fps: float,
    fmap: dict[int, tuple[tuple[float, float, float, float], Any, Any, Any]],
    full_w: int,
    full_h: int,
    crop_info: tuple[int, int, Any, Any] | None,
    enable_smoothing: bool,
    bundle_video_path: Path | None,
    bundle_video_arcname: str | None,
    np_mod: Any,
) -> tuple[int, int]:
    frames_buf = io.StringIO()
    landmarks_buf = io.StringIO()
    frames_buf.write(DATASET_FRAMES_HEADER + "\n")
    landmarks_buf.write(POSE_LANDMARKS_HEADER + "\n")

    img_filter = OneEuroFilterArray((NUM_POSE_LANDMARKS, 3), min_cutoff=1.2, beta=0.08)
    world_filter = OneEuroFilterArray((NUM_POSE_LANDMARKS, 3), min_cutoff=1.5, beta=0.10)
    detected = 0

    for f_idx in range(total_frames):
        frame_id = f"{video_id}_F{f_idx:06d}"
        t_sec = float(f_idx) / effective_fps
        ts_ms = round(t_sec * 1000.0, 3)

        entry = fmap.get(f_idx)
        if entry is None:
            img_filter.reset()
            world_filter.reset()
            frames_buf.write(
                f"{csv_escape(frame_id)},"
                f"{csv_escape(video_id)},"
                f"{csv_escape(sequence_id)},"
                f"{csv_escape(subject_id)},"
                f"{f_idx},"
                f"{ts_ms},"
                f"false,,,,,,,,,,,,\n"
            )
            for lm_idx in range(NUM_POSE_LANDMARKS):
                landmarks_buf.write(
                    f"{csv_escape(frame_id)},{lm_idx},null,null,null,null,null,null,null\n"
                )
            continue

        _, img_xyz_raw, world_xyz_raw, vis = entry
        img_xyz = img_xyz_raw.copy()
        world_xyz = world_xyz_raw.copy()

        # Align image landmarks into cropped person-following video coordinate space [0, 1]
        if crop_info is not None:
            crop_w, crop_h, x0_arr, y0_arr = crop_info
            t = min(f_idx, len(x0_arr) - 1)
            x0 = float(x0_arr[t])
            y0 = float(y0_arr[t])
            img_xyz[:, 0] = (img_xyz[:, 0] * float(full_w) - x0) / float(crop_w)
            img_xyz[:, 1] = (img_xyz[:, 1] * float(full_h) - y0) / float(crop_h)
            img_xyz[:, 2] = img_xyz[:, 2] * (float(full_w) / float(crop_w))

        if enable_smoothing:
            img_xyz = img_filter(img_xyz, t_sec, np_mod)
            world_xyz = world_filter(world_xyz, t_sec, np_mod)

        detected += 1
        frames_buf.write(
            f"{csv_escape(frame_id)},"
            f"{csv_escape(video_id)},"
            f"{csv_escape(sequence_id)},"
            f"{csv_escape(subject_id)},"
            f"{f_idx},"
            f"{ts_ms},"
            f"true,,,,,,,,,,,,\n"
        )
        for lm_idx in range(NUM_POSE_LANDMARKS):
            landmarks_buf.write(
                f"{csv_escape(frame_id)},"
                f"{lm_idx},"
                f"{fmt_num(float(img_xyz[lm_idx, 0]))},"
                f"{fmt_num(float(img_xyz[lm_idx, 1]))},"
                f"{fmt_num(float(img_xyz[lm_idx, 2]))},"
                f"{fmt_num(float(world_xyz[lm_idx, 0]))},"
                f"{fmt_num(float(world_xyz[lm_idx, 1]))},"
                f"{fmt_num(float(world_xyz[lm_idx, 2]))},"
                f"{fmt_num(float(vis[lm_idx]))}\n"
            )

    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, mode="w", allowZip64=True) as zf:
        zf.writestr(
            "dataset_frames.csv",
            frames_buf.getvalue().encode("utf-8"),
            compress_type=zipfile.ZIP_DEFLATED,
            compresslevel=1,
        )
        zf.writestr(
            "pose_landmarks.csv",
            landmarks_buf.getvalue().encode("utf-8"),
            compress_type=zipfile.ZIP_DEFLATED,
            compresslevel=1,
        )
        if bundle_video_path is not None and bundle_video_arcname:
            zf.write(bundle_video_path, arcname=bundle_video_arcname, compress_type=zipfile.ZIP_STORED)

    return total_frames, detected


def finalize_video_job(
    video_path: Path,
    stem: str,
    width: int,
    height: int,
    requested_fps: float | None,
    effective_fps: float,
    output_dir: Path,
    subject_id: str,
    enable_smoothing: bool,
    include_video: bool,
    is_multi: bool,
    max_people: int,
    min_presence: float,
    crop_person_video: bool,
    processed: int,
    track_records: dict[int, dict[int, tuple[tuple[float, float, float, float], Any, Any, Any]]],
    decoder_mode: str,
    t0: float,
    video_index: int,
    total_videos: int,
    np_mod: Any,
) -> dict[str, Any]:
    """Runs NVENC person-crop video encoding + ZIP packaging (safe to execute in background thread)."""
    output_dir.mkdir(parents=True, exist_ok=True)
    zip_summaries: list[dict[str, Any]] = []

    if not is_multi:
        fmap = track_records.get(0, {})
        video_id = f"GPU_{stem}_{int(time.time() * 1000) % 1000000:06d}"
        sequence_id = f"SEQ_{video_id}"
        zip_name = f"{stem}_pose_dataset.zip"
        zip_path = output_dir / zip_name
        frame_count, det_count = write_person_zip(
            zip_path=zip_path,
            video_id=video_id,
            sequence_id=sequence_id,
            subject_id=subject_id,
            total_frames=processed,
            effective_fps=effective_fps,
            fmap=fmap,
            full_w=width,
            full_h=height,
            crop_info=None,
            enable_smoothing=enable_smoothing,
            bundle_video_path=video_path if include_video else None,
            bundle_video_arcname=video_path.name if include_video else None,
            np_mod=np_mod,
        )
        elapsed = max(0.001, time.perf_counter() - t0)
        zip_summaries.append(
            {
                "fileName": video_path.name,
                "zipName": zip_name,
                "zipSizeBytes": zip_path.stat().st_size,
                "frameCount": frame_count,
                "detectedFrameCount": det_count,
                "elapsedSec": round(elapsed, 2),
                "avgFps": round(frame_count / elapsed, 1),
                "decoderMode": decoder_mode,
            }
        )
    else:
        selected_people = stitch_and_select_tracks(
            track_records=track_records,
            total_frames=processed,
            max_people=max_people,
            min_presence=min_presence,
            np_mod=np_mod,
        )

        with tempfile.TemporaryDirectory(prefix="gpu_crop_") as tmp_dir_str:
            tmp_dir = Path(tmp_dir_str)
            person_crop_infos: list[tuple[int, int, Any, Any] | None] = [None] * len(selected_people)
            person_video_paths: list[Path | None] = [None] * len(selected_people)

            if include_video and crop_person_video and selected_people:
                emit(
                    {
                        "type": "status",
                        "message": f"Đang cắt & mã hóa NVENC (nền) {len(selected_people)} video bám theo người ({video_path.name})...",
                    }
                )
                trajectories: list[tuple[Path, int, int, Any, Any]] = []
                for p_i, fmap in enumerate(selected_people):
                    cw, ch, x0_arr, y0_arr = compute_smooth_crop_trajectory(fmap, processed, width, height, np_mod)
                    out_mp4 = tmp_dir / f"{stem}_P{p_i + 1}.mp4"
                    person_crop_infos[p_i] = (cw, ch, x0_arr, y0_arr)
                    person_video_paths[p_i] = out_mp4
                    trajectories.append((out_mp4, cw, ch, x0_arr, y0_arr))

                render_cropped_person_videos(
                    video_path=video_path,
                    full_w=width,
                    full_h=height,
                    requested_fps=requested_fps,
                    effective_fps=effective_fps,
                    trajectories=trajectories,
                    np_mod=np_mod,
                )

            for p_i, fmap in enumerate(selected_people):
                p_label = f"P{p_i + 1}"
                p_video_id = f"GPU_{stem}_{p_label}_{int(time.time() * 1000) % 1000000:06d}"
                p_seq_id = f"SEQ_{p_video_id}"
                p_subject_id = f"{subject_id}_{p_label}"
                zip_name = f"{stem}_{p_label}_pose_dataset.zip"
                zip_path = output_dir / zip_name

                if include_video:
                    if crop_person_video and person_video_paths[p_i] is not None:
                        bundle_path = person_video_paths[p_i]
                        bundle_name = f"{stem}_{p_label}.mp4"
                    else:
                        bundle_path = video_path
                        bundle_name = video_path.name
                else:
                    bundle_path = None
                    bundle_name = None

                frame_count, det_count = write_person_zip(
                    zip_path=zip_path,
                    video_id=p_video_id,
                    sequence_id=p_seq_id,
                    subject_id=p_subject_id,
                    total_frames=processed,
                    effective_fps=effective_fps,
                    fmap=fmap,
                    full_w=width,
                    full_h=height,
                    crop_info=person_crop_infos[p_i],
                    enable_smoothing=enable_smoothing,
                    bundle_video_path=bundle_path,
                    bundle_video_arcname=bundle_name,
                    np_mod=np_mod,
                )
                elapsed = max(0.001, time.perf_counter() - t0)
                zip_summaries.append(
                    {
                        "fileName": f"{video_path.name} ({p_label})",
                        "zipName": zip_name,
                        "zipSizeBytes": zip_path.stat().st_size,
                        "frameCount": frame_count,
                        "detectedFrameCount": det_count,
                        "elapsedSec": round(elapsed, 2),
                        "avgFps": round(frame_count / elapsed, 1),
                        "decoderMode": decoder_mode,
                        "personLabel": p_label,
                    }
                )

    elapsed = max(0.001, time.perf_counter() - t0)
    smi = query_nvidia_smi()
    first_zip = zip_summaries[0] if zip_summaries else {
        "fileName": video_path.name,
        "zipName": f"{stem}_pose_dataset.zip",
        "zipSizeBytes": 0,
        "frameCount": processed,
        "detectedFrameCount": 0,
        "elapsedSec": round(elapsed, 2),
        "avgFps": round(processed / elapsed, 1),
        "decoderMode": decoder_mode,
    }

    summary = {
        "type": "video_done",
        "videoIndex": video_index,
        "totalVideos": total_videos,
        "fileName": video_path.name,
        "zipName": first_zip["zipName"],
        "zipSizeBytes": first_zip["zipSizeBytes"],
        "frameCount": first_zip["frameCount"],
        "detectedFrameCount": first_zip["detectedFrameCount"],
        "elapsedSec": round(elapsed, 2),
        "avgFps": round(processed / elapsed, 1),
        "decoderMode": decoder_mode,
        "peopleCount": len(zip_summaries),
        "zips": zip_summaries,
        "gpuUtilPercent": smi.get("utilizationGpu", 0),
        "vramUsedMb": smi.get("memoryUsedMb", 0),
        "vramTotalMb": smi.get("memoryTotalMb", 0),
    }
    emit(summary)
    return summary


def process_video_hybrid(
    video_path: Path,
    output_dir: Path,
    yolo_model: Any,
    ort_session: Any,
    ort_input_name: str,
    torch_mod: Any,
    np_mod: Any,
    subject_id: str,
    requested_fps: float | None,
    batch_size: int,
    include_video: bool,
    enable_smoothing: bool,
    max_people: int,
    min_presence: float,
    crop_person_video: bool,
    finalizer_pool: ThreadPoolExecutor | None,
    video_index: int,
    total_videos: int,
) -> Future[dict[str, Any]] | dict[str, Any]:
    t0 = time.perf_counter()
    meta = ffprobe_video_meta(video_path)
    width = meta["width"]
    height = meta["height"]
    source_fps = meta["sourceFps"]
    duration_sec = meta["durationSec"]
    effective_fps = requested_fps if requested_fps and requested_fps > 0 else source_fps
    est_frames = max(1, int(round(duration_sec * effective_fps))) if duration_sec > 0 else max(1, meta["nbFrames"])

    max_side = max(width, height)
    if max_side > 960:
        ratio = 960.0 / float(max_side)
        pipe_w = max(32, int(round(width * ratio / 2.0)) * 2)
        pipe_h = max(32, int(round(height * ratio / 2.0)) * 2)
    else:
        pipe_w, pipe_h = width, height
    frame_bytes = pipe_w * pipe_h * 3

    stem = sanitize_stem(video_path.name)
    is_multi = max_people > 1

    emit(
        {
            "type": "video_start",
            "videoIndex": video_index,
            "totalVideos": total_videos,
            "fileName": video_path.name,
            "width": width,
            "height": height,
            "sourceFps": round(source_fps, 3),
            "targetFps": round(effective_fps, 3),
            "durationSec": round(duration_sec, 3),
            "estimatedFrames": est_frames,
            "zipName": f"{stem}_pose_dataset.zip" if not is_multi else f"{stem}_P1..P{max_people}_pose_dataset.zip",
        }
    )

    processed = 0
    detected_total = 0
    decoder_mode = "NVDEC (CUDA)"
    inv_w = 1.0 / float(pipe_w)
    inv_h = 1.0 / float(pipe_h)

    # For single-person mode: track_records[0] holds the single primary subject
    # For multi-person mode: track_records[track_id] holds each tracked person
    track_records: dict[int, dict[int, tuple[tuple[float, float, float, float], Any, Any, Any]]] = {}

    def run_pass(use_cuda_decode: bool) -> bool:
        nonlocal processed, detected_total, decoder_mode
        decoder_mode = "NVDEC (CUDA)" if use_cuda_decode else "FFmpeg sequential -> GPU CUDA"
        track_records.clear()
        processed = 0
        detected_total = 0

        # Fresh BoT-SORT tracker per video while Stage-1 YOLO runs FULL GPU batching!
        tracker = create_botsort_tracker(effective_fps) if is_multi else None

        proc = open_ffmpeg_reader(
            video_path,
            width,
            height,
            requested_fps,
            use_cuda=use_cuda_decode,
            pipe_width=pipe_w,
            pipe_height=pipe_h,
        )
        assert proc.stdout is not None

        batch_queue: queue.Queue[tuple[list[Any], list[int]] | None] = queue.Queue(maxsize=3)
        read_error: list[BaseException] = []

        def reader_worker() -> None:
            try:
                pipe_imgs: list[Any] = []
                f_ids: list[int] = []
                local_idx = 0
                assert proc.stdout is not None
                while True:
                    raw = proc.stdout.read(frame_bytes)
                    if not raw or len(raw) < frame_bytes:
                        break
                    img_bgr = np_mod.frombuffer(raw, dtype=np_mod.uint8).reshape((pipe_h, pipe_w, 3)).copy()
                    pipe_imgs.append(img_bgr)
                    f_ids.append(local_idx)
                    local_idx += 1
                    if len(pipe_imgs) >= batch_size:
                        batch_queue.put((pipe_imgs, f_ids))
                        pipe_imgs = []
                        f_ids = []
                if pipe_imgs:
                    batch_queue.put((pipe_imgs, f_ids))
            except BaseException as exc:
                read_error.append(exc)
            finally:
                batch_queue.put(None)

        reader_thread = threading.Thread(target=reader_worker, daemon=True)
        reader_thread.start()

        last_smi_time = 0.0
        cached_smi: dict[str, Any] = {}

        try:
            while True:
                item = batch_queue.get()
                if item is None:
                    break
                pipe_imgs, f_indices = item

                crop_meta: list[tuple[int, int, int, tuple[float, float, float, float], tuple[float, float, float, float]]] = []

                # Stage 1: ALWAYS run FULL GPU BATCHED YOLO11 Pose FP16 (even in multi-person mode!)
                yolo_results = yolo_model.predict(
                    source=pipe_imgs,
                    device=0,
                    half=True,
                    imgsz=640,
                    conf=0.25,
                    verbose=False,
                    batch=len(pipe_imgs),
                )

                if not is_multi:
                    for i, yres in enumerate(yolo_results):
                        roi = compute_roi_from_yolo_single(yres, pipe_w, pipe_h)
                        if roi is not None:
                            bbox_norm = (0.0, 0.0, 1.0, 1.0)
                            crop_meta.append((f_indices[i], 0, i, bbox_norm, roi))
                else:
                    assert tracker is not None
                    for i, yres in enumerate(yolo_results):
                        people = extract_tracked_people_from_batched_yolo(
                            yres, tracker, pipe_imgs[i], pipe_w, pipe_h
                        )
                        for tid, bbox_norm, roi in people:
                            crop_meta.append((f_indices[i], tid, i, bbox_norm, roi))

                if crop_meta:
                    # GPU affine crop & rotate ALL ROIs in <1ms using F.grid_sample!
                    crops_np = crop_rois_256_gpu(pipe_imgs, crop_meta, pipe_w, pipe_h, torch_mod, np_mod)
                    out_ld, out_flag, out_world = run_blazepose_subbatched(
                        ort_session, ort_input_name, crops_np, np_mod
                    )
                    for k, (f_idx, tid, _pos_i, bbox_norm, roi) in enumerate(crop_meta):
                        if float(out_flag[k, 0]) < 0.5:
                            continue
                        img_xyz, world_xyz, vis = decode_blazepose_entry(
                            out_ld[k], out_world[k], roi, inv_w, inv_h, np_mod
                        )
                        tmap = track_records.setdefault(tid, {})
                        tmap[f_idx] = (bbox_norm, img_xyz, world_xyz, vis)
                        detected_total += 1

                processed += len(pipe_imgs)

                now = time.perf_counter()
                if now - last_smi_time >= 0.5:
                    cached_smi = query_nvidia_smi()
                    last_smi_time = now
                elapsed = max(0.001, now - t0)
                max_pct = 86 if (is_multi and include_video and crop_person_video) else 96
                pct = min(max_pct, max(2, round((processed / max(1, est_frames)) * max_pct)))
                emit(
                    {
                        "type": "progress",
                        "videoIndex": video_index,
                        "totalVideos": total_videos,
                        "fileName": video_path.name,
                        "processedFrames": processed,
                        "estimatedFrames": max(est_frames, processed),
                        "detectedFrames": detected_total,
                        "percent": pct,
                        "fpsThroughput": round(processed / elapsed, 1),
                        "decoderMode": decoder_mode,
                        "gpuUtilPercent": cached_smi.get("utilizationGpu", 0),
                        "vramUsedMb": cached_smi.get("memoryUsedMb", 0),
                        "vramTotalMb": cached_smi.get("memoryTotalMb", 0),
                    }
                )
        finally:
            reader_thread.join(timeout=5)
            try:
                proc.stdout.close()
            except Exception:
                pass
            stderr_text = ""
            try:
                if proc.stderr is not None:
                    stderr_text = proc.stderr.read().decode("utf-8", errors="replace").strip()
                    proc.stderr.close()
            except Exception:
                pass
            ret = proc.wait(timeout=15)

        if read_error:
            raise read_error[0]
        if processed == 0 and ret != 0:
            if use_cuda_decode:
                return False
            raise RuntimeError(f"FFmpeg decode thất bại cho {video_path.name}: {stderr_text[:300]}")
        return True

    ok = run_pass(use_cuda_decode=True)
    if not ok:
        run_pass(use_cuda_decode=False)

    # Hand off NVENC crop + ZIP compression to background thread so GPU immediately starts next video!
    snapshot_tracks = dict(track_records)
    finalize_args = (
        video_path,
        stem,
        width,
        height,
        requested_fps,
        effective_fps,
        output_dir,
        subject_id,
        enable_smoothing,
        include_video,
        is_multi,
        max_people,
        min_presence,
        crop_person_video,
        processed,
        snapshot_tracks,
        decoder_mode,
        t0,
        video_index,
        total_videos,
        np_mod,
    )
    if finalizer_pool is not None:
        return finalizer_pool.submit(finalize_video_job, *finalize_args)
    return finalize_video_job(*finalize_args)


def main() -> int:
    parser = argparse.ArgumentParser(description="Photo Lab Local GPU Batch Pose Extractor (33-point 3D CUDA)")
    parser.add_argument("--probe", action="store_true", help="Probe GPU/CUDA environment and exit.")
    parser.add_argument("--inputs", nargs="*", default=[], help="Input video paths.")
    parser.add_argument("--output-dir", default="", help="Directory to write per-video/per-person ZIP files.")
    parser.add_argument("--subject-id", default="GPU_BATCH", help="subject_id for CSV output.")
    parser.add_argument("--fps", type=float, default=0.0, help="Target FPS (0 = keep source FPS).")
    parser.add_argument("--batch-size", type=int, default=32, help="GPU inference batch size.")
    parser.add_argument(
        "--model",
        default="blazepose-full-cuda",
        help="Model: blazepose-full-cuda (default, 33pt 3D) or blazepose-lite-cuda",
    )
    parser.add_argument(
        "--roi-model",
        default="yolo11l-pose.pt",
        help="Stage-1 ROI detector: yolo11l-pose.pt (default), yolo11m-pose.pt, yolo11s-pose.pt",
    )
    parser.add_argument("--max-people", type=int, default=1, help="Max tracked people per video (1..8).")
    parser.add_argument("--min-presence", type=float, default=0.15, help="Min presence ratio (0.05..0.8) for multi-person.")
    parser.add_argument("--no-crop-person-video", action="store_true", help="Keep full video instead of smooth person-following crop.")
    parser.add_argument("--no-include-video", action="store_true", help="Do not bundle video into ZIP.")
    parser.add_argument("--no-smooth", action="store_true", help="Disable One-Euro temporal filter.")
    args = parser.parse_args()

    probe = probe_environment()
    if args.probe:
        print(json.dumps(probe, ensure_ascii=False))
        return 0 if probe["available"] else 2

    if not probe["available"]:
        emit({"type": "error", "message": probe.get("reason") or "Không có card GPU NVIDIA hỗ trợ CUDA."})
        return 2

    if not args.inputs or not args.output_dir:
        emit({"type": "error", "message": "Thiếu danh sách video hoặc thư mục output."})
        return 1

    register_torch_cuda_dlls()
    import cv2  # type: ignore
    import numpy as np  # type: ignore
    import onnxruntime as ort  # type: ignore
    import torch  # type: ignore
    from ultralytics import YOLO  # type: ignore

    if not torch.cuda.is_available():
        emit({"type": "error", "message": "CUDA không khả dụng. Đã dừng (không fallback CPU)."})
        return 2

    torch.backends.cudnn.benchmark = True

    model_choice = args.model if args.model in ALLOWED_MODELS else "blazepose-full-cuda"
    bp_variant = "lite" if model_choice == "blazepose-lite-cuda" else "full"
    roi_model_name = args.roi_model if args.roi_model in ALLOWED_ROI_MODELS else "yolo11l-pose.pt"
    max_people = max(1, min(8, int(args.max_people)))
    min_presence = max(0.05, min(0.80, float(args.min_presence)))
    crop_person_video = not args.no_crop_person_video

    mode_note = f"Đa người (tối đa {max_people} người/video)" if max_people > 1 else "1 người"
    emit(
        {
            "type": "status",
            "message": f"Đang nạp Hybrid CUDA FP16 ({mode_note} · {roi_model_name} + BlazePose {bp_variant.upper()} FP16) lên {probe['gpuName']}...",
            "gpuName": probe["gpuName"],
            "vramTotalMb": probe["vramTotalMb"],
        }
    )

    weights_cache_dir = Path("logs/gpu-batch-weights")
    weights_cache_dir.mkdir(parents=True, exist_ok=True)
    yolo_weights = weights_cache_dir / roi_model_name
    yolo_model = YOLO(str(yolo_weights))

    onnx_path = ensure_blazepose_onnx(bp_variant)
    sess_opts = ort.SessionOptions()
    sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    ort_session = ort.InferenceSession(
        str(onnx_path),
        sess_options=sess_opts,
        providers=["CUDAExecutionProvider"],
    )
    if "CUDAExecutionProvider" not in ort_session.get_providers():
        emit({"type": "error", "message": "Không khởi tạo được CUDAExecutionProvider cho BlazePose ONNX (từ chối CPU)."})
        return 2
    ort_input_name = ort_session.get_inputs()[0].name

    # Pre-warm both Stage-1 YOLO11 CUDA & Stage-2 BlazePose ONNX FP16 CUDA
    dummy_img = np.zeros((640, 640, 3), dtype=np.uint8)
    yolo_model.predict(source=[dummy_img], device=0, half=True, imgsz=640, verbose=False)
    dummy_crop = np.zeros((2, BLAZEPOSE_INPUT_SIZE, BLAZEPOSE_INPUT_SIZE, 3), dtype=np.float32)
    ort_session.run(["Identity", "Identity_1", "Identity_4"], {ort_input_name: dummy_crop})

    output_dir = Path(args.output_dir)
    requested_fps = args.fps if args.fps > 0 else None
    batch_size = max(1, min(64, int(args.batch_size)))
    include_video = not args.no_include_video
    enable_smoothing = not args.no_smooth

    results: list[dict[str, Any]] = []
    pending_futures: list[Future[dict[str, Any]]] = []
    input_paths = [Path(p) for p in args.inputs]

    with ThreadPoolExecutor(max_workers=1) as finalizer_pool:
        for idx, vp in enumerate(input_paths):
            if not vp.exists():
                emit({"type": "error", "message": f"Không tìm thấy video: {vp.name}"})
                return 1
            res = process_video_hybrid(
                video_path=vp,
                output_dir=output_dir,
                yolo_model=yolo_model,
                ort_session=ort_session,
                ort_input_name=ort_input_name,
                torch_mod=torch,
                np_mod=np,
                subject_id=args.subject_id.strip() or "GPU_BATCH",
                requested_fps=requested_fps,
                batch_size=batch_size,
                include_video=include_video,
                enable_smoothing=enable_smoothing,
                max_people=max_people,
                min_presence=min_presence,
                crop_person_video=crop_person_video,
                finalizer_pool=finalizer_pool,
                video_index=idx + 1,
                total_videos=len(input_paths),
            )
            if isinstance(res, Future):
                pending_futures.append(res)
            else:
                results.append(res)

        for fut in pending_futures:
            results.append(fut.result())

    emit(
        {
            "type": "done",
            "totalVideos": len(results),
            "results": results,
            "gpuName": probe["gpuName"],
        }
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
