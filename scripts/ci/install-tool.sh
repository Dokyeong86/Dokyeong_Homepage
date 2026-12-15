#!/usr/bin/env bash
# `bash scripts/ci/install-tool.sh <gitleaks|cargo-deny|actionlint> [bin-dir]` — downloads a pinned
# release binary, verifies its SHA-256 and installs it into bin-dir (default ~/.local/bin, which is
# on PATH on GitHub-hosted runners). CI-product independent (ADR-0014 §5); versions and checksums
# live only here (HP-036 constraints §2 A-7, §7).
#
#   gitleaks   8.30.1  sha256 from the release checksums file, re-computed 2026-12-13
#   cargo-deny 0.22.3  sha256 from the release .sha256 asset, re-computed 2026-12-13
#   actionlint 1.7.12  (2026-03-31) sha256 from actionlint_1.7.12_checksums.txt, re-computed 2026-12-15
set -euo pipefail

tool="${1:?usage: install-tool.sh <gitleaks|cargo-deny|actionlint> [bin-dir]}"
bin="${2:-$HOME/.local/bin}"
case "$tool" in
  gitleaks)
    version=8.30.1
    url="https://github.com/gitleaks/gitleaks/releases/download/v${version}/gitleaks_${version}_linux_x64.tar.gz"
    sha=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
    member=gitleaks
    ;;
  cargo-deny)
    version=0.22.3
    url="https://github.com/EmbarkStudios/cargo-deny/releases/download/${version}/cargo-deny-${version}-x86_64-unknown-linux-musl.tar.gz"
    sha=f035cdae94653ba549241b4ef9e442b35649e9f7f5c1ee462381571763a9ff8c
    member="cargo-deny-${version}-x86_64-unknown-linux-musl/cargo-deny"
    ;;
  actionlint)
    version=1.7.12
    url="https://github.com/rhysd/actionlint/releases/download/v${version}/actionlint_${version}_linux_amd64.tar.gz"
    sha=8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
    member=actionlint
    ;;
  *)
    echo "install-tool: unknown tool '$tool'" >&2
    exit 2
    ;;
esac

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
curl -sSfL --proto '=https' -o "$work/archive.tar.gz" "$url"
echo "${sha}  $work/archive.tar.gz" | sha256sum -c - >/dev/null
tar -xzf "$work/archive.tar.gz" -C "$work" "$member"
mkdir -p "$bin"
install -m 0755 "$work/$member" "$bin/$(basename "$member")"
echo "[install-tool] $tool $version → $bin/$(basename "$member") (sha256 verified)"
