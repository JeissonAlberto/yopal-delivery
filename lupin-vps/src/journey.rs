// Browser clients for the same authenticated order and review actions as Android.
use super::*;
use panel::{arr, e, hidden, page, score, status, v};
use register::cop;
use std::fmt::Write;

pub(super) fn credentials(a: &Value, city: &str) -> Response {
    let mut body=String::from("<section><small>Equipo privado · Solo ensayo</small><h1>Tu tienda de prueba</h1><p>Estas tres claves son para el navegador. Guarda cada una en privado. Para usar Android, vuelve al panel y genera un código en Accesos por ciudad.</p></section><div class=grid>");
    for profile in arr(a, "profiles") {
        let task = match v(profile, "role") {
            "comprador" => {
                "1 · Pide un café. Cuando esté en camino, consulta el PIN. Después califica."
            }
            "proveedor" => {
                "2 · Acepta el pedido y márcalo listo. La caja es solo para ventas de mostrador."
            }
            _ => "3 · Acepta el reparto, confirma la recogida y pide el PIN al entregar.",
        };
        write!(
            body,
            "<article><h2>{}</h2><p>{task}</p><code data-role='{}'>{}</code></article>",
            e(v(profile, "name")),
            e(v(profile, "role")),
            e(v(profile, "access"))
        )
        .unwrap();
    }
    write!(body,"</div><p>Para alternar en un solo navegador, cierra sesión antes de entrar con otra clave. Para probar en simultáneo, usa perfiles de navegador distintos o dispositivos separados. Las pestañas normales comparten la sesión.</p><div class=tools><a href='/?city={city}&amp;shop={}#tienda'>Volver al panel</a></div>",e(v(a,"id"))).unwrap();
    page("Equipo de prueba", &body)
}

