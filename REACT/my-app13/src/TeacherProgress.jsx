import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { collection, getDocs, doc, getDoc } from "firebase/firestore";

const gameLabels = {
  maze: "Maze",
  miner: "Miner",
  artist: "Artist",
  music: "Music",
  shooter: "Shooter",
  "custom-miner": "Custom Miner",
  "custom-maze": "Custom Maze",
  "custom-artist": "Custom Artist",
  "custom-music": "Custom Music",
  "custom-shooter": "Custom Shooter",
  "code-quest": "Code Quest",
  "custom-code-quest": "Custom Code Quest",
};

const normalizeActivityType = (activityType = "") => {
  if (activityType.startsWith("custom-")) return activityType.replace("custom-", "");
  return activityType || "unknown";
};

const getGameName = (activityType = "") => {
  return gameLabels[activityType] || gameLabels[normalizeActivityType(activityType)] || activityType || "Unknown Game";
};

const buildErrorAnalysis = (studentReports) => {
  const attempts = studentReports.length;

  if (attempts === 0) {
    return {
      attempts: 0,
      completed: 0,
      failed: 0,
      successRate: 0,
      weakestGames: [],
      weakestLevel: null,
      summary: "There is not enough progress data for this student yet.",
    };
  }

  const completed = studentReports.filter((r) => r.status === "completed").length;
  const failed = attempts - completed;
  const successRate = Math.round((completed / attempts) * 100);
  const gameMap = {};
  const levelMap = {};

  studentReports.forEach((report) => {
    const score = Number(report.score || 0);
    const gameName = getGameName(report.activityType);
    const levelKey = `${gameName} · Level ${report.level || "-"}`;
    const isFailed = report.status !== "completed";

    if (!gameMap[gameName]) {
      gameMap[gameName] = {
        label: gameName,
        attempts: 0,
        failed: 0,
        completed: 0,
        totalScore: 0,
      };
    }

    gameMap[gameName].attempts += 1;
    gameMap[gameName].totalScore += score;

    if (isFailed) {
      gameMap[gameName].failed += 1;
    } else {
      gameMap[gameName].completed += 1;
    }

    if (!levelMap[levelKey]) {
      levelMap[levelKey] = {
        label: levelKey,
        attempts: 0,
        failed: 0,
        completed: 0,
        totalScore: 0,
      };
    }

    levelMap[levelKey].attempts += 1;
    levelMap[levelKey].totalScore += score;

    if (isFailed) {
      levelMap[levelKey].failed += 1;
    } else {
      levelMap[levelKey].completed += 1;
    }
  });

  const withRates = (items) =>
    Object.values(items).map((item) => ({
      ...item,
      averageScore: item.attempts > 0 ? Math.round(item.totalScore / item.attempts) : 0,
      failureRate: item.attempts > 0 ? Math.round((item.failed / item.attempts) * 100) : 0,
      completionRate: item.attempts > 0 ? Math.round((item.completed / item.attempts) * 100) : 0,
    }));

  const weakestGames = withRates(gameMap)
    .filter((game) => game.failed > 0 || game.failureRate > 0)
    .sort((a, b) => b.failureRate - a.failureRate || b.failed - a.failed || a.averageScore - b.averageScore)
    .slice(0, 3);

  const weakestLevel = withRates(levelMap)
    .filter((level) => level.failed > 0 || level.failureRate > 0)
    .sort((a, b) => b.failureRate - a.failureRate || b.failed - a.failed || a.averageScore - b.averageScore)[0] || null;

  return {
    attempts,
    completed,
    failed,
    successRate,
    weakestGames,
    weakestLevel,
    summary:
      failed === 0
        ? "This student has no failed attempts in the current filters."
        : "This section shows only where the student makes the most mistakes, without practice recommendations.",
  };
};

function SuccessRatePie({ value, size = 120 }) {
  const safeValue = Math.max(0, Math.min(100, Number(value || 0)));

  return (
    <div
      style={{
        ...styles.pieChart,
        width: size,
        height: size,
        background: `conic-gradient(#22c55e 0 ${safeValue}%, #fee2e2 ${safeValue}% 100%)`,
      }}
    >
      <div style={styles.pieCenter}>
        <strong>{safeValue}%</strong>
        <span>success</span>
      </div>
    </div>
  );
}

