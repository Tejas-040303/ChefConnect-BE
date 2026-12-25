import { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import '../../public.css';
import './customer.css';
import Home from '../../Components/Customer/Home';
import CustomerDashboard from '../../Components/Customer/CustomerDashboard';
import ChefCollaborations from '../../Components/Customer/ChefCollaborations';
import ChefCompleteDetails from '../../Components/Customer/ChefCompleteDetails';
import BookThisChef from '../../Components/Customer/BookThisChef';
import BookingConfirmation from '../../Components/Customer/BookingConfirmation';
import Payment from '../../Components/Customer/Payment';
import BookingDetails from '../../Components/Customer/BookingDetails';
import Bookings from '../../Components/Customer/Bookings';
import OrderHistoryDetails from '../../Components/Customer/OrderHistoryDetails';
import ChatPage from '../../Components/Shared/ChatPage';
import AccountSettings from "../../Components/Shared/AccountSettings";
import CustomerProfile from "../../Components/Customer/CustomerProfile";
import AccountNav from '../../Components/Shared/AccountNav';

export default function CustomerHome() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = 'Customer | ChefConnect';
  }, [pathname]);

  return <div className="cc-customer">
    <AccountNav />
    <main id="main-content" tabIndex={-1} className="cc-shell">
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
    </main>
  </div>;
}
