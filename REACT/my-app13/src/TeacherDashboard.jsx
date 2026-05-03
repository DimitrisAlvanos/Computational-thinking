import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  getDocs,
  addDoc,
  doc,
  getDoc,
  query,
  where,
} from "firebase/firestore";

export default function TeacherDashboard() {
  const [teacherName, setTeacherName] = useState("");
  const [teacherId, setTeacherId] = useState("");

  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState("");

  const [activityType, setActivityType] = useState("maze");
  const [customMinerGames, setCustomMinerGames] = useState([]);
  const [customMazeGames, setCustomMazeGames] = useState([]);
  const [selectedCustomGame, setSelectedCustomGame] = useState("");

  const [title, setTitle] = useState("Maze Game");
  const [description, setDescription] = useState("Complete the maze activity.");

  const [tasks, setTasks] = useState([]);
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

      setTeacherName(snap.data().name);
      setTeacherId(user.uid);

      loadClasses(user.uid);
      loadTasks(user.uid);
      loadCustomMinerGames(user.uid);
      loadCustomMazeGames(user.uid);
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

    setTasks(list);
  };

  const loadCustomMinerGames = async (tid) => {
    const q = query(
      collection(db, "customGames"),
      where("teacherId", "==", tid),
      where("type", "==", "miner")
    );

    const snapshot = await getDocs(q);
    const list = [];

    snapshot.forEach((docSnap) => {
      list.push({
        id: docSnap.id,
        ...docSnap.data(),
      });
    });

    setCustomMinerGames(list);
  };

  const loadCustomMazeGames = async (tid) => {
    const q = query(
      collection(db, "customGames"),
      where("teacherId", "==", tid),
      where("type", "==", "maze")
    );

    const snapshot = await getDocs(q);
    const list = [];

    snapshot.forEach((docSnap) => {
      list.push({
        id: docSnap.id,
        ...docSnap.data(),
      });
    });

    setCustomMazeGames(list);
  };

  const handleActivityChange = (value) => {
    setActivityType(value);
    setSelectedCustomGame("");

    if (value === "maze") {
      setTitle("Maze Game");
      setDescription("Complete the maze activity.");
    } else if (value === "artist") {
      setTitle("Artist Game");
      setDescription("Use programming blocks to draw a shape.");
    } else if (value === "miner") {
      setTitle("Miner Game");
      setDescription("Use blocks to collect all diamonds.");
    } else if (value === "custom-miner") {
      setTitle("Custom Miner Game");
      setDescription("Complete the custom miner challenge.");
      

    } else if (value === "music") {
      setTitle("Music Game");
      setDescription("Build melodies using notes, repeat blocks and functions.");
    


    } else if (value === "shooter") {
      setTitle("Target Shooter");
      setDescription("Use angles and repeat blocks to hit the target.");

    } else if (value === "custom-maze") {
      setTitle("Custom Maze Game");
      setDescription("Complete the custom maze challenge.");

    }
  };

  const assignTask = async () => {
    if (!title || !description || !selectedClass) {
      setStatus("⚠ Fill all fields");
      return;
    }

    if (activityType === "custom-miner" && !selectedCustomGame) {
      setStatus("⚠ Select a custom miner game.");
      return;
    }

    if (activityType === "custom-maze" && !selectedCustomGame) {
      setStatus("⚠ Select a custom maze game.");
      return;
    }

    const selectedClassData = classes.find((c) => c.id === selectedClass);

    await addDoc(collection(db, "tasks"), {
      title,
      description,
      activityType,
      activityPath:
        activityType === "maze" || activityType === "custom-maze"
           ? "/maze"
           : activityType === "artist"
           ? "/artist-game"
           : activityType === "music"
           ? "/music-game"
           : activityType === "shooter"
           ? "/shooter-game"
           : "/miner-game",

      customGameId: activityType === "custom-miner" || activityType === "custom-maze" ? selectedCustomGame : "",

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

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  return (
    <div style={styles.page}>
      <button onClick={handleLogout} style={styles.logout}>
        Logout
      </button>

      <h1>Teacher Dashboard</h1>
      <p>Welcome, {teacherName}</p>

      <div style={styles.topActions}>
        <button
          style={styles.navBtn}
          onClick={() => (window.location.href = "/teacher-classes")}
        >
          My Classes
        </button>

        <button
          style={{ ...styles.navBtn, marginLeft: "10px" }}
          onClick={() => (window.location.href = "/teacher-progress")}
        >
          Progress Reports
        </button>

        <button
          style={{ ...styles.navBtn, marginLeft: "10px" }}
          onClick={() => (window.location.href = "/miner-builder")}
        >
          Create Miner Game
        </button>


        <button
           style={{ ...styles.navBtn, marginLeft: "10px" }}
         onClick={() => (window.location.href = "/maze-builder")}
         >
           Create Maze Game
           </button>
      </div>

      <div style={styles.card}>
        <h2>Assign Activity to Class</h2>
        <p>Choose an activity and assign it to one of your classes.</p>

        <label style={styles.label}>Activity</label>
        <select
          style={styles.input}
          value={activityType}
          onChange={(e) => handleActivityChange(e.target.value)}
        >
          <option value="maze">Maze Game</option>
          <option value="artist">Artist Game</option>
          <option value="miner">Miner Game</option>
          <option value="custom-miner">Custom Miner Game</option>
          <option value="music">Music Game</option>
          <option value="shooter">Target Shooter</option>
          <option value="custom-maze">Custom Maze Game</option>
        </select>

        {activityType === "custom-miner" && (
          <>
            <label style={styles.label}>Select Custom Miner Game</label>
            <select
              style={styles.input}
              value={selectedCustomGame}
              onChange={(e) => {
                const gameId = e.target.value;
                setSelectedCustomGame(gameId);

                const game = customMinerGames.find((g) => g.id === gameId);

                if (game) {
                  setTitle(game.title);
                  setDescription("Custom miner challenge created by teacher.");
                }
              }}
            >
              <option value="">Select custom game</option>

              {customMinerGames.map((game) => (
                <option key={game.id} value={game.id}>
                  {game.title}
                </option>
              ))}
            </select>
          </>
        )}




        {activityType === "custom-maze" && (
           <>
           <label style={styles.label}>Select Custom Maze Game</label>
             <select
             style={styles.input}
               value={selectedCustomGame}
               onChange={(e) => {
                 const gameId = e.target.value;
               setSelectedCustomGame(gameId);

               const game = customMazeGames.find((g) => g.id === gameId);

            if (game) {
             setTitle(game.title);
             setDescription("Custom maze challenge created by teacher.");
              }
             }}
              >
                  <option value="">Select custom maze game</option>

                 {customMazeGames.map((game) => (
                   <option key={game.id} value={game.id}>
                 {game.title}
                 </option>
                 ))}
                 </select>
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

        <button style={styles.primaryBtn} onClick={assignTask}>
          Assign Activity
        </button>

        {status && <p style={styles.status}>{status}</p>}
      </div>

      <div style={styles.card}>
        <h2>Activities You Assigned</h2>

        {tasks.length === 0 ? (
          <p>No activities assigned yet.</p>
        ) : (
          <ul style={styles.taskList}>
            {tasks.map((t) => (
              <li key={t.id} style={styles.taskItem}>
                <strong>{t.title}</strong>
                <br />
                {t.description}
                <br />
                <small>
                  Class: {t.className} | Type: {t.activityType}
                </small>
              </li>
            ))}
          </ul>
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
  logout: {
    float: "right",
    background: "#111827",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer",
  },
  topActions: {
    marginBottom: "20px",
  },
  navBtn: {
    background: "#4b5563",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer",
  },
  card: {
    background: "white",
    padding: "25px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    marginBottom: "25px",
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
    borderRadius: "8px",
    border: "1px solid #d1d5db",
    boxSizing: "border-box",
  },
  textarea: {
    width: "100%",
    padding: "12px",
    minHeight: "90px",
    marginBottom: "14px",
    borderRadius: "8px",
    border: "1px solid #d1d5db",
    boxSizing: "border-box",
  },
  primaryBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "12px 18px",
    borderRadius: "8px",
    cursor: "pointer",
  },
  status: {
    color: "#2563eb",
    fontWeight: "bold",
    marginTop: "12px",
  },
  taskList: {
    paddingLeft: "20px",
  },
  taskItem: {
    marginBottom: "15px",
  },
};