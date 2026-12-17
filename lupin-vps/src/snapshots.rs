// Private Windows pilot only. SQLite handles WAL readers and atomic restore.
use super::*;
use rusqlite::{DatabaseName, OpenFlags};
use std::{
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
};

const BAD: Issue = Issue(409, "La copia no es válida. Se conserva la base actual.");
const WRITE: Issue = Issue(
    500,
    "No se pudo escribir una copia. Revisa espacio y permisos.",
);
const KEEP: usize = 14;

fn now(db: &Connection) -> Result<String> {
    Ok(db.query_row(
        "SELECT strftime('%Y%m%d-%H%M%S','now','localtime')",
        [],
        |r| r.get(0),
    )?)
}
fn check_db(db: &Connection) -> Result<()> {
    let ok: String = db
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(|_| BAD)?;
    let references: bool = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_foreign_key_check)",
            [],
            |r| r.get(0),
        )
        .map_err(|_| BAD)?;
    let lupin:bool=db.query_row("SELECT EXISTS(SELECT 1 FROM accounts WHERE id='root' AND role='admin') AND (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('orders','shops','products','sessions','accounts'))=5",[],|r|r.get(0)).map_err(|_|BAD)?;
    if ok != "ok" || references || !lupin {
        return Err(BAD);
    }
    Ok(())
}
fn digest(path: &Path) -> Result<String> {
    let mut file = fs::File::open(path).map_err(|_| BAD)?;
    let mut sha = Sha256::new();
    let mut buffer = [0u8; 32768];
    loop {
        let n = file.read(&mut buffer).map_err(|_| BAD)?;
        if n == 0 {
            break;
        }
        sha.update(&buffer[..n]);
    }
    Ok(format!("{:x}", sha.finalize()))
}
fn plain(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|v| v.is_file())
}
fn checksum(path: &Path) -> PathBuf {
    path.with_extension("sqlite.sha256")
}
pub(super) fn list(dir: &Path) -> Vec<String> {
    let mut names = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            let n = entry.file_name().to_string_lossy().into_owned();
            if n.len() < 95
                && n.starts_with("lupin-")
                && n.ends_with(".sqlite")
                && n.bytes()
                    .all(|x| x.is_ascii_alphanumeric() || x == b'-' || x == b'.')
                && plain(&p)
                && plain(&checksum(&p))
            {
                names.push(n);
            }
        }
    }
    names.sort_unstable_by(|a, b| b.cmp(a));
    names
}
fn verify(p: &Path) -> Result<()> {
    if !plain(p) || !plain(&checksum(p)) || fs::metadata(checksum(p)).map_err(|_| BAD)?.len() > 256
    {
        return Err(BAD);
    }
    let meta = fs::read_to_string(checksum(p)).map_err(|_| BAD)?;
    if meta.split_whitespace().next() != Some(digest(p)?.as_str()) {
        return Err(BAD);
    }
    let saved =
        Connection::open_with_flags(p, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|_| BAD)?;
    saved
        .execute_batch("PRAGMA trusted_schema=OFF;")
        .map_err(|_| BAD)?;
    check_db(&saved)?;
    let sessions: i64 = saved
        .query_row("SELECT COUNT(*) FROM sessions", [], |r| r.get(0))
        .map_err(|_| BAD)?;
    if sessions != 0 {
        return Err(BAD);
    }
    Ok(())
}
pub(super) fn save(db: &Connection, dir: &Path, kind: &str) -> Result<String> {
    fs::create_dir_all(dir).map_err(|_| WRITE)?;
    let name = format!("lupin-{}-{kind}-{}.sqlite", now(db)?, random(4));
    let path = dir.join(&name);
    let temp = path.with_extension("part");
    let result = (|| -> Result<()> {
        fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&temp)
            .map_err(|_| WRITE)?;
        db.backup(DatabaseName::Main, &temp, None)?;
        {
            let copy = Connection::open(&temp)?;
            copy.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; DELETE FROM sessions; VACUUM;")?;
            check_db(&copy)?;
        }
        let hash = digest(&temp)?;
        fs::rename(&temp, &path).map_err(|_| WRITE)?;
        fs::write(checksum(&path), format!("{hash}  {name}\n")).map_err(|_| WRITE)?;
        verify(&path)
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&temp);
        return Err(e);
    }
    Ok(name)
}
pub(super) fn daily(db: &Connection, dir: &Path) -> Result<()> {
    let day = now(db)?;
    let prefix = format!("lupin-{}-", &day[..8]);
    let marker = format!("-auto-{}-", env!("CARGO_PKG_VERSION"));
    if list(dir)
        .iter()
        .any(|n| n.starts_with(&prefix) && n.contains(&marker) && verify(&dir.join(n)).is_ok())
    {
        return Ok(());
    }
    let just_saved = save(db, dir, &format!("auto-{}", env!("CARGO_PKG_VERSION")))?;
    // Never prune manual, imported, or pre-recovery snapshots.
    let mut kept = 1;
    for n in list(dir)
        .into_iter()
        .filter(|n| n.contains("-auto-") && *n != just_saved)
    {
        let p = dir.join(&n);
        if verify(&p).is_err() {
            continue;
        }
        if kept < KEEP {
            kept += 1;
            continue;
        }
        if fs::remove_file(&p).is_ok() {
            let _ = fs::remove_file(checksum(&p));
        }
    }
    Ok(())
}

