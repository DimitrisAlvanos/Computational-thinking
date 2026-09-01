import { useEffect } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

export default function StudentHome() {
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }

      const snap = await getDoc(doc(db, "users", user.uid));

      if (!snap.exists()) {
        await signOut(auth);
        window.location.href = "/login";
        return;
      }

      if (snap.data().role !== "student") {
        window.location.href = "/teacher-dashboard";
      }
    });

    return () => unsub();
  }, []);

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  return (
    <div style={styles.page}>
      <div style={styles.overlay}>
        <button style={styles.logoutBtn} onClick={handleLogout}>
          Logout
        </button>

        <div style={styles.card}>
          <h1 style={styles.title}>Logic Builders</h1>
          <p style={styles.subtitle}>
            Welcome student! Choose what you want to do.
          </p>

          <div style={styles.buttons}>
            <button
              style={styles.primaryBtn}
              onClick={() =>
                (window.location.href = "/student-tasks")
              }
            >
              🎮 My Activities
            </button>

            <button
              style={styles.secondaryBtn}
              onClick={() =>
                (window.location.href = "/student-classes")
              }
            >
              🏫 My Classes
            </button>

            <button
              style={styles.lightBtn}
              onClick={() =>
                (window.location.href =
                  "/student-announcements")
              }
            >
              📢 Announcements
            </button>
          </div>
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
    position: "relative",
  },
  logoutBtn: {
    position: "absolute",
    top: "25px",
    right: "30px",
    background: "#111827",
    color: "white",
    border: "none",
    padding: "10px 18px",
    borderRadius: "999px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  card: {
    width: "420px",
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
    marginBottom: "30px",
    color: "#4b5563",
  },
  buttons: {
    display: "grid",
    gap: "14px",
  },
  primaryBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "14px",
    borderRadius: "14px",
    cursor: "pointer",
    fontSize: "16px",
    fontWeight: "bold",
  },
  secondaryBtn: {
    background: "#16a34a",
    color: "white",
    border: "none",
    padding: "14px",
    borderRadius: "14px",
    cursor: "pointer",
    fontSize: "16px",
    fontWeight: "bold",
  },
  lightBtn: {
    background: "#f97316",
    color: "white",
    border: "none",
    padding: "14px",
    borderRadius: "14px",
    cursor: "pointer",
    fontSize: "16px",
    fontWeight: "bold",
  },
};
