---
paths:
  - "src/lib/kcalProposalSync*"
  - "src/lib/{reviewCard,reviewDraft,review,progressBalance,progressReviews,progressFeelings,readerDays,planMargin}*"
  - "src/pages/progress/{ReviewCard,ReviewPage,useReviewedOn,Balance,Feelings,useKcalProposal,KcalProposalCard}*"
  - "src/pages/reader/shared/FeedbackCard*"
  - "src/pages/today/ReviewNotice*"
  - "supabase/migrations/*progress_reviews*.sql"
  - "supabase/tests/progress_reviews*"
---

# Revisión guiada «Cómo ha ido» (fase 99, issue 115)

- **Ruta** `/mas/progreso/como-ha-ido`, sin barra inferior. Solo la propia persona: la parte «Cómo ha ido» de la tarjeta no sale en la pantalla de otra y `?persona=` ajena redirige (también al admin).
- **Cálculos** en `progressBalance.ts` (puro); las pantallas solo pintan. Ventana: 28 días de comidas hasta ayer (`loadFoodRange` + comidas puntuales); los pesajes llegan hasta hoy. Los estados de comida salen de `readerDays.ts` y los recuentos de `readerView.ts`, los mismos que ve el nutricionista: no los reimplementes.
- **Reglas fijas** (umbrales exportados o al principio del fichero): patrones solo con ≥ 7 días apuntados; báscula con ≥ 12 pesajes y ≥ 14 días enteros; cada media «después de salirte» con ≥ 3 pesajes. No se afirma causalidad ni se habla de grasa ganada.
- **Toca** (`balanceDue`): sin revisión guardada en el ciclo (desde `next_review_on`, o 14 días antes; sin fecha o con una a más de 14 días, en los últimos 14 días).
- **Propuesta de kcal**: `useKcalProposal` y `KcalProposalReady` son los de la tarjeta de Progreso. El paso se decide al abrir, para que no desaparezca al responder.
- **Datos**: `progress_reviews`, RLS solo de la propia persona. «Terminar sin contestar» inserta una fila con nulos (sin pisar la de ese día) para que deje de resaltar; «contestada» = algún campo.
- Aviso `progress_review` (73 H): solo la app sabe la propuesta; `syncKcalProposal` la apunta en `progress_review_pending` (personal) y el cron avisa a las 11:00 del día siguiente, una vez, y abre esta pantalla.
- **Aviso en «Hoy»** (`today/ReviewNotice`): la propia persona, desde `next_review_on` y solo viendo hoy; abre el asistente de medidas (`/mas/progreso/revision`), no «Cómo ha ido». Se va al terminarlo (guarda la fecha siguiente).
- **Tarjeta «Revisión»** (issue 238): la única entrada de Progreso; el estado sale de `reviewCard.ts` (puro) y `ReviewCard` solo pinta. Ciclo = `balanceCycleStart` (el de `balanceDue`). Medidas hechas = báscula, perímetros o fotos en el ciclo (un peso suelto no cuenta). «Hecha» solo el día que se completa; «Falta una parte» dura todo el ciclo. Para otra persona: fecha (admin) y «Medidas» sin enlace; sin perfil, solo «Cómo ha ido».
- **Fotos y medidas** (issue 343): el vínculo es `progress_photos.measurement_id`; sin medidas de hoy la foto queda suelta y la pantalla lo dice. Si las medidas se apuntan después (volviendo atrás), `linkDayPhotos` las engancha. Sustituir una foto sin indicar medidas conserva su vínculo (`savePhoto`, issue 340); una sin vincular se vincula desde su detalle.
- **Borrador de las medidas** (`reviewDraft.ts`, `localStorage`, solo el mismo día): guarda paso, cifras, fotos hechas, la medida ya guardada y la de partida. Se borra al terminar («Ver cómo ha ido», «Ahora no» o «Terminar»).
- **Asistente sin nada apuntado** (issue 336): sin medida guardada ni fotos, el paso «Listo» no lleva fecha ni segunda parte: pregunta qué hacer con `next_review_on` (`emptyReviewChoice` en `review.ts`). Solo el botón secundario la mueve (hoy + 14); el principal no guarda nada.
