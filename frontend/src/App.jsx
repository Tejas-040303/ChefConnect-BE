
import React from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import CustomerApp from "./CustomerApp";
import PublicApp from "./PublicApp";
import ChefHome from "./Pages/Chef/ChefHome";
import AdminApp from "./AdminApp";
import { OrderProvider } from "./contexts/OrderContext";
import { AuthProvider, RoleRoute } from './contexts/AuthContext';
import { ChatProvider } from './contexts/ChatContext';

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
            <Routes>
              <Route path="/chef/*" element={<RoleRoute role="Chef"><ChefHome /></RoleRoute>} />
              <Route path="/customer/*" element={<RoleRoute role="Customer"><CustomerApp /></RoleRoute>} />
              <Route path="/admin/*" element={<AdminApp />} />
              <Route path="/*" element={<PublicApp />} />
            </Routes>
          </OrderProvider>
        </ChatProvider>
      </AuthProvider>
    </Router>
  );
}

export default MainApp;
