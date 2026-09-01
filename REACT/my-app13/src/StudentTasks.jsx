import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
} from "firebase/firestore";

const GAME_ORDER = ["maze", "artist", "music", "miner", "shooter", "code-quest"];

const GAME_INFO = {
  maze: {
    label: "Maze",
    icon: "🧩",
    accent: "#2563eb",
    soft: "#dbeafe",
  },
  artist: {
    label: "Artist",
    icon: "🎨",
    accent: "#7c3aed",
    soft: "#ede9fe",
  },
  music: {
    label: "Music",
    icon: "🎵",
    accent: "#db2777",
    soft: "#fce7f3",
  },
  miner: {
    label: "Miner",
    icon: "⛏️",
    accent: "#d97706",
    soft: "#fef3c7",
  },
  shooter: {
    label: "Target Shooter",
    icon: "🎯",
    accent: "#dc2626",
    soft: "#fee2e2",
  },
  "code-quest": {
    label: "Code Quest",
    icon: "🚀",
    accent: "#0f766e",
    soft: "#ccfbf1",
  },
};

const normalizeGameType = (value = "") => {
  const type = String(value).toLowerCase();

  if (type.includes("maze")) return "maze";
  if (type.includes("artist")) return "artist";
  if (type.includes("music")) return "music";
  if (type.includes("miner")) return "miner";
  if (type.includes("shooter")) return "shooter";
  if (type.includes("code-quest") || type.includes("code quest")) return "code-quest";

  return "";
};

const clampScore = (value) => {
  const score = Number(value);
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(score, 100));
};

