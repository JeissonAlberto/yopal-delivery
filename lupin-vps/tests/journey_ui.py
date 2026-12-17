"""End-to-end browser rehearsal using independent sessions and a fresh database."""
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright


def run(binary):
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        key = secrets.token_hex(32)
        server = subprocess.Popen([str(binary)], stdout=subprocess.PIPE, text=True,
            env=dict(os.environ, LUPIN_ADMIN_KEY=key, LUPIN_DB=tmp+'/db.sqlite',
                     LUPIN_BIND='127.0.0.1:0', LUPIN_LOCAL_HTTP='1'))
        try:
            url = 'http://' + server.stdout.readline().split()[-1]
            browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), headless=True)
            errors = []

            def click(p, label):
                p.get_by_text(label, exact=True).first.click()
                assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), label
                assert not errors, errors

            def login(secret):
                p = browser.new_page(viewport={'width':360, 'height':800})
                p.on('dialog', lambda d: d.accept())
                p.on('pageerror', lambda e: errors.append(str(e)))
                p.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url+'/') else r.abort())
                p.set_default_timeout(5000)
                p.goto(url)
                p.locator('[name=key]').fill(secret)
                click(p,'Entrar')
                return p

            admin=login(key)
            for city, name in [('yopal','Yopal'),('arauca','Arauca'),('saravena','Saravena'),('puerto-carreno','Puerto Carreño')]:
                admin.goto(url+'/?city='+city)
                click(admin,'Primer ensayo en '+name)
                click(admin,'Crear equipo de prueba')
                buyer, vendor, rider = [login(admin.locator('code[data-role='+role+']').inner_text())
                                        for role in ('comprador','proveedor','repartidor')]
                assert buyer.request.get(url+'/caja').status == 403
                assert buyer.get_by_text("Google Maps",exact=True).count()>0
                assert buyer.get_by_text("Gestionar",exact=True).count()==0
                click(buyer,'Ver productos')
                click(buyer,'Café de prueba')
                assert '6.500' in buyer.locator('#total-order').inner_text()
                buyer.locator('input[name=dest]').fill('Parque simulado')
                click(buyer,'Confirmar pedido de prueba')
                assert buyer.locator('#pin').count()==0
                vendor.reload()
                assert 'Parque simulado' not in vendor.content()
                click(vendor,'Aceptar y preparar')
                click(vendor,'Listo para recoger')
                rider.reload()
                assert 'Parque simulado' not in rider.content()
                click(rider,'Aceptar reparto')
                assert 'Parque simulado' in rider.content()
                click(rider,'Confirmar recogida')
                buyer.reload()
                pin = buyer.locator('#pin').inner_text()
                assert len(pin)==4
                rider.locator('input[name=pin]').fill(pin)
                click(rider,'Confirmar entrega')
                assert 'Parque simulado' not in rider.content()
                buyer.reload()
                assert buyer.locator('#pin').count()==0
                buyer.locator('[name=shopScore]').select_option('5')
                buyer.locator('[name=driverScore]').select_option('4')
                buyer.locator('input[name=body]').fill('Buen servicio de prueba')
                click(buyer,'Enviar calificación')
                assert 'Calificación guardada' in buyer.content()
                click(admin,'Volver al panel')
                click(admin,'Publicar texto')
                buyer.reload()
                assert 'Buen servicio de prueba' in buyer.content()
                if city=='yopal':
                    # Only the single-use code is needed. Both clients use the real HTTP endpoints.
                    from concurrent.futures import ThreadPoolExecutor
                    from urllib import request, parse, error
                    import json
                    def invite():
                        admin.goto(url+'/?city=yopal')
                        account=admin.locator('details').filter(has=admin.locator('summary',has_text='comprador')).first
                        account.locator('summary').first.click()
                        account.get_by_text('Generar código para la app',exact=True).click()
                        result=admin.locator('code').first.inner_text().strip()
                        assert len(result)==8 and result.isdigit()
                        return result
                    def activate(role):
                        body=parse.urlencode(dict(role=role,code=code)).encode()
                        try:
                            with request.urlopen(url+'/api/mobile/activate',data=body,timeout=5) as r:
                                return r.status,json.load(r)['token']
                        except error.HTTPError as ex:
                            return ex.code,None
                    code=invite()
                    assert activate('repartidor')[0]==401
                    with ThreadPoolExecutor(2) as pool:
                        claimed=sorted(pool.map(activate,['comprador','comprador']))
                    assert [r[0] for r in claimed]==[200,401]
                    headers={'Authorization':'Bearer '+claimed[0][1]}
                    state=admin.request.get(url+'/api/state',headers=headers).json()
                    assert state['user']['role']=='comprador' and state['city']==city
                    delivery={**headers,'X-Lupin-Mode':'repartidor'}
                    def status():
                        return admin.request.get(url+'/api/state?view=roles',headers=headers).json()['application']
                    assert status()=='new'
                    assert admin.request.get(url+'/api/state',headers=delivery).status==403
                    assert admin.request.post(url+'/api/action',headers=headers,form={'action':'apply_rider','city':city}).status==200
                    assert status()=='pending'
                    assert admin.request.get(url+'/api/state',headers=delivery).status==403
                    admin.goto(url+'/?city='+city)
                    click(admin,'Aprobar reparto')
                    assert status()=='approved'
                    profile=admin.request.get(url+'/api/state',headers=delivery).json()
                    assert profile['user']['role']=='repartidor' and profile['city']==city
                    assert profile['driverTotals']==dict(trips=0,fees=0)
                    assert profile['orders']==[] and profile['user']['id']!=state['user']['id']
                    assert admin.request.get(url+'/api/state',headers=headers).json()['orders']==state['orders']
                    print('OK solicitud en el celular, autorización por panel y cambio de perfil')
                    assert admin.request.post(url+'/api/mobile/exit',headers=headers,form={'exit':'1'}).json()['ok']
                    assert admin.request.get(url+'/api/state',headers=headers).status==401
                    assert admin.request.get(url+'/api/state',headers=delivery).status==401
                    print('OK invitación por panel, perfil, consumo simultáneo y cierre de sesión')
                for page in (buyer,vendor,rider):
                    click(page,'Salir')
                    assert 'Acceso al piloto' in page.content()
                    page.close()
                print('OK', name, 'alta, tres sesiones, compra, autorización, PIN, calificación y moderación')
            browser.close()
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__=='__main__':
    run(Path(sys.argv[1]).resolve())
