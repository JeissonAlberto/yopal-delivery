FROM rust:1-bookworm AS builder
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY data/comercios.json ./data/comercios.json
ENV CARGO_BUILD_JOBS=2
RUN cargo build --locked --release
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates sqlite3 \
    && rm -rf /var/lib/apt/lists/* && mkdir -p /var/lib/lupin /srv/data \
    && chown 10001:10001 /var/lib/lupin
COPY --from=builder /src/target/release/lupin /usr/local/bin/lupin
WORKDIR /srv
COPY data/comercios.json /srv/data/comercios.json
USER 10001:10001
EXPOSE 8080
CMD ["/usr/local/bin/lupin"]
