use super::*;
use std::fmt::Write;
pub(super) fn e(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}
pub(super) fn v<'a>(a: &'a Value, k: &str) -> &'a str {
    a[k].as_str().unwrap_or("")
}
pub(super) fn arr<'a>(a: &'a Value, k: &str) -> &'a [Value] {
    a[k].as_array().map(Vec::as_slice).unwrap_or(&[])
}
pub(super) fn page(title: &str, body: &str) -> Response {
    let shortcut = if desktop::active() {
        "<a class=pcback href='/pc'>Cambiar perfil</a>"
    } else {
        "<small>Operación privada · COP</small>"
    };
    Html(format!(r#"<!doctype html><html lang="es-CO"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LUPIN Express · {title}</title><style>{}</style><main><header><b>LUPIN <i>express</i></b>{shortcut}</header>{body}<footer>Piloto privado · Pedidos sin cobros. La presencia en el directorio no acredita un convenio.</footer></main></html>"#,include_str!("panel.css"))).into_response()
}
fn login_page(msg: &str) -> Response {
    page(
        "Acceso",
        &format!(
            r#"<section class="intro"><small>Yopal · Saravena · Arauca · Puerto Carreño</small><h1>Tu centro de operación</h1><p>Administración, comercios, compradores y reparto</p></section><article><h2>Acceso al piloto</h2><p>{}</p><form method="post" action="/entrada"><label>Clave privada<input type="password" name="key" minlength="40" autocomplete="current-password" required></label><button>Entrar</button></form></article>"#,
            e(msg)
        ),
    )
}
pub async fn enter(
    State(s): State<Store>,
    h: HeaderMap,
    Form(d): Form<Fields>,
) -> Result<Response> {
    let db = s.lock().unwrap();
    let Ok(u) = login(&db, field(&d, "key")) else {
        return Ok(login_page("Revisa tu clave."));
    };
    if !cookie(&h).is_empty() {
        db.execute("DELETE FROM sessions WHERE token=?", [hash(cookie(&h))])?;
    }
    let token = random(32);
    db.execute("DELETE FROM sessions WHERE expires<=unixepoch()", [])?;
    db.execute("DELETE FROM sessions WHERE uid=?1 AND length(token)=64 AND rowid NOT IN (SELECT rowid FROM sessions WHERE uid=?1 AND length(token)=64 ORDER BY rowid DESC LIMIT 4)",[&u.id])?;
    db.execute(
        "INSERT INTO sessions VALUES(?,?,unixepoch()+28800)",
        params![hash(&token), u.id],
    )?;
    let mut r = Redirect::to("/").into_response();
    let secure = if desktop::local_http() {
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
    let Ok(u) = web_user(&db, &h) else {
        return Ok(login_page(
            "La sesión venció. Vuelve a entrar y revisa el estado antes de repetir.",
        ));
    };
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
    let action = field(&d, "action");
    if matches!(action, "inventory" | "product" | "stock") {
        back.push_str("#catalogo");
    }
    if matches!(action, "approve" | "hours") {
        back.push_str("#tienda");
    }
    if matches!(action, "sale" | "void_sale") {
        back = "/caja".into();
    }
    if matches!(u.role.as_str(), "comprador" | "repartidor") {
        back = "/#pedidos".into();
    }
    if matches!(action, "open_shift" | "close_shift") {
        back = "/caja?turno=1#turnos".into();
    }
    if matches!(action, "approve_rider" | "deny_rider") {
        back.push_str("#solicitudes");
    }
    let response=match actions::mutate(&mut db,&u,&d){
  Ok(a) if action=="invite"=>{
    let t=&a["invitation"];
    page("Invitar al celular",&format!("<article><small>Acceso a la app de {}</small><h2>{}</h2><p>Código de un solo uso. Vence en 10 minutos.</p><code style='letter-spacing:0.1em;font-size:24px'>{}</code><p>Envía solo los ocho números por un canal privado. En LUPIN Express, la persona elige el modo correspondiente, toca «Tengo un código» y los escribe. Al entrar se cerrará el acceso del celular anterior.</p><a href='{}#accesos'>Volver a accesos</a></article>",e(v(t,"role")),e(v(t,"name")),e(v(t,"code")),e(&back)))
  },
  Ok(a) if action=="kit"=>journey::credentials(&a,c),
  Ok(a) if a["access"].is_string()=>page("Acceso creado",&format!("<article><small>Clave de acceso · {} · {}</small><h2>{}</h2><p>Guarda esta clave ahora. Solo se muestra una vez. Úsala únicamente en el servidor de tu piloto.</p><code>{}</code><a href='{}'>Volver al panel</a></article>",e(field(&d,"role")),e(c),e(field(&d,"name")),v(&a,"access"),e(&back))),
  Ok(a) if matches!(action,"sale"|"void_sale")=>Redirect::to(&format!("/caja?ticket={}",v(&a,"id"))).into_response(),
  Ok(a) if action=="demo"=>Redirect::to(&format!("/?city={c}&shop={}#tienda",v(&a,"id"))).into_response(),
  Ok(_)=>Redirect::to(&back).into_response(),
  Err(err)=>page("Revisa el cambio",&format!("<article><h2>No se guardó el cambio</h2><p>{}</p><a href='{}'>Volver y actualizar</a></article>",err.1,e(&back)))
 };
    Ok(response)
}
pub(super) fn hidden(k: &str, x: &str) -> String {
    format!("<input type=hidden name='{k}' value='{}'>", e(x))
}
pub(super) fn status(s: &str) -> &str {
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
pub(super) fn score(item: &Value) -> String {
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
    if matches!(u.role.as_str(), "comprador" | "repartidor") {
        return journey::home(&db, &u, &h, &q);
    }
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
    let active = orders
        .iter()
        .filter(|o| !matches!(v(o, "stage"), "done" | "cancelled"))
        .count();
    write!(
        body,
        "<div class=tools><a href='#pedidos'>Pedidos activos ({active})</a>"
    )
    .unwrap();
    if u.admin() {
        write!(
            body,
            "<a href='#solicitudes'>Solicitudes de reparto ({})</a>",
            arr(&data, "riderApplications").len()
        )
        .unwrap();
        body.push_str("<a href='#directorio'>Buscar negocio</a><a href='#accesos'>Crear accesos</a><a href='#resenas'>Reseñas</a>");
    } else {
        body.push_str("<a href='#catalogo'>Catálogo e inventario</a>");
        if shops.first().is_some_and(|a| a["approved"] == 1) {
            body.push_str("<a class=primary href='/caja'>Abrir caja POS</a>");
        }
    }
    body.push_str("</div>");
    if u.admin() {
        body+=&format!("<details class=guide><summary>Primer ensayo en {town}</summary><p>Crea la tienda ficticia y tres accesos individuales en un paso. Cada pulsación genera un equipo nuevo. Si ya tienes tus claves, usa la segunda opción.</p>{}{}</details>",f("kit",&hidden("tag",&random(16)),"Crear equipo de prueba"),f("demo","","Preparar o ver tienda ficticia"));
    } else if let Some(shop) = shops.first() {
        write!(body,"<article><small>Mi establecimiento</small><h2>{}</h2><p>{}</p></article>",e(v(shop,"name")),if shop["approved"]!=1{"Pide al administrador que valide el negocio."}else if shop["open"]==1{"Recibes pedidos. Pulsa Actualizar para consultar los nuevos. La caja registra solo ventas de mostrador."}else{"Domicilios cerrados. Puedes ensayar en caja. Para recibir pedidos revisa el catálogo y abre el negocio."}).unwrap();
    }
    if u.admin() {
        let pending = arr(&data, "moderation");
        write!(body,"<details id=resenas class=queue {}><summary>Moderación de reseñas · {} por revisar</summary><p>Verifica datos personales, acoso o publicidad. Las estrellas se conservan al ocultar un comentario. Una opinión negativa por sí sola es válida.</p><div class=grid>",if !pending.is_empty() {"open"} else {""},if pending.len()==50{"50+".to_owned()}else{pending.len().to_string()}).unwrap();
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
    body.push_str("<div class=bar id=pedidos><h2>Pedidos</h2><a href=''>Actualizar</a></div>");
    if orders.is_empty() {
        body.push_str("<article>Sin pedidos. Verifica un comercio, carga su oferta y activa los accesos de prueba.</article>")
    }
    body.push_str("<div class=grid>");
    for (index, o) in orders.iter().enumerate() {
        if index == active {
            write!(
                body,
                "</div><details><summary>Historial de pedidos ({})</summary><div class=grid>",
                orders.len() - active
            )
            .unwrap();
        }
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
    if active < orders.len() {
        body.push_str("</details>");
    }
    let target = if u.admin() {
        field(&q, "shop")
    } else {
        u.shop.as_str()
    };
    if let Some(a) = shops.iter().find(|a| a["id"] == target) {
        let sid = hidden("shop", target);
        write!(body,"<h2 id=tienda>Gestionar negocio</h2><article><small>{}</small><h3>{}</h3><p>{}</p><a href='{}' rel='noopener noreferrer' target='_blank'>Ver fuente</a>",e(v(a,"category")),e(v(a,"name")),e(v(a,"address")),e(v(a,"source"))).unwrap();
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
                &format!(
                    "{sid}{}",
                    hidden("desired", if a["open"] == 1 { "0" } else { "1" })
                ),
                if a["open"] == 1 {
                    "Cerrar domicilios"
                } else {
                    "Abrir para pruebas"
                },
            )
        } else {
            body.push_str("<p>Pendiente de validación. Los pedidos están inactivos.</p>")
        }
        body.push_str(
            "<h3 id=catalogo>Catálogo e inventario</h3><p>Usa el mismo nombre para actualizar un precio. Activa el conteo por producto para compartir unidades entre caja y domicilios. Indica solo las unidades disponibles, sin las ya reservadas.</p>",
        );
        body+=&f("product",&format!("{sid}<label>Producto<input name=name maxlength=72 required></label><label>Precio COP<input name=price min=100 max=10000000 type=number required></label>"),"Guardar producto");
        for p in arr(&data, "products")
            .iter()
            .filter(|p| p["shop"] == target)
        {
            let available = p["available"].as_i64();
            let label = available.map_or("Disponibilidad manual".to_owned(), |n| {
                format!("{n} unidades disponibles")
            });
            write!(body, "<div class=product><small>{label}</small>").unwrap();
            body += &f(
                "stock",
                &format!(
                    "{sid}{}{}<span>{} · COP {}</span>",
                    hidden("id", v(p, "id")),
                    hidden("desired", if p["active"] == 1 { "0" } else { "1" }),
                    e(v(p, "name")),
                    p["price"]
                ),
                if p["active"] == 1 {
                    "Pausar"
                } else {
                    "Reactivar"
                },
            );
            let fields=format!("{sid}{}{}<label>Unidades disponibles<input required name=qty type=number inputmode=numeric min=0 max=1000000 value='{}'></label>",hidden("id",v(p,"id")),hidden("revision",&p["revision"].to_string()),available.map(|n|n.to_string()).unwrap_or_default());
            write!(body,"<details><summary>{} · {}</summary><p>Al llegar a cero se detienen las ventas de este producto. El conteo seguirá activo. Si está pausado, reactívalo aparte.</p>{}</details></div>",if available.is_some(){"Ajustar existencias"}else{"Activar conteo"},e(v(p,"name")),f("inventory",&fields,"Guardar unidades")).unwrap();
        }
        if u.admin() {
            body+=&f("account",&format!("{sid}<input type=hidden name=role value=proveedor><label>Alias del proveedor<input name=name required maxlength=54></label>"),"Crear acceso de proveedor")
        }
        body.push_str("</article>");
    }
    if u.admin() {
        let applications = arr(&data, "riderApplications");
        write!(
            body,
            "<h2 id=solicitudes>Solicitudes de reparto ({})</h2>",
            applications.len()
        )
        .unwrap();
        if applications.is_empty() {
            body.push_str("<p>No hay solicitudes pendientes en esta ciudad.</p>");
        } else {
            body.push_str("<p>Verifica la identidad antes de aprobar. La persona conservará sus compras y podrá entrar en Repartir sin otro código.</p>");
        }
        for a in applications {
            let fields = hidden("id", v(a, "id"));
            write!(
                body,
                "<article><h3>{}</h3><p>Solicitud {}</p><div class=grid>{}{}</div></article>",
                e(v(a, "name")),
                e(&v(a, "id")[..8]),
                f("approve_rider", &fields, "Aprobar reparto"),
                f("deny_rider", &fields, "Rechazar solicitud")
            )
            .unwrap();
        }
        body.push_str("<h2 id=accesos>Accesos por ciudad</h2><p>Para conectar un teléfono, abre la cuenta y selecciona Generar código para la app. Las claves largas son para el navegador.</p><article>");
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
                    "{}{}{}",
                    if matches!(v(a, "role"), "comprador" | "repartidor") {
                        f(
                            "invite",
                            &hidden("id", v(a, "id")),
                            "Generar código para la app",
                        )
                    } else {
                        String::new()
                    },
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
        body.push_str("</article>");
        body += &directory(shops, &q, city, town, true);
    }
    Ok(page("Operación", &body))
}

pub(super) fn directory(
    shops: &[Value],
    q: &Fields,
    city: &str,
    town: &str,
    admin: bool,
) -> String {
    let mut body = String::new();
    let clean = |s: &str| {
        s.to_lowercase()
            .replace('á', "a")
            .replace('é', "e")
            .replace('í', "i")
            .replace('ó', "o")
            .replace('ú', "u")
    };
    let query = field(q, "q");
    let needle = clean(query);
    let page_num = field(q, "pagina")
        .parse::<usize>()
        .unwrap_or(1)
        .clamp(1, shops.len().max(1));
    let offset = (page_num - 1) * 24;
    write!(body,"<h2 id=directorio>Directorio de {town}</h2><p>Las fichas públicas son informativas. Solo los locales habilitados permiten pedidos de prueba.</p><form method=get action='/#directorio'>{}<input aria-label='Buscar negocio' name=q placeholder='Nombre, categoría o dirección' value='{}'><button>Buscar</button></form><div class=grid>",hidden("city",city),e(query)).unwrap();
    let mut results = 0;
    for a in shops.iter().filter(|a| {
        ["category", "name", "address"]
            .iter()
            .any(|k| clean(v(a, k)).contains(&needle))
    }) {
        results += 1;
        if results <= offset || results > offset + 24 {
            continue;
        }
        let sid = e(v(a, "id"));
        let url = e(v(a, "source"));
        let demo = v(a, "category") == "Ensayo privado";
        let source = if demo {
            String::new()
        } else {
            format!(
                "<a target=_blank rel='noopener noreferrer' href='{url}'>{}</a>",
                if url.contains("datos.gov.co") {
                    "Registro de Turismo"
                } else {
                    "Google Maps"
                }
            )
        };
        let action = if admin {
            format!("<a href='/?city={city}&amp;shop={sid}#tienda'>Gestionar</a>")
        } else if a["approved"] == 1 && a["open"] == 1 {
            format!("<a href='/?shop={sid}'>Pedir en prueba</a>")
        } else {
            String::new()
        };
        write!(body,"<article><small>{} · {}</small><h3>{}</h3><p class=stars>{}</p><p>{}</p><div class=tools>{action}{source}</div></article>",e(v(a,"category")),if a["open"]==1{"Abierto en piloto"}else if a["approved"]==1{"Cerrado"}else{"Solo directorio"},e(v(a,"name")),score(a),e(v(a,"address"))).unwrap();
    }
    if results == 0 {
        body.push_str(
            "<p>No encontramos negocios. Prueba con menos palabras o elige otra ciudad.</p>",
        );
    }
    body.push_str("</div>");
    let pages = results.div_ceil(24).max(1);
    if pages > 1 || page_num > 1 {
        let link = |n: usize, label: &str| {
            format!(
                "<form method=get action='/#directorio'>{}{}{}<button>{label}</button></form>",
                hidden("city", city),
                hidden("q", query),
                hidden("pagina", &n.to_string())
            )
        };
        write!(
            body,
            "<div class=tools>{results} resultados · Página {page_num} de {pages}"
        )
        .unwrap();
        if page_num > 1 {
            body += &link((page_num - 1).min(pages), "Anterior");
        }
        if page_num < pages {
            body += &link(page_num + 1, "Siguiente");
        }
        body.push_str("</div>");
    }
    body
}
