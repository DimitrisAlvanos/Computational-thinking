import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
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

export default function TeacherAnnouncements() {
  const [teacherId, setTeacherId] = useState("");
  const [teacherName, setTeacherName] = useState("");
  const [classes, setClasses] = useState([]);
  const [announcements, setAnnouncements] = useState([]);

  const [selectedClass, setSelectedClass] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [classFilter, setClassFilter] = useState("all");

  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }

      const userSnap = await getDoc(doc(db, "users", user.uid));

      if (!userSnap.exists() || userSnap.data().role !== "teacher") {
        window.location.href = "/login";
        return;
      }

      const name = userSnap.data().name || "Teacher";

      setTeacherId(user.uid);
      setTeacherName(name);

      await Promise.all([
        loadClasses(user.uid),
        loadAnnouncements(user.uid),
      ]);

      setLoading(false);
    });

    return () => unsub();
  }, []);

  const loadClasses = async (uid) => {
    const snapshot = await getDocs(collection(db, "classes"));
    const list = [];

    snapshot.forEach((item) => {
      const data = item.data();

      if (data.teacherId === uid) {
        list.push({
          id: item.id,
          ...data,
        });
      }
    });

    list.sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""))
    );

    setClasses(list);
  };

  const loadAnnouncements = async (uid) => {
    const snapshot = await getDocs(
      collection(db, "announcements")
    );

    const list = [];

    snapshot.forEach((item) => {
      const data = item.data();

      if (data.teacherId === uid) {
        list.push({
          id: item.id,
          ...data,
        });
      }
    });

    list.sort(
      (a, b) =>
        Number(b.createdAt || 0) -
        Number(a.createdAt || 0)
    );

    setAnnouncements(list);
  };

  const publishAnnouncement = async () => {
    if (!selectedClass) {
      setStatus("⚠ Select a class first.");
      return;
    }

    if (!title.trim()) {
      setStatus("⚠ Give the announcement a title.");
      return;
    }

    if (!message.trim()) {
      setStatus("⚠ Write an announcement message.");
      return;
    }

    const selectedClassData = classes.find(
      (item) => item.id === selectedClass
    );

    const isAllClasses = selectedClass === "all-classes";

    try {
      setPublishing(true);
      setStatus("");

      await addDoc(collection(db, "announcements"), {
        title: title.trim(),
        message: message.trim(),
        teacherId,
        teacherName,
        classId: isAllClasses ? "all" : selectedClass,
        className: isAllClasses
          ? "All My Classes"
          : selectedClassData?.name || "Class",
        createdAt: Date.now(),
      });

      setTitle("");
      setMessage("");
      setStatus("✅ Announcement published!");

      await loadAnnouncements(teacherId);
    } catch (error) {
      console.error("Publish announcement error:", error);
      setStatus("❌ Could not publish the announcement.");
    } finally {
      setPublishing(false);
    }
  };

  const removeAnnouncement = async (announcement) => {
    const ok = window.confirm(
      `Delete "${announcement.title}"?`
    );

    if (!ok) return;

    try {
      await deleteDoc(
        doc(db, "announcements", announcement.id)
      );

      setStatus("✅ Announcement deleted.");
      await loadAnnouncements(teacherId);
    } catch (error) {
      console.error("Delete announcement error:", error);
      setStatus("❌ Could not delete the announcement.");
    }
  };

  const filteredAnnouncements = useMemo(() => {
    if (classFilter === "all") return announcements;

    if (classFilter === "all-broadcasts") {
      return announcements.filter(
        (item) => item.classId === "all"
      );
    }

    return announcements.filter(
      (item) => item.classId === classFilter
    );
  }, [announcements, classFilter]);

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
          <p style={styles.eyebrow}>Communication</p>
          <h1 style={styles.title}>Announcements 📢</h1>
          <p style={styles.subtitle}>
            Send updates and reminders to your classes.
          </p>
        </div>

        <button
          type="button"
          style={styles.backBtn}
          onClick={() =>
            (window.location.href = "/teacher-dashboard")
          }
        >
          Back to Dashboard
        </button>
      </div>

      <div style={styles.layout}>
        <section style={styles.card}>
          <div style={styles.composeHead}>
            <span style={styles.composeIcon}>📣</span>
            <div>
              <h2 style={styles.sectionTitle}>
                New Announcement
              </h2>
              <p style={styles.muted}>
                Choose who should receive this message.
              </p>
            </div>
          </div>

          <label style={styles.label}>Send To</label>
          <select
            style={styles.input}
            value={selectedClass}
            onChange={(event) => {
              setSelectedClass(event.target.value);
              setStatus("");
            }}
          >
            <option value="">Select class</option>

            {classes.length > 0 && (
              <option value="all-classes">
                📢 All My Classes
              </option>
            )}

            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>

          {classes.length === 0 && (
            <p style={styles.warning}>
              You need to create a class before publishing announcements.
            </p>
          )}

          <label style={styles.label}>Title</label>
          <input
            style={styles.input}
            value={title}
            maxLength={80}
            placeholder="Example: Homework reminder"
            onChange={(event) => {
              setTitle(event.target.value);
              setStatus("");
            }}
          />

          <div style={styles.charRow}>
            <span />
            <span>{title.length}/80</span>
          </div>

          <label style={styles.label}>Message</label>
          <textarea
            style={styles.textarea}
            value={message}
            maxLength={800}
            placeholder="Write your announcement..."
            onChange={(event) => {
              setMessage(event.target.value);
              setStatus("");
            }}
          />

          <div style={styles.charRow}>
            <span />
            <span>{message.length}/800</span>
          </div>

          <button
            type="button"
            style={{
              ...styles.publishBtn,
              ...((publishing || classes.length === 0)
                ? styles.disabledBtn
                : {}),
            }}
            disabled={publishing || classes.length === 0}
            onClick={publishAnnouncement}
          >
            {publishing
              ? "Publishing..."
              : "📢 Publish Announcement"}
          </button>

          {status && (
            <p style={styles.status}>{status}</p>
          )}
        </section>

        <section style={styles.card}>
          <div style={styles.listHeader}>
            <div>
              <h2 style={styles.sectionTitle}>
                Published Announcements
              </h2>
              <p style={styles.muted}>
                {announcements.length} announcement
                {announcements.length === 1 ? "" : "s"} published.
              </p>
            </div>

            <select
              style={styles.filter}
              value={classFilter}
              onChange={(event) =>
                setClassFilter(event.target.value)
              }
            >
              <option value="all">All Announcements</option>
              <option value="all-broadcasts">All-Class Broadcasts</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          {filteredAnnouncements.length === 0 ? (
            <div style={styles.empty}>
              <span style={styles.emptyIcon}>📭</span>
              <strong>No announcements yet</strong>
              <span>
                Published announcements will appear here.
              </span>
            </div>
          ) : (
            <div style={styles.announcementList}>
              {filteredAnnouncements.map((item) => (
                <article
                  key={item.id}
                  style={styles.announcementCard}
                >
                  <div style={styles.announcementTop}>
                    <div style={{ minWidth: 0 }}>
                      <div style={styles.classPill}>
                        🏫 {item.className || "Class"}
                      </div>
                      <h3 style={styles.announcementTitle}>
                        {item.title}
                      </h3>
                    </div>

                    <button
                      type="button"
                      style={styles.deleteBtn}
                      onClick={() =>
                        removeAnnouncement(item)
                      }
                    >
                      Delete
                    </button>
                  </div>

                  <p style={styles.announcementMessage}>
                    {item.message}
                  </p>

                  <div style={styles.meta}>
                    <span>By {item.teacherName || teacherName}</span>
                    <span>{formatDate(item.createdAt)}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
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
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    flexWrap: "wrap",
    marginBottom: "22px",
  },
  eyebrow: {
    margin: 0,
    color: "#d97706",
    fontSize: "12px",
    textTransform: "uppercase",
    letterSpacing: ".5px",
    fontWeight: "bold",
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
  layout: {
    display: "grid",
    gridTemplateColumns: "minmax(330px, .75fr) minmax(480px, 1.25fr)",
    gap: "20px",
    alignItems: "start",
  },
  card: {
    background: "white",
    padding: "22px",
    borderRadius: "18px",
    boxShadow: "0 6px 18px rgba(0,0,0,.07)",
  },
  composeHead: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  composeIcon: {
    width: "44px",
    height: "44px",
    display: "grid",
    placeItems: "center",
    borderRadius: "12px",
    background: "#fff7ed",
    fontSize: "22px",
  },
  sectionTitle: {
    margin: "0 0 5px",
  },
  muted: {
    margin: 0,
    color: "#64748b",
    fontSize: "13px",
    lineHeight: 1.45,
  },
  label: {
    display: "block",
    marginTop: "16px",
    marginBottom: "6px",
    fontSize: "13px",
    fontWeight: "bold",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "10px",
    background: "white",
    fontFamily: "inherit",
  },
  textarea: {
    width: "100%",
    minHeight: "160px",
    boxSizing: "border-box",
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "11px",
    resize: "vertical",
    fontFamily: "inherit",
    lineHeight: 1.5,
  },
  charRow: {
    display: "flex",
    justifyContent: "space-between",
    marginTop: "4px",
    color: "#94a3b8",
    fontSize: "10px",
  },
  warning: {
    margin: "9px 0 0",
    padding: "9px",
    borderRadius: "9px",
    background: "#fff7ed",
    color: "#9a3412",
    fontSize: "12px",
    fontWeight: "bold",
  },
  publishBtn: {
    width: "100%",
    marginTop: "16px",
    border: "none",
    borderRadius: "10px",
    padding: "12px",
    background: "#f59e0b",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  disabledBtn: {
    opacity: .55,
    cursor: "not-allowed",
  },
  status: {
    marginBottom: 0,
    color: "#2563eb",
    fontWeight: "bold",
    lineHeight: 1.45,
  },
  listHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "12px",
    flexWrap: "wrap",
  },
  filter: {
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "9px",
    background: "white",
  },
  announcementList: {
    display: "grid",
    gap: "12px",
    marginTop: "17px",
  },
  announcementCard: {
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "16px",
    background: "#fffbeb",
  },
  announcementTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "12px",
  },
  classPill: {
    display: "inline-block",
    borderRadius: "999px",
    padding: "5px 8px",
    background: "#fef3c7",
    color: "#92400e",
    fontSize: "10px",
    fontWeight: "bold",
  },
  announcementTitle: {
    margin: "9px 0 0",
    fontSize: "17px",
    overflowWrap: "anywhere",
  },
  announcementMessage: {
    margin: "11px 0",
    color: "#475569",
    lineHeight: 1.55,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  meta: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
    flexWrap: "wrap",
    borderTop: "1px solid #fde68a",
    paddingTop: "9px",
    color: "#78716c",
    fontSize: "11px",
  },
  deleteBtn: {
    border: "none",
    borderRadius: "8px",
    padding: "7px 9px",
    background: "#fee2e2",
    color: "#991b1b",
    cursor: "pointer",
    fontWeight: "bold",
    fontSize: "11px",
  },
  empty: {
    minHeight: "210px",
    display: "grid",
    placeItems: "center",
    alignContent: "center",
    gap: "7px",
    marginTop: "16px",
    borderRadius: "14px",
    background: "#f8fafc",
    color: "#64748b",
    textAlign: "center",
  },
  emptyIcon: {
    fontSize: "34px",
  },
};

