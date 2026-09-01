import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const LEVELS = Array.from({ length: 10 }, (_, index) => index + 1);

const BLOCK_CATALOG = [
  { key: "move", label: "Move", icon: "➡️", defaultUnlock: 1 },
  { key: "pickup", label: "Pick Up", icon: "⛏️", defaultUnlock: 1 },
  { key: "repeat", label: "Repeat", icon: "🔁", defaultUnlock: 3 },
  { key: "shovel", label: "Shovel", icon: "🪏", defaultUnlock: 5 },
  { key: "ifelse", label: "If / Else", icon: "🔀", defaultUnlock: 5 },
  { key: "for", label: "Count With", icon: "🔂", defaultUnlock: 8 },
];

const createBlockUnlocks = () =>
  Object.fromEntries(BLOCK_CATALOG.map((block) => [block.key, block.defaultUnlock]));

const allowedBlocksForLevel = (unlocks, level) =>
  BLOCK_CATALOG
    .filter((block) => Number(unlocks[block.key] || 99) <= Number(level))
    .map((block) => block.key);

const createEmptyLevel = () => ({
  start: { x: 0, y: 0 },
  walls: [],
  diamonds: {},
  gravel: {},
  hiddenItems: {},
  optimalBlocks: 8,
});

const createEmptyLevels = () => {
  const result = {};
  LEVELS.forEach((level) => {
    result[level] = createEmptyLevel();
  });
  return result;
};

const scorePreview = (optimal) =>
  [0, 1, 2, 3].map((extra) => ({
    blocks: Number(optimal || 1) + extra,
    score: Math.max(100 - extra * 5, 50),
  }));

