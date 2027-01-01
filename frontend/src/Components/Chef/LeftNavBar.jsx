import { logout as handleLogout } from '../../contexts/AuthContext';
import React, { useState, useEffect } from "react";
import { ChefHat, ChevronLeft, UsersRound } from 'lucide-react';
import { NavLink } from "react-router-dom";
import {
  MdHome,
  MdSpaceDashboard,
  MdRestaurantMenu,
  MdReceiptLong,
  MdGroups,
  MdSchool,
  MdAccountCircle,
  MdTune,
  MdExitToApp
} from "react-icons/md";

const navItems = [
  { path: "/chef/", icon: MdHome, label: "Home" },
  { path: "/chef/dashboard", icon: MdSpaceDashboard, label: "Dashboard" },
  { path: "/chef/order", icon: MdRestaurantMenu, label: "Order" },
  { path: "/chef/teams", icon: UsersRound, label: "Teams" },
  { path: "/chef/history", icon: MdReceiptLong, label: "History" },
  { path: "/chef/chat", icon: MdGroups, label: "Community" },
  { path: "/chef/training", icon: MdSchool, label: "Training" },
  { path: "/chef/profile", icon: MdAccountCircle, label: "Profile" },
  { path: "/chef/setting", icon: MdTune, label: "Settings" },
];

const narrow = '(max-width: 60rem)';

export default function LeftNavBar({ teams }) {
  const invitations = teams?.teams.filter(t => t.invited).length || 0;
  const items = teams && teams.mode !== 'off' ? navItems : navItems.filter(item => item.label !== 'Teams');
  const [collapsed, setCollapsed] = useState(() => window.matchMedia(narrow).matches);
  useEffect(() => {
    const screen = window.matchMedia(narrow);
    const resize = () => setCollapsed(screen.matches);
    screen.addEventListener('change', resize);
    return () => screen.removeEventListener('change', resize);
  }, []);

  function closeOnMobile() {
    if (window.matchMedia(narrow).matches) setCollapsed(true);
  }

  return <nav className="chef-sidebar" aria-label="Chef" data-collapsed={collapsed}
    onKeyDown={event => { if (event.key === 'Escape') setCollapsed(true); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closeOnMobile(); }}>
    <div className="chef-sidebar-head">
      {!collapsed && <span><ChefHat aria-hidden="true" />ChefConnect</span>}
      <button className="chef-toggle" aria-label="Toggle sidebar" aria-expanded={!collapsed}
        aria-controls="chef-links" onClick={() => setCollapsed(value => !value)}>
        {collapsed ? '›' : <ChevronLeft aria-hidden="true" />}
      </button>
    </div>
    <ul id="chef-links">
      {items.map(({ path, label, icon: Icon }) => <li key={path} className={path === "/chef/profile" ? "chef-account-start" : undefined}>
        <NavLink to={path} end aria-label={label} title={label} onClick={closeOnMobile}>
          <Icon aria-hidden="true" /><span>{label}{label === 'Teams' && invitations > 0 && ' (' + invitations + ')'}</span>
        </NavLink>
      </li>)}
    </ul>
    <button onClick={handleLogout} aria-label="Logout" title="Logout">
      <MdExitToApp aria-hidden="true" /><span>Logout</span>
    </button>
  </nav>;
}
