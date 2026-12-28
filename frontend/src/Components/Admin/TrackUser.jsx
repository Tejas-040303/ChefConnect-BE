import IdentityReview from "./IdentityReview";
import { useSearchParams } from "react-router-dom";
import React, { useEffect, useState } from "react";
import adminApi from '../../adminApi';

function TrackUser() {
  const [users, setUsers] = useState([]);
  const [identityFilter, setIdentityFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedChef, setExpandedChef] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    adminApi.get('/track-user').then(({ data }) => setUsers(data))
      .catch(() => setError('Failed to fetch users.'))
      .finally(() => setLoading(false));
  }, []);

  const [params, setParams] = useSearchParams();
  const pending = params.get("verification") === "pending";
  const filteredUsers = users.filter(user =>
    (!identityFilter || (identityFilter === 'appeals' ? user.identity?.appealed : user.identity?.state === identityFilter)) &&
    (!pending || (user.role === "Chef" && user.status === "active" && user.isVerified === false)) &&
    [user.name, user.email, user.role, user.address, user.status].some(value =>
      String(value || '').toLowerCase().includes(searchQuery.trim().toLowerCase())));

  const update = async (id, path, data) => {
    setBusy(true);
    setError('');
    try {
      const result = await adminApi.patch('/track-user/' + path, data);
      setUsers(previous => previous.map(user => user._id === id ? { ...user, ...result.data } : user));
    } catch {
      setError('Could not update this account. Refresh to check its current status.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <p className="text-center">Loading...</p>;


  return (
    <div className="admin-work">
      <h1 className="cc-heading">User management</h1>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="admin-search">
        {users.some(user => user.identity) && <select aria-label="Identity queue" value={identityFilter}
          onChange={event => setIdentityFilter(event.target.value)}>
          <option value="">All identity states</option>
          {['pending','duplicate','rejected','approved','suspended','expired','appeals'].map(state =>
            <option key={state} value={state}>{state}</option>)}
        </select>}
        <label>
          <input type="checkbox" checked={pending}
            onChange={event => setParams(event.target.checked ? { verification: "pending" } : {})} />
          Awaiting verification
        </label>
        <div className="relative">
          <input
            type="text"
            aria-label="Search users" placeholder="Search name, role, email or location"
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            className="w-full px-4 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 pl-10"
          />
          <span className="absolute left-3 top-2.5 text-gray-400">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </span>
        </div>
      </div>
      <div className="admin-table" role="region" aria-label="User management records" tabIndex={0}>
        <table className="min-w-full bg-white border border-gray-200 divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Name
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Email
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Role
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Status
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filteredUsers.length > 0 ? (
              filteredUsers.map((user, index) => (
                <React.Fragment key={user._id}>
                  <tr className={index % 2 === 0 ? "bg-gray-50" : "bg-white"}>
                    <td data-label="Name" className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {user.name}
                    </td>
                    <td data-label="Email" className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {user.email}
                    </td>
                    <td data-label="Role" className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {user.role}
                    </td>
                    <td data-label="Status" className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      <div className="flex items-center space-x-2">
                        <span className="capitalize">{user.status}</span>
                        <span
                          className={`px-2 py-1 text-xs rounded-full ${
                            user.isVerified
                              ? "bg-green-100 text-green-800"
                              : "bg-yellow-100 text-yellow-800"
                          }`}
                        >
                          {user.isVerified ? "Verified" : "Unverified"}
                        </span>
                        {user.role === "Chef" && user.status === "active" && (
                          <span
                            className={`px-2 py-1 text-xs rounded-full ${
                              user.isAvailable
                                ? "bg-blue-100 text-blue-800"
                                : "bg-red-100 text-red-800"
                            }`}
                          >
                            {user.isAvailable ? "Available" : "Unavailable"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td data-label="Actions" className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 space-x-2">
                      <button disabled={busy} className="px-3 py-1 border rounded-md"
                        onClick={() => update(user._id, user._id + '/status',
                          { status: user.status === 'active' ? 'suspended' : 'active' })}>
                        {user.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                      {user.role === 'Chef' && (
                      <button
                        disabled={busy || user.status !== 'active'}
                        onClick={() => update(user._id, 'toggle-verification/' + user._id, { isVerified: !user.isVerified })}
                        className={`px-3 py-1 text-white rounded-md ${
                          user.isVerified
                            ? "bg-purple-500 hover:bg-purple-600"
                            : "bg-yellow-500 hover:bg-yellow-600"
                        }`}
                      >
                        {user.isVerified ? "Unverify" : "Verify"}
                      </button>)}

                      {user.role === "Chef" && (
                        <>
                          <button
                            disabled={busy || user.status !== 'active'}
                            onClick={() => update(user._id, 'toggle-availability/' + user._id, { isAvailable: !user.isAvailable })}
                            className={`px-3 py-1 text-white rounded-md ${
                              user.isAvailable
                                ? "bg-green-500 hover:bg-green-600"
                                : "bg-red-500 hover:bg-red-600"
                            }`}
                          >
                            {user.isAvailable ? "Set Unavailable" : "Set Available"}
                          </button>
                          
                          <button
                            onClick={() =>
                              setExpandedChef(
                                expandedChef === user._id ? null : user._id
                              )
                            }
                            className="text-blue-600 hover:text-blue-800 font-medium"
                          >
                            {expandedChef === user._id ? "Hide" : "Details"}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                  {expandedChef === user._id && user.role === "Chef" && (
                    <tr>
                      <td colSpan="5" className="px-6 py-4">
                        <div className="bg-white shadow-md rounded-lg p-4">
                          <h3 className="text-lg font-medium text-gray-900 mb-2">
                            Chef Details
                          </h3>
                          {user.identity && <IdentityReview user={user} onRefresh={async () => {
                            const { data } = await adminApi.get("/track-user");
                            setUsers(data);
                          }} />}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <p className="text-sm text-gray-600">
                                <strong>Specialties:</strong>{" "}
                                {user.specialties?.join(", ") || "N/A"}
                              </p>
                              <p className="text-sm text-gray-600">
                                <strong>Experience:</strong>{" "}
                                {user.experience
                                  ? `${user.experience} years`
                                  : "N/A"}
                              </p>
                              <p className="text-sm text-gray-600">
                                <strong>Address:</strong> {user.address || "N/A"}
                              </p>
                            </div>
                            <div>
                              <p className="text-sm text-gray-600">
                                <strong>Verification Status:</strong>{" "}
                                <span
                                  className={
                                    user.isVerified
                                      ? "text-green-500"
                                      : "text-yellow-500"
                                  }
                                >
                                  {user.isVerified
                                    ? "Verified"
                                    : "Pending Verification"}
                                </span>
                              </p>
                              <p className="text-sm text-gray-600">
                                <strong>Availability:</strong>{" "}
                                <span
                                  className={
                                    user.isAvailable
                                      ? "text-blue-500"
                                      : "text-red-500"
                                  }
                                >
                                  {user.isAvailable ? "Available" : "Unavailable"}
                                </span>
                              </p>
                              <p className="text-sm text-gray-600">
                                <strong>Bio:</strong> {user.bio || "N/A"}
                              </p>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))
            ) : (
              <tr>
                <td
                  colSpan="5"
                  className="px-6 py-4 text-center text-gray-500"
                >
                  No users found matching your search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default TrackUser;