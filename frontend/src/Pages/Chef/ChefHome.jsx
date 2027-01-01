import { live } from '../../contexts/WebSocketService';
import React, { useState, useEffect } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import '../../public.css';
import '../Customer/customer.css';
import './chef.css';
import useTeams from '../../Components/Chef/useTeams';
import LeftNavBar from '../../Components/Chef/LeftNavBar';
import Home from "../../Components/Chef/Home";
import PaymentVerificationPopup from "../../Components/Chef/PaymentVerificationPopup";
import { lazy, Suspense } from "react";

const AccountSettings = lazy(() => import('../../Components/Shared/AccountSettings'));
const ChatPage = lazy(() => import('../../Components/Shared/ChatPage'));
const ChefProfile = lazy(() => import('./ChefProfile'));
const Teams = lazy(() => import('../../Components/Chef/Teams'));
const DashBoard = lazy(() => import("../../Components/Chef/DashBoard"));
const Order = lazy(() => import("../../Components/Chef/Order"));
const History = lazy(() => import("../../Components/Chef/History"));
const ChefDashboardProfile = lazy(() => import("../../Components/Chef/ChefDashboardProfile"));
const ChefTraining = lazy(() => import("../../Components/Chef/ChefTraining"));

export default function ChefHome() {
  const { pathname } = useLocation();
  const teams = useTeams(pathname === '/chef/teams');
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
    <LeftNavBar teams={teams.data} />
    <main id="main-content" tabIndex={-1} className="cc-shell">
      <Suspense fallback={<p role="status" className="cc-shell py-6">Loading page…</p>}>
        <Routes>
          <Route path="/chef-profile" element={<ChefProfile />} />
          <Route path="/dashboard" element={<DashBoard />} />
          <Route path="/teams" element={<Teams {...teams} />} />
          <Route path="/order" element={<Order />} />
          <Route path="/history" element={<History />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/training" element={<ChefTraining />} />
          <Route path="/profile" element={<ChefDashboardProfile />} />
          <Route path="/setting" element={<AccountSettings chef />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </Suspense>
    </main>
    {paymentNotification && <PaymentVerificationPopup payment={paymentNotification}
      onClose={() => setPaymentNotification(null)} />}
  </div>;
}
