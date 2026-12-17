// One cash drawer per provider account. Historical v0.5 receipts stay outside shifts.
use super::*;
use panel::{e, hidden};
use register::cop;
use std::fmt::Write;

fn current(db: &Connection, u: &User) -> Result<Option<(String, i64)>> {
    Ok(db
        .query_row(
            "SELECT id,base FROM tills WHERE actor=? AND shop=? AND closed IS NULL",
            params![u.id, u.shop],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?)
}
fn create(db: &Connection, u: &User, base: i64) -> Result<String> {
    let id = random(12);
    db.execute(
        "INSERT INTO tills(id,shop,actor,base) VALUES(?,?,?,?)",
        params![id, u.shop, u.id, base],
    )?;
    Ok(id)
}
pub(super) fn attach(db: &Connection, u: &User, d: &Fields, sale: &str) -> Result<()> {
    let now = current(db, u)?;
    if d.contains_key("shift") {
        let visible = now.as_ref().map(|x| x.0.as_str()).unwrap_or("");
        check(
            visible == field(d, "shift"),
            "El turno cambió. Actualiza la caja antes de vender.",
        )?;
    }
    let id = match now {
        Some((id, _)) => id,
        None => create(db, u, 0)?,
    };
    db.execute(
        "INSERT INTO till_sales(sale,till) VALUES(?,?)",
        params![sale, id],
    )?;
    Ok(())
}
fn totals(db: &Connection, id: &str) -> Result<(i64, i64)> {
    Ok(db.query_row("SELECT COUNT(*),COALESCE(SUM(s.total),0) FROM till_sales t JOIN counter_sales s ON t.sale=s.id WHERE t.till=? AND s.voided IS NULL",[id],|r|Ok((r.get(0)?,r.get(1)?)))?)
}
pub(super) fn change(db: &Connection, u: &User, d: &Fields) -> Result<String> {
    pos::vendor(db, u, field(d, "shop"))?;
    let now = current(db, u)?;
    if field(d, "action") == "open_shift" {
        check(now.is_none(), "Ya hay un turno abierto.")?;
        return create(db, u, number(d, "base", 0, 1_000_000_000)?);
    }
    let (id, base) = now.ok_or(Issue(409, "No hay un turno abierto."))?;
    check(
        id == field(d, "shift"),
        "El turno cambió. Actualiza la caja.",
    )?;
    let (count, net) = totals(db, &id)?;
    let expected = base + net;
    check(
        number(d, "expected", 0, i64::MAX)? == expected
            && number(d, "count", 0, i64::MAX)? == count,
        "Los movimientos cambiaron. Repite el conteo de caja.",
    )?;
    let counted = number(d, "counted", 0, 999_999_999_999)?;
    db.execute(
        "UPDATE tills SET closed=unixepoch(),counted=?,expected=? WHERE id=? AND closed IS NULL",
        params![counted, expected, id],
    )?;
    Ok(id)
}
pub(super) fn can_void(db: &Connection, u: &User, sale: &str) -> Result<bool> {
    Ok(db.query_row("SELECT NOT EXISTS(SELECT 1 FROM till_sales l JOIN tills t ON t.id=l.till WHERE l.sale=? AND (t.closed IS NOT NULL OR t.actor<>?))",[sale,&u.id],|r|r.get(0))?)
}
pub(super) fn panel(db: &Connection, u: &User, form: &str) -> Result<(String, String)> {
    let mut out=String::from("<details class=guide id=turnos><summary>Turno y arqueo de caja</summary><p>Solo ventas de mostrador de tu cuenta. Los domicilios se gestionan aparte.</p>");
    let mut shift = String::new();
    if let Some((id, base)) = current(db, u)? {
        let (count, net) = totals(db, &id)?;
        let expected = base + net;
        write!(out,"<p>Base {} · Ventas ({count}) {} · Esperado {}</p><details><summary>Cerrar turno</summary><p>Al cerrar no podrás anular sus ventas. Cuenta el efectivo simulado antes de confirmar.</p><form method=post action=/panel>{form}{}{}{}{}<label>Efectivo contado COP<input required type=number name=counted min=0 max=999999999999 inputmode=numeric></label><button>Confirmar cierre</button></form></details>",cop(base),cop(net),cop(expected),hidden("action","close_shift"),hidden("shift",&id),hidden("count",&count.to_string()),hidden("expected",&expected.to_string())).unwrap();
        shift = id;
    } else {
        write!(out,"<p>Sin turno activo. La primera venta abre uno con base cero. Si tienes otra base, regístrala primero.</p><form method=post action=/panel>{form}{}<label>Base inicial COP<input required type=number name=base min=0 max=1000000000 inputmode=numeric></label><button>Abrir turno</button></form>",hidden("action","open_shift")).unwrap();
    }
    let mut st=db.prepare("SELECT datetime(closed,'unixepoch','-5 hours'),expected,counted FROM tills WHERE actor=? AND shop=? AND closed IS NOT NULL ORDER BY closed DESC,rowid DESC LIMIT 10")?;
    let mut rows = st.query(params![u.id, u.shop])?;
    while let Some(row) = rows.next()? {
        let expected: i64 = row.get(1)?;
        let counted: i64 = row.get(2)?;
        let diff = counted - expected;
        let desc = match diff.cmp(&0) {
            std::cmp::Ordering::Less => "Faltante",
            std::cmp::Ordering::Greater => "Sobrante",
            std::cmp::Ordering::Equal => "Cuadre exacto",
        };
        write!(out,"<div class=line><span>Cierre {} · Esperado {} · Contado {}</span><b>{desc} {}</b></div>",e(&row.get::<_,String>(0)?),cop(expected),cop(counted),cop(diff.abs())).unwrap();
    }
    out.push_str("</details>");
    Ok((out, shift))
}
