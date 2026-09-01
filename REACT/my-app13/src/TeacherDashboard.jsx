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
  { value: "code-quest", label: "Code Quest", path: "/code-quest-game", icon: "🚀" },
  { value: "custom-code-quest", label: "Custom Code Quest", path: "/code-quest-game", icon: "🧠", customType: "code-quest" },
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
    description: "Use angles and programming blocks to defeat the target.",
  },
  "custom-shooter": {
    title: "Custom Target Shooter",
    description: "Complete the custom shooter challenge created by your teacher.",
  },
  "code-quest": {
    title: "Code Quest",
    description:
      "Complete advanced missions combining navigation, mining, combat, loops, conditionals, functions and variables.",
  },
  "custom-code-quest": {
    title: "Custom Code Quest",
    description:
      "Complete the advanced Code Quest mission designed by your teacher.",
  },
};

const customGameTypes = [
  "maze",
  "miner",
  "artist",
  "music",
  "shooter",
  "code-quest",
];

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
    "code-quest": [],
  });
  const [selectedCustomGame, setSelectedCustomGame] = useState("");
  const [title, setTitle] = useState("Maze Game");
  const [description, setDescription] = useState(
    "Complete the maze activity."
  );
  const [tasks, setTasks] = useState([]);
  const [status, setStatus] = useState("");
  const [activityFilter, setActivityFilter] = useState("all");
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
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

      setTeacherName(snap.data().name || "Teacher");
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

    snapshot.forEach((item) => {
      const data = item.data();

      if (data.teacherId === tid) {
        list.push({ id: item.id, ...data });
      }
    });

    setClasses(list);
  };

  const loadTasks = async (tid) => {
    const snapshot = await getDocs(collection(db, "tasks"));
    const list = [];

    snapshot.forEach((item) => {
      const data = item.data();

      if (data.assignedBy === tid) {
        list.push({ id: item.id, ...data });
      }
    });

    list.sort(
      (a, b) =>
        Number(b.createdAt || 0) -
        Number(a.createdAt || 0)
    );

    setTasks(list);
  };

  const loadCustomGames = async (tid) => {
    const result = {
      maze: [],
      miner: [],
      artist: [],
      music: [],
      shooter: [],
      "code-quest": [],
    };

    await Promise.all(
      customGameTypes.map(async (type) => {
        const q = query(
          collection(db, "customGames"),
          where("teacherId", "==", tid),
          where("type", "==", type)
        );

        const snapshot = await getDocs(q);

        snapshot.forEach((item) => {
          result[type].push({
            id: item.id,
            ...item.data(),
          });
        });

        result[type].sort(
          (a, b) =>
            Number(b.createdAt || b.updatedAt || 0) -
            Number(a.createdAt || a.updatedAt || 0)
        );
      })
    );

    setCustomGames(result);
  };

  const getActivityInfo = (type) =>
    activityOptions.find((option) => option.value === type) || {
      label: type || "Activity",
      path: "/maze",
      icon: "📘",
    };

  const getCustomType = (type) =>
    getActivityInfo(type).customType || "";

  const isCustomActivity = (type) =>
    Boolean(getCustomType(type));

  const handleActivityChange = (value) => {
    setActivityType(value);
    setSelectedCustomGame("");

    const text =
      defaultActivityText[value] ||
      defaultActivityText.maze;

    setTitle(text.title);
    setDescription(text.description);
    setStatus("");
  };

  const handleCustomGameChange = (gameId) => {
    setSelectedCustomGame(gameId);

    const type = getCustomType(activityType);
    const game = customGames[type]?.find(
      (item) => item.id === gameId
    );

    if (game) {
      setTitle(
        game.title ||
          defaultActivityText[activityType]?.title ||
          "Custom Activity"
      );

      setDescription(
        defaultActivityText[activityType]?.description ||
          "Complete the custom activity."
      );
    }
  };

  const assignTask = async () => {
    if (
      !title.trim() ||
      !description.trim() ||
      !selectedClass
    ) {
      setStatus(
        "⚠ Fill all fields before assigning the activity."
      );
      return;
    }

    if (
      isCustomActivity(activityType) &&
      !selectedCustomGame
    ) {
      setStatus("⚠ Select a custom game first.");
      return;
    }

    const selectedClassData = classes.find(
      (item) => item.id === selectedClass
    );

    const info = getActivityInfo(activityType);

    await addDoc(collection(db, "tasks"), {
      title: title.trim(),
      description: description.trim(),
      activityType,
      activityPath: info.path,
      customGameId: isCustomActivity(activityType)
        ? selectedCustomGame
        : "",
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

    await loadTasks(teacherId);
  };

  const unassignTask = async (taskId, taskTitle) => {
    const ok = window.confirm(
      `Unassign "${taskTitle || "this activity"}"?`
    );

    if (!ok) return;

    await deleteDoc(doc(db, "tasks", taskId));
    setStatus("✅ Activity unassigned.");
    await loadTasks(teacherId);
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  const totalStudents = useMemo(
    () =>
      classes.reduce(
        (sum, item) =>
          sum + (item.students?.length || 0),
        0
      ),
    [classes]
  );

  const totalCustomGames = useMemo(
    () =>
      Object.values(customGames).reduce(
        (sum, list) => sum + list.length,
        0
      ),
    [customGames]
  );

  const filteredTasks = useMemo(() => {
    if (activityFilter === "all") return tasks;

    if (activityFilter === "custom") {
      return tasks.filter((task) =>
        task.activityType?.startsWith("custom-")
      );
    }

    return tasks.filter(
      (task) =>
        task.activityType === activityFilter ||
        task.customGameType === activityFilter
    );
  }, [tasks, activityFilter]);

  const recentTasks = tasks.slice(0, 5);
  const selectedCustomType =
    getCustomType(activityType);
  const selectedCustomList = selectedCustomType
    ? customGames[selectedCustomType] || []
    : [];

  if (loading) {
    return (
      <div style={styles.page}>
        <div style={styles.card}>
          Loading teacher dashboard...
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <p style={styles.eyebrow}>Logic Builders</p>
          <h1 style={styles.title}>Teacher Dashboard</h1>
          <p style={styles.subtitle}>
            Welcome back, {teacherName}
          </p>
        </div>

        <button
          style={styles.logout}
          onClick={handleLogout}
        >
          Logout
        </button>
      </div>

      <div style={styles.statsGrid}>
        <Stat
          icon="🏫"
          label="Total Classes"
          value={classes.length}
        />
        <Stat
          icon="👨‍🎓"
          label="Total Students"
          value={totalStudents}
        />
        <Stat
          icon="📌"
          label="Assigned Activities"
          value={tasks.length}
        />
        <Stat
          icon="🛠️"
          label="Custom Games"
          value={totalCustomGames}
        />
      </div>

      <div style={styles.quickCard}>
        <div>
          <h2 style={styles.sectionTitle}>Quick Actions</h2>
          <p style={styles.subtitle}>
            Manage classes, inspect progress or build a custom activity.
          </p>
        </div>

        <div style={styles.quickActions}>
          <button
            type="button"
            style={{
              ...styles.managementBtn,
              ...styles.classesBtn,
            }}
            onClick={() =>
              (window.location.href = "/teacher-classes")
            }
          >
            <span style={styles.managementIcon}>🏫</span>
            <span style={styles.managementCopy}>
              <strong>My Classes</strong>
              <small>Classes & students</small>
            </span>
          </button>

          <button
            type="button"
            style={{
              ...styles.managementBtn,
              ...styles.progressBtn,
            }}
            onClick={() =>
              (window.location.href = "/teacher-progress")
            }
          >
            <span style={styles.managementIcon}>📊</span>
            <span style={styles.managementCopy}>
              <strong>Progress Reports</strong>
              <small>Student performance</small>
            </span>
          </button>

          <button
            type="button"
            style={{
              ...styles.managementBtn,
              ...styles.announcementsBtn,
            }}
            onClick={() =>
              (window.location.href =
                "/teacher-announcements")
            }
          >
            <span style={styles.managementIcon}>📢</span>
            <span style={styles.managementCopy}>
              <strong>Announcements</strong>
              <small>Message your classes</small>
            </span>
          </button>

          <div style={styles.quickDivider} />

          <div style={styles.createMenuWrap}>
            <button
              type="button"
              style={styles.createGameBtn}
              onClick={() =>
                setCreateMenuOpen((prev) => !prev)
              }
            >
              <span>➕ Create Game</span>
              <span
                style={{
                  ...styles.chevron,
                  transform: createMenuOpen
                    ? "rotate(180deg)"
                    : "rotate(0deg)",
                }}
              >
                ▾
              </span>
            </button>

            {createMenuOpen && (
              <div style={styles.createDropdown}>
                <CreateMenuItem
                  icon="🧩"
                  label="Maze Game"
                  href="/maze-builder"
                />
                <CreateMenuItem
                  icon="⛏️"
                  label="Miner Game"
                  href="/miner-builder"
                />
                <CreateMenuItem
                  icon="🎨"
                  label="Artist Game"
                  href="/artist-builder"
                />
                <CreateMenuItem
                  icon="🎵"
                  label="Music Game"
                  href="/music-builder"
                />
                <CreateMenuItem
                  icon="🎯"
                  label="Shooter Game"
                  href="/shooter-builder"
                />
                <div style={styles.dropdownDivider} />
                <CreateMenuItem
                  icon="🚀"
                  label="Code Quest"
                  href="/code-quest-builder"
                  featured
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={styles.mainGrid}>
        <div style={styles.card}>
          <div style={styles.cardHeader}>
            <div>
              <h2 style={styles.sectionTitle}>
                Assign Activity
              </h2>
              <p style={styles.subtitle}>
                Choose a built-in or teacher-created activity.
              </p>
            </div>

            <span style={styles.badge}>
              {getActivityInfo(activityType).icon}{" "}
              {getActivityInfo(activityType).label}
            </span>
          </div>

          <label style={styles.label}>Activity</label>
          <select
            style={styles.input}
            value={activityType}
            onChange={(event) =>
              handleActivityChange(event.target.value)
            }
          >
            {activityOptions.map((option) => (
              <option
                key={option.value}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>

          {isCustomActivity(activityType) && (
            <>
              <label style={styles.label}>
                Select{" "}
                {getActivityInfo(activityType).label}
              </label>

              <select
                style={styles.input}
                value={selectedCustomGame}
                onChange={(event) =>
                  handleCustomGameChange(
                    event.target.value
                  )
                }
              >
                <option value="">
                  Select custom game
                </option>

                {selectedCustomList.map((game) => (
                  <option
                    key={game.id}
                    value={game.id}
                  >
                    {game.title}
                  </option>
                ))}
              </select>

              {selectedCustomList.length === 0 && (
                <p style={styles.help}>
                  No custom {selectedCustomType} games yet.
                </p>
              )}

              {activityType === "custom-code-quest" &&
                selectedCustomGame && (
                  <button
                    type="button"
                    style={styles.editBtn}
                    onClick={() =>
                      (window.location.href = `/code-quest-builder?edit=${selectedCustomGame}`)
                    }
                  >
                    Edit Selected Code Quest
                  </button>
                )}
            </>
          )}

          <label style={styles.label}>Task Title</label>
          <input
            style={styles.input}
            value={title}
            onChange={(event) =>
              setTitle(event.target.value)
            }
          />

          <label style={styles.label}>Description</label>
          <textarea
            style={styles.textarea}
            value={description}
            onChange={(event) =>
              setDescription(event.target.value)
            }
          />

          <label style={styles.label}>Class</label>
          <select
            style={styles.input}
            value={selectedClass}
            onChange={(event) =>
              setSelectedClass(event.target.value)
            }
          >
            <option value="">Select class</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>

          <button
            style={styles.primaryBtn}
            onClick={assignTask}
          >
            Assign Activity
          </button>

          {status && (
            <p style={styles.status}>{status}</p>
          )}
        </div>

        <div style={styles.card}>
          <h2 style={styles.sectionTitle}>
            Recent Activity
          </h2>

          {recentTasks.length === 0 ? (
            <div style={styles.empty}>
              No recent activities yet.
            </div>
          ) : (
            <div style={styles.recentList}>
              {recentTasks.map((task) => {
                const info =
                  getActivityInfo(task.activityType);

                return (
                  <div
                    key={task.id}
                    style={styles.recentItem}
                  >
                    <span style={styles.recentIcon}>
                      {info.icon}
                    </span>

                    <div style={{ flex: 1 }}>
                      <strong>{task.title}</strong>
                      <div style={styles.small}>
                        {task.className || "No class"}
                      </div>
                    </div>

                    <button
                      style={styles.smallDanger}
                      onClick={() =>
                        unassignTask(
                          task.id,
                          task.title
                        )
                      }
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
            <h2 style={styles.sectionTitle}>
              Activities You Assigned
            </h2>
            <p style={styles.subtitle}>
              Review and filter assignments.
            </p>
          </div>

          <select
            style={styles.filter}
            value={activityFilter}
            onChange={(event) =>
              setActivityFilter(event.target.value)
            }
          >
            <option value="all">All Activities</option>
            <option value="maze">Maze</option>
            <option value="miner">Miner</option>
            <option value="artist">Artist</option>
            <option value="music">Music</option>
            <option value="shooter">Shooter</option>
            <option value="code-quest">Code Quest</option>
            <option value="custom">Custom Games</option>
          </select>
        </div>

        {filteredTasks.length === 0 ? (
          <div style={styles.empty}>
            No activities found for this filter.
          </div>
        ) : (
          <div style={styles.activitiesGrid}>
            {filteredTasks.map((task) => {
              const info =
                getActivityInfo(task.activityType);

              return (
                <div
                  key={task.id}
                  style={styles.activityCard}
                >
                  <div style={styles.activityTop}>
                    <span style={styles.activityIcon}>
                      {info.icon}
                    </span>
                    <span style={styles.activePill}>
                      {task.status || "active"}
                    </span>
                  </div>

                  <h3>{task.title}</h3>
                  <p style={styles.description}>
                    {task.description}
                  </p>

                  <Meta
                    label="Class"
                    value={task.className || "-"}
                  />
                  <Meta
                    label="Type"
                    value={info.label}
                  />

                  <button
                    style={styles.unassignBtn}
                    onClick={() =>
                      unassignTask(
                        task.id,
                        task.title
                      )
                    }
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

function Stat({ icon, label, value }) {
  return (
    <div style={styles.statCard}>
      <span style={styles.statIcon}>{icon}</span>
      <p style={styles.statLabel}>{label}</p>
      <h2 style={styles.statValue}>{value}</h2>
    </div>
  );
}

function NavButton({ href, children }) {
  return (
    <button
      style={styles.navBtn}
      onClick={() => (window.location.href = href)}
    >
      {children}
    </button>
  );
}

function CreateMenuItem({
  icon,
  label,
  href,
  featured = false,
}) {
  return (
    <button
      type="button"
      style={{
        ...styles.createMenuItem,
        ...(featured
          ? styles.createMenuItemFeatured
          : {}),
      }}
      onClick={() =>
        (window.location.href = href)
      }
    >
      <span style={styles.createMenuIcon}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}

function Meta({ label, value }) {
  return (
    <div style={styles.meta}>
      <span>{label}</span>
      <strong>{value}</strong>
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
    marginBottom: "24px",
  },
  eyebrow: {
    margin: 0,
    color: "#2563eb",
    fontSize: "12px",
    textTransform: "uppercase",
    fontWeight: "bold",
  },
  title: {
    margin: "6px 0",
    fontSize: "34px",
  },
  subtitle: {
    margin: 0,
    color: "#6b7280",
    lineHeight: 1.45,
  },
  logout: {
    border: "none",
    borderRadius: "10px",
    padding: "11px 16px",
    background: "#111827",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit, minmax(180px, 1fr))",
    gap: "16px",
    marginBottom: "20px",
  },
  statCard: {
    background: "white",
    padding: "20px",
    borderRadius: "18px",
    boxShadow: "0 6px 18px rgba(0,0,0,.07)",
  },
  statIcon: {
    fontSize: "24px",
  },
  statLabel: {
    margin: "8px 0 3px",
    color: "#6b7280",
  },
  statValue: {
    margin: 0,
  },
  quickCard: {
    background: "white",
    padding: "22px",
    borderRadius: "18px",
    boxShadow: "0 6px 18px rgba(0,0,0,.07)",
    marginBottom: "20px",
  },
  sectionTitle: {
    margin: "0 0 6px",
  },
  quickActions: {
    display: "flex",
    alignItems: "stretch",
    flexWrap: "wrap",
    gap: "12px",
    marginTop: "15px",
  },
  managementBtn: {
    minWidth: "215px",
    display: "flex",
    alignItems: "center",
    gap: "11px",
    borderRadius: "12px",
    padding: "11px 14px",
    cursor: "pointer",
    textAlign: "left",
    fontFamily: "inherit",
    boxShadow: "0 3px 10px rgba(15,23,42,.06)",
  },
  classesBtn: {
    border: "1px solid #bfdbfe",
    background: "#eff6ff",
    color: "#1e40af",
  },
  progressBtn: {
    border: "1px solid #ddd6fe",
    background: "#f5f3ff",
    color: "#5b21b6",
  },
  announcementsBtn: {
    border: "1px solid #fde68a",
    background: "#fffbeb",
    color: "#92400e",
  },
  managementIcon: {
    width: "36px",
    height: "36px",
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    borderRadius: "10px",
    background: "rgba(255,255,255,.82)",
    fontSize: "19px",
  },
  managementCopy: {
    display: "grid",
    gap: "2px",
  },
  quickDivider: {
    width: "1px",
    minHeight: "48px",
    alignSelf: "center",
    background: "#e5e7eb",
    margin: "0 2px",
  },
  createMenuWrap: {
    position: "relative",
    minWidth: "190px",
  },
  createGameBtn: {
    width: "100%",
    minHeight: "60px",
    height: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    border: "none",
    borderRadius: "12px",
    padding: "11px 15px",
    background: "#111827",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
    fontFamily: "inherit",
    boxShadow: "0 4px 12px rgba(17,24,39,.13)",
  },
  chevron: {
    display: "inline-block",
    transition: "transform .18s ease",
    fontSize: "15px",
  },
  createDropdown: {
    position: "absolute",
    top: "calc(100% + 8px)",
    right: 0,
    zIndex: 40,
    width: "235px",
    padding: "7px",
    border: "1px solid #e5e7eb",
    borderRadius: "12px",
    background: "white",
    boxShadow: "0 16px 34px rgba(15,23,42,.17)",
  },
  createMenuItem: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    border: "none",
    borderRadius: "9px",
    padding: "10px 11px",
    background: "transparent",
    color: "#334155",
    cursor: "pointer",
    textAlign: "left",
    fontFamily: "inherit",
    fontWeight: "bold",
  },
  createMenuItemFeatured: {
    background: "#eff6ff",
    color: "#1e40af",
  },
  createMenuIcon: {
    width: "27px",
    textAlign: "center",
    fontSize: "18px",
  },
  dropdownDivider: {
    height: "1px",
    background: "#e5e7eb",
    margin: "5px 4px",
  },
  navBtn: {
    border: "none",
    borderRadius: "9px",
    padding: "10px 12px",
    background: "#e2e8f0",
    color: "#334155",
    cursor: "pointer",
    fontWeight: "bold",
  },
  mainGrid: {
    display: "grid",
    gridTemplateColumns:
      "minmax(420px, 1fr) minmax(340px, .8fr)",
    gap: "20px",
    marginBottom: "20px",
  },
  card: {
    background: "white",
    padding: "22px",
    borderRadius: "18px",
    boxShadow: "0 6px 18px rgba(0,0,0,.07)",
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "15px",
    flexWrap: "wrap",
  },
  badge: {
    borderRadius: "999px",
    padding: "7px 10px",
    background: "#dbeafe",
    color: "#1e40af",
    fontWeight: "bold",
    fontSize: "12px",
  },
  label: {
    display: "block",
    marginTop: "14px",
    marginBottom: "6px",
    fontWeight: "bold",
    fontSize: "13px",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "10px",
    background: "white",
  },
  textarea: {
    width: "100%",
    minHeight: "90px",
    boxSizing: "border-box",
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "10px",
    resize: "vertical",
    fontFamily: "inherit",
  },
  help: {
    color: "#64748b",
    fontSize: "12px",
  },
  editBtn: {
    width: "100%",
    marginTop: "8px",
    border: "none",
    borderRadius: "9px",
    padding: "9px",
    background: "#ede9fe",
    color: "#5b21b6",
    cursor: "pointer",
    fontWeight: "bold",
  },
  primaryBtn: {
    width: "100%",
    marginTop: "16px",
    border: "none",
    borderRadius: "10px",
    padding: "11px",
    background: "#2563eb",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  status: {
    color: "#2563eb",
    fontWeight: "bold",
  },
  recentList: {
    display: "grid",
    gap: "10px",
    marginTop: "14px",
  },
  recentItem: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    padding: "10px",
    borderRadius: "12px",
    background: "#f8fafc",
  },
  recentIcon: {
    fontSize: "22px",
  },
  small: {
    marginTop: "4px",
    color: "#64748b",
    fontSize: "12px",
  },
  smallDanger: {
    border: "none",
    borderRadius: "8px",
    padding: "7px",
    background: "#fee2e2",
    color: "#991b1b",
    cursor: "pointer",
    fontWeight: "bold",
    fontSize: "11px",
  },
  filter: {
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "9px",
    background: "white",
  },
  empty: {
    marginTop: "14px",
    padding: "16px",
    borderRadius: "12px",
    background: "#f8fafc",
    color: "#64748b",
  },
  activitiesGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit, minmax(250px, 1fr))",
    gap: "14px",
    marginTop: "16px",
  },
  activityCard: {
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "16px",
    background: "#f9fafb",
  },
  activityTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  activityIcon: {
    fontSize: "26px",
  },
  activePill: {
    padding: "5px 8px",
    borderRadius: "999px",
    background: "#dcfce7",
    color: "#166534",
    fontSize: "11px",
    fontWeight: "bold",
  },
  description: {
    color: "#64748b",
    minHeight: "38px",
  },
  meta: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
    padding: "6px 0",
    borderTop: "1px solid #e5e7eb",
    fontSize: "12px",
  },
  unassignBtn: {
    width: "100%",
    marginTop: "12px",
    border: "none",
    borderRadius: "9px",
    padding: "9px",
    background: "#fee2e2",
    color: "#991b1b",
    cursor: "pointer",
    fontWeight: "bold",
  },
};

