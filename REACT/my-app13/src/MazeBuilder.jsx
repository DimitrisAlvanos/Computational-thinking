import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const createEmptyLevels = (rows, cols) => {
  const newLevels = {};

  for (let level = 1; level <= 10; level++) {
    const grid = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => 0)
    );

    grid[rows - 1][cols - 1] = 2;
    newLevels[level] = grid;
  }

  return newLevels;
};

const createOptimalBlocks = () => {
  const blocks = {};

  for (let level = 1; level <= 10; level++) {
    blocks[level] = 8;
  }

  return blocks;
};

export default function MazeBuilder() {
  const [title, setTitle] = useState("Custom Maze Game");
  const [rows, setRows] = useState(5);
  const [cols, setCols] = useState(5);
  const [levels, setLevels] = useState(createEmptyLevels(5, 5));
  const [optimalBlocks, setOptimalBlocks] = useState(createOptimalBlocks());
  const [currentLevel, setCurrentLevel] = useState(1);
  const [selectedTool, setSelectedTool] = useState("wall");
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
      }
    });

    return () => unsub();
  }, []);

  const changeGridSize = (newRows, newCols) => {
    const safeRows = Math.max(3, Math.min(Number(newRows), 10));
    const safeCols = Math.max(3, Math.min(Number(newCols), 10));

    setRows(safeRows);
    setCols(safeCols);
    setLevels(createEmptyLevels(safeRows, safeCols));
    setStatus("⚠ Grid size changed. Levels were reset.");
  };

  const handleCellClick = (x, y) => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    const grid = newLevels[currentLevel];

    if (x === 0 && y === 0) {
      setStatus("⚠ The robot always starts at top-left.");
      return;
    }

    if (selectedTool === "empty") {
      grid[y][x] = 0;
    }

    if (selectedTool === "wall") {
      grid[y][x] = grid[y][x] === 1 ? 0 : 1;
    }

    if (selectedTool === "goal") {
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          if (grid[row][col] === 2) grid[row][col] = 0;
        }
      }

      grid[y][x] = 2;
    }

    setLevels(newLevels);
    setStatus("");
  };

  const validateLevels = () => {
    for (let level = 1; level <= 10; level++) {
      const grid = levels[level];
      let goals = 0;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (grid[y][x] === 2) goals++;
        }
      }

      if (goals !== 1) {
        return `⚠ Level ${level} must have exactly one goal.`;
      }

      if (grid[0][0] === 1 || grid[0][0] === 2) {
        return `⚠ Level ${level} start position must be empty.`;
      }
    }

    return "";
  };

  const saveMazeGame = async () => {
    try {
      const user = auth.currentUser;

      if (!user) {
        setStatus("⚠ You are not logged in.");
        return;
      }

      if (!title.trim()) {
        setStatus("⚠ Please give a title.");
        return;
      }

      const error = validateLevels();

      if (error) {
        setStatus(error);
        return;
      }

      const levelsForFirestore = {};

      for (let level = 1; level <= 10; level++) {
        levelsForFirestore[level] = {
          cells: levels[level].flat(),
        };
      }

      await addDoc(collection(db, "customGames"), {
        title,
        type: "maze",
        teacherId: user.uid,
        rows,
        cols,
        mazeLevels: levelsForFirestore,
        optimalBlocks,
        createdAt: Date.now(),
      });

      setStatus("✅ Custom Maze Game saved!");
    } catch (error) {
      console.error("Save maze error:", error);
      setStatus("❌ Failed to save maze game. Check console.");
    }
  };

  const currentGrid = levels[currentLevel];

  return (
    <div style={styles.page}>
      <h1>Maze Game Builder</h1>
      <p>Create 10 custom Maze levels for your students.</p>

      <button
        style={styles.backBtn}
        onClick={() => (window.location.href = "/teacher-dashboard")}
      >
        Back to Dashboard
      </button>

      <div style={styles.layout}>
        <div style={styles.card}>
          <h2>Settings</h2>

          <label style={styles.label}>Game Title</label>
          <input
            style={styles.input}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <label style={styles.label}>Rows</label>
          <input
            style={styles.input}
            type="number"
            min="3"
            max="10"
            value={rows}
            onChange={(e) => changeGridSize(e.target.value, cols)}
          />

          <label style={styles.label}>Columns</label>
          <input
            style={styles.input}
            type="number"
            min="3"
            max="10"
            value={cols}
            onChange={(e) => changeGridSize(rows, e.target.value)}
          />

          <label style={styles.label}>Level</label>
          <select
            style={styles.input}
            value={currentLevel}
            onChange={(e) => setCurrentLevel(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((level) => (
              <option key={level} value={level}>
                Level {level}
              </option>
            ))}
          </select>

          <label style={styles.label}>Tool</label>
          <select
            style={styles.input}
            value={selectedTool}
            onChange={(e) => setSelectedTool(e.target.value)}
          >
            <option value="wall">Place / Remove Wall</option>
            <option value="goal">Place Goal</option>
            <option value="empty">Clear Cell</option>
          </select>

          <label style={styles.label}>
            Optimal Blocks for Level {currentLevel}
          </label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={optimalBlocks[currentLevel]}
            onChange={(e) =>
              setOptimalBlocks({
                ...optimalBlocks,
                [currentLevel]: Number(e.target.value),
              })
            }
          />

          <button style={styles.primaryBtn} onClick={saveMazeGame}>
            Save Custom Maze Game
          </button>

          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>
            Level {currentLevel} Grid ({rows}x{cols})
          </h2>
          <p>🤖 Start is always top-left. 🎯 Goal must exist once per level.</p>

          <div
            style={{
              ...styles.grid,
              gridTemplateColumns: `repeat(${cols}, 65px)`,
              gridTemplateRows: `repeat(${rows}, 65px)`,
            }}
          >
            {currentGrid.map((row, y) =>
              row.map((cell, x) => {
                const isStart = x === 0 && y === 0;

                return (
                  <div
                    key={`${x}-${y}`}
                    onClick={() => handleCellClick(x, y)}
                    style={{
                      ...styles.cell,
                      ...(cell === 1 ? styles.wall : {}),
                      ...(cell === 2 ? styles.goal : {}),
                      ...(isStart ? styles.start : {}),
                    }}
                  >
                    {isStart ? "🤖" : cell === 2 ? "🎯" : ""}
                  </div>
                );
              })
            )}
          </div>

          <div style={styles.legend}>
            <span>⬜ Empty</span>
            <span>⬛ Wall</span>
            <span>🎯 Goal</span>
            <span>🤖 Start</span>
          </div>
        </div>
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
  layout: {
    display: "grid",
    gridTemplateColumns: "340px 1fr",
    gap: "24px",
    alignItems: "flex-start",
  },
  card: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    boxShadow: "0 8px 22px rgba(0,0,0,0.08)",
    overflowX: "auto",
  },
  label: {
    display: "block",
    marginTop: "15px",
    marginBottom: "6px",
    fontWeight: "bold",
  },
  input: {
    width: "100%",
    padding: "11px",
    borderRadius: "10px",
    border: "1px solid #cbd5e1",
  },
  primaryBtn: {
    marginTop: "20px",
    width: "100%",
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  backBtn: {
    background: "#111827",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "10px",
    cursor: "pointer",
    marginBottom: "20px",
  },
  status: {
    marginTop: "15px",
    fontWeight: "bold",
  },
  grid: {
    display: "grid",
    gap: "6px",
  },
  cell: {
    width: "65px",
    height: "65px",
    background: "#e5e7eb",
    borderRadius: "10px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "30px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  wall: {
    background: "#111827",
  },
  goal: {
    background: "#ef4444",
  },
  start: {
    background: "#22c55e",
  },
  legend: {
    display: "flex",
    gap: "15px",
    marginTop: "18px",
    flexWrap: "wrap",
    fontWeight: "bold",
  },
};