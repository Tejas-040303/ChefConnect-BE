import { discovery } from '../../discovery';
import { Button, Card, Field, Heading, Notice } from '../../ui';
import { apiOrigin } from '../../apiOrigin';
import { startSession } from '../../contexts/AuthContext';
import React, { useState, useEffect } from "react";
import axios from "axios";
import { Link, useLocation } from "react-router-dom";
import veganImage from "../../assets/veganImage.jpg";

const Login = () => {
  const [formData, setFormData] = useState({ email: "", password: "" });
  const location = useLocation();
  const intent = discovery(location.search);
  const [role, setRole] = useState(intent.role);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Check for success message from password reset
  useEffect(() => {
    if (location.state?.message) {
      setSuccessMessage(location.state.message);
      // Clear the message from location state
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const handleChange = (e) =>
    setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");
    setSuccessMessage("");

    try {
      const res = await axios.post(apiOrigin + '/comman/auth/login', {
        ...formData,
        role,
      });

      if (res.data?.success === true) {
        startSession(res.data.jwtToken, res.data.user.role === "Chef" ? "/chef/" : intent.destination);
      } else {
        throw new Error(res.data.message || "Invalid credentials");
      }
    } catch (err) {

      setError(err.response?.data?.message || "Invalid credentials");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="px-4 py-8 md:py-14">
      <Card className="mx-auto grid max-w-4xl overflow-hidden p-0 lg:grid-cols-2">
        <div className="relative hidden lg:block">
          <img src={veganImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <div className="cc-stack p-[var(--cc-inset)]">
          <Heading as="h1">{intent.cuisine ? "Find " + intent.cuisine + " chefs" : "Welcome back"}</Heading>
          {error && <Notice tone="danger">{error}</Notice>}
          {successMessage && <Notice tone="success">{successMessage}</Notice>}
          <form onSubmit={handleSubmit} className="cc-stack">
            <Field as="select" label="Account type" value={role}
              onChange={event => setRole(event.target.value)} required>
              <option value="">Select Role</option>
              <option value="Chef">Chef</option>
              <option value="Customer">Customer</option>
            </Field>
            <Field label="Email" type="email" name="email" autoComplete="username"
              value={formData.email} onChange={handleChange} required />
            <Field label="Password" type="password" name="password" autoComplete="current-password"
              value={formData.password} onChange={handleChange} required />
            <Link className="justify-self-end text-sm text-accent underline" to="/forgot-password">Forgot password?</Link>
            <Button type="submit" busy={isLoading}>{isLoading ? "Logging in…" : "Login"}</Button>
          </form>
          <p className="text-sm text-muted">New to ChefConnect? <Link to={"/signup" + intent.suffix} className="text-accent underline">Sign up</Link></p>
          <Link to="/admin-login" className="justify-self-start text-sm text-primary underline">Admin login</Link>
        </div>
      </Card>
    </main>
  );
};

export default Login;
