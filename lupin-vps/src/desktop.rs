// This module is mounted only by the loopback desktop launcher, never by Compose.
use super::*;
use panel::{e, hidden, page};
use std::fmt::Write;
use std::{
    io,
    path::{Path, PathBuf},
    sync::OnceLock,
};

pub(super) const ADDR: &str = "127.0.0.1:3276";
static DESKTOP: OnceLock<PathBuf> = OnceLock::new();
pub(super) fn active() -> bool {
    DESKTOP.get().is_some()
}
pub(super) fn local_http() -> bool {
    active() || env::var("LUPIN_LOCAL_HTTP").as_deref() == Ok("1")
}
pub(super) fn folder() -> Result<PathBuf> {
    let root = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .ok_or(Issue(
            400,
            "No se encuentra la carpeta local de tu usuario.",
        ))?;
    let dir = root.join("LupinExpressPiloto");
    std::fs::create_dir_all(&dir)
        .map_err(|_| Issue(500, "No hay permiso para crear la carpeta de LUPIN."))?;
    Ok(dir)
}
pub(super) fn setup(root: &Path) -> Result<()> {
    DESKTOP
        .set(root.join("Copias"))
        .map_err(|_| Issue(409, "El escritorio ya está abierto."))
}
fn copies() -> &'static Path {
    DESKTOP.get().expect("Escritorio local").as_path()
}
pub(super) fn protect(db: &Connection) -> Result<()> {
    let ready: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='accounts')",
        [],
        |r| r.get(0),
    )?;
    if ready {
        snapshots::daily(db, copies())?;
    }
    Ok(())
}
pub(super) fn init(db: &Connection) -> Result<()> {
    db.execute_batch("DELETE FROM sessions;
      CREATE TEMP TABLE pc_start(code TEXT PRIMARY KEY,expires INTEGER NOT NULL);
      CREATE TEMP TABLE pc_seat(token TEXT PRIMARY KEY,city TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pc_teams(city TEXT PRIMARY KEY,comprador TEXT NOT NULL,proveedor TEXT NOT NULL,repartidor TEXT NOT NULL);")?;
    snapshots::daily(db, copies())
}
fn launch(store: &Store) -> Result<()> {
    let code = random(32);
    {
        let db = store.lock().unwrap();
        db.execute("DELETE FROM pc_start", [])?;
        db.execute(
            "INSERT INTO pc_start VALUES(?,unixepoch()+90)",
            [hash(&code)],
        )?;
    }
    let link = format!("http://{ADDR}/pc/inicio#{code}");
    if env::var("LUPIN_NO_BROWSER").as_deref() == Ok("1") {
        // Test mode. Always capture the pipe privately and never print it in CI.
        println!("{link}");
        return Ok(());
    }
    #[cfg(windows)]
    {
        let explorer =
            PathBuf::from(env::var_os("SystemRoot").ok_or(Issue(500, "Windows no disponible."))?)
                .join("explorer.exe");
        std::process::Command::new(explorer)
            .arg(&link)
            .spawn()
            .map_err(|_| {
                Issue(
                    500,
                    "No se pudo abrir el navegador. Revisa tu navegador predeterminado.",
                )
            })?;
    }
    #[cfg(not(windows))]
    println!("Enlace de un solo uso para este PC: {link}");
    Ok(())
}

pub(super) fn start(store: Store) -> tokio::sync::oneshot::Receiver<()> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let timer_store = store.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(3600)).await;
            if let Err(err) = snapshots::daily(&timer_store.lock().unwrap(), copies()) {
                eprintln!("No se completó la copia automática. {}", err.1);
            }
        }
    });
    println!("\n  LUPIN EXPRESS    {}    |    Prueba privada en este PC\n\n  El panel se abre en tu navegador. Deja esta ventana abierta.\n  Pulsa ENTER para volver a abrirlo o escribe S y pulsa ENTER para salir.\n  Solo usa datos ficticios. No compartas tu sesión de Windows.\n",env!("CARGO_PKG_VERSION"));
    std::thread::spawn(move || loop {
        if let Err(err) = launch(&store) {
            eprintln!("{}", err.1)
        }
        let mut line = String::new();
        match io::stdin().read_line(&mut line) {
            Ok(0) | Err(_) => {
                return;
            }
            Ok(_) if line.trim().eq_ignore_ascii_case("s") => {
                let _ = tx.send(());
                return;
            }
            _ => {}
        }
    });
    rx
}

