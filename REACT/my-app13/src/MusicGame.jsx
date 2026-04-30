import { useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

export default function MusicGame() {
  const [level, setLevel] = useState(1);
  const [program, setProgram] = useState([]);
  const [functionBlocks, setFunctionBlocks] = useState([]);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [activeNote, setActiveNote] = useState(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [repeatNote, setRepeatNote] = useState("C");
  const [repeatTimes, setRepeatTimes] = useState(2);
  const [repeatTarget, setRepeatTarget] = useState("C");

  const taskId = new URLSearchParams(window.location.search).get("taskId");

  const targets = {
    1: ["C", "C", "G", "G", "A", "A", "G"],
    2: ["C", "C", "G", "G", "A", "A", "G"],
    3: ["C", "C", "G", "G", "C", "C", "G", "G"],
  };

  const target = targets[level];

  const notes = ["C", "G", "A"];

  const changeLevel = (newLevel) => {
    if (running) return;
    setLevel(newLevel);
    setProgram([]);
    setFunctionBlocks([]);
    setMessage("");
    setActiveNote(null);
    setActiveIndex(-1);
  };

  const addNote = (note) => {
    if (running) return;
    setProgram([...program, { type: "note", note }]);
    setMessage("");
  };

  const addNoteToFunction = (note) => {
    if (running) return;
    setFunctionBlocks([...functionBlocks, note]);
    setMessage("");
  };

  const addRepeat = () => {
    if (running) return;

    let command;

    if (repeatTarget === "function") {
      if (functionBlocks.length === 0) {
        setMessage("⚠️ Create a function first.");
        return;
      }

      command = {
        type: "function",
        notes: [...functionBlocks],
      };
    } else {
      command = {
        type: "note",
        note: repeatNote,
      };
    }

    setProgram([
      ...program,
      {
        type: "repeat",
        times: Number(repeatTimes),
        command,
      },
    ]);

    setMessage("");
  };

  const callFunction = () => {
    if (running) return;

    if (functionBlocks.length === 0) {
      setMessage("⚠️ Create a function first.");
      return;
    }

    setProgram([
      ...program,
      {
        type: "function",
        notes: [...functionBlocks],
      },
    ]);

    setMessage("");
  };

  const clearProgram = () => {
    if (running) return;
    setProgram([]);
    setMessage("");
    setActiveNote(null);
    setActiveIndex(-1);
  };

  const clearFunction = () => {
    if (running) return;
    setFunctionBlocks([]);
    setMessage("");
  };

  const playSound = async (note) => {
    const audio = new Audio(`/sounds/piano-${note.toLowerCase()}.mp3`);
    audio.currentTime = 0;
    await audio.play();
  };

  const expandProgram = () => {
    const expanded = [];

    const expandItem = (item) => {
      if (item.type === "note") {
        expanded.push(item.note);
      }

      if (item.type === "function") {
        item.notes.forEach((n) => expanded.push(n));
      }

      if (item.type === "repeat") {
        for (let i = 0; i < item.times; i++) {
          expandItem(item.command);
        }
      }
    };

    program.forEach(expandItem);
    return expanded;
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Add blocks first!");
      return;
    }

    const expanded = expandProgram();

    setRunning(true);
    setMessage("▶️ Playing melody...");

    for (let i = 0; i < expanded.length; i++) {
      setActiveNote(expanded[i]);
      setActiveIndex(i);

      await playSound(expanded[i]);
      await wait(600);

      setActiveNote(null);
      await wait(120);
    }

    const correct = JSON.stringify(expanded) === JSON.stringify(target);

    if (correct) {
      const score = calculateScore();
      setMessage(`🎉 Correct melody! Score: ${score}`);
      await saveProgress("completed", score, expanded.length);
    } else {
      setMessage("❌ Wrong melody. Try again!");
      await saveProgress("failed", 0, expanded.length);
    }

    setActiveNote(null);
    setActiveIndex(-1);
    setRunning(false);
  };

  const calculateScore = () => {
    const optimalBlocks = {
      1: 7,
      2: 4,
      3: 2,
    };

    const penalty = Math.max(program.length - optimalBlocks[level], 0) * 10;
    return Math.max(100 - penalty, 10);
  };

  const saveProgress = async (status, score, expandedCommandsUsed) => {
    const user = auth.currentUser;
    if (!user || !taskId) return;

    const userSnap = await getDoc(doc(db, "users", user.uid));
    const taskSnap = await getDoc(doc(db, "tasks", taskId));

    await addDoc(collection(db, "progress"), {
      studentId: user.uid,
      studentName: userSnap.exists() ? userSnap.data().name : "",
      taskId,
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Music Game",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: "music",
      level,
      status,
      score,
      commandsUsed: program.length,
      expandedCommandsUsed,
      completedAt: Date.now(),
    });
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const renderProgramBlock = (block, index) => {
    if (block.type === "note") {
      return (
        <span key={index} style={styles.programNote}>
          🎹 {block.note}
        </span>
      );
    }

    if (block.type === "function") {
      return (
        <span key={index} style={styles.functionCall}>
          🧩 Call Function ({block.notes.join(" ")})
        </span>
      );
    }

    if (block.type === "repeat") {
      if (block.command.type === "function") {
        return (
          <span key={index} style={styles.repeatNote}>
            🔁 Repeat {block.times}x → Function
          </span>
        );
      }

      return (
        <span key={index} style={styles.repeatNote}>
          🔁 Repeat {block.times}x → {block.command.note}
        </span>
      );
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1 style={styles.title}>Music Builder 🎵</h1>
        <p style={styles.subtitle}>
          Build melodies using sequences, loops and functions.
        </p>

        <div style={styles.levelButtons}>
          <button
            style={level === 1 ? styles.activeLevelBtn : styles.levelBtn}
            onClick={() => changeLevel(1)}
          >
            Level 1: Sequence
          </button>

          <button
            style={level === 2 ? styles.activeLevelBtn : styles.levelBtn}
            onClick={() => changeLevel(2)}
          >
            Level 2: Repeat
          </button>

          <button
            style={level === 3 ? styles.activeLevelBtn : styles.levelBtn}
            onClick={() => changeLevel(3)}
          >
            Level 3: Functions
          </button>
        </div>
      </div>

      <div style={styles.layout}>
        <div style={styles.mainCard}>
          <h2>Target Melody</h2>

          <div style={styles.sheet}>
            {target.map((note, i) => (
              <div
                key={i}
                style={{
                  ...styles.noteBubble,
                  ...(activeIndex === i ? styles.activeBubble : {}),
                }}
              >
                <span style={styles.noteIcon}>♪</span>
                <strong>{note}</strong>
              </div>
            ))}
          </div>

          <div style={styles.piano}>
            {["C", "D", "E", "F", "G", "A", "B"].map((note) => (
              <div
                key={note}
                style={{
                  ...styles.whiteKey,
                  ...(activeNote === note ? styles.activeKey : {}),
                  ...(!notes.includes(note) ? styles.disabledKey : {}),
                }}
              >
                <span>{note}</span>
              </div>
            ))}
          </div>

          <p style={styles.message}>{message}</p>
        </div>

        <div style={styles.panel}>
          <h2>Note Blocks</h2>

          <div style={styles.blocks}>
            {notes.map((note) => (
              <button
                key={note}
                style={{
                  ...styles.blockBtn,
                  ...(activeNote === note ? styles.activeBlockBtn : {}),
                }}
                onClick={() => addNote(note)}
              >
                🎹 Play {note}
              </button>
            ))}
          </div>

          {level >= 2 && (
            <div style={styles.repeatBox}>
              <h3>Repeat Block</h3>

              {level === 3 && (
                <select
                  style={styles.input}
                  value={repeatTarget}
                  onChange={(e) => setRepeatTarget(e.target.value)}
                >
                  <option value="C">Repeat Note C</option>
                  <option value="G">Repeat Note G</option>
                  <option value="A">Repeat Note A</option>
                  <option value="function">Repeat Function</option>
                </select>
              )}

              {level === 2 && (
                <select
                  style={styles.input}
                  value={repeatNote}
                  onChange={(e) => setRepeatNote(e.target.value)}
                >
                  {notes.map((note) => (
                    <option key={note} value={note}>
                      🎹 {note}
                    </option>
                  ))}
                </select>
              )}

              {level === 3 && repeatTarget !== "function" && (
                <select
                  style={styles.input}
                  value={repeatNote}
                  onChange={(e) => setRepeatNote(e.target.value)}
                >
                  {notes.map((note) => (
                    <option key={note} value={note}>
                      🎹 {note}
                    </option>
                  ))}
                </select>
              )}

              <input
                style={styles.input}
                type="number"
                min="1"
                value={repeatTimes}
                onChange={(e) => setRepeatTimes(e.target.value)}
              />

              <button style={styles.repeatBtn} onClick={addRepeat}>
                🔁 Add Repeat
              </button>
            </div>
          )}

          {level === 3 && (
            <div style={styles.functionBox}>
              <h3>Function Builder</h3>
              <p style={styles.hint}>
                Create a reusable melody function, then call it or repeat it.
              </p>

              <div style={styles.blocks}>
                {notes.map((note) => (
                  <button
                    key={note}
                    style={styles.functionBtn}
                    onClick={() => addNoteToFunction(note)}
                  >
                    Add {note} to Function
                  </button>
                ))}
              </div>

              <div style={styles.functionPreview}>
                {functionBlocks.length === 0
                  ? "Function is empty"
                  : functionBlocks.map((n, i) => (
                      <span key={i} style={styles.programNote}>
                        {n}
                      </span>
                    ))}
              </div>

              <div style={styles.actions}>
                <button style={styles.runBtn} onClick={callFunction}>
                  🧩 Call Function
                </button>

                <button style={styles.clearBtn} onClick={clearFunction}>
                  Clear Function
                </button>
              </div>
            </div>
          )}

          <h2>My Program</h2>

          <div style={styles.programBox}>
            {program.length === 0 ? (
              <p style={styles.emptyText}>No blocks yet</p>
            ) : (
              program.map((block, i) => renderProgramBlock(block, i))
            )}
          </div>

          <div style={styles.actions}>
            <button style={styles.runBtn} onClick={runProgram}>
              ▶ Run
            </button>

            <button style={styles.clearBtn} onClick={clearProgram}>
              🗑 Clear
            </button>
          </div>

          <a style={styles.backLink} href="/student-tasks">
            Back to Activities
          </a>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "linear-gradient(135deg, #eef2ff, #fdf2f8)",
    color: "#1f2937",
    padding: "30px",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    textAlign: "center",
    marginBottom: "25px",
  },
  title: {
    fontSize: "42px",
    marginBottom: "8px",
  },
  subtitle: {
    color: "#4b5563",
    fontSize: "17px",
  },
  levelButtons: {
    display: "flex",
    justifyContent: "center",
    gap: "10px",
    flexWrap: "wrap",
    marginTop: "18px",
  },
  levelBtn: {
    background: "#e5e7eb",
    color: "#1f2937",
    border: "none",
    padding: "10px 16px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  activeLevelBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "1fr 400px",
    gap: "30px",
    alignItems: "flex-start",
  },
  mainCard: {
    background: "white",
    padding: "28px",
    borderRadius: "24px",
    boxShadow: "0 15px 35px rgba(0,0,0,0.12)",
    textAlign: "center",
  },
  sheet: {
    display: "flex",
    justifyContent: "center",
    gap: "12px",
    flexWrap: "wrap",
    background: "#f8fafc",
    padding: "22px",
    borderRadius: "18px",
    border: "2px dashed #c7d2fe",
    marginBottom: "30px",
  },
  noteBubble: {
    width: "64px",
    height: "64px",
    borderRadius: "50%",
    background: "#dbeafe",
    color: "#1e40af",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "18px",
    transition: "all 0.25s ease",
  },
  activeBubble: {
    background: "#facc15",
    color: "#111827",
    transform: "scale(1.18)",
    boxShadow: "0 0 22px rgba(250,204,21,0.8)",
  },
  noteIcon: {
    fontSize: "20px",
  },
  piano: {
    display: "flex",
    justifyContent: "center",
    gap: "4px",
    marginTop: "20px",
    marginBottom: "20px",
  },
  whiteKey: {
    width: "70px",
    height: "220px",
    background: "white",
    border: "2px solid #111827",
    borderRadius: "0 0 12px 12px",
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "center",
    paddingBottom: "14px",
    fontWeight: "bold",
    fontSize: "20px",
    transition: "all 0.18s ease",
    boxShadow: "0 6px 0 #d1d5db",
  },
  activeKey: {
    background: "#93c5fd",
    transform: "translateY(6px)",
    boxShadow: "0 0 25px rgba(37,99,235,0.7)",
  },
  disabledKey: {
    opacity: 0.35,
  },
  panel: {
    background: "white",
    padding: "25px",
    borderRadius: "24px",
    boxShadow: "0 15px 35px rgba(0,0,0,0.12)",
  },
  blocks: {
    display: "grid",
    gap: "10px",
    marginBottom: "18px",
  },
  blockBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  activeBlockBtn: {
    background: "#facc15",
    color: "#111827",
    transform: "scale(1.04)",
  },
  repeatBox: {
    background: "#fff7ed",
    border: "1px solid #fed7aa",
    padding: "15px",
    borderRadius: "16px",
    marginBottom: "22px",
  },
  functionBox: {
    background: "#eef2ff",
    border: "1px solid #c7d2fe",
    padding: "15px",
    borderRadius: "16px",
    marginBottom: "22px",
  },
  functionBtn: {
    background: "#7c3aed",
    color: "white",
    border: "none",
    padding: "11px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  functionPreview: {
    background: "white",
    border: "1px solid #c7d2fe",
    minHeight: "55px",
    borderRadius: "12px",
    padding: "10px",
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    marginBottom: "12px",
  },
  hint: {
    color: "#4b5563",
    fontSize: "14px",
  },
  input: {
    width: "100%",
    padding: "10px",
    marginBottom: "10px",
    borderRadius: "10px",
    border: "1px solid #fdba74",
  },
  repeatBtn: {
    width: "100%",
    background: "#f97316",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  programBox: {
    minHeight: "140px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: "16px",
    padding: "15px",
    marginBottom: "20px",
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
  },
  emptyText: {
    color: "#6b7280",
  },
  programNote: {
    background: "#dbeafe",
    color: "#1e40af",
    padding: "10px 12px",
    borderRadius: "999px",
    fontWeight: "bold",
  },
  repeatNote: {
    background: "#ffedd5",
    color: "#9a3412",
    padding: "10px 12px",
    borderRadius: "999px",
    fontWeight: "bold",
  },
  functionCall: {
    background: "#ede9fe",
    color: "#5b21b6",
    padding: "10px 12px",
    borderRadius: "999px",
    fontWeight: "bold",
  },
  actions: {
    display: "flex",
    gap: "10px",
    marginBottom: "18px",
  },
  runBtn: {
    flex: 1,
    background: "#16a34a",
    color: "white",
    border: "none",
    padding: "13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  clearBtn: {
    flex: 1,
    background: "#dc2626",
    color: "white",
    border: "none",
    padding: "13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  message: {
    fontSize: "20px",
    fontWeight: "bold",
    minHeight: "28px",
    marginTop: "20px",
  },
  backLink: {
    color: "#2563eb",
    fontWeight: "bold",
  },
};