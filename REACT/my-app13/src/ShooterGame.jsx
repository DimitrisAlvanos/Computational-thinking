import { useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

export default function ShooterGame() {
  const [level, setLevel] = useState(1);
  const [program, setProgram] = useState([]);
  const [angleInput, setAngleInput] = useState(45);
  const [repeatTimes, setRepeatTimes] = useState(2);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [currentAngle, setCurrentAngle] = useState(45);
  const [enemyHp, setEnemyHp] = useState(3);
  const [bullet, setBullet] = useState(null);

  const taskId = new URLSearchParams(window.location.search).get("taskId");

  const levels = {
    1: {
      player: { x: 80, y: 320 },
      enemy: { x: 520, y: 220, hp: 2 },
      correctAngle: 13,
      tolerance: 8,
      optimalBlocks: 3,
    },
    2: {
      player: { x: 80, y: 350 },
      enemy: { x: 540, y: 120, hp: 3 },
      correctAngle: 27,
      tolerance: 7,
      optimalBlocks: 3,
    },
    3: {
      player: { x: 90, y: 380 },
      enemy: { x: 560, y: 80, hp: 4 },
      correctAngle: 35,
      tolerance: 6,
      optimalBlocks: 3,
    },
  };

  const currentLevel = levels[level];

  const changeLevel = (newLevel) => {
    if (running) return;
    setLevel(newLevel);
    setProgram([]);
    setEnemyHp(levels[newLevel].enemy.hp);
    setCurrentAngle(45);
    setAngleInput(45);
    setBullet(null);
    setMessage("");
  };

  const addSetAngle = () => {
    if (running) return;

    const angle = Number(angleInput);

    if (angle < 0 || angle > 360 || Number.isNaN(angle)) {
      setMessage("⚠️ Angle must be between 0 and 360.");
      return;
    }

    setProgram([
      ...program,
      {
        type: "angle",
        angle,
        label: `Set Angle ${angle}°`,
        symbol: "📐",
      },
    ]);

    setMessage("");
  };

  const addShoot = () => {
    if (running) return;

    setProgram([
      ...program,
      {
        type: "shoot",
        label: "Shoot",
        symbol: "💥",
      },
    ]);

    setMessage("");
  };

  const addRepeatShoot = () => {
    if (running) return;

    if (repeatTimes < 1) {
      setMessage("⚠️ Repeat times must be at least 1.");
      return;
    }

    setProgram([
      ...program,
      {
        type: "repeat",
        times: Number(repeatTimes),
        command: { type: "shoot", label: "Shoot", symbol: "💥" },
        label: `Repeat ${repeatTimes} times → Shoot`,
        symbol: "🔁",
      },
    ]);

    setMessage("");
  };

  const clearProgram = () => {
    if (running) return;
    setProgram([]);
    setEnemyHp(currentLevel.enemy.hp);
    setCurrentAngle(45);
    setBullet(null);
    setMessage("");
  };

  const expandProgram = () => {
    const expanded = [];

    program.forEach((block) => {
      if (block.type === "repeat") {
        for (let i = 0; i < block.times; i++) {
          expanded.push(block.command);
        }
      } else {
        expanded.push(block);
      }
    });

    return expanded;
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Add blocks first!");
      return;
    }

    setRunning(true);
    setMessage("▶️ Running shooter program...");

    let angle = currentAngle;
    let hp = currentLevel.enemy.hp;

    setEnemyHp(hp);

    const expanded = expandProgram();

    for (let i = 0; i < expanded.length; i++) {
      const block = expanded[i];

      await wait(400);

      if (block.type === "angle") {
        angle = block.angle;
        setCurrentAngle(angle);
      }

      if (block.type === "shoot") {
        const hit = await animateShot(angle);

        if (hit) {
          hp -= 1;
          setEnemyHp(hp);

          if (hp <= 0) {
            const score = calculateScore();
            setMessage(`🎯 Target defeated! Score: ${score}`);
            await saveProgress("completed", score, expanded.length);
            setRunning(false);
            return;
          }
        }
      }
    }

    setMessage(`⚠️ Program finished. Enemy HP left: ${hp}`);
    await saveProgress("failed", 0, expanded.length);
    setRunning(false);
  };

  const animateShot = async (angle) => {
    const start = currentLevel.player;
    const enemy = currentLevel.enemy;

    const radians = (-angle * Math.PI) / 180;
    const dx = Math.cos(radians);
    const dy = Math.sin(radians);

    let x = start.x;
    let y = start.y;

    for (let step = 0; step < 45; step++) {
      x += dx * 14;
      y += dy * 14;

      setBullet({ x, y });

      await wait(18);

      const distance = Math.sqrt(
        Math.pow(x - enemy.x, 2) + Math.pow(y - enemy.y, 2)
      );

      if (distance < 32) {
        setBullet(null);
        setMessage("✅ Hit!");
        await wait(250);
        return true;
      }

      if (x < 0 || x > 650 || y < 0 || y > 430) {
        setBullet(null);
        setMessage("❌ Miss!");
        await wait(250);
        return false;
      }
    }

    setBullet(null);
    setMessage("❌ Miss!");
    await wait(250);
    return false;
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
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Target Shooter",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: "shooter",
      level,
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
        <h1>Target Shooter 🎯</h1>
        <p>
          Set the correct angle, then shoot until the robot target loses all HP.
        </p>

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
      </div>

      <div style={styles.layout}>
        <div style={styles.gameCard}>
          <div style={styles.gameArea}>
           <img
             src="/images/player.png"
             alt="player"
             style={{
               ...styles.player,
               left: currentLevel.player.x - 25,
               top: currentLevel.player.y - 25,
            }}
           />

            <div
              style={{
                ...styles.angleLine,
                left: currentLevel.player.x,
                top: currentLevel.player.y,
                transform: `rotate(${-currentAngle}deg)`,
              }}
            />

            <img
              src="/images/enemy.png"
              alt="enemy"
              style={{
               ...styles.enemy,
               left: currentLevel.enemy.x - 30,
               top: currentLevel.enemy.y - 30,
             }}
            />

            {bullet && (
              <div
                style={{
                  ...styles.bullet,
                  left: bullet.x - 6,
                  top: bullet.y - 6,
                }}
              />
            )}

            <div style={styles.infoBox}>
              <strong>Enemy HP:</strong> {enemyHp}/{currentLevel.enemy.hp}
              <br />
              <strong>Current Angle:</strong> {currentAngle}°
            </div>
          </div>

          <p style={styles.message}>{message}</p>
        </div>

        <div style={styles.panel}>
          <h2>Blocks</h2>

          <div style={styles.angleBox}>
            <label style={styles.label}>Angle 0–360°</label>
            <input
              style={styles.input}
              type="number"
              min="0"
              max="360"
              value={angleInput}
              onChange={(e) => setAngleInput(e.target.value)}
            />

            <button style={styles.angleBtn} onClick={addSetAngle}>
              📐 Add Set Angle
            </button>
          </div>

          <button style={styles.shootBtn} onClick={addShoot}>
            💥 Shoot
          </button>

          <div style={styles.repeatBox}>
            <h3>Repeat Shoot</h3>

            <input
              style={styles.input}
              type="number"
              min="1"
              value={repeatTimes}
              onChange={(e) => setRepeatTimes(e.target.value)}
            />

            <button style={styles.repeatBtn} onClick={addRepeatShoot}>
              🔁 Add Repeat Shoot
            </button>
          </div>

          <h2>My Program</h2>

          <div style={styles.programBox}>
            {program.length === 0 ? (
              <p style={styles.emptyText}>No blocks yet</p>
            ) : (
              program.map((block, index) => (
                <div key={index} style={styles.programStep}>
                  {index + 1}. {block.symbol} {block.label}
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
    background: "linear-gradient(135deg, #eef2ff, #f8fafc)",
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
    gridTemplateColumns: "1fr 390px",
    gap: "30px",
    alignItems: "flex-start",
  },
  gameCard: {
    background: "white",
    padding: "25px",
    borderRadius: "22px",
    boxShadow: "0 12px 30px rgba(0,0,0,0.12)",
  },
  gameArea: {
  width: "650px",
  height: "430px",
  backgroundImage: "url('/images/map.png')",
  backgroundSize: "cover",
  backgroundPosition: "center",
  backgroundRepeat: "no-repeat",
  border: "3px solid #93c5fd",
  borderRadius: "18px",
  position: "relative",
  overflow: "hidden",
  margin: "0 auto",
},
  player: {
  position: "absolute",
  width: "60px",
  height: "60px",
  objectFit: "contain",
  zIndex: 3,
},

enemy: {
  position: "absolute",
  width: "60px",
  height: "60px",
  objectFit: "contain",
  zIndex: 3,
},
  bullet: {
    position: "absolute",
    width: "12px",
    height: "12px",
    borderRadius: "50%",
    background: "#ef4444",
    boxShadow: "0 0 12px rgba(239,68,68,0.9)",
    zIndex: 4,
  },
  angleLine: {
    position: "absolute",
    width: "120px",
    height: "4px",
    background: "#ffffff",
    transformOrigin: "left center",
    zIndex: 2,
  },
  infoBox: {
    position: "absolute",
    left: "15px",
    top: "15px",
    background: "rgba(255,255,255,0.9)",
    padding: "10px 14px",
    borderRadius: "12px",
    fontSize: "15px",
  },
  panel: {
    background: "white",
    padding: "25px",
    borderRadius: "22px",
    boxShadow: "0 12px 30px rgba(0,0,0,0.12)",
  },
  angleBox: {
    background: "#eef2ff",
    border: "1px solid #c7d2fe",
    padding: "15px",
    borderRadius: "16px",
    marginBottom: "15px",
  },
  label: {
    display: "block",
    fontWeight: "bold",
    marginBottom: "6px",
  },
  input: {
    width: "100%",
    padding: "11px",
    marginBottom: "10px",
    borderRadius: "10px",
    border: "1px solid #c7d2fe",
  },
  angleBtn: {
    width: "100%",
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  shootBtn: {
    width: "100%",
    background: "#dc2626",
    color: "white",
    border: "none",
    padding: "13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "bold",
    marginBottom: "15px",
  },
  repeatBox: {
    background: "#fff7ed",
    border: "1px solid #fed7aa",
    padding: "15px",
    borderRadius: "16px",
    marginBottom: "20px",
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
    minHeight: "150px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: "16px",
    padding: "15px",
    marginBottom: "20px",
  },
  programStep: {
    background: "#dbeafe",
    color: "#1e40af",
    padding: "9px 11px",
    borderRadius: "10px",
    marginBottom: "8px",
    fontWeight: "bold",
  },
  emptyText: {
    color: "#6b7280",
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
    background: "#6b7280",
    color: "white",
    border: "none",
    padding: "13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  message: {
    textAlign: "center",
    fontSize: "19px",
    fontWeight: "bold",
    marginTop: "18px",
  },
  backLink: {
    color: "#2563eb",
    fontWeight: "bold",
  },
};