// Only the provider can read the register. No external fiscal or payment requests.
use super::*;
use panel::{e, hidden, page};
use std::fmt::Write;

pub(super) async fn script() -> impl IntoResponse {
    (
        [("content-type", "text/javascript; charset=utf-8")],
        include_str!("caja.js"),
    )
}
pub(super) fn cop(n: i64) -> String {
    let mut s = n.to_string();
    let mut i = s.len();
    while i > 3 {
        i -= 3;
        s.insert(i, '.');
    }
    format!("$ {s}")
}
fn receipt(db: &Connection, u: &User, id: &str, form: &str) -> Result<String> {
    let (raw, total, paid, date, voided) = db
        .query_row(
            "SELECT items,total,paid,datetime(created,'unixepoch','-5 hours'),voided IS NOT NULL
         FROM counter_sales WHERE shop=? AND id=?",
            params![u.shop, id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, i64>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, bool>(4)?,
                ))
            },
        )
        .optional()?
        .ok_or(Issue(404, "No se encontró el recibo."))?;
    let items: Vec<pos::Item> =
        serde_json::from_str(&raw).map_err(|_| Issue(500, "Recibo ilegible."))?;
    let mut out=format!("<article class=ticket><small>{date} · Colombia · #{}</small><h2>{}</h2><p>Simulación sin valor fiscal. No es factura ni documento equivalente electrónico POS.</p>",e(id),if voided{"Recibo anulado"}else{"Recibo de prueba"});
    for i in items {
        write!(
            out,
            "<div class=line><span>{} × {} a {}</span><b>{}</b></div>",
            i.qty,
            e(&i.name),
            cop(i.price),
            cop(i.qty * i.price)
        )
        .unwrap();
    }
    write!(out,"<h2>Total {}</h2><p>Efectivo simulado {} · Cambio {}</p><div class=tools><button id=print type=button>Imprimir</button><a href='/caja'>Nueva venta</a></div>",cop(total),cop(paid),cop(paid-total)).unwrap();
    if !voided && u.shop.starts_with("de0000000000000") {
        write!(out,"<details><summary>Ensayar facturación electrónica</summary><p>Descarga un ejemplo de Factus para su entorno de pruebas. Solo conserva cantidades y precios. Usa productos ficticios e impuestos simulados. LUPIN no envía ni valida facturas.</p><a download href='/caja/ensayo?ticket={}'>Descargar JSON de ensayo</a></details>",e(id)).unwrap();
    }
    if !voided && till::can_void(db, u, id)? {
        write!(out,"<details><summary>Anular esta prueba</summary><p>Se devuelven las unidades descontadas. El registro queda en el historial.</p><form method=post action='/panel'>{form}{}{}<button>Confirmar anulación</button></form></details>",hidden("action","void_sale"),hidden("id",id)).unwrap();
    }
    out.push_str("</article>");
    Ok(out)
}
pub(super) fn catalog(db: &Connection, shop: &str) -> Result<String> {
    let mut out = String::from(
        r#"<div class="checkout"><article><small>1 · Productos</small><h2>Elige productos</h2><label>Buscar en el catálogo<input type=search id=search placeholder="Nombre del producto" autocomplete=off></label><p id=matches role=status></p><div id=products>"#,
    );
    let mut st=db.prepare("SELECT p.id,p.name,p.price,i.available FROM products p LEFT JOIN inventory i ON i.product=p.id WHERE p.shop=? AND p.active AND COALESCE(i.available,1)>0 ORDER BY p.name COLLATE NOCASE")?;
    let mut rows = st.query([shop])?;
    let mut found = false;
    while let Some(row) = rows.next()? {
        found = true;
        let (id, name, price, stock) = (
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)?,
            row.get::<_, Option<i64>>(3)?,
        );
        let note = stock.map_or(String::new(), |n| format!(" · {n} disponibles"));
        write!(out,"<button type=button data-code='{}' data-price='{price}' data-limit='{}'><span>{}</span><small>+ {}{note}</small></button>",e(&id),stock.unwrap_or(20).min(20),e(&name),cop(price)).unwrap();
    }
    if !found {
        out.push_str("<p>Sin productos disponibles. Revisa el catálogo o vuelve más tarde.</p>");
    }
    Ok(out)
}
fn checkout(db: &Connection, u: &User, form: &str) -> Result<String> {
    let mut out = catalog(db, &u.shop)?;
    write!(out,r#"</div></article><article><small>2 · Efectivo simulado</small><h2>Tu venta</h2>
    <noscript>Activa JavaScript para calcular el cambio en esta caja.</noscript>
    <form id="sale" method=post action="/panel" autocomplete=off>{form}{}{}
    <input type=hidden name=cart><input type=hidden name=total>
    <div id=cart-table></div><div class=line><b>Total COP</b><output id=total-order></output></div>
    <label>Efectivo recibido en pesos<input name=paid id=paidAmount type=number inputmode=numeric min=100 max=1000000000 step=1 placeholder="0" required></label>
    <button type=button id=exact class=soft>Valor exacto</button>
    <output id=balance aria-live=polite></output><p id=feedback role=alert></p>
    <button id=confirm disabled>Registrar prueba</button></form>
    <small>Máximo 20 por producto y 30 unidades en total. Sin cobro ni envío.</small></article></div>"#,hidden("action","sale"),hidden("tag",&random(16))).unwrap();
    Ok(out)
}
pub(super) async fn home(
    State(s): State<Store>,
    h: HeaderMap,
    Query(q): Query<Fields>,
) -> Result<Response> {
    let db = s.lock().unwrap();
    let Ok(u) = web_user(&db, &h) else {
        return Ok(Redirect::to("/").into_response());
    };
    pos::vendor(&db, &u, &u.shop)?;
    let name: String =
        db.query_row("SELECT name FROM shops WHERE id=?", [&u.shop], |r| r.get(0))?;
    let form = format!(
        "{}{}{}",
        hidden("shop", &u.shop),
        hidden("city", &u.city),
        hidden("csrf", &csrf(&h))
    );
    let mut body=format!("<div class=tools><a href='/'>← Pedidos y catálogo</a><a href='#historial'>Ver historial</a></div><section><small>Caja POS · Solo pruebas · COP</small><h1>{}</h1><p>Sin cobros reales ni emisión DIAN</p></section>",e(&name));
    let id = field(&q, "ticket");
    if id.is_empty() {
        let (summary, shift) = till::panel(&db, &u, &form)?;
        body += &summary.replace(
            "<details class=guide id=turnos>",
            if field(&q, "turno") == "1" {
                "<details class=guide id=turnos open>"
            } else {
                "<details class=guide id=turnos>"
            },
        );
        body += &checkout(&db, &u, &format!("{form}{}", hidden("shift", &shift)))?;
    } else {
        body += &receipt(&db, &u, id, &form)?;
    }
    let (count,amount):(i64,i64)=db.query_row("SELECT COUNT(*),COALESCE(SUM(total),0) FROM counter_sales WHERE shop=? AND voided IS NULL AND created>=unixepoch(date('now','-5 hours'),'+5 hours')",[&u.shop],|r|Ok((r.get(0)?,r.get(1)?)))?;
    write!(body,"<article id=historial><small>Hoy · Hora de Colombia · Sin anulaciones ni domicilios</small><h2>Total de prueba {} · Movimientos ({count})</h2><p>Últimos 30 movimientos de caja</p>",cop(amount)).unwrap();
    let mut st=db.prepare("SELECT id,datetime(created,'unixepoch','-5 hours'),total,voided IS NOT NULL FROM counter_sales WHERE shop=? ORDER BY created DESC,rowid DESC LIMIT 30")?;
    let mut rows = st.query([&u.shop])?;
    while let Some(row) = rows.next()? {
        let id = row.get::<_, String>(0)?;
        write!(
            body,
            "<div class=line><a href='/caja?ticket={}'>{} · {}</a><b>{}</b></div>",
            e(&id),
            row.get::<_, String>(1)?,
            if row.get::<_, bool>(3)? {
                "Anulado"
            } else {
                "Ver recibo"
            },
            cop(row.get(2)?)
        )
        .unwrap();
    }
    body.push_str("</article><aside><p>Para facturar una venta real, utiliza una solución habilitada por el comercio. <a target=_blank rel='noreferrer noopener' href='https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/facturacion-gratuita-dian/'>Conocer la opción gratuita DIAN</a></p></aside><script src='/caja.js' defer></script>");
    let mut r = page("Caja POS", &body);
    r.headers_mut().insert("content-security-policy","default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'".parse().unwrap());
    Ok(r)
}
