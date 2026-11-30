// Prueba de punta a punta contra la API real (SQL Server) y el frontend compilado.
// Los correos no se envían: la API los escribe en su log y de ahí leemos los códigos.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";

const WEB = process.env.WEB_URL ?? "http://localhost:4173";
const API = process.env.API_URL ?? "http://localhost:5053";
const API_LOG = process.env.API_LOG ?? "api.log";
const COACH_USER = process.env.COACH_USER;
const COACH_PASS = process.env.COACH_PASS;
const LEGACY_COACH_KEY = process.env.LEGACY_COACH_KEY;

const RUNNER_DNI = "30111222";
const RUNNER_EMAIL = "runner.e2e@example.com";
const COACH_EMAIL = "coach.e2e@example.com";

const JWT_SECRET = process.env.Jwt__SecretKey;
const MSSQL_CONTAINER = process.env.MSSQL_CONTAINER;

let step = "inicio";

/** Ejecuta SQL en la base de la prueba (solo para simular lo que en CI no se puede, como Google). */
function sql(query) {
  execFileSync("docker", [
    "exec", MSSQL_CONTAINER, "/opt/mssql-tools18/bin/sqlcmd", "-C", "-b", "-I", "-S", "localhost", "-U", "sa",
    "-P", "Ci_Pass_12345!", "-d", "RunTrackE2E", "-Q", `SET NOCOUNT ON; ${query}`,
  ]);
}