export default function TeacherProgress() {
  const [reports, setReports] = useState([]);
  const [classStats, setClassStats] = useState([]);
  const [classFilter, setClassFilter] = useState("all");
  const [gameFilter, setGameFilter] = useState("all");
  const [sortBy, setSortBy] = useState("date");
  const [selectedStudentKey, setSelectedStudentKey] = useState("all");
  const [studentsVisible, setStudentsVisible] = useState(5);
  const [studentReportsVisible, setStudentReportsVisible] = useState(5);
  const [tableReportsVisible, setTableReportsVisible] = useState(5);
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

      await loadReports(user.uid);
      setLoading(false);
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    setStudentsVisible(5);
    setTableReportsVisible(5);
  }, [classFilter, gameFilter, sortBy]);

  useEffect(() => {
    setStudentReportsVisible(5);
  }, [selectedStudentKey]);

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
    const taskMap = {};

    teacherTasks.forEach((task) => {
      taskMap[task.id] = task;
    });

    const list = [];

    progressSnap.forEach((docSnap) => {
      const data = docSnap.data();

      if (taskIds.includes(data.taskId)) {
        const task = taskMap[data.taskId];

        list.push({
          id: docSnap.id,
          activityType: task?.activityType || data.activityType || "unknown",
          taskTitle: data.taskTitle || task?.title || "Untitled Task",
          className: data.className || task?.className || "Unknown Class",
          studentName: data.studentName || "Unknown Student",
          studentId: data.studentId || data.uid || data.userId || "",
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
      const studentKey = getStudentKey(item);

      if (!grouped[className].students[studentKey]) {
        grouped[className].students[studentKey] = {
          name: studentName,
          totalScore: 0,
          completed: 0,
        };
      }

      if (item.status === "completed") {
        grouped[className].students[studentKey].totalScore += Number(item.score || 0);
        grouped[className].students[studentKey].completed += 1;
      }
    });

    const stats = Object.values(grouped).map((c) => {
      const studentsArray = Object.values(c.students);

      const topStudent = studentsArray.sort((a, b) => {
        const avgA = a.completed > 0 ? a.totalScore / a.completed : 0;
        const avgB = b.completed > 0 ? b.totalScore / b.completed : 0;
        return avgB - avgA;
      })[0];

      return {
        className: c.className,
        averageScore: c.completed > 0 ? Math.round(c.totalScore / c.completed) : 0,
        completionRate:
          c.totalAttempts > 0 ? Math.round((c.completed / c.totalAttempts) * 100) : 0,
        topStudent: topStudent ? topStudent.name : "-",
        totalAttempts: c.totalAttempts,
        completed: c.completed,
      };
    });

    setClassStats(stats);
  };

  const getStudentKey = (item) => {
    return item.studentId || item.userId || item.uid || item.studentName || "Unknown Student";
  };

  const getDateValue = (timestamp) => {
    if (!timestamp) return 0;
    if (typeof timestamp === "number") return timestamp;
    if (timestamp?.seconds) return timestamp.seconds * 1000;
    const parsed = new Date(timestamp).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  const formatDate = (timestamp) => {
    const value = getDateValue(timestamp);
    if (!value) return "-";
    return new Date(value).toLocaleString("el-GR");
  };

  const baseFilteredReports = useMemo(() => {
    let list = [...reports];

    if (classFilter !== "all") {
      list = list.filter((r) => (r.className || "Unknown Class") === classFilter);
    }

    if (gameFilter !== "all") {
      list = list.filter((r) => r.activityType === gameFilter);
    }

    return list;
  }, [reports, classFilter, gameFilter]);

  const studentStats = useMemo(() => {
    const grouped = {};

    baseFilteredReports.forEach((report) => {
      const key = getStudentKey(report);

      if (!grouped[key]) {
        grouped[key] = {
          key,
          name: report.studentName || "Unknown Student",
          className: report.className || "Unknown Class",
          attempts: 0,
          completed: 0,
          totalScore: 0,
          bestScore: 0,
          totalBlocks: 0,
          games: new Set(),
          lastActivity: 0,
        };
      }

      grouped[key].attempts += 1;
      grouped[key].games.add(report.activityType || "unknown");
      grouped[key].lastActivity = Math.max(grouped[key].lastActivity, getDateValue(report.completedAt));

      if (report.status === "completed") {
        const score = Number(report.score || 0);
        grouped[key].completed += 1;
        grouped[key].totalScore += score;
        grouped[key].bestScore = Math.max(grouped[key].bestScore, score);
      }

      grouped[key].totalBlocks += Number(report.commandsUsed || 0);
    });

    return Object.values(grouped)
      .map((student) => ({
        ...student,
        averageScore:
          student.completed > 0 ? Math.round(student.totalScore / student.completed) : 0,
        completionRate:
          student.attempts > 0 ? Math.round((student.completed / student.attempts) * 100) : 0,
        averageBlocks:
          student.attempts > 0 ? Math.round(student.totalBlocks / student.attempts) : 0,
        gamesCount: student.games.size,
      }))
      .sort((a, b) => b.averageScore - a.averageScore || b.completed - a.completed);
  }, [baseFilteredReports]);

  const selectedStudent = useMemo(() => {
    if (selectedStudentKey === "all") return null;
    return studentStats.find((s) => s.key === selectedStudentKey) || null;
  }, [studentStats, selectedStudentKey]);

  const selectedStudentReports = useMemo(() => {
    if (selectedStudentKey === "all") return [];

    return baseFilteredReports
      .filter((r) => getStudentKey(r) === selectedStudentKey)
      .sort((a, b) => getDateValue(b.completedAt) - getDateValue(a.completedAt));
  }, [baseFilteredReports, selectedStudentKey]);

  const selectedStudentErrorAnalysis = useMemo(() => {
    if (!selectedStudent) return null;
    return buildErrorAnalysis(selectedStudentReports);
  }, [selectedStudent, selectedStudentReports]);

  const selectedStudentLevelPerformance = useMemo(() => {
    if (!selectedStudent) return [];

    const grouped = {};

    selectedStudentReports.forEach((report) => {
      const taskKey = report.taskId || report.taskTitle || "unknown-task";
      const activityType = report.activityType || "unknown";
      const level = Number(report.level || 0);
      const key = `${taskKey}__${activityType}__${level}`;

      if (!grouped[key]) {
        grouped[key] = {
          key,
          taskTitle: report.taskTitle || "Untitled Task",
          activityType,
          gameName: getGameName(activityType),
          level: level || "-",
          attempts: 0,
          completedAttempts: 0,
          totalCompletedScore: 0,
          bestScore: null,
          bestBlocks: null,
        };
      }

      const item = grouped[key];
      item.attempts += 1;

      if (report.status === "completed") {
        const score = Number(report.score || 0);
        const blocks = Number(report.commandsUsed);

        item.completedAttempts += 1;
        item.totalCompletedScore += score;
        item.bestScore =
          item.bestScore === null ? score : Math.max(item.bestScore, score);

        if (Number.isFinite(blocks)) {
          item.bestBlocks =
            item.bestBlocks === null ? blocks : Math.min(item.bestBlocks, blocks);
        }
      }
    });

    return Object.values(grouped)
      .map((item) => ({
        ...item,
        completed: item.completedAttempts > 0,
        averageScore:
          item.completedAttempts > 0
            ? Math.round(item.totalCompletedScore / item.completedAttempts)
            : null,
      }))
      .sort((a, b) => {
        const gameCompare = a.gameName.localeCompare(b.gameName);
        if (gameCompare !== 0) return gameCompare;

        const taskCompare = a.taskTitle.localeCompare(b.taskTitle);
        if (taskCompare !== 0) return taskCompare;

        return Number(a.level || 0) - Number(b.level || 0);
      });
  }, [selectedStudent, selectedStudentReports]);

  const filteredReports = useMemo(() => {
    let list = [...baseFilteredReports];

    if (selectedStudentKey !== "all") {
      list = list.filter((r) => getStudentKey(r) === selectedStudentKey);
    }

    if (sortBy === "score") {
      list.sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
    } else if (sortBy === "blocks") {
      list.sort((a, b) => Number(a.commandsUsed || 0) - Number(b.commandsUsed || 0));
    } else {
      list.sort((a, b) => getDateValue(b.completedAt) - getDateValue(a.completedAt));
    }

    return list;
  }, [baseFilteredReports, selectedStudentKey, sortBy]);

  const visibleStudents = useMemo(() => {
    return studentStats.slice(0, studentsVisible);
  }, [studentStats, studentsVisible]);

  const visibleSelectedStudentReports = useMemo(() => {
    return selectedStudentReports.slice(0, studentReportsVisible);
  }, [selectedStudentReports, studentReportsVisible]);

  const visibleFilteredReports = useMemo(() => {
    return filteredReports.slice(0, tableReportsVisible);
  }, [filteredReports, tableReportsVisible]);

  const classes = useMemo(() => {
    return [...new Set(reports.map((r) => r.className || "Unknown Class"))];
  }, [reports]);

  const games = useMemo(() => {
    return [...new Set(reports.map((r) => r.activityType).filter(Boolean))];
  }, [reports]);

  const overallStats = useMemo(() => {
    const totalAttempts = reports.length;
    const completed = reports.filter((r) => r.status === "completed").length;
    const totalScore = reports
      .filter((r) => r.status === "completed")
      .reduce((sum, r) => sum + Number(r.score || 0), 0);

    return {
      totalAttempts,
      completed,
      averageScore: completed > 0 ? Math.round(totalScore / completed) : 0,
      completionRate: totalAttempts > 0 ? Math.round((completed / totalAttempts) * 100) : 0,
    };
  }, [reports]);

  const resetFilters = () => {
    setClassFilter("all");
    setGameFilter("all");
    setSelectedStudentKey("all");
    setSortBy("date");
    setStudentsVisible(5);
    setStudentReportsVisible(5);
    setTableReportsVisible(5);
  };

  if (loading) {
    return (
      <div style={styles.page}>
        <div style={styles.card}>Loading progress dashboard...</div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <p style={styles.eyebrow}>Reports</p>
          <h1 style={styles.title}>Teacher Progress Dashboard</h1>
          <p style={styles.subtitle}>
            Track scores, completion rate and detailed performance for every student.
          </p>
        </div>

        <button style={styles.backBtn} onClick={() => (window.location.href = "/teacher-dashboard")}>
          Back to Dashboard
        </button>
      </div>

      <div style={styles.summaryGrid}>
        <div style={styles.summaryCard}>
          <p style={styles.statLabel}>Total Attempts</p>
          <h2 style={styles.statNumber}>{overallStats.totalAttempts}</h2>
        </div>

        <div style={styles.summaryCard}>
          <p style={styles.statLabel}>Completed</p>
          <h2 style={styles.statNumber}>{overallStats.completed}</h2>
        </div>

        <div style={styles.summaryCard}>
          <p style={styles.statLabel}>Average Score</p>
          <h2 style={styles.statNumber}>{overallStats.averageScore}</h2>
        </div>

        <div style={styles.summaryCard}>
          <p style={styles.statLabel}>Completion Rate</p>
          <h2 style={styles.statNumber}>{overallStats.completionRate}%</h2>
        </div>
      </div>

      <div style={styles.statsGrid}>
        {classStats.length === 0 ? (
          <div style={styles.card}>
            <h2>No data yet</h2>
            <p>No student has completed an activity yet.</p>
          </div>
        ) : (
          classStats.map((stat) => (
            <div key={stat.className} style={styles.card}>
              <h2 style={styles.cardTitle}>{stat.className}</h2>

              <div style={styles.statRow}>
                <span>Average Score</span>
                <strong>{stat.averageScore}</strong>
              </div>

              <div style={styles.progressLabel}>
                <span>Completion Rate</span>
                <strong>{stat.completionRate}%</strong>
              </div>

              <div style={styles.progressTrack}>
                <div style={{ ...styles.progressFill, width: `${stat.completionRate}%` }} />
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
        <div style={styles.tableHeader}>
          <div>
            <h2 style={styles.cardTitle}>Filters</h2>
            <p style={styles.subtitle}>Choose class and game to inspect progress.</p>
          </div>

          <div style={styles.filters}>
            <select
              style={styles.select}
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value);
                setSelectedStudentKey("all");
              }}
            >
              <option value="all">All Classes</option>
              {classes.map((className) => (
                <option key={className} value={className}>
                  {className}
                </option>
              ))}
            </select>

            <select
              style={styles.select}
              value={gameFilter}
              onChange={(e) => {
                setGameFilter(e.target.value);
                setSelectedStudentKey("all");
              }}
            >
              <option value="all">All Games</option>
              {games.map((game) => (
                <option key={game} value={game}>
                  {gameLabels[game] || game}
                </option>
              ))}
            </select>

            <select style={styles.select} value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="date">Newest First</option>
              <option value="score">Highest Score</option>
              <option value="blocks">Fewest Blocks</option>
            </select>

            <button style={styles.resetBtn} onClick={resetFilters}>
              Reset
            </button>
          </div>
        </div>
      </div>

      <div style={styles.studentSection}>
        <div style={styles.studentListCard}>
          <div style={styles.tableHeaderCompact}>
            <div>
              <h2 style={styles.cardTitle}>Students</h2>
              <p style={styles.subtitle}>Click a student to see exactly what they have done.</p>
            </div>
          </div>

          {studentStats.length === 0 ? (
            <p>No students found for these filters.</p>
          ) : (
            <div style={styles.studentList}>
              {visibleStudents.map((student) => (
                <button
                  key={student.key}
                  style={
                    selectedStudentKey === student.key
                      ? { ...styles.studentCard, ...styles.studentCardActive }
                      : styles.studentCard
                  }
                  onClick={() => setSelectedStudentKey(student.key)}
                >
                  <div style={styles.studentTopLine}>
                    <strong>{student.name}</strong>
                    <span style={styles.scorePill}>{student.averageScore}</span>
                  </div>

                  <div style={styles.studentMeta}>{student.className}</div>

                  <div style={styles.studentPieRow}>
                    <SuccessRatePie value={student.completionRate} size={58} />
                    <div>
                      <span style={styles.studentPieLabel}>Success rate</span>
                      <strong>{student.completionRate}%</strong>
                    </div>
                  </div>

                  <div style={styles.miniProgressTrack}>
                    <div
                      style={{
                        ...styles.miniProgressFill,
                        width: `${student.completionRate}%`,
                      }}
                    />
                  </div>

                  <div style={styles.studentMiniStats}>
                    <span>{student.completed}/{student.attempts} completed</span>
                    <span>{student.gamesCount} games</span>
                  </div>
                </button>
              ))}

              {studentStats.length > 5 && (
                <button
                  style={styles.showMoreBtn}
                  onClick={() =>
                    setStudentsVisible((current) =>
                      current >= studentStats.length ? 5 : current + 5
                    )
                  }
                >
                  {studentsVisible >= studentStats.length
                    ? "Show Less"
                    : `Show More (${Math.max(studentStats.length - studentsVisible, 0)} left)`}
                </button>
              )}
            </div>
          )}
        </div>

        <div style={styles.studentDetailsCard}>
          {!selectedStudent ? (
            <div style={styles.emptyDetails}>
              <h2 style={styles.cardTitle}>Student Details</h2>
              <p>
                Select a student from the left list to view their completed levels, scores, blocks used and activity history.
              </p>
            </div>
          ) : (
            <>
              <div style={styles.studentDetailsHeader}>
                <div>
                  <p style={styles.eyebrow}>Selected Student</p>
                  <h2 style={styles.studentName}>{selectedStudent.name}</h2>
                  <p style={styles.subtitle}>{selectedStudent.className}</p>
                </div>

                <button style={styles.clearBtn} onClick={() => setSelectedStudentKey("all")}>
                  Clear Student
                </button>
              </div>

              <div style={styles.studentSummaryGrid}>
                <div style={styles.studentSummaryBox}>
                  <span>Attempts</span>
                  <strong>{selectedStudent.attempts}</strong>
                </div>

                <div style={styles.studentSummaryBox}>
                  <span>Completed</span>
                  <strong>{selectedStudent.completed}</strong>
                </div>

                <div style={styles.studentSummaryBox}>
                  <span>Average Score</span>
                  <strong>{selectedStudent.averageScore}</strong>
                </div>

                <div style={styles.studentSummaryBox}>
                  <span>Best Score</span>
                  <strong>{selectedStudent.bestScore}</strong>
                </div>

                <div style={styles.studentSummaryBox}>
                  <span>Completion</span>
                  <strong>{selectedStudent.completionRate}%</strong>
                </div>

                <div style={styles.studentSummaryBox}>
                  <span>Avg Blocks</span>
                  <strong>{selectedStudent.averageBlocks}</strong>
                </div>
              </div>

              {selectedStudentErrorAnalysis && (
                <div style={styles.aiCoachCard}>
                  <div style={styles.aiCoachHeader}>
                    <div>
                      <p style={styles.eyebrow}>Error Analysis</p>
                      <h3 style={styles.aiCoachTitle}>Where does this student make the most mistakes?</h3>
                      <p style={styles.aiCoachText}>{selectedStudentErrorAnalysis.summary}</p>
                    </div>

                    <SuccessRatePie value={selectedStudentErrorAnalysis.successRate} size={128} />
                  </div>

                  <div style={styles.aiCoachGrid}>
                    <div style={styles.aiMiniBox}>
                      <span>Attempts</span>
                      <strong>{selectedStudentErrorAnalysis.attempts}</strong>
                    </div>
                    <div style={styles.aiMiniBox}>
                      <span>Completed</span>
                      <strong>{selectedStudentErrorAnalysis.completed}</strong>
                    </div>
                    <div style={styles.aiMiniBox}>
                      <span>Failed</span>
                      <strong>{selectedStudentErrorAnalysis.failed}</strong>
                    </div>
                  </div>

                  <div style={styles.aiColumnsSimple}>
                    <div>
                      <h4 style={styles.aiListTitle}>Games with the most mistakes</h4>
                      {selectedStudentErrorAnalysis.weakestGames.length === 0 ? (
                        <p style={styles.aiCoachText}>No failed game attempts were detected yet.</p>
                      ) : (
                        <ul style={styles.aiList}>
                          {selectedStudentErrorAnalysis.weakestGames.map((game) => (
                            <li key={game.label}>
                              <strong>{game.label}</strong>
                              <span>
                                Failed {game.failed}/{game.attempts} attempts · Failure rate {game.failureRate}% · Average score {game.averageScore}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div>
                      <h4 style={styles.aiListTitle}>Level with the highest failure</h4>
                      {!selectedStudentErrorAnalysis.weakestLevel ? (
                        <p style={styles.aiCoachText}>No failed level attempt was detected yet.</p>
                      ) : (
                        <div style={styles.weakestLevelBox}>
                          <strong>{selectedStudentErrorAnalysis.weakestLevel.label}</strong>
                          <span>
                            Failed {selectedStudentErrorAnalysis.weakestLevel.failed}/{selectedStudentErrorAnalysis.weakestLevel.attempts} attempts
                          </span>
                          <span>Failure rate {selectedStudentErrorAnalysis.weakestLevel.failureRate}%</span>
                          <span>Average score {selectedStudentErrorAnalysis.weakestLevel.averageScore}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div style={styles.levelPerformanceSection}>
                <div style={styles.levelPerformanceHeader}>
                  <div>
                    <p style={styles.eyebrow}>Level Performance</p>
                    <h3 style={styles.levelPerformanceTitle}>Score and efficiency by level</h3>
                    <p style={styles.subtitle}>
                      Best and average scores use completed attempts. Failed attempts are still included in the attempt count.
                    </p>
                  </div>
                </div>

                {selectedStudentLevelPerformance.length === 0 ? (
                  <div style={styles.levelPerformanceEmpty}>
                    No level performance data is available for this student yet.
                  </div>
                ) : (
                  <div style={styles.levelPerformanceTableWrap}>
                    <table style={styles.levelPerformanceTable}>
                      <thead>
                        <tr>
                          <th style={styles.levelTh}>Task</th>
                          <th style={styles.levelTh}>Game</th>
                          <th style={styles.levelTh}>Level</th>
                          <th style={styles.levelTh}>Status</th>
                          <th style={styles.levelTh}>Attempts</th>
                          <th style={styles.levelTh}>Best Score</th>
                          <th style={styles.levelTh}>Avg Score</th>
                          <th style={styles.levelTh}>Best Blocks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedStudentLevelPerformance.map((item) => (
                          <tr key={item.key}>
                            <td style={styles.levelTd}>
                              <strong>{item.taskTitle}</strong>
                            </td>
                            <td style={styles.levelTd}>{item.gameName}</td>
                            <td style={styles.levelTd}>Level {item.level}</td>
                            <td style={styles.levelTd}>
                              <span
                                style={
                                  item.completed
                                    ? styles.completedBadge
                                    : styles.failedBadge
                                }
                              >
                                {item.completed ? "Completed" : "Not completed"}
                              </span>
                            </td>
                            <td style={styles.levelTd}>{item.attempts}</td>
                            <td style={styles.levelTd}>
                              <strong>{item.bestScore ?? "-"}</strong>
                            </td>
                            <td style={styles.levelTd}>
                              {item.averageScore ?? "-"}
                            </td>
                            <td style={styles.levelTd}>
                              {item.bestBlocks ?? "-"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <h3 style={styles.sectionTitle}>What this student has done</h3>

              <div style={styles.timelineList}>
                {visibleSelectedStudentReports.map((r) => (
                  <div key={r.id} style={styles.timelineItem}>
                    <div>
                      <strong>{r.taskTitle || "Untitled Task"}</strong>
                      <p style={styles.timelineText}>
                        {gameLabels[r.activityType] || r.activityType || "Unknown Game"} · Level {r.level || "-"}
                      </p>
                      <p style={styles.timelineDate}>{formatDate(r.completedAt)}</p>
                    </div>

                    <div style={styles.timelineRight}>
                      <span
                        style={
                          r.status === "completed"
                            ? styles.completedBadge
                            : styles.failedBadge
                        }
                      >
                        {r.status === "completed" ? "Completed" : "Failed"}
                      </span>
                      <span style={styles.timelineScore}>Score: {r.score ?? "-"}</span>
                      <span style={styles.timelineBlocks}>Blocks: {r.commandsUsed ?? "-"}</span>
                    </div>
                  </div>
                ))}

                {selectedStudentReports.length > 5 && (
                  <button
                    style={styles.showMoreBtn}
                    onClick={() =>
                      setStudentReportsVisible((current) =>
                        current >= selectedStudentReports.length ? 5 : current + 5
                      )
                    }
                  >
                    {studentReportsVisible >= selectedStudentReports.length
                      ? "Show Less"
                      : `Show More (${Math.max(selectedStudentReports.length - studentReportsVisible, 0)} left)`}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div style={styles.tableCard}>
        <div style={styles.tableHeader}>
          <div>
            <h2 style={styles.cardTitle}>Detailed Reports</h2>
            <p style={styles.subtitle}>
              Full activity table. Clicking a student focuses the report on them.
            </p>
          </div>
        </div>

        {filteredReports.length === 0 ? (
          <p>No progress data for these filters.</p>
        ) : (
          <>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Student</th>
                  <th style={styles.th}>Task</th>
                  <th style={styles.th}>Game</th>
                  <th style={styles.th}>Class</th>
                  <th style={styles.th}>Level</th>
                  <th style={styles.th}>Status</th>
                  <th style={styles.th}>Score</th>
                  <th style={styles.th}>Blocks</th>
                  <th style={styles.th}>Date</th>
                </tr>
              </thead>

              <tbody>
                {visibleFilteredReports.map((r) => (
                  <tr key={r.id}>
                    <td style={styles.td}>
                      <button style={styles.studentLink} onClick={() => setSelectedStudentKey(getStudentKey(r))}>
                        {r.studentName || "-"}
                      </button>
                    </td>
                    <td style={styles.td}>{r.taskTitle || "-"}</td>
                    <td style={styles.td}>{gameLabels[r.activityType] || r.activityType || "-"}</td>
                    <td style={styles.td}>{r.className || "-"}</td>
                    <td style={styles.td}>Level {r.level || "-"}</td>
                    <td style={styles.td}>
                      <span
                        style={
                          r.status === "completed"
                            ? styles.completedBadge
                            : styles.failedBadge
                        }
                      >
                        {r.status === "completed" ? "Completed" : "Failed"}
                      </span>
                    </td>
                    <td style={styles.td}>{r.score ?? "-"}</td>
                    <td style={styles.td}>{r.commandsUsed ?? "-"}</td>
                    <td style={styles.td}>{formatDate(r.completedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredReports.length > 5 && (
              <button
                style={{ ...styles.showMoreBtn, marginTop: "16px" }}
                onClick={() =>
                  setTableReportsVisible((current) =>
                    current >= filteredReports.length ? 5 : current + 5
                  )
                }
              >
                {tableReportsVisible >= filteredReports.length
                  ? "Show Less"
                  : `Show More (${Math.max(filteredReports.length - tableReportsVisible, 0)} left)`}
              </button>
            )}
          </>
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
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "20px",
    marginBottom: "25px",
    flexWrap: "wrap",
  },
  eyebrow: {
    color: "#2563eb",
    fontWeight: "bold",
    margin: 0,
    letterSpacing: "0.5px",
    textTransform: "uppercase",
    fontSize: "12px",
  },
  title: {
    margin: "6px 0",
    fontSize: "34px",
  },
  subtitle: {
    margin: 0,
    color: "#6b7280",
  },
  backBtn: {
    background: "#111827",
    color: "white",
    border: "none",
    padding: "11px 16px",
    borderRadius: "10px",
    cursor: "pointer",
  },
  summaryGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: "18px",
    marginBottom: "22px",
  },
  summaryCard: {
    background: "white",
    padding: "22px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
  },
  statLabel: {
    color: "#6b7280",
    margin: "0 0 8px",
  },
  statNumber: {
    margin: 0,
    fontSize: "32px",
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
  cardTitle: {
    marginTop: 0,
    marginBottom: "8px",
  },
  statRow: {
    display: "flex",
    justifyContent: "space-between",
    borderBottom: "1px solid #e5e7eb",
    padding: "10px 0",
    gap: "12px",
  },
  progressLabel: {
    display: "flex",
    justifyContent: "space-between",
    padding: "12px 0 8px",
  },
  progressTrack: {
    width: "100%",
    height: "10px",
    background: "#e5e7eb",
    borderRadius: "999px",
    overflow: "hidden",
    marginBottom: "8px",
  },
  progressFill: {
    height: "100%",
    background: "#2563eb",
    borderRadius: "999px",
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
    marginBottom: "25px",
  },
  tableHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "16px",
    flexWrap: "wrap",
    marginBottom: "18px",
  },
  tableHeaderCompact: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "16px",
    marginBottom: "18px",
  },
  filters: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
  },
  select: {
    padding: "10px 12px",
    borderRadius: "10px",
    border: "1px solid #d1d5db",
    background: "white",
  },
  resetBtn: {
    background: "#e5e7eb",
    color: "#111827",
    border: "none",
    padding: "10px 14px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  studentSection: {
    display: "grid",
    gridTemplateColumns: "minmax(280px, 360px) 1fr",
    gap: "20px",
    marginBottom: "25px",
  },
  studentListCard: {
    background: "white",
    padding: "22px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    maxHeight: "720px",
    overflowY: "auto",
  },
  studentList: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  studentCard: {
    width: "100%",
    textAlign: "left",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "14px",
    cursor: "pointer",
  },
  studentCardActive: {
    background: "#eff6ff",
    border: "2px solid #2563eb",
  },
  studentTopLine: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
    alignItems: "center",
  },
  studentMeta: {
    color: "#6b7280",
    fontSize: "13px",
    marginTop: "4px",
  },
  scorePill: {
    background: "#dbeafe",
    color: "#1d4ed8",
    borderRadius: "999px",
    padding: "4px 8px",
    fontWeight: "bold",
    fontSize: "12px",
  },
  miniProgressTrack: {
    height: "8px",
    background: "#e5e7eb",
    borderRadius: "999px",
    overflow: "hidden",
    marginTop: "12px",
  },
  miniProgressFill: {
    height: "100%",
    background: "#22c55e",
    borderRadius: "999px",
  },
  studentMiniStats: {
    display: "flex",
    justifyContent: "space-between",
    color: "#6b7280",
    fontSize: "12px",
    marginTop: "8px",
    gap: "10px",
  },
  studentDetailsCard: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    overflowX: "auto",
  },
  emptyDetails: {
    minHeight: "240px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    color: "#6b7280",
  },
  studentDetailsHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "14px",
    alignItems: "flex-start",
    flexWrap: "wrap",
    marginBottom: "18px",
  },
  studentName: {
    margin: "6px 0",
    fontSize: "28px",
  },
  clearBtn: {
    background: "#fee2e2",
    color: "#991b1b",
    border: "none",
    padding: "10px 14px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  studentSummaryGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
    gap: "12px",
    marginBottom: "22px",
  },
  studentSummaryBox: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  studentPieRow: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    marginTop: "12px",
  },
  studentPieLabel: {
    display: "block",
    color: "#6b7280",
    fontSize: "12px",
    marginBottom: "2px",
  },
  pieChart: {
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.05)",
  },
  pieCenter: {
    width: "68%",
    height: "68%",
    background: "white",
    borderRadius: "50%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "12px",
    color: "#111827",
    textAlign: "center",
    lineHeight: 1.2,
  },
  aiCoachCard: {
    background: "#f8fafc",
    border: "1px solid #dbeafe",
    borderRadius: "18px",
    padding: "20px",
    marginBottom: "24px",
  },
  aiCoachHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "18px",
    flexWrap: "wrap",
    marginBottom: "18px",
  },
  aiCoachTitle: {
    margin: "6px 0",
    fontSize: "22px",
  },
  aiCoachText: {
    margin: 0,
    color: "#4b5563",
    lineHeight: 1.5,
  },
  aiCoachGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
    gap: "10px",
    marginBottom: "14px",
  },
  aiMiniBox: {
    background: "white",
    border: "1px solid #e5e7eb",
    borderRadius: "12px",
    padding: "12px",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  aiRecommendation: {
    background: "#eff6ff",
    color: "#1e3a8a",
    borderRadius: "12px",
    padding: "12px",
    marginBottom: "16px",
    lineHeight: 1.5,
  },
  aiColumns: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "16px",
  },
  aiColumnsSimple: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "16px",
  },
  weakestLevelBox: {
    background: "white",
    border: "1px solid #e5e7eb",
    borderRadius: "14px",
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    color: "#374151",
    lineHeight: 1.5,
  },
  aiListTitle: {
    margin: "0 0 10px",
  },
  aiList: {
    margin: 0,
    paddingLeft: "18px",
    color: "#374151",
    lineHeight: 1.5,
  },
  sectionTitle: {
    marginTop: "8px",
    marginBottom: "14px",
  },
  levelPerformanceSection: {
    marginBottom: "26px",
    padding: "20px",
    borderRadius: "18px",
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
  },
  levelPerformanceHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "14px",
    marginBottom: "16px",
    flexWrap: "wrap",
  },
  levelPerformanceTitle: {
    margin: "6px 0",
    fontSize: "22px",
  },
  levelPerformanceEmpty: {
    background: "white",
    border: "1px dashed #cbd5e1",
    color: "#64748b",
    padding: "16px",
    borderRadius: "14px",
  },
  levelPerformanceTableWrap: {
    width: "100%",
    overflowX: "auto",
    borderRadius: "14px",
    border: "1px solid #e5e7eb",
    background: "white",
  },
  levelPerformanceTable: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: "860px",
  },
  levelTh: {
    background: "#eff6ff",
    color: "#1e3a8a",
    padding: "11px 12px",
    textAlign: "left",
    whiteSpace: "nowrap",
    fontSize: "13px",
  },
  levelTd: {
    padding: "11px 12px",
    borderTop: "1px solid #e5e7eb",
    color: "#374151",
    verticalAlign: "middle",
    whiteSpace: "nowrap",
  },
  timelineList: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  timelineItem: {
    border: "1px solid #e5e7eb",
    background: "#f9fafb",
    borderRadius: "14px",
    padding: "14px",
    display: "flex",
    justifyContent: "space-between",
    gap: "14px",
    alignItems: "flex-start",
    flexWrap: "wrap",
  },
  timelineText: {
    margin: "6px 0 0",
    color: "#374151",
  },
  timelineDate: {
    margin: "6px 0 0",
    color: "#6b7280",
    fontSize: "13px",
  },
  timelineRight: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: "6px",
    fontSize: "13px",
  },
  timelineScore: {
    fontWeight: "bold",
  },
  timelineBlocks: {
    color: "#6b7280",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: "900px",
  },
  th: {
    background: "#e5e7eb",
    padding: "12px",
    textAlign: "left",
    whiteSpace: "nowrap",
  },
  td: {
    padding: "12px",
    borderBottom: "1px solid #e5e7eb",
    verticalAlign: "top",
  },
  studentLink: {
    background: "transparent",
    border: "none",
    color: "#2563eb",
    padding: 0,
    cursor: "pointer",
    fontWeight: "bold",
    textAlign: "left",
  },
  showMoreBtn: {
    width: "100%",
    background: "#eef2ff",
    color: "#3730a3",
    border: "1px solid #c7d2fe",
    padding: "11px 14px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  completedBadge: {
    background: "#dcfce7",
    color: "#166534",
    padding: "5px 9px",
    borderRadius: "999px",
    fontWeight: "bold",
    fontSize: "12px",
    whiteSpace: "nowrap",
  },
  failedBadge: {
    background: "#fee2e2",
    color: "#991b1b",
    padding: "5px 9px",
    borderRadius: "999px",
    fontWeight: "bold",
    fontSize: "12px",
    whiteSpace: "nowrap",
  },
};
