import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

export default function MinerBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Miner Game");
  const [gridSize, setGridSize] = useState(6);
  const [selectedTool, setSelectedTool] = useState("wall");
  const [start, setStart] = useState({ x: 0, y: 0 });
  const [walls, setWalls] = useState([]);
  const [diamonds, setDiamonds] = useState({});
  const [gravel, setGravel] = useState({});
  const [hiddenItems, setHiddenItems] = useState({});
  const [diamondAmount, setDiamondAmount] = useState(1);
  const [gravelAmount, setGravelAmount] = useState(1);
  const [optimalBlocks, setOptimalBlocks] = useState(12);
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

  const isStartCell = (x, y) => start.x === x && start.y === y;

  const clearCellData = (key) => {
    setWalls((prev) => prev.filter((w) => w !== key));

    setDiamonds((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });

    setGravel((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });

    setHiddenItems((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleCellClick = (x, y) => {
    const key = cellKey(x, y);

    if (selectedTool === "start") {
      clearCellData(key);
      setStart({ x, y });
      setStatus("");
      return;
    }

    if (isStartCell(x, y)) {
      setStatus("⚠ You cannot place something on the start cell.");
      return;
    }

    if (selectedTool === "empty") {
      clearCellData(key);
      setStatus("");
      return;
    }

    if (selectedTool === "wall") {
      setDiamonds((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setGravel((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setHiddenItems((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });

      setWalls((prev) => {
        if (prev.includes(key)) return prev.filter((w) => w !== key);
        return [...prev, key];
      });

      setStatus("");
      return;
    }

    setWalls((prev) => prev.filter((w) => w !== key));

    if (selectedTool === "diamond") {
      setGravel((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setHiddenItems((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setDiamonds((prev) => ({ ...prev, [key]: Math.max(Number(diamondAmount) || 1, 1) }));
      setStatus("");
      return;
    }

    if (selectedTool === "gravel") {
      setDiamonds((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setHiddenItems((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setGravel((prev) => ({ ...prev, [key]: Math.max(Number(gravelAmount) || 1, 1) }));
      setStatus("");
      return;
    }

    if (selectedTool === "hiddenDiamond") {
      setDiamonds((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setGravel((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setHiddenItems((prev) => ({ ...prev, [key]: "diamond" }));
      setStatus("");
      return;
    }

    if (selectedTool === "hiddenGravel") {
      setDiamonds((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setGravel((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setHiddenItems((prev) => ({ ...prev, [key]: "gravel" }));
      setStatus("");
    }
  };

  const resetGrid = () => {
    setStart({ x: 0, y: 0 });
    setWalls([]);
    setDiamonds({});
    setGravel({});
    setHiddenItems({});
    setStatus("");
  };

  const countTargetDiamonds = () => {
    const visibleDiamonds = Object.values(diamonds).reduce(
      (sum, amount) => sum + Number(amount || 0),
      0
    );

    const hiddenDiamonds = Object.values(hiddenItems).filter(
      (item) => item === "diamond"
    ).length;

    return visibleDiamonds + hiddenDiamonds;
  };

  const saveGame = async () => {
    if (!title.trim()) {
      setStatus("⚠ Please give a title.");
      return;
    }

    if (!teacherId) {
      setStatus("⚠ Teacher account is still loading. Try again.");
      return;
    }

    const target = countTargetDiamonds();

    if (target === 0) {
      setStatus("⚠ Place at least one diamond or hidden diamond.");
      return;
    }

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "miner",
      teacherId,
      gridSize: Number(gridSize),
      start,
      walls,
      diamonds,
      gravel,
      hiddenItems,
      target,
      optimalBlocks: Math.max(Number(optimalBlocks) || 1, 1),
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Miner Game saved!");
  };

  const getCellContent = (x, y) => {
    const key = cellKey(x, y);

    if (isStartCell(x, y)) return <span style={styles.miner}>⛏️</span>;
    if (walls.includes(key)) return <span style={styles.wallIcon}>🧱</span>;
    if (diamonds[key]) return <span style={styles.icon}>💎x{diamonds[key]}</span>;
    if (gravel[key]) return <span style={styles.icon}>🪨x{gravel[key]}</span>;
    if (hiddenItems[key] === "diamond") return <span style={styles.hiddenIcon}>?💎</span>;
    if (hiddenItems[key] === "gravel") return <span style={styles.hiddenIcon}>?🪨</span>;

    return null;
  };

  const getCellStyle = (x, y) => {
    const key = cellKey(x, y);

    return {
      ...styles.cell,
      ...(walls.includes(key) ? styles.wall : {}),
      ...(isStartCell(x, y) ? styles.startCell : {}),
      ...(diamonds[key] ? styles.diamondCell : {}),
      ...(gravel[key] ? styles.gravelCell : {}),
      ...(hiddenItems[key] ? styles.hiddenCell : {}),
    };
  };

  const renderGrid = () => {
    const cells = [];

    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const key = cellKey(x, y);

        cells.push(
          <button
            key={key}
            type="button"
            onClick={() => handleCellClick(x, y)}
            style={getCellStyle(x, y)}
          >
            {getCellContent(x, y)}
          </button>
        );
      }
    }

    return cells;
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div style={styles.badge}>⛏️ Miner Builder</div>
        <h1 style={styles.h1}>Create Custom Miner Level</h1>
        <p style={styles.subtitle}>
          Build a cave level with walls, diamonds, gravel, hidden dirt and optimal blocks.
        </p>
      </div>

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

          <label style={styles.label}>Optimal Blocks</label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={optimalBlocks}
            onChange={(e) => setOptimalBlocks(e.target.value)}
          />
          <p style={styles.note}>
            This is used by MinerGame for scoring. If the student uses more top-level blocks,
            the score gets lower.
          </p>

          <label style={styles.label}>Tool</label>
          <select
            style={styles.input}
            value={selectedTool}
            onChange={(e) => setSelectedTool(e.target.value)}
          >
            <option value="wall">Place / Remove Wall</option>
            <option value="diamond">Place Visible Diamond</option>
            <option value="gravel">Place Visible Gravel</option>
            <option value="hiddenDiamond">Place Hidden Diamond</option>
            <option value="hiddenGravel">Place Hidden Gravel</option>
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

          {selectedTool === "gravel" && (
            <>
              <label style={styles.label}>Gravel Amount in Cell</label>
              <input
                style={styles.input}
                type="number"
                min="1"
                value={gravelAmount}
                onChange={(e) => setGravelAmount(e.target.value)}
              />
            </>
          )}

          <div style={styles.statsBox}>
            <div>💎 Target diamonds: <b>{countTargetDiamonds()}</b></div>
            <div>🧱 Walls: <b>{walls.length}</b></div>
            <div>🪨 Gravel cells: <b>{Object.keys(gravel).length}</b></div>
            <div>❔ Hidden cells: <b>{Object.keys(hiddenItems).length}</b></div>
          </div>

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

          <div style={styles.legend}>
            <span>⛏️ Start</span>
            <span>🧱 Wall</span>
            <span>💎 Diamond</span>
            <span>🪨 Gravel</span>
            <span>? Hidden dirt</span>
          </div>

          <div
            style={{
              ...styles.grid,
              gridTemplateColumns: `repeat(${gridSize}, 62px)`,
              gridTemplateRows: `repeat(${gridSize}, 62px)`,
            }}
          >
            {renderGrid()}
          </div>

          <p style={styles.help}>Click cells to apply the selected tool.</p>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "radial-gradient(circle at top, #47321f 0, #17110d 38%, #090706 100%)",
    color: "#f8ead2",
    padding: "30px",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    textAlign: "center",
    marginBottom: "18px",
  },
  badge: {
    display: "inline-block",
    padding: "8px 14px",
    borderRadius: "999px",
    background: "rgba(255, 199, 119, 0.14)",
    border: "1px solid rgba(255, 213, 146, 0.35)",
    color: "#ffdca4",
    fontWeight: "bold",
    marginBottom: "10px",
  },
  h1: {
    margin: "6px 0",
    color: "#ffe8bf",
    textShadow: "0 0 18px rgba(255, 180, 89, .35)",
  },
  subtitle: {
    color: "#cbb69d",
    margin: "0 auto",
    maxWidth: "760px",
  },
  backBtn: {
    background: "#4b3627",
    color: "#ffe8bf",
    border: "1px solid rgba(255, 213, 146, 0.35)",
    padding: "10px 16px",
    borderRadius: "10px",
    cursor: "pointer",
    marginBottom: "20px",
    fontWeight: "bold",
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "370px 1fr",
    gap: "25px",
    alignItems: "flex-start",
  },
  card: {
    background: "linear-gradient(180deg, rgba(48, 35, 27, .97), rgba(24, 18, 15, .97))",
    padding: "25px",
    borderRadius: "20px",
    boxShadow: "0 18px 45px rgba(0,0,0,0.38), inset 0 0 0 1px rgba(255,220,160,.11)",
    overflowX: "auto",
  },
  label: {
    display: "block",
    fontWeight: "bold",
    marginBottom: "6px",
    color: "#ffe8bf",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px",
    marginBottom: "14px",
    borderRadius: "10px",
    border: "1px solid rgba(255, 213, 146, 0.28)",
    background: "#1b1411",
    color: "#ffe6c8",
    fontWeight: "bold",
  },
  note: {
    marginTop: "-8px",
    marginBottom: "14px",
    color: "#bea98f",
    fontSize: "13px",
    lineHeight: 1.35,
  },
  statsBox: {
    display: "grid",
    gap: "6px",
    background: "rgba(15, 11, 9, .72)",
    border: "1px solid rgba(255, 206, 140, .24)",
    borderRadius: "14px",
    padding: "13px",
    marginBottom: "14px",
    color: "#f8ead2",
  },
  resetBtn: {
    width: "100%",
    background: "linear-gradient(180deg, #6b7280, #374151)",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "10px",
    cursor: "pointer",
    marginBottom: "10px",
    fontWeight: "bold",
  },
  saveBtn: {
    width: "100%",
    background: "linear-gradient(180deg, #22c55e, #15803d)",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  status: {
    fontWeight: "bold",
    color: "#ffd08a",
    marginTop: "15px",
  },
  legend: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    color: "#bea98f",
    marginBottom: "14px",
    fontWeight: "bold",
  },
  grid: {
    display: "grid",
    gap: "0px",
    justifyContent: "center",
    marginTop: "18px",
    width: "fit-content",
    backgroundImage: "url('/textures/dirt.png')",
    backgroundRepeat: "repeat",
    backgroundSize: "62px 62px",
    borderRadius: "12px",
    overflow: "hidden",
    boxShadow: "inset 0 0 55px rgba(0,0,0,.75), 0 0 28px rgba(255,178,82,.12)",
  },
  cell: {
    width: "62px",
    height: "62px",
    background: "transparent",
    border: "1px solid rgba(0,0,0,.28)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    fontWeight: "bold",
    fontSize: "15px",
    color: "#fff",
    position: "relative",
    boxShadow: "inset 0 0 18px rgba(0,0,0,0.48)",
  },
  wall: {
    background: "#050505",
  },
  startCell: {
    background: "radial-gradient(circle, rgba(74,222,128,.42), rgba(22,101,52,.55))",
    boxShadow: "inset 0 0 18px rgba(0,0,0,0.42), 0 0 14px rgba(34,197,94,.25)",
  },
  diamondCell: {
    background: "radial-gradient(circle, rgba(103,232,249,.26), transparent 70%)",
  },
  gravelCell: {
    background: "radial-gradient(circle, rgba(180,165,145,.3), transparent 70%)",
  },
  hiddenCell: {
    backgroundImage: "url('/textures/rock.png')",
    backgroundSize: "cover",
    backgroundPosition: "center",
  },
  miner: {
    fontSize: "25px",
    filter: "drop-shadow(0 0 8px rgba(255,220,160,.65))",
  },
  icon: {
    position: "relative",
    zIndex: 2,
    textShadow: "0 0 10px rgba(0,0,0,.8)",
  },
  hiddenIcon: {
    position: "relative",
    zIndex: 2,
    color: "#f2c27b",
    textShadow: "0 0 10px rgba(0,0,0,.8)",
  },
  wallIcon: {
    opacity: 0.35,
  },
  help: {
    textAlign: "center",
    color: "#bea98f",
  },
};
