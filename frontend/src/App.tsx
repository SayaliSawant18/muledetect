import { Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import ErrorBoundary from "@/components/ErrorBoundary";
import Desk from "@/pages/Desk";
import NotFound from "@/pages/NotFound";

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/" element={<Desk />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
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
