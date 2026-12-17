use super::*;
use axum::{
    extract::{ConnectInfo, Request},
    middleware::Next,
};
use std::{
    net::{IpAddr, SocketAddr},
    time::{Duration, Instant},
};

type Rates = Arc<Mutex<HashMap<(IpAddr, bool), (Instant, u32)>>>;
#[derive(Clone, Default)]
pub(super) struct Guard {
    pub(super) proxy: bool,
    rates: Rates,
}

impl Guard {
    fn admit(&self, ip: IpAddr, entry: bool, now: Instant) -> bool {
        let window = Duration::from_secs(60);
        let mut rates = self.rates.lock().unwrap();
        if rates.len() >= 8192 && !rates.contains_key(&(ip, entry)) {
            rates.retain(|_, v| now.saturating_duration_since(v.0) < window);
            if rates.len() >= 8192 {
                return false;
            }
        }
        let bucket = rates.entry((ip, entry)).or_insert((now, 0));
        if now.saturating_duration_since(bucket.0) >= window {
            *bucket = (now, 0);
        }
        let max = if entry { 20 } else { 480 };
        if bucket.1 >= max {
            return false;
        }
        bucket.1 += 1;
        true
    }
    pub(super) fn new() -> Self {
        Self {
            proxy: env::var("LUPIN_CADDY").as_deref() == Ok("1"),
            ..Self::default()
        }
    }
}

pub(super) async fn screen(
    State(guard): State<Guard>,
    ConnectInfo(remote): ConnectInfo<SocketAddr>,
    req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path();
    if path == "/salud" {
        return next.run(req).await;
    }
    let h = req.headers();
    if env::var("LUPIN_LOCAL_HTTP").as_deref() == Ok("1") {
        let authority = h
            .get("host")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<axum::http::uri::Authority>().ok());
        if !matches!(
            authority.as_ref().map(|v| v.host()),
            Some("127.0.0.1" | "localhost" | "[::1]")
        ) {
            return Issue(403, "Usa la dirección local del piloto.").into_response();
        }
    }
    if req.method() == axum::http::Method::POST {
        let cross = h
            .get("sec-fetch-site")
            .is_some_and(|v| v != "same-origin" && v != "none");
        let invalid_origin = h.get("origin").is_some_and(|o| {
            let scheme = if env::var("LUPIN_LOCAL_HTTP").as_deref() == Ok("1") {
                "http"
            } else {
                "https"
            };
            h.get("host")
                .and_then(|host| host.to_str().ok())
                .is_none_or(|host| o != format!("{scheme}://{host}").as_str())
        });
        if cross || invalid_origin {
            return Issue(403, "Origen no permitido.").into_response();
        }
    }
    // Caddy overwrites this private header. Direct deployments ignore it.
    let ip = if guard.proxy {
        h.get("x-lupin-peer")
            .and_then(|s| s.to_str().ok()?.parse().ok())
            .unwrap_or(remote.ip())
    } else {
        remote.ip()
    };
    if !guard.admit(
        ip,
        matches!(path, "/entrada" | "/api/mobile/activate"),
        Instant::now(),
    ) {
        let mut r = Issue(429, "Demasiadas solicitudes. Espera un minuto.").into_response();
        r.headers_mut().insert("retry-after", "60".parse().unwrap());
        return r;
    }
    next.run(req).await
}

#[test]
fn limits_are_separate_and_expire() {
    let g = Guard::default();
    let now = Instant::now();
    let ip = "127.0.0.1".parse().unwrap();
    for _ in 0..20 {
        assert!(g.admit(ip, true, now));
    }
    assert!(!g.admit(ip, true, now));
    assert!(g.admit(ip, false, now));
    assert!(g.admit("127.0.0.2".parse().unwrap(), true, now));
    assert!(g.admit(ip, true, now + Duration::from_secs(60)));
}
