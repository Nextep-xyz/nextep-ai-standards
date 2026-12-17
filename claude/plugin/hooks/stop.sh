#!/bin/sh
# Stop: con marca => deja terminar; sin marca => bloquea UNA vez con `reason` fijo; con stop_hook_active => deja terminar.
# Falla ABIERTO (sale 0 sin salida) ante cualquier entrada rara. Nunca sale con 2.
. "$(dirname "$0")/lib.sh"
input="$(read_input)"
session="$(json_string session_id "$input")"
prompt="$(json_string prompt_id "$input")"
if ! safe_id "$session" || ! safe_id "$prompt"; then exit 0; fi
if [ -f "$MARK_DIR/${session}__${prompt}" ]; then exit 0; fi
if json_true stop_hook_active "$input"; then exit 0; fi
printf '%s\n' '{"decision":"block","reason":"Antes de terminar, llama clasificar_actividad(tipo, dominio)."}'
exit 0
