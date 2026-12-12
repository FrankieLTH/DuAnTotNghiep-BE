# [VIVI-LOCKED] Bộ nhận diện nhiều chủ đề nội quy trong cùng câu hỏi.

import torch
from torch import nn

from router import FEATURE_COUNT, feature_vector


def policy_classifier(label_count, hidden_size):
    if not hidden_size:
        return nn.Linear(FEATURE_COUNT, label_count)
    return nn.Sequential(
        nn.Linear(FEATURE_COUNT, hidden_size),
        nn.ReLU(),
        nn.Dropout(0.10),
        nn.Linear(hidden_size, label_count),
    )


class PolicyRouter:
    def __init__(self, checkpoint):
        self.labels = checkpoint["labels"]
        self.threshold = checkpoint["threshold"]
        self.ungated_threshold = checkpoint["ungated_threshold"]
        self.model = policy_classifier(len(self.labels), checkpoint["hidden_size"])
        self.model.load_state_dict(checkpoint["state_dict"])
        self.model.eval()

    @classmethod
    def load(cls, path):
        return cls(torch.load(path, map_location="cpu", weights_only=True))

    @torch.inference_mode()
    def scores(self, messages):
        inputs = torch.stack([feature_vector(message) for message in messages])
        return self.model(inputs).sigmoid().tolist()