pub(super) fn routes() -> Router<Store> {
    Router::new()
        .route("/pc/inicio", get(start_page))
        .route("/pc/entrada.js", get(start_script))
        .route("/pc/entrar", post(enter))
        .route("/pc", get(hub))
        .route("/pc/perfil", post(switch))
        .route("/pc/copia", post(save))
}
async fn start_page() -> Response {
    let mut response = page(
        "Inicio local",
        r#"<article><h2>Abriendo LUPIN Express</h2><p>Si el panel no se abre, ve a la ventana de LUPIN y pulsa Enter.</p><form action="/pc/entrar" method="post" autocomplete="off" id="local"><input type="hidden" name="pass"></form></article><script src="/pc/entrada.js" defer></script>"#,
    );
    response.headers_mut().insert("content-security-policy","default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'".parse().unwrap());
    response
        .headers_mut()
        .insert("referrer-policy", "no-referrer".parse().unwrap());
    response
}
async fn start_script() -> impl IntoResponse {
    (
        [("content-type", "application/javascript; charset=utf-8")],
        r#"'use strict';
const pass=location.hash.slice(1);
history.replaceState(null,'','/pc/inicio');
if(/^[a-f0-9]{64}$/.test(pass)){
  const form=document.getElementById('local');
  form.elements.pass.value=pass;
  form.submit();
}"#,
    )
}
fn denied() -> Response {
    (StatusCode::UNAUTHORIZED,page("Volver a entrar","<article><h2>Este enlace ya no funciona</h2><p>Vuelve a la ventana de LUPIN en tu PC y pulsa Enter. El enlace privado se puede usar una sola vez.</p></article>")).into_response()
}
fn session(
    db: &Connection,
    h: &HeaderMap,
    id: &str,
    city: &str,
    destination: &str,
) -> Result<Response> {
    let token = random(32);
    let digest = hash(&token);
    db.execute(
        "DELETE FROM sessions WHERE expires<=unixepoch() OR token=?",
        [hash(cookie(h))],
    )?;
    db.execute(
        "DELETE FROM pc_seat WHERE token NOT IN (SELECT token FROM sessions)",
        [],
    )?;
    db.execute(
        "INSERT INTO sessions VALUES(?,?,unixepoch()+28800)",
        params![digest, id],
    )?;
    db.execute("INSERT INTO pc_seat VALUES(?,?)", params![digest, city])?;
    let mut r = Redirect::to(destination).into_response();
    r.headers_mut().insert(
        "set-cookie",
        format!("lupin={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800")
            .parse()
            .unwrap(),
    );
    Ok(r)
}
async fn enter(State(s): State<Store>, h: HeaderMap, Form(d): Form<Fields>) -> Result<Response> {
    let mut db = s.lock().unwrap();
    let tx = db.transaction()?;
    if tx.execute(
        "DELETE FROM pc_start WHERE code=? AND expires>unixepoch()",
        [hash(field(&d, "pass"))],
    )? != 1
    {
        return Ok(denied());
    }
    // A new launch revokes any previous desktop shortcuts, not ordinary user sessions.
    tx.execute(
        "DELETE FROM sessions WHERE token IN (SELECT token FROM pc_seat)",
        [],
    )?;
    let r = session(&tx, &h, "root", "yopal", "/pc")?;
    tx.commit()?;
    Ok(r)
}
fn seat(db: &Connection, h: &HeaderMap) -> Option<String> {
    web_user(db, h).ok()?;
    db.query_row(
        "SELECT city FROM pc_seat WHERE token=?",
        [hash(cookie(h))],
        |r| r.get(0),
    )
    .ok()
}
fn allowed(db: &Connection, h: &HeaderMap, d: &Fields) -> Result<()> {
    if seat(db, h).is_none() || !bool::from(csrf(h).as_bytes().ct_eq(field(d, "csrf").as_bytes())) {
        return Err(Issue(
            403,
            "Vuelve a abrir el escritorio desde la ventana de LUPIN.",
        ));
    }
    Ok(())
}
async fn hub(State(s): State<Store>, h: HeaderMap, Query(q): Query<Fields>) -> Result<Response> {
    let db = s.lock().unwrap();
    let Some(selected) = seat(&db, &h) else {
        return Ok(denied());
    };
    let city = if city_ok(field(&q, "city")) {
        field(&q, "city")
    } else {
        &selected
    };
    Ok(dashboard(&h, city, None))
}

