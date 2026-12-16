use super::*;
use std::fmt::Write;
fn e(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}
fn v<'a>(a: &'a Value, k: &str) -> &'a str {
    a[k].as_str().unwrap_or("")
}
fn arr<'a>(a: &'a Value, k: &str) -> &'a [Value] {
    a[k].as_array().map(Vec::as_slice).unwrap_or(&[])
}
fn page(title: &str, body: &str) -> Response {
    Html(format!(r#"<!doctype html><html lang="es-CO"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LUPIN Express · {title}</title><style>{}</style><main><header><b>LUPIN <i>express</i></b><small>Operación privada · COP</small></header>{body}<footer>Piloto privado · Pedidos sin cobros. La presencia en el directorio no acredita un convenio.</footer></main></html>"#,include_str!("panel.css"))).into_response()
}
fn login_page(msg: &str) -> Response {
    page(
        "Acceso",
        &format!(
            r#"<section class="intro"><small>Yopal · Saravena · Arauca · Puerto Carreño</small><h1>Tu centro de operación</h1><p>Administración y proveedores</p></section><article><h2>Acceso al piloto</h2><p>{}</p><form method="post" action="/entrada"><label>Clave privada<input type="password" name="key" minlength="40" autocomplete="current-password" required></label><button>Entrar</button></form></article>"#,
            e(msg)
        ),
    )
}
pub async fn enter(State(s): State<Store>, Form(d): Form<Fields>) -> Result<Response> {
    let db = s.lock().unwrap();
    let Ok(u) = login(&db, field(&d, "key")) else {
        return Ok(login_page("Revisa tu clave."));
    };
    if !u.admin() && u.role != "proveedor" {
        return Ok(login_page("Usa la aplicación Android de tu perfil."));
    }
    let token = random(32);
    db.execute("DELETE FROM sessions WHERE expires<=unixepoch()", [])?;
    db.execute("DELETE FROM sessions WHERE uid=?1 AND rowid NOT IN (SELECT rowid FROM sessions WHERE uid=?1 ORDER BY rowid DESC LIMIT 4)",[&u.id])?;
    db.execute(
        "INSERT INTO sessions VALUES(?,?,unixepoch()+28800)",
        params![hash(&token), u.id],
    )?;
    let mut r = Redirect::to("/").into_response();
    let secure = if env::var("LUPIN_LOCAL_HTTP").as_deref() == Ok("1") {
        "".to_string()
    } else {
        "; Secure".to_string()
    };
    r.headers_mut().insert(
        "set-cookie",
        format!("lupin={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800{secure}")
            .parse()
            .unwrap(),
    );
    Ok(r)
}
pub async fn post_form(
    State(s): State<Store>,
    h: HeaderMap,
    Form(d): Form<Fields>,
) -> Result<Response> {
    let mut db = s.lock().unwrap();
    let u = web_user(&db, &h)?;
    check(
        bool::from(csrf(&h).as_bytes().ct_eq(field(&d, "csrf").as_bytes())),
        "Vuelve a iniciar sesión.",
    )?;
    if field(&d, "action") == "exit" {
        db.execute("DELETE FROM sessions WHERE token=?", [hash(cookie(&h))])?;
        let mut r = Redirect::to("/").into_response();
        r.headers_mut().insert(
            "set-cookie",
            "lupin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
                .parse()
                .unwrap(),
        );
        return Ok(r);
    }
    let c = field(&d, "city");
    let vendor = field(&d, "shop");
    let mut back = format!("/?city={}", if city_ok(c) { c } else { "yopal" });
    if !vendor.is_empty() && vendor.len() <= 32 && vendor.chars().all(|x| x.is_ascii_hexdigit()) {
        write!(back, "&shop={vendor}").unwrap();
    }
    let response=match actions::mutate(&mut db,&u,&d){
  Ok(a) if a["access"].is_string()=>page("Acceso creado",&format!("<article><small>Clave de acceso · {} · {}</small><h2>{}</h2><p>Guarda esta clave ahora. Solo se muestra una vez. Úsala únicamente en el servidor de tu piloto.</p><code>{}</code><a href='{}'>Volver al panel</a></article>",e(field(&d,"role")),e(c),e(field(&d,"name")),v(&a,"access"),e(&back))),
  Ok(_)=>Redirect::to(&back).into_response(),
  Err(err)=>page("Revisa el cambio",&format!("<article><h2>No se guardó el cambio</h2><p>{}</p><a href='{}'>Volver al panel</a></article>",err.1,e(&back)))
 };
    Ok(response)
}
fn hidden(k: &str, x: &str) -> String {
    format!("<input type=hidden name='{k}' value='{}'>", e(x))
}
fn status(s: &str) -> &str {
    match s {
        "new" => "Nuevo",
        "preparing" => "En preparación",
        "ready" => "Listo",
        "assigned" => "Asignado",
        "route" => "En camino",
        "done" => "Entregado",
        "cancelled" => "Cancelado",
        _ => "Pendiente",
    }
}
fn score(item: &Value) -> String {
    let rating = &item["rating"];
    let Some(n) = rating["scoreTenths"].as_i64() else {
        return "Sin calificaciones".into();
    };
    format!(
        "★ {},{} de 5 · {} opiniones",
        n / 10,
        n % 10,
        rating["votes"]
    )
}
fn reasons() -> &'static str {
    "<label>Motivo<select name=reason required><option value=''>Elegir motivo</option><option value=privacy>Datos personales</option><option value=abuse>Maltrato o acoso</option><option value=spam>Publicidad o contenido ajeno</option></select></label>"
}
pub async fn home(
    State(s): State<Store>,
    h: HeaderMap,
    Query(q): Query<Fields>,
) -> Result<Response> {
    let db = s.lock().unwrap();
    let Ok(u) = web_user(&db, &h) else {
        return Ok(login_page("Usa la clave asignada a tu perfil."));
    };
    let city = if u.admin() {
        if city_ok(field(&q, "city")) {
            field(&q, "city")
        } else {
            "yopal"
        }
    } else {
        &u.city
    };
    let data = board(&db, &u, city)?;
    drop(db);
    let shops = arr(&data, "shops");
    let orders = arr(&data, "orders");
    let accounts = arr(&data, "accounts");
    let f = |action: &str, body: &str, button: &str| {
        format!(
            "<form method=post action='/panel'>{}{}{}{body}<button>{button}</button></form>",
            hidden("csrf", &csrf(&h)),
            hidden("city", city),
            hidden("action", action)
        )
    };
    let mut body = format!(
        "<div class='bar'><strong>{} · {}</strong>{}</div>",
        e(&u.name),
        e(&u.role),
        f("exit", "", "Salir")
    );
    let town = CITIES.iter().find(|p| p.0 == city).unwrap().1;
    write!(body,"<section class='intro'><small>Centro de operación</small><h1>{town}</h1><p>{} fichas · {} abiertos para pruebas</p>",shops.len(),shops.iter().filter(|a|a["open"]==1).count()).unwrap();
    if u.admin() {
        body.push_str("<nav>");
        for (id, name) in CITIES {
            let t = arr(&data, "totals").iter().find(|a| a["city"] == id);
            let n = |k: &str| t.and_then(|o| o[k].as_i64()).unwrap_or(0);
            write!(body,"<a class='{}' href='/?city={id}'>{name}<small>{} en curso · {} entregados<br>COP {} · {} cancelados</small></a>",if city==id{"selected"}else{""},n("pending"),n("done"),n("volume"),n("cancelled")).unwrap();
        }
        body.push_str("</nav>");
    }
    body.push_str("</section>");
    if u.admin() {
        let pending = arr(&data, "moderation");
        write!(body,"<details class=queue {}><summary>Moderación de reseñas · {} por revisar</summary><p>Verifica datos personales, acoso o publicidad. Las estrellas se conservan al ocultar un comentario. Una opinión negativa por sí sola es válida.</p><div class=grid>",if !pending.is_empty() {"open"} else {""},if pending.len()==50{"50+".to_owned()}else{pending.len().to_string()}).unwrap();
        for review in pending {
            let rid = hidden("id", v(review, "id"));
            let pending = v(review, "state") == "pending";
            let flags = v(review, "flags")
                .replace("privacy", "privacidad")
                .replace("abuse", "acoso")
                .replace("spam", "publicidad");
            write!(body,"<article><small>{}</small><h3>{}</h3><p class=stars>★ {} de 5 · Entrega verificada</p><blockquote>{}</blockquote>", if pending {"Por publicar".to_owned()} else {format!("Reportada por {}",e(&flags))},e(v(review,"name")),review["shopScore"],e(v(review,"body"))).unwrap();
            body += &f(
                "moderate",
                &format!("{rid}{}", hidden("decision", "published")),
                if pending {
                    "Publicar texto"
                } else {
                    "Mantener publicado"
                },
            );
            body += &f(
                "moderate",
                &format!("{rid}{}{}", hidden("decision", "hidden"), reasons()),
                "Ocultar texto",
            );
            body += "</article>";
        }
        body += "</div></details>";
    }
    body.push_str("<div class=bar><h2>Pedidos</h2><a href=''>Actualizar</a></div>");
    if orders.is_empty() {
        body.push_str("<article>Sin pedidos. Verifica un comercio, carga su oferta y activa los accesos de prueba.</article>")
    }
    body.push_str("<div class=grid>");
    for o in orders {
        let from = v(o, "stage");
        let id = v(o, "id");
        write!(body,"<article><small>{} · {}</small><h3>{}</h3><p>{}</p><p>Destino · {}<br>Repartidor · {}</p><b>COP {} · Envío incluido</b>",e(id),status(from),e(v(o,"name")),e(v(o,"summary")),e(v(o,"dest")),if v(o,"driverName").is_empty(){"Sin asignar".to_string()}else{e(v(o,"driverName"))},o["total"]).unwrap();
        let button = |to: &str, title: &str, more: &str| {
            f(
                "move",
                &format!(
                    "{}{}{}{more}",
                    hidden("id", id),
                    hidden("from", from),
                    hidden("to", to)
                ),
                title,
            )
        };
        if from == "new" {
            body += &button("preparing", "Aceptar y preparar", "")
        }
        if from == "preparing" {
            body += &button("ready", "Listo para recoger", "")
        }
        if u.admin() && ["ready", "assigned"].contains(&from) {
            let people = accounts
                .iter()
                .filter(|a| {
                    a["role"] == "repartidor"
                        && !orders.iter().any(|o| {
                            o["driver"] == a["id"] && matches!(v(o, "stage"), "route" | "assigned")
                        })
                })
                .map(|a| {
                    format!(
                        "<option value='{}'>{}</option>",
                        e(v(a, "id")),
                        e(v(a, "name"))
                    )
                })
                .collect::<String>();
            if !people.is_empty() {
                body += &button(
                    "assigned",
                    "Asignar",
                    &format!("<select name=driver aria-label='Repartidor'>{people}</select>"),
                )
            }
            if from == "assigned" {
                body += &button("ready", "Liberar", "")
            }
        }
        if from == "new" || u.admin() && matches!(from, "preparing" | "ready" | "assigned") {
            body += &format!(
                "<details><summary>Cancelar</summary>{}</details>",
                button("cancelled", "Confirmar cancelación", "")
            )
        }
        body.push_str("</article>");
    }
    body.push_str("</div>");
    let target = if u.admin() {
        field(&q, "shop")
    } else {
        u.shop.as_str()
    };
    if let Some(a) = shops.iter().find(|a| a["id"] == target) {
        let sid = hidden("shop", target);
        write!(body,"<h2>Gestionar negocio</h2><article><small>{}</small><h3>{}</h3><p>{}</p><a href='{}' rel='noopener noreferrer' target='_blank'>Ver fuente</a>",e(v(a,"category")),e(v(a,"name")),e(v(a,"address")),e(v(a,"source"))).unwrap();
        write!(body,"<div class=rating><small>Compras verificadas del piloto</small><h3 class=stars>{}</h3>",score(a)).unwrap();
        if let Some(n) = a["rating"]["votes"].as_i64() {
            for (i, key) in ["one", "two", "three", "four", "five"]
                .iter()
                .enumerate()
                .rev()
            {
                let k = a["rating"][*key].as_i64().unwrap_or(0);
                write!(body,"<div class=scale><span>{} ★</span><meter value='{k}' max='{n}'>{k}</meter><span>{k}</span></div>",i+1).unwrap();
            }
            body += "<p>Últimos comentarios publicados</p>";
            for r in arr(&data, "reviews").iter().filter(|r| r["shop"] == target) {
                write!(
                    body,
                    "<blockquote><b>★ {} de 5</b><p>{}</p></blockquote>",
                    r["shopScore"],
                    e(v(r, "body"))
                )
                .unwrap();
                let rid = hidden("id", v(r, "id"));
                if u.admin() {
                    body += &f(
                        "moderate",
                        &format!("{sid}{rid}{}{}", hidden("decision", "hidden"), reasons()),
                        "Ocultar texto",
                    );
                } else if r["reported"] == 1 {
                    body += "<small>Reporte enviado</small>";
                } else {
                    body += &format!(
                        "<details><summary>Reportar comentario</summary>{}</details>",
                        f(
                            "report",
                            &format!("{rid}{}", reasons()),
                            "Enviar a revisión"
                        )
                    );
                }
            }
        }
        body += "</div>";
        if u.admin() {
            body+=&f("approve",&format!("{sid}<label>Envío en COP<input type=number min=0 max=1000000 value='{}' required name=fee></label><label><input type=checkbox value=si name=verified {}> Confirmé el convenio y la tarifa</label>",a["fee"],if a["approved"]==1{"checked"}else{""}),"Guardar validación");
        }
        if a["approved"] == 1 {
            body += &f(
                "hours",
                &sid,
                if a["open"] == 1 {
                    "Cerrar negocio"
                } else {
                    "Abrir para pruebas"
                },
            )
        } else {
            body.push_str("<p>Pendiente de validación. Los pedidos están inactivos.</p>")
        }
        body.push_str(
            "<h3>Catálogo</h3><p>Para cambiar un precio usa el mismo nombre del producto.</p>",
        );
        body+=&f("product",&format!("{sid}<label>Producto<input name=name maxlength=72 required></label><label>Precio COP<input name=price min=100 max=10000000 type=number required></label>"),"Guardar producto");
        for p in arr(&data, "products")
            .iter()
            .filter(|p| p["shop"] == target)
        {
            body += &f(
                "stock",
                &format!(
                    "{sid}{}<span>{} · COP {}</span>",
                    hidden("id", v(p, "id")),
                    e(v(p, "name")),
                    p["price"]
                ),
                if p["active"] == 1 {
                    "Agotar"
                } else {
                    "Reactivar"
                },
            );
        }
        if u.admin() {
            body+=&f("account",&format!("{sid}<input type=hidden name=role value=proveedor><label>Alias del proveedor<input name=name required maxlength=54></label>"),"Crear acceso de proveedor")
        }
        body.push_str("</article>");
    }
    if u.admin() {
        body.push_str("<h2>Accesos por ciudad</h2><article>");
        body+=&f("account","<label>Perfil<select name=role><option value=comprador>Comprador</option><option value=repartidor>Repartidor</option></select></label><label>Alias<input name=name required maxlength=54></label>","Crear acceso");
        for a in accounts {
            let biz = shops
                .iter()
                .find(|x| x["id"] == a["shop"])
                .map(|x| v(x, "name"))
                .unwrap_or("");
            write!(
                body,
                "<details><summary>{} · {} {}</summary>{}</details>",
                e(v(a, "name")),
                e(v(a, "role")),
                e(biz),
                format_args!(
                    "{}{}",
                    f(
                        "rotate",
                        &format!(
                            "{}{}{}",
                            hidden("id", v(a, "id")),
                            hidden("role", v(a, "role")),
                            hidden("name", v(a, "name"))
                        ),
                        "Cambiar clave y cerrar sesiones"
                    ),
                    f("revoke", &hidden("id", v(a, "id")), "Revocar acceso")
                )
            )
            .unwrap();
        }
        let query = field(&q, "q").to_lowercase();
        write!(body,"</article><h2>Directorio de {town}</h2><form method=get>{}<input name=q placeholder='Nombre, categoría o dirección' value='{}'><button>Buscar</button></form><div class=grid>",hidden("city",city),e(&query)).unwrap();
        for a in shops.iter().filter(|a| {
            ["category", "name", "address"]
                .iter()
                .any(|k| v(a, k).to_lowercase().contains(&query))
        }) {
            write!(body,"<article><small>{} · {}</small><h3>{}</h3><p class=stars>{}</p><p>{}</p><a href='/?city={city}&amp;shop={}'>Gestionar</a> · <a target=_blank rel=noopener href='{}'>Fuente</a></article>",e(v(a,"category")),if a["open"]==1{"Abierto"}else if a["approved"]==1{"Cerrado"}else{"Sin validar"},e(v(a,"name")),score(a),e(v(a,"address")),e(v(a,"id")),e(v(a,"source"))).unwrap();
        }
        body.push_str("</div>");
    }
    Ok(page("Operación", &body))
}
