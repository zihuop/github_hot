#!/usr/bin/env python3
"""生成 1024x1024 应用图标（不依赖 PIL，直接写 PNG）。"""
import struct
import zlib

S = 1024


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def in_round_rect(x, y, pad, radius):
    if x < pad or y < pad or x > S - 1 - pad or y > S - 1 - pad:
        return False
    cx = min(max(x, pad + radius), S - 1 - pad - radius)
    cy = min(max(y, pad + radius), S - 1 - pad - radius)
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2


def bars(x, y):
    """三根递增的柱子，做成“趋势”的意象（底部对齐，居中）"""
    spec = [(291, 512, 712), (457, 412, 712), (623, 300, 712)]
    w = 110
    for bx, top, bottom in spec:
        x0, x1 = bx, bx + w
        if not (x0 <= x <= x1 and top <= y <= bottom):
            continue
        # 圆角柱：两端做 30px 圆角
        r = 30
        cx = min(max(x, x0 + r), x1 - r)
        cy = min(max(y, top + r), bottom - r)
        if (x - cx) ** 2 + (y - cy) ** 2 <= r ** 2:
            return True
    return False


rows = []
for y in range(S):
    row = bytearray([0])
    for x in range(S):
        if not in_round_rect(x, y, 30, 200):
            row += bytes((0, 0, 0, 0))
            continue
        t = (x + y) / (2.0 * S)
        base = lerp((26, 30, 38), (14, 16, 20), t)  # 深色底
        if bars(x, y):
            g = (y - 380) / 320.0
            col = lerp((255, 138, 92), (122, 90, 248), max(0.0, min(1.0, g)))
            row += bytes((col[0], col[1], col[2], 255))
        else:
            row += bytes((base[0], base[1], base[2], 255))
    rows.append(bytes(row))

raw = b"".join(rows)


def chunk(tag, data):
    return (
        struct.pack(">I", len(data))
        + tag
        + data
        + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


png = b"\x89PNG\r\n\x1a\n"
png += chunk(b"IHDR", struct.pack(">IIBBBBB", S, S, 8, 6, 0, 0, 0))
png += chunk(b"IDAT", zlib.compress(raw, 9))
png += chunk(b"IEND", b"")

open("app-icon.png", "wb").write(png)
print("wrote app-icon.png", len(png), "bytes")
