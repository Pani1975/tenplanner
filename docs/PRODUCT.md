# Ten Planner: decisiones de producto

Redactado el 24-12-2026 a partir del código y del historial. Si algo de aquí no coincide con el código, pregunta a David antes de elegir uno.

## Qué es

Una web para planificar clases de tenis: el monitor busca o crea ejercicios, monta la clase, la coloca en el calendario, la imparte y registra cómo fue. El criterio es siempre del monitor; Ten Planner propone y ahorra tiempo.

## Alcance

- **Solo tenis.** No se ofrece elegir deporte en la portada, el registro, la app ni la ayuda.
- La base de datos conserva `sport` (tenis, pádel, pickleball y tenis playa) y el selector está oculto con `SHOW_SPORT_SELECTOR`. No lo borres ni lo muestres.
- Español e inglés: todo texto nuevo va en `messages/es.json` y `messages/en.json`.

## Quién lo usa

| Cuenta        | Cómo se crea                                 | Para qué                                         |
| ------------- | -------------------------------------------- | ------------------------------------------------ |
| Club          | «Como Club» en el registro                   | Su escuela: monitores, alumnos, pistas, informes |
| Monitor       | «Como Monitor», o por invitación de un club  | Preparar e impartir sus clases, con o sin club   |
| Jugador       | «Como Jugador», solo mayores de 18           | Ver sus clases, tareas, partidos y torneos       |
| Familia       | Solo por enlace de invitación (`/familia/…`) | Seguir a un menor                                |
| Administrador | La asigna la plataforma                      | Biblioteca pública y ajustes                     |

- Un menor de 18 no crea su cuenta de jugador: le da de alta su club.
- Un monitor no crea clubes desde su cuenta; un club tiene la suya.
- Quien entra con Google por primera vez elige el tipo de cuenta antes de entrar.

## Entornos

- **Particular:** el espacio privado del monitor. El club no entra.
- **Uno por club:** lo compartido con ese club. El monitor solo ve y reserva las pistas del club.
- **Modo gestión:** solo para la cuenta del club. Monitores, alumnos, informes y panel.
- **Modo administrador:** lo que se crea aquí es público.

La cuenta de un club no tiene modo particular. Llevar contenido del espacio particular al club es una acción expresa («Pasar al club»).

## Biblioteca y registro

- Listas, búsqueda y filtros son públicos y Google los indexa.
- Sin cuenta se ven **10 fichas** distintas (ejercicios o clases); después se pide registrarse (`FREE_VIEWS_LIMIT`).
- Las precargas de enlaces y los buscadores no gastan fichas.
- El registro es gratis durante el acceso anticipado y sin tarjeta. No hay tarifas publicadas.
- El enlace de confirmación tiene que funcionar en un dispositivo distinto al del registro.

## Sesiones

- Una **clase** es una plantilla reutilizable; una **sesión** es esa clase en una fecha, con alumnos.
- Tres bloques: inicial, principal y final. Puede usar una o dos pistas.
- Solo tres estados: programada, completada y cancelada.
- Para cerrar una sesión es obligatorio valorarla de 1 a 5; el comentario es opcional.
- Una sesión completada solo se reabre si cambia su plan, no al cambiar la fecha o las notas.

## Privacidad

- Hay menores. En páginas públicas se muestra nombre e iniciales, nunca correo ni teléfono.
- El perfil público del jugador está apagado hasta que él lo activa.
- La sesión va en cookies `httpOnly`; lo que la necesita se hace en el servidor.
- Los registros del servidor no llevan correos, nombres ni contraseñas.
- Detalle legal en `docs/legal/`. Decisiones de torneos en `docs/torneos.md`.

## Oculto de momento

- «Importar con Ten Planner» en Ejercicios y Clases (`TEXT_IMPORT_ENABLED`).
- Selector de deporte (`SHOW_SPORT_SELECTOR`).

## Por confirmar con David

- Límite de fichas sin cuenta: el código dice 10.
- Tarifas y fecha en que termina el acceso anticipado.
- En `messages` queda un texto multideporte sin alinear con «solo tenis» (`landing.content.home_sports_*`): ¿se borra?
