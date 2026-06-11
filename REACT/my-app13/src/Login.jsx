import { useState, useEffect } from "react";
import { auth, db } from "./firebase";
import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleLogin = async () => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) return;

      const snap = await getDoc(doc(db, "users", user.uid));

      if (!snap.exists()) {
        setError("User profile not found in Firestore.");
        return;
      }

      const role = snap.data().role;

      if (role === "student") {
        window.location.href = "/student";
      } else if (role === "teacher") {
        window.location.href = "/teacher-dashboard";
      } else if (role === "admin") {
        window.location.href = "/admin-dashboard";
      } else {
        setError("Unknown role type.");
      }
    });

    return () => unsub();
  }, []);

  return (
    <div style={styles.page}>
      <div style={styles.overlay}>
        <div style={styles.card}>
          <h1 style={styles.title}>Logic Builders</h1>
          <p style={styles.subtitle}>Sign in to continue</p>

          <input
            style={styles.input}
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <input
            style={styles.input}
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <button style={styles.primaryBtn} onClick={handleLogin}>
            Login
          </button>

          {error && <p style={styles.error}>{error}</p>}

          <p style={styles.registerText}>
            Don't have an account?{" "}
            <a style={styles.link} href="/register">
              Register here
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    width: "100%",
    height: "100vh",
    overflow: "hidden",
    backgroundImage: "url('/background.jpg')",
    backgroundSize: "cover",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "center",
  },
  overlay: {
    width: "100%",
    height: "100%",
    background: "rgba(0, 0, 0, 0.45)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    width: "min(420px, 90vw)",
    boxSizing: "border-box",
    background: "rgba(255, 255, 255, 0.92)",
    padding: "35px",
    borderRadius: "24px",
    boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
    textAlign: "center",
    color: "#1f2937",
  },
  title: {
    fontSize: "38px",
    marginBottom: "10px",
  },
  subtitle: {
    fontSize: "16px",
    marginBottom: "25px",
    color: "#4b5563",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "14px",
    marginBottom: "14px",
    borderRadius: "14px",
    border: "1px solid #d1d5db",
    fontSize: "15px",
  },
  primaryBtn: {
    width: "100%",
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "14px",
    borderRadius: "14px",
    cursor: "pointer",
    fontSize: "16px",
    fontWeight: "bold",
    marginTop: "5px",
  },
  error: {
    color: "#dc2626",
    fontWeight: "bold",
    marginTop: "15px",
  },
  registerText: {
    marginTop: "20px",
    color: "#4b5563",
  },
  link: {
    color: "#2563eb",
    fontWeight: "bold",
  },
};