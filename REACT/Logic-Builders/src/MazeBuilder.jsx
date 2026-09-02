import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const BLOCK_CATALOG = [
  { key: "moveForward", label: "Move Forward", icon: "⬆️", defaultUnlock: 1 },
  { key: "turn", label: "Turn Left / Right", icon: "↪️", defaultUnlock: 2 },
  { key: "repeatUntilGoal", label: "Repeat Until Goal", icon: "🔁", defaultUnlock: 3 },
  { key: "ifPath", label: "If Path", icon: "❓", defaultUnlock: 6 },
  { key: "ifElse", label: "If / Else", icon: "🔀", defaultUnlock: 9 }
];

const createBlockUnlocks = () =>
  Object.fromEntries(BLOCK_CATALOG.map((block) => [block.key, block.defaultUnlock]));

const allowedBlocksForLevel = (unlocks, level) => {
  const result = BLOCK_CATALOG
    .filter((block) => Number(unlocks[block.key] || 99) <= Number(level))
    .map((block) => block.key);

  return result;
};

const LEVELS = Array.from({ length: 10 }, (_, i) => i + 1);
const DIRECTIONS = ["north", "east", "south", "west"];

const createLevel = (rows, cols) => {
  const grid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 0)
  );
  grid[rows - 1][cols - 1] = 2;

  return {
    grid,
    start: { x: 0, y: 0 },
    startDirection: "east",
    optimalBlocks: 8,
  };
};

const createLevels = (rows, cols) => {
  const result = {};
  LEVELS.forEach((level) => {
    result[level] = createLevel(rows, cols);
  });
  return result;
};

const scorePreview = (optimal) =>
  [0, 1, 2, 3].map((extra) => ({
    blocks: Number(optimal || 1) + extra,
    score: Math.max(100 - extra * 5, 50),
  }));

