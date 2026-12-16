use super::*;
#[derive(Deserialize)]
struct Line {
    id: String,
    qty: i64,
    price: i64,
}
fn order(db: &Connection, u: &User, d: &Fields) -> Result<String> {
    check(u.role == "comprador", "Solo para compradores.")?;
    let tag = label(d, "tag", 64)?;
    check(tag.len() >= 16, "Referencia de bolsa incompleta.")?;
    let dest = label(d, "dest", 100)?;
    let shop = field(d, "shop");
    let digest =
        hash(&json!([u.city, shop, dest, field(d, "cart"), field(d, "total")]).to_string());
    if let Some((id,old))=db.query_row("SELECT o.id,f.digest FROM orders o LEFT JOIN request_fingerprints f ON f.order_id=o.id WHERE o.uid=? AND o.tag=?",
        params![u.id,tag],|r|Ok((r.get::<_,String>(0)?,r.get::<_,Option<String>>(1)?))).optional()?{
        check(old.as_deref()==Some(&digest),"Esta referencia ya se usó. Actualiza tus pedidos antes de confirmar otra bolsa.")?;
        return Ok(id);
    }
    let fee = db
        .query_row(
            "SELECT fee FROM shops WHERE id=? AND city=? AND listed AND approved AND opened",
            params![shop, u.city],
            |r| r.get::<_, i64>(0),
        )
        .optional()?
        .ok_or(Issue(409, "Negocio no habilitado."))?;
    let lines: Vec<Line> =
        serde_json::from_str(field(d, "cart")).map_err(|_| Issue(400, "Revisa la bolsa."))?;
    check(
        (1..=30).contains(&lines.len()),
        "Revisa la cantidad de productos.",
    )?;
    let (mut qty, mut total, mut summary) = (0, fee, Vec::new());
    let mut seen = std::collections::HashSet::new();
    for line in lines {
        check(
            seen.insert(line.id.clone()),
            "Cada producto debe ocupar una sola línea.",
        )?;
        check((1..=20).contains(&line.qty), "Cantidad no permitida.")?;
        qty += line.qty;
        check(qty <= 30, "Máximo 30 unidades.")?;
        let (name, price) = db
            .query_row(
                "SELECT name,price FROM products WHERE id=? AND shop=? AND active",
                params![line.id, shop],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)),
            )
            .optional()?
            .ok_or(Issue(409, "Producto no disponible."))?;
        check(line.price == price, "El precio cambió. Revisa la bolsa.")?;
        total += line.qty * price;
        summary.push(format!("{} × {} (COP {})", line.qty, name, price));
    }
    check(
        number(d, "total", 100, 301000000)? == total,
        "Cambió el total. Actualiza el catálogo.",
    )?;
    let id = random(7);
    let pin = OsRng.gen_range(1000..=9999).to_string();
    db.execute("INSERT INTO orders(id,uid,tag,shop,city,summary,dest,total,fee,stage,pin) VALUES(?,?,?,?,?,?,?,?,?,'new',?)",params![id,u.id,tag,shop,u.city,summary.join(" · "),dest,total,fee,pin])?;
    db.execute(
        "INSERT INTO request_fingerprints(order_id,digest) VALUES(?,?)",
        params![id, digest],
    )?;
    Ok(id)
}
fn advance(db: &Connection, u: &User, d: &Fields) -> Result<String> {
    let id = field(d, "id");
    let (city,shop,buyer,current,driver,pin,locked)=db.query_row("SELECT city,shop,uid,stage,COALESCE(driver,''),pin,lock_until>unixepoch() FROM orders WHERE id=?",[id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,String>(3)?,r.get::<_,String>(4)?,r.get::<_,String>(5)?,r.get::<_,bool>(6)?))).optional()?.ok_or(Issue(404,"Pedido no encontrado."))?;
    check(
        u.permitted(&city) && city == field(d, "city") && current == field(d, "from"),
        "El pedido cambió o pertenece a otra ciudad.",
    )?;
    let to = field(d, "to");
    let rider = u.role == "repartidor";
    let assigned = rider && u.id == driver;
    let allowed = match (current.as_str(), to) {
        ("new", "preparing") | ("preparing", "ready") => u.manages(&shop),
        ("new", "cancelled") => u.manages(&shop) || u.id == buyer,
        ("preparing" | "ready" | "assigned", "cancelled") => u.admin(),
        ("ready", "assigned") => rider || u.admin(),
        ("assigned", "assigned") => u.admin(),
        ("assigned", "ready") => assigned || u.admin(),
        ("assigned", "route") | ("route", "done") => assigned,
        _ => false,
    };
    check(allowed, "Este perfil no puede realizar el cambio.")?;
    if to == "done" {
        check(!locked, "Hay demasiados intentos. Espera cinco minutos.")?;
        if !bool::from(pin.as_bytes().ct_eq(field(d, "pin").as_bytes())) {
            db.execute("UPDATE orders SET tries=(tries+1)%5,lock_until=CASE WHEN tries=4 THEN unixepoch()+300 ELSE 0 END WHERE id=?",[id])?;
            return Err(Issue(422, "PIN incorrecto. Confírmalo con el comprador."));
        }
    }
    let mut target = driver.as_str();
    if to == "assigned" {
        target = if u.admin() { field(d, "driver") } else { &u.id };
        let free:bool=db.query_row("SELECT EXISTS(SELECT 1 FROM accounts a WHERE a.id=? AND a.role='repartidor' AND a.enabled AND a.city=? AND NOT EXISTS(SELECT 1 FROM orders WHERE driver=a.id AND stage IN ('assigned','route')))",params![target,city],|r|r.get(0))?;
        check(free, "Repartidor no disponible.")?;
    } else if to == "ready" {
        target = ""
    }
    check(
        db.execute(
            "UPDATE orders SET stage=?,driver=NULLIF(?,'') WHERE id=? AND stage=?",
            params![to, target, id, current],
        )? == 1,
        "Este pedido ya cambió.",
    )?;
    if matches!(to, "done" | "cancelled") {
        db.execute(
            "UPDATE orders SET pin='',tries=0,lock_until=0 WHERE id=?",
            [id],
        )?;
    }
    Ok(id.into())
}
pub(super) fn mutate(db: &mut Connection, u: &User, d: &Fields) -> Result<Value> {
    let action = field(d, "action");
    let city = field(d, "city");
    let shop = field(d, "shop");
    let mut reply = json!({"ok":true});
    check(u.permitted(city), "Ciudad no autorizada.")?;
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    if !shop.is_empty() {
        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM shops WHERE id=? AND city=? AND listed)",
            params![shop, city],
            |r| r.get(0),
        )?;
        check(exists, "Elige un negocio de la ciudad.")?;
    }
    let subject = match action {
        "account" if u.admin() => {
            let role = field(d, "role");
            let name = label(d, "name", 54)?;
            check(
                ["proveedor", "comprador", "repartidor"].contains(&role),
                "Perfil desconocido.",
            )?;
            if role == "proveedor" {
                check(!shop.is_empty(), "Selecciona un negocio.")?
            }
            let id = random(10);
            let key = random(32);
            let vendor = if role == "proveedor" { shop } else { "" };
            tx.execute(
                "INSERT INTO accounts(id,name,role,city,shop,keyhash) VALUES(?,?,?,?,?,?)",
                params![id, name, role, city, vendor, hash(&key)],
            )?;
            reply["access"] = json!(key);
            id
        }
        "revoke" if u.admin() => {
            let id = field(d, "id");
            let open:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM orders WHERE (driver=? OR uid=?) AND stage NOT IN ('done','cancelled'))",params![id,id],|r|r.get(0))?;
            check(
                !open,
                "Completa o reasigna los pedidos antes de desactivar esta cuenta.",
            )?;
            check(
                tx.execute(
                    "UPDATE accounts SET enabled=0 WHERE id=? AND city=? AND role!='admin'",
                    params![id, city],
                )? == 1,
                "Cuenta no disponible.",
            )?;
            tx.execute("DELETE FROM sessions WHERE uid=?", [id])?;
            id.into()
        }
        "rotate" if u.admin() => {
            let id = field(d, "id");
            let key = random(32);
            check(tx.execute("UPDATE accounts SET keyhash=? WHERE id=? AND city=? AND enabled AND role!='admin'",params![hash(&key),id,city])?==1,
             "Cuenta no disponible.")?;
            tx.execute("DELETE FROM sessions WHERE uid=?", [id])?;
            reply["access"] = json!(key);
            id.into()
        }
        "approve" if u.admin() && !shop.is_empty() => {
            let yes = field(d, "verified") == "si";
            let fee = number(d, "fee", 0, 1000000)?;
            tx.execute("UPDATE shops SET approved=?,fee=?,opened=CASE WHEN ? THEN opened ELSE 0 END WHERE id=?",params![yes,fee,yes,shop])?;
            shop.into()
        }
        "hours" if !shop.is_empty() && u.manages(shop) => {
            check(
                tx.execute(
                    "UPDATE shops SET opened=1-opened WHERE id=? AND approved=1",
                    [shop],
                )? == 1,
                "Primero debes validar el comercio.",
            )?;
            shop.into()
        }
        "product" if !shop.is_empty() && u.manages(shop) => {
            let name = label(d, "name", 72)?;
            let price = number(d, "price", 100, 10_000_000)?;
            let id = random(10);
            tx.execute("INSERT INTO products(id,shop,name,price,active) VALUES(?,?,?,?,1) ON CONFLICT(shop,name) DO UPDATE SET price=excluded.price,active=1",params![id,shop,name,price])?;
            shop.into()
        }
        "stock" if !shop.is_empty() && u.manages(shop) => {
            check(
                tx.execute(
                    "UPDATE products SET active=1-active WHERE id=? AND shop=?",
                    params![field(d, "id"), shop],
                )? == 1,
                "Producto desconocido.",
            )?;
            shop.into()
        }
        "review" => reviews::create(&tx, u, d)?,
        "report" => reviews::report(&tx, u, d)?,
        "moderate" if u.admin() => reviews::moderate(&tx, d)?,
        "order" => order(&tx, u, d)?,
        "move" => match advance(&tx, u, d) {
            Err(e) if e.0 == 422 => {
                tx.commit()?;
                return Err(e);
            }
            r => r?,
        },
        _ => return Err(Issue(403, "Operación no autorizada.")),
    };
    tx.execute(
        "INSERT INTO audit(actor,action,subject) VALUES(?,?,?)",
        params![u.id, action, subject],
    )?;
    tx.commit()?;
    reply["id"] = json!(subject);
    Ok(reply)
}
