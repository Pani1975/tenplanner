// Entorno de prueba aislado: base de datos en memoria (PGlite), un sustituto
// de Supabase Auth y `next dev`, todo en 127.0.0.1. No usa ni necesita .env.
import { spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createServerTcp } from "node:net";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { vector } from "@electric-sql/pglite-pgvector";

const HOST = "127.0.0.1";
const PUERTO_BD = Number(process.env.VERIFY_DB_PORT ?? 54391);
const PUERTO_AUTH = Number(process.env.VERIFY_AUTH_PORT ?? 54392);
const PUERTO_WEB = Number(process.env.VERIFY_WEB_PORT ?? 3199);

// Con «localhost»: Next cambia 127.0.0.1 por localhost en `nextUrl.origin` y
// proxy.ts rechaza (403) los envíos cuyo origen no coincide.
export const WEB = `http://localhost:${PUERTO_WEB}`;
const AUTH = `http://${HOST}:${PUERTO_AUTH}`;
const BD = `postgresql://postgres:postgres@${HOST}:${PUERTO_BD}/postgres`;

/**
 * Variables del entorno. Next y dotenv no pisan una variable ya definida, ni
 * siquiera vacía: por eso se vacían TODAS las de .env.example antes de poner
 * las de prueba. Así un .env.local con claves reales no se llega a usar.
 */
function variables() {
  const env = { ...process.env };
  for (const linea of readFileSync(".env.example", "utf8").split("\n")) {
    const nombre = linea.match(/^([A-Z0-9_]+)=/)?.[1];
    if (nombre) env[nombre] = "";
  }
  return {
    ...env,
    DATABASE_URL: BD,
    DIRECT_URL: BD,
    NEXT_PUBLIC_SUPABASE_URL: AUTH,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "verify-anon",
    SUPABASE_SERVICE_ROLE_KEY: "verify-service",
    NEXT_PUBLIC_SITE_URL: WEB,
    NEXT_TELEMETRY_DISABLED: "1",
  };
}

// Lo que Supabase trae de serie y las migraciones dan por hecho.
const BASE_SUPABASE = `
  create role anon; create role authenticated; create role service_role;
  create schema auth; create schema storage; create schema extensions;
  create extension vector schema extensions;
  create publication supabase_realtime;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(),
    bucket_id text, name text, owner uuid);
  create function storage.foldername(name text) returns text[] language sql
    immutable as $$ select string_to_array(name, '/') $$;
  alter database postgres set search_path = public, extensions;
`;

// Columnas de db/schema.ts que existen en producción pero que ninguna
// migración crea (ver el commit «Alinea schema.ts con el esquema real»). Si
// algún día se añade la migración, esto deja de hacer falta.
const COLUMNAS_SIN_MIGRACION = `
  alter table exercises
    add column if not exists animation json,
    add column if not exists variantes text,
    add column if not exists image_urls json;
  alter table sessions add column if not exists session_rating integer;
  alter table users
    add column if not exists ten_planner_mode boolean not null default false;
`;

/**
 * Abre PGlite por TCP para que la web se conecte como a cualquier Postgres.
 * PGlite tiene una sola sesión y la web abre varias conexiones: `turno` deja
 * pasar una consulta (o transacción) entera cada vez, para que no se mezclen.
 */
