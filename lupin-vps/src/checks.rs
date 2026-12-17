use super::*;
const AUTHORIZED_SHOP: &str = r#"[{"id":"abc1","name":"Ensayo ficticio","address":"Punto ficticio","city":"yopal","category":"Prueba","source":"https://example.org","merchant_authorized":true}]"#;
#[test]
fn clean_catalog_is_empty_until_operator_imports_a_shop() {
    let mut db = Connection::open_in_memory().unwrap();
    let key = random(32);
    initialize(&mut db, &key, "[]").unwrap();
    let admin = login(&db, &key).unwrap();
    for (city, _) in CITIES {
        assert!(board(&db, &admin, city).unwrap()["shops"].as_array().unwrap().is_empty());
    }
    initialize(&mut db, &key, AUTHORIZED_SHOP).unwrap();
    let view = board(&db, &admin, "yopal").unwrap();
    let shop = &view["shops"][0];
    assert_eq!(shop["id"], "abc1");
    assert_eq!(shop["approved"], 0);
    assert_eq!(shop["open"], 0);
    db.execute("UPDATE shops SET approved=1,opened=1 WHERE id='abc1'", []).unwrap();
    initialize(&mut db, &key, AUTHORIZED_SHOP).unwrap();
    assert_eq!(board(&db, &admin, "yopal").unwrap()["shops"][0]["approved"], 1);
    initialize(&mut db, &key, "[]").unwrap();
    assert!(board(&db, &admin, "yopal").unwrap()["shops"].as_array().unwrap().is_empty());
    initialize(&mut db, &key, AUTHORIZED_SHOP).unwrap();
    assert_eq!(board(&db, &admin, "yopal").unwrap()["shops"][0]["approved"], 0);
}
#[test]
fn city_and_role_isolation() {
    let account = User {
        id: "rider".into(),
        role: "repartidor".into(),
        name: "mensajero".into(),
        city: "saravena".into(),
        shop: "".into(),
    };
    assert!(!account.permitted("arauca"));
    assert!(account.permitted("saravena"));
    assert!(!account.manages("abc"));
    assert!(!account.admin());
}
#[test]
fn rejects_short_bootstrap_keys_and_unsafe_sources() {
    let mut db = Connection::open_in_memory().unwrap();
    assert!(initialize(&mut db, "demo", "[]").is_err());
    assert!(initialize(&mut db,&random(32),r#"[{"id":"123","name":"Prueba","address":"Ejemplo","city":"arauca","category":"Test","source":"http://example.org"}]"#).is_err());
}

#[test]
fn demo_survives_restart_and_repeated_setup_without_restocking() {
    let mut db = Connection::open_in_memory().unwrap();
    let catalog = "[]";
    let key = random(32);
    initialize(&mut db, &key, catalog).unwrap();
    let root = login(&db, &key).unwrap();
    let d = Fields::from([
        ("action".into(), "demo".into()),
        ("city".into(), "saravena".into()),
    ]);
    let result = actions::mutate(&mut db, &root, &d).unwrap();
    let id = result["id"].as_str().unwrap();
    db.execute("UPDATE inventory SET available=1", []).unwrap();
    initialize(&mut db, &key, catalog).unwrap();
    assert_eq!(actions::mutate(&mut db, &root, &d).unwrap(), result);
    let count:i64=db.query_row("SELECT count(*) FROM products p JOIN shops s ON s.id=p.shop JOIN inventory i ON p.id=i.product WHERE s.listed AND s.id=? AND i.available=1",[id],|r|r.get(0)).unwrap();
    assert_eq!(count, 2);
}

#[test]
fn authorization_marker_is_required_for_import() {
    let mut db = Connection::open_in_memory().unwrap();
    let key = random(32);
    let missing = AUTHORIZED_SHOP.replace(",\"merchant_authorized\":true", "");
    let denied = AUTHORIZED_SHOP.replace("true", "false");
    assert!(initialize(&mut db, &key, &missing).is_err());
    assert!(initialize(&mut db, &key, &denied).is_err());
}
