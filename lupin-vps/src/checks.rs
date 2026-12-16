use super::*;
#[test]
fn imported_catalog_is_consistent_and_not_enabled() {
    let mut db = Connection::open_in_memory().unwrap();
    let list = include_str!("../data/comercios.json");
    let items: Vec<Shop> = serde_json::from_str(list).unwrap();
    let key = random(32);
    initialize(&mut db, &key, list).unwrap();
    initialize(&mut db, &key, list).unwrap();
    let u = login(&db, &key).unwrap();
    assert!(u.admin());
    let mut count = 0;
    for (city, _) in CITIES {
        let view = board(&db, &u, city).unwrap();
        let arr = view["shops"].as_array().unwrap();
        assert!(!arr.is_empty());
        count += arr.len();
        assert!(arr.iter().all(|s| s["approved"] == 0 && s["open"] == 0));
    }
    assert_eq!(items.len(), count);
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
