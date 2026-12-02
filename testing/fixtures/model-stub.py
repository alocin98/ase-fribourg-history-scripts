"""Deterministic responses at the model API boundary."""

import json
from http.server import BaseHTTPRequestHandler, HTTPServer

RESPONSES = {
    "/predict": {
        "text": "Smoke transcription",
        "lines": [{"index": 0, "text": "Smoke transcription"}],
    },
    "/entities": {"entities": []},
}


class ModelHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        self.rfile.read(int(self.headers["Content-Length"]))
        response = RESPONSES.get(self.path)
        if response is None:
            self.send_error(404)
            return
        body = json.dumps(response).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


HTTPServer(("0.0.0.0", 8001), ModelHandler).serve_forever()