fn dashboard(h: &HeaderMap, city: &str, saved: Option<&str>) -> Response {
    let mut body=String::from("<div class=desktop><section class=welcome><small>PRUEBA EN ESTE PC</small><h1>Prueba un domicilio</h1><p>Elige la ciudad y empieza por Comprar. Vuelve con <b>Cambiar perfil</b> para continuar el mismo pedido.</p><nav aria-label='Ciudad'>");
    for (id, name) in CITIES {
        let marker = if city == id {
            "class=selected aria-current=page"
        } else {
            ""
        };
        write!(body, "<a {marker} href='/pc?city={id}'>{name}</a>").unwrap();
    }
    body.push_str("</nav></section><div class=roles>");
    let fields = format!("{}{}", hidden("csrf", &csrf(h)), hidden("city", city));
    for (num, role, label, detail, icon) in [
        (
            "01",
            "comprador",
            "Comprar",
            "Pide un café de prueba. Vuelve aquí para ver el PIN y calificar.",
            "M5 9h14l2 12H3L5 9M9 9V6a3 3 0 0 1 6 0v3",
        ),
        (
            "02",
            "proveedor",
            "Tienda y POS",
            "Acepta el pedido y márcalo listo. La caja sirve para ventas de mostrador.",
            "M4 11v10h16V11M2 10l2-7h16l2 7M2 10q2 4 5 0 2 4 5 0 2 4 5 0 2 4 5 0M9 21v-6h5v6",
        ),
        (
            "03",
            "repartidor",
            "Repartir",
            "Acepta la entrega y confirma la recogida. Pide el PIN al entregar.",
            "M2 5h12v12H2zM14 9h4l4 5v3h-8M5 17a2 2 0 1 0 4 0M16 17a2 2 0 1 0 4 0",
        ),
        (
            "04",
            "admin",
            "Administrar",
            "Consulta pedidos, revisa reseñas y gestiona los accesos de la ciudad.",
            "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
        ),
    ] {
        write!(body,"<form method=post action='/pc/perfil'>{fields}<button class='{role}' name=role value='{role}' aria-label='{label}'><span><svg aria-hidden='true' width=30 height=30 viewBox='0 0 24 24' fill=none stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='{icon}'/></svg>{num}</span><strong>{label}</strong><small>{detail}</small></button></form>").unwrap();
    }
    body.push_str("</div>");
    if let Some(name) = saved {
        write!(
            body,
            "<p class=saved role=status>Copia guardada y verificada · {}</p>",
            e(name)
        )
        .unwrap();
    }
    let files = snapshots::list(copies());
    let latest = files
        .first()
        .map(|n| e(n))
        .unwrap_or_else(|| "Aún no se ha creado una copia.".to_string());
    write!(body,"<article class=maintenance><div><h3>Copias en este PC</h3><small>Último archivo · {latest}</small></div><form method=post action='/pc/copia'>{fields}<button>Crear copia</button></form></article><details class=guide><summary>Cómo guardar o recuperar mis datos</summary><p>Abre el Explorador y pega <code>%LOCALAPPDATA%\\LupinExpressPiloto\\Copias</code> Guarda el archivo .sqlite y su .sha256 juntos, también fuera del PC. Para recuperar, cierra LUPIN y abre MANTENIMIENTO.cmd.</p></details><p class=pcnote>Se usa una tienda ficticia por ciudad. La prueba de este PC no se sincroniza con la app Android. No compartas esta sesión.</p></div>").unwrap();
    page("Prueba en mi PC", &body)
}

