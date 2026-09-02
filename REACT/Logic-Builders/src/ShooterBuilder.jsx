import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const BLOCK_CATALOG = [
  { key: "angle", label: "Set Angle", icon: "📐", defaultUnlock: 1 },
  { key: "shoot", label: "Shoot", icon: "💥", defaultUnlock: 1 },
  { key: "repeat", label: "Repeat", icon: "🔁", defaultUnlock: 2 },
  { key: "while", label: "While True", icon: "♾️", defaultUnlock: 4 },
  { key: "move", label: "Move", icon: "🚶", defaultUnlock: 5 },
  { key: "render", label: "Render Ray", icon: "📡", defaultUnlock: 6 }
];

const createBlockUnlocks = () =>
  Object.fromEntries(BLOCK_CATALOG.map((block) => [block.key, block.defaultUnlock]));

const allowedBlocksForLevel = (unlocks, level) => {
  const result = BLOCK_CATALOG
    .filter((block) => Number(unlocks[block.key] || 99) <= Number(level))
    .map((block) => block.key);

  // Shooter While uses a separate draggable True condition internally.
  if (result.includes("while") && !result.includes("true")) result.push("true");
  return result;
};

const LEVELS = Array.from({ length: 10 }, (_, i) => i + 1);
const DEFAULT_OPTIMAL = { 1: 2, 2: 3, 3: 3, 4: 4, 5: 4, 6: 4, 7: 5, 8: 5, 9: 6, 10: 5 };
const DEFAULT_RANGE = { 1: 650, 2: 650, 3: 650, 4: 650, 5: 220, 6: 180, 7: 180, 8: 170, 9: 180, 10: 170 };

const createLevels = () => {
  const levels = {};
  LEVELS.forEach((level) => {
    levels[level] = {
      player: { x: 1, y: 4 },
      enemy: { x: 6, y: 1, hp: level === 1 ? 1 : Math.min(level + 1, 8) },
      range: DEFAULT_RANGE[level],
      renderAngle: 0,
      enemyShooter: level >= 8,
      enemyShotRange: level >= 8 ? 540 : 520,
      optimalBlocks: DEFAULT_OPTIMAL[level],
    };
  });
  return levels;
};

const scorePreview = (optimal) =>
  [0, 1, 2, 3].map((extra) => ({
    blocks: Number(optimal || 1) + extra,
    score: Math.max(100 - extra * 5, 50),
  }));

const gridToPoint = (point) => ({
  x: 80 + Number(point.x || 0) * 70,
  y: 80 + Number(point.y || 0) * 60,
});

const suggestedAngle = (player, enemy) => {
  const p = gridToPoint(player);
  const e = gridToPoint(enemy);
  const angle = (Math.atan2(-(e.y - p.y), e.x - p.x) * 180) / Math.PI;
  return Math.round(angle * 10) / 10;
};

