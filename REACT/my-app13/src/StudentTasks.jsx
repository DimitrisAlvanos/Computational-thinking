import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  getDocs,
  doc,
  getDoc,
  addDoc
} from "firebase/firestore";

export default function StudentTasks() {
  const [studentId, setStudentId] = useState("");
  const [studentName, setStudentName] = useState("");
  const [myClasses, setMyClasses] = useState([]);
  const [tasks, setTasks] = useState([]);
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

      loadStudentTasks(user.uid);
    });

    return () => unsub();
  }, []);

  const loadStudentTasks = async (uid) => {
    const classSnapshot = await getDocs(collection(db, "classes"));
    const taskSnapshot = await getDocs(collection(db, "tasks"));

    const joinedClasses = [];

    classSnapshot.forEach((docSnap) => {
      const data = docSnap.data();

      if (data.students && data.students.includes(uid)) {
        joinedClasses.push({
          id: docSnap.id,
          ...data
        });
      }
    });

    const joinedClassIds = joinedClasses.map((c) => c.id);
    const taskList = [];

    taskSnapshot.forEach((docSnap) => {
      const data = docSnap.data();

      if (joinedClassIds.includes(data.classId)) {
        taskList.push({
          id: docSnap.id,
          ...data
        });
      }
    });

    setMyClasses(joinedClasses);
    setTasks(taskList);
  };

  const startActivity = async (task) => {
    await addDoc(collection(db, "progress"), {
      studentId,
      studentName,
      taskId: task.id,
      taskTitle: task.title,
      classId: task.classId,
      className: task.className,
      activityType: task.activityType,
      status: "started",
      startedAt: Date.now()
    });

    window.location.href = `${task.activityPath || "/maze"}?taskId=${task.id}`;
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  return (
    <div style={styles.page}>
      <button style={styles.logout} onClick={handleLogout}>
        Logout
      </button>

      <h1>My Activities</h1>
      <p>Welcome, {studentName}</p>

      <div style={styles.card}>
        <h2>My Classes</h2>

        {myClasses.length === 0 ? (
          <p>You have not joined any classes yet.</p>
        ) : (
          <ul>
            {myClasses.map((c) => (
              <li key={c.id}>
                {c.name} — Teacher: {c.teacherName}
              </li>
            ))}
          </ul>
        )}

        <button
          style={styles.secondaryBtn}
          onClick={() => (window.location.href = "/student-classes")}
        >
          Join / View Classes
        </button>
      </div>

      <div style={styles.card}>
        <h2>Assigned Activities</h2>

        {tasks.length === 0 ? (
          <p>No activities assigned yet.</p>
        ) : (
          <div style={styles.grid}>
            {tasks.map((task) => (
              <div key={task.id} style={styles.taskCard}>
                <h3>{task.title}</h3>
                <p>{task.description}</p>
                <p>
                  <strong>Class:</strong> {task.className}
                </p>
                <p>
                  <strong>Type:</strong> {task.activityType}
                </p>

                <button
                  style={styles.primaryBtn}
                  onClick={() => startActivity(task)}
                >
                  Start Activity
                </button>
              </div>
            ))}
          </div>
        )}

        {status && <p>{status}</p>}
      </div>

      <button
        style={styles.backBtn}
        onClick={() => (window.location.href = "/student")}
      >
        Back to Home
      </button>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f3f6fb",
    color: "#1f2937",
    padding: "30px",
    fontFamily: "Arial, sans-serif"
  },
  logout: {
    float: "right",
    background: "#111827",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer"
  },
  card: {
    background: "white",
    padding: "25px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    marginBottom: "25px"
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "20px"
  },
  taskCard: {
    background: "#f9fafb",
    padding: "20px",
    borderRadius: "14px",
    border: "1px solid #e5e7eb"
  },
  primaryBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "10px 16px",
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
    marginTop: "10px"
  },
  backBtn: {
    background: "#6b7280",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer"
  }
};