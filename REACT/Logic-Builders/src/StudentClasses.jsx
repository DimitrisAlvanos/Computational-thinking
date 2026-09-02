import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  getDocs,
  doc,
  getDoc,
  updateDoc,
  arrayUnion
} from "firebase/firestore";

export default function StudentClasses() {
  const [studentId, setStudentId] = useState("");
  const [studentName, setStudentName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [myClasses, setMyClasses] = useState([]);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }

      const snap = await getDoc(doc(db, "users", user.uid));

      if (!snap.exists() || snap.data().role !== "student") {
        window.location.href = "/login";
        return;
      }

      setStudentId(user.uid);
      setStudentName(snap.data().name);

      loadMyClasses(user.uid);
    });

    return () => unsub();
  }, []);

  const loadMyClasses = async (uid) => {
    const snapshot = await getDocs(collection(db, "classes"));
    const list = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();

      if (data.students && data.students.includes(uid)) {
        list.push({
          id: docSnap.id,
          ...data
        });
      }
    });

    setMyClasses(list);
  };

  const joinClass = async () => {
    if (!joinCode.trim()) {
      setStatus("Please enter a class code.");
      return;
    }

    const snapshot = await getDocs(collection(db, "classes"));
    let foundClass = null;

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();

      if (data.joinCode === joinCode.trim().toUpperCase()) {
        foundClass = {
          id: docSnap.id,
          ...data
        };
      }
    });

    if (!foundClass) {
      setStatus("Class not found.");
      return;
    }

    if (foundClass.students && foundClass.students.includes(studentId)) {
      setStatus("You are already in this class.");
      return;
    }

    await updateDoc(doc(db, "classes", foundClass.id), {
      students: arrayUnion(studentId)
    });

    setJoinCode("");
    setStatus("You joined the class successfully.");
    loadMyClasses(studentId);
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1>My Classes</h1>
          <p>Welcome, {studentName}</p>
        </div>

        <div>
          <button style={styles.secondaryBtn} onClick={() => window.location.href = "/student"}>
            Home
          </button>

          <button style={styles.logoutBtn} onClick={handleLogout}>
            Logout
          </button>
        </div>
      </div>

      <div style={styles.joinBox}>
        <h2>Join a Class</h2>
        <p>Enter the join code that your teacher gave you.</p>

        <div style={styles.form}>
          <input
            style={styles.input}
            placeholder="Example: A7KQ92"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
          />

          <button style={styles.primaryBtn} onClick={joinClass}>
            Join Class
          </button>
        </div>

        {status && <p style={styles.status}>{status}</p>}
      </div>

      <h2>Classes I Joined</h2>

      <div style={styles.grid}>
        {myClasses.length === 0 ? (
          <p>You have not joined any classes yet.</p>
        ) : (
          myClasses.map((c) => (
            <div key={c.id} style={styles.card}>
              <h3>{c.name}</h3>
              <p>Teacher: {c.teacherName}</p>
              <p>Code: {c.joinCode}</p>
            </div>
          ))
        )}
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
    fontFamily: "Arial, sans-serif"
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "25px"
  },
  joinBox: {
    background: "white",
    padding: "25px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    marginBottom: "30px"
  },
  form: {
    display: "flex",
    gap: "12px"
  },
  input: {
    flex: 1,
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid #d1d5db",
    textTransform: "uppercase"
  },
  primaryBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "12px 18px",
    borderRadius: "8px",
    cursor: "pointer"
  },
  secondaryBtn: {
    background: "#4b5563",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer",
    marginRight: "10px"
  },
  logoutBtn: {
    background: "#111827",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer"
  },
  status: {
    color: "#2563eb",
    fontWeight: "bold"
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "20px"
  },
  card: {
    background: "white",
    padding: "22px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)"
  }
};