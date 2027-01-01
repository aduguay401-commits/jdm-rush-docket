"""Find plate and text regions locally. Read one image via stdin. Return geometry only."""
import hashlib
import json
import os
import sys
from importlib.util import find_spec
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort


PLATE_MODEL_SHA256 = "2b878b38d9aa07b6ddc3ea75c4ffcb39869bc5c218e0a14002f60ab2f7b0be9a"


def plates(image, options):
    # Load verified bytes, never download weights in a worker handling client data.
    path = Path(os.environ["WEEKLY_PLATE_MODEL"])
    if not path.is_absolute() or path.stat().st_size != 28_612_350:
        raise ValueError()
    model = path.read_bytes()
    if hashlib.sha256(model).hexdigest() != PLATE_MODEL_SHA256:
        raise ValueError()
    session = ort.InferenceSession(model, options, providers=["CPUExecutionProvider"])
    h, w = image.shape[:2]
    scale = 608 / max(w, h)
    width, height = round(w * scale), round(h * scale)
    dx, dy = (608 - width) // 2, (608 - height) // 2
    frame = np.full((608, 608, 3), 114, dtype=np.uint8)
    frame[dy:dy+height, dx:dx+width] = cv2.resize(image, (width, height))
    tensor = frame[:, :, ::-1].transpose(2, 0, 1)[None].astype(np.float32) / 255
    result = session.run(None, {"images": tensor})[0]
    if result.ndim != 2 or result.shape[1] != 7 or not np.isfinite(result).all():
        raise ValueError()
    boxes = []
    for batch, left, top, right, bottom, label, confidence in result.tolist():
        if batch or label or not 0 <= confidence <= 1:
            raise ValueError()
        if confidence < .30:
            continue
        # Include the frame, where dealer names can sit outside the plate.
        pad = max(4, (bottom - top) * .15)
        boxes.append([max(0, int((left - dx - pad) * w / width)),
                      max(0, int((top - dy - pad) * h / height)),
                      min(w, int((right - dx + pad) * w / width) + 1),
                      min(h, int((bottom - dy + pad) * h / height) + 1)])
    return boxes


def detect(data, mode):
    cv2.setNumThreads(1)
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    h, w = image.shape[:2]
    if min(h, w) < 150 or w * h > 12_000_000 or max(h, w) > min(h, w) * 3:
        raise ValueError()
    model = Path(find_spec("rapidocr_onnxruntime").origin).parent / "models/ch_PP-OCRv4_det_infer.onnx"
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    if mode not in ("initial", "rescan"):
        raise ValueError()
    identified = plates(image, options) if mode == "initial" else []
    session = ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])
    boxes = []
    # Small plate lettering and distant signage can disappear at a single scale.
    for size in (768, 1152, 1280):
        scale = size / max(w, h)
        across, down = (round(dim * scale / 32) * 32 for dim in (w, h))
        resized = cv2.resize(image, (across, down)).astype(np.float32) / 255
        pixels = (resized - np.float32([.485, .456, .406])) / np.float32([.229, .224, .225])
        scores = session.run(None, {session.get_inputs()[0].name: pixels.transpose(2, 0, 1)[None]})[0][0, 0]
        if scores.shape != (down, across) or not np.isfinite(scores).all():
            raise ValueError()
        _, _, areas, _ = cv2.connectedComponentsWithStats((scores > .20).astype(np.uint8))
        for x, y, width, height, area in areas[1:].tolist():
            if area < 6 or (size == 1280 and max(width, height) < 0.05 * size):
                continue
            # The detector highlights the centers of strokes. Cover the full
            # label with a margin, then rescan the actual encoded output.
            margin = max(8, min(height, width) * 1.15)
            boxes.append([max(0, int((x - margin) * w / across)),
                          max(0, int((y - margin) * h / down)),
                          min(w, int((x + width + margin) * w / across) + 1),
                          min(h, int((y + height + margin) * h / down) + 1)])
            if len(boxes) > 64:
                raise ValueError()
    # Text-like shapes can be wheels, hubs or windows. Withhold ambiguous
    # photos unless a separate plate detection accounts for the region.
    for left, top, right, bottom in boxes:
        bw, bh = right - left, bottom - top
        broad = top > h * .25 and (bh > h * .12 or bw * bh > w * h * .015)
        compact = top > h * .60 and bh > h * .045 and bw < bh * 1.25
        if (broad or compact) and not any(
                a < (left + right) / 2 < c and b < (top + bottom) / 2 < d
                for a, b, c, d in identified):
            raise ValueError()
    return {"width": w, "height": h, "text": boxes, "plates": identified, "mode": mode}


if __name__ == "__main__":
    try:
        print(json.dumps(detect(sys.stdin.buffer.read(1_500_001), sys.argv[1])))
    except Exception:
        sys.exit(1)
