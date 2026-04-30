import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

export default function MinerBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Miner Game");
  const [gridSize, setGridSize] = useState(5);
  const [selectedTool, setSelectedTool] = useState("wall");
  const [start, setStart] = useState({ x: 0, y: 0 });
  const [walls, setWalls] = useState([]);
  const [diamonds, setDiamonds] = useState({});
  const [diamondAmount, setDiamondAmount] = useState(1);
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

  const cellKey = (x, y) => `${x}-${y}`;

  const handleCellClick = (x, y) => {
    const key = cellKey(x, y);

    if (selectedTool === "start") {
      setStart({ x, y });
      setWalls(walls.filter((w) => w !== key));

      const newDiamonds = { ...diamonds };
      delete newDiamonds[key];
      setDiamonds(newDiamonds);
      return;
    }

    if (selectedTool === "wall") {
      if (start.x === x && start.y === y) return;

      const newDiamonds = { ...diamonds };
      delete newDiamonds[key];
      setDiamonds(newDiamonds);

      if (walls.includes(key)) {
        setWalls(walls.filter((w) => w !== key));
      } else {
        setWalls([...walls, key]);
      }

      return;
    }

    if (selectedTool === "diamond") {
      if (start.x === x && start.y === y) return;

      setWalls(walls.filter((w) => w !== key));

      setDiamonds({
        ...diamonds,
        [key]: Number(diamondAmount),
      });

      return;
    }

    if (selectedTool === "empty") {
      setWalls(walls.filter((w) => w !== key));

      const newDiamonds = { ...diamonds };
      delete newDiamonds[key];
      setDiamonds(newDiamonds);
    }
  };

  const resetGrid = () => {
    setStart({ x: 0, y: 0 });
    setWalls([]);
    setDiamonds({});
    setStatus("");
  };

  const saveGame = async () => {
    if (!title.trim()) {
      setStatus("⚠ Please give a title.");
      return;
    }

    const target = Object.values(diamonds).reduce(
      (sum, amount) => sum + Number(amount),
      0
    );

    if (target === 0) {
      setStatus("⚠ Place at least one diamond.");
      return;
    }

    await addDoc(collection(db, "customGames"), {
      title,
      type: "miner",
      teacherId,
      gridSize: Number(gridSize),
      start,
      walls,
      diamonds,
      target,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Miner Game saved!");
  };

  const renderGrid = () => {
    const cells = [];

    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const key = cellKey(x, y);
        const isStart = start.x === x && start.y === y;
        const isWall = walls.includes(key);
        const diamondCount = diamonds[key];

        cells.push(
          <div
            key={key}
            onClick={() => handleCellClick(x, y)}
            style={{
              ...styles.cell,
              ...(isWall ? styles.wall : {}),
              ...(isStart ? styles.startCell : {}),
            }}
          >
            {isStart && <span style={styles.icon}>⛏️</span>}
            {!isStart && diamondCount && (
              <span style={styles.icon}>💎x{diamondCount}</span>
            )}
          </div>
        );
      }
    }

    return cells;
  };

  return (
    <div style={styles.page}>
      <h1>Miner Game Builder</h1>
      <p>Create your own miner level by placing walls, start position and diamonds.</p>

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

          <label style={styles.label}>Grid Size</label>
          <select
            style={styles.input}
            value={gridSize}
            onChange={(e) => {
              setGridSize(Number(e.target.value));
              resetGrid();
            }}
          >
            <option value={5}>5 x 5</option>
            <option value={6}>6 x 6</option>
            <option value={7}>7 x 7</option>
            <option value={8}>8 x 8</option>
          </select>

          <label style={styles.label}>Tool</label>
          <select
            style={styles.input}
            value={selectedTool}
            onChange={(e) => setSelectedTool(e.target.value)}
          >
            <option value="wall">Place / Remove Wall</option>
            <option value="diamond">Place Diamond</option>
            <option value="start">Place Start</option>
            <option value="empty">Clear Cell</option>
          </select>

          {selectedTool === "diamond" && (
            <>
              <label style={styles.label}>Diamonds in Cell</label>
              <input
                style={styles.input}
                type="number"
                min="1"
                value={diamondAmount}
                onChange={(e) => setDiamondAmount(e.target.value)}
              />
            </>
          )}

          <button style={styles.resetBtn} onClick={resetGrid}>
            Reset Grid
          </button>

          <button style={styles.saveBtn} onClick={saveGame}>
            Save Custom Game
          </button>

          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>Level Preview</h2>

          <div
            style={{
              ...styles.grid,
              gridTemplateColumns: `repeat(${gridSize}, 60px)`,
              gridTemplateRows: `repeat(${gridSize}, 60px)`,
            }}
          >
            {renderGrid()}
          </div>

          <p style={styles.help}>
            Click cells to apply the selected tool.
          </p>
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
  grid: {
    display: "grid",
    gap: "5px",
    justifyContent: "center",
    marginTop: "20px",
  },
  cell: {
    width: "60px",
    height: "60px",
    background: "#e5e7eb",
    borderRadius: "10px",
    border: "2px solid transparent",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    fontWeight: "bold",
    fontSize: "16px",
  },
  wall: {
    background: "#111827",
  },
  startCell: {
    background: "#bbf7d0",
    border: "2px solid #16a34a",
  },
  icon: {
    fontSize: "18px",
  },
  help: {
    textAlign: "center",
    color: "#6b7280",
  },
};