export default function ShooterBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Target Shooter Game");
  const [currentLevel, setCurrentLevel] = useState(1);
  const [levels, setLevels] = useState(createLevels);
  const [selectedTool, setSelectedTool] = useState("enemy");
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
  const angleHint = suggestedAngle(currentData.player, currentData.enemy);

  const updateCurrent = (updater) => {
    setLevels((prev) => ({
      ...prev,
      [currentLevel]: updater(prev[currentLevel]),
    }));
    setStatus("");
  };

  const handleCellClick = (x, y) => {
    updateCurrent((data) => {
      const next = JSON.parse(JSON.stringify(data));

      if (selectedTool === "player") {
        if (next.enemy.x === x && next.enemy.y === y) {
          setStatus("⚠ Player and enemy cannot share the same cell.");
          return data;
        }
        next.player = { x, y };
      }

      if (selectedTool === "enemy") {
        if (next.player.x === x && next.player.y === y) {
          setStatus("⚠ Player and enemy cannot share the same cell.");
          return data;
        }
        next.enemy = { ...next.enemy, x, y };
      }

      return next;
    });
  };

  const validateLevels = () => {
    for (const level of LEVELS) {
      const data = levels[level];
      if (data.player.x === data.enemy.x && data.player.y === data.enemy.y) {
        return `⚠ Level ${level}: player and enemy overlap.`;
      }
      if (Number(data.enemy.hp) < 1) return `⚠ Level ${level}: enemy HP must be at least 1.`;
      if (Number(data.range) < 50) return `⚠ Level ${level}: weapon range is too small.`;
      if (Number(data.optimalBlocks) < 1) return `⚠ Level ${level}: invalid optimal source blocks.`;
    }
    return "";
  };

  const saveGame = async () => {
    if (!teacherId) return setStatus("⚠ Teacher account is still loading.");
    if (!title.trim()) return setStatus("⚠ Please give the game a title.");

    const error = validateLevels();
    if (error) return setStatus(error);

    const shooterLevels = {};
    const optimalBlocks = {};

    LEVELS.forEach((level) => {
      const data = levels[level];
      shooterLevels[level] = {
        player: data.player,
        enemies: [{ ...data.enemy, moving: false }],
        range: Number(data.range),
        renderAngle: Number(data.renderAngle),
        startAngle: 0,
        enemyShooter: Boolean(data.enemyShooter),
        enemyShotRange: Number(data.enemyShotRange || 520),
        enemyDangerPoint: data.player,
        allowedBlocks: allowedBlocksForLevel(blockUnlocks, level),
        obstacles: [],
      };
      optimalBlocks[level] = Number(data.optimalBlocks);
    });

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "shooter",
      teacherId,
      gridSize: 8,
      shooterLevels,
      optimalBlocks,
      blockUnlocks,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Target Shooter Game saved!");
  };

  const preview = useMemo(
    () => scorePreview(currentData.optimalBlocks),
    [currentData.optimalBlocks]
  );

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <span style={styles.badge}>🎯 Shooter Builder</span>
        <h1 style={styles.h1}>Create Custom Target Shooter Game</h1>
        <p style={styles.subtitle}>
          Static enemies only: configure range, Render Ray angle, enemy fire and source-block scoring.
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

          <label style={styles.label}>Placement Tool</label>
          <div style={styles.toolButtons}>
            <button
              style={selectedTool === "player" ? styles.toolActive : styles.toolBtn}
              onClick={() => setSelectedTool("player")}
            >
              🪖 Player
            </button>
            <button
              style={selectedTool === "enemy" ? styles.toolActive : styles.toolBtn}
              onClick={() => setSelectedTool("enemy")}
            >
              👾 Enemy
            </button>
          </div>

          <label style={styles.label}>Enemy HP</label>
          <input
            style={styles.input}
            type="number"
            min="1"
            max="20"
            value={currentData.enemy.hp}
            onChange={(e) =>
              updateCurrent((data) => ({
                ...data,
                enemy: { ...data.enemy, hp: Math.max(Number(e.target.value) || 1, 1) },
              }))
            }
          />

          <label style={styles.label}>Normal Weapon Range (px)</label>
          <input
            style={styles.input}
            type="number"
            min="50"
            max="650"
            value={currentData.range}
            onChange={(e) =>
              updateCurrent((data) => ({ ...data, range: Number(e.target.value) || 50 }))
            }
          />

          <label style={styles.label}>Suggested Render Ray Angle</label>
          <div style={styles.angleRow}>
            <input
              style={styles.inputNoMargin}
              type="number"
              min="-360"
              max="360"
              value={currentData.renderAngle}
              onChange={(e) =>
                updateCurrent((data) => ({ ...data, renderAngle: Number(e.target.value) || 0 }))
              }
            />
            <button
              style={styles.useAngleBtn}
              onClick={() => updateCurrent((data) => ({ ...data, renderAngle: angleHint }))}
            >
              Use {angleHint}°
            </button>
          </div>

          <label style={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={currentData.enemyShooter}
              onChange={(e) =>
                updateCurrent((data) => ({ ...data, enemyShooter: e.target.checked }))
              }
            />
            Enemy shoots back
          </label>

          {currentData.enemyShooter && (
            <>
              <label style={styles.label}>Enemy Shot Range</label>
              <input
                style={styles.input}
                type="number"
                min="100"
                max="650"
                value={currentData.enemyShotRange}
                onChange={(e) =>
                  updateCurrent((data) => ({ ...data, enemyShotRange: Number(e.target.value) || 520 }))
                }
              />
            </>
          )}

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
            Custom Shooter unlocks blocks progressively by level: Repeat from 2, While from 4,
            Move from 5 and Render Ray from 6.
          </p>

          <button style={styles.saveBtn} onClick={saveGame}>Save Custom Shooter Game</button>
          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>Level {currentLevel} Preview</h2>
          <p style={styles.help}>
            Suggested direct angle from player to enemy: <strong>{angleHint}°</strong>.
            A short normal range can force the student to Move or use Render Ray.
          </p>

          <div style={styles.grid}>
            {Array.from({ length: 6 }, (_, y) =>
              Array.from({ length: 8 }, (_, x) => {
                const isPlayer = currentData.player.x === x && currentData.player.y === y;
                const isEnemy = currentData.enemy.x === x && currentData.enemy.y === y;

                return (
                  <button
                    key={`${x}-${y}`}
                    type="button"
                    onClick={() => handleCellClick(x, y)}
                    style={{
                      ...styles.cell,
                      ...(isPlayer ? styles.playerCell : {}),
                      ...(isEnemy ? styles.enemyCell : {}),
                    }}
                  >
                    {isPlayer ? "🪖" : isEnemy ? `👾${currentData.enemy.hp > 1 ? `×${currentData.enemy.hp}` : ""}` : ""}
                  </button>
                );
              })
            )}
          </div>

          <div style={styles.infoGrid}>
            <span>Range: <b>{currentData.range}px</b></span>
            <span>Render: <b>{currentData.renderAngle}°</b></span>
            <span>Enemy fire: <b>{currentData.enemyShooter ? "On" : "Off"}</b></span>
            <span>Optimal: <b>{currentData.optimalBlocks}</b></span>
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
  page: { minHeight: "100vh", background: "radial-gradient(circle at top left, #1e3a8a 0, #0f172a 38%, #020617 100%)", color: "#e5e7eb", padding: "30px", fontFamily: "Arial, sans-serif" },
  header: { textAlign: "center", marginBottom: "18px" },
  badge: { display: "inline-block", padding: "7px 12px", borderRadius: "999px", background: "rgba(34,211,238,.14)", color: "#67e8f9", border: "1px solid rgba(103,232,249,.3)", fontWeight: "bold" },
  h1: { color: "white", margin: "10px 0 5px" },
  subtitle: { color: "#cbd5e1", margin: 0 },
  layout: { display: "grid", gridTemplateColumns: "390px 1fr", gap: "24px", alignItems: "flex-start" },
  card: { background: "rgba(15,23,42,.85)", padding: "24px", borderRadius: "20px", border: "1px solid rgba(148,163,184,.25)", boxShadow: "0 18px 45px rgba(0,0,0,.35)", overflowX: "auto" },
  backBtn: { background: "#111827", color: "white", border: "1px solid rgba(148,163,184,.3)", padding: "10px 16px", borderRadius: "10px", cursor: "pointer", marginBottom: "20px" },
  label: { display: "block", margin: "13px 0 6px", fontWeight: "bold", color: "#e0f2fe" },
  input: { width: "100%", boxSizing: "border-box", padding: "11px", borderRadius: "10px", border: "1px solid rgba(148,163,184,.35)", background: "#0f172a", color: "white" },
  inputNoMargin: { width: "100%", boxSizing: "border-box", padding: "11px", borderRadius: "10px", border: "1px solid rgba(148,163,184,.35)", background: "#0f172a", color: "white" },
  toolButtons: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" },
  toolBtn: { padding: "10px", borderRadius: "10px", border: "1px solid rgba(148,163,184,.3)", background: "#1e293b", color: "#e5e7eb", cursor: "pointer", fontWeight: "bold" },
  toolActive: { padding: "10px", borderRadius: "10px", border: "2px solid #22d3ee", background: "#164e63", color: "#cffafe", cursor: "pointer", fontWeight: "bold" },
  angleRow: { display: "grid", gridTemplateColumns: "1fr 120px", gap: "8px" },
  useAngleBtn: { border: "none", borderRadius: "10px", background: "#0891b2", color: "white", cursor: "pointer", fontWeight: "bold" },
  checkboxRow: { display: "flex", alignItems: "center", gap: "8px", marginTop: "14px", fontWeight: "bold" },
  note: { color: "#94a3b8", fontSize: "13px", lineHeight: 1.45 },
  help: { color: "#cbd5e1", lineHeight: 1.45 },
  saveBtn: { width: "100%", background: "#2563eb", color: "white", border: "none", padding: "12px", borderRadius: "10px", cursor: "pointer", marginTop: "10px", fontWeight: "bold" },
  status: { color: "#67e8f9", fontWeight: "bold" },
  scoreBox: { display: "grid", gap: "5px", background: "rgba(37,99,235,.18)", color: "#bfdbfe", borderRadius: "12px", padding: "12px", marginTop: "12px", fontSize: "13px" },
  grid: { display: "grid", gridTemplateColumns: "repeat(8, 62px)", gridTemplateRows: "repeat(6, 62px)", gap: "6px", margin: "20px auto 0", width: "fit-content" },
  cell: { width: "62px", height: "62px", borderRadius: "10px", border: "1px solid #475569", background: "#1e293b", color: "white", cursor: "pointer", fontWeight: "bold", fontSize: "16px" },
  playerCell: { background: "#164e63", borderColor: "#22d3ee" },
  enemyCell: { background: "#7f1d1d", borderColor: "#ef4444" },
  infoGrid: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "10px", marginTop: "18px", background: "rgba(2,6,23,.55)", padding: "13px", borderRadius: "13px" },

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
