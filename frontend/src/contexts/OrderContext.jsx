import { apiOrigin } from '../apiOrigin';
import { useAuth } from './AuthContext';
import React, { createContext, useState, useEffect, useContext } from "react";
import axios from "axios";
import WebSocketService from './WebSocketService';

const OrderContext = createContext();

export const useOrders = () => useContext(OrderContext);

export const OrderProvider = ({ children }) => {
  const { user, token } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loadState, setLoadState] = useState("loading");
  const [now, setNow] = useState(new Date());
  const [isConnected, setIsConnected] = useState(false);
  
  // Get WebSocket service instance
  const wsService = WebSocketService.getInstance();

  useEffect(() => {
    // Timer for countdown
    const timer = setInterval(() => {
      setNow(new Date());
      setOrders(prev => prev.some(o => Date.parse(o.timerExpiry) <= Date.now())
        ? prev.filter(o => Date.parse(o.timerExpiry) > Date.now()) : prev);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setOrders([]);
    setLoadState("loading");
    if (!token || user?.role !== 'Chef') return;

    // Socket alerts never carry allergy details. Fetch the private queue and
    // discard stale responses when a series, reconnect or session change races it.
    let controller;
    let refresh;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const { data } = await axios.get(apiOrigin + '/chef/customerorder/', {
          headers: { Authorization: `Bearer ${token}` }, signal,
        });
        if (signal.aborted) return;
        setOrders(data.orders.filter(order => Date.parse(order.timerExpiry) > Date.now()));
        setLoadState("ready");
      } catch {
        if (!signal.aborted) setLoadState("failed");
      }
    };
    setIsConnected(wsService.getConnectionStatus());
    load();
    const stop = wsService.addListener(event => {
      if (event.type === 'CONNECT') setIsConnected(true);
      if (event.type === 'DISCONNECT' || event.type === 'ERROR') setIsConnected(false);
      if (event.type === 'ORDER_UPDATE' && event.order && event.order.status !== 'Pending') {
        setOrders(prev => prev.filter(o => o._id !== event.order._id));
      }
      if (['CONNECT', 'NEW_ORDER', 'ORDER_UPDATE'].includes(event.type)) {
        controller?.abort();
        clearTimeout(refresh);
        refresh = setTimeout(load, 50);
      }
    });
    return () => {
      stop();
      clearTimeout(refresh);
      controller?.abort();
    };
  }, [user?.role, token, wsService]);

  const handleAccept = async (orderId, dietaryAcknowledged) => {
    try {
      await axios.put(
        `${apiOrigin}/chef/customerorder/accept/${orderId}`,
        { dietaryAcknowledged },
        { headers: { Authorization: `Bearer ${sessionStorage.getItem("token")}` } }
      );
      setOrders((prev) => prev.filter((order) => order._id !== orderId));
      return true;
    } catch (error) {
      return false;
    }
  };

  const handleReject = async (orderId) => {
    try {
      await axios.put(
        `${apiOrigin}/chef/customerorder/reject/${orderId}`,
        {},
        { headers: { Authorization: `Bearer ${sessionStorage.getItem("token")}` } }
      );
      setOrders((prev) => prev.filter((order) => order._id !== orderId));
      return true;
    } catch (error) {
      return false;
    }
  };

  const calculateTimeLeft = (timerExpiry) => {
    const expiry = new Date(timerExpiry);
    const difference = expiry - now;
    
    if (difference <= 0) {
      return "Expired";
    }
    
    const minutes = Math.floor((difference / 1000 / 60) % 60);
    const seconds = Math.floor((difference / 1000) % 60);
    return `${minutes}m ${seconds}s`;
  };

  return (
    <OrderContext.Provider
      value={{
        orders,
        handleAccept,
        handleReject,
        calculateTimeLeft,
        loadState,
        isConnected
      }}
    >
      {children}
    </OrderContext.Provider>
  );
};

export default OrderContext;