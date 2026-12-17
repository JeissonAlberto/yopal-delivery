"""Positive smoke test for a disposable, no-charge Lupin Expres pilot."""
from contextlib import closing
import http.cookiejar
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import subprocess
import sys
import tempfile
from urllib.parse import urlencode
from urllib.request import build_opener, HTTPCookieProcessor, ProxyHandler, Request


def main(binary):
    city, shop = "yopal", "f100"
    with tempfile.TemporaryDirectory(prefix="lupin-test-") as folder:
        temp = Path(folder)
        key = secrets.token_hex(32)
        db, catalog = temp / "pilot.sqlite", temp / "test-catalog.json"
        catalog.write_text(json.dumps([dict(
            id=shop, city=city, name="Comercio ficticio de CI", category="Prueba",
            address="Punto ficticio", source="https://example.org", merchant_authorized=True
        )]), encoding="utf-8")
        env = dict(os.environ, LUPIN_ADMIN_KEY=key, LUPIN_DB=str(db),
                   LUPIN_CATALOG=str(catalog), LUPIN_BIND="127.0.0.1:0",
                   LUPIN_LOCAL_HTTP="1", LUPIN_CADDY="0")
        app = subprocess.Popen([str(Path(binary).resolve())], env=env,
                               stdout=subprocess.PIPE, text=True)
        try:
            line = app.stdout.readline().strip()
            assert line, "El servidor de ensayo no arrancó"
            base = "http://" + line.split()[-1]
            assert base.startswith("http://127.0.0.1:")
            plain = build_opener(ProxyHandler({}))

            def call(path, token=None, form=None, opener=plain):
                headers = {"Authorization": "Bearer " + token} if token else {}
                data = urlencode(form).encode() if form is not None else None
                with opener.open(Request(base + path, data=data, headers=headers), timeout=8) as response:
                    body = response.read().decode()
                    return json.loads(body) if "json" in response.headers.get("Content-Type", "") else body

            def board(token):
                return call("/api/state?city=" + city, token)

            def post(token, action, **fields):
                return call("/api/action", token, dict(action=action, city=city, **fields))

            call("/salud")
            assert [x["id"] for x in board(key)["shops"]] == [shop]
            assert not board(key)["shops"][0]["approved"]
            post(key, "approve", shop=shop, verified="si", fee=4200)
            vendor, buyer, courier = [
                post(key, "account", role=role, shop=shop, name="Ensayo " + role)["access"]
                for role in ("proveedor", "comprador", "repartidor")
            ]
            post(vendor, "product", shop=shop, name="Artículo ficticio", price=20000)
            post(vendor, "hours", shop=shop)
            item = board(buyer)["products"][0]
            request = dict(shop=shop, cart=json.dumps([{**item, "qty": 2}]),
                           dest="Destino ficticio", total=44200, tag=secrets.token_hex(12))
            order = post(buyer, "order", **request)["id"]
            assert post(buyer, "order", **request)["id"] == order
            assert len(board(buyer)["orders"]) == 1
            assert board(buyer)["orders"][0]["total"] == 44200

            def move(token, before, after, **other):
                return post(token, "move", id=order, to=after, **{"from": before, **other})

            move(vendor, "new", "preparing")
            move(vendor, "preparing", "ready")
            move(courier, "ready", "assigned")
            move(courier, "assigned", "route")
            pin = board(buyer)["orders"][0]["pin"]
            move(courier, "route", "done", pin=pin)
            assert board(buyer)["orders"][0]["stage"] == "done"
            review = dict(id=order, shopScore=4, driverScore=5, body="Entrega de ensayo completa")
            rating = post(buyer, "review", **review)["id"]
            assert post(buyer, "review", **review)["id"] == rating
            assert board(buyer)["orders"][0]["reviewState"] == "pending"
            assert board(courier)["driverStats"]["votes"] == 1
            web = build_opener(ProxyHandler({}), HTTPCookieProcessor(http.cookiejar.CookieJar()))
            call("/entrada", form={"key": key}, opener=web)
            panel = call("/?city=" + city, opener=web)
            csrf = re.search(r"name='csrf' value='(\w+)'", panel)[1]
            call("/panel", form=dict(csrf=csrf, city=city, action="moderate", id=rating,
                                      decision="published"), opener=web)
            assert any(x["id"] == rating for x in board(buyer)["reviews"])

            # Read from a separate copy; do not restore over an active server.
            replica = temp / "restored.sqlite"
            with closing(sqlite3.connect(db)) as original, closing(sqlite3.connect(replica)) as copy:
                original.backup(copy)
                assert copy.execute("PRAGMA integrity_check").fetchone() == ("ok",)
                assert copy.execute("SELECT stage FROM orders WHERE id=?", (order,)).fetchone() == ("done",)
                assert copy.execute("SELECT COUNT(*) FROM reviews WHERE id=?", (rating,)).fetchone() == (1,)
            print("OK: alta autorizada sintética, precio, reintento, despacho, PIN, reseña, moderación y copia leída.")
        finally:
            app.terminate()
            app.wait(timeout=10)


if __name__ == "__main__":
    main(sys.argv[1])
