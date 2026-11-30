import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { setSession, startRunnerSession, type LoginResponse } from "../services/api";

const RUNNER_QUERIES = ["runner-me", "my-training-events", "my-streak", "membership", "training-event", "my-attendance", "my-workout-log", "account-me"];

/** Guarda la sesión y lleva a cada uno a su pantalla (coach, plan del runner o vincular Google). */
export function useFinishLogin() {
  const nav = useNavigate();
  const qc = useQueryClient();

  return async function finish(res: LoginResponse, knownDni?: string) {
    if (!res.token) throw new Error("El servidor no emitió un token.");
    RUNNER_QUERIES.forEach((k) => qc.removeQueries({ queryKey: [k], exact: false }));
    qc.removeQueries({ queryKey: ["account-me"], exact: false });

    if (res.role === "Coach") {
      setSession(res.token, "coach");
      nav("/coach", { replace: true });
      return;
    }

    await startRunnerSession(res.token, knownDni, !!res.linkOnly);
    nav(res.linkOnly ? "/runner/cuenta/configurar" : "/runner/plan", { replace: true });
  };
}
