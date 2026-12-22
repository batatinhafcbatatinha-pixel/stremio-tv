"""Halves an ONNX model for the TV package without changing its graph:

    python scripts/pack-model.py model.onnx src/faces/model.pack

The float32 weights of 1 KB and more become float16; src/faces/unpack.js puts
the original file back together (same size, weights rounded to float16).
Layout: u32 header length, JSON header { size, runs: [[offset, floats]] },
the float16 of every run, then the other bytes in order. Needs numpy only.
"""
import json
import struct
import sys
import numpy as np

data = open(sys.argv[1], "rb").read()


def varint(p):
    value = shift = 0
    while True:
        byte = data[p]
        p += 1
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value, p


def fields(p, end):
    while p < end:
        key, p = varint(p)
        kind = key & 7
        if kind == 0:
            value, p = varint(p)
            yield key >> 3, value, None
        elif kind == 2:
            size, p = varint(p)
            yield key >> 3, p, p + size
            p += size
        else:
            size = {1: 8, 5: 4}[kind]
            yield key >> 3, p, p + size
            p += size


runs = []
graph = next((a, b) for n, a, b in fields(0, len(data)) if n == 7)
for n, a, b in fields(*graph):
    if n != 5:  # initializer
        continue
    tensor = list(fields(a, b))
    if next((v for k, v, _ in tensor if k == 2), None) != 1:  # float32
        continue
    for k, v, e in tensor:
        if k in (4, 9) and e is not None and e - v >= 1024:
            runs.append((v, (e - v) // 4))
runs.sort()
halves, rest, at = [], [], 0
for offset, count in runs:
    rest.append(data[at:offset])
    halves.append(np.frombuffer(data, "<f4", count, offset).astype("<f2").tobytes())
    at = offset + count * 4
rest.append(data[at:])
header = json.dumps({"size": len(data), "runs": runs}, separators=(",", ":")).encode()
header += b" " * (-len(header) % 4)
with open(sys.argv[2], "wb") as out:
    out.write(struct.pack("<I", len(header)) + header + b"".join(halves) + b"".join(rest))
