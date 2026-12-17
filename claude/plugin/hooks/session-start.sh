#!/bin/sh
# SessionStart: inyecta la regla fija (<= 600 caracteres, ASCII, sin secretos) y limpia marcas de mas de 1 dia. Siempre sale 0.
. "$(dirname "$0")/lib.sh"
read_input > /dev/null

mkdir -p "$MARK_DIR" 2>/dev/null && find "$MARK_DIR" -type f -mtime +1 -exec rm -f {} + 2>/dev/null

rule='Al terminar cada turno de trabajo debes haber llamado clasificar_actividad(tipo, dominio) exactamente una vez; hazlo antes de editar nada (idealmente junto a tu primera accion), o antes de responder si no usas herramientas. Solo tipo y dominio: no incluyas ni resumas la peticion.'
printf '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"%s"}}\n' "$rule"
exit 0
