import io
import json
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import update_catalog as uc  # noqa: E402

BLUE = {"id": 51, "name": "Blue", "os": "Windows", "difficultyText": "Easy", "release": "2017-07-28T17:00:00.000000Z",
        "star": "4.5", "static_points": 20, "avatar": "/storage/avatars/blue1.png"}
DUMP = {**BLUE, "id": 2, "name": "Dump", "avatar": "/storage/avatars/falta.png"}
# Sin static_points ni star: obliga a pedir la ficha.
OLD = {"id": 3, "name": "Old", "os": "Linux", "difficultyText": "Hard", "release": "2018-01-02", "points": 0, "avatar": "../../x.png"}
OLD_PROFILE = {**OLD, "stars": 3.9, "static_points": 40, "maker": {"id": 1, "name": "ch4p"}, "maker2": {"id": 2, "name": "jkr"}}
PROFILES = {"51": {**BLUE, "maker": {"name": "ch4p"}, "maker2": None}, "2": {**DUMP, "maker": None}, "3": OLD_PROFILE, "Old": OLD_PROFILE}


class FakeHtb(BaseHTTPRequestHandler):
    seen, throttled = [], False

    def log_message(self, *_):
        pass

    def reply(self, status, body, **headers):
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k.replace("_", "-"), v)
        self.end_headers()
        self.wfile.write(body if isinstance(body, bytes) else json.dumps(body).encode())

    def do_GET(self):
        url = urlparse(self.path)
        page = parse_qs(url.query).get("page", ["1"])[0]
        self.seen.append((url.path, page, self.headers.get("Authorization")))
        if url.path == "/avatars/blue1.png":
            buf = io.BytesIO()
            Image.new("RGB", (900, 900), "blue").save(buf, "PNG")
            return self.reply(200, buf.getvalue())
        if url.path.startswith("/avatars/"):
            return self.reply(403, b"")
        if self.headers.get("Authorization") != "Bearer ok":
            return self.reply(401, {})
        if url.path == "/machine/paginated":
            if not FakeHtb.throttled:
                FakeHtb.throttled = True
                return self.reply(429, {}, Retry_After="0")
            return self.reply(200, {"data": [BLUE if page == "1" else DUMP], "meta": {"last_page": 2}})
        if url.path == "/machine/list/retired/paginated":
            return self.reply(200, {"data": [OLD], "meta": {"last_page": 1}})
        if url.path.startswith("/machine/profile/") and url.path.split("/")[-1] in PROFILES:
            return self.reply(200, {"info": PROFILES[url.path.split("/")[-1]]})
        return self.reply(404, {})


class UpdateCatalogTest(unittest.TestCase):
    def setUp(self):
        self.server = HTTPServer(("127.0.0.1", 0), FakeHtb)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.tmp = tempfile.TemporaryDirectory()
        base = f"http://127.0.0.1:{self.server.server_port}"
        uc.API, uc.AVATARS, uc.PAUSE, uc.DATA_DIR = base, f"{base}/avatars", 0, Path(self.tmp.name) / "data"
        FakeHtb.seen, FakeHtb.throttled = [], False

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def read(self):
        return {m["name"]: m for m in json.loads((uc.DATA_DIR / "machines.json").read_text(encoding="utf-8"))["machines"]}

    def test_full_catalog(self):
        self.assertEqual((3, [], 3), uc.update(uc.Api("ok")))
        got = self.read()
        self.assertEqual({"id": 51, "name": "Blue", "os": "Windows", "difficulty": "Easy", "release": "2017-07-28",
                          "stars": "4.5", "points": "20", "maker": "ch4p", "avatar": "data/avatars/blue1.webp"}, got["Blue"])
        self.assertIsNone(got["Dump"]["avatar"])
        self.assertEqual(("3.9", "40"), (got["Old"]["stars"], got["Old"]["points"]))
        self.assertEqual(("", "ch4p & jkr"), (got["Dump"]["maker"], got["Old"]["maker"]))
        with Image.open(uc.DATA_DIR / "avatars" / "blue1.webp") as img:
            self.assertEqual((480, 480), img.size)
        self.assertTrue(all(auth is None for path, _, auth in FakeHtb.seen if path.startswith("/avatars/")), "el token no va a S3")

    def test_second_run_only_asks_for_what_is_missing(self):
        uc.update(uc.Api("ok"))
        FakeHtb.seen.clear()
        uc.update(uc.Api("ok"))
        asked = [path for path, _, _ in FakeHtb.seen if "/profile/" in path]
        self.assertEqual(["/machine/profile/3"], asked)
        self.assertEqual("ch4p", self.read()["Blue"]["maker"])

    def test_single_machine_keeps_the_rest(self):
        uc.update(uc.Api("ok"))
        self.assertEqual((1, ["Nada"], 3), uc.update(uc.Api("ok"), ["Old", "Nada"]))

    def test_bad_token_keeps_the_catalog(self):
        uc.update(uc.Api("ok"))
        before = self.read()
        with self.assertRaises(uc.CatalogError):
            uc.update(uc.Api("malo"))
        self.assertEqual(before, self.read())


if __name__ == "__main__":
    unittest.main()
