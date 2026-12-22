"""Weights of src/voice/model.js from Silero VAD v6 (MIT, Silero Team):

    python scripts/voice-model.py silero_vad_v6.onnx

Needs numpy and onnx. Convolutions are stored time first (outputs x time x
inputs), in the order of SHAPES in model.js, as float16.
"""
import sys
import numpy as np
import onnx
from onnx import numpy_helper

model = onnx.load(sys.argv[1])
W = {t.name: numpy_helper.to_array(t) for t in model.graph.initializer}
parts = []
for i in range(4):
    parts += [W[f"encoder.conv_layers.{i}.weight"].transpose(0, 2, 1), W[f"encoder.conv_layers.{i}.bias"]]
bias = W["onnx::LSTM_211"][0]
parts += [W["onnx::LSTM_209"], W["onnx::LSTM_210"], bias[:512] + bias[512:], W["decoder.conv1d.weight"], W["decoder.conv1d.bias"]]
np.concatenate([p.ravel() for p in parts]).astype("<f2").tofile("src/voice/silero-v6.f16")
