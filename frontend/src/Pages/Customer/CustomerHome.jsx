import { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import '../../public.css';
import './customer.css';
import Home from '../../Components/Customer/Home';
import AccountNav from '../../Components/Shared/AccountNav';
import { lazy, Suspense } from "react";

const CustomerDashboard = lazy(() => import('../../Components/Customer/CustomerDashboard'));
const ChefCollaborations = lazy(() => import('../../Components/Customer/ChefCollaborations'));
const ChefCompleteDetails = lazy(() => import('../../Components/Customer/ChefCompleteDetails'));
const BookThisChef = lazy(() => import('../../Components/Customer/BookThisChef'));
const BookingConfirmation = lazy(() => import('../../Components/Customer/BookingConfirmation'));
const Payment = lazy(() => import('../../Components/Customer/Payment'));
const BookingDetails = lazy(() => import('../../Components/Customer/BookingDetails'));
const Bookings = lazy(() => import('../../Components/Customer/Bookings'));
const OrderHistoryDetails = lazy(() => import('../../Components/Customer/OrderHistoryDetails'));
const ChatPage = lazy(() => import('../../Components/Shared/ChatPage'));
const AccountSettings = lazy(() => import("../../Components/Shared/AccountSettings"));
const CustomerProfile = lazy(() => import("../../Components/Customer/CustomerProfile"));

export default function CustomerHome() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = 'Customer | ChefConnect';
  }, [pathname]);

  return <div className="cc-customer">
    <AccountNav />
    <main id="main-content" tabIndex={-1} className="cc-shell">
      <Suspense fallback={<p role="status" className="cc-shell py-6">Loading page…</p>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/dashboard" element={<CustomerDashboard />} />
          <Route path="/collaborations" element={<ChefCollaborations />} />
          <Route path="/ChefCompleteDetails/:id" element={<ChefCompleteDetails />} />
          <Route path="/BookThisChef/:id" element={<BookThisChef />} />
          <Route path="/booking-confirmation/:id" element={<BookingConfirmation />} />
          <Route path="/payment/:id" element={<Payment />} />
          <Route path="/booking/:id" element={<BookingDetails />} />
          <Route path="/bookings" element={<Bookings />} />
          <Route path="/order-history" element={<OrderHistoryDetails />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/profile" element={<CustomerProfile />} />
          <Route path="/settings" element={<AccountSettings />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </Suspense>
    </main>
  </div>;
}
