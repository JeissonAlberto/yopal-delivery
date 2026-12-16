use super::*;

// This is a first filter only. Free text is always held for a human decision.
fn validate(text: &str) -> Result<()> {
    let lower = text.to_lowercase();
    check(text.chars().count()<=400
        && !text.chars().any(|ch| ch.is_control() || matches!(ch,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'|'\u{200b}'..='\u{200f}'))
        && text.chars().filter(|c| c.is_numeric()).count()<7
        && !["@","http:","https:","www.",".com",".co/","://","<",">"].iter().any(|s| lower.contains(s)),
        "Usa hasta 400 caracteres. Omite datos personales, enlaces y etiquetas.")
}

pub(super) fn create(db: &Connection, u: &User, d: &Fields) -> Result<String> {
    if u.role != "comprador" {
        return Err(Issue(403, "Solo puede calificar el comprador."));
    }
    check(
        ["shop", "driver", "uid", "user", "state"]
            .iter()
            .all(|k| !d.contains_key(*k)),
        "La entrega determina el negocio y el repartidor.",
    )?;
    let id = field(d, "id");
    let ok:bool=db.query_row("SELECT EXISTS(SELECT 1 FROM orders WHERE id=? AND city=? AND uid=? AND stage='done' AND driver IS NOT NULL)",
        params![id,u.city,u.id],|r|r.get(0))?;
    check(ok, "Solo puedes calificar tus pedidos entregados.")?;
    let a = number(d, "shopScore", 1, 5)?;
    let b = number(d, "driverScore", 1, 5)?;
    let text = field(d, "body");
    validate(text)?;
    if let Some((previous, identical)) = db
        .query_row(
            "SELECT id,shop_score=? AND driver_score=? AND body=? FROM reviews WHERE order_id=?",
            params![a, b, text, id],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, bool>(1)?)),
        )
        .optional()?
    {
        check(identical, "Este pedido ya tiene una calificación.")?;
        return Ok(previous);
    }
    let rid = random(16);
    let state = if text.is_empty() { "empty" } else { "pending" };
    db.execute(
        "INSERT INTO reviews(id,order_id,shop_score,driver_score,body,state) VALUES(?,?,?,?,?,?)",
        params![rid, id, a, b, text, state],
    )?;
    Ok(rid)
}

pub(super) fn report(db: &Connection, u: &User, d: &Fields) -> Result<String> {
    let id = field(d, "id");
    let why = field(d, "reason");
    check(
        matches!(why, "privacy" | "abuse" | "spam"),
        "Selecciona un motivo.",
    )?;
    // A report starts a review. It cannot suppress a critical comment on its own.
    let n = db.execute(
        "INSERT INTO reports(review,reporter,reason)
      SELECT r.id,?2,?3 FROM reviews r JOIN orders o ON o.id=r.order_id
      WHERE r.id=?1 AND r.state='published' AND o.city=?4 AND o.uid<>?2
      AND (?5='comprador' OR (?5='proveedor' AND o.shop=?6))
      ON CONFLICT(review,reporter) DO NOTHING",
        params![id, u.id, why, u.city, u.role, u.shop],
    )?;
    check(n == 1, "Reseña no disponible o ya reportada.")?;
    Ok(id.into())
}

pub(super) fn moderate(db: &Connection, d: &Fields) -> Result<String> {
    let id = field(d, "id");
    let state = field(d, "decision");
    let why = field(d, "reason");
    check(
        (state == "published" && why.is_empty())
            || (state == "hidden" && matches!(why, "privacy" | "abuse" | "spam")),
        "Indica un motivo para ocultar el texto.",
    )?;
    let n = db.execute(
        "UPDATE reviews SET state=?1,reason=?2 WHERE id=?3
        AND order_id IN (SELECT id FROM orders WHERE city=?4 AND stage='done')
        AND (state='pending' OR (state='published' AND (?1='hidden' OR EXISTS (
          SELECT 1 FROM reports WHERE review=?3 AND resolved=0))))",
        params![state, why, id, field(d, "city")],
    )?;
    check(n == 1, "La reseña ya cambió o pertenece a otra ciudad.")?;
    db.execute(
        "UPDATE reports SET resolved=1 WHERE review=? AND resolved=0",
        [id],
    )?;
    Ok(id.into())
}

