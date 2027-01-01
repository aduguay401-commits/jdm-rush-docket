"""Find text regions locally. Read one image via stdin. Return geometry only."""
import json
import sys
from importlib.util import find_spec
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort


def detect(data):
    cv2.setNumThreads(1)
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    h, w = image.shape[:2]
    if min(h, w) < 150 or w * h > 12_000_000 or max(h, w) > min(h, w) * 3:
        raise ValueError()
    model = Path(find_spec("rapidocr_onnxruntime").origin).parent / "models/ch_PP-OCRv4_det_infer.onnx"
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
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
    return {"width": w, "height": h, "boxes": boxes}


if __name__ == "__main__":
    try:
        print(json.dumps(detect(sys.stdin.buffer.read(5_000_001))))
    except Exception:
        sys.exit(1)
