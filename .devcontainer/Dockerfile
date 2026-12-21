# syntax=docker/dockerfile:1
#
# Dev Container image for Dokyeong Homepage (HP-020, D-021: PC = dev environment).
# Reproduces the repo pins: Node (.node-version), pnpm (package.json packageManager via corepack),
# Rust (rust-toolchain.toml). The build fails if any pin in the repo drifts from the ARGs below,
# so bump both together. Guide: docs/dev/PC-SETUP.md.
#
# Base: official node image, Debian 13 (trixie) slim. Pinned by multi-arch index digest
# (linux/amd64 + linux/arm64), read from registry-1.docker.io on 2026-12-13.
FROM node:22.23.5-trixie-slim@sha256:f0960f8dc047f358e3fb428f36ccba21732194fa5f0cac849f401e63e62fb9e6

ARG PNPM_VERSION=10.34.10
# sha512 of the registry tarball (npm dist.integrity, hex) — same suffix as package.json packageManager.
ARG PNPM_SHA512=d3f54fd81d194586d220d5aeb3989e627aa3cd0ad8a26162bae2a4a6e0a4178d5e99056d8d33f63034b0633da942c7f59f843baba3716a9837a826c9aaa01e4a
ARG RUST_TOOLCHAIN=1.100.1
# rustup-init 1.29.3, sha256 from static.rust-lang.org/rustup/archive/1.29.3/<triple>/rustup-init.sha256
# (re-computed from the downloaded binaries on 2026-12-13).
ARG RUSTUP_VERSION=1.29.3
ARG RUSTUP_SHA256_AMD64=b1c8cb14e30889e7e2999e6b69e62d9e9b9ffc0f4df8180564d306d9680e6c55
ARG RUSTUP_SHA256_ARM64=9f608c142e0e38a78957d0661ba1dfaf0b6fb37184cfaa4b9a0aa57af6184282

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

# System packages (Debian-signed apt repo only; no third-party apt keys).
# - build-essential/pkg-config: linker for Rust, native npm builds if ever allowed
# - chromium: Playwright e2e browser on both amd64 and arm64 (Google Chrome has no linux/arm64
#   build). Used through PLAYWRIGHT_CHROME_PATH (apps/web/playwright.config.ts).
# - fonts-noto-cjk: Korean glyphs in headless screenshots/traces
# - openssh-client/gnupg: git over SSH to gitlab.com, optional commit signing
# Package versions follow the trixie archive at build time (not version-pinned).
RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    bash \
    build-essential \
    ca-certificates \
    chromium \
    curl \
    fonts-noto-cjk \
    git \
    gnupg \
    less \
    openssh-client \
    pkg-config \
    procps \
    python3 \
  && rm -rf /var/lib/apt/lists/*

# pnpm via corepack (shims go next to the node binary in /usr/local/bin, so this needs root).
# COREPACK_HOME is shared and owned by the non-root user so `corepack install` works later.
ENV COREPACK_HOME=/usr/local/share/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable \
  && corepack install --global "pnpm@${PNPM_VERSION}+sha512.${PNPM_SHA512}" \
  && chown -R node:node "${COREPACK_HOME}"

# gitleaks (pre-push secret scan, ADR-0005 §3 / scripts/check-local.sh; same version as the
# `secrets-scan` CI job). SHA-256 from the release checksums file, re-computed 2026-12-13.
ARG GITLEAKS_VERSION=8.30.1
ARG GITLEAKS_SHA256_AMD64=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
ARG GITLEAKS_SHA256_ARM64=e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080
RUN case "$(dpkg --print-architecture)" in \
      amd64) arch=x64; sha="${GITLEAKS_SHA256_AMD64}" ;; \
      arm64) arch=arm64; sha="${GITLEAKS_SHA256_ARM64}" ;; \
      *) echo "unsupported architecture: $(dpkg --print-architecture)" >&2; exit 1 ;; \
    esac \
  && curl --proto '=https' --tlsv1.2 -sSfL -o /tmp/gitleaks.tar.gz \
    "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_${arch}.tar.gz" \
  && echo "${sha}  /tmp/gitleaks.tar.gz" | sha256sum -c - \
  && tar -xzf /tmp/gitleaks.tar.gz -C /usr/local/bin gitleaks \
  && rm /tmp/gitleaks.tar.gz \
  && gitleaks version

# Non-root user: the image's built-in `node` (uid 1000; VS Code remaps it to the host uid).
USER node
ENV RUSTUP_HOME=/home/node/.rustup \
    CARGO_HOME=/home/node/.cargo \
    PATH=/home/node/.cargo/bin:${PATH}

# Rust via rustup-init (checksum verified). rust-src is for rust-analyzer only.
RUN case "$(dpkg --print-architecture)" in \
      amd64) triple=x86_64-unknown-linux-gnu; sha="${RUSTUP_SHA256_AMD64}" ;; \
      arm64) triple=aarch64-unknown-linux-gnu; sha="${RUSTUP_SHA256_ARM64}" ;; \
      *) echo "unsupported architecture: $(dpkg --print-architecture)" >&2; exit 1 ;; \
    esac \
  && curl --proto '=https' --tlsv1.2 -sSfL -o /tmp/rustup-init \
    "https://static.rust-lang.org/rustup/archive/${RUSTUP_VERSION}/${triple}/rustup-init" \
  && echo "${sha}  /tmp/rustup-init" | sha256sum -c - \
  && chmod +x /tmp/rustup-init \
  && /tmp/rustup-init -y --no-modify-path --profile minimal \
    --default-toolchain "${RUST_TOOLCHAIN}" --component rustfmt,clippy,rust-src \
  && rm /tmp/rustup-init \
  && rustc --version && cargo --version

# Pin drift guard: the context is filtered by Dockerfile.dockerignore to these three files.
COPY --chown=node:node .node-version rust-toolchain.toml package.json /tmp/pins/
RUN set -e; \
    want_node="v$(tr -d '[:space:]' < /tmp/pins/.node-version)"; \
    [ "$(node --version)" = "${want_node}" ] || { echo "node $(node --version) != ${want_node} (.node-version)" >&2; exit 1; }; \
    want_pm="$(node -p 'require("/tmp/pins/package.json").packageManager')"; \
    [ "${want_pm}" = "pnpm@${PNPM_VERSION}+sha512.${PNPM_SHA512}" ] || { echo "PNPM_VERSION/PNPM_SHA512 != ${want_pm} (package.json)" >&2; exit 1; }; \
    want_rust="$(sed -n 's/^channel = "\(.*\)"/\1/p' /tmp/pins/rust-toolchain.toml)"; \
    [ "${want_rust}" = "${RUST_TOOLCHAIN}" ] || { echo "RUST_TOOLCHAIN ${RUST_TOOLCHAIN} != ${want_rust} (rust-toolchain.toml)" >&2; exit 1; }; \
    [ "$(pnpm --version)" = "${PNPM_VERSION}" ]; \
    rm -rf /tmp/pins

ENV PLAYWRIGHT_CHROME_PATH=/usr/bin/chromium \
    NEXT_TELEMETRY_DISABLED=1