function servidorBd(bd) {
  let ultimo = Promise.resolve();
  const turno = () => {
    let liberar;
    const anterior = ultimo;
    ultimo = new Promise((r) => (liberar = r));
    return anterior.then(() => liberar);
  };

  const servidor = createServerTcp((conexion) => {
    let pendiente = Buffer.alloc(0);
    let iniciada = false;
    let liberar = null;
    let cadena = Promise.resolve();

    const enviar = async (mensaje) => {
      const respuesta = await bd.execProtocolRaw(new Uint8Array(mensaje));
      if (conexion.writable) conexion.write(Buffer.from(respuesta));
      return Buffer.from(respuesta);
    };
    const soltar = () => {
      liberar?.();
      liberar = null;
    };
    const procesar = async (mensaje, esInicio) => {
      liberar ??= await turno();
      const respuesta = await enviar(mensaje);
      // ReadyForQuery («Z») con estado «I»: sin transacción abierta.
      const fin = respuesta.subarray(-6);
      const libre = fin[0] === 0x5a && fin[5] === 0x49;
      if (libre || esInicio) soltar();
    };

    conexion.on("data", (datos) => {
      pendiente = Buffer.concat([pendiente, datos]);
      for (;;) {
        const cabecera = iniciada ? 1 : 0; // el primer mensaje no lleva tipo
        if (pendiente.length < cabecera + 4) return;
        const largo = cabecera + pendiente.readInt32BE(cabecera);
        if (pendiente.length < largo) return;
        const mensaje = pendiente.subarray(0, largo);
        pendiente = pendiente.subarray(largo);
        const esInicio = !iniciada;
        iniciada = true;
        if (mensaje[0] === 0x58 && !esInicio) return conexion.end(); // Terminate
        cadena = cadena
          .then(() => procesar(mensaje, esInicio))
          .catch(() => conexion.destroy());
      }
    });
    conexion.on("error", () => {});
    conexion.on("close", () => {
      cadena = cadena.then(async () => {
        if (liberar) await bd.exec("rollback").catch(() => {});
        soltar();
      });
    });
  });

  /** Consulta desde la prueba, respetando el mismo turno. */
  const consultar = async (sql, valores) => {
    const liberar = await turno();
    try {
      return (await bd.query(sql, valores)).rows;
    } finally {
      liberar();
    }
  };
  return { servidor, consultar };
}

async function escuchar(servidor, puerto) {
  const conexiones = new Set();
  servidor.on("connection", (c) => {
    conexiones.add(c);
    c.on("close", () => conexiones.delete(c));
  });
  await new Promise((resolve, reject) => {
    servidor.once("error", reject);
    servidor.listen(puerto, HOST, resolve);
  });
  return async () => {
    for (const c of conexiones) c.destroy();
    await new Promise((r) => servidor.close(r));
  };
}