export default function MinerBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Miner Game");
  const [gridSize, setGridSize] = useState(6);
  const [currentLevel, setCurrentLevel] = useState(1);
  const [levels, setLevels] = useState(createEmptyLevels);
  const [selectedTool, setSelectedTool] = useState("wall");
  const [diamondAmount, setDiamondAmount] = useState(1);
  const [gravelAmount, setGravelAmount] = useState(1);
  const [blockUnlocks, setBlockUnlocks] = useState(createBlockUnlocks);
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

  const updateCurrentLevel = (updater) => {
    setLevels((prev) => ({
      ...prev,
      [currentLevel]: updater(prev[currentLevel]),
    }));
    setStatus("");
  };

  const clearCellData = (data, key) => {
    data.walls = data.walls.filter((wall) => wall !== key);
    delete data.diamonds[key];
    delete data.gravel[key];
    delete data.hiddenItems[key];
  };

  const handleCellClick = (x, y) => {
    updateCurrentLevel((levelData) => {
      const next = JSON.parse(JSON.stringify(levelData));
      const key = cellKey(x, y);
      const isStart = next.start.x === x && next.start.y === y;

      if (selectedTool === "start") {
        clearCellData(next, key);
        next.start = { x, y };
        return next;
      }

      if (isStart) {
        setStatus("⚠ You cannot place an item on the start cell.");
        return levelData;
      }

      if (selectedTool === "empty") {
        clearCellData(next, key);
        return next;
      }

      if (selectedTool === "wall") {
        const wasWall = next.walls.includes(key);
        clearCellData(next, key);
        if (!wasWall) next.walls.push(key);
        return next;
      }

      next.walls = next.walls.filter((wall) => wall !== key);

      if (selectedTool === "diamond") {
        delete next.gravel[key];
        delete next.hiddenItems[key];
        next.diamonds[key] = Math.max(Number(diamondAmount) || 1, 1);
      }

      if (selectedTool === "gravel") {
        delete next.diamonds[key];
        delete next.hiddenItems[key];
        next.gravel[key] = Math.max(Number(gravelAmount) || 1, 1);
      }

      if (selectedTool === "hiddenDiamond") {
        delete next.diamonds[key];
        delete next.gravel[key];
        next.hiddenItems[key] = "diamond";
      }

      if (selectedTool === "hiddenGravel") {
        delete next.diamonds[key];
        delete next.gravel[key];
        next.hiddenItems[key] = "gravel";
      }

      return next;
    });
  };

  const resetCurrentLevel = () => {
    updateCurrentLevel((data) => ({
      ...createEmptyLevel(),
      optimalBlocks: data.optimalBlocks,
    }));
  };

  const changeGridSize = (value) => {
    const nextSize = Number(value);
    setGridSize(nextSize);
    setLevels(createEmptyLevels());
    setCurrentLevel(1);
    setStatus("⚠ Grid size changed. All 10 custom Miner levels were reset.");
  };

  const countTargetDiamonds = (data = currentData) => {
    const visible = Object.values(data.diamonds || {}).reduce(
      (sum, amount) => sum + Number(amount || 0),
      0
    );

    const hidden = Object.values(data.hiddenItems || {}).filter(
      (item) => item === "diamond"
    ).length;

    return visible + hidden;
  };

  const allTargetCellsReachable = (data) => {
    const targets = new Set([
      ...Object.keys(data.diamonds || {}),
      ...Object.keys(data.gravel || {}),
      ...Object.keys(data.hiddenItems || {}),
    ]);

    if (!targets.size) return true;

    const queue = [{ ...data.start }];
    const visited = new Set([cellKey(data.start.x, data.start.y)]);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    while (queue.length) {
      const current = queue.shift();

      dirs.forEach(([dx, dy]) => {
        const nx = current.x + dx;
        const ny = current.y + dy;
        const key = cellKey(nx, ny);

        if (
          nx >= 0 &&
          nx < gridSize &&
          ny >= 0 &&
          ny < gridSize &&
          !data.walls.includes(key) &&
          !visited.has(key)
        ) {
          visited.add(key);
          queue.push({ x: nx, y: ny });
        }
      });
    }

    return [...targets].every((key) => visited.has(key));
  };

  const validateLevels = () => {
    for (const level of LEVELS) {
      const data = levels[level];

      if (countTargetDiamonds(data) === 0) {
        return `⚠ Level ${level} must contain at least one visible or hidden diamond.`;
      }

      if (!allTargetCellsReachable(data)) {
        return `⚠ Level ${level} contains an unreachable material cell.`;
      }

      if (Number(data.optimalBlocks) < 1) {
        return `⚠ Level ${level} needs a valid optimal source-block value.`;
      }
    }

    return "";
  };

  const saveGame = async () => {
    if (!teacherId) {
      setStatus("⚠ Teacher account is still loading.");
      return;
    }

    if (!title.trim()) {
      setStatus("⚠ Please give the game a title.");
      return;
    }

    const error = validateLevels();
    if (error) {
      setStatus(error);
      return;
    }

    const minerLevels = {};
    const optimalBlocks = {};

    LEVELS.forEach((level) => {
      const data = levels[level];
      minerLevels[level] = {
        start: data.start,
        walls: data.walls,
        diamonds: data.diamonds,
        gravel: data.gravel,
        hiddenItems: data.hiddenItems,
        target: countTargetDiamonds(data),
        optimalBlocks: Number(data.optimalBlocks),
        allowedBlocks: allowedBlocksForLevel(blockUnlocks, level),
      };

      optimalBlocks[level] = Number(data.optimalBlocks);
    });

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "miner",
      teacherId,
      gridSize: Number(gridSize),
      minerLevels,
      optimalBlocks,
      blockUnlocks,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom 10-level Miner Game saved!");
  };

  const preview = useMemo(
    () => scorePreview(currentData.optimalBlocks),
    [currentData.optimalBlocks]
  );

  const getCellContent = (x, y) => {
    const key = cellKey(x, y);

    if (currentData.start.x === x && currentData.start.y === y) return "⛏️";
    if (currentData.walls.includes(key)) return "🧱";
    if (currentData.diamonds[key]) return `💎×${currentData.diamonds[key]}`;
    if (currentData.gravel[key]) return `🪨×${currentData.gravel[key]}`;
    if (currentData.hiddenItems[key] === "diamond") return "?💎";
    if (currentData.hiddenItems[key] === "gravel") return "?🪨";

    return "";
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <span style={styles.badge}>⛏️ Miner Builder</span>
        <h1 style={styles.h1}>Create Custom Miner Game</h1>
        <p style={styles.subtitle}>
          Build 10 custom cave levels and choose exactly when each programming block unlocks.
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
          <select style={styles.input} value={gridSize} onChange={(e) => changeGridSize(e.target.value)}>
            {[5, 6, 7, 8].map((size) => (
              <option key={size} value={size}>{size} × {size}</option>
            ))}
          </select>

          <label style={styles.label}>Level</label>
          <select
            style={styles.input}
            value={currentLevel}
            onChange={(e) => setCurrentLevel(Number(e.target.value))}
          >
            {LEVELS.map((level) => (
              <option key={level} value={level}>Level {level}</option>
            ))}
          </select>

          <BlockCurriculumEditor
            unlocks={blockUnlocks}
            setUnlocks={setBlockUnlocks}
          />

          <label style={styles.label}>Tool</label>
          <select style={styles.input} value={selectedTool} onChange={(e) => setSelectedTool(e.target.value)}>
            <option value="wall">Place / Remove Wall</option>
            <option value="diamond">Visible Diamond</option>
            <option value="gravel">Visible Gravel</option>
            <option value="hiddenDiamond">Hidden Diamond</option>
            <option value="hiddenGravel">Hidden Gravel</option>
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
              <label style={styles.label}>Gravel in Cell</label>
              <input
                style={styles.input}
                type="number"
                min="1"
                value={gravelAmount}
                onChange={(e) => setGravelAmount(e.target.value)}
              />
            </>
          )}

          <label style={styles.label}>Optimal Source Blocks — Level {currentLevel}</label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={currentData.optimalBlocks}
            onChange={(e) =>
              updateCurrentLevel((data) => ({
                ...data,
                optimalBlocks: Number(e.target.value) || 1,
              }))
            }
          />

          <ScoringPreview rows={preview} />

          <p style={styles.note}>
            Nested blocks count once as source blocks. Runtime loop iterations do not increase the source-block score.
          </p>

          <div style={styles.statsBox}>
            <span>💎 Target diamonds: <b>{countTargetDiamonds()}</b></span>
            <span>🧱 Walls: <b>{currentData.walls.length}</b></span>
            <span>🪨 Gravel cells: <b>{Object.keys(currentData.gravel).length}</b></span>
            <span>❔ Hidden cells: <b>{Object.keys(currentData.hiddenItems).length}</b></span>
          </div>

          <button style={styles.resetBtn} onClick={resetCurrentLevel}>
            Reset Current Level
          </button>

          <button style={styles.saveBtn} onClick={saveGame}>
            Save Custom Miner Game
          </button>

          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>Level {currentLevel} Preview</h2>

          <div
            style={{
              ...styles.grid,
              gridTemplateColumns: `repeat(${gridSize}, 64px)`,
              gridTemplateRows: `repeat(${gridSize}, 64px)`,
            }}
          >
            {Array.from({ length: gridSize }, (_, y) =>
              Array.from({ length: gridSize }, (_, x) => {
                const key = cellKey(x, y);
                const isStart = currentData.start.x === x && currentData.start.y === y;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleCellClick(x, y)}
                    style={{
                      ...styles.cell,
                      ...(currentData.walls.includes(key) ? styles.wall : {}),
                      ...(isStart ? styles.startCell : {}),
                      ...(currentData.diamonds[key] ? styles.diamondCell : {}),
                      ...(currentData.gravel[key] ? styles.gravelCell : {}),
                      ...(currentData.hiddenItems[key] ? styles.hiddenCell : {}),
                    }}
                  >
                    {getCellContent(x, y)}
                  </button>
                );
              })
            )}
          </div>

          <div style={styles.levelInfoBox}>
            <strong>Available blocks in Level {currentLevel}</strong>
            <div style={styles.blockChips}>
              {allowedBlocksForLevel(blockUnlocks, currentLevel).map((key) => {
                const block = BLOCK_CATALOG.find((item) => item.key === key);
                return (
                  <span key={key} style={styles.blockChip}>
                    {block?.icon} {block?.label}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function BlockCurriculumEditor({ unlocks, setUnlocks }) {
  return (
    <div style={styles.curriculumBox}>
      <strong>Block Curriculum</strong>
      <p style={styles.curriculumHelp}>
        Choose the first level where each block appears. Once unlocked, it remains available in later levels.
      </p>

      <div style={styles.curriculumList}>
        {BLOCK_CATALOG.map((block) => (
          <div key={block.key} style={styles.curriculumRow}>
            <span style={styles.curriculumName}>
              <span>{block.icon}</span>
              <strong>{block.label}</strong>
            </span>

            <select
              style={styles.curriculumSelect}
              value={unlocks[block.key] ?? "never"}
              onChange={(e) =>
                setUnlocks((prev) => ({
                  ...prev,
                  [block.key]:
                    e.target.value === "never" ? "never" : Number(e.target.value),
                }))
              }
            >
              <option value="never">Never</option>
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  Unlock at Level {level}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

function ScoringPreview({ rows }) {
  return (
    <div style={styles.scoreBox}>
      <strong>Scoring preview</strong>
      {rows.map((row) => (
        <span key={row.blocks}>{row.blocks} blocks → {row.score}</span>
      ))}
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
  header: { textAlign: "center", marginBottom: "18px" },
  badge: {
    display: "inline-block",
    padding: "8px 14px",
    borderRadius: "999px",
    background: "rgba(255, 199, 119, 0.14)",
    border: "1px solid rgba(255, 213, 146, 0.35)",
    color: "#ffdca4",
    fontWeight: "bold",
  },
  h1: { color: "#ffe8bf", margin: "10px 0 5px" },
  subtitle: { color: "#cbb69d", margin: 0 },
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
    gridTemplateColumns: "410px 1fr",
    gap: "25px",
    alignItems: "flex-start",
  },
  card: {
    background: "linear-gradient(180deg, rgba(48, 35, 27, .97), rgba(24, 18, 15, .97))",
    padding: "25px",
    borderRadius: "20px",
    boxShadow: "0 18px 45px rgba(0,0,0,0.38)",
    overflowX: "auto",
  },
  label: {
    display: "block",
    fontWeight: "bold",
    margin: "13px 0 6px",
    color: "#ffe8bf",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "11px",
    borderRadius: "10px",
    border: "1px solid rgba(255, 213, 146, 0.28)",
    background: "#1b1411",
    color: "#ffe6c8",
  },
  note: { color: "#bea98f", fontSize: "13px", lineHeight: 1.45 },
  statsBox: {
    display: "grid",
    gap: "6px",
    background: "rgba(15, 11, 9, .72)",
    border: "1px solid rgba(255, 206, 140, .24)",
    borderRadius: "14px",
    padding: "13px",
    marginTop: "12px",
  },
  curriculumBox: {
    marginTop: "16px",
    marginBottom: "14px",
    padding: "14px",
    borderRadius: "14px",
    background: "rgba(255,255,255,.06)",
    border: "1px solid rgba(255,213,146,.22)",
  },
  curriculumHelp: {
    margin: "6px 0 10px",
    color: "#bea98f",
    fontSize: "12px",
    lineHeight: 1.4,
  },
  curriculumList: { display: "grid", gap: "8px" },
  curriculumRow: {
    display: "grid",
    gridTemplateColumns: "1fr 165px",
    gap: "8px",
    alignItems: "center",
  },
  curriculumName: {
    display: "flex",
    alignItems: "center",
    gap: "7px",
    fontSize: "13px",
  },
  curriculumSelect: {
    width: "100%",
    padding: "8px",
    borderRadius: "8px",
    border: "1px solid rgba(255,213,146,.28)",
    background: "#1b1411",
    color: "#ffe6c8",
  },
  scoreBox: {
    display: "grid",
    gap: "5px",
    background: "rgba(37,99,235,.16)",
    color: "#bfdbfe",
    borderRadius: "12px",
    padding: "12px",
    marginTop: "12px",
    fontSize: "13px",
  },
  resetBtn: {
    width: "100%",
    background: "#6b7280",
    color: "white",
    border: "none",
    padding: "11px",
    borderRadius: "10px",
    cursor: "pointer",
    marginTop: "10px",
    fontWeight: "bold",
  },
  saveBtn: {
    width: "100%",
    background: "#16a34a",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "10px",
    cursor: "pointer",
    marginTop: "10px",
    fontWeight: "bold",
  },
  status: { color: "#ffd08a", fontWeight: "bold", marginTop: "14px" },
  grid: {
    display: "grid",
    gap: 0,
    width: "fit-content",
    margin: "18px auto 0",
    backgroundImage: "url('/textures/dirt.png')",
    backgroundRepeat: "repeat",
    backgroundSize: "64px 64px",
    borderRadius: "12px",
    overflow: "hidden",
  },
  cell: {
    width: "64px",
    height: "64px",
    background: "transparent",
    border: "1px solid rgba(0,0,0,.3)",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  wall: { background: "#050505" },
  startCell: { background: "rgba(22,101,52,.55)" },
  diamondCell: { background: "rgba(8,145,178,.25)" },
  gravelCell: { background: "rgba(148,163,184,.28)" },
  hiddenCell: {
    backgroundImage: "url('/textures/rock.png')",
    backgroundSize: "cover",
  },
  levelInfoBox: {
    marginTop: "18px",
    padding: "14px",
    borderRadius: "14px",
    background: "rgba(15,11,9,.72)",
  },
  blockChips: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    marginTop: "10px",
  },
  blockChip: {
    background: "rgba(255,199,119,.12)",
    border: "1px solid rgba(255,213,146,.22)",
    borderRadius: "999px",
    padding: "7px 10px",
    fontSize: "12px",
  },
};
