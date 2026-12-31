#!/usr/bin/env bash
# Llena de datos de ejemplo la botica que YA existe en este servidor. No borra nada.
#
#   bash db/ejemplo/cargar.sh                        busca sola la base de BoticaPro en Docker
#   bash db/ejemplo/cargar.sh otro@correo.pe         si el usuario de ejemplo no es demo@boticapro.pe
#   DATABASE_URL_ADMIN=postgres://postgres:…@host/base bash db/ejemplo/cargar.sh     sin Docker
#
# 1. Guarda una copia de la base.  2. Aplica las migraciones 0010 en adelante.  3. Carga los datos.
# Los pasos 2 y 3 van juntos: entran completos o no entra nada. Se puede repetir: no duplica.
set -euo pipefail
cd "$(dirname "$0")/.."
CORREO="${1:-demo@boticapro.pe}"
alto() { echo; echo "ALTO: $1"; exit 1; }
[[ "$CORREO" =~ ^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$ ]] || alto "ese correo no parece un correo."

ES_BOTICAPRO="SELECT to_regclass('app.usuario') IS NOT NULL AND to_regclass('consola.cuenta') IS NOT NULL"
if [ -n "${DATABASE_URL_ADMIN:-}" ]; then
  command -v psql >/dev/null && command -v pg_dump >/dev/null || alto "faltan psql y pg_dump en este servidor."
  correr() { local programa="$1"; shift; "$programa" -d "$DATABASE_URL_ADMIN" "$@"; }
  [ "$(correr psql -XAtc "$ES_BOTICAPRO" </dev/null)" = t ] || alto "esa base no es la de BoticaPro, o le faltan sus migraciones."
  echo "Base: la de DATABASE_URL_ADMIN"
else
  docker info >/dev/null 2>&1 || alto "Docker está apagado o este usuario no puede usarlo."
  ENCONTRADAS=()
  for c in $(docker ps --format '{{.Names}}'); do
    docker exec "$c" sh -c 'command -v psql' >/dev/null 2>&1 || continue
    u=$(docker exec "$c" sh -c 'echo "${POSTGRES_USER:-postgres}"')
    for b in $(docker exec "$c" psql -XAt -U "$u" -d postgres -c "SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate" 2>/dev/null </dev/null || true); do
      if [ "$(docker exec "$c" psql -XAt -U "$u" -d "$b" -c "$ES_BOTICAPRO" 2>/dev/null </dev/null || true)" = t ]; then ENCONTRADAS+=("$c $u $b"); fi
    done
  done
  [ "${#ENCONTRADAS[@]}" -gt 0 ] || alto "no encontré la base de BoticaPro en ningún contenedor encendido. Si no está en Docker, usa DATABASE_URL_ADMIN."
  # Con varias (una de prueba, por ejemplo) no se adivina: la persona dice cuál.
  if [ "${#ENCONTRADAS[@]}" -gt 1 ] && [ -z "${CONTENEDOR:-}" ]; then
    printf '  %s\n' "${ENCONTRADAS[@]}"; alto "hay más de una base de BoticaPro. Repite poniendo CONTENEDOR=<nombre> y BASE=<base> delante."
  fi
  ELEGIDA=
  for e in "${ENCONTRADAS[@]}"; do
    read -r c u b <<<"$e"
    if [ "${CONTENEDOR:-$c}" = "$c" ] && [ "${BASE:-$b}" = "$b" ]; then [ -z "$ELEGIDA" ] || alto "ese contenedor tiene varias bases: agrega BASE=<base>."; ELEGIDA="$e"; fi
  done
  [ -n "$ELEGIDA" ] || alto "no encontré ese contenedor o esa base."
  read -r C U B <<<"$ELEGIDA"
  correr() { local programa="$1"; shift; docker exec -i "$C" "$programa" -U "$U" -d "$B" "$@"; }
  echo "Base: «$B» en el contenedor «$C»"
fi

echo "1/2 Guardando una copia de la base…"
COPIA="${COPIAS:-$HOME}/boticapro-antes-del-ejemplo-$(date +%Y%m%d-%H%M%S).dump"
(umask 077; correr pg_dump -Fc </dev/null >"$COPIA") || { rm -f "$COPIA"; alto "no se pudo guardar la copia. No se cambió nada."; }
[ -s "$COPIA" ] || alto "la copia salió vacía. No se cambió nada."
echo "    $COPIA"

echo "2/2 Aplicando migraciones y cargando los datos. Tarda menos de un minuto…"
{
  for m in migraciones/*.sql; do
    n=$(basename "$m"); n=${n%%_*}
    # De la 0001 a la 0009 ya están en la base. Las siguientes están escritas para poder repetirse.
    if [[ "$n" =~ ^[0-9]{4}$ ]] && [ "$((10#$n))" -ge 10 ]; then cat "$m"; echo; fi
  done
  cat ejemplo/datos.sql
} | correr psql -Xq -1 -v ON_ERROR_STOP=1 -v correo="$CORREO" -f - || alto "algo falló y la base quedó como estaba. Manda una captura de lo de arriba."

echo
echo "LISTO. Entra con $CORREO, o con los usuarios nuevos de la lista."
echo "Para volver atrás, la copia está en $COPIA"
