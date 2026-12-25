import './public.css';
import React from "react";
import { Routes, Route } from "react-router-dom";

import Home from "./Pages/Comman/Home";
import About from "./Pages/Comman/About";
import Premium from "./Pages/Comman/Premium";
import Contact from "./Pages/Comman/Contact";
import Account from "./Pages/Comman/Account";
import Recovery from "./Pages/Comman/Recovery";
import Navbar from "../src/Components/Comman/NavBar/Navbar";
import Footer from "./Components/Comman/Footer/Footer";
const PublicApp = () => {
  return (
    <>
      <Navbar />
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
      <Footer/>
    </>
  );
};

export default PublicApp;
