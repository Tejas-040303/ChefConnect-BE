import './public.css';
import React from "react";
import { Routes, Route } from "react-router-dom";

import Home from "./Pages/Comman/Home";
import Navbar from "../src/Components/Comman/NavBar/Navbar";
import Footer from "./Components/Comman/Footer/Footer";
import { lazy, Suspense } from "react";

const About = lazy(() => import("./Pages/Comman/About"));
const Premium = lazy(() => import("./Pages/Comman/Premium"));
const Contact = lazy(() => import("./Pages/Comman/Contact"));
const Account = lazy(() => import("./Pages/Comman/Account"));
const Recovery = lazy(() => import("./Pages/Comman/Recovery"));
const PublicApp = () => {
  return (
    <>
      <Navbar />
      <Suspense fallback={<p role="status" className="cc-shell py-6">Loading page…</p>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About/>}/>
          <Route path="/premium" element={<Premium />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/signup" element={<Account signup />} />
          <Route path="/login" element={<Account />} />
          <Route path="/forgot-password" element={<Recovery />} />
          <Route path="/reset-password/:token" element={<Recovery />} />
          <Route path="/admin-signup" element={<Account admin signup />} />
          <Route path="/admin-login" element={<Account admin />} />
        </Routes>
      </Suspense>
      <Footer/>
    </>
  );
};

export default PublicApp;
