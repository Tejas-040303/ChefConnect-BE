import PrivateLocation from "./PrivateLocation";
import { Button, Card, Field, Heading, Modal, Notice } from '../../ui';
import { apiOrigin } from '../../apiOrigin';
import React, { useState } from 'react';
import axios from 'axios';

function AccountSettings({ chef = false }) {
  const settings = apiOrigin + (chef ? '/chef' : '/customer') + '/settings';
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [complaint, setComplaint] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [message, setMessage] = useState('');

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setMessage('New passwords do not match');
      return;
    }
    try {
      const token = sessionStorage.getItem('token');
      await axios.patch(settings + '/password', passwordData, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setMessage('Password updated successfully');
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error) {
      setMessage(error.response?.data?.message || 'Error updating password');
    }
  };

  const handleDeleteRequest = async () => {
    try {
      const token = sessionStorage.getItem('token');
      await axios.post(settings + '/delete-request', {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setMessage('Account deletion request submitted');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Error submitting deletion request');
    }
  };

  const handleComplaintSubmit = async (e) => {
    e.preventDefault();
    try {
      const token = sessionStorage.getItem('token');
      await axios.post(settings + '/complaint', { complaint }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setMessage('Complaint submitted successfully');
      setComplaint('');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Error submitting complaint');
    }
  };

  const handleContactAdmin = async (e) => {
    e.preventDefault();
    try {
      const token = sessionStorage.getItem('token');
      await axios.post(settings + '/contact-admin', { message: contactMessage }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setMessage('Message sent to admin');
      setContactMessage('');
    } catch (error) {
      setMessage(error.response?.data?.message || 'Error sending message');
    }
  };

  return <section className="buyer-settings cc-stack">
    <Heading as="h1">Account settings</Heading>
    <PrivateLocation chef={chef} />
    {message && <Notice>{message}</Notice>}
    <Card>
      <form onSubmit={handlePasswordChange} className="cc-stack">
        <Heading>Change password</Heading>
        {Object.entries({ currentPassword: 'Current password', newPassword: 'New password',
          confirmPassword: 'Confirm new password' }).map(([key, label]) =>
          <Field key={key} label={label} type="password" value={passwordData[key]} required
            autoComplete={key === 'currentPassword' ? 'current-password' : 'new-password'}
            onChange={e => setPasswordData({ ...passwordData, [key]: e.target.value })} />)}
        <Button type="submit">Update Password</Button>
      </form>
    </Card>
    <Card>
      <form onSubmit={handleContactAdmin} className="cc-stack">
        <Heading>Contact admin</Heading>
        <Field as="textarea" label="Your message" value={contactMessage} rows={4}
          onChange={e => setContactMessage(e.target.value)} required />
        <Button type="submit">Send Message</Button>
      </form>
    </Card>
    <Card>
      <form onSubmit={handleComplaintSubmit} className="cc-stack">
        <Heading>Submit a complaint</Heading>
        <Field as="textarea" label="Describe your complaint" value={complaint} rows={4}
          onChange={e => setComplaint(e.target.value)} required />
        <Button type="submit" variant="secondary">Submit Complaint</Button>
      </form>
    </Card>
    <Card className="cc-stack">
      <Heading>Account deletion</Heading>
      <Button variant="danger" onClick={() => setShowModal(true)}>Request Deletion</Button>
      <Modal title="Confirm deletion request" open={showModal} onClose={() => setShowModal(false)}
        footer={<>
          <Button variant="quiet" onClick={() => setShowModal(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => { handleDeleteRequest(); setShowModal(false); }}>Confirm</Button>
        </>}>
        Are you sure you want to request account deletion? This action cannot be undone.
      </Modal>
    </Card>
  </section>;
}

export default AccountSettings;
