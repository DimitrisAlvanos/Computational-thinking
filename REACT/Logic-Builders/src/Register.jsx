import { useState } from "react";
import { auth, db } from "./firebase";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  const getFriendlyError = (errorCode) => {
    switch (errorCode) {
      case "auth/email-already-in-use":
        return "This email is already used.";
      case "auth/invalid-email":
        return "Please enter a valid email.";
      case "auth/weak-password":
        return "Password must be at least 6 characters.";
      case "auth/network-request-failed":
        return "Network error. Please try again.";
      default:
        return "Something went wrong. Please try again.";
    }
  };

  const handleRegister = async () => {
    const cleanName = name.trim();
    const cleanEmail = email.trim();

    if (!cleanName || !cleanEmail || !password) {
      setStatus("Please fill in all fields.");
      return;
    }

    if (password.length < 6) {
      setStatus("Password must be at least 6 characters.");
      return;
    }

    try {
      setLoading(true);
      setStatus("");

      const userCred = await createUserWithEmailAndPassword(
        auth,
        cleanEmail,
        password
      );

      const uid = userCred.user.uid;

      await setDoc(doc(db, "users", uid), {
        name: cleanName,
        email: cleanEmail,
        role: "student",
        active: true,
        createdAt: Date.now(),
      });

      await signOut(auth);

      setStatus("Student account created. Redirecting to login...");

      setTimeout(() => {
        window.location.href = "/login";
      }, 1000);
    } catch (err) {
      console.error(err);
      setStatus(getFriendlyError(err.code));
    } finally {
      setLoading(false);
    }
  };

  const goToLogin = () => {
    window.location.href = "/login";
  };

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <div style={styles.header}>
          <h1 style={styles.title}>Create account</h1>
          <p style={styles.subtitle}>Register as a student to access your assigned activities.</p>
        </div>

        <div style={styles.form}>
          <label style={styles.label}>Full Name</label>
          <input
            style={styles.input}
            type="text"
            placeholder="Enter your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <label style={styles.label}>Email</label>
          <input
            style={styles.input}
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label style={styles.label}>Password</label>
          <div style={styles.passwordRow}>
            <input
              style={styles.passwordInput}
              type={showPassword ? "text" : "password"}
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleRegister();
              }}
            />
            <button
              type="button"
              style={styles.showButton}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <button
            style={{
              ...styles.createButton,
              opacity: loading ? 0.65 : 1,
              cursor: loading ? "not-allowed" : "pointer",
            }}
            onClick={handleRegister}
            disabled={loading}
          >
            {loading ? "Creating account..." : "Create student account"}
          </button>

          {status && <div style={styles.status}>{status}</div>}
        </div>

        <div style={styles.footer}>
          <span>Already have an account?</span>
          <button style={styles.loginButton} onClick={goToLogin}>
            Back to login
          </button>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    width: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f4f4f5",
    padding: "24px",
    boxSizing: "border-box",
    fontFamily:
      "Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },

  card: {
    width: "100%",
    maxWidth: "430px",
    backgroundColor: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
    padding: "34px",
    boxSizing: "border-box",
    boxShadow: "0 18px 45px rgba(0, 0, 0, 0.08)",
  },

  header: {
    marginBottom: "28px",
    textAlign: "left",
  },

  title: {
    margin: "0 0 8px",
    fontSize: "28px",
    fontWeight: "700",
    color: "#111827",
    letterSpacing: "-0.03em",
  },

  subtitle: {
    margin: 0,
    color: "#6b7280",
    fontSize: "14px",
    lineHeight: 1.5,
  },

  form: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },

  label: {
    fontSize: "13px",
    fontWeight: "600",
    color: "#374151",
    marginTop: "6px",
  },

  input: {
    width: "100%",
    padding: "13px 14px",
    borderRadius: "10px",
    border: "1px solid #d1d5db",
    backgroundColor: "#ffffff",
    color: "#111827",
    outline: "none",
    fontSize: "14px",
    boxSizing: "border-box",
  },

  passwordRow: {
    display: "flex",
    alignItems: "center",
    border: "1px solid #d1d5db",
    borderRadius: "10px",
    backgroundColor: "#ffffff",
    overflow: "hidden",
  },

  passwordInput: {
    flex: 1,
    padding: "13px 14px",
    border: "none",
    outline: "none",
    color: "#111827",
    fontSize: "14px",
    backgroundColor: "transparent",
  },

  showButton: {
    border: "none",
    borderLeft: "1px solid #e5e7eb",
    backgroundColor: "#f9fafb",
    color: "#374151",
    padding: "13px 14px",
    cursor: "pointer",
    fontWeight: "600",
  },

  createButton: {
    marginTop: "18px",
    width: "100%",
    padding: "13px 16px",
    borderRadius: "10px",
    border: "1px solid #111827",
    backgroundColor: "#111827",
    color: "#ffffff",
    fontSize: "15px",
    fontWeight: "700",
  },

  status: {
    marginTop: "14px",
    padding: "12px 13px",
    borderRadius: "10px",
    backgroundColor: "#f9fafb",
    border: "1px solid #e5e7eb",
    color: "#374151",
    fontSize: "14px",
    lineHeight: 1.4,
  },

  footer: {
    marginTop: "24px",
    paddingTop: "18px",
    borderTop: "1px solid #e5e7eb",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "8px",
    color: "#6b7280",
    fontSize: "14px",
  },

  loginButton: {
    border: "none",
    backgroundColor: "transparent",
    color: "#111827",
    fontWeight: "700",
    cursor: "pointer",
    padding: 0,
  },
};
