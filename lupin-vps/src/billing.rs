// A local test fixture only. No network, credentials, real issuer or fiscal status.
// Contract https://developers.factus.com.co/facturas/crear-y-validar
use super::*;

pub(super) async fn download(
    State(s): State<Store>,
    h: HeaderMap,
    Query(q): Query<Fields>,
) -> Result<Response> {
    let db = s.lock().unwrap();
    let u = web_user(&db, &h)?;
    pos::vendor(&db, &u, &u.shop)?;
    let id = field(&q, "ticket");
    let (raw, total) = db
        .query_row(
            "SELECT c.items,c.total FROM counter_sales c JOIN shops s ON s.id=c.shop
         WHERE c.id=? AND c.shop=? AND c.voided IS NULL
         AND s.category='Ensayo privado' AND s.id GLOB 'de0000000000000[0-3]'",
            params![id, u.shop],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)),
        )
        .optional()?
        .ok_or(Issue(
            404,
            "Solo para recibos vigentes de la tienda ficticia.",
        ))?;
    let items: Vec<pos::Item> =
        serde_json::from_str(&raw).map_err(|_| Issue(500, "Recibo ilegible."))?;
    check(
        items.iter().map(|i| i.qty * i.price).sum::<i64>() == total,
        "Total inconsistente.",
    )?;
    let lines: Vec<_> = items
        .iter()
        .enumerate()
        .map(|(n, item)| {
            json!({
                "code_reference":format!("DEMO-{}",n+1),"name":format!("Producto de ensayo {}",n+1),
                "quantity":item.qty.to_string(),"price":item.price.to_string(),
                "unit_measure_code":"94","standard_code":"999",
                "taxes":[{"code":"01","rate":"0.00","is_excluded":true}]
            })
        })
        .collect();
    let payload = json!({
        "document":"01","operation_type":"10","reference_code":format!("LAB-{}",&hash(id)[..20]),
        "observation":"ENSAYO LUPIN SIN VALOR FISCAL",
        "payment_details":[{"payment_form":"1","payment_method_code":"10","amount":total.to_string()}],
        "customer":{"identification_document_code":"13","identification":"222222222222",
          "legal_organization_code":"2","names":"Consumidor final","tribute_code":"ZZ"},
        "items":lines
    });
    Ok((
        [(
            "content-disposition",
            "attachment; filename=lupin-sandbox.json",
        )],
        Json(payload),
    )
        .into_response())
}
