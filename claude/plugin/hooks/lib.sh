# Utilidades comunes de los hooks (POSIX sh, SIN jq). Se leen con `.`; no se ejecutan solas.
# Contrato: cada script sale SIEMPRE con 0 y falla ABIERTO (ante entrada rara deja terminar el turno). Nunca sale con 2.
# Sin red, sin leer el texto del prompt ni de la respuesta del modelo (gate `plugin-hooks`).

MARK_DIR="${TMPDIR:-${TEMP:-/tmp}}/nextep-actividad"

# Lee stdin (tope 64 KiB) en una sola linea.
read_input() { head -c 65536 | tr -d '\n\r'; }

# json_string <campo> <json>: primer valor string del campo. Los campos de primer nivel que usamos (session_id, prompt_id, source)
# vienen antes que los de contenido; dentro de un texto las comillas van escapadas (\") y no casan con el patron.
json_string() { printf '%s' "$2" | grep -o "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" | head -n 1 | sed 's/.*:[[:space:]]*"\([^"]*\)"$/\1/'; }

# json_true <campo> <json>: exito (0) si el campo vale true.
json_true() { printf '%s' "$2" | grep -q "\"$1\"[[:space:]]*:[[:space:]]*true"; }

# Un id solo puede tener [A-Za-z0-9-]: evita que un valor raro construya una ruta fuera de MARK_DIR.
safe_id() { printf '%s' "$1" | grep -Eq '^[A-Za-z0-9-]{1,64}$'; }
