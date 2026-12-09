# interfaceML : API d'inférence OCR manuscrit

Service Docker qui transcrit une page manuscrite et l'expose via `POST /predict` (plus `POST /entities` pour les entités nommées).

```
page JPG/PNG → Kraken BLLA (segmentation en lignes) → PP-OCRv6 medium (lecture de chaque ligne) → texte
```

PP-OCRv6 medium ([zenodo 21788410](https://doi.org/10.5281/zenodo.21788410), Apache-2.0) est le meilleur modèle
du benchmark (`ml-models/reports/leaderboard.md`) : 15,8 % de CER sur le jeu `quick`, contre 67,8 % pour
TrOCR, le modèle utilisé jusque-là. Le pipeline est celui du benchmark (`ml-models/benchmark/bench/systems/ppocrv6.py`),
ce service obtient le même résultat (15,2 % sur les 30 pages `quick`).

## Lancer

```bash
cp exemple.env .env              # une seule fois
make build                       # 1er build ~5 min (torch CPU, kraken, poids PP-OCRv6 intégrés à l'image)
make logs                        # attendre "Application startup complete"
```

Depuis la racine du dépôt, `make start` lance aussi ce service (avec le backend et le frontend), et `make ml-logs` affiche ses logs.

Les deux modèles sont chargés une seule fois au démarrage. Le conteneur n'a pas besoin du réseau pour tourner.
L'API écoute sur le port `ML_PORT` de l'hôte (8001 par défaut, le backend l'appelle via `MODEL_BACKEND_URL`).
Le port n'est publié que sur `127.0.0.1` (`ML_BIND`). Si `ML_API_TOKEN` est défini, `/predict` et `/entities` demandent l'en-tête `Authorization: Bearer <token>` : le backend l'envoie avec `MODEL_BACKEND_TOKEN` (même valeur). Les uploads sont limités à `MAX_UPLOAD_SIZE` (50 Mo par défaut).
En dev, `./app` est monté dans le conteneur et uvicorn recharge le code (et les modèles) à chaque modification.

## Endpoint

`POST /predict` en multipart, avec un champ `file` qui contient l'image de la page.
Chaque ligne trouvée par BLLA est lue telle quelle, dans l'ordre de lecture de kraken (colonnes comprises).

```bash
curl -F "file=@samples/english_page_test.jpg" localhost:8001/predict
```

```python
import requests

r = requests.post(
    "http://localhost:8001/predict", files={"file": open("page.jpg", "rb")}
)
print(r.json()["text"])
```

Réponse :

```json
{
  "text": "imagine a vast sheet of paper on which straight lines , Triangle\nSquares , ...",
  "lines": [{"index": 1, "text": "...", "bbox": [59, 30, 1163, 127], "confidence": 0.93,
             "words": [{"text": "imagine", "confidence": 0.97}, ...]}, ...],
  "n_fragments": 19,
  "image_size": [1280, 926],
  "models": {"segmentation": "kraken-blla (default)", "recognition": "PP-OCRv6 medium (zenodo 21788410)"}
}
```

`bbox` = `[left, top, right, bottom]` en pixels de l'image d'origine. `confidence` = moyenne des probabilités
que le modèle donne aux caractères de la ligne (ou du mot), entre 0 et 1.
Erreurs : `400` si le fichier n'est pas une image, `422` si `file` manque ou si aucune ligne n'est détectée.
La doc interactive est sur http://localhost:8001/docs.

## Notes

- **Mémoire** : BLLA redimensionne la page à 1800 px de haut, donc la mémoire augmente avec le ratio largeur/hauteur. Avec PP-OCRv6, le pic mesuré dans Docker est d'environ 4,1 Go sur une page de 7168×5477 px (147 lignes). Pour limiter la mémoire :
  - oneDNN est désactivé (`MKLDNN=0`) ; avec oneDNN, le conteneur peut être tué (OOM) ;
  - une image plus large que 1,4:1 (une bande d'une seule ligne, par exemple) est complétée par du blanc en bas avant BLLA (`MAX_ASPECT`). Les bbox restent dans l'image d'origine.

  Pour plus de marge, augmentez la mémoire dans Docker Desktop → Settings → Resources.
- **Temps** : environ 30 s par page (20–35 lignes) et 150 s pour une très grande page de 147 lignes, mesurés via l'API sur CPU dans Docker (Mac, 10 cœurs). Le backend attend au plus `MODEL_REQUEST_TIMEOUT` (300 s) par page. Les requêtes passent l'une après l'autre, avec un seul worker.
- **Versions** : PP-OCRv6 demande kraken ≥ 7.1, donc torch ≥ 2.9 (on épingle kraken 7.2 et torch 2.14, comme l'environnement du benchmark).
- **Poids** : téléchargés depuis Zenodo au build, puis vérifiés par leur sha256 (`PPOCR_SHA256` dans le `Dockerfile`) : l'image contient exactement le fichier évalué par le benchmark.
- Variables d'env (voir `exemple.env`) : `ML_PORT` (`8001`), `ML_BIND` (`127.0.0.1`), `ML_API_TOKEN` (vide = pas de jeton), `MAX_UPLOAD_SIZE` (`52428800`), `DEVICE` (`cpu` par défaut), `NUM_THREADS` (vide = tous les cœurs), `MKLDNN` (`0`/`1`), `MAX_ASPECT` (`1.4`). Build args : `PPOCR_URL` / `PPOCR_SHA256`, `GLINER_MODEL`.

## Qualité du code

Mêmes outils que le backend (ruff + pytest), aussi lancés par la CI (`.github/workflows/ml-backend.yml`) :

```bash
pip install -r requirements-dev.txt
make format   # formate et corrige
make check    # format-check + lint + tests
```

Les tests remplacent le pipeline par un faux : ils ne chargent pas les modèles.
