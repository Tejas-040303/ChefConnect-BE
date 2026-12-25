import { live } from '../../contexts/WebSocketService';
import React, { useState, useEffect } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import '../../public.css';
import '../Customer/customer.css';
import './chef.css';
import LeftNavBar from '../../Components/Chef/LeftNavBar';
import AccountSettings from '../../Components/Shared/AccountSettings';
import ChatPage from '../../Components/Shared/ChatPage';
import ChefProfile from './ChefProfile';
import Home from "../../Components/Chef/Home";
import DashBoard from "../../Components/Chef/DashBoard";
import Order from "../../Components/Chef/Order";
import History from "../../Components/Chef/History";
import ChefDashboardProfile from "../../Components/Chef/ChefDashboardProfile";
import ChefTraining  from "../../Components/Chef/ChefTraining";
import PaymentVerificationPopup from "../../Components/Chef/PaymentVerificationPopup";

export default function ChefHome() {
  const { pathname } = useLocation();
  const [paymentNotification, setPaymentNotification] = useState(null);
  useEffect(() => {
    document.title = 'Chef | ChefConnect';
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => live.addListener(data => {
    if (data.type === 'PAYMENT_NOTIFICATION') setPaymentNotification(data.order);
    if (data.type === 'CONNECT') setPaymentNotification(null);
    if (data.type === 'ORDER_UPDATE' && data.order?.paymentStatus !== 'Awaiting Verification')
      setPaymentNotification(prev => prev?._id === data.order?._id ? null : prev);
  }), []);

  return <div className="cc-customer cc-chef">
    <LeftNavBar />
    <main id="main-content" tabIndex={-1} className="cc-shell">
      <Routes>
        <Route path="/chef-profile" element={<ChefProfile />} />
        <Route path="/dashboard" element={<DashBoard />} />
        <Route path="/order" element={<Order />} />
        <Route path="/history" element={<History />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/training" element={<ChefTraining />} />
        <Route path="/profile" element={<ChefDashboardProfile />} />
        <Route path="/setting" element={<AccountSettings chef />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </main>
    {paymentNotification && <PaymentVerificationPopup payment={paymentNotification}
      onClose={() => setPaymentNotification(null)} />}
  </div>;
}
