// Shared stock for counter and delivery. All writes run in actions::mutate's transaction.
use super::*;

#[derive(Deserialize)]
struct Line {
    id: String,
    qty: i64,
    price: i64,
}

#[derive(Serialize, Deserialize)]
pub(super) struct Item {
    pub name: String,
    pub price: i64,
    pub qty: i64,
}

pub(super) fn reserve(
    db: &Connection,
    d: &Fields,
    shop: &str,
    channel: &str,
    id: &str,
    fee: i64,
) -> Result<(Vec<Item>, i64)> {
    let lines: Vec<Line> =
        serde_json::from_str(field(d, "cart")).map_err(|_| Issue(400, "Revisa los productos."))?;
    check(
        (1..=30).contains(&lines.len()),
        "Elige entre 1 y 30 productos.",
    )?;
    let (mut count, mut total, mut items) = (0, fee, Vec::new());
    let mut seen = std::collections::HashSet::new();
    for line in lines {
        check(
            seen.insert(line.id.clone()),
            "Cada producto debe ocupar una sola línea.",
        )?;
        check(
            (1..=20).contains(&line.qty),
            "Máximo 20 unidades por producto.",
        )?;
        count += line.qty;
        check(count <= 30, "Máximo 30 unidades.")?;
        let (name,price,stock)=db.query_row(
            "SELECT p.name,p.price,i.available FROM products p LEFT JOIN inventory i ON i.product=p.id
             WHERE p.id=? AND p.shop=? AND p.active",
            params![line.id,shop],|r|Ok((r.get::<_,String>(0)?,r.get::<_,i64>(1)?,r.get::<_,Option<i64>>(2)?))
        ).optional()?.ok_or(Issue(409,"Producto no disponible."))?;
        check(
            line.price == price,
            "Cambió un precio. Actualiza el catálogo.",
        )?;
        if stock.is_some() {
            check(db.execute("UPDATE inventory SET available=available-?1,revision=revision+1 WHERE product=?2 AND available>=?1",params![line.qty,line.id])?==1,"Un producto no tiene suficientes unidades. Actualiza el catálogo.")?;
            db.execute(
                "INSERT INTO stock_moves VALUES(?,?,?,?)",
                params![channel, id, line.id, line.qty],
            )?;
        }
        total += line.qty * price;
        items.push(Item {
            name,
            price,
            qty: line.qty,
        });
    }
    check(
        number(d, "total", 100, 301000000)? == total,
        "Cambió el total. Actualiza el catálogo.",
    )?;
    Ok((items, total))
}

// Caller has already checked and transitioned the previous state exactly once.
pub(super) fn restore(db: &Connection, channel: &str, id: &str) -> Result<()> {
    db.execute(
        "UPDATE inventory SET available=available+m.qty,revision=revision+1
        FROM stock_moves m WHERE inventory.product=m.product AND m.channel=? AND m.ref=?",
        params![channel, id],
    )?;
    Ok(())
}

pub(super) fn inventory(db: &Connection, u: &User, d: &Fields) -> Result<String> {
    let shop = field(d, "shop");
    let id = field(d, "id");
    if !u.manages(shop) || shop.is_empty() {
        return Err(Issue(
            403,
            "Solo el responsable del catálogo puede editar existencias.",
        ));
    }
    let qty = number(d, "qty", 0, 1_000_000)?;
    let rev = number(d, "revision", 0, i64::MAX)?;
    let changed = if rev == 0 {
        db.execute("INSERT OR IGNORE INTO inventory(product,available) SELECT id,? FROM products WHERE id=? AND shop=?",params![qty,id,shop])?
    } else {
        db.execute("UPDATE inventory SET available=?,revision=revision+1 WHERE product=? AND revision=? AND EXISTS(SELECT 1 FROM products WHERE id=? AND shop=?)",params![qty,id,rev,id,shop])?
    };
    check(
        changed == 1,
        "Las existencias cambiaron. Actualiza el catálogo antes de ajustar.",
    )?;
    Ok(id.into())
}

pub(super) fn vendor(db: &Connection, u: &User, shop: &str) -> Result<()> {
    if u.role != "proveedor" || u.shop != shop || shop.is_empty() {
        return Err(Issue(403, "Usa la cuenta del establecimiento."));
    }
    let enabled: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM shops WHERE id=? AND city=? AND listed AND approved)",
        params![shop, u.city],
        |r| r.get(0),
    )?;
    check(enabled, "El administrador debe validar el establecimiento.")?;
    Ok(())
}

pub(super) fn sale(db: &Connection, u: &User, d: &Fields) -> Result<String> {
    let shop = field(d, "shop");
    vendor(db, u, shop)?;
    let tag = label(d, "tag", 64)?;
    check(tag.len() >= 16, "Referencia incompleta.")?;
    let paid = number(d, "paid", 100, 1_000_000_000)?;
    let digest = hash(&json!([u.id, field(d, "cart"), field(d, "total"), paid]).to_string());
    if let Some((id, old)) = db
        .query_row(
            "SELECT id,digest FROM counter_sales WHERE shop=? AND tag=?",
            params![shop, tag],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        )
        .optional()?
    {
        check(
            old == digest,
            "Esta caja ya registró la operación. Consulta el historial.",
        )?;
        return Ok(id);
    }
    let id = random(10);
    let (items, total) = reserve(db, d, shop, "sale", &id, 0)?;
    check(paid >= total, "El efectivo de prueba es insuficiente.")?;
    db.execute("INSERT INTO counter_sales(id,shop,actor,tag,digest,items,total,paid) VALUES(?,?,?,?,?,?,?,?)",
        params![id,shop,u.id,tag,digest,json!(items).to_string(),total,paid])?;
    till::attach(db, u, d, &id)?;
    Ok(id)
}

pub(super) fn void_sale(db: &Connection, u: &User, d: &Fields) -> Result<String> {
    let shop = field(d, "shop");
    vendor(db, u, shop)?;
    let id = field(d, "id");
    check(
        till::can_void(db, u, id)?,
        "Solo el cajero del turno activo puede anular esta venta.",
    )?;
    check(db.execute("UPDATE counter_sales SET voided=unixepoch(),void_actor=? WHERE id=? AND shop=? AND voided IS NULL",params![u.id,id,shop])?==1,"Recibo inexistente o ya anulado.")?;
    restore(db, "sale", id)?;
    Ok(id.into())
}
