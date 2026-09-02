import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const BLOCK_CATALOG = [
  { key: "note", label: "Play Note", icon: "🎵", defaultUnlock: 1 },
  { key: "repeat", label: "Repeat", icon: "🔁", defaultUnlock: 2 },
  { key: "function", label: "Function / Call Function", icon: "🧩", defaultUnlock: 3 },
  { key: "rest", label: "Rest", icon: "⏸️", defaultUnlock: 4 },
  { key: "violinTrack", label: "Violin Track", icon: "🎻", defaultUnlock: 6 }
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
const NOTES = ["C", "D", "E", "F", "G", "A", "B", "REST"];
const DEFAULT_OPTIMAL = { 1: 3, 2: 2, 3: 9, 4: 13, 5: 11, 6: 8, 7: 10, 8: 6, 9: 12, 10: 15 };

const createLevels = () => {
  const levels = {};
  LEVELS.forEach((level) => {
    levels[level] = {
      piano: [],
      violin: [],
      optimalBlocks: DEFAULT_OPTIMAL[level] || 8,
    };
  });
  return levels;
};

const scorePreview = (optimal) =>
  [0, 1, 2, 3].map((extra) => ({
    blocks: Number(optimal || 1) + extra,
    score: Math.max(100 - extra * 5, 50),
  }));

export default function MusicBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Music Game");
  const [currentLevel, setCurrentLevel] = useState(1);
  const [levels, setLevels] = useState(createLevels);
  const [selectedTrack, setSelectedTrack] = useState("piano");
  const [selectedNote, setSelectedNote] = useState("C");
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

  const addNote = () => {
    updateCurrent((data) => ({
      ...data,
      [selectedTrack]: [...data[selectedTrack], selectedNote],
    }));
  };

  const removeNote = (track, indexToRemove) => {
    updateCurrent((data) => ({
      ...data,
      [track]: data[track].filter((_, index) => index !== indexToRemove),
    }));
  };

  const clearTrack = (track) => {
    updateCurrent((data) => ({ ...data, [track]: [] }));
  };

  const clearLevel = () => {
    updateCurrent((data) => ({ ...data, piano: [], violin: [] }));
  };

  const validateLevels = () => {
    for (const level of LEVELS) {
      const data = levels[level];
      if (!data.piano.length && !data.violin.length) {
        return `⚠ Level ${level} needs at least one note on piano or violin.`;
      }
      const allowed = allowedBlocksForLevel(blockUnlocks, level);
      if (data.violin.length > 0 && !allowed.includes("violinTrack")) {
        return `⚠ Level ${level} contains a violin target, but Violin Track is not unlocked yet.`;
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

    const musicLevels = {};
    const optimalBlocks = {};

    LEVELS.forEach((level) => {
      const data = levels[level];

      // New format: both tracks.
      // Legacy fields are kept so older MusicGame versions can still load one-track custom levels.
      const legacyInstrument = data.piano.length ? "piano" : "violin";
      const legacyNotes = legacyInstrument === "piano" ? data.piano : data.violin;

      const allowedBlocks = allowedBlocksForLevel(blockUnlocks, level);
      musicLevels[level] = {
        piano: data.piano,
        violin: data.violin,
        instrument: legacyInstrument,
        notes: legacyNotes,
        allowedBlocks: allowedBlocks.filter((key) => key !== "violinTrack"),
        violinUnlocked: allowedBlocks.includes("violinTrack"),
      };

      optimalBlocks[level] = Number(data.optimalBlocks);
    });

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "music",
      teacherId,
      musicLevels,
      optimalBlocks,
      blockUnlocks,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Music Game saved!");
  };

  const preview = useMemo(
    () => scorePreview(currentData.optimalBlocks),
    [currentData.optimalBlocks]
  );

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <span style={styles.badge}>🎵 Music Builder</span>
        <h1 style={styles.h1}>Create Custom Music Game</h1>
        <p style={styles.subtitle}>
          Build independent piano and violin targets, including rests, for all 10 levels.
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

          <label style={styles.label}>Track</label>
          <div style={styles.trackButtons}>
            <button
              type="button"
              style={selectedTrack === "piano" ? styles.trackActive : styles.trackBtn}
              onClick={() => setSelectedTrack("piano")}
            >
              🎹 Piano
            </button>
            <button
              type="button"
              style={selectedTrack === "violin" ? styles.trackActive : styles.trackBtn}
              onClick={() => setSelectedTrack("violin")}
            >
              🎻 Violin
            </button>
          </div>

          <label style={styles.label}>Add Note / Rest</label>
          <div style={styles.noteRow}>
            <select style={styles.inputNoMargin} value={selectedNote} onChange={(e) => setSelectedNote(e.target.value)}>
              {NOTES.map((note) => <option key={note} value={note}>{note}</option>)}
            </select>
            <button style={styles.addBtn} onClick={addNote}>Add</button>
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
            Function scoring counts the Function definition, the notes inside it, and every Call Function.
            Repeat counts itself plus its nested source blocks.
          </p>

          <button style={styles.resetBtn} onClick={clearLevel}>Clear Current Level</button>
          <button style={styles.saveBtn} onClick={saveGame}>Save Custom Music Game</button>
          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>Level {currentLevel} Melody Preview</h2>
          <p style={styles.help}>
            Click a note chip to remove it. If violin is empty, the custom level is piano-only.
          </p>

          <TrackPreview
            title="🎹 Piano"
            notes={currentData.piano}
            onRemove={(index) => removeNote("piano", index)}
            onClear={() => clearTrack("piano")}
          />

          <TrackPreview
            title="🎻 Violin"
            notes={currentData.violin}
            onRemove={(index) => removeNote("violin", index)}
            onClear={() => clearTrack("violin")}
          />
        </div>
      </div>
    </div>
  );
}

function TrackPreview({ title, notes, onRemove, onClear }) {
  return (
    <div style={styles.trackCard}>
      <div style={styles.trackHeader}>
        <strong>{title}</strong>
        <button style={styles.smallClear} onClick={onClear}>Clear</button>
      </div>
      {notes.length === 0 ? (
        <div style={styles.emptyBox}>No target notes on this track.</div>
      ) : (
        <div style={styles.notesWrap}>
          {notes.map((note, index) => (
            <button
              key={`${note}-${index}`}
              style={note === "REST" ? styles.restChip : styles.noteChip}
              onClick={() => onRemove(index)}
              title="Click to remove"
            >
              {note === "REST" ? "⏸" : "🎵"} {note}
            </button>
          ))}
        </div>
      )}
      <p style={styles.melodyLine}>{notes.join(" - ") || "-"}</p>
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
  badge: { display: "inline-block", padding: "7px 12px", borderRadius: "999px", background: "#ede9fe", color: "#6d28d9", fontWeight: "bold" },
  h1: { margin: "10px 0 5px" },
  subtitle: { color: "#6b7280", margin: 0 },
  layout: { display: "grid", gridTemplateColumns: "370px 1fr", gap: "24px", alignItems: "flex-start" },
  card: { background: "white", padding: "24px", borderRadius: "18px", boxShadow: "0 8px 22px rgba(0,0,0,.08)", overflowX: "auto" },
  backBtn: { background: "#111827", color: "white", border: "none", padding: "10px 16px", borderRadius: "10px", cursor: "pointer", marginBottom: "20px" },
  label: { display: "block", margin: "13px 0 6px", fontWeight: "bold" },
  input: { width: "100%", boxSizing: "border-box", padding: "11px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" },
  inputNoMargin: { width: "100%", boxSizing: "border-box", padding: "11px", borderRadius: "10px", border: "1px solid #cbd5e1", background: "white" },
  trackButtons: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" },
  trackBtn: { padding: "10px", borderRadius: "10px", border: "1px solid #d1d5db", background: "#f9fafb", cursor: "pointer", fontWeight: "bold" },
  trackActive: { padding: "10px", borderRadius: "10px", border: "2px solid #7c3aed", background: "#ede9fe", color: "#5b21b6", cursor: "pointer", fontWeight: "bold" },
  noteRow: { display: "grid", gridTemplateColumns: "1fr 90px", gap: "8px" },
  addBtn: { border: "none", borderRadius: "10px", background: "#16a34a", color: "white", cursor: "pointer", fontWeight: "bold" },
  resetBtn: { width: "100%", background: "#6b7280", color: "white", border: "none", padding: "11px", borderRadius: "10px", cursor: "pointer", marginTop: "10px", fontWeight: "bold" },
  saveBtn: { width: "100%", background: "#2563eb", color: "white", border: "none", padding: "12px", borderRadius: "10px", cursor: "pointer", marginTop: "10px", fontWeight: "bold" },
  note: { color: "#6b7280", fontSize: "13px", lineHeight: 1.45 },
  help: { color: "#6b7280", lineHeight: 1.45 },
  status: { color: "#2563eb", fontWeight: "bold" },
  scoreBox: { display: "grid", gap: "5px", background: "#eff6ff", color: "#1e3a8a", borderRadius: "12px", padding: "12px", marginTop: "12px", fontSize: "13px" },
  trackCard: { background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: "15px", padding: "15px", marginTop: "14px" },
  trackHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" },
  smallClear: { border: "none", background: "#fee2e2", color: "#991b1b", borderRadius: "8px", padding: "7px 10px", cursor: "pointer", fontWeight: "bold" },
  notesWrap: { display: "flex", gap: "8px", flexWrap: "wrap" },
  noteChip: { background: "#dbeafe", color: "#1d4ed8", border: "1px solid #93c5fd", padding: "10px 12px", borderRadius: "999px", cursor: "pointer", fontWeight: "bold" },
  restChip: { background: "#f3f4f6", color: "#374151", border: "1px solid #d1d5db", padding: "10px 12px", borderRadius: "999px", cursor: "pointer", fontWeight: "bold" },
  emptyBox: { color: "#6b7280", padding: "10px", background: "white", borderRadius: "10px" },
  melodyLine: { color: "#6b7280", wordBreak: "break-word", marginBottom: 0 },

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
