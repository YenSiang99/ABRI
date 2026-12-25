import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuth } from "@/context/AuthContext";
import { AdminCode } from "@/pages/auth/AdminCode";

function ProtectedRoute() {
  const { isAuthenticated, loading, mfa } = useAuth();
  const location = useLocation();

  // Session lives in an httpOnly cookie now, so the initial /auth/me check
  // is async — wait for it rather than bouncing to /login on every reload.
  if (loading) {
    return null;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // An admin who still owes their authenticator code. Here rather than on a
  // route of its own, so every way in (password, Google, a reset link) meets it.
  if (mfa) return <AdminCode />;

  return <Outlet />;
}

export { ProtectedRoute };
