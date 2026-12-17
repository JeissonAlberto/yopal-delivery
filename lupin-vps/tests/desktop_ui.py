"""One browser, one session, four pilot profiles. No private URLs in screenshots."""
import os
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from desktop import launcher, BASE

with tempfile.TemporaryDirectory() as tmp, launcher(Path(sys.argv[1]).resolve(),Path(tmp)) as (_,link), sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),headless=True)
    page=browser.new_page(viewport={'width':1330,'height':915})
    page.set_default_timeout(5000)
    page.on('dialog',lambda d:d.accept())
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(link,wait_until='domcontentloaded')
    page.wait_for_url(BASE+'/pc')
    def check():
        assert not errors,errors
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    def click(label):
        page.get_by_text(label,exact=True).first.click()
        check()
    def choose(role):
        page.get_by_role('link',name='Cambiar perfil',exact=True).click()
        page.get_by_role('button',name=role,exact=True).click()
        check()
    for width in (1330,375,320):
        page.set_viewport_size({'width':width,'height':915})
        check()
        if os.getenv('SCREEN_DIR'):
            page.screenshot(path=str(Path(os.environ['SCREEN_DIR'])/('pc'+str(width)+'.png')),full_page=True)
    page.set_viewport_size({'width':1100,'height':850})
    click('Saravena')
    page.get_by_role('button',name='Comprar',exact=True).click()
    click('Ver productos')
    click('Café de prueba')
    page.locator('input[name=dest]').fill('Escuela de prueba')
    click('Confirmar pedido de prueba')
    choose('Tienda y POS')
    click('Aceptar y preparar')
    click('Listo para recoger')
    click('Abrir caja POS')
    choose('Repartir')
    click('Aceptar reparto')
    click('Confirmar recogida')
    choose('Comprar')
    pin=page.locator('#pin').inner_text()
    assert len(pin)==4
    choose('Repartir')
    page.locator('input[name=pin]').fill(pin)
    click('Confirmar entrega')
    choose('Comprar')
    page.locator('[name=shopScore]').select_option('5')
    page.locator('[name=driverScore]').select_option('4')
    page.locator('input[name=body]').fill('Prueba local')
    click('Enviar calificación')
    choose('Administrar')
    click('Publicar texto')
    click('Cambiar perfil')
    click('Crear copia')
    assert 'Copia guardada y verificada' in page.content()
    browser.close()
print('OK escritorio, diseño adaptable y compra completa sin copiar claves')
