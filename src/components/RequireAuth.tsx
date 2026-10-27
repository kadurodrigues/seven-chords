import { Navigate, Outlet, useLocation } from "react-router";

import { useAuth } from "./AuthProvider";

/** Renders the nested routes when signed in, otherwise sends the user to sign in. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === "loading") return null;
  if (status === "signed-out")
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
