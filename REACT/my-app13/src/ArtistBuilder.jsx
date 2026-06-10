import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const COLORS = ["black", "red", "blue", "green", "purple", "orange"];

const createEmptyArtistLevels = () => {
  const levels = {};

  for (let level = 1; level <= 10; level++) {
    levels[level] = {
      points: [],
      lines: [],
      optimalBlocks: 10,
    };
  }

  return levels;
};

export default function ArtistBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Artist Game");
  const [currentLevel, setCurrentLevel] = useState(1);
  const [levels, setLevels] = useState(createEmptyArtistLevels());
  const [selectedColor, setSelectedColor] = useState("black");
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

      setTeacherId(user.uid);
    });

    return () => unsub();
  }, []);

  const currentData = levels[currentLevel];

  const gridPointToPixel = (x, y) => ({
    x: 40 + x * 50,
    y: 40 + y * 50,
  });

  const handlePointClick = (x, y) => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    const levelData = newLevels[currentLevel];
    const nextPoint = { x, y };

    if (levelData.points.length > 0) {
      const previousPoint = levelData.points[levelData.points.length - 1];

      levelData.lines.push({
        x1: previousPoint.x,
        y1: previousPoint.y,
        x2: nextPoint.x,
        y2: nextPoint.y,
        color: selectedColor,
      });
    }

    levelData.points.push(nextPoint);
    setLevels(newLevels);
    setStatus("");
  };

  const undoLastLine = () => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    const levelData = newLevels[currentLevel];

    if (levelData.points.length > 0) {
      levelData.points.pop();
    }

    if (levelData.lines.length > 0) {
      levelData.lines.pop();
    }

    setLevels(newLevels);
  };

  const clearLevel = () => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    newLevels[currentLevel].points = [];
    newLevels[currentLevel].lines = [];
    setLevels(newLevels);
    setStatus("");
  };

  const updateOptimalBlocks = (value) => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    newLevels[currentLevel].optimalBlocks = Number(value);
    setLevels(newLevels);
  };

  const validateLevels = () => {
    for (let level = 1; level <= 10; level++) {
      if (!levels[level].lines || levels[level].lines.length === 0) {
        return `⚠ Level ${level} must have at least one line.`;
      }
    }

    return "";
  };

  const saveGame = async () => {
    if (!title.trim()) {
      setStatus("⚠ Please give a title.");
      return;
    }

    const error = validateLevels();

    if (error) {
      setStatus(error);
      return;
    }

    const artistLevels = {};
    const optimalBlocks = {};

    for (let level = 1; level <= 10; level++) {
      artistLevels[level] = {
        targetLines: levels[level].lines,
      };

      optimalBlocks[level] = Number(levels[level].optimalBlocks || 10);
    }

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "artist",
      teacherId,
      canvasSize: 380,
      artistLevels,
      optimalBlocks,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Artist Game saved!");
  };

  const renderGridPoints = () => {
    const points = [];

    for (let y = 0; y <= 6; y++) {
      for (let x = 0; x <= 6; x++) {
        const p = gridPointToPixel(x, y);

        points.push(
          <button
            key={`${x}-${y}`}
            onClick={() => handlePointClick(x, y)}
            title={`Point ${x}, ${y}`}
            style={{
              ...styles.gridPoint,
              left: p.x - 7,
              top: p.y - 7,
            }}
          />
        );
      }
    }

    return points;
  };

  return (
    <div style={styles.page}>
      <h1>Artist Game Builder</h1>
      <p>Create 10 custom Artist levels by drawing the target shape.</p>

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

          <label style={styles.label}>Line Color</label>
          <select
            style={styles.input}
            value={selectedColor}
            onChange={(e) => setSelectedColor(e.target.value)}
          >
            {COLORS.map((color) => (
              <option key={color} value={color}>
                {color}
              </option>
            ))}
          </select>

          <label style={styles.label}>Optimal Blocks for Level {currentLevel}</label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={currentData.optimalBlocks}
            onChange={(e) => updateOptimalBlocks(e.target.value)}
          />

          <button style={styles.secondaryBtn} onClick={undoLastLine}>
            Undo Last Point
          </button>

          <button style={styles.resetBtn} onClick={clearLevel}>
            Clear Current Level
          </button>

          <button style={styles.saveBtn} onClick={saveGame}>
            Save Custom Artist Game
          </button>

          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>Level {currentLevel} Target Preview</h2>
          <p style={styles.help}>
            Click points to create connected lines. Change color before clicking the next point.
          </p>

          <div style={styles.canvasWrap}>
            <svg width="380" height="380" style={styles.svgCanvas}>
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <g key={i}>
                  <line x1={40 + i * 50} y1={40} x2={40 + i * 50} y2={340} stroke="#e5e7eb" />
                  <line x1={40} y1={40 + i * 50} x2={340} y2={40 + i * 50} stroke="#e5e7eb" />
                </g>
              ))}

              {currentData.lines.map((line, index) => {
                const start = gridPointToPixel(line.x1, line.y1);
                const end = gridPointToPixel(line.x2, line.y2);

                return (
                  <line
                    key={index}
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke={line.color}
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                );
              })}
            </svg>

            {renderGridPoints()}
          </div>

          <div style={styles.legend}>
            <span>Lines: {currentData.lines.length}</span>
            <span>Points: {currentData.points.length}</span>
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
    gridTemplateColumns: "360px 1fr",
    gap: "25px",
    alignItems: "flex-start",
  },
  card: {
    background: "white",
    padding: "25px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    overflowX: "auto",
  },
  backBtn: {
    background: "#4b5563",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer",
    marginBottom: "20px",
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
  },
  secondaryBtn: {
    width: "100%",
    background: "#7c3aed",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "8px",
    cursor: "pointer",
    marginBottom: "10px",
  },
  resetBtn: {
    width: "100%",
    background: "#6b7280",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "8px",
    cursor: "pointer",
    marginBottom: "10px",
  },
  saveBtn: {
    width: "100%",
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  status: {
    fontWeight: "bold",
    color: "#2563eb",
    marginTop: "15px",
  },
  help: {
    color: "#6b7280",
  },
  canvasWrap: {
    width: "380px",
    height: "380px",
    position: "relative",
    background: "#f9fafb",
    border: "2px solid #e5e7eb",
    borderRadius: "16px",
  },
  svgCanvas: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  gridPoint: {
    position: "absolute",
    width: "14px",
    height: "14px",
    borderRadius: "50%",
    border: "2px solid #2563eb",
    background: "white",
    cursor: "pointer",
    padding: 0,
  },
  legend: {
    display: "flex",
    gap: "15px",
    marginTop: "15px",
    fontWeight: "bold",
  },
};
