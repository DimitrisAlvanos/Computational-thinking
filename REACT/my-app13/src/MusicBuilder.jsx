import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

const NOTES = ["C", "D", "E", "F", "G", "A", "B", "REST"];
const INSTRUMENTS = ["piano", "violin"];

const createEmptyMusicLevels = () => {
  const levels = {};

  for (let level = 1; level <= 10; level++) {
    levels[level] = {
      notes: [],
      instrument: level >= 6 ? "violin" : "piano",
      optimalBlocks: 8,
    };
  }

  return levels;
};

export default function MusicBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Music Game");
  const [currentLevel, setCurrentLevel] = useState(1);
  const [levels, setLevels] = useState(createEmptyMusicLevels());
  const [selectedNote, setSelectedNote] = useState("C");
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

  const updateLevelField = (field, value) => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    newLevels[currentLevel][field] = value;
    setLevels(newLevels);
  };

  const addNote = () => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    newLevels[currentLevel].notes.push(selectedNote);
    setLevels(newLevels);
    setStatus("");
  };

  const removeNote = (indexToRemove) => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    newLevels[currentLevel].notes = newLevels[currentLevel].notes.filter(
      (_, index) => index !== indexToRemove
    );
    setLevels(newLevels);
  };

  const clearLevel = () => {
    const newLevels = JSON.parse(JSON.stringify(levels));
    newLevels[currentLevel].notes = [];
    setLevels(newLevels);
    setStatus("");
  };

  const validateLevels = () => {
    for (let level = 1; level <= 10; level++) {
      if (!levels[level].notes || levels[level].notes.length === 0) {
        return `⚠ Level ${level} must have at least one note.`;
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

    const musicLevels = {};
    const optimalBlocks = {};

    for (let level = 1; level <= 10; level++) {
      musicLevels[level] = {
        notes: levels[level].notes,
        instrument: levels[level].instrument,
      };

      optimalBlocks[level] = Number(levels[level].optimalBlocks || 8);
    }

    await addDoc(collection(db, "customGames"), {
      title: title.trim(),
      type: "music",
      teacherId,
      musicLevels,
      optimalBlocks,
      createdAt: Date.now(),
    });

    setStatus("✅ Custom Music Game saved!");
  };

  return (
    <div style={styles.page}>
      <h1>Music Game Builder</h1>
      <p>Create 10 custom Music levels by building the target melody.</p>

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

          <label style={styles.label}>Instrument</label>
          <select
            style={styles.input}
            value={currentData.instrument}
            onChange={(e) => updateLevelField("instrument", e.target.value)}
          >
            {INSTRUMENTS.map((instrument) => (
              <option key={instrument} value={instrument}>
                {instrument}
              </option>
            ))}
          </select>

          <label style={styles.label}>Add Note</label>
          <div style={styles.noteRow}>
            <select
              style={styles.noteSelect}
              value={selectedNote}
              onChange={(e) => setSelectedNote(e.target.value)}
            >
              {NOTES.map((note) => (
                <option key={note} value={note}>
                  {note}
                </option>
              ))}
            </select>

            <button style={styles.addBtn} onClick={addNote}>
              Add
            </button>
          </div>

          <label style={styles.label}>Optimal Blocks for Level {currentLevel}</label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={currentData.optimalBlocks}
            onChange={(e) => updateLevelField("optimalBlocks", Number(e.target.value))}
          />

          <button style={styles.resetBtn} onClick={clearLevel}>
            Clear Current Level
          </button>

          <button style={styles.saveBtn} onClick={saveGame}>
            Save Custom Music Game
          </button>

          {status && <p style={styles.status}>{status}</p>}
        </div>

        <div style={styles.card}>
          <h2>Level {currentLevel} Melody Preview</h2>
          <p style={styles.help}>Students must recreate this melody with blocks.</p>

          {currentData.notes.length === 0 ? (
            <div style={styles.emptyBox}>No notes yet.</div>
          ) : (
            <div style={styles.notesWrap}>
              {currentData.notes.map((note, index) => (
                <button
                  key={`${note}-${index}`}
                  style={note === "REST" ? styles.restChip : styles.noteChip}
                  onClick={() => removeNote(index)}
                  title="Click to remove"
                >
                  {note === "REST" ? "⏸" : "🎵"} {note}
                </button>
              ))}
            </div>
          )}

          <div style={styles.previewBox}>
            <strong>Instrument:</strong> {currentData.instrument}
            <br />
            <strong>Total Notes:</strong> {currentData.notes.length}
            <br />
            <strong>Melody:</strong> {currentData.notes.join(" - ") || "-"}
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
  noteRow: {
    display: "grid",
    gridTemplateColumns: "1fr 90px",
    gap: "10px",
    marginBottom: "14px",
  },
  noteSelect: {
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid #d1d5db",
  },
  addBtn: {
    background: "#16a34a",
    color: "white",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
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
  emptyBox: {
    background: "#f9fafb",
    padding: "25px",
    borderRadius: "12px",
    color: "#6b7280",
    textAlign: "center",
  },
  notesWrap: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
    marginTop: "15px",
  },
  noteChip: {
    background: "#dbeafe",
    color: "#1d4ed8",
    border: "1px solid #93c5fd",
    padding: "12px 15px",
    borderRadius: "999px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  restChip: {
    background: "#f3f4f6",
    color: "#374151",
    border: "1px solid #d1d5db",
    padding: "12px 15px",
    borderRadius: "999px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  previewBox: {
    marginTop: "25px",
    padding: "18px",
    background: "#f9fafb",
    borderRadius: "12px",
    lineHeight: "1.8",
  },
};