pub(super) fn attach(db: &Connection, u: &User, city: &str, out: &mut Value) -> Result<()> {
    if u.role == "repartidor" {
        out["driverStats"]=sql(db,"SELECT COUNT(*) AS votes,CAST(ROUND(AVG(r.driver_score)*10) AS INTEGER) AS scoreTenths
           FROM reviews r JOIN orders o ON o.id=r.order_id WHERE o.driver=? AND o.city=? AND o.stage='done'",params![u.id,city])?[0].take();
        return Ok(());
    }
    let scope = if u.role == "proveedor" {
        u.shop.as_str()
    } else {
        ""
    };
    // Fetch city aggregates in one pass, independent of the 250-order UI limit.
    let totals=sql(db,"SELECT o.shop,COUNT(*) AS votes,CAST(ROUND(AVG(r.shop_score)*10) AS INTEGER) AS scoreTenths,
      SUM(r.shop_score=1) AS one,SUM(r.shop_score=2) AS two,SUM(r.shop_score=3) AS three,SUM(r.shop_score=4) AS four,SUM(r.shop_score=5) AS five
      FROM orders o JOIN reviews r ON r.order_id=o.id WHERE o.city=?1 AND o.stage='done' AND (?2='' OR o.shop=?2)
      GROUP BY o.shop",params![city,scope])?;
    let by_shop: HashMap<_, _> = totals
        .as_array()
        .unwrap()
        .iter()
        .map(|x| (x["shop"].as_str().unwrap(), x))
        .collect();
    for o in out["shops"].as_array_mut().unwrap() {
        if let Some(r) = by_shop.get(o["id"].as_str().unwrap()) {
            o["rating"] = (*r).clone();
        }
    }
    out["reviews"]=sql(db,"WITH ranked AS (
        SELECT r.id,o.shop,r.shop_score AS shopScore,r.body,
        EXISTS(SELECT 1 FROM reports WHERE review=r.id AND reporter=?3) AS reported,
        (o.uid=?3) AS own,ROW_NUMBER() OVER (PARTITION BY o.shop ORDER BY r.created DESC,r.rowid DESC) AS rn
        FROM reviews r JOIN orders o ON o.id=r.order_id WHERE r.state='published' AND o.city=?1 AND o.stage='done' AND (?2='' OR o.shop=?2)
      ) SELECT id,shop,shopScore,body,reported,own FROM ranked WHERE rn<=5 ORDER BY shop,rn",params![city,scope,u.id])?;
    if u.admin() {
        out["moderation"]=sql(db,"SELECT r.id,o.shop,s.name,r.shop_score AS shopScore,r.body,r.state,
          (SELECT group_concat(DISTINCT reason) FROM reports WHERE review=r.id AND resolved=0) AS flags
          FROM reviews r JOIN orders o ON o.id=r.order_id JOIN shops s ON s.id=o.shop
          WHERE o.city=?1 AND (r.state='pending' OR (r.state='published' AND EXISTS (
             SELECT 1 FROM reports WHERE review=r.id AND resolved=0)))
          ORDER BY (r.state='published') DESC,r.created,r.rowid LIMIT 50",[city])?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_contact_and_hidden_controls() {
        for s in [
            "Cel 300 456 12 34",
            "correo@ejemplo.co",
            "<b>Texto</b>",
            "https://x",
            "a\u{202e}b",
            "a\nb",
            &"a".repeat(401),
        ] {
            assert!(validate(s).is_err())
        }
        for s in [
            "",
            "Entregaron a tiempo. ¡Gracias!",
            "Tardó 30 minutos",
            &"á".repeat(400),
        ] {
            assert!(validate(s).is_ok())
        }
    }
}