export default function MazeBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Maze Game");
  const [rows, setRows] = useState(5);
  const [cols, setCols] = useState(5);
  const [levels, setLevels] = useState(() => createLevels(5, 5));
  const [currentLevel, setCurrentLevel] = useState(1);
  const [selectedTool, setSelectedTool] = useState("wall");
  const [status, setStatus] = useState("");
  const [blockUnlocks, setBlockUnlocks] = useState(createBlockUnlocks);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) return (window.location.href = "/login");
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
  const currentGrid = currentData.grid;

  const updateCurrentLevel = (updater) => {
    setLevels((prev) => ({
      ...prev,
      [currentLevel]: updater(prev[currentLevel]),
    }));
    setStatus("");
  };

  const changeGridSize = (nextRows, nextCols) => {
    const safeRows = Math.max(3, Math.min(Number(nextRows) || 3, 10));
    const safeCols = Math.max(3, Math.min(Number(nextCols) || 3, 10));
    setRows(safeRows);
    setCols(safeCols);
    setLevels(createLevels(safeRows, safeCols));
    setCurrentLevel(1);
    setStatus("⚠ Grid size changed. All 10 custom levels were reset.");
  };

  const handleCellClick = (x, y) => {
    updateCurrentLevel((levelData) => {
      const next = JSON.parse(JSON.stringify(levelData));
      const isStart = next.start.x === x && next.start.y === y;

      if (selectedTool === "start") {
        if (next.grid[y][x] === 1 || next.grid[y][x] === 2) {
          setStatus("⚠ Start cannot be placed on a wall or goal.");
          return levelData;
        }
        next.start = { x, y };
        return next;
      }

      if (isStart && selectedTool !== "empty") {
        setStatus("⚠ Move the start first before placing something here.");
        return levelData;
      }

      if (selectedTool === "empty") {
        if (next.grid[y][x] !== 2) next.grid[y][x] = 0;
        return next;
      }

      if (selectedTool === "wall") {
        next.grid[y][x] = next.grid[y][x] === 1 ? 0 : 1;
        return next;
      }

      if (selectedTool === "goal") {
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            if (next.grid[row][col] === 2) next.grid[row][col] = 0;
          }
        }
        next.grid[y][x] = 2;
        return next;
      }

      return next;
    });
  };

  const isReachable = (levelData) => {
    const { grid, start } = levelData;
    let goal = null;

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (grid[y][x] === 2) goal = { x, y };
      }
    }

    if (!goal) return false;

    const queue = [start];
    const visited = new Set([`${start.x}-${start.y}`]);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    while (queue.length) {
      const current = queue.shift();
      if (current.x === goal.x && current.y === goal.y) return true;

      dirs.forEach(([dx, dy]) => {
        const nx = current.x + dx;
        const ny = current.y + dy;
        const key = `${nx}-${ny}`;

        if (
          nx >= 0 &&
          nx < cols &&
          ny >= 0 &&
          ny < rows &&
          grid[ny][nx] !== 1 &&
          !visited.has(key)
        ) {
          visited.add(key);
          queue.push({ x: nx, y: ny });
        }
      });
    }

    return false;
  };

  const validateLevels = () => {
    for (const level of LEVELS) {
      const data = levels[level];
      let goals = 0;

      data.grid.forEach((row) =>
        row.forEach((cell) => {
          if (cell === 2) goals += 1;
        })
      );

      if (goals !== 1) return `⚠ Level ${level} must have exactly one goal.`;
      if (data.grid[data.start.y]?.[data.start.x] !== 0) {
        return `⚠ Level ${level} start must be on an empty cell.`;
      }
      if (!isReachable(data)) {
        return `⚠ Level ${level} has no valid path from start to goal.`;
      }
      if (Number(data.optimalBlocks) < 1) {
        return `⚠ Level ${level} needs a valid optimal source-block value.`;
      }
    }
    return "";
  };

  const saveGame = async () => {
    if (!teacherId) return setStatus("⚠ Teacher account is still loading.");
    if (!title.trim()) return setStatus("⚠ Please give the game a title.");

    const error = validateLevels();
    if (error) return setStatus(error);

    const mazeLevels = {};
    const optimalBlocks = {};

    LEVELS.forEach((level) => {
      const data = levels[level];
      mazeLevels[level] = {
        cells: data.grid.flat(),
        start: data.start,
        startDirection: data.startDirection,
        allowedBlocks: allowedBlocksForLevel(blockUnlocks, level),
      };
      optimalBlocks[level] = Number(data.optimalBlocks);
    });

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "maze",
      teacherId,
      rows,
      cols,
      mazeLevels,
      optimalBlocks,
      blockUnlocks,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Maze Game saved!");
  };

  const preview = useMemo(
    () => scorePreview(currentData.optimalBlocks),
    [currentData.optimalBlocks]
  );

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <span style={styles.badge}>🧩 Maze Builder</span>
        <h1 style={styles.h1}>Create Custom Maze Game</h1>
        <p style={styles.subtitle}>
          Build 10 levels with a custom start position, facing direction, walls and goal.
        </p>
      </div>

      <button style={styles.backBtn} onClick={() => (window.location.href = "/teacher-dashboard")}>
        Back to Dashboard
      </button>

      <div style={styles.layout}>
        <div style={styles.card}>
          <h2>Settings</h2>

          <label style={styles.label}>Game Title</label>
          <input style={styles.input} value={title} onChange={(e) => setTitle(e.target.value)} />

          <div style={styles.twoCols}>
            <div>
              <label style={styles.label}>Rows</label>
              <input
                style={styles.input}
                type="number"
                min="3"
                max="10"
                value={rows}
                onChange={(e) => changeGridSize(e.target.value, cols)}
              />
            </div>
            <div>
              <label style={styles.label}>Columns</label>
              <input
                style={styles.input}
                type="number"
                min="3"
                max="10"
                value={cols}
                onChange={(e) => changeGridSize(rows, e.target.value)}
              />
            </div>
          </div>

          <label style={styles.label}>Level</label>
          <select style={styles.input} value={currentLevel} onChange={(e) => setCurrentLevel(Number(e.target.value))}>
            {LEVELS.map((level) => <option key={level} value={level}>Level {level}</option>)}
          </select>

          <label style={styles.label}>Start Facing</label>
          <select
            style={styles.input}
            value={currentData.startDirection}
            onChange={(e) =>
              updateCurrentLevel((data) => ({ ...data, startDirection: e.target.value }))
            }
          >
            {DIRECTIONS.map((direction) => (
              <option key={direction} value={direction}>{direction}</option>
            ))}
          </select>

          <label style={styles.label}>Grid Tool</label>
          <select style={styles.input} value={selectedTool} onChange={(e) => setSelectedTool(e.target.value)}>
            <option value="wall">Place / Remove Wall</option>
            <option value="goal">Place Goal</option>
            <option value="start">Place Start</option>
            <option value="empty">Clear Cell</option>
          </select>

          <BlockCurriculumEditor unlocks={blockUnlocks} setUnlocks={setBlockUnlocks} />

          <label style={styles.label}>Optimal Source Blocks — Level {currentLevel}</label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={currentData.optimalBlocks}
            onChange={(e) =>
              updateCurrentLevel((data) => ({ ...data, optimalBlocks: Number(e.target.value) || 1 }))
            }
          />

          <ScoringPreview rows={preview} />

          <p style={styles.note}>
            Count the blocks the student actually writes. Nested blocks count too, but a loop is not
            multiplied by the number of times it executes.
          </p>

          <button style={styles.saveBtn} onClick={saveGame}>Save Custom Maze Game</button>
          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>Level {currentLevel} Preview</h2>
          <p style={styles.help}>
            Custom Maze gives students the full Maze toolbox: Move Forward, turns, Repeat Until Goal,
            If Path and If / Else.
          </p>

          <div
            style={{
              ...styles.grid,
              gridTemplateColumns: `repeat(${cols}, 64px)`,
              gridTemplateRows: `repeat(${rows}, 64px)`,
            }}
          >
            {currentGrid.map((row, y) =>
              row.map((cell, x) => {
                const isStart = currentData.start.x === x && currentData.start.y === y;
                return (
                  <button
                    key={`${x}-${y}`}
                    type="button"
                    onClick={() => handleCellClick(x, y)}
                    style={{
                      ...styles.cell,
                      ...(cell === 1 ? styles.wall : {}),
                      ...(cell === 2 ? styles.goal : {}),
                      ...(isStart ? styles.start : {}),
                    }}
                  >
                    {isStart ? "🤖" : cell === 2 ? "🏁" : ""}
                  </button>
                );
              })
            )}
          </div>

          <div style={styles.legend}>
            <span>🤖 Start ({currentData.startDirection})</span>
            <span>⬛ Wall</span>
            <span>🏁 Goal</span>
          </div>
        </div>
      </div>
    </div>
  );
}


