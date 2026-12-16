"""Optional. Inspect offline by default, or send ONLY a synthetic test to Factus sandbox."""
import argparse
import getpass
import http.client
import json
from pathlib import Path
import re
import ssl
import sys


def prepare(data):
    # Rebuild from limited integer fields, never forward arbitrary text or personal details.
    ref = data["reference_code"]
    if not re.fullmatch(r'LAB-[0-9a-f]{20}', ref):
        raise ValueError
    rows = data["items"]
    if not isinstance(rows, list) or not 1 <= len(rows) <= 30:
        raise ValueError
    total = count = 0
    items = []
    for n, row in enumerate(rows, 1):
        qty, price = int(row['quantity']), int(row['price'])
        count += qty
        if count > 30 or not 1 <= qty <= 20 or not 100 <= price <= 10_000_000:
            raise ValueError
        total += qty * price
        items.append(dict(code_reference=f"DEMO-{n}", name=f"Producto de ensayo {n}",
                          quantity=str(qty), price=str(price), unit_measure_code="94",
                          standard_code="999", taxes=[dict(code="01", rate="0.00", is_excluded=True)]))
    safe = dict(document="01", operation_type="10", reference_code=ref,
                observation="ENSAYO LUPIN SIN VALOR FISCAL",
                payment_details=[dict(payment_form="1", payment_method_code="10", amount=str(total))],
                customer=dict(identification_document_code="13", identification="222222222222",
                              legal_organization_code="2", names="Consumidor final", tribute_code="ZZ"),
                items=items)
    if safe != data:
        raise ValueError
    return safe


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file', type=Path)
    parser.add_argument('--enviar-sandbox', action='store_true',
                        help='Envía cantidades y precios de prueba a Factus sandbox con tu token.')
    args = parser.parse_args()
    try:
        if args.file.stat().st_size > 65536:
            raise ValueError
        data = prepare(json.loads(args.file.read_text(encoding="utf-8")))
    except (OSError, ValueError, TypeError, KeyError, OverflowError):
        sys.exit("Archivo inválido. Exporta un recibo de la tienda ficticia sin editarlo.")
    print("Control local OK.", len(data["items"]), "líneas. COP", data["payment_details"][0]["amount"])
    if not args.enviar_sandbox:
        print("Prueba local. Sin transmisión ni validación fiscal.")
        return
    if not sys.stdin.isatty():
        sys.exit("Abre una terminal privada.")
    token = getpass.getpass("Token temporal de Factus sandbox: ").strip()
    if not token or not token.isascii() or not token.isprintable():
        sys.exit("Token inválido.")
    conn = http.client.HTTPSConnection("api-sandbox.factus.com.co", timeout=25,
                                       context=ssl.create_default_context())
    try:
        conn.request("POST", "/v2/bills/validate", json.dumps(data).encode(),
                     {"Content-Type": "application/json", "Accept": "application/json",
                      "Authorization": "Bearer " + token})
        response = conn.getresponse()
        print("Respuesta HTTP del entorno de pruebas", response.status)
        if response.status not in (200, 201):
            sys.exit("Revisa el token, rango y datos en Factus sandbox.")
        print("Revisa el estado del ensayo en Factus. No acredita emisión DIAN.")
    except (OSError, http.client.HTTPException):
        sys.exit("Respuesta incierta. Consulta la referencia en el sandbox antes de reintentar.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
