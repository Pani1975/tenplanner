// Recorrido completo en un navegador de verdad, con datos inventados:
// registro → correo de confirmación → crear sesión → impartirla.
// Uso: pnpm verify            (VERIFY_HEADED=1 para ver el navegador)
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { levantarEntorno, WEB } from "./entorno.mjs";

// Los textos salen de las traducciones: cambiar una frase no rompe la prueba.
const { auth, ui } = JSON.parse(readFileSync("messages/es.json", "utf8"));
const CAPTURAS = "node_modules/.cache/verify";
const CORREO = `verify-${Date.now()}@example.invalid`;
const CLAVE = "Verify-1234";
const EJERCICIOS = ["Verify peloteo suave", "Verify derecha cruzada"];

async function abrirNavegador() {
  const opciones = { headless: !process.env.VERIFY_HEADED };
  if (process.env.VERIFY_CHROME)
    return chromium.launch({
      ...opciones,
      executablePath: process.env.VERIFY_CHROME,
    });
  // Usa el navegador ya instalado: Chrome o, en Windows, Edge.
  for (const channel of ["chrome", "msedge"]) {
    try {
      return await chromium.launch({ ...opciones, channel });
    } catch {
      // Se prueba el siguiente.
    }
  }
  throw new Error(
    "No encuentro Chrome ni Edge. Indica la ruta en VERIFY_CHROME."
  );
}

