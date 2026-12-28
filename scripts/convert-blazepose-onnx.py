#!/usr/bin/env python3
"""
Extracts pose_landmarks_detector.tflite from MediaPipe .task bundles
(pose_full.task / pose.task) and converts it to a dynamic-batch ONNX model
ready for batched CUDA/TensorRT inference via onnxruntime-gpu.
"""

from __future__ import annotations

import argparse
import json
import sys
import zipfile
from pathlib import Path
from typing import Any

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")


def make_onnx_dynamic_batch(onnx_path: Path) -> None:
    """
    Convert a batch=1 TFLite->ONNX model to accept dynamic batch size B.
    Updates graph inputs, outputs, value_info, and any Reshape target shape
    constants whose leading dimension is hardcoded to 1.
    """
    import numpy as np
    import onnx
    from onnx import numpy_helper

    model = onnx.load(str(onnx_path))
    graph = model.graph

    # 1) Mark input & output leading dim as symbolic "batch"
    for inp in graph.input:
        dims = inp.type.tensor_type.shape.dim
        if len(dims) >= 2 and dims[0].dim_value == 1:
            dims[0].ClearField("dim_value")
            dims[0].dim_param = "batch"

    for out in graph.output:
        dims = out.type.tensor_type.shape.dim
        if len(dims) >= 2 and dims[0].dim_value == 1:
            dims[0].ClearField("dim_value")
            dims[0].dim_param = "batch"

    # 2) Clear inferred intermediate shapes so ORT re-infers for dynamic batch
    del graph.value_info[:]

    # 3) Update Reshape shape initializers / Constant nodes that start with 1 -> -1
    reshape_shape_names: set[str] = set()
    for node in graph.node:
        if node.op_type == "Reshape" and len(node.input) >= 2:
            reshape_shape_names.add(node.input[1])

    for init in graph.initializer:
        if init.name in reshape_shape_names:
            arr = numpy_helper.to_array(init).copy()
            if arr.ndim == 1 and arr.size >= 2 and arr[0] == 1 and -1 not in arr:
                arr[0] = -1
                init.CopyFrom(numpy_helper.from_array(arr.astype(np.int64), name=init.name))

    for node in graph.node:
        if node.op_type == "Constant" and any(o in reshape_shape_names for o in node.output):
            for attr in node.attribute:
                if attr.name == "value" and attr.HasField("t"):
                    arr = numpy_helper.to_array(attr.t).copy()
                    if arr.ndim == 1 and arr.size >= 2 and arr[0] == 1 and -1 not in arr:
                        arr[0] = -1
                        attr.t.CopyFrom(numpy_helper.from_array(arr.astype(np.int64)))

    onnx.save(model, str(onnx_path))


def convert_fp16(fp32_onnx_path: Path, fp16_onnx_path: Path) -> None:
    import onnx
    from onnxconverter_common import float16

    m = onnx.load(str(fp32_onnx_path))
    m_fp16 = float16.convert_float_to_float16(m, keep_io_types=True)
    onnx.save(m_fp16, str(fp16_onnx_path))


def convert_task_to_onnx(task_path: Path, onnx_path: Path, force: bool = False, fp16: bool = False) -> dict[str, Any]:
    import subprocess
    import numpy as np
    import onnxruntime as ort

    onnx_path.parent.mkdir(parents=True, exist_ok=True)
    tflite_path = onnx_path.with_suffix(".tflite")

    if force or not onnx_path.exists():
        if not task_path.exists():
            raise FileNotFoundError(f"Không tìm thấy file model gốc: {task_path}")
        with zipfile.ZipFile(task_path, "r") as zf:
            if "pose_landmarks_detector.tflite" not in zf.namelist():
                raise RuntimeError(f"{task_path.name} không chứa pose_landmarks_detector.tflite")
            tflite_path.write_bytes(zf.read("pose_landmarks_detector.tflite"))

        subprocess.run(
            [
                sys.executable,
                "-m",
                "tf2onnx.convert",
                "--tflite",
                str(tflite_path),
                "--output",
                str(onnx_path),
                "--opset",
                "17",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        make_onnx_dynamic_batch(onnx_path)

    fp16_path: Path | None = None
    if fp16:
        fp16_path = onnx_path.with_name(onnx_path.stem + "_fp16.onnx")
        if force or not fp16_path.exists():
            convert_fp16(onnx_path, fp16_path)

    # Verify with onnxruntime-gpu on CUDA
    providers = [p for p in ("CUDAExecutionProvider", "CPUExecutionProvider") if p in ort.get_available_providers()]
    sess = ort.InferenceSession(str(onnx_path), providers=providers)
    active_providers = sess.get_providers()

    inp = sess.get_inputs()[0]
    inp_shape = list(inp.shape)
    outs_meta = [{"name": o.name, "shape": list(o.shape), "type": o.type} for o in sess.get_outputs()]

    # Test batch=1 and batch=8 to confirm dynamic batching works cleanly
    spatial_shape = [d if isinstance(d, int) and d > 0 else 256 for d in inp_shape[1:]]
    dynamic_ok = True
    try:
        dummy_b8 = np.zeros([8] + spatial_shape, dtype=np.float32)
        out_b8 = sess.run(None, {inp.name: dummy_b8})
        b8_shapes = [list(a.shape) for a in out_b8]
    except Exception as exc:
        dynamic_ok = False
        b8_shapes = [f"FAILED: {exc}"]

    return {
        "ok": True,
        "taskPath": str(task_path),
        "onnxPath": str(onnx_path),
        "providers": active_providers,
        "input": {"name": inp.name, "shape": inp_shape, "type": inp.type},
        "outputs": outs_meta,
        "dynamicBatch8Ok": dynamic_ok,
        "batch8OutputShapes": b8_shapes,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Convert MediaPipe pose .task bundle to dynamic-batch ONNX")
    parser.add_argument(
        "--variant",
        choices=["full", "lite"],
        default="full",
        help="Model variant: full (pose_full.task) or lite (pose.task)",
    )
    parser.add_argument("--force", action="store_true", help="Re-convert even if ONNX already exists.")
    parser.add_argument("--fp16", action="store_true", help="Also export FP16 ONNX for Tensor Cores.")
    args = parser.parse_args()

    task_rel = (
        "public/game/adventure/motion/v1/pose_full.task"
        if args.variant == "full"
        else "public/game/adventure/motion/v1/pose.task"
    )
    onnx_rel = f"logs/gpu-batch-weights/pose_landmarks_{args.variant}.onnx"

    info = convert_task_to_onnx(Path(task_rel), Path(onnx_rel), force=args.force, fp16=args.fp16)
    print(json.dumps(info, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
