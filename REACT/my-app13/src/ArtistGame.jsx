import { useRef, useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

export default function ArtistGame() {
  const canvasRef = useRef(null);

  const CANVAS_SIZE = 700;
  const STEP = 50;

  const [program, setProgram] = useState([]);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [repeatCommand, setRepeatCommand] = useState("moveForward");
  const [repeatTimes, setRepeatTimes] = useState(4);

  const taskId = new URLSearchParams(window.location.search).get("taskId");

  const commands = [
    { type: "moveForward", label: "Move Forward 50", symbol: "⬆️" },
    { type: "turnLeft", label: "Turn Left 90°", symbol: "↩️" },
    { type: "turnRight", label: "Turn Right 90°", symbol: "↪️" },
    { type: "penUp", label: "Pen Up", symbol: "✋" },
    { type: "penDown", label: "Pen Down", symbol: "✏️" },
    { type: "penRed", label: "Pen Red", symbol: "🔴" },
    { type: "penBlue", label: "Pen Blue", symbol: "🔵" },
    { type: "penGreen", label: "Pen Green", symbol: "🟢" },
  ];

  const addCommand = (cmd) => {
    if (running) return;
    setProgram([...program, cmd]);
    setMessage("");
  };

  const addRepeatCommand = () => {
    if (running) return;

    const selected = commands.find((c) => c.type === repeatCommand);

    if (!selected || repeatTimes < 1) {
      setMessage("⚠️ Choose a command and repeat times.");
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

  const clearCanvas = () => {
    if (running) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setProgram([]);
    setMessage("");
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Add some blocks first.");
      return;
    }

    setRunning(true);
    setMessage("▶️ Drawing...");

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let x = CANVAS_SIZE / 2;
    let y = CANVAS_SIZE / 2;
    let angle = 0;
    let currentColor = "#ff0000";
    let penIsDown = false;

    ctx.lineWidth = 4;
    ctx.lineCap = "round";

    drawCharacter(ctx, x, y, angle);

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

      await wait(350);

      if (cmd.type === "penRed") currentColor = "#ff0000";
      if (cmd.type === "penBlue") currentColor = "#2563eb";
      if (cmd.type === "penGreen") currentColor = "#16a34a";

      if (cmd.type === "penUp") penIsDown = false;
      if (cmd.type === "penDown") penIsDown = true;

      if (cmd.type === "turnLeft") {
        angle -= 90;
      }

      if (cmd.type === "turnRight") {
        angle += 90;
      }

      if (cmd.type === "moveForward") {
        const radians = (angle * Math.PI) / 180;
        const newX = x + Math.cos(radians) * STEP;
        const newY = y + Math.sin(radians) * STEP;

        if (
          newX < 0 ||
          newX > CANVAS_SIZE ||
          newY < 0 ||
          newY > CANVAS_SIZE
        ) {
          setMessage("❌ You cannot move outside the canvas!");
          await saveProgress("failed", 0, expandedProgram.length);
          setRunning(false);
          return;
        }

        if (penIsDown) {
          ctx.strokeStyle = currentColor;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(newX, newY);
          ctx.stroke();
        }

        x = newX;
        y = newY;
      }

      
    }
    drawCharacter(ctx, x, y, angle);
    const score = calculateScore();
    setMessage(`🎨 Drawing completed! Score: ${score}`);
    await saveProgress("completed", score, expandedProgram.length);

    setRunning(false);
  };

  const drawCharacter = (ctx, x, y, angle) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((angle * Math.PI) / 180);

    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-12, -10);
    ctx.lineTo(-12, 10);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  };

  const calculateScore = () => {
    const optimalBlocks = 6;
    const penalty = Math.max(program.length - optimalBlocks, 0) * 10;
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
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Artist Game",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: "artist",
      level: "Artist",
      status,
      score,
      commandsUsed: program.length,
      expandedCommandsUsed,
      completedAt: Date.now(),
    });
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1>Artist Game</h1>
        <p>
          Move first if you want, then use Pen Down to start drawing.
        </p>
      </div>

      <div style={styles.layout}>
        <div style={styles.canvasCard}>
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            style={styles.canvas}
          />

          <p style={styles.message}>{message}</p>
        </div>

        <div style={styles.panel}>
          <h2>Blocks</h2>

          <div style={styles.blockButtons}>
            {commands.map((cmd) => (
              <button
                key={cmd.type}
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
                <option key={cmd.type} value={cmd.type}>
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

            <button style={styles.clearBtn} onClick={clearCanvas}>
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
  layout: {
    display: "grid",
    gridTemplateColumns: "1fr 380px",
    gap: "30px",
    alignItems: "flex-start",
  },
  canvasCard: {
    background: "white",
    padding: "25px",
    borderRadius: "16px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
    textAlign: "center",
    overflowX: "auto",
  },
  canvas: {
    background: "#ffffff",
    border: "2px solid #d1d5db",
    borderRadius: "14px",
    maxWidth: "100%",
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