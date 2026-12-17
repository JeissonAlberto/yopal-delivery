// Mobile identities are issued by an administrator. No admin or web credential
// is sent to the APK. Prefixes reserve separate namespaces in sessions.
use super::*;
use std::sync::OnceLock;

fn invitation(code: &str) -> String {
    // A database copy alone is insufficient to test a short invitation offline.
    // A process restart therefore cancels unclaimed invitations.
    static PEPPER: OnceLock<String> = OnceLock::new();
    format!(
        "invite:{}",
        hash(&format!("{}:{code}", PEPPER.get_or_init(|| random(32))))
    )
}

pub(super) fn issue(db: &Connection, d: &Fields, reply: &mut Value) -> Result<String> {
    let id = field(d, "id");
    let (name,role)=db.query_row("SELECT name,role FROM accounts WHERE id=? AND city=? AND enabled=1 AND role IN ('comprador','repartidor')",
        params![id,field(d,"city")],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).optional()?.ok_or(Issue(403,"Selecciona una cuenta de comprador o repartidor de esta ciudad."))?;
    db.execute(
        "DELETE FROM sessions WHERE (uid=? AND token LIKE 'invite:%') OR expires<=unixepoch()",
        [id],
    )?;
    for _ in 0..8 {
        let code = format!("{:08}", OsRng.gen_range(0..100_000_000_u32));
        if db.execute(
            "INSERT OR IGNORE INTO sessions(token,uid,expires) VALUES(?,?,unixepoch()+600)",
            params![invitation(&code), id],
        )? == 1
        {
            reply["invitation"] = json!({"code":code,"role":role,"name":name});
            return Ok(id.into());
        }
    }
    Err(Issue(503, "Vuelve a generar el código."))
}

fn claim(db: &mut Connection, d: &Fields) -> Result<String> {
    let invalid = || {
        Issue(
            401,
            "El código no corresponde a esta aplicación o ya venció. Pide uno nuevo.",
        )
    };
    let code = field(d, "code");
    let role = field(d, "role");
    if !matches!(role, "comprador" | "repartidor")
        || code.len() != 8
        || !code.bytes().all(|c| c.is_ascii_digit())
    {
        return Err(invalid());
    }
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let token = invitation(code);
    let uid:String=tx.query_row(
        "SELECT uid FROM sessions s JOIN accounts a ON s.uid=a.id WHERE s.token=? AND s.expires>unixepoch() AND a.enabled AND a.role=?",
        params![token,role],|r|r.get(0)).optional()?.ok_or_else(invalid)?;
    tx.execute(
        "DELETE FROM sessions WHERE uid=? AND (token LIKE 'mobile:%' OR token LIKE 'invite:%')",
        [&uid],
    )?;
    let secret = random(32);
    tx.execute(
        "INSERT INTO sessions VALUES(?,?,unixepoch()+2592000)",
        params![format!("mobile:{}", hash(&secret)), uid],
    )?;
    tx.execute(
        "INSERT INTO audit(actor,action,subject) VALUES(?,'mobile_login',?)",
        params![uid, uid],
    )?;
    tx.commit()?;
    Ok(secret)
}

pub(super) async fn activate(State(s): State<Store>, Form(d): Form<Fields>) -> Result<Json<Value>> {
    let token = claim(&mut s.lock().unwrap(), &d)?;
    Ok(Json(json!({"token":token})))
}
pub(super) async fn exit(State(s): State<Store>, h: HeaderMap) -> Json<Value> {
    let db = s.lock().unwrap();
    let key = format!("mobile:{}", hash(credential(&h)));
    let ok = db
        .execute("DELETE FROM sessions WHERE token=?", [key])
        .is_ok();
    Json(json!({"ok":ok}))
}

pub(super) fn authenticate(db: &Connection, secret: &str) -> Result<User> {
    // Existing API clients continue to use their individual access keys.
    if let Ok(u) = login(db, secret) {
        return Ok(u);
    }
    if secret.len() != 64 {
        return Err(auth_err());
    }
    db.query_row("SELECT a.id,role,name,shop,city FROM sessions s JOIN accounts a ON s.uid=a.id
        WHERE s.token=? AND s.expires>unixepoch() AND a.enabled AND a.role IN ('comprador','repartidor')",
        [format!("mobile:{}",hash(secret))],user).optional()?.ok_or_else(auth_err)
}

pub(super) fn is_session(db: &Connection, secret: &str, id: &str) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sessions WHERE token=? AND uid=? AND expires>unixepoch())",
        params![format!("mobile:{}", hash(secret)), id],
        |r| r.get(0),
    )?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn short_codes_are_single_use_scoped_and_revocable() {
        let mut db = Connection::open_in_memory().unwrap();
        let key = random(32);
        initialize(&mut db, &key, include_str!("../data/comercios.json")).unwrap();
        let admin = login(&db, &key).unwrap();
        let mut d = Fields::from([
            ("action".into(), "kit".into()),
            ("city".into(), "yopal".into()),
            ("tag".into(), random(16)),
        ]);
        let kit = actions::mutate(&mut db, &admin, &d).unwrap();
        let buyer = login(&db, kit["profiles"][0]["access"].as_str().unwrap()).unwrap();
        let vendor = login(&db, kit["profiles"][1]["access"].as_str().unwrap()).unwrap();
        d.insert("action".into(), "invite".into());
        for id in [&admin.id, &vendor.id] {
            d.insert("id".into(), id.clone());
            assert!(actions::mutate(&mut db, &admin, &d).is_err());
        }
        d.insert("id".into(), buyer.id.clone());
        assert!(actions::mutate(&mut db, &buyer, &d).is_err());
        d.insert("city".into(), "arauca".into());
        assert!(actions::mutate(&mut db, &admin, &d).is_err());
        d.insert("city".into(), "yopal".into());
        let generate = |db: &mut Connection| {
            actions::mutate(db, &admin, &d).unwrap()["invitation"]["code"]
                .as_str()
                .unwrap()
                .to_string()
        };
        let mut request = Fields::from([
            ("role".into(), "comprador".into()),
            ("code".into(), generate(&mut db)),
        ]);
        let code = generate(&mut db);
        assert!(claim(&mut db, &request).is_err());
        request.insert("code".into(), code);
        request.insert("role".into(), "repartidor".into());
        assert!(claim(&mut db, &request).is_err());
        request.insert("role".into(), "comprador".into());
        let first = claim(&mut db, &request).unwrap();
        assert!(claim(&mut db, &request).is_err());
        assert_eq!(authenticate(&db, &first).unwrap().id, buyer.id);
        assert!(login(&db, &first).is_err());
        request.insert("code".into(), generate(&mut db));
        db.execute(
            "UPDATE sessions SET expires=unixepoch() WHERE token LIKE 'invite:%'",
            [],
        )
        .unwrap();
        assert!(claim(&mut db, &request).is_err());
        request.insert("code".into(), generate(&mut db));
        let other = claim(&mut db, &request).unwrap();
        assert!(authenticate(&db, &first).is_err());
        assert!(authenticate(&db, &other).is_ok());
        d.insert("action".into(), "rotate".into());
        actions::mutate(&mut db, &admin, &d).unwrap();
        assert!(authenticate(&db, &other).is_err());
    }
}