function BlockCurriculumEditor({ unlocks, setUnlocks }) {
  return (
    <div style={styles.curriculumBox}>
      <div style={styles.curriculumHeader}>
        <div>
          <strong>Block Curriculum</strong>
          <p style={styles.curriculumHelp}>
            Choose the first level where each block becomes available. Once unlocked, it stays available in later levels.
          </p>
        </div>
      </div>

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
              {Array.from({ length: 10 }, (_, index) => index + 1).map((level) => (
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
    background: "radial-gradient(circle at 12% 0%, rgba(37,99,235,.12), transparent 28%), linear-gradient(180deg, #f8fbff 0%, #eef3f9 100%)",
    color: "#172033",
    padding: "32px",
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  header: {
    maxWidth: "1180px",
    margin: "0 auto 20px",
    padding: "24px",
    textAlign: "center",
    background: "rgba(255,255,255,.86)",
    border: "1px solid #dfe7f0",
    borderRadius: "24px",
    boxShadow: "0 16px 44px rgba(15,23,42,.07)",
  },
  badge: {
    display: "inline-block",
    padding: "7px 12px",
    borderRadius: "999px",
    background: "#eaf1ff",
    color: "#3159c7",
    fontSize: "12px",
    fontWeight: "900",
    letterSpacing: ".04em",
  },
  h1: { margin: "10px 0 6px", color: "#101828", letterSpacing: "-.03em", fontSize: "34px" },
  subtitle: { color: "#667085", margin: 0, lineHeight: 1.55 },
  layout: { maxWidth: "1380px", margin: "0 auto", display: "grid", gridTemplateColumns: "390px minmax(0, 1fr)", gap: "22px", alignItems: "flex-start" },
  card: {
    background: "rgba(255,255,255,.95)",
    padding: "24px",
    borderRadius: "22px",
    border: "1px solid #dfe7f0",
    boxShadow: "0 16px 40px rgba(15,23,42,.08)",
    overflowX: "auto",
  },
  backBtn: {
    display: "block",
    maxWidth: "1380px",
    margin: "0 auto 18px",
    background: "#172033",
    color: "white",
    border: "none",
    padding: "10px 15px",
    borderRadius: "11px",
    cursor: "pointer",
    fontWeight: "800",
    boxShadow: "0 7px 14px rgba(15,23,42,.12)",
  },
  label: { display: "block", margin: "14px 0 6px", color: "#344054", fontSize: "13px", fontWeight: "850" },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "11px 12px",
    borderRadius: "10px",
    border: "1px solid #cfd9e5",
    background: "#fff",
    color: "#344054",
    outline: "none",
  },
  twoCols: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" },
  note: { color: "#7a8699", fontSize: "12px", lineHeight: 1.5 },
  help: { color: "#667085", lineHeight: 1.5, marginTop: "-2px" },
  saveBtn: {
    width: "100%",
    background: "linear-gradient(135deg, #3569e8, #2755c7)",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "11px",
    cursor: "pointer",
    fontWeight: "850",
    marginTop: "8px",
    boxShadow: "0 8px 18px rgba(37,99,235,.20)",
  },
  status: { fontWeight: "800", color: "#3159c7", marginTop: "14px", lineHeight: 1.45 },
  scoreBox: {
    display: "grid",
    gap: "6px",
    background: "linear-gradient(135deg, #f5f8ff, #eaf1ff)",
    color: "#284b9b",
    border: "1px solid #d2dffc",
    borderRadius: "12px",
    padding: "12px",
    marginTop: "12px",
    fontSize: "12px",
  },
  grid: {
    display: "grid",
    gap: "5px",
    width: "fit-content",
    margin: "22px auto 0",
    padding: "16px",
    borderRadius: "20px",
    background: "#263446",
    border: "1px solid #cbd5e1",
    boxShadow: "0 18px 34px rgba(15,23,42,.16)",
  },
  cell: {
    width: "64px",
    height: "64px",
    border: "1px solid #c7d1dc",
    borderRadius: "10px",
    background: "linear-gradient(145deg, #f9fbfd, #dfe7ef)",
    cursor: "pointer",
    fontSize: "28px",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,.95), 0 2px 4px rgba(15,23,42,.08)",
  },
  wall: {
    borderColor: "#243244",
    background: "linear-gradient(145deg, #334155, #172033)",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,.1), inset 0 -4px 8px rgba(0,0,0,.18)",
  },
  goal: {
    borderColor: "#e4a52a",
    background: "linear-gradient(145deg, #fff3bd, #f6c453)",
    boxShadow: "0 0 0 4px rgba(245,158,11,.10)",
  },
  start: {
    borderColor: "#66a8ee",
    background: "linear-gradient(145deg, #e8f4ff, #b9ddff)",
    boxShadow: "0 0 0 4px rgba(37,99,235,.10)",
  },
  legend: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
    justifyContent: "center",
    marginTop: "18px",
    color: "#475467",
    fontSize: "13px",
    fontWeight: "800",
  },
  curriculumBox: {
    marginTop: "18px",
    marginBottom: "14px",
    padding: "14px",
    borderRadius: "14px",
    background: "#f8fafc",
    border: "1px solid #dfe7f0",
  },
  curriculumHeader: { display: "flex", justifyContent: "space-between", gap: "10px", marginBottom: "10px" },
  curriculumHelp: { margin: "5px 0 0", color: "#7a8699", fontSize: "12px", lineHeight: 1.45 },
  curriculumList: { display: "grid", gap: "8px" },
  curriculumRow: { display: "grid", gridTemplateColumns: "1fr minmax(145px, 175px)", gap: "8px", alignItems: "center" },
  curriculumName: { display: "flex", alignItems: "center", gap: "7px", color: "#344054", fontSize: "13px" },
  curriculumSelect: {
    width: "100%",
    padding: "8px",
    borderRadius: "8px",
    border: "1px solid #cfd9e5",
    background: "white",
    color: "#344054",
  },
};