fn answer(prompt: &str) -> String {
    print!("{prompt} ");
    let _ = io::stdout().flush();
    let mut line = String::new();
    let _ = io::stdin().read_line(&mut line);
    line.trim().to_owned()
}
fn existing(path: &Path) -> Result<Connection> {
    if !plain(path) {
        return Err(Issue(
            409,
            "No se encontró una base local. Abre LUPIN primero.",
        ));
    }
    Ok(Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_WRITE,
    )?)
}

pub(super) fn maintain(root: &Path) -> Result<()> {
    // Hold the same exclusive listening socket as the desktop service throughout recovery.
    let _lock = std::net::TcpListener::bind(desktop::ADDR).map_err(|_| {
        Issue(
            409,
            "Cierra LUPIN antes de abrir mantenimiento. El puerto 3276 está ocupado.",
        )
    })?;
    let path = root.join("privado.sqlite");
    let dir = root.join("Copias");
    println!(
        "LUPIN Express  |  Mantenimiento del PC\nCopias en {}\n",
        dir.display()
    );
    match answer("[1] Crear copia    [2] Verificar    [3] Recuperar    [Enter] Salir").as_str() {
        "1" => {
            println!(
                "Copia verificada: {}",
                save(&existing(&path)?, &dir, "manual")?
            );
        }
        choice @ ("2" | "3") => {
            let names = list(&dir);
            if names.is_empty() {
                return Err(Issue(409, "No hay copias con su comprobante SHA-256."));
            }
            for (i, n) in names.iter().enumerate() {
                println!("  {}. {n}", i + 1)
            }
            let Some(index) = answer("Número de copia (Enter para cancelar)")
                .parse::<usize>()
                .ok()
                .and_then(|v| v.checked_sub(1))
            else {
                return Ok(());
            };
            let selected = dir.join(names.get(index).ok_or(BAD)?);
            verify(&selected)?;
            println!("Copia verificada. SQLite y SHA-256 correctos.");
            if choice == "2" {
                return Ok(());
            }
            println!("Se reemplazarán los datos de este equipo con {}. Los cambios posteriores quedarán solo en la copia previa.",selected.display());
            if answer("Escribe RESTAURAR para continuar") != "RESTAURAR" {
                println!("Cancelado.");
                return Ok(());
            }
            if path.exists() {
                let current = existing(&path)?;
                println!("Copia previa: {}", save(&current, &dir, "previa")?);
            } else if [
                "privado.sqlite-wal",
                "privado.sqlite-shm",
                "privado.sqlite-journal",
            ]
            .iter()
            .any(|f| root.join(f).exists())
            {
                return Err(Issue(409,"Quedan archivos de recuperación. Conserva la carpeta y revisa la base antes de continuar."));
            }
            verify(&selected)?;
            let mut dest = Connection::open(&path)?;
            dest.restore(
                DatabaseName::Main,
                &selected,
                None::<fn(rusqlite::backup::Progress)>,
            )?;
            check_db(&dest)?;
            println!("Recuperación completada. Vuelve a abrir LUPIN.");
        }
        _ => {}
    }
    Ok(())
}
