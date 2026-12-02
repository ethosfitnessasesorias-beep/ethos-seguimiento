# Rutinas de entrenamiento — esquema y contrato

Estado: **en desarrollo, oculto tras el modo pruebas** (`rutinas` en `src/lib/features.ts`).
SQL: bloque **v36** de `supabase/schema.sql`. Todo es aditivo.

## 1. Modelo de datos

```
exercises                      catálogo: nombre canónico ES + alias + GIF
routines                       la rutina pautada (client_id nulo = plantilla)
 └─ routine_days               "Día A · Empuje"
     └─ routine_items          un ejercicio dentro del día
         └─ routine_sets       la serie (entidad rica)
workout_logs                   una sesión real del cliente (cuelga de la agenda)
 └─ set_logs                   cada serie registrada
```

### La serie (`routine_sets`)

| Campo | Para qué |
|---|---|
| `kind` | `normal` · `approach` (aproximación/calentamiento) · `amrap` · `time` · `iso` |
| `counts_for_progress` | `false` en aproximación: no entra en PR, volumen ni e1RM |
| `reps`, `reps_min`, `reps_max` | repeticiones fijas o en rango; vacías en AMRAP |
| `target_weight`, `rir`, `rpe`, `tempo`, `rest_s` | objetivo de la serie |
| `duration_s` | trabajo por tiempo e isométricos |
| `detail` (jsonb) | sub-estructura propia de la técnica (abajo) |

`detail` según la técnica:

```jsonc
{ "drops": [ { "reps": 8, "target_weight": 22 }, { "reps": 8, "target_weight": 15 } ] }   // drop set
{ "myoreps": { "mini_sets": 4, "reps_per_mini": 4, "pause_s": 15 } }                      // myo-reps
{ "rest_pause": { "pauses": 2, "pause_s": 15 } }                                          // rest-pause
{ "cluster": { "blocks": 4, "reps_per_block": 3, "pause_s": 20 } }                        // cluster
```

### Técnicas (`routine_items.technique`)

`normal` · `superserie` · `biserie` · `triserie` · `circuito` · `dropset` · `rest_pause` ·
`myoreps` · `cluster` · `parciales` · `fallo` · `tempo` · `amrap` · `tiempo` · `isometrico`

Los ejercicios encadenados (superserie, biserie, triserie, circuito) comparten `group_id`
y se ordenan con `group_position`.

### Registro (`set_logs`)

Guarda `exercise_id` además de `set_id`: así "última vez", los PR y las gráficas
sobreviven aunque la rutina se cambie o se archive. `detail` guarda los drops y
mini-series que el cliente hizo de verdad.

## 2. Contrato Claude → app · `ethos-rutina/v1`

El documento de una rutina lleva la versión legible y, **al final, un bloque JSON**.
La app solo lee ese bloque. Plantilla completa: [`contrato-rutina-v1.json`](contrato-rutina-v1.json).
Lector y validación: `src/lib/routineContract.ts`.

| Nivel | Campo | Obligatorio | Notas |
|---|---|---|---|
| rutina | `contrato` | sí | siempre `"ethos-rutina/v1"` |
| rutina | `nombre_rutina` | sí | |
| rutina | `cliente`, `semanas`, `inicio` (AAAA-MM-DD), `notas` | no | |
| rutina | `dias[]` | sí | al menos uno |
| día | `nombre` | sí | |
| día | `dia_semana`, `notas` | no | `lunes`…`domingo` |
| día | `ejercicios[]` | sí | |
| ejercicio | `nombre` | sí | como lo escribas: la app lo reconoce (apartado 3) |
| ejercicio | `series[]` | sí | |
| ejercicio | `grupo_muscular`, `orden`, `tecnica`, `notas` | no | `tecnica` por defecto `normal` |
| ejercicio | `grupo_superserie` | si es superserie/biserie/triserie/circuito | misma letra en los encadenados |
| ejercicio | `ejercicio_id` | no | id del catálogo: si viene, no hace falta reconocer el nombre |
| serie | `tipo` | no | `normal` · `aproximacion` · `amrap` · `tiempo` · `iso` |
| serie | `reps` o `reps_min`+`reps_max` | en normal y aproximación | |
| serie | `duracion` (segundos) | en `tiempo` e `iso` | |
| serie | `peso_objetivo`, `rir`, `rpe`, `tempo`, `descanso` (s), `notas` | no | |
| serie | `drops[]`, `myoreps{}`, `rest_pause{}`, `cluster{}` | según técnica | `cluster: { "bloques": 4, "reps_por_bloque": 3, "pausa": 20 }` |

Reglas: los errores **impiden** importar y dicen dónde están
(`Día 1 (Día A · Empuje) · Press banca · serie 2: …`); los avisos no bloquean.
Si el formato cambia se publica `v2` y la app sigue leyendo `v1`.

## 3. Reconocimiento de nombres

`src/lib/exerciseMatch.ts`. El nombre pautado casi nunca coincide letra a letra con el
del catálogo, así que no se comparan cadenas:

1. **Normaliza**: minúsculas, sin acentos ni puntuación.
2. **Traduce a tokens** con un diccionario de sinónimos, erratas e inglés
   (`pres`→press, `mancus`→mancuerna, `squat`→sentadilla…) y descarta el relleno (`de`, `con`).
3. **Pondera**: movimiento ×3, material ×2, variante ×1,5.
4. **Regla dura**: dos movimientos distintos nunca coinciden (un press no es un remo).
5. **Tres niveles**: `seguro` (se asigna solo) · `sugerencia` (eliges entre los mejores) ·
   `ninguno` (placeholder y asignación a mano).
6. **Aprende**: cada elección manual se guarda como alias en `exercises.aliases`;
   la siguiente vez es coincidencia exacta.

Si dos candidatos empatan (p. ej. "press banca plano" sin decir barra o mancuernas)
no decide solo: pregunta. Asignar el GIF equivocado es peor que preguntar una vez.
