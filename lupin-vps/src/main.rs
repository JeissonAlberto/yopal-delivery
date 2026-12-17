use axum::{
    extract::{DefaultBodyLimit, Form, Query, State},
    http::{HeaderMap, StatusCode},
    response::{Html, IntoResponse, Redirect, Response},
    routing::{get, post},
    Json, Router,
};
use rand::{rngs::OsRng, Rng, RngCore};
use rusqlite::{params, types::ValueRef, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    env,
    sync::{Arc, Mutex},
};
use subtle::ConstantTimeEq;
mod actions;
mod billing;
mod desktop;
mod guard;
mod journey;
mod mobile;
mod panel;
mod pos;
mod profiles;
mod register;
mod reviews;
mod snapshots;
mod till;

type Fields = HashMap<String, String>;
type Store = Arc<Mutex<Connection>>;
type Result<T> = std::result::Result<T, Issue>;
#[derive(Debug)]
struct Issue(u16, &'static str);
impl From<rusqlite::Error> for Issue {
    fn from(e: rusqlite::Error) -> Self {
        eprintln!("SQLite: {e}");
        Issue(500, "No se pudo guardar el cambio.")
    }
}
impl IntoResponse for Issue {
    fn into_response(self) -> Response {
        (
            StatusCode::from_u16(self.0).unwrap(),
            Json(json!({"error":self.1})),
        )
            .into_response()
    }
}
const CITIES: [(&str, &str); 4] = [
    ("yopal", "Yopal"),
    ("saravena", "Saravena"),
    ("arauca", "Arauca"),
    ("puerto-carreno", "Puerto Carreño"),
];
fn check(rule: bool, desc: &'static str) -> Result<()> {
    if rule {
        Ok(())
    } else {
        Err(Issue(409, desc))
    }
}
fn auth_err() -> Issue {
    Issue(
        401,
        "Acceso inválido o vencido. Solicita una clave de piloto.",
    )
}
fn random(n: usize) -> String {
    let mut bytes = vec![0; n];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
fn hash(s: &str) -> String {
    format!("{:x}", Sha256::digest(s.as_bytes()))
}
fn field<'a>(d: &'a Fields, k: &str) -> &'a str {
    d.get(k).map(|s| s.trim()).unwrap_or("")
}
fn label<'a>(d: &'a Fields, k: &str, max: usize) -> Result<&'a str> {
    let v = field(d, k);
    check(
        !v.chars().any(char::is_control) && (2..=max).contains(&v.chars().count()),
        "Texto vacío o demasiado largo.",
    )?;
    Ok(v)
}
fn number(d: &Fields, k: &str, min: i64, max: i64) -> Result<i64> {
    let n = field(d, k).parse::<i64>().unwrap_or(-1);
    check((min..=max).contains(&n), "Valor fuera del rango permitido.")?;
    Ok(n)
}
fn city_ok(c: &str) -> bool {
    CITIES.iter().any(|p| p.0 == c)
}
#[derive(Serialize, Deserialize)]
struct Shop {
    id: String,
    city: String,
    name: String,
    category: String,
    address: String,
    source: String,
    merchant_authorized: bool,
}
#[derive(Serialize)]
struct User {
    id: String,
    role: String,
    name: String,
    shop: String,
    city: String,
}
fn user(row: &Row) -> rusqlite::Result<User> {
    Ok(User {
        id: row.get(0)?,
        role: row.get(1)?,
        name: row.get(2)?,
        shop: row.get(3)?,
        city: row.get(4)?,
    })
}
impl User {
    fn admin(&self) -> bool {
        self.role == "admin"
    }
    fn permitted(&self, c: &str) -> bool {
        city_ok(c) && (self.admin() || self.city == c)
    }
    fn manages(&self, shop: &str) -> bool {
        self.admin() || self.role == "proveedor" && self.shop == shop
    }
}
fn login(db: &Connection, secret: &str) -> Result<User> {
    if secret.len() < 40 {
        return Err(auth_err());
    }
    db.query_row(
        "SELECT id,role,name,shop,city FROM accounts WHERE keyhash=? AND enabled=1",
        [hash(secret)],
        user,
    )
    .optional()?
    .ok_or_else(auth_err)
}
fn credential(h: &HeaderMap) -> &str {
    h.get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .unwrap_or("")
}
fn cookie(h: &HeaderMap) -> &str {
    h.get("cookie")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').find_map(|s| s.trim().strip_prefix("lupin=")))
        .unwrap_or("")
}
fn web_user(db: &Connection, h: &HeaderMap) -> Result<User> {
    db.query_row("SELECT a.id,role,name,shop,city FROM sessions s JOIN accounts a ON a.id=s.uid WHERE s.token=? AND s.expires>unixepoch() AND enabled=1",[hash(cookie(h))],user).optional()?.ok_or_else(auth_err)
}
fn csrf(h: &HeaderMap) -> String {
    hash(&format!("lupin-form-{}", cookie(h)))
}
fn sql(db: &Connection, s: &str, p: impl rusqlite::Params) -> Result<Value> {
    let mut stmt = db.prepare(s)?;
    let keys: Vec<String> = stmt.column_names().iter().map(|x| x.to_string()).collect();
    let rows = stmt.query_map(p, |r| {
        let mut v = json!({});
        for (i, k) in keys.iter().enumerate() {
            v[k] = match r.get_ref(i)? {
                ValueRef::Integer(n) => json!(n),
                ValueRef::Text(t) => json!(String::from_utf8_lossy(t)),
                _ => Value::Null,
            }
        }
        Ok(v)
    })?;
    Ok(Value::Array(rows.collect::<rusqlite::Result<Vec<_>>>()?))
}
fn order_list(db: &Connection, u: &User, city: &str) -> Result<Value> {
    check(u.permitted(city), "Ciudad no autorizada.")?;
    let mut orders=sql(db,"SELECT o.id,o.shop,s.name,CASE WHEN ?2='repartidor' AND o.stage NOT IN ('assigned','route') THEN 'Detalle privado' ELSE o.summary END summary,
       CASE WHEN ?2='proveedor' OR (?2='repartidor' AND o.stage NOT IN ('assigned','route'))
         THEN 'Privado' ELSE o.dest END dest,o.stage,o.total,o.fee,
       CASE WHEN ?2='admin' THEN o.driver END driver,COALESCE(d.name,'') driverName,
       CASE WHEN ?2='comprador' AND o.stage='route' THEN o.pin END pin,
       o.placed,s.address pickup,r.shop_score AS shopScore,r.driver_score AS driverScore,r.state AS reviewState,r.reason AS reviewReason
       FROM orders o JOIN shops s ON s.id=o.shop LEFT JOIN accounts d ON d.id=o.driver
       LEFT JOIN reviews r ON ?2='comprador' AND r.order_id=o.id
       WHERE o.city=?1 AND (?2='admin' OR (?2='proveedor' AND o.shop=?3) OR (?2='comprador' AND o.uid=?4)
          OR (?2='repartidor' AND (o.driver=?4 OR (o.stage='ready' AND NOT EXISTS(SELECT 1 FROM rider_applications x WHERE x.buyer=o.uid AND x.rider=?4)))))
       ORDER BY (o.stage IN ('done','cancelled')),CASE WHEN ?2='repartidor' AND o.stage IN ('assigned','route') THEN 0 ELSE 1 END,o.placed DESC,o.rowid DESC LIMIT 250",params![city,u.role,u.shop,u.id])?;
    for o in orders.as_array_mut().unwrap() {
        o.as_object_mut().unwrap().retain(|_, v| !v.is_null());
    }
    Ok(orders)
}
fn board(db: &Connection, u: &User, city: &str) -> Result<Value> {
    check(u.permitted(city), "Ciudad no autorizada.")?;
    let partner = if u.role == "proveedor" {
        u.shop.as_str()
    } else {
        ""
    };
    let shops=sql(db,"SELECT id,name,category,address,source,approved,opened AS open,fee FROM shops WHERE city=?1 AND listed=1 AND (?2='' OR id=?2) ORDER BY opened DESC,approved DESC,name COLLATE NOCASE",params![city,partner])?;
    let products=sql(db,"SELECT p.id,p.shop,p.name,p.price,p.active,i.available,CASE WHEN ?3 THEN COALESCE(i.revision,0) END revision FROM products p JOIN shops s ON p.shop=s.id LEFT JOIN inventory i ON i.product=p.id WHERE s.city=?1 AND s.listed=1 AND (?2='' OR p.shop=?2) AND (?3=1 OR (p.active=1 AND COALESCE(i.available,1)>0 AND s.approved=1 AND s.opened=1)) ORDER BY p.name",params![city,partner,u.admin()||u.role=="proveedor"])?;
    let orders = order_list(db, u, city)?;
    let mut out = json!({"user":u,"city":city,"shops":shops,"products":products,"orders":orders,"pilot":true,"reviewVersion":1});
    reviews::attach(db, u, city, &mut out)?;
    if u.role == "repartidor" {
        out["driverTotals"] = profiles::earnings(db, &u.id)?;
    }
    if u.admin() {
        out["riderApplications"] = profiles::pending(db, city)?;
        out["accounts"] = sql(
            db,
            "SELECT id,name,role,shop FROM accounts WHERE city=? AND enabled=1 ORDER BY rowid DESC",
            [city],
        )?;
        out["totals"]=sql(db,"SELECT city,COUNT(*) orders,SUM(stage='done') done,SUM(stage NOT IN ('done','cancelled')) pending,SUM(CASE WHEN stage='done' THEN total ELSE 0 END) volume,SUM(stage='cancelled') cancelled FROM orders GROUP BY city",[])?;
    }
    Ok(out)
}
async fn state_api(
    State(s): State<Store>,
    h: HeaderMap,
    Query(q): Query<Fields>,
) -> Result<Json<Value>> {
    let db = s.lock().unwrap();
    let u = profiles::identity(&db, &h)?;
    let c = if u.admin() {
        field(&q, "city")
    } else {
        &u.city
    };
    if field(&q, "view") == "roles" {
        return Ok(Json(profiles::status(&db, &u)?));
    }
    if field(&q, "view") == "orders" && matches!(u.role.as_str(), "comprador" | "repartidor") {
        let orders = order_list(&db, &u, c)?;
        let mut out = json!({"user":u,"city":c,"orders":orders,"pilot":true,"reviewVersion":1,"partial":true});
        if u.role == "repartidor" {
            reviews::attach(&db, &u, c, &mut out)?;
            out["driverTotals"] = profiles::earnings(&db, &u.id)?;
        }
        return Ok(Json(out));
    }
    Ok(Json(board(&db, &u, c)?))
}
async fn change_api(
    State(s): State<Store>,
    h: HeaderMap,
    Form(d): Form<Fields>,
) -> Result<Json<Value>> {
    let mut db = s.lock().unwrap();
    let u = profiles::identity(&db, &h)?;
    Ok(Json(actions::mutate(&mut db, &u, &d)?))
}
fn initialize(db: &mut Connection, key: &str, source: &str) -> Result<()> {
    check(
        (48..=128).contains(&key.len())
            && key.bytes().all(|b| b.is_ascii_graphic())
            && key.bytes().collect::<std::collections::HashSet<_>>().len() >= 8,
        "LUPIN_ADMIN_KEY requiere entre 48 y 128 caracteres aleatorios.",
    )?;
    let list: Vec<Shop> =
        serde_json::from_str(source).map_err(|_| Issue(400, "Directorio inválido."))?;
    db.execute_batch(include_str!("schema.sql"))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM sessions WHERE token LIKE 'invite:%'", [])?;
    // Withdraw old listings without changing order history. Desktop practice entries are synthetic.
    tx.execute("CREATE TABLE IF NOT EXISTS catalog_admissions (id TEXT PRIMARY KEY)", [])?;
    tx.execute("UPDATE shops SET listed=0 WHERE NOT (category='Ensayo privado' AND id GLOB 'de0000000000000[0-3]')", [])?;
    tx.execute("UPDATE shops SET approved=0,opened=0 WHERE listed=0 AND id NOT IN (SELECT id FROM catalog_admissions)", [])?;
    let mut ids = std::collections::HashSet::new();
    for a in list {
        check(
            a.merchant_authorized
                && city_ok(&a.city)
                && !a.id.starts_with("de0000000000000")
                && a.source.starts_with("https://")
                && (1..=32).contains(&a.id.len())
                && a.id.bytes().all(|b| b.is_ascii_hexdigit())
                && ids.insert(a.id.clone())
                && !a.name.trim().is_empty()
                && !a.category.trim().is_empty()
                && !a.address.trim().is_empty(),
            "Ficha sin autorización del comercio o con datos inválidos.",
        )?;
        let existing: Option<String> = tx
            .query_row("SELECT city FROM shops WHERE id=?", [&a.id], |r| r.get(0))
            .optional()?;
        check(existing.as_ref().map_or(true, |city| city == &a.city), "No reutilices el ID de otro comercio.")?;
        tx.execute(
            "INSERT INTO shops(id,city,name,category,address,source,listed) VALUES(?,?,?,?,?,?,1)
             ON CONFLICT(id) DO UPDATE SET listed=1,
             approved=CASE WHEN name=excluded.name AND address=excluded.address AND source=excluded.source THEN approved ELSE 0 END,
             opened=CASE WHEN name=excluded.name AND address=excluded.address AND source=excluded.source THEN opened ELSE 0 END,
             name=excluded.name,address=excluded.address,category=excluded.category,source=excluded.source",
            params![a.id,a.city,a.name,a.category,a.address,a.source],
        )?;
        tx.execute("INSERT OR IGNORE INTO catalog_admissions(id) VALUES(?)", [&a.id])?;
    }
    tx.execute("UPDATE shops SET approved=0,opened=0 WHERE listed=0", [])?;
    tx.execute("DELETE FROM catalog_admissions WHERE id IN (SELECT id FROM shops WHERE listed=0)", [])?;
    tx.execute("DELETE FROM sessions WHERE expires<=unixepoch() OR (uid='root' AND NOT EXISTS(SELECT 1 FROM accounts WHERE id='root' AND keyhash=?))",[hash(key)])?;
    tx.execute("INSERT INTO accounts(id,role,name,city,shop,keyhash) VALUES('root','admin','Administración','','',?) ON CONFLICT(id) DO UPDATE SET keyhash=excluded.keyhash",[hash(key)])?;
    tx.commit()?;
    Ok(())
}
async fn health(State(s): State<Store>) -> StatusCode {
    if s.lock()
        .unwrap()
        .query_row("SELECT 1", [], |r| r.get::<_, i64>(0))
        .is_ok()
    {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    }
}
#[tokio::main]
async fn main() {
    let command = env::args().nth(1);
    if command.as_deref() == Some("--mantenimiento") {
        if let Err(err) = desktop::folder().and_then(|root| snapshots::maintain(&root)) {
            eprintln!("No se pudo completar la operación. {}", err.1);
            std::process::exit(1);
        }
        return;
    }
    let pc = command.as_deref() == Some("--escritorio")
        || (cfg!(windows) && command.is_none() && env::var_os("LUPIN_ADMIN_KEY").is_none());
    if let Err(err) = run(pc, command.as_deref() == Some("--prueba-local")).await {
        eprintln!("Lupin Expres · {}", err.1);
        if pc && env::var("LUPIN_NO_BROWSER").as_deref() != Ok("1") {
            eprintln!("Pulsa Enter para cerrar.");
            let _ = std::io::stdin().read_line(&mut String::new());
        }
        std::process::exit(1);
    }
}
async fn run(pc: bool, local: bool) -> Result<()> {
    if local {
        assert!(
            env::var("LUPIN_LOCAL_HTTP").as_deref() == Ok("1")
                && env::var("LUPIN_BIND").as_deref() == Ok("127.0.0.1:3276")
                && env::var("LUPIN_DB").is_ok(),
            "Usa el iniciador local con una base privada"
        );
    }
    let addr = if pc {
        desktop::ADDR.into()
    } else {
        env::var("LUPIN_BIND").unwrap_or("127.0.0.1:8080".into())
    };
    // Reserve the port before changing the local key. Starting twice must not log users out.
    let listener = tokio::net::TcpListener::bind(addr).await.map_err(|_| Issue(409,if pc{"El puerto 3276 está ocupado. Si ya abriste LUPIN, pulsa Enter en la primera ventana."}else{"Puerto ocupado o no disponible."}))?;
    let db_path = if pc {
        let root = desktop::folder()?;
        desktop::setup(&root)?;
        root.join("privado.sqlite")
    } else {
        env::var_os("LUPIN_DB")
            .map(std::path::PathBuf::from)
            .unwrap_or("lupin.sqlite".into())
    };
    let mut db = Connection::open(db_path).map_err(|_| {
        Issue(
            500,
            "No se pudo abrir la base. Revisa el espacio y los permisos de tu usuario.",
        )
    })?;
    if pc {
        desktop::protect(&db)?;
    }
    let key = if local || pc {
        random(32)
    } else {
        env::var("LUPIN_ADMIN_KEY").map_err(|_| Issue(500, "Falta LUPIN_ADMIN_KEY"))?
    };
    let catalog = match if pc { None } else { env::var_os("LUPIN_CATALOG") } {
        Some(path) => std::fs::read_to_string(path)
            .map_err(|_| Issue(500, "No se pudo leer el catálogo privado configurado."))?,
        None => "[]".to_owned(),
    };
    initialize(&mut db, &key, &catalog)?;
    if pc {
        desktop::init(&db)?;
    }
    let store = Arc::new(Mutex::new(db));
    let extra = if pc { desktop::routes() } else { Router::new() };
    let app=extra.route("/",get(panel::home)).route("/entrada",post(panel::enter)).route("/panel",post(panel::post_form))
 .route("/caja/ensayo",get(billing::download)).route("/caja",get(register::home)).route("/caja.js",get(register::script))
 .route("/api/mobile/activate",post(mobile::activate)).route("/api/mobile/exit",post(mobile::exit))
 .route("/salud",get(health)).route("/api/state",get(state_api)).route("/api/action",post(change_api))
 .layer(axum::middleware::from_fn_with_state(guard::Guard::new(),guard::screen))
 .layer(DefaultBodyLimit::max(16384)).layer(axum::middleware::map_response(|mut response:Response|async move{
 let h=response.headers_mut();h.insert("cache-control","private, no-store".parse().unwrap());
 h.entry("content-security-policy").or_insert("default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'".parse().unwrap());
 h.insert("referrer-policy","same-origin".parse().unwrap());h.insert("x-content-type-options","nosniff".parse().unwrap());response
 })).with_state(store.clone());
    if local {
        println!("Clave de administrador para esta prueba: {key}");
        #[cfg(windows)]
        if env::var("LUPIN_NO_BROWSER").as_deref() != Ok("1") {
            let _ = std::process::Command::new("explorer.exe")
                .arg("http://127.0.0.1:3276/")
                .spawn();
        }
    }
    let stop = if pc {
        Some(desktop::start(store))
    } else {
        println!(
            "LUPIN · piloto privado en {}",
            listener.local_addr().unwrap()
        );
        None
    };
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(async move {
        let console = async move {
            if let Some(rx) = stop {
                if rx.await.is_ok() {
                    return;
                }
            }
            std::future::pending::<()>().await;
        };
        tokio::select! { _=tokio::signal::ctrl_c()=>{}, _=console=>{} }
    })
    .await
    .map_err(|_| Issue(500, "No se pudo iniciar el servicio."))?;
    Ok(())
}

#[cfg(test)]
mod checks;
