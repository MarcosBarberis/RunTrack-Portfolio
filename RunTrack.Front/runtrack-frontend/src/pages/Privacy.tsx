import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

const CONTACT_EMAIL = "contacto@ejemplo.com"; // En la demo no se publica el correo real del grupo.
const UPDATED_AT = "22 de octubre de 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold text-white">{title}</h2>
      <div className="space-y-3 text-slate-300 leading-relaxed">{children}</div>
    </section>
  );
}

/** Política de privacidad pública (requerida, entre otros, por "Iniciar sesión con Google"). */
export default function Privacy() {
  const nav = useNavigate();

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 px-4 py-10">
      <article className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-2">
          <button
            type="button"
            onClick={() => nav("/")}
            className="text-sm text-slate-400 hover:text-slate-200 transition"
          >
            ← Volver al inicio
          </button>
          <h1 className="text-4xl font-bold font-display bg-gradient-to-r from-primary-400 via-accent-500 to-highlight-400 bg-clip-text text-transparent">
            Política de privacidad
          </h1>
          <p className="text-sm text-slate-500">Última actualización: {UPDATED_AT}</p>
        </header>

        <Section title="Quiénes somos">
          <p>
            AF Running es un grupo de entrenamiento de running. Esta aplicación la usan la
            coach y los integrantes del grupo para organizar entrenamientos, asistencia, cuotas y documentación.
          </p>
          <p>
            Responsable de los datos: AF Running. Contacto:{" "}
            <a className="text-primary-400 hover:underline" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </Section>

        <Section title="Qué datos guardamos">
          <ul className="list-disc pl-5 space-y-1">
            <li>Datos de identificación: nombre, DNI, edad y fecha de nacimiento.</li>
            <li>Datos del grupo: categoría, objetivo y estado (activo o no).</li>
            <li>
              Entrenamientos: asistencia, distancia, tiempo, esfuerzo percibido, si hubo dolor o molestias y las notas
              que cargues.
            </li>
            <li>Membresía: fechas de pago de la cuota y estado de la cuota.</li>
            <li>
              Documentación: fecha de entrega del deslinde y del apto médico (EMMAC) y su vencimiento. No guardamos el
              contenido de esos documentos.
            </li>
            <li>Aceptación de los términos del grupo.</li>
            <li>
              Cuenta: tu correo electrónico, el identificador de tu cuenta de Google, la contraseña si alguna vez
              creaste una (guardada cifrada, nadie puede leerla) y la fecha de tu último ingreso.
            </li>
          </ul>
        </Section>

        <Section title="Si ingresás con Google">
          <p>
            Si elegís "Iniciar sesión con Google", Google nos comparte tu nombre, tu correo electrónico y un
            identificador de tu cuenta. Los usamos únicamente para reconocerte al ingresar. No accedemos a tus
            contactos, archivos, calendario ni a ningún otro dato de tu cuenta de Google.
          </p>
        </Section>

        <Section title="Para qué usamos los datos">
          <ul className="list-disc pl-5 space-y-1">
            <li>Planificar los entrenamientos y mostrarte tu plan según tu categoría.</li>
            <li>Registrar tu asistencia y tu progreso, y mostrarle a la coach el rendimiento del grupo.</li>
            <li>Controlar el estado de la cuota y de la documentación obligatoria.</li>
            <li>
              Enviarte correos del grupo: códigos para confirmar tu correo o cambiar la contraseña, avisos de la coach
              y recordatorios relacionados con los entrenamientos, la cuota o la documentación.
            </li>
          </ul>
          <p>No usamos tus datos para publicidad ni los vendemos.</p>
        </Section>

        <Section title="Quién puede verlos">
          <p>
            Tus datos los ve la coach de AF Running. Cada runner ve solo sus propios datos. La aplicación funciona
            sobre servicios de terceros que guardan o procesan los datos por cuenta nuestra: Vercel (la aplicación
            web), Render (el servidor), el proveedor de la base de datos, Google (ingreso con Google) y Gmail (envío
            de correos).
          </p>
        </Section>

        <Section title="Cuánto tiempo los guardamos">
          <p>
            Mientras formes parte del grupo. Si dejás de entrenar con nosotros, tu cuenta queda inactiva y podés pedir
            que eliminemos tus datos escribiendo a{" "}
            <a className="text-primary-400 hover:underline" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </Section>

        <Section title="Tus derechos">
          <p>
            Podés pedir en cualquier momento acceder a tus datos, corregirlos o eliminarlos, escribiendo a{" "}
            <a className="text-primary-400 hover:underline" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
            . También podés cambiar tu correo o tu cuenta de Google desde "Mi cuenta".
          </p>
          <p>
            En Argentina estos derechos están protegidos por la Ley 25.326 de Protección de los Datos Personales. La
            Agencia de Acceso a la Información Pública, en su carácter de órgano de control de esa ley, tiene la
            atribución de atender las denuncias y reclamos que se presenten por incumplimiento de las normas sobre
            protección de datos personales.
          </p>
        </Section>

        <Section title="Seguridad">
          <p>
            Las contraseñas se guardan cifradas, la conexión con la aplicación es segura (HTTPS) y cada persona accede
            solo a la información que le corresponde según su rol.
          </p>
        </Section>

        <Section title="Cambios">
          <p>
            Si cambiamos esta política, actualizamos la fecha de arriba y avisamos al grupo cuando el cambio sea
            importante.
          </p>
        </Section>
      </article>
    </div>
  );
}
