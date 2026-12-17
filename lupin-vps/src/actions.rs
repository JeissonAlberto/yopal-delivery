use super::*;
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
    let id = random(7);
    let (items, total) = pos::reserve(db, d, shop, "order", &id, fee)?;
    let summary: Vec<_> = items
        .iter()
        .map(|item| format!("{} × {} (COP {})", item.qty, item.name, item.price))
        .collect();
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
        let own: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM rider_applications WHERE buyer=? AND rider=?)",
            params![buyer, target],
            |r| r.get(0),
        )?;
        check(!own, "Otra persona debe entregar tu pedido.")?;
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
    if to == "cancelled" {
        pos::restore(db, "order", id)?;
    }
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
    // Clients before 0.5 send a toggle. The panel submits an explicit target to make retries safe.
    let desired = if matches!(action, "hours" | "stock") && d.contains_key("desired") {
        Some(number(d, "desired", 0, 1)?)
    } else {
        None
    };
    let subject = match action {
        "demo" | "kit" if u.admin() => {
            let idx = CITIES
                .iter()
                .position(|(id, _)| *id == city)
                .ok_or(Issue(409, "Ciudad inválida."))?;
            let id = format!("de0000000000000{idx}");
            let name = format!("Tienda ficticia · {}", CITIES[idx].1);
            let added=tx.execute("INSERT OR IGNORE INTO shops(id,city,name,category,address,source,approved,opened,fee)
                VALUES(?,?,?,'Ensayo privado','Punto de prueba','https://example.org/',1,1,3500)",params![id,city,name])?;
            if added == 1 {
                for (title, price) in [("Café de prueba", 3000), ("Pan de prueba", 1500)] {
                    let product = random(10);
                    tx.execute(
                        "INSERT INTO products(id,shop,name,price) VALUES(?,?,?,?)",
                        params![product, id, title, price],
                    )?;
                    tx.execute(
                        "INSERT INTO inventory(product,available) VALUES(?,20)",
                        [product],
                    )?;
                }
            } else {
                let demo:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM shops WHERE id=? AND city=? AND category='Ensayo privado')",params![id,city],|r|r.get(0))?;
                check(demo, "Identificador reservado.")?;
            }
            if action == "kit" {
                // A fresh test team has 3 independently revocable identities, never an admin.
                let tag = label(d, "tag", 64)?;
                check(
                    tag.len() == 32 && tag.bytes().all(|c| c.is_ascii_hexdigit()),
                    "Vuelve a abrir el primer ensayo.",
                )?;
                check(tx.execute("INSERT OR IGNORE INTO kit_requests(tag) VALUES(?)",[tag])?==1,"Ya se generó este equipo. Si perdiste las claves, rótalas en Accesos por ciudad.")?;
                let team = random(3);
                let mut profiles = Vec::new();
                for role in ["comprador", "proveedor", "repartidor"] {
                    let uid = random(10);
                    let key = random(32);
                    let name = format!("Ensayo {team} · {role}");
                    let vendor = if role == "proveedor" { id.as_str() } else { "" };
                    tx.execute(
                        "INSERT INTO accounts(id,name,role,city,shop,keyhash) VALUES(?,?,?,?,?,?)",
                        params![uid, name, role, city, vendor, hash(&key)],
                    )?;
                    tx.execute(
                        "INSERT INTO audit(actor,action,subject) VALUES(?,'account',?)",
                        params![u.id, uid],
                    )?;
                    profiles.push(json!({"name":name,"role":role,"access":key}));
                }
                reply["profiles"] = json!(profiles);
            }
            id
        }
        "apply_rider" if u.role == "comprador" => profiles::apply(&tx, u)?,
        "approve_rider" if u.admin() => profiles::decide(&tx, d, true)?,
        "deny_rider" if u.admin() => profiles::decide(&tx, d, false)?,
        "invite" if u.admin() => mobile::issue(&tx, d, &mut reply)?,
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
            let pending:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM orders WHERE driver IN (SELECT rider FROM rider_applications WHERE buyer=?) AND stage IN ('assigned','route'))",[id],|r|r.get(0))?;
            check(
                !pending,
                "Completa o reasigna la entrega vinculada antes de desactivar la cuenta.",
            )?;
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
            tx.execute("DELETE FROM sessions WHERE uid=?1 OR uid IN (SELECT rider FROM rider_applications WHERE buyer=?1)", [id])?;
            tx.execute("UPDATE accounts SET enabled=0 WHERE id IN (SELECT rider FROM rider_applications WHERE buyer=?)",[id])?;
            id.into()
        }
        "rotate" if u.admin() => {
            let id = field(d, "id");
            let key = random(32);
            check(tx.execute("UPDATE accounts SET keyhash=? WHERE id=? AND city=? AND enabled AND role!='admin'",params![hash(&key),id,city])?==1,
             "Cuenta no disponible.")?;
            tx.execute("DELETE FROM sessions WHERE uid=?1 OR uid IN (SELECT buyer FROM rider_applications WHERE rider=?1) OR uid IN (SELECT rider FROM rider_applications WHERE buyer=?1)", [id])?;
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
                    "UPDATE shops SET opened=COALESCE(?,1-opened) WHERE id=? AND approved=1",
                    params![desired, shop],
                )? == 1,
                "Primero debes validar el comercio.",
            )?;
            shop.into()
        }
        "product" if !shop.is_empty() && u.manages(shop) => {
            let name = label(d, "name", 72)?;
            let price = number(d, "price", 100, 10_000_000)?;
            let id = random(10);
            tx.execute("INSERT INTO products(id,shop,name,price,active) VALUES(?,?,?,?,1) ON CONFLICT(shop,name) DO UPDATE SET price=excluded.price",params![id,shop,name,price])?;
            shop.into()
        }
        "stock" if !shop.is_empty() && u.manages(shop) => {
            check(
                tx.execute(
                    "UPDATE products SET active=COALESCE(?,1-active) WHERE id=? AND shop=?",
                    params![desired, field(d, "id"), shop],
                )? == 1,
                "Producto desconocido.",
            )?;
            shop.into()
        }
        "inventory" => pos::inventory(&tx, u, d)?,
        "open_shift" | "close_shift" => till::change(&tx, u, d)?,
        "sale" => pos::sale(&tx, u, d)?,
        "void_sale" => pos::void_sale(&tx, u, d)?,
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
