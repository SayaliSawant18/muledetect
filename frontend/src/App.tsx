import { Navigate, Route, Routes } from "react-router-dom";
import { Show, useAuth } from "@clerk/react";
import { Toaster } from "sonner";
import ErrorBoundary from "@/components/ErrorBoundary";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import Desk from "@/pages/Desk";
import NotFound from "@/pages/NotFound";
import GrievancePortal from "@/pages/GrievancePortal";
import StaffAuthPage from "@/pages/StaffAuthPage";
import AccessPending from "@/pages/AccessPending";
import { setTokenGetter } from "@/lib/api";

function TokenBridge() {
  const { getToken, isSignedIn } = useAuth();
  setTokenGetter(isSignedIn ? () => getToken() : null); // synchronous so the first staff queries carry the token
  return null;
}

function StaffOnly({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Show when="signed-in">
        <AccessPending>{children}</AccessPending>
      </Show>
      <Show when="signed-out">
        <Navigate to="/sign-in" replace />
      </Show>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ClerkAuthProvider>
        <TokenBridge />
        <Routes>
          <Route path="/" element={<StaffOnly><Desk /></StaffOnly>} />
          <Route path="/grievance" element={<GrievancePortal />} />
          <Route path="/sign-in/*" element={<StaffAuthPage mode="sign-in" />} />
          <Route path="/sign-up/*" element={<StaffAuthPage mode="sign-up" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </ClerkAuthProvider>
      <Toaster
        position="bottom-right"
        theme="light"
        toastOptions={{
          style: {
            fontFamily: "IBM Plex Sans, sans-serif",
            borderRadius: "6px",
            border: "1px solid #E2E6EC",
          },
        }}
      />
    </ErrorBoundary>
  );
}
