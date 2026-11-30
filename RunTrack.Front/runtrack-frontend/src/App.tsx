import RunnerSignIn from "./pages/RunnerSignIn";
import RunnerLogin from "./pages/RunnerLogin";
import RequireRunnerDni from "./components/RequireRunnerDni";
import { Routes, Route, Navigate } from "react-router-dom";

import RequireAuth from "./components/RequireAuth";
import RequireRole from "./components/RequireRole";

import Layout from "./components/Layout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import CoachLogin from "./pages/CoachLogin";
import Privacy from "./pages/Privacy";

// Coach
import Dashboard from "./pages/Dashboard";
import Runners from "./pages/Runners";
import Workouts from "./pages/Workouts";
import Attendance from "./pages/Attendance";
import Categories from "./pages/Categories";
import TrainingEvents from "./pages/TrainingEvents";
import Billing from "./pages/Billing";
import Documents from "./pages/Documents";

// Runner
import RunnerPlan from "./pages/RunnerPlan";
import RunnerEvent from "./pages/RunnerEvent";

// Cuentas
import ForgotPassword from "./pages/ForgotPassword";
import AccountSetup from "./pages/AccountSetup";
import AccountSettings from "./pages/AccountSettings";
import Emails from "./pages/Emails";
import AccountSetupGate from "./components/AccountSetupGate";

export default function App() {
  return (
    <Routes>
      {/* PUBLIC */}
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/privacidad" element={<Privacy />} />

      {/* Primera vez: DNI para vincular Google (público). El ingreso de siempre es /login. */}
      <Route path="/vincular" element={<RunnerLogin />} />
      <Route path="/runner/login" element={<RunnerSignIn />} />

      {/* Ingreso del coach: Google o usuario y contraseña (público) */}
      <Route path="/coach-login" element={<CoachLogin />} />

      {/* Recuperar contraseña (público) */}
      <Route path="/recuperar-contrasena" element={<ForgotPassword />} />

      {/* COACH (protegido, con layout + menu coach) */}
      <Route
        path="/coach"
        element={
          <RequireAuth>
            <RequireRole role="coach">
              <Layout />
            </RequireRole>
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="corredores" element={<Runners />} />
        <Route path="entrenamientos" element={<Workouts />} />
        <Route path="asistencia" element={<Attendance />} />
        <Route path="categorias" element={<Categories />} />
        <Route path="eventos-entrenamiento" element={<TrainingEvents />} />
        <Route path="cuotas" element={<Billing />} />
        <Route path="documentos" element={<Documents />} />
        <Route path="cuenta" element={<AccountSettings variant="coach" />} />
        <Route path="correos" element={<Emails />} />
      </Route>

      {/* RUNNER (protegido) */}
      <Route
        path="/runner/plan"
        element={
          <RequireAuth>
            <RequireRole role="runner">
              <RequireRunnerDni>
                <AccountSetupGate>
                  <RunnerPlan />
                </AccountSetupGate>
              </RequireRunnerDni>
            </RequireRole>
          </RequireAuth>
        }
      />

      <Route
        path="/runner/event/:id"
        element={
          <RequireAuth>
            <RequireRole role="runner">
              <RequireRunnerDni>
                <AccountSetupGate>
                  <RunnerEvent />
                </AccountSetupGate>
              </RequireRunnerDni>
            </RequireRole>
          </RequireAuth>
        }
      />

      <Route
        path="/runner/cuenta/configurar"
        element={
          <RequireAuth>
            <RequireRole role="runner">
              <AccountSetup />
            </RequireRole>
          </RequireAuth>
        }
      />

      <Route
        path="/runner/cuenta"
        element={
          <RequireAuth>
            <RequireRole role="runner">
              <AccountSettings variant="runner" />
            </RequireRole>
          </RequireAuth>
        }
      />

      {/* FALLBACK */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}


