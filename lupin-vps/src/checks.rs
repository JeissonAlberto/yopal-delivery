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

#[test]
fn demo_survives_restart_and_repeated_setup_without_restocking() {
    let mut db = Connection::open_in_memory().unwrap();
    let catalog = include_str!("../data/comercios.json");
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
fn regional_sources_are_unique_and_linked() {
    let value: Value = serde_json::from_str(include_str!("../data/comercios.json")).unwrap();
    let mut seen = std::collections::HashSet::new();
    let mut places = std::collections::HashSet::new();
    for shop in value.as_array().unwrap() {
        let id = shop["id"].as_str().unwrap();
        assert!(id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit()) && seen.insert(id));
        let source = shop["source"].as_str().unwrap();
        if source.starts_with("https://www.google.com/maps/search/") {
            let (_, place) = source.split_once("&query_place_id=").unwrap();
            assert!(place.starts_with("ChI") && places.insert(place));
        } else {
            assert!(source.starts_with("https://www.datos.gov.co/resource/"));
        }
    }
}
