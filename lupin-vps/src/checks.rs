use super::*;
#[test]
fn clean_start_and_explicit_merchant_consent() {
    let mut db = Connection::open_in_memory().unwrap();
    let key = random(32);
    initialize(&mut db, &key, "[]").unwrap();
    let user = login(&db, &key).unwrap();
    assert_eq!(board(&db, &user, "arauca").unwrap()["shops"], json!([]));
    let fixture = r#"[{"id":"test","name":"Comercio ficticio","city":"arauca","category":"Prueba","address":"Sitio ficticio","source":"https://example.org","merchant_authorized":true}]"#;
    initialize(&mut db, &key, fixture).unwrap();
    let view = board(&db, &user, "arauca").unwrap();
    assert_eq!(view["shops"][0]["approved"], 0);
    assert_eq!(view["shops"][0]["open"], 0);
    assert!(initialize(&mut db, &key, &fixture.replace("true", "false")).is_err());
    initialize(&mut db, &key, "[]").unwrap();
    assert_eq!(board(&db, &user, "arauca").unwrap()["shops"], json!([]));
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