const formatDate = (timestamp) => {
  if (!timestamp) return "";

  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function StudentTasks() {
  const [studentId, setStudentId] = useState("");
  const [studentName, setStudentName] = useState("");
  const [myClasses, setMyClasses] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [progressRecords, setProgressRecords] = useState([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAchievements, setShowAchievements] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }

      try {
        const snap = await getDoc(doc(db, "users", user.uid));

        if (!snap.exists() || snap.data().role !== "student") {
          window.location.href = "/login";
          return;
        }

        setStudentId(user.uid);
        setStudentName(snap.data().name || "Student");
        await loadStudentDashboard(user.uid);
      } catch (error) {
        console.error("Student dashboard load error:", error);
        setStatus("Could not load your activities right now.");
        setLoading(false);
      }
    });

    return () => unsub();
  }, []);

  const loadStudentDashboard = async (uid) => {
    setLoading(true);
    setStatus("");

    try {
      const [classSnapshot, taskSnapshot, progressSnapshot] = await Promise.all([
        getDocs(collection(db, "classes")),
        getDocs(collection(db, "tasks")),
        getDocs(collection(db, "progress")),
      ]);

      const joinedClasses = [];

      classSnapshot.forEach((docSnap) => {
        const data = docSnap.data();

        if (Array.isArray(data.students) && data.students.includes(uid)) {
          joinedClasses.push({
            id: docSnap.id,
            ...data,
          });
        }
      });

      const joinedClassIds = new Set(joinedClasses.map((c) => c.id));
      const taskList = [];

      taskSnapshot.forEach((docSnap) => {
        const data = docSnap.data();

        if (joinedClassIds.has(data.classId)) {
          taskList.push({
            id: docSnap.id,
            ...data,
          });
        }
      });

      const studentProgress = [];

      progressSnapshot.forEach((docSnap) => {
        const data = docSnap.data();

        if (data.studentId === uid) {
          studentProgress.push({
            id: docSnap.id,
            ...data,
          });
        }
      });

      setMyClasses(joinedClasses);
      setTasks(taskList);
      setProgressRecords(studentProgress);
    } catch (error) {
      console.error("Load student dashboard error:", error);
      setStatus("Could not load your dashboard data.");
    } finally {
      setLoading(false);
    }
  };

  const taskById = useMemo(
    () => new Map(tasks.map((task) => [task.id, task])),
    [tasks]
  );

  const getRecordGameKey = (record) => {
    const fromProgress = normalizeGameType(record.activityType);
    if (fromProgress) return fromProgress;

    const task = taskById.get(record.taskId);
    return normalizeGameType(task?.activityType);
  };

  const dashboardStats = useMemo(() => {
    const gameStats = Object.fromEntries(
      GAME_ORDER.map((key) => [
        key,
        {
          key,
          completedLevels: new Set(),
          bestScores: new Map(),
          attempts: 0,
          played: false,
        },
      ])
    );

    progressRecords.forEach((record) => {
      const gameKey = getRecordGameKey(record);
      if (!gameKey || !gameStats[gameKey]) return;

      const game = gameStats[gameKey];

      if (record.status !== "started") {
        game.played = true;
        game.attempts += 1;
      }

      if (record.status !== "completed") return;

      const level = Number(record.level);
      if (!Number.isFinite(level) || level < 1 || level > 10) return;

      game.completedLevels.add(level);

      const currentBest = game.bestScores.get(level) || 0;
      game.bestScores.set(level, Math.max(currentBest, clampScore(record.score)));
    });

    const cards = GAME_ORDER.map((key) => {
      const game = gameStats[key];
      const completedCount = game.completedLevels.size;
      const highestLevel = completedCount
        ? Math.max(...game.completedLevels)
        : 0;
      const points = [...game.bestScores.values()].reduce(
        (sum, score) => sum + score,
        0
      );

      return {
        ...game,
        ...GAME_INFO[key],
        completedCount,
        highestLevel,
        points,
        percent: Math.round((completedCount / 10) * 100),
      };
    });

    const totalPoints = cards.reduce((sum, game) => sum + game.points, 0);
    const levelsCompleted = cards.reduce(
      (sum, game) => sum + game.completedCount,
      0
    );
    const gamesPlayed = cards.filter((game) => game.played).length;

    const allBestScores = cards.flatMap((game) => [
      ...game.bestScores.values(),
    ]);

    const averageScore = allBestScores.length
      ? Math.round(
          allBestScores.reduce((sum, score) => sum + score, 0) /
            allBestScores.length
        )
      : 0;

    return {
      gameCards: cards,
      totalPoints,
      levelsCompleted,
      gamesPlayed,
      averageScore,
    };
  }, [progressRecords, taskById]);

  const taskStats = useMemo(() => {
    const result = {};

    tasks.forEach((task) => {
      const records = progressRecords.filter(
        (record) => record.taskId === task.id
      );

      const completedLevels = new Set();
      const bestScores = new Map();

      records.forEach((record) => {
        if (record.status !== "completed") return;

        const level = Number(record.level);
        if (!Number.isFinite(level) || level < 1 || level > 10) return;

        completedLevels.add(level);
        bestScores.set(
          level,
          Math.max(bestScores.get(level) || 0, clampScore(record.score))
        );
      });

      const completedCount = completedLevels.size;
      const highestLevel = completedCount
        ? Math.max(...completedLevels)
        : 0;
      const points = [...bestScores.values()].reduce(
        (sum, score) => sum + score,
        0
      );

      result[task.id] = {
        hasStarted: records.length > 0,
        completed: completedLevels.has(10),
        completedCount,
        highestLevel,
        points,
        percent: Math.round((completedCount / 10) * 100),
      };
    });

    return result;
  }, [tasks, progressRecords]);

  const recentActivity = useMemo(() => {
    return [...progressRecords]
      .filter((record) => record.status !== "started")
      .sort(
        (a, b) =>
          Number(b.completedAt || b.startedAt || 0) -
          Number(a.completedAt || a.startedAt || 0)
      )
      .slice(0, 5);
  }, [progressRecords]);

  const achievements = useMemo(() => {
    const anyLevelFive = dashboardStats.gameCards.some(
      (game) => game.highestLevel >= 5
    );

    const anyCoreGameComplete = dashboardStats.gameCards.some(
      (game) => game.completedCount >= 10
    );

    const allSixStarted = dashboardStats.gamesPlayed >= 6;

    const allSixHaveCompletion = dashboardStats.gameCards.every(
      (game) => game.completedCount >= 1
    );

    const bestCompletedScores = dashboardStats.gameCards.flatMap((game) => [
      ...game.bestScores.values(),
    ]);

    const perfectScoreCount = bestCompletedScores.filter(
      (score) => score >= 100
    ).length;

    const anyPerfectScore = perfectScoreCount >= 1;

    // A custom game is considered completed when the same custom task
    // has completed records for all 10 levels.
    const customTaskLevels = new Map();

    progressRecords.forEach((record) => {
      const type = String(record.activityType || "").toLowerCase();
      if (!type.startsWith("custom-")) return;
      if (record.status !== "completed") return;
      if (!record.taskId) return;

      const level = Number(record.level);
      if (!Number.isFinite(level) || level < 1 || level > 10) return;

      if (!customTaskLevels.has(record.taskId)) {
        customTaskLevels.set(record.taskId, new Set());
      }

      customTaskLevels.get(record.taskId).add(level);
    });

    const anyCustomGameComplete = [...customTaskLevels.values()].some(
      (levels) => levels.size >= 10
    );

    return [
      {
        icon: "🌟",
        title: "First Steps",
        text: "Complete your first level",
        unlocked: dashboardStats.levelsCompleted >= 1,
      },
      {
        icon: "🚀",
        title: "Getting Started",
        text: "Complete 5 levels in total",
        unlocked: dashboardStats.levelsCompleted >= 5,
      },
      {
        icon: "🔟",
        title: "Double Digits",
        text: "Complete 10 levels in total",
        unlocked: dashboardStats.levelsCompleted >= 10,
      },
      {
        icon: "🧭",
        title: "Code Explorer",
        text: "Play 3 different games",
        unlocked: dashboardStats.gamesPlayed >= 3,
      },
      {
        icon: "🎮",
        title: "All-Rounder",
        text: "Play all 6 core games",
        unlocked: allSixStarted,
      },
      {
        icon: "🧩",
        title: "A Bit of Everything",
        text: "Complete at least 1 level in every core game",
        unlocked: allSixHaveCompletion,
      },
      {
        icon: "🔥",
        title: "Halfway There",
        text: "Reach Level 5 in any game",
        unlocked: anyLevelFive,
      },
      {
        icon: "🏆",
        title: "Game Master",
        text: "Complete all 10 levels of any core game",
        unlocked: anyCoreGameComplete,
      },
      {
        icon: "🛠️",
        title: "Custom Conqueror",
        text: "Complete any custom game",
        unlocked: anyCustomGameComplete,
      },
      {
        icon: "💯",
        title: "Perfect Programmer",
        text: "Score 100 on a level",
        unlocked: anyPerfectScore,
      },
      {
        icon: "✨",
        title: "Perfectionist",
        text: "Earn a perfect score on 5 levels",
        unlocked: perfectScoreCount >= 5,
      },
      {
        icon: "🪙",
        title: "Point Collector",
        text: "Collect 500 total points",
        unlocked: dashboardStats.totalPoints >= 500,
      },
      {
        icon: "💰",
        title: "Point Hunter",
        text: "Collect 1,000 total points",
        unlocked: dashboardStats.totalPoints >= 1000,
      },
      {
        icon: "👑",
        title: "Point Legend",
        text: "Collect 2,500 total points",
        unlocked: dashboardStats.totalPoints >= 2500,
      },
      {
        icon: "🌌",
        title: "Logic Builders Legend",
        text: "Complete all 60 core game levels",
        unlocked: dashboardStats.levelsCompleted >= 60,
      },
    ];
  }, [dashboardStats, progressRecords]);

  const startActivity = async (task) => {
    const existingRecords = progressRecords.filter(
      (record) => record.taskId === task.id
    );

    if (existingRecords.length === 0) {
      try {
        const docRef = await addDoc(collection(db, "progress"), {
          studentId,
          studentName,
          taskId: task.id,
          taskTitle: task.title,
          classId: task.classId,
          className: task.className,
          activityType: task.activityType,
          status: "started",
          startedAt: Date.now(),
        });

        setProgressRecords((prev) => [
          ...prev,
          {
            id: docRef.id,
            studentId,
            studentName,
            taskId: task.id,
            taskTitle: task.title,
            classId: task.classId,
            className: task.className,
            activityType: task.activityType,
            status: "started",
            startedAt: Date.now(),
          },
        ]);
      } catch (error) {
        console.error("Start activity error:", error);
      }
    }

    const path = task.activityPath || "/maze";
    const separator = path.includes("?") ? "&" : "?";
    window.location.href = `${path}${separator}taskId=${task.id}`;
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  if (loading) {
    return (
      <div style={styles.loadingPage}>
        <div style={styles.loadingCard}>
          <div style={{ fontSize: "36px" }}>🎮</div>
          <strong>Loading your dashboard...</strong>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <style>{`
        .student-stat-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }

        .student-game-grid {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 14px;
        }

        .student-task-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
          gap: 18px;
        }

        @media (max-width: 1250px) {
          .student-game-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }

        @media (max-width: 900px) {
          .student-stat-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .student-game-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 600px) {
          .student-stat-grid,
          .student-game-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      <div style={styles.topBar}>
        <div>
          <div style={styles.eyebrow}>STUDENT DASHBOARD</div>
          <h1 style={styles.title}>Welcome, {studentName} 👋</h1>
          <p style={styles.subtitle}>
            Track your progress, collect points and continue your assigned coding activities.
          </p>
        </div>

        <button style={styles.logout} onClick={handleLogout}>
          Logout
        </button>
      </div>

      <div className="student-stat-grid" style={styles.sectionGap}>
        <StatCard
          icon="🏆"
          label="Total Points"
          value={dashboardStats.totalPoints.toLocaleString()}
          helper="Best score per game level"
        />
        <StatCard
          icon="✅"
          label="Levels Completed"
          value={`${dashboardStats.levelsCompleted} / 60`}
          helper="Across the six core games"
        />
        <StatCard
          icon="🎮"
          label="Games Played"
          value={`${dashboardStats.gamesPlayed} / 6`}
          helper="Games with at least one attempt"
        />
        <StatCard
          icon="⭐"
          label="Average Score"
          value={`${dashboardStats.averageScore} / 100`}
          helper="Average of your best completed scores"
        />
      </div>

      <section style={styles.section}>
        <div style={styles.sectionHeader}>
          <div>
            <h2 style={styles.sectionTitle}>My Game Progress</h2>
            <p style={styles.sectionSubtitle}>
              Your best score for each level counts toward your total points.
            </p>
          </div>
        </div>

        <div className="student-game-grid">
          {dashboardStats.gameCards.map((game) => (
            <div key={game.key} style={styles.gameCard}>
              <div style={styles.gameCardTop}>
                <div
                  style={{
                    ...styles.gameIcon,
                    background: game.soft,
                    color: game.accent,
                  }}
                >
                  {game.icon}
                </div>
                <span
                  style={{
                    ...styles.gamePercent,
                    background: game.soft,
                    color: game.accent,
                  }}
                >
                  {game.percent}%
                </span>
              </div>

              <h3 style={styles.gameTitle}>{game.label}</h3>

              <div style={styles.levelText}>
                {game.highestLevel > 0
                  ? `Reached Level ${Math.min(game.highestLevel + 1, 10)}`
                  : "Not started yet"}
              </div>

              <div style={styles.progressTrack}>
                <div
                  style={{
                    ...styles.progressFill,
                    width: `${game.percent}%`,
                    background: game.accent,
                  }}
                />
              </div>

              <div style={styles.gameMetrics}>
                <div>
                  <strong style={styles.metricValue}>
                    {game.completedCount}/10
                  </strong>
                  <span style={styles.metricLabel}>Levels</span>
                </div>
                <div>
                  <strong style={styles.metricValue}>
                    {game.points}
                  </strong>
                  <span style={styles.metricLabel}>Points</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section style={styles.section}>
        <div style={styles.sectionHeader}>
          <div>
            <h2 style={styles.sectionTitle}>Assigned Activities</h2>
            <p style={styles.sectionSubtitle}>
              Start a new activity or continue from your current unlocked level.
            </p>
          </div>
        </div>

        {tasks.length === 0 ? (
          <div style={styles.emptyCard}>
            <div style={{ fontSize: "34px" }}>📭</div>
            <strong>No activities assigned yet.</strong>
            <span>Your teacher's assignments will appear here.</span>
          </div>
        ) : (
          <div className="student-task-grid">
            {tasks.map((task) => {
              const progress = taskStats[task.id] || {
                hasStarted: false,
                completed: false,
                completedCount: 0,
                highestLevel: 0,
                points: 0,
                percent: 0,
              };

              const gameKey = normalizeGameType(task.activityType);
              const game = GAME_INFO[gameKey] || {
                icon: "🎮",
                label: task.activityType || "Activity",
                accent: "#2563eb",
                soft: "#dbeafe",
              };

              const buttonLabel = progress.completed
                ? "Review Activity"
                : progress.hasStarted
                ? "Continue Activity"
                : "Start Activity";

              return (
                <div key={task.id} style={styles.taskCard}>
                  <div style={styles.taskTopRow}>
                    <div
                      style={{
                        ...styles.taskIcon,
                        background: game.soft,
                      }}
                    >
                      {game.icon}
                    </div>

                    <div
                      style={{
                        ...styles.statusPill,
                        ...(progress.completed
                          ? styles.completedPill
                          : progress.hasStarted
                          ? styles.progressPill
                          : styles.notStartedPill),
                      }}
                    >
                      {progress.completed
                        ? "✓ Completed"
                        : progress.hasStarted
                        ? "In Progress"
                        : "Not Started"}
                    </div>
                  </div>

                  <h3 style={styles.taskTitle}>{task.title}</h3>

                  {task.description && (
                    <p style={styles.taskDescription}>{task.description}</p>
                  )}

                  <div style={styles.taskMeta}>
                    <span>
                      <strong>Class:</strong> {task.className || "—"}
                    </span>
                    <span>
                      <strong>Game:</strong> {game.label}
                    </span>
                  </div>

                  <div style={styles.taskProgressHeader}>
                    <span>
                      {progress.completedCount > 0
                        ? `${progress.completedCount}/10 levels completed`
                        : "No levels completed yet"}
                    </span>
                    <strong>{progress.points} pts</strong>
                  </div>

                  <div style={styles.progressTrack}>
                    <div
                      style={{
                        ...styles.progressFill,
                        width: `${progress.percent}%`,
                        background: game.accent,
                      }}
                    />
                  </div>

                  <button
                    style={{
                      ...styles.primaryBtn,
                      background: progress.completed ? "#16a34a" : game.accent,
                    }}
                    onClick={() => startActivity(task)}
                  >
                    {progress.completed
                      ? "✓ "
                      : progress.hasStarted
                      ? "▶ "
                      : "▶ "}
                    {buttonLabel}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section style={styles.achievementToggleSection}>
        <button
          type="button"
          style={styles.achievementToggleBtn}
          onClick={() => setShowAchievements((prev) => !prev)}
        >
          <span style={styles.achievementToggleLeft}>
            <span style={styles.achievementToggleIcon}>🏅</span>
            <span>
              <strong style={styles.achievementToggleTitle}>Achievements</strong>
              <span style={styles.achievementToggleSub}>
                {achievements.filter((item) => item.unlocked).length} / {achievements.length} unlocked
              </span>
            </span>
          </span>

          <span style={styles.achievementToggleArrow}>
            {showAchievements ? "▲" : "▼"}
          </span>
        </button>

        {showAchievements && (
          <div style={styles.achievementDrawer}>
            <div style={styles.achievementGrid}>
              {achievements.map((achievement) => (
                <div
                  key={achievement.title}
                  style={{
                    ...styles.achievementCard,
                    opacity: achievement.unlocked ? 1 : 0.5,
                  }}
                >
                  <div style={styles.achievementIcon}>{achievement.icon}</div>
                  <div>
                    <strong>{achievement.title}</strong>
                    <p style={styles.achievementText}>{achievement.text}</p>
                  </div>
                  <span style={styles.achievementState}>
                    {achievement.unlocked ? "Unlocked" : "Locked"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section style={{ ...styles.card, ...styles.sectionGap }}>
        <div style={styles.sectionHeader}>
          <div>
            <h2 style={styles.sectionTitle}>Recent Activity</h2>
            <p style={styles.sectionSubtitle}>
              Your latest completed and attempted levels.
            </p>
          </div>
        </div>

        {recentActivity.length === 0 ? (
          <p style={styles.mutedText}>No activity yet.</p>
        ) : (
          <div style={styles.recentList}>
            {recentActivity.map((record) => {
              const gameKey = getRecordGameKey(record);
              const game = GAME_INFO[gameKey] || {
                icon: "🎮",
                label: record.activityType || "Activity",
                accent: "#2563eb",
                soft: "#dbeafe",
              };

              return (
                <div key={record.id} style={styles.recentRow}>
                  <div
                    style={{
                      ...styles.recentIcon,
                      background: game.soft,
                    }}
                  >
                    {game.icon}
                  </div>

                  <div style={{ flex: 1 }}>
                    <strong>
                      {record.taskTitle ||
                        taskById.get(record.taskId)?.title ||
                        game.label}
                    </strong>
                    <div style={styles.recentSub}>
                      Level {record.level || "—"} ·{" "}
                      {record.status === "completed"
                        ? "Completed"
                        : "Attempted"}
                    </div>
                  </div>

                  <div style={{ textAlign: "right" }}>
                    <strong
                      style={{
                        color:
                          record.status === "completed"
                            ? "#16a34a"
                            : "#64748b",
                      }}
                    >
                      {record.status === "completed"
                        ? `+${clampScore(record.score)} pts`
                        : "0 pts"}
                    </strong>
                    <div style={styles.recentDate}>
                      {formatDate(record.completedAt || record.startedAt)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {status && <div style={styles.errorBox}>{status}</div>}

      <button
        style={styles.backBtn}
        onClick={() => (window.location.href = "/student")}
      >
        ← Back to Home
      </button>
    </div>
  );
}

function StatCard({ icon, label, value, helper }) {
  return (
    <div style={styles.statCard}>
      <div style={styles.statIcon}>{icon}</div>
      <div>
        <div style={styles.statLabel}>{label}</div>
        <div style={styles.statValue}>{value}</div>
        <div style={styles.statHelper}>{helper}</div>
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

  loadingPage: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    background: "#f3f6fb",
    fontFamily: "Arial, sans-serif",
    color: "#1f2937",
  },

  loadingCard: {
    display: "grid",
    justifyItems: "center",
    gap: "10px",
    background: "white",
    padding: "28px",
    borderRadius: "18px",
    boxShadow: "0 8px 22px rgba(0,0,0,.08)",
  },

  topBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "20px",
    marginBottom: "24px",
  },

  eyebrow: {
    color: "#2563eb",
    fontWeight: "900",
    fontSize: "12px",
    letterSpacing: "1.4px",
    marginBottom: "7px",
  },

  title: {
    margin: "0 0 7px",
    fontSize: "32px",
  },

  subtitle: {
    margin: 0,
    color: "#64748b",
    lineHeight: 1.5,
  },

  logout: {
    background: "#111827",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },

  section: {
    marginTop: "26px",
  },

  sectionGap: {
    marginBottom: "24px",
  },

  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: "15px",
    marginBottom: "14px",
  },

  sectionTitle: {
    margin: 0,
    fontSize: "22px",
  },

  sectionSubtitle: {
    margin: "5px 0 0",
    color: "#64748b",
    fontSize: "14px",
  },

  statCard: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    background: "white",
    padding: "18px",
    borderRadius: "16px",
    boxShadow: "0 6px 18px rgba(0,0,0,.06)",
    border: "1px solid #eef2f7",
  },

  statIcon: {
    width: "48px",
    height: "48px",
    borderRadius: "14px",
    display: "grid",
    placeItems: "center",
    background: "#eef2ff",
    fontSize: "24px",
    flexShrink: 0,
  },

  statLabel: {
    color: "#64748b",
    fontSize: "13px",
    fontWeight: "bold",
  },

  statValue: {
    fontSize: "25px",
    fontWeight: "900",
    margin: "3px 0",
    color: "#111827",
  },

  statHelper: {
    color: "#94a3b8",
    fontSize: "11px",
    lineHeight: 1.35,
  },

  gameCard: {
    background: "white",
    padding: "17px",
    borderRadius: "16px",
    boxShadow: "0 6px 18px rgba(0,0,0,.06)",
    border: "1px solid #eef2f7",
    minWidth: 0,
  },

  gameCardTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "10px",
  },

  gameIcon: {
    width: "44px",
    height: "44px",
    borderRadius: "13px",
    display: "grid",
    placeItems: "center",
    fontSize: "23px",
  },

  gamePercent: {
    padding: "6px 9px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "900",
  },

  gameTitle: {
    margin: "14px 0 4px",
    fontSize: "17px",
  },

  levelText: {
    color: "#64748b",
    fontSize: "13px",
    minHeight: "18px",
  },

  progressTrack: {
    height: "8px",
    borderRadius: "999px",
    background: "#e5e7eb",
    overflow: "hidden",
    marginTop: "12px",
  },

  progressFill: {
    height: "100%",
    borderRadius: "999px",
    transition: "width .25s ease",
  },

  gameMetrics: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "10px",
    marginTop: "14px",
    paddingTop: "12px",
    borderTop: "1px solid #eef2f7",
  },

  metricValue: {
    display: "block",
    color: "#111827",
    fontSize: "16px",
  },

  metricLabel: {
    display: "block",
    color: "#94a3b8",
    fontSize: "11px",
    marginTop: "2px",
  },

  taskCard: {
    background: "white",
    padding: "20px",
    borderRadius: "16px",
    boxShadow: "0 6px 18px rgba(0,0,0,.06)",
    border: "1px solid #e5e7eb",
    display: "flex",
    flexDirection: "column",
  },

  taskTopRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
  },

  taskIcon: {
    width: "44px",
    height: "44px",
    borderRadius: "13px",
    display: "grid",
    placeItems: "center",
    fontSize: "23px",
  },

  statusPill: {
    borderRadius: "999px",
    padding: "6px 9px",
    fontSize: "11px",
    fontWeight: "900",
  },

  completedPill: {
    background: "#dcfce7",
    color: "#166534",
  },

  progressPill: {
    background: "#dbeafe",
    color: "#1d4ed8",
  },

  notStartedPill: {
    background: "#f1f5f9",
    color: "#64748b",
  },

  taskTitle: {
    margin: "15px 0 6px",
    fontSize: "19px",
  },

  taskDescription: {
    margin: "0 0 13px",
    color: "#64748b",
    fontSize: "14px",
    lineHeight: 1.45,
  },

  taskMeta: {
    display: "grid",
    gap: "5px",
    color: "#475569",
    fontSize: "13px",
    marginBottom: "4px",
  },

  taskProgressHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
    marginTop: "15px",
    color: "#64748b",
    fontSize: "12px",
  },

  primaryBtn: {
    width: "100%",
    color: "white",
    border: "none",
    padding: "11px 14px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
    marginTop: "16px",
  },

  achievementToggleSection: {
    marginTop: "26px",
    marginBottom: "24px",
  },

  achievementToggleBtn: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "14px",
    background: "white",
    border: "1px solid #e5e7eb",
    borderRadius: "16px",
    padding: "15px 17px",
    cursor: "pointer",
    boxShadow: "0 5px 16px rgba(0,0,0,.05)",
    color: "#1f2937",
    textAlign: "left",
  },

  achievementToggleLeft: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },

  achievementToggleIcon: {
    width: "42px",
    height: "42px",
    borderRadius: "12px",
    background: "#fef3c7",
    display: "grid",
    placeItems: "center",
    fontSize: "22px",
    flexShrink: 0,
  },

  achievementToggleTitle: {
    display: "block",
    fontSize: "16px",
  },

  achievementToggleSub: {
    display: "block",
    color: "#64748b",
    fontSize: "12px",
    marginTop: "3px",
  },

  achievementToggleArrow: {
    color: "#64748b",
    fontSize: "12px",
    fontWeight: "900",
  },

  achievementDrawer: {
    marginTop: "10px",
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    borderRadius: "16px",
    padding: "14px",
  },

  achievementGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "12px",
  },

  achievementCard: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    background: "white",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "15px",
    boxShadow: "0 4px 14px rgba(0,0,0,.04)",
  },

  achievementIcon: {
    fontSize: "28px",
    flexShrink: 0,
  },

  achievementText: {
    margin: "4px 0 0",
    color: "#64748b",
    fontSize: "12px",
    lineHeight: 1.35,
  },

  achievementState: {
    marginLeft: "auto",
    color: "#64748b",
    fontSize: "10px",
    fontWeight: "900",
    textTransform: "uppercase",
  },

  card: {
    background: "white",
    padding: "22px",
    borderRadius: "16px",
    boxShadow: "0 6px 18px rgba(0,0,0,.06)",
    border: "1px solid #eef2f7",
  },

  recentList: {
    display: "grid",
    gap: "8px",
  },

  recentRow: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    padding: "11px 0",
    borderTop: "1px solid #eef2f7",
  },

  recentIcon: {
    width: "40px",
    height: "40px",
    borderRadius: "12px",
    display: "grid",
    placeItems: "center",
    fontSize: "20px",
    flexShrink: 0,
  },

  recentSub: {
    color: "#64748b",
    fontSize: "12px",
    marginTop: "3px",
  },

  recentDate: {
    color: "#94a3b8",
    fontSize: "10px",
    marginTop: "3px",
  },






  emptyCard: {
    minHeight: "150px",
    display: "grid",
    placeItems: "center",
    gap: "7px",
    background: "white",
    color: "#64748b",
    padding: "24px",
    borderRadius: "16px",
    border: "1px dashed #cbd5e1",
    textAlign: "center",
  },

  mutedText: {
    color: "#64748b",
    marginBottom: 0,
  },

  errorBox: {
    marginTop: "20px",
    padding: "12px 14px",
    background: "#fee2e2",
    color: "#991b1b",
    borderRadius: "10px",
    fontWeight: "bold",
  },

  backBtn: {
    background: "#6b7280",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "9px",
    cursor: "pointer",
    fontWeight: "bold",
    marginTop: "25px",
  },
};
