import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import CustomerHome from "./Pages/Customer/CustomerHome";

function CustomerApp() {
  return (
    <>
      <Routes>
        <Route path="/*" element={<CustomerHome />} />
        <Route path="/customer-profile" element={<Navigate to="/customer/profile" replace />} />
      </Routes>
    </>
  );
}

export default CustomerApp;
