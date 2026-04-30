import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { collection, getDocs, doc, getDoc } from "firebase/firestore";

export default function TeacherProgress() {
  const [reports, setReports] = useState([]);
  const [classStats, setClassStats] = useState([]);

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

      loadReports(user.uid);
    });

    return () => unsub();
  }, []);

  const loadReports = async (teacherId) => {
    const tasksSnap = await getDocs(collection(db, "tasks"));
    const progressSnap = await getDocs(collection(db, "progress"));

    const teacherTasks = [];

    tasksSnap.forEach((docSnap) => {
      const data = docSnap.data();

      if (data.assignedBy === teacherId) {
        teacherTasks.push({
          id: docSnap.id,
          ...data,
        });
      }
    });

    const taskIds = teacherTasks.map((t) => t.id);
    const list = [];

    progressSnap.forEach((docSnap) => {
      const data = docSnap.data();

      if (taskIds.includes(data.taskId)) {
        list.push({
          id: docSnap.id,
          ...data,
        });
      }
    });

    setReports(list);
    calculateClassStats(list);
  };

  const calculateClassStats = (progressList) => {
    const grouped = {};

    progressList.forEach((item) => {
      const className = item.className || "Unknown Class";

      if (!grouped[className]) {
        grouped[className] = {
          className,
          totalAttempts: 0,
          completed: 0,
          totalScore: 0,
          students: {},
        };
      }

      grouped[className].totalAttempts += 1;

      if (item.status === "completed") {
        grouped[className].completed += 1;
        grouped[className].totalScore += Number(item.score || 0);
      }

      const studentName = item.studentName || "Unknown Student";

      if (!grouped[className].students[studentName]) {
        grouped[className].students[studentName] = {
          name: studentName,
          totalScore: 0,
          completed: 0,
        };
      }

      if (item.status === "completed") {
        grouped[className].students[studentName].totalScore += Number(item.score || 0);
        grouped[className].students[studentName].completed += 1;
      }
    });

    const stats = Object.values(grouped).map((c) => {
      const studentsArray = Object.values(c.students);

      const topStudent = studentsArray.sort(
        (a, b) => b.totalScore - a.totalScore
      )[0];

      return {
        className: c.className,
        averageScore:
          c.completed > 0 ? Math.round(c.totalScore / c.completed) : 0,
        completionRate:
          c.totalAttempts > 0
            ? Math.round((c.completed / c.totalAttempts) * 100)
            : 0,
        topStudent: topStudent ? topStudent.name : "-",
        totalAttempts: c.totalAttempts,
        completed: c.completed,
      };
    });

    setClassStats(stats);
  };

  return (
    <div style={styles.page}>
      <h1>Teacher Progress Dashboard</h1>

      <button
        style={styles.backBtn}
        onClick={() => (window.location.href = "/teacher-dashboard")}
      >
        Back to Dashboard
      </button>

      <div style={styles.statsGrid}>
        {classStats.length === 0 ? (
          <div style={styles.card}>
            <h2>No data yet</h2>
            <p>No student has completed an activity yet.</p>
          </div>
        ) : (
          classStats.map((stat) => (
            <div key={stat.className} style={styles.card}>
              <h2>{stat.className}</h2>

              <div style={styles.statRow}>
                <span>Average Score</span>
                <strong>{stat.averageScore}</strong>
              </div>

              <div style={styles.statRow}>
                <span>Completion Rate</span>
                <strong>{stat.completionRate}%</strong>
              </div>

              <div style={styles.statRow}>
                <span>Top Student</span>
                <strong>{stat.topStudent}</strong>
              </div>

              <p style={styles.smallText}>
                Completed {stat.completed} / {stat.totalAttempts} attempts
              </p>
            </div>
          ))
        )}
      </div>

      <div style={styles.tableCard}>
        <h2>Detailed Reports</h2>

        {reports.length === 0 ? (
          <p>No progress data yet.</p>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Student</th>
                <th style={styles.th}>Task</th>
                <th style={styles.th}>Class</th>
                <th style={styles.th}>Level</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Score</th>
                <th style={styles.th}>Blocks</th>
                <th style={styles.th}>Date</th>
              </tr>
            </thead>

            <tbody>
              {reports.map((r) => (
                <tr key={r.id}>
                  <td style={styles.td}>{r.studentName}</td>
                  <td style={styles.td}>{r.taskTitle}</td>
                  <td style={styles.td}>{r.className}</td>
                  <td style={styles.td}>Level {r.level || "-"}</td>
                  <td style={styles.td}>
                    {r.status === "completed" ? "✅ Completed" : "❌ Failed"}
                  </td>
                  <td style={styles.td}>{r.score}</td>
                  <td style={styles.td}>{r.commandsUsed}</td>
                  <td style={styles.td}>
                    {r.completedAt
                      ? new Date(r.completedAt).toLocaleString()
                      : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f3f6fb",
    color: "#1f2937",
    padding: "30px",
    fontFamily: "Arial, sans-serif",
  },
  backBtn: {
    background: "#4b5563",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer",
    marginBottom: "25px",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "20px",
    marginBottom: "25px",
  },
  card: {
    background: "white",
    padding: "24px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
  },
  statRow: {
    display: "flex",
    justifyContent: "space-between",
    borderBottom: "1px solid #e5e7eb",
    padding: "10px 0",
  },
  smallText: {
    color: "#6b7280",
    marginTop: "15px",
  },
  tableCard: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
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
};