"""Optional browser test. Run from lupin-vps with Playwright and its Chromium installed."""
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright


def test(binary):
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        key = secrets.token_hex(32)
        env = dict(os.environ, LUPIN_DB=tmp+'/demo.sqlite', LUPIN_LOCAL_HTTP='1',
                   LUPIN_BIND='127.0.0.1:0', LUPIN_ADMIN_KEY=key)
        server = subprocess.Popen([str(binary)], env=env, stdout=subprocess.PIPE, text=True)
        try:
            url = 'http://' + server.stdout.readline().split()[-1]
            browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), headless=True)
            errors = []
            p = browser.new_page(viewport={'width': 360, 'height': 800})
            p.set_default_timeout(4500)
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.on("dialog", lambda d: d.accept())
            p.on("response", lambda r: errors.append(r.status) if r.status >= 400 else None)
            p.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url + '/') else r.abort())

            def fit():
                assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), p.url
                assert not errors, errors

            def login(value):
                p.goto(url)
                p.locator('[name=key]').fill(value)
                p.get_by_text('Entrar', exact=True).click()
                fit()

            def click(title):
                p.get_by_text(title, exact=True).first.click()
                fit()

            login(key)
            assert p.get_by_text("Gestionar", exact=True).count() == 24
            click("Siguiente")
            assert "Página 2 de" in p.locator("body").inner_text()
            click("Anterior")
            click("Primer ensayo en Yopal")
            click("Preparar o ver tienda ficticia")
            p.get_by_label("Alias del proveedor").fill("Prueba POS")
            click("Crear acceso de proveedor")
            vendor = p.locator('code').inner_text()
            p.context.clear_cookies()
            login(vendor)
            p.get_by_label("Producto", exact=True).fill("Té <ejemplo> & limón")
            p.get_by_label("Precio COP").fill("2500")
            click("Guardar producto")
            click("Activar conteo · Té <ejemplo> & limón")
            block = p.locator('.product').filter(has_text='Té <ejemplo>')
            block.get_by_label('Unidades disponibles').fill('4')
            block.get_by_text('Guardar unidades').click()
            click("Abrir caja POS")
            p.locator('#search').fill("limon")
            assert p.locator('#products button:visible').count() == 1
            for _ in range(2):
                click("Té <ejemplo> & limón")
            p.locator('#paidAmount').fill("3000")
            assert p.locator('#confirm').is_disabled()
            assert 'Faltan' in p.locator('#balance').inner_text()
            p.get_by_label('Quitar Té').click()
            p.get_by_label('Sumar Té').click()
            click("Valor exacto")
            assert p.locator('#paidAmount').input_value() == '5000'
            p.locator('#paidAmount').fill('10000')
            assert '5.000' in p.locator('#balance').inner_text()
            click("Registrar prueba")
            assert 'Cambio $ 5.000' in p.locator('.ticket').inner_text()
            assert 'sin valor fiscal' in p.locator('.ticket').inner_text()
            click("Ensayar facturación electrónica")
            path = p.locator('a[download]').get_attribute("href")
            with p.expect_download() as download:
                click("Descargar JSON de ensayo")
            data = json.loads(download.value.path().read_text())
            assert 'limón' not in str(data) and 'Prueba POS' not in str(data)
            assert data['payment_details'][0]['amount'] == '5000'
            assert data['items'][0]['quantity']=='2' and data['items'][0]['price']=='2500'
            assert p.request.get(url+path).json() == data
            def inspect(path):
                return subprocess.run([sys.executable, 'ops/probar_factus.py', str(path)],
                                      capture_output=True, timeout=8).returncode
            assert inspect(download.value.path()) == 0
            data['customer']['email']='test@example.org'
            modified=Path(tmp)/'modified.json'
            modified.write_text(json.dumps(data))
            assert inspect(modified) != 0
            p.reload()
            assert 'Movimientos (1)' in p.locator('#historial').inner_text()
            p.set_viewport_size({'width': 1280, 'height': 840})
            click("Anular esta prueba")
            click("Confirmar anulación")
            assert 'Recibo anulado' in p.locator('.ticket').inner_text()
            assert 'Movimientos (0)' in p.locator('#historial').inner_text()
            assert p.request.get(url+path).status == 404
            click("Nueva venta")
            assert '4 disponibles' in p.locator('#products').inner_text()
            click("Turno y arqueo de caja")
            click("Cerrar turno")
            p.locator("input[name=counted]").fill("0")
            click("Confirmar cierre")
            assert "Cuadre exacto" in p.locator("#turnos").inner_text()
            p.locator("input[name=base]").fill("10000")
            click("Abrir turno")
            click("Café de prueba")
            click("Valor exacto")
            click("Registrar prueba")
            receipt = p.url
            click("Nueva venta")
            click("Turno y arqueo de caja")
            assert "Esperado $ 13.000" in p.locator("#turnos").inner_text()
            click("Cerrar turno")
            p.locator("input[name=counted]").fill("12500")
            click("Confirmar cierre")
            assert "Faltante $ 500" in p.locator("#turnos").inner_text()
            p.goto(receipt)
            assert "Anular esta prueba" not in p.locator(".ticket").inner_text()
            click("Nueva venta")
            for width in [320, 360, 768, 1280]:
                p.set_viewport_size({'width': width, 'height': 800})
                fit()
            print('OK acceso, demo, proveedor, inventario, búsqueda, carrito, cambio, recibo y anulación. Anchos 320 a 1280.')
            browser.close()
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__ == '__main__':
    test(Path(sys.argv[1]).resolve())
