"""Generates a valid ONNX (opset 13, IR v7) 16->6 Gemm+Softmax recommender model
and verifies it with onnxruntime. Zero external dependencies beyond stdlib + onnxruntime."""
import os
import struct

def varint(n: int) -> bytes:
    out = bytearray()
    while n > 0x7F:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    out.append(n)
    return bytes(out)

def field_varint(num: int, val: int) -> bytes:
    return varint((num << 3) | 0) + varint(val)

def field_bytes(num: int, data: bytes) -> bytes:
    return varint((num << 3) | 2) + varint(len(data)) + data

def field_str(num: int, s: str) -> bytes:
    return field_bytes(num, s.encode('utf-8'))

def make_tensor(name: str, dims: list[int], floats: list[float]) -> bytes:
    b = bytearray()
    for d in dims:
        b += field_varint(1, d)  # dims
    b += field_varint(2, 1)      # data_type = FLOAT (1)
    b += field_str(8, name)      # name
    raw = struct.pack('<' + 'f' * len(floats), *floats)
    b += field_bytes(9, raw)     # raw_data
    return bytes(b)

def make_value_info(name: str, dims: list[int]) -> bytes:
    shape_proto = b''.join(field_bytes(1, field_varint(1, d)) for d in dims)
    tensor_type = field_varint(1, 1) + field_bytes(2, shape_proto)  # elem_type=FLOAT, shape
    type_proto = field_bytes(1, tensor_type)
    return field_str(1, name) + field_bytes(2, type_proto)

def make_attr_int(name: str, val: int) -> bytes:
    return field_str(1, name) + field_varint(3, val) + field_varint(20, 2)  # type=INT (2)

def make_node(op_type: str, inputs: list[str], outputs: list[str], attrs: list[bytes] = None) -> bytes:
    b = bytearray()
    for inp in inputs:
        b += field_str(1, inp)
    for out in outputs:
        b += field_str(2, out)
    b += field_str(4, op_type)
    for a in (attrs or []):
        b += field_bytes(5, a)
    return bytes(b)

# 16 image features:
# [0] R_mean, [1] G_mean, [2] B_mean, [3] luminance, [4] saturation,
# [5] warm_ratio, [6] cool_ratio, [7] green_ratio, [8] red_ratio, [9] gold_ratio,
# [10] dark_ratio, [11] bright_ratio, [12] edge_density, [13] contrast,
# [14] aspect_landscape, [15] center_focus
#
# 6 convention recommendation categories:
# 0: tea_heritage (茶艺与潮州文化)
# 1: culinary (潮汕非遗美食)
# 2: tech_ai (红头船AI与科技展区)
# 3: business_trade (马来西亚潮商商贸对接)
# 4: arts_opera (潮剧潮乐与才艺表演)
# 5: tourism_walk (半日游与双威礼宾观光)
WEIGHTS = [
    # 0: tea_heritage — warm/earth/green tea/moderate contrast
    [0.6, 0.9, 0.1, 0.3, 0.2, 0.9, -0.4, 1.4, 0.2, 0.9, 0.2, 0.1, 0.3, 0.2, 0.1, 0.5],
    # 1: culinary — high warm, high red/gold, high saturation
    [1.2, 0.5, -0.4, 0.4, 1.3, 1.5, -0.8, 0.2, 1.1, 1.4, -0.2, 0.4, 0.4, 0.5, 0.2, 0.4],
    # 2: tech_ai — cool blue/cyan, high edge density, dark/high contrast
    [-0.5, 0.3, 1.5, 0.1, 0.4, -0.9, 1.8, -0.2, -0.4, -0.3, 1.0, 0.2, 1.3, 1.1, 0.5, 0.2],
    # 3: business_trade — balanced neutral, clean bright, architectural edges
    [0.2, 0.2, 0.5, 0.9, -0.7, -0.2, 0.4, -0.3, -0.2, 0.3, 0.3, 1.1, 0.9, 0.6, 0.6, 0.3],
    # 4: arts_opera — crimson red, gold, dramatic dark contrast
    [1.3, -0.1, 0.3, -0.2, 1.1, 0.8, -0.2, -0.5, 1.8, 1.3, 0.9, -0.2, 0.5, 1.0, -0.2, 0.8],
    # 5: tourism_walk — bright sky/green outdoor, landscape aspect
    [0.1, 1.1, 1.1, 1.1, 0.6, 0.2, 0.9, 1.5, -0.3, 0.2, -0.6, 1.2, 0.6, 0.3, 1.2, -0.1],
]
BIAS = [0.15, 0.10, 0.12, 0.08, 0.10, 0.10]

# Flatten W as [16, 6] for MatMul(X[1,16], W[16,6]) + B[6]
W_flat = []
for f_idx in range(16):
    for c_idx in range(6):
        W_flat.append(WEIGHTS[c_idx][f_idx])

graph = bytearray()
graph += field_bytes(1, make_node('MatMul', ['features', 'W'], ['mm_out']))
graph += field_bytes(1, make_node('Add', ['mm_out', 'B'], ['logits']))
graph += field_bytes(1, make_node('Softmax', ['logits'], ['probabilities'], [make_attr_int('axis', 1)]))
graph += field_str(2, 'TeochewImageRecommender')
graph += field_bytes(5, make_tensor('W', [16, 6], W_flat))
graph += field_bytes(5, make_tensor('B', [6], BIAS))
graph += field_bytes(11, make_value_info('features', [1, 16]))
graph += field_bytes(12, make_value_info('probabilities', [1, 6]))

opset = field_str(1, '') + field_varint(2, 13)
model = (
    field_varint(1, 7) +  # ir_version = 7
    field_str(2, 'teochew2027-builder') +
    field_bytes(7, bytes(graph)) +
    field_bytes(8, opset)
)

out_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'public', 'models')
os.makedirs(out_dir, exist_ok=True)
out_path = os.path.join(out_dir, 'teochew_recommender.onnx')
with open(out_path, 'wb') as f:
    f.write(model)

import onnxruntime as ort
import numpy as np
sess = ort.InferenceSession(out_path, providers=['CPUExecutionProvider'])
sample = np.array([[0.2, 0.3, 0.85, 0.35, 0.5, 0.1, 0.8, 0.1, 0.1, 0.1, 0.6, 0.2, 0.7, 0.7, 0.8, 0.5]], dtype=np.float32)
probs = sess.run(['probabilities'], {'features': sample})[0][0]
print(f'ONNX_MODEL_OK: {out_path} ({len(model)} bytes), probs={[round(float(x), 4) for x in probs]}, sum={round(float(probs.sum()), 4)}')
