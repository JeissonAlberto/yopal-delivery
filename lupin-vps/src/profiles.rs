// Only a personal mobile session may switch into a linked delivery profile.
// Access keys and browser sessions retain the scope they were issued for.
use super::*;

pub(super) fn identity(db: &Connection, h: &HeaderMap) -> Result<User> {
    let secret = credential(h);
    let u = mobile::authenticate(db, secret)?;
    let Some(mode) = h.get("x-lupin-mode") else {
        return Ok(u);
    };
    let denied = || Issue(403, "Este perfil no tiene autorización para repartir.");
    if mode != "repartidor" || u.role != "comprador" || !mobile::is_session(db, secret, &u.id)? {
        return Err(denied());
    }
    db.query_row(
        "SELECT a.id,a.role,a.name,a.shop,a.city FROM rider_applications p
         JOIN accounts a ON a.id=p.rider
         WHERE p.buyer=? AND p.status='approved' AND a.enabled AND a.role='repartidor' AND a.city=?",
        params![u.id,u.city],user
    ).optional()?.ok_or_else(denied)
}

pub(super) fn status(db: &Connection, u: &User) -> Result<Value> {
    if u.role != "comprador" {
        return Err(Issue(403, "Entra como comprador."));
    }
    let row:Option<(String,String)>=db.query_row(
        "SELECT CASE WHEN p.status='approved' AND (a.id IS NULL OR NOT a.enabled OR a.city<>? OR a.role<>'repartidor')
          THEN 'disabled' ELSE p.status END,substr(p.request,1,8) FROM rider_applications p
          LEFT JOIN accounts a ON a.id=p.rider WHERE p.buyer=?",
        params![u.city,u.id],|r|Ok((r.get(0)?,r.get(1)?))
    ).optional()?;
    let (status, reference) = row.unwrap_or_else(|| ("new".to_owned(), String::new()));
    Ok(json!({"city":u.city,"role":u.role,"application":status,"reference":reference}))
}

pub(super) fn apply(db: &Connection, u: &User) -> Result<String> {
    let id = random(16);
    // A stale decision cannot apply to a later application.
    let changed=db.execute(
       "INSERT INTO rider_applications(buyer,request,status) VALUES(?,?,'pending')
        ON CONFLICT(buyer) DO UPDATE SET request=excluded.request,status='pending',created=unixepoch()
        WHERE status='declined' AND created<=unixepoch()-60",
        params![u.id,id])?;
    check(
        changed == 1,
        "Ya hay una solicitud. Si te la rechazaron, espera un minuto antes de volver a enviarla.",
    )?;
    Ok(id)
}

pub(super) fn decide(db: &Connection, d: &Fields, approve: bool) -> Result<String> {
    let id = field(d, "id");
    let city = field(d, "city");
    let name: String = db
        .query_row(
            "SELECT a.name FROM rider_applications p JOIN accounts a ON a.id=p.buyer
        WHERE p.request=? AND p.status='pending' AND a.city=? AND a.enabled AND a.role='comprador'",
            params![id, city],
            |r| r.get(0),
        )
        .optional()?
        .ok_or(Issue(
            409,
            "La solicitud ya se resolvió o no corresponde a esta ciudad.",
        ))?;
    if approve {
        let rider = random(10);
        // No new password is displayed. The mobile customer still needs the grant on every call.
        db.execute(
            "INSERT INTO accounts(id,name,role,city,shop,keyhash) VALUES(?,?,'repartidor',?,'',?)",
            params![rider, name, city, hash(&random(32))],
        )?;
        db.execute(
            "UPDATE rider_applications SET rider=?,status='approved' WHERE request=?",
            params![rider, id],
        )?;
    } else {
        db.execute(
            "UPDATE rider_applications SET status='declined',created=unixepoch() WHERE request=?",
            [id],
        )?;
    }
    Ok(id.into())
}

