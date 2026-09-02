import { useEffect, useState } from "react";
import { auth, db, firebaseConfig } from "./firebase";
import {
  onAuthStateChanged,
  signOut,
  getAuth,
  createUserWithEmailAndPassword,
} from "firebase/auth";
import { initializeApp, deleteApp } from "firebase/app";
import {
  collection,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "firebase/firestore";

export default function AdminDashboard() {
  const [adminName, setAdminName] = useState("");
  const [users, setUsers] = useState([]);
  const [status, setStatus] = useState("");

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("student");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }

      const snap = await getDoc(doc(db, "users", user.uid));

      if (!snap.exists() || snap.data().role !== "admin") {
        window.location.href = "/login";
        return;
      }

      setAdminName(snap.data().name);
      loadUsers();
    });

    return () => unsub();
  }, []);

  const loadUsers = async () => {
    const snapshot = await getDocs(collection(db, "users"));
    const list = [];

    snapshot.forEach((docSnap) => {
      list.push({
        id: docSnap.id,
        ...docSnap.data(),
      });
    });

    setUsers(list);
  };

  const createUserByAdmin = async () => {
    if (!newName || !newEmail || !newPassword) {
      setStatus("Fill all fields.");
      return;
    }

    try {
      const secondaryApp = initializeApp(firebaseConfig, "Secondary");
      const secondaryAuth = getAuth(secondaryApp);

      const userCred = await createUserWithEmailAndPassword(
        secondaryAuth,
        newEmail,
        newPassword
      );

      await setDoc(doc(db, "users", userCred.user.uid), {
        name: newName,
        email: newEmail,
        role: newRole,
        active: true,
        createdAt: Date.now(),
      });

      await signOut(secondaryAuth);
      await deleteApp(secondaryApp);

      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("student");

      setStatus("User created successfully.");
      loadUsers();
    } catch (err) {
      console.error(err);
      setStatus(err.message);
    }
  };

  const changeRole = async (userId, role) => {
    await updateDoc(doc(db, "users", userId), { role });
    setStatus("Role updated.");
    loadUsers();
  };

  const toggleActive = async (userId, active) => {
    await updateDoc(doc(db, "users", userId), {
      active: !active,
    });

    setStatus("User status updated.");
    loadUsers();
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  const students = users.filter((u) => u.role === "student").length;
  const teachers = users.filter((u) => u.role === "teacher").length;
  const admins = users.filter((u) => u.role === "admin").length;

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1>Admin Dashboard</h1>
          <p>Welcome, {adminName}</p>
        </div>

        <button style={styles.logoutBtn} onClick={handleLogout}>
          Logout
        </button>
      </div>

      <div style={styles.cards}>
        <div style={styles.card}>
          <h2>{users.length}</h2>
          <p>Total Users</p>
        </div>

        <div style={styles.card}>
          <h2>{students}</h2>
          <p>Students</p>
        </div>

        <div style={styles.card}>
          <h2>{teachers}</h2>
          <p>Teachers</p>
        </div>

        <div style={styles.card}>
          <h2>{admins}</h2>
          <p>Admins</p>
        </div>
      </div>

      <div style={styles.section}>
        <h2>Create New User</h2>

        <div style={styles.form}>
          <input
            style={styles.input}
            placeholder="Full name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />

          <input
            style={styles.input}
            placeholder="Email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />

          <input
            style={styles.input}
            placeholder="Password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />

          <select
            style={styles.input}
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
          >
            <option value="student">Student</option>
            <option value="teacher">Teacher</option>
            <option value="admin">Admin</option>
          </select>

          <button style={styles.primaryBtn} onClick={createUserByAdmin}>
            Create User
          </button>
        </div>

        {status && <p style={styles.status}>{status}</p>}
      </div>

      <div style={styles.section}>
        <h2>Manage Users</h2>

        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Name</th>
              <th style={styles.th}>Email</th>
              <th style={styles.th}>Role</th>
              <th style={styles.th}>Status</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>

          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td style={styles.td}>{u.name}</td>
                <td style={styles.td}>{u.email}</td>

                <td style={styles.td}>
                  <select
                    style={styles.smallSelect}
                    value={u.role}
                    onChange={(e) => changeRole(u.id, e.target.value)}
                  >
                    <option value="student">Student</option>
                    <option value="teacher">Teacher</option>
                    <option value="admin">Admin</option>
                  </select>
                </td>

                <td style={styles.td}>
                  {u.active === false ? "Inactive" : "Active"}
                </td>

                <td style={styles.td}>
                  <button
                    style={u.active === false ? styles.activateBtn : styles.deactivateBtn}
                    onClick={() => toggleActive(u.id, u.active !== false)}
                  >
                    {u.active === false ? "Activate" : "Deactivate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f3f6fb",
    padding: "30px",
    color: "#1f2937",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "25px",
  },
  logoutBtn: {
    background: "#111827",
    color: "white",
    border: "none",
    padding: "10px 18px",
    borderRadius: "8px",
    cursor: "pointer",
  },
  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: "18px",
    marginBottom: "25px",
  },
  card: {
    background: "white",
    padding: "20px",
    borderRadius: "14px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    textAlign: "center",
  },
  section: {
    background: "white",
    padding: "25px",
    borderRadius: "14px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    marginBottom: "25px",
  },
  form: {
    display: "grid",
    gridTemplateColumns: "repeat(5, 1fr)",
    gap: "12px",
  },
  input: {
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid #d1d5db",
  },
  primaryBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
  },
  status: {
    marginTop: "15px",
    color: "#2563eb",
    fontWeight: "bold",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    marginTop: "15px",
  },
  th: {
    background: "#e5e7eb",
    padding: "12px",
    textAlign: "left",
  },
  td: {
    padding: "12px",
    borderBottom: "1px solid #e5e7eb",
  },
  smallSelect: {
    padding: "8px",
    borderRadius: "6px",
  },
  activateBtn: {
    background: "#16a34a",
    color: "white",
    border: "none",
    padding: "8px 12px",
    borderRadius: "6px",
    cursor: "pointer",
  },
  deactivateBtn: {
    background: "#dc2626",
    color: "white",
    border: "none",
    padding: "8px 12px",
    borderRadius: "6px",
    cursor: "pointer",
  },
};