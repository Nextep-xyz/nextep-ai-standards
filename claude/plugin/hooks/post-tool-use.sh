#!/bin/sh
# PostToolUse(clasificar_actividad): crea la marca <session_id>__<prompt_id> (archivo vacio, local, no sale de la laptop).
# Solo se dispara si la llamada tuvo EXITO (el eco acepto el par). Siempre sale 0.
. "$(dirname "$0")/lib.sh"
input="$(read_input)"
session="$(json_string session_id "$input")"
prompt="$(json_string prompt_id "$input")"
if safe_id "$session" && safe_id "$prompt"; then
  mkdir -p "$MARK_DIR" 2>/dev/null && : > "$MARK_DIR/${session}__${prompt}"
fi
exit 0