function jwt(usuario) {
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: usuario.id,
    email: usuario.email,
    role: "authenticated",
    aud: "authenticated",
    iat: ahora,
    exp: ahora + 3600,
    session_id: randomUUID(),
  })}`;
  const firma = createHmac("sha256", "verify")
    .update(cuerpo)
    .digest("base64url");
  return `${cuerpo}.${firma}`;
}

/** Sustituto mínimo de Supabase Auth, con confirmación por correo activada. */
function servidorAuth() {
  const porCorreo = new Map();
  const porToken = new Map();
  const correos = new Map(); // correo -> token_hash del enlace

  const publico = ({ clave: _clave, ...usuario }) => usuario;
  const abrirSesion = (usuario) => {
    const access_token = jwt(usuario);
    const refresh_token = randomBytes(12).toString("hex");
    porToken.set(access_token, usuario);
    porToken.set(refresh_token, usuario);
    return {
      access_token,
      refresh_token,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: publico(usuario),
    };
  };

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url, AUTH);
    const responder = (estado, json) => {
      res.writeHead(estado, { "Content-Type": "application/json" });
      res.end(JSON.stringify(json));
    };
    const error = (estado, error_code, msg) =>
      responder(estado, { code: estado, error_code, msg });

    let texto = "";
    for await (const trozo of req) texto += trozo;
    const datos = texto ? JSON.parse(texto) : {};
    const token = req.headers.authorization?.replace(/^Bearer /, "");
    const ruta = `${req.method} ${url.pathname.replace("/auth/v1", "")}`;

    if (ruta === "POST /signup") {
      if (porCorreo.has(datos.email))
        return error(422, "user_already_exists", "User already registered");
      const id = randomUUID();
      const usuario = {
        id,
        aud: "authenticated",
        role: "authenticated",
        email: datos.email,
        clave: datos.password,
        app_metadata: { provider: "email", providers: ["email"] },
        user_metadata: datos.data ?? {},
        identities: [{ id, user_id: id, provider: "email" }],
        created_at: new Date().toISOString(),
      };
      porCorreo.set(datos.email, usuario);
      correos.set(datos.email, randomBytes(16).toString("hex"));
      return responder(200, publico(usuario));
    }
    if (ruta === "POST /verify") {
      const [correo] =
        [...correos].find(([, hash]) => hash === datos.token_hash) ?? [];
      if (!correo) return error(403, "otp_expired", "Token has expired");
      correos.delete(correo);
      const usuario = porCorreo.get(correo);
      usuario.email_confirmed_at = new Date().toISOString();
      return responder(200, abrirSesion(usuario));
    }
    if (ruta === "POST /token") {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const usuario = porToken.get(datos.refresh_token);
        return usuario
          ? responder(200, abrirSesion(usuario))
          : error(400, "refresh_token_not_found", "Invalid Refresh Token");
      }
      const usuario = porCorreo.get(datos.email);
      if (!usuario || usuario.clave !== datos.password)
        return error(400, "invalid_credentials", "Invalid login credentials");
      if (!usuario.email_confirmed_at)
        return error(400, "email_not_confirmed", "Email not confirmed");
      return responder(200, abrirSesion(usuario));
    }
    if (url.pathname === "/auth/v1/user") {
      const usuario = porToken.get(token);
      if (!usuario) return error(401, "bad_jwt", "invalid JWT");
      if (req.method === "PUT")
        usuario.user_metadata = { ...usuario.user_metadata, ...datos.data };
      return responder(200, publico(usuario));
    }
    if (ruta === "POST /logout") {
      res.writeHead(204);
      return res.end();
    }
    return error(501, "not_implemented", `Sin simular: ${ruta}`);
  });

  return { servidor, tokenDelCorreo: (correo) => correos.get(correo) };
}

/**
 * Aplica todos los .sql. No usa `pnpm db:migrate` porque las migraciones desde
 * la 0096 no están en meta/_journal.json (se aplican a mano) y las saltaría.
 */
async function aplicarMigraciones(bd) {
  const carpeta = "db/migrations";
  const { entries } = JSON.parse(
    readFileSync(`${carpeta}/meta/_journal.json`, "utf8")
  );
  const anotadas = entries.map((e) => `${e.tag}.sql`);
  const resto = readdirSync(carpeta)
    .filter((f) => f.endsWith(".sql") && !anotadas.includes(f))
    .sort();
  for (const archivo of [...anotadas, ...resto]) {
    try {
      await bd.exec(readFileSync(`${carpeta}/${archivo}`, "utf8"));
    } catch (error) {
      throw new Error(`Falla la migración ${archivo}: ${error.message}`);
    }
  }
  await bd.exec(COLUMNAS_SIN_MIGRACION);
}

export async function levantarEntorno() {
  const require = createRequire(`${process.cwd()}/package.json`);
  const env = variables();
  const registro = [];
  const cierres = [];
  const cerrar = async () => {
    for (const cierre of cierres.reverse()) await cierre().catch(() => {});
  };

  try {
    const bd = await PGlite.create({
      extensions: { pg_trgm, vector },
    });
    cierres.push(() => bd.close());
    await bd.exec(BASE_SUPABASE);
    await bd.exec("set search_path = public, extensions");
    await aplicarMigraciones(bd);
    const datos = servidorBd(bd);
    cierres.push(await escuchar(datos.servidor, PUERTO_BD));

    const auth = servidorAuth();
    cierres.push(await escuchar(auth.servidor, PUERTO_AUTH));

    const web = spawn(
      process.execPath,
      [
        require.resolve("next/dist/bin/next"),
        "dev",
        "-H",
        HOST,
        "-p",
        `${PUERTO_WEB}`,
      ],
      { env, stdio: "pipe" }
    );
    web.stdout.on("data", (d) => registro.push(`${d}`));
    web.stderr.on("data", (d) => registro.push(`${d}`));
    cierres.push(async () => {
      const fin = new Promise((r) => web.once("exit", r));
      if (web.exitCode === null && web.kill()) await fin;
    });

    const limite = Date.now() + 120_000;
    for (;;) {
      if (web.exitCode !== null)
        throw new Error(`La web no arranca:\n${registro.join("")}`);
      const lista = await fetch(`${WEB}/register`).then(
        (r) => r.ok,
        () => false
      );
      if (lista) break;
      if (Date.now() > limite)
        throw new Error(`La web no responde:\n${registro.join("")}`);
      await new Promise((r) => setTimeout(r, 500));
    }

    return {
      registro,
      cerrar,
      consultar: datos.consultar,
      tokenDelCorreo: auth.tokenDelCorreo,
    };
  } catch (error) {
    await cerrar();
    throw error;
  }
}
