import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  getDoc,
  query,
  where,
} from "firebase/firestore";

const activityOptions = [
  { value: "maze", label: "Maze Game", path: "/maze", icon: "🧩" },
  { value: "custom-maze", label: "Custom Maze Game", path: "/maze", icon: "🧱", customType: "maze" },
  { value: "artist", label: "Artist Game", path: "/artist-game", icon: "🎨" },
  { value: "custom-artist", label: "Custom Artist Game", path: "/artist-game", icon: "🖌️", customType: "artist" },
  { value: "miner", label: "Miner Game", path: "/miner-game", icon: "⛏️" },
  { value: "custom-miner", label: "Custom Miner Game", path: "/miner-game", icon: "💎", customType: "miner" },
  { value: "music", label: "Music Game", path: "/music-game", icon: "🎵" },
  { value: "custom-music", label: "Custom Music Game", path: "/music-game", icon: "🎼", customType: "music" },
  { value: "shooter", label: "Target Shooter", path: "/shooter-game", icon: "🎯" },
  { value: "custom-shooter", label: "Custom Target Shooter", path: "/shooter-game", icon: "🔫", customType: "shooter" },
];

const defaultActivityText = {
  maze: {
    title: "Maze Game",
    description: "Complete the maze activity.",
  },
  "custom-maze": {
    title: "Custom Maze Game",
    description: "Complete the custom maze challenge.",
  },
  artist: {
    title: "Artist Game",
    description: "Use programming blocks to draw a shape.",
  },
  "custom-artist": {
    title: "Custom Artist Game",
    description: "Complete the custom drawing challenge created by your teacher.",
  },
  miner: {
    title: "Miner Game",
    description: "Use blocks to collect all diamonds.",
  },
  "custom-miner": {
    title: "Custom Miner Game",
    description: "Complete the custom miner challenge.",
  },
  music: {
    title: "Music Game",
    description: "Build melodies using notes, repeat blocks and functions.",
  },
  "custom-music": {
    title: "Custom Music Game",
    description: "Recreate the custom melody created by your teacher.",
  },
  shooter: {
    title: "Target Shooter",
    description: "Use angles and repeat blocks to hit the target.",
  },
  "custom-shooter": {
    title: "Custom Target Shooter",
    description: "Complete the custom shooter challenge created by your teacher.",
  },
};

const customGameTypes = ["maze", "miner", "artist", "music", "shooter"];