pub(super) fn pending(db: &Connection, city: &str) -> Result<Value> {
    sql(db,"SELECT p.request AS id, a.name FROM rider_applications p JOIN accounts a ON a.id=p.buyer
        WHERE p.status='pending' AND a.city=? AND a.enabled AND a.role='comprador' ORDER BY p.created,p.rowid",[city])
}

pub(super) fn earnings(db: &Connection, id: &str) -> Result<Value> {
    Ok(db.query_row(
        "SELECT COUNT(*),COALESCE(SUM(fee),0) FROM orders WHERE driver=? AND stage='done'",
        [id],
        |r| Ok(json!({"trips":r.get::<_,i64>(0)?,"fees":r.get::<_,i64>(1)?})),
    )?)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fields(v: &[(&str, &str)]) -> Fields {
        let mut res = Fields::from([("city".into(), "yopal".into())]);
        for (k, x) in v {
            res.insert(k.to_string(), x.to_string());
        }
        res
    }
    fn headers(secret: &str) -> HeaderMap {
        let mut h = HeaderMap::new();
        h.insert("authorization", format!("Bearer {secret}").parse().unwrap());
        h.insert("x-lupin-mode", "repartidor".parse().unwrap());
        h
    }
    #[test]
    fn only_the_approved_mobile_customer_gets_their_own_delivery_profile() {
        let mut db = Connection::open_in_memory().unwrap();
        let key = random(32);
        initialize(&mut db, &key, include_str!("../data/comercios.json")).unwrap();
        let admin = login(&db, &key).unwrap();
        let kit = actions::mutate(
            &mut db,
            &admin,
            &fields(&[("action", "kit"), ("tag", &random(16))]),
        )
        .unwrap();
        let web = kit["profiles"][0]["access"].as_str().unwrap();
        let customer = login(&db, web).unwrap();
        let merchant = login(&db, kit["profiles"][1]["access"].as_str().unwrap()).unwrap();
        let rider = login(&db, kit["profiles"][2]["access"].as_str().unwrap()).unwrap();
        let token = random(32);
        db.execute(
            "INSERT INTO sessions VALUES(?,?,unixepoch()+100)",
            params![format!("mobile:{}", hash(&token)), customer.id],
        )
        .unwrap();
        let mobile = headers(&token);
        assert_eq!(status(&db, &customer).unwrap()["application"], "new");
        assert!(identity(&db, &mobile).is_err());
        let request = fields(&[("action", "apply_rider"), ("id", &rider.id)]);
        for u in [&admin, &merchant, &rider] {
            assert!(actions::mutate(&mut db, u, &request).is_err());
        }
        let first = actions::mutate(&mut db, &customer, &request).unwrap();
        assert!(actions::mutate(&mut db, &customer, &request).is_err());
        assert_eq!(status(&db, &customer).unwrap()["application"], "pending");
        assert_eq!(pending(&db, "arauca").unwrap().as_array().unwrap().len(), 0);
        let mut decision = fields(&[
            ("action", "approve_rider"),
            ("id", first["id"].as_str().unwrap()),
        ]);
        for u in [&customer, &merchant, &rider] {
            assert!(actions::mutate(&mut db, u, &decision).is_err());
        }
        decision.insert("city".into(), "arauca".into());
        assert!(actions::mutate(&mut db, &admin, &decision).is_err());
        decision.insert("city".into(), "yopal".into());
        decision.insert("action".into(), "deny_rider".into());
        actions::mutate(&mut db, &admin, &decision).unwrap();
        assert_eq!(status(&db, &customer).unwrap()["application"], "declined");
        assert!(identity(&db, &mobile).is_err());
        db.execute("UPDATE rider_applications SET created=0", [])
            .unwrap();
        let second = actions::mutate(&mut db, &customer, &request).unwrap();
        decision.insert("action".into(), "approve_rider".into());
        assert!(actions::mutate(&mut db, &admin, &decision).is_err());
        decision.insert("id".into(), second["id"].as_str().unwrap().into());
        actions::mutate(&mut db, &admin, &decision).unwrap();
        assert!(actions::mutate(&mut db, &admin, &decision).is_err());
        assert_eq!(status(&db, &customer).unwrap()["application"], "approved");
        assert!(identity(&db, &headers(web)).is_err());
        assert!(identity(&db, &headers(&key)).is_err());
        let linked = identity(&db, &mobile).unwrap();
        assert_eq!(linked.city, customer.city);
        assert_eq!(linked.role, "repartidor");
        assert_ne!(linked.id, rider.id);
        assert_ne!(linked.id, customer.id);
        assert!(actions::mutate(&mut db, &linked, &fields(&[("action", "order")])).is_err());
        let mut normal = mobile.clone();
        normal.remove("x-lupin-mode");
        assert_eq!(identity(&db, &normal).unwrap().id, customer.id);
        let shop = kit["id"].as_str().unwrap();
        let item: String = db
            .query_row(
                "SELECT id FROM products WHERE shop=? AND price=3000",
                [shop],
                |r| r.get(0),
            )
            .unwrap();
        let cart = json!([{"id":item,"qty":1,"price":3000}]).to_string();
        let receipt = actions::mutate(
            &mut db,
            &customer,
            &fields(&[
                ("action", "order"),
                ("shop", shop),
                ("cart", &cart),
                ("tag", &random(12)),
                ("total", "6500"),
                ("dest", "Prueba"),
            ]),
        )
        .unwrap();
        let order = receipt["id"].as_str().unwrap();
        for (from, to) in [("new", "preparing"), ("preparing", "ready")] {
            actions::mutate(
                &mut db,
                &merchant,
                &fields(&[
                    ("action", "move"),
                    ("from", from),
                    ("to", to),
                    ("id", order),
                ]),
            )
            .unwrap();
        }
        assert_eq!(order_list(&db, &linked, "yopal").unwrap(), json!([]));
        let assign = fields(&[
            ("action", "move"),
            ("from", "ready"),
            ("to", "assigned"),
            ("id", order),
            ("driver", &linked.id),
        ]);
        assert!(actions::mutate(&mut db, &linked, &assign).is_err());
        assert!(actions::mutate(&mut db, &admin, &assign).is_err());
        assert!(actions::mutate(&mut db, &rider, &assign).is_ok());
        actions::mutate(
            &mut db,
            &admin,
            &fields(&[("action", "revoke"), ("id", &linked.id)]),
        )
        .unwrap();
        assert!(identity(&db, &mobile).is_err());
        assert_eq!(status(&db, &customer).unwrap()["application"], "disabled");
        assert_eq!(identity(&db, &normal).unwrap().id, customer.id);
        assert!(login(&db, web).is_ok());
    }
}
