import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

export default function MinerGame() {
  const [level, setLevel] = useState(1);
  const [miner, setMiner] = useState({ x: 0, y: 0 });
  const [program, setProgram] = useState([]);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [repeatCommand, setRepeatCommand] = useState("Move Right");
  const [repeatTimes, setRepeatTimes] = useState(2);
  const [collected, setCollected] = useState(0);
  const [customLevel, setCustomLevel] = useState(null);

  const taskId = new URLSearchParams(window.location.search).get("taskId");



  useEffect(() => {
  const loadCustomGame = async () => {
    if (!taskId) return;

    const taskSnap = await getDoc(doc(db, "tasks", taskId));

    if (!taskSnap.exists()) return;

    const taskData = taskSnap.data();

    if (taskData.activityType !== "custom-miner" || !taskData.customGameId) {
      return;
    }

    const gameSnap = await getDoc(doc(db, "customGames", taskData.customGameId));

    if (!gameSnap.exists()) return;

    const game = gameSnap.data();

    const map = [];

    for (let y = 0; y < game.gridSize; y++) {
      const row = [];

      for (let x = 0; x < game.gridSize; x++) {
        const key = `${x}-${y}`;
        row.push(game.walls.includes(key) ? 1 : 0);
      }

      map.push(row);
    }

    setCustomLevel({
      map,
      start: game.start,
      diamonds: game.diamonds,
      target: game.target,
      optimalBlocks: game.optimalBlocks || 12,
      title: game.title,
    });

    setMiner(game.start);
    setCollected(0);
    setProgram([]);
    setMessage("");
  };

  loadCustomGame();
  }, [taskId]);

  const levels = {
    1: {
      map: [
        [0, 0, 0, 0, 0],
        [0, 1, 1, 0, 0],
        [0, 0, 0, 0, 2],
        [0, 1, 0, 0, 0],
        [0, 0, 0, 1, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {
        "2-0": 1,
        "4-2": 2,
      },
      target: 3,
      optimalBlocks: 7,
    },

    2: {
      map: [
        [0, 0, 0, 1, 0],
        [1, 1, 0, 1, 0],
        [0, 0, 0, 0, 0],
        [0, 1, 1, 1, 0],
        [0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 2 },
      diamonds: {
        "2-0": 2,
        "4-2": 3,
        "0-4": 1,
      },
      target: 6,
      optimalBlocks: 10,
    },

    3: {
      map: [
        [0, 0, 0, 0, 0],
        [0, 1, 1, 1, 0],
        [0, 0, 0, 0, 0],
        [1, 1, 0, 1, 1],
        [0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {
        "4-0": 4,
        "2-2": 2,
        "4-4": 4,
      },
      target: 10,
      optimalBlocks: 13,
    },
  };

  const currentLevel = customLevel || levels[level];

  const commands = [
    { label: "Move Up", dx: 0, dy: -1, symbol: "⬆️", type: "move" },
    { label: "Move Down", dx: 0, dy: 1, symbol: "⬇️", type: "move" },
    { label: "Move Left", dx: -1, dy: 0, symbol: "⬅️", type: "move" },
    { label: "Move Right", dx: 1, dy: 0, symbol: "➡️", type: "move" },
    { label: "Pick Up", symbol: "⛏️", type: "pickup" },
  ];

  const changeLevel = (newLevel) => {
    if (running) return;
    setLevel(newLevel);
    setMiner(levels[newLevel].start);
    setProgram([]);
    setCollected(0);
    setMessage("");
    setRepeatCommand("Move Right");
    setRepeatTimes(2);
  };

  const addCommand = (cmd) => {
    if (running) return;
    setProgram([...program, cmd]);
    setMessage("");
  };

  const addRepeatCommand = () => {
    if (running) return;

    const selected = commands.find((cmd) => cmd.label === repeatCommand);

    if (!selected || repeatTimes < 1) {
      setMessage("⚠️ Choose command and repeat times.");
      return;
    }

    setProgram([
      ...program,
      {
        type: "repeat",
        times: Number(repeatTimes),
        command: selected,
        symbol: "🔁",
        label: `Repeat ${repeatTimes} times`,
      },
    ]);

    setMessage("");
  };

  const clearProgram = () => {
    if (running) return;
    setProgram([]);
    setMiner(currentLevel.start);
    setCollected(0);
    setMessage("");
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Add some blocks first!");
      return;
    }

    setRunning(true);
    setMessage("▶️ Running miner program...");

    let current = { ...currentLevel.start };
    let currentDiamonds = { ...currentLevel.diamonds };
    let currentCollected = 0;

    setMiner(current);
    setCollected(0);

    const expandedProgram = [];

    program.forEach((item) => {
      if (item.type === "repeat") {
        for (let i = 0; i < item.times; i++) {
          expandedProgram.push(item.command);
        }
      } else {
        expandedProgram.push(item);
      }
    });

    for (let i = 0; i < expandedProgram.length; i++) {
      const cmd = expandedProgram[i];

      await wait(450);

      if (cmd.type === "move") {
        const next = {
          x: current.x + cmd.dx,
          y: current.y + cmd.dy,
        };

        if (isBlocked(next)) {
          setMessage("❌ Miner hit a wall or went outside!");
          await saveProgress("failed", 0, expandedProgram.length);
          setRunning(false);
          return;
        }

        current = next;
        setMiner(current);
      }

      if (cmd.type === "pickup") {
        const key = `${current.x}-${current.y}`;

        if (!currentDiamonds[key] || currentDiamonds[key] <= 0) {
          setMessage("⚠️ No diamonds here to pick up!");
          await saveProgress("failed", 0, expandedProgram.length);
          setRunning(false);
          return;
        }

        currentDiamonds[key] -= 1;
        currentCollected += 1;
        setCollected(currentCollected);
      }

      if (currentCollected === currentLevel.target) {
        const score = calculateScore();
        setMessage(`💎 Level ${level} completed! Score: ${score}`);
        await saveProgress("completed", score, expandedProgram.length);
        setRunning(false);
        return;
      }
    }

    setMessage(
      `⚠️ Program finished. Collected ${currentCollected}/${currentLevel.target} diamonds.`
    );
    await saveProgress("failed", 0, expandedProgram.length);
    setRunning(false);
  };

  const isBlocked = (pos) => {
    if (
      pos.y < 0 ||
      pos.y >= currentLevel.map.length ||
      pos.x < 0 ||
      pos.x >= currentLevel.map[0].length
    ) {
      return true;
    }

    return currentLevel.map[pos.y][pos.x] === 1;
  };

  const calculateScore = () => {
    const penalty = Math.max(program.length - currentLevel.optimalBlocks, 0) * 10;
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
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Miner Game",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: "miner",
      level,
      status,
      score,
      commandsUsed: program.length,
      expandedCommandsUsed,
      diamondsCollected: collected,
      targetDiamonds: currentLevel.target,
      completedAt: Date.now(),
    });
  };

  const getRemainingDiamondsAt = (x, y) => {
    const key = `${x}-${y}`;
    return currentLevel.diamonds[key] || 0;
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1>{customLevel ? customLevel.title : "Miner Game"}</h1>
        <p>
          Use blocks to move the miner and collect all diamonds. Some cells have
          more than one diamond, so use Pick Up more than once.
        </p>


       {!customLevel && (
        <div style={styles.levelButtons}>
          {[1, 2, 3].map((l) => (
            <button
              key={l}
              style={level === l ? styles.activeLevelBtn : styles.levelBtn}
              onClick={() => changeLevel(l)}
            >
              Level {l}
            </button>
          ))}
        </div>
       )}
      </div>

      <div style={styles.layout}>
        <div style={styles.boardCard}>
          <h2>
            Diamonds: {collected} / {currentLevel.target}
          </h2>

          <div style={styles.grid}>
            {currentLevel.map.map((row, y) =>
              row.map((cell, x) => {
                const diamonds = getRemainingDiamondsAt(x, y);

                return (
                  <div
                    key={`${x}-${y}`}
                    style={{
                      ...styles.cell,
                      ...(cell === 1 ? styles.wall : {}),
                    }}
                  >
                    {diamonds > 0 && (
                      <span style={styles.diamond}>💎x{diamonds}</span>
                    )}

                    {miner.x === x && miner.y === y && (
                      <span style={styles.miner}>⛏️</span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <p style={styles.message}>{message}</p>
        </div>

        <div style={styles.panel}>
          <h2>Blocks</h2>

          <div style={styles.blockButtons}>
            {commands.map((cmd) => (
              <button
                key={cmd.label}
                style={styles.blockBtn}
                onClick={() => addCommand(cmd)}
              >
                {cmd.symbol} {cmd.label}
              </button>
            ))}
          </div>

          <div style={styles.repeatBox}>
            <h3>Repeat Block</h3>

            <select
              style={styles.input}
              value={repeatCommand}
              onChange={(e) => setRepeatCommand(e.target.value)}
            >
              {commands.map((cmd) => (
                <option key={cmd.label} value={cmd.label}>
                  {cmd.symbol} {cmd.label}
                </option>
              ))}
            </select>

            <input
              style={styles.input}
              type="number"
              min="1"
              value={repeatTimes}
              onChange={(e) => setRepeatTimes(e.target.value)}
            />

            <button style={styles.repeatBtn} onClick={addRepeatCommand}>
              🔁 Add Repeat Block
            </button>
          </div>

          <h2>My Program</h2>

          <div style={styles.programBox}>
            {program.length === 0 ? (
              <p>No blocks added yet.</p>
            ) : (
              program.map((cmd, index) => (
                <div key={index} style={styles.programStep}>
                  {index + 1}.{" "}
                  {cmd.type === "repeat"
                    ? `🔁 Repeat ${cmd.times} times → ${cmd.command.symbol} ${cmd.command.label}`
                    : `${cmd.symbol} ${cmd.label}`}
                </div>
              ))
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
    background: "#f3f6fb",
    color: "#1f2937",
    padding: "30px",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    textAlign: "center",
    marginBottom: "25px",
  },
  levelButtons: {
    display: "flex",
    justifyContent: "center",
    gap: "10px",
    marginTop: "15px",
  },
  levelBtn: {
    background: "#e5e7eb",
    color: "#1f2937",
    border: "none",
    padding: "10px 16px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  activeLevelBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "1fr 380px",
    gap: "30px",
    alignItems: "flex-start",
  },
  boardCard: {
    background: "white",
    padding: "25px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    textAlign: "center",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(5, 70px)",
    gridTemplateRows: "repeat(5, 70px)",
    gap: "5px",
    justifyContent: "center",
    marginTop: "20px",
  },
  cell: {
    width: "70px",
    height: "70px",
    background: "#e5e7eb",
    borderRadius: "10px",
    position: "relative",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    fontSize: "20px",
  },
  wall: {
    background: "#111827",
  },
  diamond: {
    position: "absolute",
    top: "6px",
    left: "6px",
    fontSize: "16px",
    fontWeight: "bold",
  },
  miner: {
    fontSize: "34px",
    zIndex: 2,
  },
  panel: {
    background: "white",
    padding: "25px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
  },
  blockButtons: {
    display: "grid",
    gap: "10px",
    marginBottom: "25px",
  },
  blockBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "10px",
    cursor: "pointer",
  },
  repeatBox: {
    background: "#fff7ed",
    border: "1px solid #fed7aa",
    padding: "15px",
    borderRadius: "12px",
    marginBottom: "25px",
  },
  input: {
    width: "100%",
    padding: "10px",
    marginBottom: "10px",
    borderRadius: "8px",
    border: "1px solid #fdba74",
  },
  repeatBtn: {
    width: "100%",
    background: "#f97316",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  programBox: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    minHeight: "160px",
    padding: "15px",
    borderRadius: "12px",
    marginBottom: "20px",
  },
  programStep: {
    background: "#dbeafe",
    color: "#1e40af",
    padding: "8px 10px",
    borderRadius: "8px",
    marginBottom: "8px",
    fontWeight: "bold",
  },
  actions: {
    display: "flex",
    gap: "10px",
    marginBottom: "20px",
  },
  runBtn: {
    flex: 1,
    background: "#16a34a",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "10px",
    cursor: "pointer",
  },
  clearBtn: {
    flex: 1,
    background: "#dc2626",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "10px",
    cursor: "pointer",
  },
  message: {
    fontSize: "18px",
    fontWeight: "bold",
    marginTop: "20px",
  },
  backLink: {
    color: "#2563eb",
    fontWeight: "bold",
  },
};