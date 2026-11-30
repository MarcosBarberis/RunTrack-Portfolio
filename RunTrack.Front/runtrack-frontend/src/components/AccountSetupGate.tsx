import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { apiClient } from "../services/api";
import Loading from "./Loading";

/**
 * Envuelve las pantallas del runner: si todavía no vinculó Google (entró con su DNI),
 * lo lleva a vincularlo. Si la API no responde, no bloquea al runner.
 */
export default function AccountSetupGate({ children }: { children: JSX.Element }) {
  const q = useQuery({ queryKey: ["account-me"], queryFn: () => apiClient.getAccount(), retry: false, staleTime: 60_000 });

  if (q.isLoading) return <Loading />;
  if (q.data?.mustLinkGoogle) return <Navigate to="/runner/cuenta/configurar" replace />;
  return children;
}