/** Token de runner firmado con la clave de CI, como el que entrega el ingreso con Google. */
function runnerToken(runnerId) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const header = b64({ alg: "HS256", typ: "JWT" });
  const payload = b64({
    sub: `runner:${runnerId}`,
    "http://schemas.microsoft.com/ws/2008/06/identity/claims/role": "Runner",
    runner_id: String(runnerId),
    iss: "RunTrack.Api",
    aud: "RunTrack.Clients",
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  const sig = createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}
const pageErrors = [];

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Último código de 6 dígitos enviado a ese correo, leído del log de la API. */
async function codeFor(email, previous) {
  for (let i = 0; i < 40; i++) {
    const log = readFileSync(API_LOG, "utf8");
    const idx = log.lastIndexOf(`Para: ${email}`);
    if (idx >= 0) {
      const m = /\b(\d{6})\b/.exec(log.slice(idx));
      if (m && m[1] !== previous) return m[1];
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No apareció el código para ${email} en el log de la API`);
}

/** Espera a que el log de la API contenga un texto (los correos se envían en segundo plano). */
async function waitLog(text) {
  for (let i = 0; i < 60; i++) {
    if (readFileSync(API_LOG, "utf8").includes(text)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No apareció en el log de la API: ${text}`);
}

async function main() {
  // ---------------------------------------------------------------- API directa
  step = "health";
  const health = await (await fetch(`${API}/api/health`)).json();
  check(health.auth.jwtConfigured === true, "health: jwtConfigured debería ser true");
  check(health.auth.legacyApiKeysEnabled === true, "health: legacyApiKeysEnabled debería ser true");

  step = "llave anterior";
  const legacy = await fetch(`${API}/api/runners`, { headers: { "X-Api-Key": LEGACY_COACH_KEY } });
  check(legacy.status === 200, `la llave anterior del coach debería seguir funcionando (status ${legacy.status})`);
  const published = await fetch(`${API}/api/runners`, { headers: { "X-Api-Key": "COACH-CHANGE-ME" } });
  check(published.status === 401, "la llave publicada COACH-CHANGE-ME no debería funcionar");

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  page.setDefaultTimeout(15000);

  // ---------------------------------------------------------------- runner: primera vez (DNI → vincular Google)
  step = "runner: el ingreso es con Google y la primera vez con DNI";
  await page.goto(`${WEB}/login`);
  await page.getByRole("button", { name: "Ingresar como Runner" }).click();
  await page.waitForURL("**/runner/login");
  await page.getByText("¿Es tu primera vez?").first().waitFor();
  await page.getByRole("button", { name: "Todavía no vinculé mi Google" }).click();
  await page.waitForURL("**/vincular");
  await page.fill("#runner-dni", RUNNER_DNI);
  await page.click("button[type=submit]");
  await page.waitForURL("**/runner/cuenta/configurar");
  await page.getByText("Vinculá tu Google").first().waitFor();

  step = "runner: el token del DNI solo sirve para vincular";
  const linkToken = await page.evaluate(() => localStorage.getItem("runtrack_token"));
  const blocked = await fetch(`${API}/api/runners/me`, { headers: { Authorization: `Bearer ${linkToken}` } });
  check(blocked.status === 403 && (await blocked.text()).includes("GOOGLE_LINK_REQUIRED"), `con el token del DNI no debería ver su plan (${blocked.status})`);
  await page.goto(`${WEB}/runner/plan`);
  await page.waitForURL("**/runner/cuenta/configurar");

  step = "runner: con Google vinculado ya no entra con DNI";
  // En CI no hay Google real: simulamos el vínculo en la base.
  sql(`UPDATE Runners SET GoogleSubject = N'e2e-google-sub' WHERE Dni = N'${RUNNER_DNI}'`);
  await page.goto(`${WEB}/vincular`);
  await page.fill("#runner-dni", RUNNER_DNI);
  await page.click("button[type=submit]");
  await page.getByText("Tu DNI ya está vinculado").first().waitFor();

  step = "runner: sesión completa (como después de entrar con Google)";
  const runnerId = JSON.parse(Buffer.from(linkToken.split(".")[1], "base64url").toString()).runner_id;
  await page.evaluate(
    ([token, dni]) => {
      localStorage.setItem("runtrack_token", token);
      localStorage.setItem("runtrack_role", "runner");
      localStorage.setItem("runtrack_runner_username", dni);
    },
    [runnerToken(runnerId), RUNNER_DNI]
  );

  step = "runner: Mi Plan, próximos y anteriores";
  await page.goto(`${WEB}/runner/plan`);
  await page.getByText("Mi Plan").first().waitFor();
  await page.getByText("Hoy no hay entrenamiento programado.").first().waitFor();
  await page.getByRole("tab", { name: "Anteriores" }).click();
  await page.getByText("No hay entrenamientos para mostrar en este período.").first().waitFor();
  await page.getByRole("button", { name: "Elegir fechas" }).click();
  await page.fill("#past-from", "2025-01-01");
  await page.getByText("Elegí un rango de hasta un año.").first().waitFor();
  await page.fill("#past-from", "2026-01-01");
  await page.fill("#past-to", "2026-03-31");
  await page.getByText("01/01 al 31/03").first().waitFor();
  await page.getByRole("tab", { name: "Próximos" }).click();

  step = "runner: Mi cuenta (correo)";
  await page.getByRole("button", { name: "Mi cuenta" }).click();
  await page.waitForURL("**/runner/cuenta");
  await page.fill("#email-address", RUNNER_EMAIL);
  await page.click("form:has(#email-address) button[type=submit]");
  await page.locator("#email-code").waitFor();
  await page.fill("#email-code", "000000");
  await page.click("form:has(#email-code) button[type=submit]");
  await page.getByText("El código no es correcto.").first().waitFor();
  await page.fill("#email-code", await codeFor(RUNNER_EMAIL));
  await page.click("form:has(#email-code) button[type=submit]");
  await page.getByText(`Confirmado: ${RUNNER_EMAIL}`).first().waitFor();

  step = "runner: salir (solo se ingresa con Google)";
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.waitForURL("**/runner/login");
  await page.getByText("¿Es tu primera vez?").first().waitFor();
  check((await page.getByText(/Face ID|huella/).count()) === 0, "no debería ofrecer Face ID / huella");

  // ---------------------------------------------------------------- coach
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const coach = await desk.newPage();
  coach.on("pageerror", (e) => pageErrors.push(String(e)));
  coach.setDefaultTimeout(15000);

  step = "coach: ingreso con usuario actual";
  await coach.goto(`${WEB}/coach-login`);
  await coach.fill("#coach-username", COACH_USER);
  await coach.fill("#coach-password", COACH_PASS);
  await coach.click("button[type=submit]");
  await coach.waitForURL("**/coach");
  await coach.getByText("Panel de rendimiento").first().waitFor();

  step = "coach: estado de cuentas en Corredores";
  await coach.goto(`${WEB}/coach/corredores`);
  await coach.getByText("Cuentas de runners").first().waitFor();
  await coach.getByText("de 1 con Google").first().waitFor();

  step = "coach: Mi cuenta (correo y contraseña propia)";
  await coach.goto(`${WEB}/coach/cuenta`);
  await coach.fill("#email-address", COACH_EMAIL);
  await coach.click("button[type=submit]");
  await coach.locator("#email-code").waitFor();
  await coach.fill("#email-code", await codeFor(COACH_EMAIL));
  await coach.click("button[type=submit]");
  await coach.getByText(`Confirmado: ${COACH_EMAIL}`).first().waitFor();
  await coach.fill("#password-new", "CoachPropia2026");
  await coach.fill("#password-confirm", "CoachPropia2026");
  await coach.getByRole("button", { name: "Crear contraseña" }).click();
  await coach.getByText("Contraseña creada").first().waitFor();

  step = "coach: ingreso con correo y contraseña propia";
  await coach.goto(`${WEB}/coach-login`);
  await coach.fill("#coach-username", COACH_EMAIL);
  await coach.fill("#coach-password", "CoachPropia2026");
  await coach.click("button[type=submit]");
  await coach.waitForURL("**/coach");

  step = "coach: la contraseña anterior ya no vale";
  const old = await fetch(`${API}/api/auth/coach-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: COACH_USER, password: COACH_PASS }),
  });
  check(old.status === 401, `la contraseña de configuración debería dejar de valer (status ${old.status})`);

  step = "coach: correos (prueba y envío a todos)";
  await coach.goto(`${WEB}/coach/correos`);
  await coach.getByText("Lo van a recibir").first().waitFor();
  await coach.fill("#email-subject", "Fondo del sábado E2E");
  await coach.fill("#email-body", "Hola {nombre},\n\nEl sábado hacemos fondo a las 8.");
  await coach.getByRole("button", { name: "Enviarme una prueba" }).click();
  await coach.getByText(`Prueba enviada a ${COACH_EMAIL}`).first().waitFor();
  await waitLog(`Asunto: [Prueba] Fondo del sábado E2E`);
  await coach.getByRole("button", { name: "Enviar", exact: true }).click();
  await coach.getByRole("button", { name: "Sí, enviar" }).click();
  await coach.getByText("Enviando a 1 runners").first().waitFor();
  await waitLog(`Para: ${RUNNER_EMAIL} | Asunto: Fondo del sábado E2E`);
  await coach.getByText("Enviado", { exact: true }).first().waitFor({ timeout: 20000 });
  const log = readFileSync(API_LOG, "utf8");
  check(log.includes("Hola Runner,"), "el correo debería personalizar {nombre} con el nombre del runner");

  step = "coach: desvincular el Google de un runner";
  await coach.goto(`${WEB}/coach/corredores`);
  await coach.getByRole("button", { name: "Con Google 1" }).click();
  await coach.getByRole("button", { name: "Desvincular Google" }).click();
  await coach.getByRole("button", { name: "Sí, desvincular" }).click();
  await coach.getByText("Faltan 1").first().waitFor();
  const again = await fetch(`${API}/api/auth/runner-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dni: RUNNER_DNI }),
  });
  check(again.status === 200 && (await again.json()).linkOnly === true, "después de desvincular, el DNI debería permitir vincular otro Google");

  step = "errores de la página";
  check(pageErrors.length === 0, `errores de JavaScript en la página: ${pageErrors.join(" | ")}`);

  await browser.close();
  console.log("E2E OK");
}

main().catch((err) => {
  const msg = `[${step}] ${err.message}`.replace(/\r?\n/g, " ");
  console.error(msg);
  console.log(`::error title=E2E falló en: ${step}::${msg.slice(0, 900)}`);
  process.exit(1);
});
