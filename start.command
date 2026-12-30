#!/bin/sh
set -eu
umask 077
export UWORK_CALLER="$PWD"
entry="$0"
if [ -L "$entry" ]; then entry="$(readlink "$entry")"; fi
cd "$(dirname "$entry")"
if [ "$#" -gt 0 ] && [ "${UWORK_MODE-local}" != local ]; then
  echo 'Bootstrap is only available in local mode.' >&2
  exit 1
fi
case "${UWORK_MODE-local}" in
  site)
    command -v bun >/dev/null || { echo "站点服务需要预先安装 Bun"; exit 1; }
    exec bun local.ts ;;
  local)
    if [ -n "${INBOX_TOKEN+x}${INBOX_BIND+x}${INBOX_STORE+x}${UWORK_SITE_FILE+x}${UWORK_EXECUTION_FILE+x}${CONSOLE_AUTO_RELEASE+x}" ]; then
      echo "存在站点配置，拒绝启动免登录工作台。请检查 UWORK_MODE"; exit 1
    fi ;;
  *) echo "UWORK_MODE 仅支持 local 或 site"; exit 1 ;;
esac
export PORT="${PORT:-18175}"
export UWORK_DATA="${UWORK_DATA:-$HOME/.uwork4}"
case "$PORT" in ''|*[!0-9]*|0*) echo "请指定 1 到 65535 的端口"; exit 1;; esac
[ "$PORT" -le 65535 ] || exit 1
case "$UWORK_DATA" in /*) ;; *) echo "UWORK_DATA 需要绝对路径"; exit 1;; esac
url="http://127.0.0.1:$PORT"
show_url(){
  echo "uwork4  $url  ·  $UWORK_DATA"
  if [ "$(uname -s)" = Darwin ] && [ -z "${UWORK_NO_OPEN:-}" ]; then open "$url" || true; fi
}
if [ "$#" -eq 0 ]; then
mkdir -p "$UWORK_DATA"
engine="${DOCKER_HOST:-}"
if [ -z "$engine" ] && command -v docker >/dev/null; then
  engine="$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null || true)"
fi
if [ "${engine#unix://}" != "$engine" ] && docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  export UWORK_UID="$(id -u)" UWORK_GID="$(id -g)"
  docker compose --project-directory "$PWD" -f src/bootstrap/compose.local.yaml up -d --force-recreate --wait --wait-timeout 90
  show_url
  exit
fi
if curl --noproxy '*' -fsS --max-time 2 "$url/health" 2>/dev/null | grep -qx 'uwork4-ready'; then
  show_url
  exit
fi
fi
runtime="$(command -v bun || true)"
if [ -z "$runtime" ]; then
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) arch=darwin-aarch64; checksum='4MIFXHmctH2EhAxLXm2/qxNtv17dFtLJylvaOCsrgq6KSqHTs6eW5YSrJjRbJxYUJaR901fsN8JfZOa+CsWpWQ==' ;;
    Darwin-x86_64) arch=darwin-x64; checksum='qkLPMGHZM9NI6CeHTWwVezzmlo6cC4Ta7yUAjYIWXS366qQcOlcp75t2uZyiuVRBMPS0h9qE0tCcvCHGaFqjJg==' ;;
    Linux-x86_64) arch=linux-x64; checksum='IWX9BELoGHAUtMonkeSaNaZwXzRk+oDw6Mk+HBFXd3KHYIBNBsIGRupMZPcgNoDbJpLu6gAJjIoIVPZtt1aJ1g==' ;;
    Linux-aarch64) arch=linux-aarch64; checksum='4BXmsSKnjOrlGWqZV4x/oWa7AVoR+B6lCXddMzOAXBIm3t50eslg9wb66gmtW1AamEQ1l1CDvmmruysEhqOWMg==' ;;
    *) echo '请先安装 Bun 1.4.5 或启动 Docker Compose'; exit 1 ;;
  esac
  cache="${XDG_CACHE_HOME:-$HOME/.cache}/uwork4/bun-1.4.5-$arch"
  runtime="$cache/bun"
  if [ ! -x "$runtime" ]; then
    echo '正在为 uwork4 准备 Bun 1.4.5 …' >&2
    mkdir -p "$cache"
    work="$(mktemp -d "$cache/download.XXXXXXXX")"
    trap 'rm -f "$work/runtime.tgz" "$work/bun"; rmdir "$work"' EXIT
    curl -fsSL --proto '=https' --retry 2 -o "$work/runtime.tgz" "https://registry.npmjs.org/@oven/bun-$arch/-/bun-$arch-1.4.5.tgz"
    actual="$(openssl dgst -sha512 -binary "$work/runtime.tgz" | openssl base64 -A)"
    [ "$actual" = "$checksum" ] || { echo 'Bun 校验失败，已停止安装'; exit 1; }
    tar -xzOf "$work/runtime.tgz" package/bin/bun > "$work/bun"
    chmod 700 "$work/bun"
    mv "$work/bun" "$runtime"
    rm -f "$work/runtime.tgz"
    rmdir "$work"
    trap - EXIT
  fi
fi
unset UWORK_CONTAINER
if [ "$#" -gt 0 ]; then
  if [ "$1" = dispatch ]; then
    shift
    exec "$runtime" --no-env-file dispatch.ts "$@"
  fi
  if [ "$1" = start ] && [ "$#" -eq 1 ]; then
    exec "$runtime" --no-env-file local.ts
  fi
  exec "$runtime" --no-env-file src/bootstrap/cli.ts "$@"
fi
"$runtime" local.ts &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' INT TERM HUP EXIT
for n in 1 2 3 4 5 6 7 8 9 10; do
  kill -0 "$pid" 2>/dev/null || exit 1
  if curl --noproxy '*' -fsS --max-time 2 "$url/health" 2>/dev/null | grep -qx 'uwork4-ready'; then
    show_url
    wait "$pid"
    exit
  fi
  sleep 1
done
echo '启动超时，请检查端口或数据目录'
exit 1
