# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

PWA instalable en Android, solo con conexión. Debe poder envolverse más adelante con Capacitor (fase de Health Connect) sin reescribir la interfaz.

## Users

- **Usuario 1 (administrador del hogar).** Sigue una dieta de pérdida de grasa pautada por su nutricionista, con sesiones cada dos semanas. Cocina y hace la compra para dos personas. Usa la app para importar la dieta, ver cada comida qué toca y cuánto, planificar la semana, mantener el stock y hacer la compra.
- **Su pareja (miembro).** Come lo mismo con otro objetivo y otros hábitos. Hace lo mismo que usuario 1 sobre su propio perfil y medidas y sobre los datos de la casa (stock, compra, plan), y gestiona sus notificaciones. Solo los ajustes globales de la casa son del usuario 1.
- **El nutricionista (invitado, solo lectura).** Mira en su tablet, en horizontal, cómo va quien le ha invitado: qué ha cambiado desde la última visita, qué se salió del plan, la evolución, las fotos y la dieta. No ve nada más de la casa ni puede cambiar nada.
- Fuera del alcance: otros hogares, otros pacientes del nutricionista e iOS.

## Product Purpose

Eliminar el trabajo manual después de cada sesión con el nutricionista y evitar comprar de más o de menos. La app convierte una dieta que dice *qué* comer en *cuántos gramos* para cada persona, y cruza el plan con el stock real de casa.

Éxito: después de cada sesión, la lista de la compra de los dos está lista en menos de 15 minutos. Durante la quincena no se tira comida (como mucho 1 producto) y no falta ningún ingrediente de la dieta.

## Positioning

Parte de una dieta pautada por un profesional, no de recetas propias ni de un registro libre de comidas. Calcula los gramos de la proteína y el hidrato principales para cada persona según su composición corporal. Además aplica la regla del batido de whey que usuario 1 hace hoy a mano, y descuenta del stock real con envases abiertos, platos preparados y tandas. Ninguna app del mercado combina estas cosas.

## Operating Context

- **Ritual quincenal:** el domingo o el lunes llega la dieta en PDF. Usuario 1 la pasa por Gemini o ChatGPT con la plantilla y el prompt de la app, importa el JSON, revisa los platos e introduce las medidas nuevas (Tanita para él, báscula RENPHO para su pareja).
- **Compra del lunes por la tarde:** frutería de barrio, carnicería y Mercadona, más una tienda «Otra / online» para la whey. Mercadona envía un ticket digital en PDF; en frutería y carnicería se marca «comprado» a mano.
- **Cada comida:** horarios por perfil (desayuno 8:00, media mañana 11:00, almuerzo 14:30, merienda 18:00 y cena 21:30). Se cocina en casa, a menudo por tandas, y la comida se pesa de forma aproximada.
- **Avisos:** descongelar la víspera a las 21:00 y «antes de cocinar» 30 min antes de la comida.
- **Ubicaciones del stock:** despensa, nevera y congelador.

## Capabilities and Constraints

- Hogar con dos cuentas (administrador y miembro), con RLS por hogar en Supabase. Los dos editan sus datos y los de la casa; solo el administrador cambia los ajustes globales.
- Importación de la dieta desde JSON con validación y pantalla de revisión. Las dietas tienen fechas de vigencia y la dieta anterior cubre el almuerzo del lunes.
- Objetivo diario por persona: Katch-McArdle, factor de actividad y ajuste por objetivo. Reparto de macros, reparto entre comidas y escalado solo de la proteína y el hidrato principales.
- Comodín del batido de whey: dosis fija, máximo 1 al día, solo para quien lo tenga activado.
- Biblioteca de platos con ingredientes principales, periféricos y básicos de despensa. Los platos aptos se cocinan por tandas.
- Stock por envase (cerrado o abierto, cantidad restante, ubicación), con movimientos inmutables y traslados entre ubicaciones.
- Lista de la compra = plan − stock, agrupada por tienda.
- Lector del ticket de Mercadona en el navegador, con un diccionario de equivalencias que aprende.
- Confirmación del consumo tras cada comida, en 2 toques como máximo.
- Notificaciones Web Push con preferencias por usuario.
- Coste 0 €: planes gratuitos de Supabase y Vercel.
- Fuera del alcance: registro libre de comidas, precios, recetas con pasos, control de caducidades y planificación de la comida libre del sábado.
- Las cantidades son orientativas; la pauta del nutricionista prevalece.
- Nombre definitivo: **Táper** (19-12-2026, mejora 57). Deja de usarse el nombre de trabajo «Gestión Dieta y Stock» / «Dieta y Stock». Wordmark en Figtree Bold 700 con tracking −0,02 em; símbolo «Vapor sobre táper» (un táper con la tapa entreabierta y tres curvas de vapor), fuente de verdad `assets/brand/taper-icono.svg`.
- Referencia completa: `docs/producto.md` (producto y decisiones); el backlog vive en GitHub Issues.

## Brand Commitments

- **Voz:** tuteo cercano y breve, como una nota en la nevera. Los controles nombran la acción («Hemos comido esto», «Descongela esta noche la merluza»). Los errores dicen qué ha pasado y cómo arreglarlo. Todos los textos van en español.
- **Dirección visual elegida por el usuario (31-10-2026):** propuesta **«Táper»** con la paleta **«Huerta»**. Referencia: `docs/diseno/propuestas-estilo.html` (las demás propuestas y paletas de ese archivo quedan descartadas). Es una decisión vinculante; los detalles visuales se fijarán en DESIGN.md.
- Cada persona tiene un color propio, siempre acompañado de su nombre.
- **Mismas palabras para lo mismo:** «Casa» es el hogar (en Stock, los productos sin macros van en «Hogar»; en Medidas, «Báscula de casa»); «Etapa» (no «Pauta · etapa»); «día completo» (todas las comidas apuntadas); «Confirmar» una comida y «Apuntar» peso, medidas o varios días; el peso que se resume es siempre el de tendencia y se dice («kg de tendencia»), con el periodo junto al ritmo o al porcentaje.

## Evidence on Hand

- Dieta real del nutricionista (PDF): opciones sin cantidades, rotación de 2 semanas y unidades caseras.
- Cinco sesiones de medidas (Tanita B/N y báscula). La del 24-10-2026 no trae kcal.
- Ticket digital real de Mercadona del 24-10-2026 (PDF con texto extraíble).
- No hay testimonios, métricas de uso ni usuarios aparte del hogar. No se deben inventar.

## Product Principles

1. **La dieta del nutricionista manda.** La app calcula cantidades, pero nunca reinterpreta ni amplía la pauta.
2. **Saber qué toca y cuánto, en un vistazo.** La vista «Hoy» y los gramos de cada persona son lo más importante de la app.
3. **El stock se mantiene casi solo.** Confirmar, comprar y trasladar cuesta uno o dos toques; nada obliga a teclear lo que la app ya puede deducir.
4. **Dos personas, una casa.** Siempre se ven las cantidades de los dos, sin mezclarlas.
5. **Solo lo principal.** Se escala y se controla lo que importa (la proteína y el hidrato principales); lo demás se deja fijo o «a gusto».

## Accessibility & Inclusion

Estándar WCAG 2.2 AA. No hay necesidades específicas en el hogar.