fn team_member(db: &mut Connection, city: &str, role: &str) -> Result<String> {
    if role == "admin" {
        return Ok("root".into());
    }
    check(
        matches!(role, "comprador" | "proveedor" | "repartidor"),
        "Elige un perfil del ensayo.",
    )?;
    let existing:Option<String>=db.query_row(
      "SELECT CASE ?1 WHEN 'comprador' THEN comprador WHEN 'proveedor' THEN proveedor ELSE repartidor END FROM pc_teams WHERE city=?2",
      params![role,city],|r|r.get(0)).optional()?;
    if let Some(id) = existing {
        let ok: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM accounts WHERE id=? AND enabled AND city=? AND role=?)",
            params![id, city, role],
            |r| r.get(0),
        )?;
        check(
            ok,
            "El perfil del ensayo está desactivado. Usa Administrar para revisar el equipo.",
        )?;
        return Ok(id);
    }
    let admin = db.query_row(
        "SELECT id,role,name,shop,city FROM accounts WHERE id='root' AND enabled AND role='admin'",
        [],
        user,
    )?;
    let kit = actions::mutate(
        db,
        &admin,
        &Fields::from([
            ("city".into(), city.into()),
            ("action".into(), "kit".into()),
            ("tag".into(), random(16)),
        ]),
    )?;
    let ids: Vec<_> = panel::arr(&kit, "profiles")
        .iter()
        .map(|a| login(db, panel::v(a, "access")).map(|u| u.id))
        .collect::<Result<_>>()?;
    check(ids.len() == 3, "No se completó el equipo.")?;
    db.execute(
        "INSERT INTO pc_teams VALUES(?,?,?,?)",
        params![city, ids[0], ids[1], ids[2]],
    )?;
    Ok(ids[match role {
        "comprador" => 0,
        "proveedor" => 1,
        _ => 2,
    }]
    .clone())
}
async fn switch(State(s): State<Store>, h: HeaderMap, Form(d): Form<Fields>) -> Result<Response> {
    let mut db = s.lock().unwrap();
    allowed(&db, &h, &d)?;
    let city = field(&d, "city");
    check(city_ok(city), "Elige una ciudad.")?;
    let role = field(&d, "role");
    let id = team_member(&mut db, city, role)?;
    let tx = db.transaction()?;
    let next = if role == "admin" {
        format!("/?city={city}")
    } else {
        "/".into()
    };
    let response = session(&tx, &h, &id, city, &next)?;
    tx.commit()?;
    Ok(response)
}
async fn save(State(s): State<Store>, h: HeaderMap, Form(d): Form<Fields>) -> Result<Response> {
    let db = s.lock().unwrap();
    allowed(&db, &h, &d)?;
    let city = field(&d, "city");
    check(city_ok(city), "Elige una ciudad.")?;
    match snapshots::save(&db,copies(),"manual"){
        Ok(name)=>Ok(dashboard(&h,city,Some(&name))),
        Err(_)=>Ok(page("Copia pendiente","<article><h2>No se completó la copia</h2><p>Revisa el espacio disponible y el permiso de escritura. Las copias anteriores se conservan.</p><a href='/pc'>Volver</a></article>"))
    }
}