pub(super) fn home(db: &Connection, u: &User, h: &HeaderMap, q: &Fields) -> Result<Response> {
    let buyer = u.role == "comprador";
    let common = format!("{}{}", hidden("csrf", &csrf(h)), hidden("city", &u.city));
    let form = |action: &str, fields: &str, label: &str| {
        format!(
            "<form method=post action='/panel'>{common}{}{fields}<button>{label}</button></form>",
            hidden("action", action)
        )
    };
    let city = CITIES
        .iter()
        .find(|c| c.0 == u.city)
        .ok_or(Issue(409, "Ciudad no disponible."))?
        .1;
    let mut body=format!("<div class=bar><b>{} · {}</b>{}</div><section><small>{city} · Sin cobros reales</small><h1>{}</h1></section>",e(&u.name),e(&u.role),form("exit","","Salir"),if buyer{"Pedir a domicilio"}else{"Mis repartos"});
    let chosen = field(q, "shop");
    if buyer && !chosen.is_empty() {
        let row=db.query_row("SELECT name,fee FROM shops WHERE listed AND approved AND opened AND city=? AND id=?",params![u.city,chosen],|r|Ok((r.get::<_,String>(0)?,r.get::<_,i64>(1)?))).optional()?;
        let Some((name, fee)) = row else {
            return Ok(page("Local cerrado","<article><p>Este negocio no admite pedidos.</p><a href='/'>Volver a locales</a></article>"));
        };
        write!(body,r#"<div class=tools><a href='/'>← Volver a locales</a><b>{}</b></div>{}</div></article>
        <article><small>2 · Entrega de prueba</small><h2>Mi bolsa</h2>
        <noscript>Activa JavaScript para agregar productos.</noscript>
        <form id=sale data-fee='{fee}' method=post action='/panel' autocomplete=off>{common}{}{}{}
        <input type=hidden name=cart><input type=hidden name=total><div id=cart-table></div>
        <p>Envío {}</p><div class=line><b>Total COP</b><output id=total-order></output></div>
        <label>Punto de entrega ficticio<input name=dest minlength=2 maxlength=100 placeholder="Ej. Punto de prueba 1" required></label>
        <output id=balance aria-live=polite></output><p id=feedback role=alert></p>
        <button id=confirm disabled>Confirmar pedido de prueba</button></form></article></div>
        <script src='/caja.js' defer></script>"#,e(&name),register::catalog(db,chosen)?,hidden("shop",chosen),hidden("action","order"),hidden("tag",&random(16)),cop(fee)).unwrap();
        let mut res = page("Mi bolsa", &body);
        res.headers_mut().insert("content-security-policy","default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'".parse().unwrap());
        return Ok(res);
    }
    let orders = order_list(db, u, &u.city)?;
    let list = orders.as_array().unwrap();
    let active = list
        .iter()
        .any(|o| matches!(v(o, "stage"), "assigned" | "route"));
    body.push_str("<div class=tools><a href='/#pedidos'>Actualizar pedidos</a>");
    if buyer {
        body.push_str("<a class=primary href='#locales'>Elegir local</a><a href='#directorio'>Directorio local</a>");
    }
    body.push_str("</div><h2 id=pedidos>Pedidos</h2>");
    if list.is_empty() {
        body.push_str(if buyer {
            "<p>Tu primer pedido aparecerá aquí. Usa solo datos de prueba.</p>"
        } else {
            "<p>Cuando el comercio marque un pedido listo, pulsa Actualizar pedidos para verlo.</p>"
        });
    }
    let mut history = false;
    for o in list {
        let from = v(o, "stage");
        if !buyer && active && from == "ready" {
            continue;
        }
        if !history && matches!(from, "done" | "cancelled") {
            history = true;
            body.push_str("<h2>Historial</h2>");
        }
        let id = hidden("id", v(o, "id"));
        let change = |to: &str, more: &str, button: &str| {
            form(
                "move",
                &format!("{id}{}{}{more}", hidden("from", from), hidden("to", to)),
                button,
            )
        };
        write!(
            body,
            "<article><small>{} · {}</small><h3>{}</h3><p>{}</p><b>Total {} · Envío {}</b>",
            e(v(o, "id")),
            status(from),
            e(v(o, "name")),
            e(v(o, "summary")),
            cop(o["total"].as_i64().unwrap()),
            cop(o["fee"].as_i64().unwrap())
        )
        .unwrap();
        if v(o, "dest") != "Privado" {
            write!(body, "<p>Entrega · {}</p>", e(v(o, "dest"))).unwrap();
        }
        if buyer {
            if from == "new" {
                write!(
                    body,
                    "<details><summary>Cancelar pedido</summary>{}</details>",
                    change("cancelled", "", "Confirmar cancelación")
                )
                .unwrap();
            }
            if from == "route" {
                write!(body,"<h3>PIN de entrega <strong id=pin>{}</strong></h3><p>Compártelo solo al recibir el pedido.</p>",e(v(o,"pin"))).unwrap();
            }
            if from == "done" {
                if o["shopScore"].is_number() {
                    write!(
                        body,
                        "<p>Calificación guardada · Comercio {}/5 · Reparto {}/5</p>",
                        o["shopScore"], o["driverScore"]
                    )
                    .unwrap();
                } else {
                    let select = |k: &str, label: &str| {
                        format!("<label>{label}<select name={k} required><option value=''>Elige de 1 a 5</option><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></label>")
                    };
                    body+=&form("review",&format!("{id}{}{}<label>Comentario sin datos personales<input name=body maxlength=400></label>",select("shopScore","Comercio"),select("driverScore","Reparto")),"Enviar calificación");
                }
            }
        } else {
            if matches!(from, "ready" | "assigned") {
                write!(body, "<p>Recoger · {}</p>", e(v(o, "pickup"))).unwrap();
            }
            match from{
                "ready"=>body+=&change("assigned","","Aceptar reparto"),
                "assigned"=>{body+=&change("route","","Confirmar recogida");write!(body,"<details><summary>Liberar pedido</summary>{}</details>",change("ready","","Confirmar liberación")).unwrap();}
                "route"=>body+=&change("done","<label>PIN del comprador<input name=pin inputmode=numeric type=password pattern='[0-9]{4}' maxlength=4 autocomplete=off required></label>","Confirmar entrega"),
                _=>{}
            }
        }
        body.push_str("</article>");
    }
    if buyer {
        let mut data = json!({"shops":sql(db,"SELECT id,name,address,category,source,approved,opened AS open,fee FROM shops WHERE city=? AND listed ORDER BY opened DESC,name",[&u.city])?});
        reviews::attach(db, u, &u.city, &mut data)?;
        body.push_str("<h2 id=locales>Locales abiertos para pruebas</h2><div class=grid>");
        if !arr(&data, "shops")
            .iter()
            .any(|a| a["open"] == 1 && a["approved"] == 1)
        {
            body.push_str(
                "<p>Pide al administrador que prepare la tienda ficticia de tu ciudad.</p>",
            );
        }
        for a in arr(&data, "shops")
            .iter()
            .filter(|a| a["open"] == 1 && a["approved"] == 1)
        {
            write!(body,"<article><h3>{}</h3><p>{}</p><p>{}</p><div class=tools><a class=primary href='/?shop={}'>Ver productos</a><b>Envío {}</b></div>",e(v(a,"name")),e(v(a,"address")),score(a),e(v(a,"id")),cop(a["fee"].as_i64().unwrap())).unwrap();
            for r in arr(&data, "reviews")
                .iter()
                .filter(|r| r["shop"] == a["id"])
            {
                write!(
                    body,
                    "<blockquote>★ {} · {}</blockquote>",
                    r["shopScore"],
                    e(v(r, "body"))
                )
                .unwrap();
            }
            body.push_str("</article>");
        }
        body.push_str("</div>");
        body += &panel::directory(arr(&data, "shops"), q, &u.city, city, false);
    }
    Ok(page(if buyer { "Mis pedidos" } else { "Repartos" }, &body))
}