export default function TeacherDashboard() {
  const [teacherName, setTeacherName] = useState("");
  const [teacherId, setTeacherId] = useState("");

  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState("");

  const [activityType, setActivityType] = useState("maze");
  const [customGames, setCustomGames] = useState({
    maze: [],
    miner: [],
    artist: [],
    music: [],
    shooter: [],
  });
  const [selectedCustomGame, setSelectedCustomGame] = useState("");

  const [title, setTitle] = useState("Maze Game");
  const [description, setDescription] = useState("Complete the maze activity.");

  const [tasks, setTasks] = useState([]);
  const [status, setStatus] = useState("");
  const [activityFilter, setActivityFilter] = useState("all");
  const [loading, setLoading] = useState(true);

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

      setTeacherName(snap.data().name);
      setTeacherId(user.uid);

      await Promise.all([
        loadClasses(user.uid),
        loadTasks(user.uid),
        loadCustomGames(user.uid),
      ]);

      setLoading(false);
    });

    return () => unsub();
  }, []);

  const loadClasses = async (tid) => {
    const snapshot = await getDocs(collection(db, "classes"));
    const list = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();

      if (data.teacherId === tid) {
        list.push({
          id: docSnap.id,
          ...data,
        });
      }
    });

    setClasses(list);
  };

  const loadTasks = async (tid) => {
    const snapshot = await getDocs(collection(db, "tasks"));
    const list = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();

      if (data.assignedBy === tid) {
        list.push({
          id: docSnap.id,
          ...data,
        });
      }
    });

    list.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    setTasks(list);
  };

  const loadCustomGames = async (tid) => {
    const result = {
      maze: [],
      miner: [],
      artist: [],
      music: [],
      shooter: [],
    };

    await Promise.all(
      customGameTypes.map(async (type) => {
        const q = query(
          collection(db, "customGames"),
          where("teacherId", "==", tid),
          where("type", "==", type)
        );

        const snapshot = await getDocs(q);

        snapshot.forEach((docSnap) => {
          result[type].push({
            id: docSnap.id,
            ...docSnap.data(),
          });
        });

        result[type].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      })
    );

    setCustomGames(result);
  };

  const getActivityInfo = (type) => {
    return activityOptions.find((a) => a.value === type) || {
      label: type || "Activity",
      path: "/maze",
      icon: "📘",
    };
  };

  const getCustomType = (type) => {
    return getActivityInfo(type).customType || "";
  };

  const isCustomActivity = (type) => Boolean(getCustomType(type));

  const formatDate = (timestamp) => {
    if (!timestamp) return "-";
    return new Date(timestamp).toLocaleString("el-GR");
  };

  const handleActivityChange = (value) => {
    setActivityType(value);
    setSelectedCustomGame("");

    const text = defaultActivityText[value] || defaultActivityText.maze;
    setTitle(text.title);
    setDescription(text.description);
  };

  const handleCustomGameChange = (gameId) => {
    setSelectedCustomGame(gameId);

    const type = getCustomType(activityType);
    const game = customGames[type]?.find((g) => g.id === gameId);

    if (game) {
      setTitle(game.title || defaultActivityText[activityType].title);
      setDescription(defaultActivityText[activityType].description);
    }
  };

  const assignTask = async () => {
    if (!title.trim() || !description.trim() || !selectedClass) {
      setStatus("⚠ Fill all fields before assigning the activity.");
      return;
    }

    if (isCustomActivity(activityType) && !selectedCustomGame) {
      setStatus("⚠ Select a custom game first.");
      return;
    }

    const selectedClassData = classes.find((c) => c.id === selectedClass);
    const activityInfo = getActivityInfo(activityType);

    await addDoc(collection(db, "tasks"), {
      title: title.trim(),
      description: description.trim(),
      activityType,
      activityPath: activityInfo.path,
      customGameId: isCustomActivity(activityType) ? selectedCustomGame : "",
      customGameType: getCustomType(activityType),
      assignedBy: teacherId,
      assignedByName: teacherName,
      classId: selectedClass,
      className: selectedClassData?.name || "",
      status: "active",
      createdAt: Date.now(),
    });

    setSelectedClass("");
    setSelectedCustomGame("");
    setStatus("✅ Activity assigned to class!");

    loadTasks(teacherId);
  };

  const unassignTask = async (taskId, taskTitle) => {
    const confirmUnassign = window.confirm(
      `Unassign "${taskTitle}"? This activity will disappear from the students of this class.`
    );

    if (!confirmUnassign) return;

    try {
      await deleteDoc(doc(db, "tasks", taskId));
      setTasks((prev) => prev.filter((task) => task.id !== taskId));
      setStatus("✅ Activity unassigned and removed from students.");
    } catch (error) {
      console.error("Unassign activity error:", error);
      setStatus("❌ Could not unassign this activity. Try again.");
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  const totalStudents = useMemo(() => {
    return classes.reduce((sum, c) => sum + (c.students?.length || 0), 0);
  }, [classes]);

  const totalCustomGames = useMemo(() => {
    return Object.values(customGames).reduce((sum, list) => sum + list.length, 0);
  }, [customGames]);

  const filteredTasks = useMemo(() => {
    if (activityFilter === "all") return tasks;

    if (activityFilter === "custom") {
      return tasks.filter((t) => isCustomActivity(t.activityType));
    }

    return tasks.filter((t) => t.activityType === activityFilter || t.customGameType === activityFilter);
  }, [tasks, activityFilter]);

  const recentTasks = tasks.slice(0, 5);

  const selectedClassName = classes.find((c) => c.id === selectedClass)?.name || "";
  const selectedCustomType = getCustomType(activityType);
  const selectedCustomList = selectedCustomType ? customGames[selectedCustomType] || [] : [];

  if (loading) {
    return (
      <div style={styles.page}>
        <div style={styles.loadingCard}>Loading teacher dashboard...</div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <p style={styles.eyebrow}>Logic Builders</p>
          <h1 style={styles.title}>Teacher Dashboard</h1>
          <p style={styles.subtitle}>Welcome back, {teacherName || "Teacher"}</p>
        </div>

        <button onClick={handleLogout} style={styles.logout}>
          Logout
        </button>
      </div>

      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <span style={styles.statIcon}>🏫</span>
          <p style={styles.statLabel}>Total Classes</p>
          <h2 style={styles.statNumber}>{classes.length}</h2>
        </div>

        <div style={styles.statCard}>
          <span style={styles.statIcon}>👨‍🎓</span>
          <p style={styles.statLabel}>Total Students</p>
          <h2 style={styles.statNumber}>{totalStudents}</h2>
        </div>

        <div style={styles.statCard}>
          <span style={styles.statIcon}>📌</span>
          <p style={styles.statLabel}>Assigned Activities</p>
          <h2 style={styles.statNumber}>{tasks.length}</h2>
        </div>

        <div style={styles.statCard}>
          <span style={styles.statIcon}>🛠️</span>
          <p style={styles.statLabel}>Custom Games</p>
          <h2 style={styles.statNumber}>{totalCustomGames}</h2>
        </div>
      </div>

      <div style={styles.quickActionsCard}>
        <div>
          <h2 style={styles.sectionTitle}>Quick Actions</h2>
          <p style={styles.muted}>Manage classes, view progress or create your own games.</p>
        </div>

        <div style={styles.quickActions}>
          <button style={styles.navBtn} onClick={() => (window.location.href = "/teacher-classes")}>
            My Classes
          </button>

          <button style={styles.navBtn} onClick={() => (window.location.href = "/teacher-progress")}>
            Progress Reports
          </button>

          <button style={styles.navBtn} onClick={() => (window.location.href = "/maze-builder")}>
            Create Maze Game
          </button>

          <button style={styles.navBtn} onClick={() => (window.location.href = "/miner-builder")}>
            Create Miner Game
          </button>

          <button style={styles.navBtn} onClick={() => (window.location.href = "/artist-builder")}>
            Create Artist Game
          </button>

          <button style={styles.navBtn} onClick={() => (window.location.href = "/music-builder")}>
            Create Music Game
          </button>

          <button style={styles.navBtn} onClick={() => (window.location.href = "/shooter-builder")}>
            Create Shooter Game
          </button>
        </div>
      </div>

      <div style={styles.mainGrid}>
        <div style={styles.card}>
          <div style={styles.cardHeader}>
            <div>
              <h2 style={styles.sectionTitle}>Assign Activity</h2>
              <p style={styles.muted}>Choose an activity and assign it to one of your classes.</p>
            </div>
            <span style={styles.badge}>{getActivityInfo(activityType).icon} {getActivityInfo(activityType).label}</span>
          </div>

          <label style={styles.label}>Activity</label>
          <select
            style={styles.input}
            value={activityType}
            onChange={(e) => handleActivityChange(e.target.value)}
          >
            {activityOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          {isCustomActivity(activityType) && (
            <>
              <label style={styles.label}>Select {getActivityInfo(activityType).label}</label>
              <select
                style={styles.input}
                value={selectedCustomGame}
                onChange={(e) => handleCustomGameChange(e.target.value)}
              >
                <option value="">Select custom game</option>
                {selectedCustomList.map((game) => (
                  <option key={game.id} value={game.id}>
                    {game.title}
                  </option>
                ))}
              </select>

              {selectedCustomList.length === 0 && (
                <p style={styles.previewText}>No custom {selectedCustomType} games yet. Create one first from Quick Actions.</p>
              )}
            </>
          )}

          <label style={styles.label}>Task Title</label>
          <input
            style={styles.input}
            type="text"
            placeholder="Task title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <label style={styles.label}>Description</label>
          <textarea
            style={styles.textarea}
            placeholder="Task description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <label style={styles.label}>Class</label>
          <select
            style={styles.input}
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
          >
            <option value="">Select class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {selectedClassName && (
            <p style={styles.previewText}>
              This will be assigned to <strong>{selectedClassName}</strong>.
            </p>
          )}

          <button style={styles.primaryBtn} onClick={assignTask}>
            Assign Activity
          </button>

          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2 style={styles.sectionTitle}>Recent Activity</h2>
          <p style={styles.muted}>The latest activities you assigned.</p>

          {recentTasks.length === 0 ? (
            <div style={styles.emptyBox}>No recent activities yet.</div>
          ) : (
            <div style={styles.recentList}>
              {recentTasks.map((task) => {
                const info = getActivityInfo(task.activityType);

                return (
                  <div key={task.id} style={styles.recentItem}>
                    <div style={styles.recentIcon}>{info.icon}</div>
                    <div style={styles.recentContent}>
                      <strong>{task.title}</strong>
                      <p style={styles.recentText}>{task.className || "No class"}</p>
                      <small style={styles.smallText}>{formatDate(task.createdAt)}</small>
                    </div>

                    <button
                      style={styles.smallDangerBtn}
                      onClick={() => unassignTask(task.id, task.title)}
                    >
                      Unassign
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <h2 style={styles.sectionTitle}>Activities You Assigned</h2>
            <p style={styles.muted}>Filter and review all assigned activities.</p>
          </div>

          <select
            style={styles.filterSelect}
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value)}
          >
            <option value="all">All Activities</option>
            <option value="maze">Maze</option>
            <option value="miner">Miner</option>
            <option value="artist">Artist</option>
            <option value="music">Music</option>
            <option value="shooter">Shooter</option>
            <option value="custom">Custom Games</option>
          </select>
        </div>

        {filteredTasks.length === 0 ? (
          <div style={styles.emptyBox}>No activities found for this filter.</div>
        ) : (
          <div style={styles.activitiesGrid}>
            {filteredTasks.map((task) => {
              const info = getActivityInfo(task.activityType);

              return (
                <div key={task.id} style={styles.activityCard}>
                  <div style={styles.activityTop}>
                    <span style={styles.activityIcon}>{info.icon}</span>
                    <span style={styles.activePill}>{task.status || "active"}</span>
                  </div>

                  <h3 style={styles.activityTitle}>{task.title}</h3>
                  <p style={styles.activityDescription}>{task.description}</p>

                  <div style={styles.activityMeta}>
                    <span>Class</span>
                    <strong>{task.className || "-"}</strong>
                  </div>

                  <div style={styles.activityMeta}>
                    <span>Type</span>
                    <strong>{info.label}</strong>
                  </div>

                  <div style={styles.activityMeta}>
                    <span>Created</span>
                    <strong>{formatDate(task.createdAt)}</strong>
                  </div>

                  <button
                    style={styles.dangerBtn}
                    onClick={() => unassignTask(task.id, task.title)}
                  >
                    Unassign Activity
                  </button>
                </div>
              );
            })}
          </div>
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
  loadingCard: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    marginBottom: "25px",
  },
  eyebrow: {
    color: "#2563eb",
    fontWeight: "bold",
    margin: 0,
    letterSpacing: "0.5px",
    textTransform: "uppercase",
  },
  title: {
    margin: "6px 0",
    fontSize: "34px",
  },
  subtitle: {
    margin: 0,
    color: "#6b7280",
  },
  logout: {
    background: "#111827",
    color: "white",
    border: "none",
    padding: "11px 18px",
    borderRadius: "10px",
    cursor: "pointer",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
    gap: "18px",
    marginBottom: "22px",
  },
  statCard: {
    background: "white",
    padding: "22px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
  },
  statIcon: {
    fontSize: "28px",
  },
  statLabel: {
    color: "#6b7280",
    margin: "12px 0 4px",
  },
  statNumber: {
    margin: 0,
    fontSize: "32px",
  },
  quickActionsCard: {
    background: "#111827",
    color: "white",
    padding: "22px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    marginBottom: "22px",
    flexWrap: "wrap",
  },
  quickActions: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
  },
  navBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "11px 15px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  mainGrid: {
    display: "grid",
    gridTemplateColumns: "minmax(300px, 2fr) minmax(260px, 1fr)",
    gap: "22px",
    marginBottom: "22px",
  },
  card: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    marginBottom: "22px",
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "15px",
    marginBottom: "18px",
    flexWrap: "wrap",
  },
  sectionTitle: {
    margin: "0 0 6px",
  },
  muted: {
    margin: 0,
    color: "#6b7280",
  },
  badge: {
    background: "#dbeafe",
    color: "#1d4ed8",
    padding: "8px 12px",
    borderRadius: "999px",
    fontWeight: "bold",
    whiteSpace: "nowrap",
  },
  label: {
    display: "block",
    fontWeight: "bold",
    marginBottom: "6px",
  },
  input: {
    width: "100%",
    padding: "12px",
    marginBottom: "14px",
    borderRadius: "10px",
    border: "1px solid #d1d5db",
    boxSizing: "border-box",
    background: "white",
  },
  textarea: {
    width: "100%",
    padding: "12px",
    minHeight: "95px",
    marginBottom: "14px",
    borderRadius: "10px",
    border: "1px solid #d1d5db",
    boxSizing: "border-box",
    resize: "vertical",
  },
  previewText: {
    background: "#f9fafb",
    padding: "12px",
    borderRadius: "10px",
    marginTop: "-4px",
  },
  primaryBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "13px 18px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
    width: "100%",
  },
  status: {
    color: "#2563eb",
    fontWeight: "bold",
    marginTop: "12px",
  },
  recentList: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    marginTop: "18px",
  },
  recentItem: {
    display: "flex",
    gap: "12px",
    background: "#f9fafb",
    padding: "12px",
    borderRadius: "14px",
    alignItems: "center",
  },
  recentIcon: {
    width: "42px",
    height: "42px",
    background: "#dbeafe",
    borderRadius: "12px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "22px",
    flexShrink: 0,
  },
  recentContent: {
    flex: 1,
    minWidth: 0,
  },
  recentText: {
    margin: "4px 0",
    color: "#4b5563",
  },
  smallText: {
    color: "#6b7280",
  },
  filterSelect: {
    padding: "10px 12px",
    borderRadius: "10px",
    border: "1px solid #d1d5db",
    background: "white",
  },
  emptyBox: {
    background: "#f9fafb",
    color: "#6b7280",
    padding: "18px",
    borderRadius: "14px",
    marginTop: "15px",
  },
  activitiesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "16px",
  },
  activityCard: {
    background: "#f9fafb",
    padding: "18px",
    borderRadius: "16px",
    border: "1px solid #e5e7eb",
  },
  activityTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
  },
  activityIcon: {
    fontSize: "28px",
  },
  activePill: {
    background: "#dcfce7",
    color: "#166534",
    padding: "5px 9px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "bold",
    textTransform: "capitalize",
  },
  activityTitle: {
    margin: "0 0 8px",
  },
  activityDescription: {
    color: "#4b5563",
    minHeight: "42px",
  },
  activityMeta: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
    padding: "9px 0",
    borderTop: "1px solid #e5e7eb",
    color: "#6b7280",
  },
  dangerBtn: {
    width: "100%",
    marginTop: "14px",
    background: "#fee2e2",
    color: "#991b1b",
    border: "1px solid #fecaca",
    padding: "11px 14px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  smallDangerBtn: {
    background: "#fee2e2",
    color: "#991b1b",
    border: "1px solid #fecaca",
    padding: "8px 10px",
    borderRadius: "9px",
    cursor: "pointer",
    fontWeight: "bold",
    flexShrink: 0,
  },
};
