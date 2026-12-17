# Informe: fase 35b parte C (todo lo «a ojo» al confirmar)

Migración `20261212140000_meal_by_eye.sql` (`confirm_meal_core` y `restore_finished` con «Se acabó» por envase), `byEyeRows`/`adjustMacros`/`detail.byEye` (Codex, revisado), `ByEyeList` y `ConfirmMealForm`, y básicos con calorías en «+ Añadir» y «Otra cosa» (C6).
Validación: typecheck, lint, 3861 tests (97 % cobertura), build, pgTAP completo (1153) y E2E `consumption` en verde.
Desviaciones: las filas de lo que ya es un campo de la persona («Lo que comió») son de solo lectura para no contar dos veces; se actualizó el test antiguo de `invalid_presence` en `meal_edit.test.sql`.
