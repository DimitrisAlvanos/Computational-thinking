import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const BLOCK_CATALOG = [
  { key: "moveForward", label: "Move Forward", icon: "⬆️", defaultUnlock: 1 },
  { key: "turnLeft", label: "Turn Left", icon: "↩️", defaultUnlock: 2 },
  { key: "turnRight", label: "Turn Right", icon: "↪️", defaultUnlock: 2 },
  { key: "penUp", label: "Pen Up", icon: "✋", defaultUnlock: 6 },
  { key: "penDown", label: "Pen Down", icon: "✏️", defaultUnlock: 1 },
  { key: "penColor", label: "Pen Color", icon: "🎨", defaultUnlock: 1 },
  { key: "repeat", label: "Repeat", icon: "🔁", defaultUnlock: 3 }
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
const COLORS = [
  { name: "Black", value: "#111827" },
  { name: "Red", value: "#ef4444" },
  { name: "Blue", value: "#2563eb" },
  { name: "Green", value: "#16a34a" },
  { name: "Yellow", value: "#f59e0b" },
  { name: "Orange", value: "#f97316" },
  { name: "Purple", value: "#7c3aed" },
];

const createLevels = () => {
  const levels = {};
  LEVELS.forEach((level) => {
    levels[level] = {
      lines: [],
      anchor: null,
      strokeId: 1,
      optimalBlocks: 10,
    };
  });
  return levels;
};

const scorePreview = (optimal) =>
  [0, 1, 2, 3].map((extra) => ({
    blocks: Number(optimal || 1) + extra,
    score: Math.max(100 - extra * 5, 50),
  }));

export default function ArtistBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Artist Game");
  const [currentLevel, setCurrentLevel] = useState(1);
  const [levels, setLevels] = useState(createLevels);
  const [selectedColor, setSelectedColor] = useState(COLORS[1].value);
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

  const updateCurrent = (updater) => {
    setLevels((prev) => ({
      ...prev,
      [currentLevel]: updater(prev[currentLevel]),
    }));
    setStatus("");
  };

  const gridPointToPixel = (x, y) => ({ x: 40 + x * 50, y: 40 + y * 50 });

  const handlePointClick = (x, y) => {
    updateCurrent((data) => {
      const next = JSON.parse(JSON.stringify(data));
      const point = { x, y };

      if (!next.anchor) {
        next.anchor = point;
        return next;
      }

      if (next.anchor.x === x && next.anchor.y === y) return next;

      next.lines.push({
        x1: next.anchor.x,
        y1: next.anchor.y,
        x2: x,
        y2: y,
        color: selectedColor,
        strokeId: next.strokeId,
      });
      next.anchor = point;
      return next;
    });
  };

  const startNewStroke = () => {
    updateCurrent((data) => ({
      ...data,
      anchor: null,
      strokeId: Number(data.strokeId || 1) + 1,
    }));
  };

  const undoLastLine = () => {
    updateCurrent((data) => {
      const next = JSON.parse(JSON.stringify(data));

      if (next.lines.length === 0) {
        next.anchor = null;
        return next;
      }

      const removed = next.lines.pop();
      const previous = next.lines[next.lines.length - 1];

      next.anchor =
        previous && previous.strokeId === removed.strokeId
          ? { x: previous.x2, y: previous.y2 }
          : { x: removed.x1, y: removed.y1 };

      return next;
    });
  };

  const clearLevel = () => {
    updateCurrent((data) => ({
      ...data,
      lines: [],
      anchor: null,
      strokeId: 1,
    }));
  };

  const validateLevels = () => {
    for (const level of LEVELS) {
      if (!levels[level].lines.length) {
        return `⚠ Level ${level} must contain at least one target line.`;
      }
      if (Number(levels[level].optimalBlocks) < 1) {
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

    const artistLevels = {};
    const optimalBlocks = {};

    LEVELS.forEach((level) => {
      artistLevels[level] = {
        targetLines: levels[level].lines.map(({ strokeId, ...line }) => line),
        allowedBlocks: allowedBlocksForLevel(blockUnlocks, level),
      };
      optimalBlocks[level] = Number(levels[level].optimalBlocks);
    });

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "artist",
      teacherId,
      canvasSize: 600,
      artistLevels,
      optimalBlocks,
      blockUnlocks,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Artist Game saved!");
  };

  const preview = useMemo(
    () => scorePreview(currentData.optimalBlocks),
    [currentData.optimalBlocks]
  );

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <span style={styles.badge}>🎨 Artist Builder</span>
        <h1 style={styles.h1}>Create Custom Artist Game</h1>
        <p style={styles.subtitle}>
          Draw 10 targets using the same fixed colors as Artist Game. Use New Stroke for disconnected shapes.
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

          <label style={styles.label}>Level</label>
          <select style={styles.input} value={currentLevel} onChange={(e) => setCurrentLevel(Number(e.target.value))}>
            {LEVELS.map((level) => <option key={level} value={level}>Level {level}</option>)}
          </select>

          <label style={styles.label}>Line Color</label>
          <div style={styles.colorRow}>
            {COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                title={color.name}
                onClick={() => setSelectedColor(color.value)}
                style={{
                  ...styles.colorButton,
                  background: color.value,
                  ...(selectedColor === color.value ? styles.colorSelected : {}),
                }}
              />
            ))}
          </div>

          <BlockCurriculumEditor unlocks={blockUnlocks} setUnlocks={setBlockUnlocks} />

          <label style={styles.label}>Optimal Source Blocks — Level {currentLevel}</label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={currentData.optimalBlocks}
            onChange={(e) =>
              updateCurrent((data) => ({ ...data, optimalBlocks: Number(e.target.value) || 1 }))
            }
          />

          <ScoringPreview rows={preview} />

          <p style={styles.note}>
            For a true optimal value, test the shortest valid block program. Repeat counts once plus
            the blocks nested inside it.
          </p>

          <button style={styles.secondaryBtn} onClick={startNewStroke}>
            ✋ New Stroke / Pen Up
          </button>
          <button style={styles.secondaryBtn} onClick={undoLastLine}>
            ↶ Undo Last Line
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
            First click sets the start point. Every next click draws a segment. Press New Stroke before
            starting a disconnected part of the drawing.
          </p>

          <div style={styles.canvasWrap}>
            <svg width="380" height="380" style={styles.svgCanvas}>
              {Array.from({ length: 7 }, (_, i) => (
                <g key={i}>
                  <line x1={40 + i * 50} y1="40" x2={40 + i * 50} y2="340" stroke="#e5e7eb" />
                  <line x1="40" y1={40 + i * 50} x2="340" y2={40 + i * 50} stroke="#e5e7eb" />
                </g>
              ))}

              {currentData.lines.map((line, index) => {
                const start = gridPointToPixel(line.x1, line.y1);
                const end = gridPointToPixel(line.x2, line.y2);
                return (
                  <line
                    key={`${index}-${line.strokeId}`}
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

              {currentData.anchor && (
                <circle
                  cx={gridPointToPixel(currentData.anchor.x, currentData.anchor.y).x}
                  cy={gridPointToPixel(currentData.anchor.x, currentData.anchor.y).y}
                  r="9"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3"
                />
              )}
            </svg>

            {Array.from({ length: 7 }, (_, y) =>
              Array.from({ length: 7 }, (_, x) => {
                const point = gridPointToPixel(x, y);
                return (
                  <button
                    key={`${x}-${y}`}
                    type="button"
                    onClick={() => handlePointClick(x, y)}
                    style={{ ...styles.gridPoint, left: point.x - 7, top: point.y - 7 }}
                  />
                );
              })
            )}
          </div>

          <div style={styles.legend}>
            <span>Lines: {currentData.lines.length}</span>
            <span>Current stroke: {currentData.strokeId}</span>
            <span>{currentData.anchor ? `Anchor: ${currentData.anchor.x},${currentData.anchor.y}` : "Choose a start point"}</span>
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
      {rows.map((row) => <span key={row.blocks}>{row.blocks} blocks → {row.score}</span>)}
    </div>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "#f3f6fb", color: "#1f2937", padding: "30px", fontFamily: "Arial, sans-serif" },
  header: { textAlign: "center", marginBottom: "18px" },
  badge: { display: "inline-block", padding: "7px 12px", borderRadius: "999px", background: "#fce7f3", color: "#be185d", fontWeight: "bold" },
  h1: { margin: "10px 0 5px" },
  subtitle: { color: "#6b7280", margin: 0 },
  layout: { display: "grid", gridTemplateColumns: "370px 1fr", gap: "24px", alignItems: "flex-start" },
  card: { background: "white", padding: "24px", borderRadius: "18px", boxShadow: "0 8px 22px rgba(0,0,0,.08)", overflowX: "auto" },
  backBtn: { background: "#111827", color: "white", border: "none", padding: "10px 16px", borderRadius: "10px", cursor: "pointer", marginBottom: "20px" },
  label: { display: "block", margin: "13px 0 6px", fontWeight: "bold" },
  input: { width: "100%", boxSizing: "border-box", padding: "11px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" },
  colorRow: { display: "flex", gap: "9px", flexWrap: "wrap", marginBottom: "8px" },
  colorButton: { width: "34px", height: "34px", borderRadius: "50%", border: "3px solid white", boxShadow: "0 0 0 1px #cbd5e1", cursor: "pointer" },
  colorSelected: { boxShadow: "0 0 0 3px #2563eb" },
  secondaryBtn: { width: "100%", background: "#7c3aed", color: "white", border: "none", padding: "11px", borderRadius: "10px", cursor: "pointer", marginTop: "10px", fontWeight: "bold" },
  resetBtn: { width: "100%", background: "#6b7280", color: "white", border: "none", padding: "11px", borderRadius: "10px", cursor: "pointer", marginTop: "10px", fontWeight: "bold" },
  saveBtn: { width: "100%", background: "#2563eb", color: "white", border: "none", padding: "12px", borderRadius: "10px", cursor: "pointer", marginTop: "10px", fontWeight: "bold" },
  note: { color: "#6b7280", fontSize: "13px", lineHeight: 1.45 },
  help: { color: "#6b7280", lineHeight: 1.45 },
  status: { color: "#2563eb", fontWeight: "bold" },
  scoreBox: { display: "grid", gap: "5px", background: "#eff6ff", color: "#1e3a8a", borderRadius: "12px", padding: "12px", marginTop: "12px", fontSize: "13px" },
  canvasWrap: { width: "380px", height: "380px", position: "relative", background: "#f9fafb", border: "2px solid #e5e7eb", borderRadius: "16px", margin: "0 auto" },
  svgCanvas: { position: "absolute", inset: 0 },
  gridPoint: { position: "absolute", width: "14px", height: "14px", borderRadius: "50%", border: "2px solid #2563eb", background: "white", cursor: "pointer", padding: 0 },
  legend: { display: "flex", gap: "15px", flexWrap: "wrap", marginTop: "15px", justifyContent: "center", fontWeight: "bold" },

  curriculumBox: {
    marginTop: "16px",
    marginBottom: "14px",
    padding: "14px",
    borderRadius: "14px",
    background: "rgba(148,163,184,.10)",
    border: "1px solid rgba(148,163,184,.25)",
  },
  curriculumHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
    marginBottom: "10px",
  },
  curriculumHelp: {
    margin: "5px 0 0",
    fontSize: "12px",
    lineHeight: 1.4,
    opacity: 0.78,
  },
  curriculumList: {
    display: "grid",
    gap: "8px",
  },
  curriculumRow: {
    display: "grid",
    gridTemplateColumns: "1fr minmax(145px, 175px)",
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
    border: "1px solid #cbd5e1",
    background: "white",
    color: "#111827",
  },

};
