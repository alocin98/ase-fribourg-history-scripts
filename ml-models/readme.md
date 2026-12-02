# ML Models

This folder documents how we chose a model to transcribe historical manuscripts.

## Benchmarking

We ran each candidate on the same 30 German, English, and French test pages, comparing its output with human transcriptions and recording character error rate (CER), word error rate (WER), and time per page. We checked for overlap with published training data and added 10 German pages that none of the checked models had seen.

We used the vision-language models Qwen3.5-9B and CHURRO 3B solely as baselines. CHURRO was a standout on English and later French manuscripts and had the lowest word error rate overall.

## PP-OCRv6 medium is our final choice

We chose the base PP-OCRv6 medium for its accuracy and speed. It had the lowest character error rate overall (15.8%) and on the 10 unseen German pages (12.2%). On the same MacBook, it processed a page in 6.4 seconds on CPU, compared with 59.7 seconds for CHURRO. Fine-tuning on our data raised the overall character error rate to 17.3%, so we kept the base model.

We dropped language detection because the transcription model already handles the supported languages.

## Further reading

[Benchmark setup](benchmark/README.md) · [Leaderboard](reports/leaderboard.md) · [Model setup](models/README.md) · [Fine-tuning](finetune/ppocrv6/README.md)
