
import React from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import PublicApp from "./PublicApp";
import { OrderProvider } from "./contexts/OrderContext";
import { AuthProvider, RoleRoute } from './contexts/AuthContext';
import { ChatProvider } from './contexts/ChatContext';
import { lazy, Suspense } from "react";

const CustomerApp = lazy(() => import("./CustomerApp"));
const ChefHome = lazy(() => import("./Pages/Chef/ChefHome"));
const AdminApp = lazy(() => import("./AdminApp"));

class PageBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <main id="main-content" tabIndex={-1} className="cc-shell py-6">
        <p role="alert">This page could not load. Check your connection and try again.</p>
        <button className="cc-button" onClick={() => window.location.reload()}>Reload page</button>
      </main>
    ) : this.props.children;
  }
}

function MainApp() {
  return (
    <Router className="">
      <a className="cc-skip" href="#main-content" onClick={event => {
        event.preventDefault();
        const main = document.getElementById("main-content");
        main?.focus({ preventScroll: true });
        main?.scrollIntoView({ block: "start" });
      }}>Skip to main content</a>
      <AuthProvider>
        <ChatProvider>
          <OrderProvider>
            <PageBoundary>
              <Suspense fallback={<p role="status" className="cc-shell py-6">Loading page…</p>}>
                <Routes>
                  <Route path="/chef/*" element={<RoleRoute role="Chef"><ChefHome /></RoleRoute>} />
                  <Route path="/customer/*" element={<RoleRoute role="Customer"><CustomerApp /></RoleRoute>} />
                  <Route path="/admin/*" element={<AdminApp />} />
                  <Route path="/*" element={<PublicApp />} />
                </Routes>
              </Suspense>
            </PageBoundary>
          </OrderProvider>
        </ChatProvider>
      </AuthProvider>
    </Router>
  );
}

export default MainApp;
