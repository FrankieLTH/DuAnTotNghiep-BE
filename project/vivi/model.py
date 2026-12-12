# ============================================================================
# [VIVI-LOCKED] Khu vực code thuộc về AI Vivi (xem docs/VIVI-PLAN.md).
# KHÔNG chỉnh sửa, xóa hoặc sử dụng nếu không làm theo VIVI-PLAN.md.
# ============================================================================

import json
import math
import re
from pathlib import Path

import torch
from tokenizers import Tokenizer, decoders, models, normalizers, pre_tokenizers, trainers
from torch import nn
from torch.nn.utils.rnn import pack_padded_sequence, pad_packed_sequence


PAD, BOS, EOS, UNK = "<pad>", "<bos>", "<eos>", "<unk>"
REFERENCE = re.compile(r"\[\[([a-z][a-z_0-9]*)\]\]")


def serialize_input(scenario, fields):
    facts = json.dumps(fields.get("facts", {}), ensure_ascii=False, sort_keys=True)
    missing = ", ".join(sorted(fields.get("missing", [])))
    return (
        f"Tác vụ: {fields['task']}\n"
        f"Tình huống: {scenario}\n"
        f"Cần hỏi: {missing}\n"
        f"Dữ kiện: {facts}\n"
        f"Khách: {fields['message'].strip()}"
    )


def conditioning_inputs(config, scenario, fields):
    scenario_id = config.get("scenario_ids", {}).get(scenario, 0)
    available = fields.get("facts", {})
    references = [float(key in available) for key in config.get("reference_keys", [])]
    return scenario_id, references


def train_tokenizer(rows, vocab_size):
    references = sorted({tag.group() for row in rows for tag in REFERENCE.finditer(row["target"])})
    tokenizer = Tokenizer(models.BPE(unk_token=UNK))
    tokenizer.normalizer = normalizers.NFC()
    tokenizer.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
    tokenizer.decoder = decoders.ByteLevel()
    trainer = trainers.BpeTrainer(
        vocab_size=vocab_size,
        min_frequency=2,
        initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
        special_tokens=[PAD, BOS, EOS, UNK, *references],
        show_progress=False,
    )

    def corpus():
        for row in rows:
            yield serialize_input(row["scenario"], row["input"])
            yield row["target"]

    tokenizer.train_from_iterator(corpus(), trainer=trainer, length=2 * len(rows))
    return tokenizer


class ViviModel(nn.Module):
    def __init__(self, vocab_size, padding_id, embedding_size, hidden_size, scenario_count=0, reference_count=0):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, embedding_size, padding_idx=padding_id)
        self.encoder = nn.GRU(embedding_size, hidden_size, batch_first=True)
        self.scenario_embedding = nn.Embedding(scenario_count, 24, padding_idx=0) if scenario_count else None
        condition_size = (24 + reference_count) if scenario_count else 0
        self.decoder = nn.GRU(embedding_size + condition_size, hidden_size, batch_first=True)
        self.attention_keys = nn.Linear(hidden_size, hidden_size, bias=False)
        self.output = nn.Linear(2 * hidden_size, vocab_size)
        self.attention_scale = math.sqrt(hidden_size)

    def encode(self, source, lengths):
        packed = pack_padded_sequence(
            self.embedding(source), lengths.cpu(), batch_first=True, enforce_sorted=False
        )
        memory, hidden = self.encoder(packed)
        memory, _ = pad_packed_sequence(memory, batch_first=True)
        positions = torch.arange(memory.size(1), device=source.device)
        keep = positions.unsqueeze(0) < lengths.to(source.device).unsqueeze(1)
        return memory, self.attention_keys(memory), keep, hidden

    def conditioning(self, scenarios, references):
        if self.scenario_embedding is None:
            return None
        return torch.cat((self.scenario_embedding(scenarios), references), dim=-1)

    def decode(self, inputs, hidden, memory, keys, keep, condition):
        embedded = self.embedding(inputs)
        if condition is not None:
            embedded = torch.cat((embedded, condition.unsqueeze(1).expand(-1, inputs.size(1), -1)), dim=-1)
        decoded, hidden = self.decoder(embedded, hidden)
        weights = torch.bmm(decoded, keys.transpose(1, 2)) / self.attention_scale
        weights = weights.masked_fill(~keep.unsqueeze(1), float("-inf")).softmax(dim=-1)
        context = torch.bmm(weights, memory)
        return self.output(torch.cat((decoded, context), dim=-1)), hidden

    def forward(self, source, lengths, decoder_input, scenarios, references):
        memory, keys, keep, hidden = self.encode(source, lengths)
        condition = self.conditioning(scenarios, references)
        logits, _ = self.decode(decoder_input, hidden, memory, keys, keep, condition)
        return logits


@torch.inference_mode()
def generate_reply(model, tokenizer, config, scenario, fields):
    eos = tokenizer.token_to_id(EOS)
    bos = tokenizer.token_to_id(BOS)
    excluded = [tokenizer.token_to_id(PAD), bos, tokenizer.token_to_id(UNK)]
    ids = tokenizer.encode(serialize_input(scenario, fields)).ids + [eos]
    if len(ids) > config["max_input_tokens"]:
        raise ValueError(f"Input exceeds {config['max_input_tokens']} tokens")
    device = next(model.parameters()).device
    source = torch.tensor([ids], device=device)
    lengths = torch.tensor([len(ids)])
    memory, keys, keep, hidden = model.encode(source, lengths)
    scenario_id, references = conditioning_inputs(config, scenario, fields)
    condition = model.conditioning(
        torch.tensor([scenario_id], device=device),
        torch.tensor([references], device=device, dtype=torch.float32),
    )
    previous = torch.tensor([[bos]], device=device)
    generated = []
    completed = False
    for _ in range(config["max_output_tokens"]):
        logits, hidden = model.decode(previous, hidden, memory, keys, keep, condition)
        logits[0, 0, excluded] = float("-inf")
        previous = logits.argmax(dim=-1)
        next_id = previous.item()
        if next_id == eos:
            completed = True
            break
        generated.append(next_id)
    return tokenizer.decode(generated, skip_special_tokens=False).strip(), completed


def load_run(directory):
    directory = Path(directory)
    config = json.loads((directory / "config.json").read_text(encoding="utf-8"))
    tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
    model = ViviModel(**config["model"])
    model.load_state_dict(torch.load(directory / "model.pt", map_location="cpu", weights_only=True))
    model.eval()
    return model, tokenizer, config
