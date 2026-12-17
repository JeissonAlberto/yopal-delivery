"""Android UI rehearsal. Use only with a fresh, disposable Android emulator."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

screens = Path('android/screens')
screens.mkdir(parents=True, exist_ok=True)

def adb(*args, binary=False):
    data = subprocess.check_output(['adb', *map(str, args)], timeout=40)
    return data if binary else data.decode().strip()

def shell(*args):
    return adb('shell', *args)

def nodes():
    for _ in range(4):
        try:
            shell('uiautomator', 'dump', '/sdcard/lupin.xml')
            return list(ET.fromstring(adb('exec-out', 'cat', '/sdcard/lupin.xml')).iter('node'))
        except (ET.ParseError, subprocess.CalledProcessError):
            time.sleep(.5)
    raise AssertionError('Android accessibility tree unavailable')

def locate(prefix='', *, field=False, scroll=True):
    for attempt in range(5):
        tree = nodes()
        for element in tree:
            attrs = element.attrib
            if field:
                matched = attrs['class'] == 'android.widget.EditText'
            else:
                matched = any(attrs[k].casefold().startswith(prefix.casefold()) for k in ('text', 'content-desc'))
            if matched:
                x, y, x2, y2 = map(int, re.findall(r'\d+', attrs['bounds']))
                if x2 > x and y2 > y:
                    return (x + x2) // 2, (y + y2) // 2
        if attempt>=1 and scroll:
            shell('input','swipe','540','1510','540','570','230')
        time.sleep(.25)
    raise AssertionError((prefix, [n.get('text') for n in tree if n.get('text')][:25]))

def tap(label):
    shell('input','tap', *locate(label))
    print('OK',label,flush=True)
    time.sleep(.32)

def screen(name):
    (screens / (name+'.png')).write_bytes(adb('exec-out','screencap','-p', binary=True))

def restart():
    shell('am','force-stop',pkg)
    shell('am','start','-W','-n',pkg+'/co.lupin.app.MainActivity')
    time.sleep(.6)

def welcome(buyer):
    initial='Probar un pedido' if buyer else 'Practicar una entrega'
    locate(initial,scroll=False)
    assert not any(n.get('class')=='android.widget.EditText' for n in nodes())
    screen('00-comprador' if buyer else '00-repartidor')
    tap('Tengo un código')
    locate('Activar compras' if buyer else 'Activar reparto')
    assert sum(n.get('class')=='android.widget.EditText' for n in nodes())==1
    tap('Volver al inicio')
    tap(initial)

assert adb('get-serialno').startswith('emulator-') and '1' in (shell('getprop','ro.kernel.qemu'), shell('getprop','ro.boot.qemu')), 'Only run with a disposable emulator'
shell('wm','size','1080x2200')
shell('wm','density','400')
for k in ('window_animation_scale','transition_animation_scale','animator_duration_scale'):
    shell('settings','put','global',k,'0')
shell('input','keyevent','KEYCODE_WAKEUP')
shell('wm','dismiss-keyguard')
shell('svc','wifi','disable')
shell('svc','data','disable')
pkg='co.lupin.comprador'  # original package for in-place upgrades
assert 'Success' in adb('install','-r','android/out/LUPIN_Express.apk')
restart()
locate('Quiero comprar',scroll=False)
locate('Quiero repartir',scroll=False)
screen('00-inicio')
tap('Quiero comprar')
tap('Ver negocios de mi ciudad')
locate('Directorio de Yopal')
tap('Volver al inicio')
welcome(True)
locate('Agregar a la bolsa')
screen('01-productos')
tap('Agregar a la bolsa')
locate('Confirmar pedido')
screen('02-bolsa')
tap('Confirmar pedido')
tap('Ver pedido en camino')
locate('PIN · 4321')
screen('03-seguimiento')
tap('Ya recibí el pedido')
tap('Calificar mi pedido')
tap('Experiencia con el comercio, 5 de 5')
tap('Experiencia con el reparto, 4 de 5')
tap('Enviar calificación')
locate('Guardado solo en este celular')
screen('04-opinion')
shell('input','keyevent','KEYCODE_BACK')
locate('Probar un pedido',scroll=False)
assert not any(n.get('text')=='Salir de práctica' for n in nodes())
tap('Ir a repartir')
welcome(False)
locate('Aceptar entrega')
screen('05-aceptar')
tap('Aceptar entrega')
locate('Confirmar recogida')
screen('06-recoger')
# Continue an accepted delivery after a process restart.
restart()
locate('Practicar una entrega',scroll=False)
tap('Practicar una entrega')
tap('Confirmar recogida')
locate('Confirmar entrega')
screen('07-entregar')
shell('input','tap',*locate(field=True))
shell('input','text','4321')
if 'mInputShown=true' in shell('dumpsys','input_method'):
    shell('input','keyevent','4')
tap('Confirmar entrega')
locate('¡Entrega completada!')
screen('08-fin')
tap('Practicar otra vez')
locate('Aceptar entrega')
tap('Salir de práctica')
tap('Ir a comprar')
restart()
locate('Probar un pedido',scroll=False)
tap('Probar un pedido')
locate('Guardado solo en este celular')
tap('Salir de práctica')
tap('Ir a repartir')
tap('Practicar una entrega')
locate('Aceptar entrega')
assert not any('calificación' in n.get('text','').lower() for n in nodes())
tap('Salir de práctica')
print('OK una APK, cambios de modo, reinicio, directorio y prácticas independientes',flush=True)
