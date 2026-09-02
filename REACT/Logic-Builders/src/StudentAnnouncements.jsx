import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
} from "firebase/firestore";

const formatDate = (value) => {
  const date = new Date(Number(value || 0));

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("el-GR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

export default function StudentAnnouncements() {
  const [studentName, setStudentName] = useState("");
  const [myClasses, setMyClasses] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [classFilter, setClassFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }

      const userSnap = await getDoc(
        doc(db, "users", user.uid)
      );

      if (
        !userSnap.exists() ||
        userSnap.data().role !== "student"
      ) {
        window.location.href = "/login";
        return;
      }

      setStudentName(
        userSnap.data().name || "Student"
      );

      await loadAnnouncements(user.uid);
      setLoading(false);
    });

    return () => unsub();
  }, []);

  const loadAnnouncements = async (uid) => {
    const [classSnapshot, announcementSnapshot] =
      await Promise.all([
        getDocs(collection(db, "classes")),
        getDocs(collection(db, "announcements")),
      ]);

    const joinedClasses = [];

    classSnapshot.forEach((item) => {
      const data = item.data();

      if (
        Array.isArray(data.students) &&
        data.students.includes(uid)
      ) {
        joinedClasses.push({
          id: item.id,
          ...data,
        });
      }
    });

    const classIds = new Set(
      joinedClasses.map((item) => item.id)
    );

    const teacherIds = new Set(
      joinedClasses
        .map((item) => item.teacherId)
        .filter(Boolean)
    );

    const visible = [];

    announcementSnapshot.forEach((item) => {
      const data = item.data();

      const sentToJoinedClass =
        classIds.has(data.classId);

      const isTeacherBroadcast =
        data.classId === "all" &&
        teacherIds.has(data.teacherId);

      if (sentToJoinedClass || isTeacherBroadcast) {
        visible.push({
          id: item.id,
          ...data,
        });
      }
    });

    visible.sort(
      (a, b) =>
        Number(b.createdAt || 0) -
        Number(a.createdAt || 0)
    );

    joinedClasses.sort((a, b) =>
      String(a.name || "").localeCompare(
        String(b.name || "")
      )
    );

    setMyClasses(joinedClasses);
    setAnnouncements(visible);
  };

  const filteredAnnouncements = useMemo(() => {
    if (classFilter === "all") return announcements;

    const selectedClass = myClasses.find(
      (item) => item.id === classFilter
    );

    if (!selectedClass) return announcements;

    return announcements.filter(
      (item) =>
        item.classId === classFilter ||
        (item.classId === "all" &&
          item.teacherId === selectedClass.teacherId)
    );
  }, [announcements, classFilter, myClasses]);

  if (loading) {
    return (
      <div style={styles.page}>
        <div style={styles.card}>
          Loading announcements...
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <p style={styles.eyebrow}>Logic Builders</p>
          <h1 style={styles.title}>Announcements 📢</h1>
          <p style={styles.subtitle}>
            Updates from your teachers, {studentName}.
          </p>
        </div>

        <button
          type="button"
          style={styles.backBtn}
          onClick={() =>
            (window.location.href = "/student")
          }
        >
          Back to Home
        </button>
      </div>

      <div style={styles.toolbar}>
        <div>
          <strong>
            {announcements.length} announcement
            {announcements.length === 1 ? "" : "s"}
          </strong>
          <p style={styles.toolbarText}>
            You only see announcements from classes you joined.
          </p>
        </div>

        {myClasses.length > 1 && (
          <select
            style={styles.filter}
            value={classFilter}
            onChange={(event) =>
              setClassFilter(event.target.value)
            }
          >
            <option value="all">All My Classes</option>

            {myClasses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {myClasses.length === 0 ? (
        <div style={styles.empty}>
          <span style={styles.emptyIcon}>🏫</span>
          <h2 style={{ margin: 0 }}>
            You have not joined a class yet
          </h2>
          <p style={styles.emptyText}>
            Join a class first to receive announcements from your teacher.
          </p>
          <button
            type="button"
            style={styles.joinBtn}
            onClick={() =>
              (window.location.href = "/student-classes")
            }
          >
            Join / View Classes
          </button>
        </div>
      ) : filteredAnnouncements.length === 0 ? (
        <div style={styles.empty}>
          <span style={styles.emptyIcon}>📭</span>
          <h2 style={{ margin: 0 }}>
            No announcements yet
          </h2>
          <p style={styles.emptyText}>
            New announcements from your teachers will appear here.
          </p>
        </div>
      ) : (
        <div style={styles.list}>
          {filteredAnnouncements.map((item, index) => (
            <article
              key={item.id}
              style={{
                ...styles.announcementCard,
                ...(index === 0
                  ? styles.latestCard
                  : {}),
              }}
            >
              <div style={styles.topRow}>
                <div>
                  <div style={styles.pills}>
                    {index === 0 && (
                      <span style={styles.newPill}>
                        NEWEST
                      </span>
                    )}

                    <span style={styles.classPill}>
                      🏫 {item.className || "Class"}
                    </span>
                  </div>

                  <h2 style={styles.announcementTitle}>
                    {item.title}
                  </h2>
                </div>

                <span style={styles.megaphone}>📢</span>
              </div>

              <p style={styles.message}>
                {item.message}
              </p>

              <div style={styles.meta}>
                <span>
                  👨‍🏫 {item.teacherName || "Teacher"}
                </span>
                <span>
                  🕒 {formatDate(item.createdAt)}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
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
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    flexWrap: "wrap",
    marginBottom: "20px",
  },
  eyebrow: {
    margin: 0,
    color: "#f59e0b",
    fontWeight: "bold",
    fontSize: "12px",
    textTransform: "uppercase",
    letterSpacing: ".5px",
  },
  title: {
    margin: "6px 0",
    fontSize: "34px",
  },
  subtitle: {
    margin: 0,
    color: "#64748b",
  },
  backBtn: {
    border: "none",
    borderRadius: "10px",
    padding: "11px 16px",
    background: "#111827",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  card: {
    background: "white",
    padding: "22px",
    borderRadius: "18px",
    boxShadow: "0 6px 18px rgba(0,0,0,.07)",
  },
  toolbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "14px",
    flexWrap: "wrap",
    marginBottom: "17px",
    padding: "15px 18px",
    borderRadius: "15px",
    background: "white",
    boxShadow: "0 5px 15px rgba(0,0,0,.055)",
  },
  toolbarText: {
    margin: "4px 0 0",
    color: "#64748b",
    fontSize: "12px",
  },
  filter: {
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "9px",
    background: "white",
  },
  list: {
    display: "grid",
    gap: "14px",
    maxWidth: "950px",
    margin: "0 auto",
  },
  announcementCard: {
    background: "white",
    padding: "20px",
    borderRadius: "17px",
    border: "1px solid #e5e7eb",
    boxShadow: "0 5px 15px rgba(0,0,0,.055)",
  },
  latestCard: {
    border: "1px solid #fcd34d",
    boxShadow:
      "0 7px 20px rgba(245,158,11,.10)",
  },
  topRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "15px",
  },
  pills: {
    display: "flex",
    gap: "6px",
    flexWrap: "wrap",
  },
  newPill: {
    borderRadius: "999px",
    padding: "4px 7px",
    background: "#f59e0b",
    color: "white",
    fontSize: "9px",
    fontWeight: "bold",
    letterSpacing: ".5px",
  },
  classPill: {
    borderRadius: "999px",
    padding: "4px 7px",
    background: "#fef3c7",
    color: "#92400e",
    fontSize: "10px",
    fontWeight: "bold",
  },
  announcementTitle: {
    margin: "9px 0 0",
    fontSize: "20px",
    overflowWrap: "anywhere",
  },
  megaphone: {
    display: "grid",
    placeItems: "center",
    width: "42px",
    height: "42px",
    flexShrink: 0,
    borderRadius: "12px",
    background: "#fff7ed",
    fontSize: "22px",
  },
  message: {
    margin: "15px 0",
    color: "#475569",
    lineHeight: 1.65,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  meta: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
    flexWrap: "wrap",
    paddingTop: "11px",
    borderTop: "1px solid #f1f5f9",
    color: "#64748b",
    fontSize: "11px",
    fontWeight: "bold",
  },
  empty: {
    maxWidth: "700px",
    margin: "30px auto",
    minHeight: "280px",
    display: "grid",
    placeItems: "center",
    alignContent: "center",
    gap: "10px",
    padding: "24px",
    borderRadius: "18px",
    background: "white",
    boxShadow: "0 6px 18px rgba(0,0,0,.07)",
    textAlign: "center",
  },
  emptyIcon: {
    fontSize: "42px",
  },
  emptyText: {
    margin: 0,
    color: "#64748b",
    lineHeight: 1.5,
  },
  joinBtn: {
    marginTop: "6px",
    border: "none",
    borderRadius: "10px",
    padding: "10px 14px",
    background: "#2563eb",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
};

