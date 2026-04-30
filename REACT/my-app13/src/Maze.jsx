import { useState } from "react";
import "./maze.css";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";

export default function Maze() {
  const [level, setLevel] = useState(1);
  const [player, setPlayer] = useState({ x: 0, y: 0 });
  const [program, setProgram] = useState([]);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [repeatCommand, setRepeatCommand] = useState("Move Right");
  const [repeatTimes, setRepeatTimes] = useState(2);

  const taskId = new URLSearchParams(window.location.search).get("taskId");

  const mazeLevels = {
    1: [
      [0, 0, 1, 0, 0],
      [1, 0, 1, 0, 1],
      [0, 0, 0, 0, 1],
      [0, 1, 1, 0, 0],
      [0, 0, 0, 1, 2],
    ],
    2: [
      [0, 1, 0, 0, 0],
      [0, 1, 0, 1, 0],
      [0, 0, 0, 1, 0],
      [1, 1, 0, 1, 0],
      [0, 0, 0, 0, 2],
    ],
    3: [
      [0, 1, 1, 0, 0],
      [0, 0, 1, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 0, 0],
      [0, 0, 0, 0, 2],
    ],
  };

  const optimalBlocks = {
    1: 6,
    2: 5,
    3: 7,
  };

  const mazeMap = mazeLevels[level];

  const commands = [
    { label: "Move Up", dx: 0, dy: -1, symbol: "⬆️" },
    { label: "Move Down", dx: 0, dy: 1, symbol: "⬇️" },
    { label: "Move Left", dx: -1, dy: 0, symbol: "⬅️" },
    { label: "Move Right", dx: 1, dy: 0, symbol: "➡️" },
  ];

  const changeLevel = (newLevel) => {
    if (running) return;
    setLevel(newLevel);
    setPlayer({ x: 0, y: 0 });
    setProgram([]);
    setMessage("");
    setRepeatCommand("Move Right");
    setRepeatTimes(2);
  };

  const addCommand = (command) => {
    if (running) return;
    setProgram([...program, command]);
    setMessage("");
  };

  const addIfBlock = () => {
    if (running) return;

    setProgram([
      ...program,
      {
        type: "if",
        label: "IF wall ahead → Move Down",
        symbol: "❓",
      },
    ]);

    setMessage("");
  };

  const addRepeatCommand = () => {
    if (running) return;

    let command;

    if (repeatCommand === "IF wall ahead") {
      command = {
        type: "if",
        label: "IF wall ahead → Move Down",
        symbol: "❓",
      };
    } else {
      command = commands.find((cmd) => cmd.label === repeatCommand);
    }

    if (!command || repeatTimes < 1) {
      setMessage("⚠️ Choose a command and repeat times.");
      return;
    }

    setProgram([
      ...program,
      {
        type: "repeat",
        times: Number(repeatTimes),
        command,
        label: `Repeat ${repeatTimes} times`,
        symbol: "🔁",
      },
    ]);

    setMessage("");
  };

  const clearProgram = () => {
    if (running) return;
    setProgram([]);
    setPlayer({ x: 0, y: 0 });
    setMessage("");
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
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Maze Game",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      status,
      score,
      level,
      commandsUsed: program.length,
      expandedCommandsUsed,
      completedAt: Date.now(),
    });
  };

  const isWallOrOut = (position) => {
    if (
      position.y < 0 ||
      position.y >= mazeMap.length ||
      position.x < 0 ||
      position.x >= mazeMap[0].length
    ) {
      return true;
    }

    return mazeMap[position.y][position.x] === 1;
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Add some blocks first!");
      return;
    }

    setRunning(true);
    setMessage("▶️ Running program...");

    let current = { x: 0, y: 0 };
    setPlayer(current);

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

      await wait(500);

      if (cmd.type === "if") {
        const ahead = {
          x: current.x + 1,
          y: current.y,
        };

        if (isWallOrOut(ahead)) {
          const moveDown = {
            x: current.x,
            y: current.y + 1,
          };

          if (isWallOrOut(moveDown)) {
            setMessage("❌ IF tried to move down, but there is a wall!");
            await saveProgress("failed", 0, expandedProgram.length);
            setRunning(false);
            return;
          }

          current = moveDown;
          setPlayer(current);
        }

        if (mazeMap[current.y][current.x] === 2) {
          const score = calculateScore();
          setMessage(`🎉 Success! Level ${level} completed! Score: ${score}`);
          await saveProgress("completed", score, expandedProgram.length);
          setRunning(false);
          return;
        }

        continue;
      }

      const next = {
        x: current.x + cmd.dx,
        y: current.y + cmd.dy,
      };

      if (
        next.y < 0 ||
        next.y >= mazeMap.length ||
        next.x < 0 ||
        next.x >= mazeMap[0].length
      ) {
        setMessage("❌ Out of bounds! Try again.");
        await saveProgress("failed", 0, expandedProgram.length);
        setRunning(false);
        return;
      }

      if (mazeMap[next.y][next.x] === 1) {
        setMessage("❌ You hit a wall! Try again.");
        await saveProgress("failed", 0, expandedProgram.length);
        setRunning(false);
        return;
      }

      current = next;
      setPlayer(current);

      if (mazeMap[current.y][current.x] === 2) {
        const score = calculateScore();
        setMessage(`🎉 Success! Level ${level} completed! Score: ${score}`);
        await saveProgress("completed", score, expandedProgram.length);
        setRunning(false);
        return;
      }
    }

    setMessage("⚠️ Program finished, but you did not reach the goal.");
    await saveProgress("failed", 0, expandedProgram.length);
    setRunning(false);
  };

  const calculateScore = () => {
    const optimal = optimalBlocks[level];
    const penalty = Math.max(program.length - optimal, 0) * 10;
    return Math.max(100 - penalty, 10);
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  return (
    <div className="maze-page">
      <div className="maze-header">
        <h1>Logic Builder Maze</h1>
        <p>
          Build a sequence of commands and guide the character to the red goal.
        </p>

        <div className="level-buttons">
          <button
            className={level === 1 ? "level-btn active-level" : "level-btn"}
            onClick={() => changeLevel(1)}
          >
            Level 1
          </button>

          <button
            className={level === 2 ? "level-btn active-level" : "level-btn"}
            onClick={() => changeLevel(2)}
          >
            Level 2
          </button>

          <button
            className={level === 3 ? "level-btn active-level" : "level-btn"}
            onClick={() => changeLevel(3)}
          >
            Level 3
          </button>
        </div>
      </div>

      <div className="maze-layout">
        <div className="maze-board">
          <h2>Level {level}</h2>

          <div id="maze">
            {mazeMap.map((row, y) =>
              row.map((cell, x) => {
                let className = "cell";

                if (cell === 1) className += " wall";
                if (cell === 2) className += " goal";
                if (player.x === x && player.y === y) className += " player";

                return <div key={`${x}-${y}`} className={className}></div>;
              })
            )}
          </div>

          <p className="message">{message}</p>
        </div>

        <div className="blocks-panel">
          <h2>Blocks</h2>

          <div className="block-buttons">
            {commands.map((cmd) => (
              <button
                key={cmd.label}
                className="block-btn"
                onClick={() => addCommand(cmd)}
              >
                {cmd.symbol} {cmd.label}
              </button>
            ))}
          </div>

          {level >= 2 && (
            <div className="repeat-box if-box">
              <h3>IF Block</h3>

              <button className="if-btn" onClick={addIfBlock}>
                ❓ IF wall ahead → Move Down
              </button>
            </div>
          )}

          <div className="repeat-box">
            <h3>Repeat Block</h3>

            <select
              className="repeat-input"
              value={repeatCommand}
              onChange={(e) => setRepeatCommand(e.target.value)}
            >
              {commands.map((cmd) => (
                <option key={cmd.label} value={cmd.label}>
                  {cmd.symbol} {cmd.label}
                </option>
              ))}

              {level >= 2 && (
                <option value="IF wall ahead">
                  ❓ IF wall ahead → Move Down
                </option>
              )}
            </select>

            <input
              className="repeat-input"
              type="number"
              min="1"
              value={repeatTimes}
              onChange={(e) => setRepeatTimes(e.target.value)}
            />

            <button className="repeat-btn" onClick={addRepeatCommand}>
              🔁 Add Repeat Block
            </button>
          </div>

          <h2>My Program</h2>

          <div className="program-box">
            {program.length === 0 ? (
              <p>No blocks added yet.</p>
            ) : (
              program.map((cmd, index) => (
                <div key={index} className="program-step">
                  {index + 1}.{" "}
                  {cmd.type === "repeat"
                    ? `🔁 Repeat ${cmd.times} times → ${cmd.command.symbol} ${cmd.command.label}`
                    : `${cmd.symbol} ${cmd.label}`}
                </div>
              ))
            )}
          </div>

          <div className="actions">
            <button className="run-btn" onClick={runProgram}>
              ▶ Run Program
            </button>

            <button className="clear-btn" onClick={clearProgram}>
              🗑 Clear
            </button>
          </div>

          <a className="back-link" href="/student-tasks">
            Back to Activities
          </a>
        </div>
      </div>
    </div>
  );
}