function comprobar(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

mkdirSync(CAPTURAS, { recursive: true });
console.log("Preparando el entorno de prueba…");
const entorno = await levantarEntorno();
let navegador;
let pagina;
const fallosWeb = [];
let numero = 0;

async function nuevoDispositivo(opciones = {}) {
  const contexto = await navegador.newContext({ locale: "es-ES", ...opciones });
  // Nada sale de esta máquina.
  await contexto.route(
    (url) => url.hostname !== new URL(WEB).hostname,
    (ruta) => ruta.abort()
  );
  const nueva = await contexto.newPage();
  nueva.setDefaultTimeout(30_000);
  nueva.setDefaultNavigationTimeout(90_000);
  nueva.on("pageerror", (e) => fallosWeb.push(`${nueva.url()}: ${e.message}`));
  nueva.on("response", (r) => {
    if (r.status() >= 500) fallosWeb.push(`${r.status()} ${r.url()}`);
  });
  // El aviso de cookies tapa el pie de la página hasta que se acepta.
  const aviso = nueva.locator('[aria-labelledby="cookie-banner-title"]');
  await nueva.addLocatorHandler(aviso, () =>
    aviso.getByRole("button").first().click()
  );
  return nueva;
}

async function paso(nombre, accion) {
  numero += 1;
  const inicio = Date.now();
  try {
    await accion();
    console.log(
      `✓ ${numero}. ${nombre} (${((Date.now() - inicio) / 1000).toFixed(1)} s)`
    );
  } finally {
    await pagina
      ?.screenshot({ path: `${CAPTURAS}/${numero}.png` })
      .catch(() => {});
  }
}

let codigo = 0;
try {
  await entorno.consultar(
    `insert into exercises (name, category, difficulty, duration_minutes, is_global)
     values ($1, 'warm-up', 'beginner', 10, true), ($2, 'technique', 'beginner', 20, true)`,
    EJERCICIOS
  );
  navegador = await abrirNavegador();
  const ordenador = await nuevoDispositivo();

  await paso("Registro como monitor", async () => {
    pagina = ordenador;
    await pagina.goto(`${WEB}/register`, { waitUntil: "networkidle" });
    await pagina.getByText(auth.register.asCoach, { exact: true }).click();
    await pagina.locator("#name").fill("Monitor Verify");
    await pagina.locator("#email").fill(CORREO);
    await pagina.locator("#password").fill(CLAVE);
    await pagina.locator("#confirmPassword").fill(CLAVE);
    await pagina.locator('form input[type="checkbox"]').last().check();
    await pagina.locator('form button[type="submit"]').click();
    await pagina.getByText(CORREO).waitFor();
  });

  await paso("Sin confirmar el correo no se puede entrar", async () => {
    const res = await pagina.request.post(`${WEB}/api/auth/sign-in`, {
      headers: { Origin: WEB },
      data: { email: CORREO, password: CLAVE },
    });
    comprobar(res.status() === 401, `Se esperaba 401 y llegó ${res.status()}`);
  });

  await paso("El enlace del correo funciona en otro dispositivo", async () => {
    pagina = await nuevoDispositivo({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const token = entorno.tokenDelCorreo(CORREO);
    await pagina.goto(`${WEB}/auth/confirm?token_hash=${token}&type=email`);
    await pagina.waitForURL("**/dashboard");
    const rows = await entorno.consultar(
      "select name from users where email = $1",
      [CORREO]
    );
    comprobar(rows[0]?.name === "Monitor Verify", "Falta la fila en users");
  });

  await paso("Entrar desde el primer dispositivo", async () => {
    pagina = ordenador;
    await pagina.goto(`${WEB}/login`, { waitUntil: "networkidle" });
    await pagina.getByText(auth.login.email, { exact: true }).click();
    await pagina.locator('input[type="email"]').fill(CORREO);
    await pagina.locator('input[type="password"]').fill(CLAVE);
    await pagina.locator('form button[type="submit"]').click();
    await pagina.waitForURL("**/dashboard");
  });

  let sesionId;
  await paso("Crear una sesión con dos ejercicios", async () => {
    await pagina.goto(`${WEB}/sessions/new?modo=cero&target=1`, {
      waitUntil: "networkidle",
    });
    await pagina.locator("#title").fill("Sesión Verify");
    await pagina
      .getByRole("button", { name: "Siguiente", exact: true })
      .click();
    const asistente = ui.s_sessionwizard_stepexercises;
    await pagina
      .getByRole("button", { name: asistente.ejercicios, exact: true })
      .nth(1) // Bloque principal
      .click();
    for (const nombre of EJERCICIOS) {
      await pagina.getByPlaceholder(asistente.buscarEjercicios).fill(nombre);
      const anadir = pagina.getByTitle(/^Añadir a /).first();
      await anadir.hover();
      await anadir.click();
    }
    await pagina
      .getByRole("button", { name: "Crear sesión", exact: true })
      .click();
    await pagina.waitForURL("**/sessions");
    const rows = await entorno.consultar(
      `select s.id, count(e.*)::int as ejercicios from sessions s
       join session_exercises e on e.session_id = s.id
       where s.title = 'Sesión Verify' group by s.id`
    );
    comprobar(rows.length === 1, `Se guardaron ${rows.length} sesiones, no 1`);
    comprobar(
      rows[0].ejercicios === EJERCICIOS.length,
      `La sesión tiene ${rows[0].ejercicios} ejercicios`
    );
    sesionId = rows[0].id;
  });

  await paso("Impartir la sesión y cerrarla", async () => {
    const clase = ui.s_execute_executeclient;
    // «Siguiente» sale dos veces: la última es la de la barra de abajo.
    const boton = (name) =>
      pagina.getByRole("button", { name, exact: true }).last();
    await pagina.goto(`${WEB}/sessions/${sesionId}/execute`, {
      waitUntil: "networkidle",
    });
    await boton(clase.comenzarSesion).click();
    await boton(clase.siguiente).click();
    await boton(clase.completarSesion).click();
    await boton(clase.siTalCual).click();
    await pagina.getByRole("radio", { name: "5 de 5" }).last().click();
    await boton("Guardar y salir").click();
    await pagina.waitForURL(`**/sessions/${sesionId}`);
    const rows = await entorno.consultar(
      `select s.status, s.coach_rating as nota, count(e.completed_at)::int as hechos
       from sessions s join session_exercises e on e.session_id = s.id
       where s.id = $1 group by s.id`,
      [sesionId]
    );
    comprobar(rows[0].status === "completed", `Estado: ${rows[0].status}`);
    comprobar(rows[0].nota === 5, `Valoración guardada: ${rows[0].nota}`);
    comprobar(
      rows[0].hechos === EJERCICIOS.length,
      `Ejercicios hechos: ${rows[0].hechos}`
    );
  });

  await paso("Ningún error 500 ni fallo de JavaScript", async () => {
    comprobar(fallosWeb.length === 0, `\n  ${fallosWeb.join("\n  ")}`);
  });
} catch (error) {
  codigo = 1;
  console.error(`✗ ${numero}. ${error.message}`);
  if (pagina) console.error(`  Página: ${pagina.url()}`);
  const texto = await pagina
    ?.locator("body")
    .innerText()
    .catch(() => "");
  if (texto)
    console.error(`  Texto: ${texto.replace(/\s+/g, " ").slice(0, 600)}`);
  console.error(
    `  Registro de la web:\n${entorno.registro.join("").slice(-4000)}`
  );
} finally {
  await navegador?.close();
  await entorno.cerrar();
}
console.log(`Capturas en ${CAPTURAS}`);
process.exit(codigo);
