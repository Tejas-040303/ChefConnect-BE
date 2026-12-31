import adminApi, { logoutAdmin } from '../../adminApi';
import React from "react";
import { Routes, Route, Link, NavLink, useLocation } from "react-router-dom";
import { ChefHat, ArrowUpRight, RefreshCw, LogOut, BadgeCheck, Inbox, MessagesSquare, Mail, GraduationCap, Receipt } from "lucide-react";
import "./admin.css";
import { lazy, Suspense } from "react";

const ExpenseSheet = lazy(() => import("../../Components/Admin/ExpenseSheet"));
const Queries = lazy(() => import("../../Components/Admin/Queries"));
const TrackOrder = lazy(() => import("../../Components/Admin/TrackOrder"));
const TrackUser = lazy(() => import("../../Components/Admin/TrackUser"));
const ChefTrainingRequest = lazy(() => import("../../Components/Admin/ChefTrainingRequest"));
const UserConcerns = lazy(() => import("../../Components/Admin/UserConcerns"));

const sections = [
  ['track-user', 'Track User', TrackUser],
  ['track-order', 'Track Order', TrackOrder],
  ['expense-sheet', 'Expense Sheet', ExpenseSheet],
  ['chef-training', 'Chef Training', ChefTrainingRequest],
  ['queries', 'Queries', Queries],
  ['user-concerns', 'Complaints', UserConcerns],
];

const queues = [
  ['awaitingVerification', 'Awaiting verification', 'track-user?verification=pending', BadgeCheck],
  ['openComplaints', 'Open complaints', 'user-concerns', Inbox],
  ['unansweredMessages', 'Unanswered messages', 'user-concerns?tab=messages', MessagesSquare],
  ['openEnquiries', 'Open enquiries', 'queries', Mail],
  ['pendingTraining', 'Pending training', 'chef-training', GraduationCap],
  ['pendingExpenses', 'Pending expenses', 'expense-sheet', Receipt],
];

function Operations() {
  const [stats, setStats] = React.useState(null);
  const [state, setState] = React.useState('loading');
  const [revision, refresh] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    adminApi.get('/stats', { signal: controller.signal }).then(({ data }) => {
      setStats(data);
      setState('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setState('failed');
    });
    return () => controller.abort();
  }, [revision]);

  const { total, positive } = stats?.satisfaction ?? {};
  return <section className="ops" aria-label="Admin operations">
    <div className="ops-title">
      <h1 className="cc-heading">Operations overview</h1>
      <button disabled={state === 'loading'} onClick={refresh}>
        <RefreshCw size={16}/> Refresh counts
      </button>
    </div>
    {state === 'failed' && <p role="alert">Counts unavailable. {stats && 'Showing previous counts.'} Try refreshing.</p>}
    {state === 'loading' && <p role="status">Loading counts…</p>}
    {stats && <>
      <h2>Needs attention</h2>
      {stats.openVisitCases > 0 && <Link className="cc-card block my-4 underline" to="/admin/track-order">
        Visit support · {stats.openVisitCases} open · {stats.urgentVisitCases} safety alerts · {stats.overdueVisitCases} overdue
      </Link>}
      <div className="ops-grid">
        {queues.map(([key, label, path, Icon]) =>
          <Link key={key} to={'/admin/' + path}>
            <Icon size={22}/><span>{label}</span><strong>{stats[key]}</strong>
            <ArrowUpRight size={18}/>
          </Link>)}
      </div>
      <h2>Platform activity</h2>
      <dl>
        <div><dt>Active customers</dt><dd>{stats.activeCustomers}</dd></div>
        <div><dt>Active chefs</dt><dd>{stats.activeChefs}</dd></div>
        <div><dt>Confirmed orders</dt><dd>{stats.confirmedOrders}</dd></div>
        <div><dt>Completed orders</dt><dd>{stats.completedOrders ?? '—'}</dd></div>
        <div className="ops-satisfaction">
          <dt>Customer satisfaction</dt>
          <dd>{total > 0 ? <>
            {Math.round(100 * positive / total)}%
            <small>{positive} of {total} rated 4 or 5 stars</small>
          </> : <small>{total === 0 ? 'No ratings yet' : 'Unavailable'}</small>}</dd>
        </div>
      </dl>
    </>}
  </section>;
}

export default function AdminHome() {
  const { pathname } = useLocation();
  React.useEffect(() => {
    const section = sections.find(([path]) => pathname === '/admin/' + path);
    document.title = (section?.[1] ?? 'Overview') + ' | Admin | ChefConnect';
    window.scrollTo(0, 0);
  }, [pathname]);
  return <div className="cc-admin">
    <header>
      <div>
        <Link className="cc-heading" to="/admin"><ChefHat/> ChefConnect</Link>
        <span>Admin</span>
        <button onClick={logoutAdmin}><LogOut size={17}/> Logout</button>
      </div>
      <nav aria-label="Administration">
        <Link to="/admin" aria-current={pathname.replace(/\/$/, "") === "/admin" ? "page" : undefined}>Overview</Link>
        {sections.map(([path, label]) => <NavLink key={path} to={'/admin/' + path}>{label}</NavLink>)}
      </nav>
    </header>
    <main id="main-content" tabIndex={-1}>
      <Suspense fallback={<p role="status" className="cc-shell py-6">Loading page…</p>}>
        <Routes>
          <Route index element={<Operations/>}/>
          {sections.map(([path, , Page]) => <Route key={path} path={path} element={<Page/>}/>)}
        </Routes>
      </Suspense>
    </main>
  </div>;
}
