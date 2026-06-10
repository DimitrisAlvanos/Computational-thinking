import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const createEmptyShooterLevels = () => {
  const levels = {};

  for (let level = 1; level <= 10; level++) {
    levels[level] = {
      player: { x: 1, y: 4 },
      enemies: [{ x: 6, y: 1, hp: 1, moving: false }],
      obstacles: [],
      optimalBlocks: 8,
    };
  }

  return levels;
};

export default function ShooterBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Target Shooter Game");
  const [currentLevel, setCurrentLevel] = useState(1);
  const [levels, setLevels] = useState(createEmptyShooterLevels());
  const [selectedTool, setSelectedTool] = useState("enemy");
  const [enemyHp, setEnemyHp] = useState(1);
  const [enemyMoving, setEnemyMoving] = useState(false);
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
  const cellKey = (x, y) => `${x}-${y}`;

  const handleCellClick = (x, y) => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    const levelData = newLevels[currentLevel];
    const key = cellKey(x, y);

    levelData.enemies = levelData.enemies.filter(
      (enemy) => !(enemy.x === x && enemy.y === y)
    );
    levelData.obstacles = levelData.obstacles.filter((obstacle) => obstacle !== key);

    if (selectedTool === "player") {
      levelData.player = { x, y };
    }

    if (selectedTool === "enemy") {
      if (levelData.player.x === x && levelData.player.y === y) return;

      levelData.enemies.push({
        x,
        y,
        hp: Number(enemyHp),
        moving: Boolean(enemyMoving),
      });
    }

    if (selectedTool === "obstacle") {
      if (levelData.player.x === x && levelData.player.y === y) return;

      levelData.obstacles.push(key);
    }

    setLevels(newLevels);
    setStatus("");
  };

  const clearLevel = () => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    newLevels[currentLevel] = {
      player: { x: 1, y: 4 },
      enemies: [],
      obstacles: [],
      optimalBlocks: 8,
    };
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
      if (!levels[level].enemies || levels[level].enemies.length === 0) {
        return `⚠ Level ${level} must have at least one enemy.`;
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

    const shooterLevels = {};
    const optimalBlocks = {};

    for (let level = 1; level <= 10; level++) {
      shooterLevels[level] = {
        player: levels[level].player,
        enemies: levels[level].enemies,
        obstacles: levels[level].obstacles,
      };

      optimalBlocks[level] = Number(levels[level].optimalBlocks || 8);
    }

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "shooter",
      teacherId,
      gridSize: 8,
      shooterLevels,
      optimalBlocks,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Target Shooter Game saved!");
  };

  const renderGrid = () => {
    const cells = [];

    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 8; x++) {
        const key = cellKey(x, y);
        const isPlayer = currentData.player.x === x && currentData.player.y === y;
        const enemy = currentData.enemies.find((e) => e.x === x && e.y === y);
        const isObstacle = currentData.obstacles.includes(key);

        cells.push(
          <div
            key={key}
            onClick={() => handleCellClick(x, y)}
            style={{
              ...styles.cell,
              ...(isPlayer ? styles.playerCell : {}),
              ...(enemy ? styles.enemyCell : {}),
              ...(isObstacle ? styles.obstacleCell : {}),
            }}
          >
            {isPlayer && "🪖"}
            {enemy && <span>👾{enemy.hp > 1 ? `x${enemy.hp}` : ""}{enemy.moving ? "↔" : ""}</span>}
            {isObstacle && "🧱"}
          </div>
        );
      }
    }

    return cells;
  };

  return (
    <div style={styles.page}>
      <h1>Target Shooter Builder</h1>
      <p>Create 10 custom Shooter levels by placing the player, enemies and obstacles.</p>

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

          <label style={styles.label}>Tool</label>
          <select
            style={styles.input}
            value={selectedTool}
            onChange={(e) => setSelectedTool(e.target.value)}
          >
            <option value="enemy">Place Enemy</option>
            <option value="player">Place Player</option>
            <option value="obstacle">Place Obstacle</option>
            <option value="empty">Clear Cell</option>
          </select>

          {selectedTool === "enemy" && (
            <>
              <label style={styles.label}>Enemy HP</label>
              <input
                style={styles.input}
                type="number"
                min="1"
                max="5"
                value={enemyHp}
                onChange={(e) => setEnemyHp(e.target.value)}
              />

              <label style={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={enemyMoving}
                  onChange={(e) => setEnemyMoving(e.target.checked)}
                />
                Moving enemy
              </label>
            </>
          )}

          <label style={styles.label}>Optimal Blocks for Level {currentLevel}</label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={currentData.optimalBlocks}
            onChange={(e) => updateOptimalBlocks(e.target.value)}
          />

          <button style={styles.resetBtn} onClick={clearLevel}>
            Clear Current Level
          </button>

          <button style={styles.saveBtn} onClick={saveGame}>
            Save Custom Shooter Game
          </button>

          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>Level {currentLevel} Preview</h2>
          <p style={styles.help}>Click cells to apply the selected tool.</p>

          <div style={styles.grid}>{renderGrid()}</div>

          <div style={styles.legend}>
            <span>🪖 Player</span>
            <span>👾 Enemy</span>
            <span>🧱 Obstacle</span>
            <span>↔ Moving</span>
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
  backBtn: {
    background: "#4b5563",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer",
    marginBottom: "20px",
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
  checkboxRow: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    marginBottom: "14px",
    fontWeight: "bold",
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
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(8, 62px)",
    gridTemplateRows: "repeat(6, 62px)",
    gap: "6px",
    marginTop: "20px",
  },
  cell: {
    width: "62px",
    height: "62px",
    background: "#e5e7eb",
    borderRadius: "10px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    fontWeight: "bold",
    fontSize: "18px",
  },
  playerCell: {
    background: "#bbf7d0",
    border: "2px solid #16a34a",
  },
  enemyCell: {
    background: "#fecaca",
    border: "2px solid #dc2626",
  },
  obstacleCell: {
    background: "#9ca3af",
    border: "2px solid #4b5563",
  },
  legend: {
    display: "flex",
    gap: "15px",
    marginTop: "18px",
    flexWrap: "wrap",
    fontWeight: "bold",
  },
};
