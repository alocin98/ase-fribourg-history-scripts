# Fine-tuning PP-OCRv6 medium: first full run (2026-11-28)

**Result: the fine-tune is worse than the base model.** On the benchmark's `quick` set it
reads 17.3 % CER against 15.8 % for the untouched PP-OCRv6 medium, and it loses most on
the German pages that no model has seen. The weights are committed as
`ml-models/models/ppocrv6/finetuned.safetensors` (benchmark system `ppocrv6-ft`) so the
result can be checked and compared, but **the base model stays our best candidate**.

## Setup

|                 |                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Base weights    | PP-OCRv6 medium (`medium.safetensors`, zenodo 21788410)                                                                   |
| Data            | train split of `data/manuscripts`, ~10 % of each group's documents held out for validation (see [README](README.md#data)) |
| Script          | `run.sh` at commit `d311afc`, `VENV=… PRECISION_OVERRIDE=16-mixed BATCH=16`                                               |
| Hardware        | 1 × V100 32 GB (University of Fribourg cluster, Slurm), ~16 GB used                                                       |
| Settings        | 20 epochs, batch 16, lr 2e-4, warmup 500 steps, cosine decay, augmentation, fp16 mixed precision, seed 0                  |
| Steps           | 2,679 per epoch, 53,580 in total, ~2.3 it/s                                                                               |
| Time            | 6 h 51 min (2026-11-28 17:23 → 2026-11-29 00:14)                                                                          |
| Kept checkpoint | epoch 6 (`checkpoint_05`), best validation character accuracy 0.912                                                       |
| Weights         | `finetuned.safetensors`, 64 MB, sha256 `837e23eda85a82282521e5b960ff64e572b52bdcd3aeca414b363c0ca5e85ee5`                 |

Two changes from the defaults, both forced by the hardware:

- **Batch 16, not 64.** The first run (L40S 48 GB, batch 64, bf16) ran out of memory on its
  first step.
- **fp16 and a separate venv.** The V100 (sm_70) has no native bf16, and the CUDA 13 build
  of torch that `run.sh` installs no longer supports it, so the run used a venv with
  torch 2.14 + CUDA 12.6. `run.sh` now accepts `VENV=...` for this.

## Training

Validation metrics are kraken's own (line-level, on held-out train documents), not the
benchmark's.

| epoch | val char accuracy | val word accuracy | train loss |
| ----: | ----------------: | ----------------: | ---------: |
|     1 |             0.901 |             0.621 |      3.413 |
|     2 |             0.910 |             0.645 |      1.876 |
|     3 |             0.909 |             0.648 |      1.608 |
|     4 |             0.902 |             0.623 |      1.495 |
|     5 |             0.902 |             0.624 |      1.424 |
| **6** |         **0.912** |         **0.658** |      1.368 |
|     8 |             0.899 |             0.610 |      1.286 |
|    11 |             0.908 |             0.638 |      1.204 |
|    14 |             0.902 |             0.622 |      1.159 |
|    17 |             0.899 |             0.613 |      1.140 |
|    20 |             0.893 |             0.591 |      1.131 |

The training loss keeps falling for all 20 epochs, but validation accuracy stops
improving after the first epoch or two and drifts down after epoch 6: the model fits
the training lines without reading new hands better.

## Benchmark (`quick` set, 30 pages)

Normalized CER / WER in %, lower is better; 95 % intervals from resampling documents
in brackets. Full report: [`2026-11-29_ppocrv6-ft_quick.md`](../../reports/2026-11-29_ppocrv6-ft_quick.md).

| model                      | CER %            | WER %                | s / page |
| -------------------------- | ---------------- | -------------------- | -------- |
| PP-OCRv6 medium (base)     | **15.8**         | 38.8                 | 6.4 ¹    |
| PP-OCRv6 medium fine-tuned | 17.3 (10.1–28.1) | 42.1 (32.7–52.8)     | 18.5 ²   |
| CHURRO 3B (baseline)       | 16.2 (10.1–22.2) | **35.6** (26.4–42.8) | 59.7 ¹   |

¹ M5 MacBook. ² CPU node of the cluster, so the times are not comparable.

### CER by language and era (%)

| group         | pages | base | fine-tuned |   change | CHURRO 3B |
| ------------- | ----: | ---: | ---------: | -------: | --------: |
| `de_post1700` |     5 |  8.2 |       10.5 |     +2.3 |      12.3 |
| `de_pre1700`  |     5 | 16.7 |       22.2 | **+5.5** |      34.5 |
| `en_post1800` |     5 | 18.1 |       18.5 |     +0.4 |       6.8 |
| `en_pre1800`  |     5 | 17.7 |       18.6 |     +0.9 |       5.2 |
| `fr_post1700` |     5 | 35.3 |       34.9 |     −0.4 |      20.8 |
| `fr_pre1700`  |     5 |  6.1 |        6.5 |     +0.4 |      11.7 |

### Pages in the training data (CER %)

| model                      | all 30 pages | 16 not seen by PP-OCRv6 | 14 seen by PP-OCRv6 | 10 seen by no model |
| -------------------------- | -----------: | ----------------------: | ------------------: | ------------------: |
| PP-OCRv6 medium (base)     |         15.8 |                    20.0 |                10.5 |                12.2 |
| PP-OCRv6 medium fine-tuned |         17.3 |                    22.0 |                11.3 |                16.0 |

"Seen" refers to PP-OCRv6's pretraining data. Our fine-tune adds no test pages (train
and test never share a document).

## Reading

- The fine-tune is worse in five of six groups. The intervals overlap, so on 30 pages
  the overall gap could partly be chance, but it is consistent: it is not better
  anywhere by more than 0.4 points.
- The largest loss is on the **10 pages no model has seen** (12.2 → 16.0), the fairest
  comparison. The fine-tune forgets part of what the 6.2 M-line pretraining gave it,
  and our ~49k training lines don't make up for it.
- Validation accuracy peaked at epoch 6 and the kept checkpoint is that one, so running
  longer would not help. The learning rate is probably too high for this amount of data.

## Next steps

1. **Gentler fine-tune**: lr 2e-5 to 5e-5, 2–3 epochs, and validation every few hundred
   steps instead of once per epoch.
2. **Freeze the backbone** and train only the head (plus the new characters from
   `--resize union`).
3. Check whether the **added characters** hurt: the alphabet grew by about 120 symbols
   (Greek, astronomical signs, private-use code points) that the benchmark normalizes
   away anyway.
4. Run the `full` set (315 pages) before drawing firm conclusions about any of these.

## Reproduce

```sh
# training, on a CUDA GPU (V100: see "Setup" for the venv and fp16)
ml-models/finetune/ppocrv6/run.sh
# benchmark; needs the test split and the added German pages, see benchmark/README.md
cd ml-models/benchmark && make run SYSTEM=ppocrv6-ft
```
