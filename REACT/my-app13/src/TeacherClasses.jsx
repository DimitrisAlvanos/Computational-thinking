import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  getDocs,
  addDoc,
  doc,
  getDoc
} from "firebase/firestore";

export default function TeacherClasses() {
  const [teacherId, setTeacherId] = useState("");
  const [teacherName, setTeacherName] = useState("");
  const [className, setClassName] = useState("");
  const [classes, setClasses] = useState([]);
  const [users, setUsers] = useState([]);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }

      const snap = await getDoc(doc(db, "users", user.uid));

      if (!snap.exists() || snap.data().role !== "teacher") {
        window.location.href = "/login";
        return;
      }

      setTeacherId(user.uid);
      setTeacherName(snap.data().name);

      loadData(user.uid);
    });

    return () => unsub();
  }, []);

  const generateCode = () => {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  };

  const loadData = async (tid) => {
    const classSnapshot = await getDocs(collection(db, "classes"));
    const userSnapshot = await getDocs(collection(db, "users"));

    const classList = [];
    const userList = [];

    classSnapshot.forEach((docSnap) => {
      const data = docSnap.data();

      if (data.teacherId === tid) {
        classList.push({
          id: docSnap.id,
          ...data
        });
      }
    });

    userSnapshot.forEach((docSnap) => {
      userList.push({
        id: docSnap.id,
        ...docSnap.data()
      });
    });

    setClasses(classList);
    setUsers(userList);
  };

  const createClass = async () => {
    if (!className.trim()) {
      setStatus("Please enter class name.");
      return;
    }

    await addDoc(collection(db, "classes"), {
      name: className,
      teacherId,
      teacherName,
      joinCode: generateCode(),
      students: [],
      createdAt: Date.now()
    });

    setClassName("");
    setStatus("Class created successfully.");
    loadData(teacherId);
  };

  const getStudentNames = (studentIds = []) => {
    return studentIds
      .map((id) => users.find((u) => u.id === id))
      .filter(Boolean);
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
          <p>Welcome, {teacherName}</p>
        </div>

        <div>
          <button style={styles.secondaryBtn} onClick={() => window.location.href = "/teacher-dashboard"}>
            Dashboard
          </button>

          <button style={styles.logoutBtn} onClick={handleLogout}>
            Logout
          </button>
        </div>
      </div>

      <div style={styles.createBox}>
        <h2>Create New Class</h2>

        <div style={styles.form}>
          <input
            style={styles.input}
            placeholder="Class name, e.g. A1 Programming"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
          />

          <button style={styles.primaryBtn} onClick={createClass}>
            Create Class
          </button>
        </div>

        {status && <p style={styles.status}>{status}</p>}
      </div>

      <h2>Your Classes</h2>

      <div style={styles.grid}>
        {classes.map((c) => {
          const classStudents = getStudentNames(c.students);

          return (
            <div key={c.id} style={styles.card}>
              <h3>{c.name}</h3>

              <p>
                Join Code:
                <span style={styles.code}> {c.joinCode}</span>
              </p>

              <p>Students: {classStudents.length}</p>

              <div style={styles.studentsBox}>
                {classStudents.length === 0 ? (
                  <p>No students joined yet.</p>
                ) : (
                  classStudents.map((s) => (
                    <div key={s.id} style={styles.studentItem}>
                      {s.name} <br />
                      <small>{s.email}</small>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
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
  createBox: {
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
    border: "1px solid #d1d5db"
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
    gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
    gap: "20px"
  },
  card: {
    background: "white",
    padding: "22px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)"
  },
  code: {
    background: "#dbeafe",
    color: "#1d4ed8",
    padding: "6px 10px",
    borderRadius: "8px",
    fontWeight: "bold",
    letterSpacing: "1px"
  },
  studentsBox: {
    marginTop: "15px"
  },
  studentItem: {
    background: "#f9fafb",
    padding: "10px",
    borderRadius: "8px",
    marginBottom: "8px"
  }
};