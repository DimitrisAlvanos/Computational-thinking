import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { calculateEfficiencyScore, countSourceBlocks } from "./scoring";
import {
  DndContext,
  DragOverlay,
  useDraggable,
  useDroppable,
  pointerWithin,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";

const AI_HINT_URL = import.meta.env.VITE_AI_HINT_URL || "http://localhost:5000/api/ai/hint";

const REST = "REST";

// Audio timing.
// If the piano feels late, lower PIANO_START_DELAY_MS.
// 0 = no artificial delay. If the MP3 itself has a tiny silent beginning,
// increase PIANO_AUDIO_TRIM_SECONDS a little (for example 0.02 -> 0.05).
const PIANO_START_DELAY_MS = 500;
const PIANO_AUDIO_TRIM_SECONDS = 0.03;

// Violin audio timing.
// Change only these three values if you want to tune the violin samples.
const VIOLIN_START_DELAY_MS = 0;
const VIOLIN_AUDIO_TRIM_SECONDS = 0.05;
const VIOLIN_DURATION_MS = 1000;

export default function MusicGame() {
  const [level, setLevel] = useState(1);
  const [unlockedLevel, setUnlockedLevel] = useState(1);

  const [programs, setPrograms] = useState({ piano: [], violin: [] });
  const [functionBlocks, setFunctionBlocks] = useState([]);
  const [message, setMessage] = useState("");
  const [blockIntro, setBlockIntro] = useState([]);
  const [aiHint, setAiHint] = useState("");
  const [hintLoading, setHintLoading] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [activeNotes, setActiveNotes] = useState({ piano: null, violin: null });
  const [activeIndex, setActiveIndex] = useState(-1);
  const [activeDrag, setActiveDrag] = useState(null);
  const [showUnlockAnimation, setShowUnlockAnimation] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const searchParams = new URLSearchParams(window.location.search);
  const taskId = searchParams.get("taskId");
  const customGameIdFromUrl = searchParams.get("customGameId");
  const [customTargets, setCustomTargets] = useState(null);
  const [customOptimalBlocks, setCustomOptimalBlocks] = useState(null);
  const [customAllowedBlocks, setCustomAllowedBlocks] = useState(null);
  const [customViolinUnlocks, setCustomViolinUnlocks] = useState(null);
  const [customGameTitle, setCustomGameTitle] = useState("");
  const [loadingCustomGame, setLoadingCustomGame] = useState(true);
  const [authUserId, setAuthUserId] = useState("");
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUserId(user?.uid || "");
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  const progressStorageKey = authUserId
    ? `logicbuilders:v2:music:${authUserId}:${taskId || customGameIdFromUrl || "default"}:unlocked`
    : "";

  const hintStorageKey = authUserId
    ? `logicbuilders:v1:ai-hints:music:${authUserId}:${taskId || customGameIdFromUrl || "default"}`
    : "";


  useEffect(() => {
    if (!authReady || !authUserId || !hintStorageKey) return;

    const saved = Number(localStorage.getItem(hintStorageKey));
    const safeCount = Number.isFinite(saved)
      ? Math.max(0, Math.min(saved, 3))
      : 0;

    setHintsUsed(safeCount);
  }, [authReady, authUserId, hintStorageKey]);


  const defaultTargets = {
    // Level 1: sequence / order
    1: {
      piano: ["C", "D", "E"],
      violin: [],
    },

    // Level 2: first Repeat
    2: {
      piano: ["C", "C", "C", "C"],
      violin: [],
    },

    // Level 3: first reusable Function / motif
    3: {
      piano: [
        "C", "D", "E",
        "G",
        "C", "D", "E",
        "D",
        "C", "D", "E",
      ],
      violin: [],
    },

    // Level 4: real, public-domain melody fragment:
    // "Mary Had a Little Lamb" (simplified, with rests between phrases).
    4: {
      piano: [
        "E", "D", "C", "D",
        "E", "E", "E", REST,
        "D", "D", "D", REST,
        "E", "G", "G",
      ],
      violin: [],
    },

    // Level 5: reuse one motif in different places.
    5: {
      piano: [
        "C", "D", "E",
        REST,
        "C", "D", "E",
        "G",
        "C", "D", "E",
        REST,
        "C", "D", "E",
      ],
      violin: [],
    },

    // Level 6: first two-track program.
    6: {
      piano: ["C", "D", "E", "F"],
      violin: ["G", "F", "E", "D"],
    },

    // Level 7: synchronization with rests.
    7: {
      piano: ["C", REST, "E", REST, "G"],
      violin: [REST, "D", REST, "F", REST],
    },

    // Level 8: two independent repeating patterns.
    8: {
      piano: ["C", "E", "C", "E", "C", "E"],
      violin: ["G", "D", "G", "D", "G", "D"],
    },

    // Level 9: combine Function + Repeat + two instruments.
    9: {
      piano: [
        "C", "D", "E", REST,
        "C", "D", "E", REST,
        "C", "D", "E", REST,
        "C", "D", "E",
      ],
      violin: [
        "G", REST, "G", REST, "G", REST, "G",
      ],
    },

    // Level 10: Beethoven - Ode to Joy, opening phrase.
    // E E F G | G F E D | C C D E | E D D
    10: {
      piano: [
        "E", "E", "F", "G",
        "G", "F", "E", "D",
        "C", "C", "D", "E",
        "E", "D", "D",
      ],
      violin: [],
    },
  };

  const levelInfo = {
    1: {
      title: "First Notes",
      goal: "Learn sequencing: play C, then D, then E in the correct order.",
      concept: "Sequence",
    },
    2: {
      title: "Repeat the Beat",
      goal: "Play C four times. Use Repeat instead of placing four identical Note blocks.",
      concept: "Repeat",
    },
    3: {
      title: "Build a Motif",
      goal: "Create C-D-E as one Function and reuse the same motif three times between different notes.",
      concept: "Function",
    },
    4: {
      title: "Mary Had a Little Lamb",
      goal: "Program a simplified phrase from the real traditional song and use Rest to separate musical phrases.",
      concept: "Rest + melody",
    },
    5: {
      title: "Reuse a Musical Idea",
      goal: "Reuse the same C-D-E Function four times, separated by different notes and rests.",
      concept: "Function reuse",
    },
    6: {
      title: "Piano Meets Violin",
      goal: "Program two tracks that play at the same time: one rising, one falling.",
      concept: "Parallel tracks",
    },
    7: {
      title: "Musical Conversation",
      goal: "Use Rest so piano and violin answer each other instead of playing every beat together.",
      concept: "Synchronization",
    },
    8: {
      title: "Repeating Duet",
      goal: "Create a repeating two-note pattern independently on both instruments.",
      concept: "Parallel Repeat",
    },
    9: {
      title: "Motif and Accompaniment",
      goal: "Put a Function inside Repeat on the piano while the violin plays a separate repeating accompaniment.",
      concept: "Composition",
    },
    10: {
      title: "Ode to Joy",
      goal: "Final challenge: program the opening phrase of Beethoven's Ode to Joy.",
      concept: "Real melody",
    },
  };

  const targets = customTargets || defaultTargets;
  const target = targets[level] || { piano: [], violin: [] };
  const isCustomMusic = Boolean(customTargets);
  const violinUnlocked = isCustomMusic
    ? Boolean(customViolinUnlocks?.[level] ?? target.violin?.length)
    : level >= 6;

  useEffect(() => {
    let cancelled = false;

    const loadUnlockedProgress = async () => {
      if (!authReady || !authUserId || !progressStorageKey) return;

      const saved = Number(localStorage.getItem(progressStorageKey));
      let unlocked = Number.isFinite(saved) && saved >= 1 ? Math.min(saved, 10) : 1;
      const user = auth.currentUser;

      if (user && taskId) {
        try {
          const snapshot = await getDocs(
            query(collection(db, "progress"), where("studentId", "==", user.uid))
          );
          const completed = new Set();
          snapshot.forEach((item) => {
            const data = item.data();
            if (data.taskId === taskId && data.status === "completed") {
              const completedLevel = Number(data.level);
              if (Number.isFinite(completedLevel)) completed.add(completedLevel);
            }
          });
          let consecutive = 0;
          while (completed.has(consecutive + 1)) consecutive += 1;
          unlocked = Math.max(unlocked, Math.min(consecutive + 1, 10));
        } catch (error) {
          console.warn("Could not restore Music level progress from Firestore:", error);
        }
      }

      if (!cancelled) {
        setUnlockedLevel(unlocked);
        setLevel(unlocked);
        localStorage.setItem(progressStorageKey, String(unlocked));
      }
    };

    loadUnlockedProgress();
    return () => { cancelled = true; };
  }, [authReady, authUserId, progressStorageKey, taskId, customTargets]);

  const unlockNextLevel = (completedLevel) => {
    setUnlockedLevel((prev) => {
      const next = Math.min(Math.max(prev, Number(completedLevel) + 1), 10);
      if (progressStorageKey) localStorage.setItem(progressStorageKey, String(next));
      return next;
    });
  };


  const blockExplanations = {
    1: {
      key: "music-note",
      icon: "🎵",
      title: "Note Block",
      text: "Note plays the selected musical note. The order of Note blocks creates the melody."
    },
    2: {
      key: "music-repeat",
      icon: "🔁",
      title: "Repeat",
      text: "Repeat plays the blocks inside it many times. It is useful when a melody pattern repeats."
    },
    3: {
      key: "music-function",
      icon: "🧩",
      title: "Function",
      text: "A Function is a small melody you build once and then reuse with the Function block in your program."
    },
    4: {
      key: "music-rest",
      icon: "⏸",
      title: "Rest",
      text: "Rest creates one silent beat. It lets you separate musical phrases and synchronize instruments."
    },
    6: {
      key: "music-violin",
      icon: "🎻",
      title: "Violin Track",
      text: "From this level you can also program the violin. The piano and violin play together, so both tracks must match the target."
    }
  };

  useEffect(() => {
    if (loadingCustomGame || isCustomMusic) return;

    const currentLevelNumber = Number(level);
    if (!currentLevelNumber) return;

    const newlyAvailableExplanations = Object.entries(blockExplanations)
      .filter(([firstLevel]) => currentLevelNumber >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }))
      .filter((explanation) => localStorage.getItem(`music-block-explanation-${explanation.key}`) !== "yes");

    if (newlyAvailableExplanations.length > 0) {
      setBlockIntro(newlyAvailableExplanations);
    }
  }, [level, loadingCustomGame, isCustomMusic]);

  const closeBlockIntro = () => {
    blockIntro.forEach((explanation) => {
      localStorage.setItem(`music-block-explanation-${explanation.key}`, "yes");
    });
    setBlockIntro([]);
  };

  const showBlockExplanationsAgain = () => {
    if (isCustomMusic) return;

    const currentLevelNumber = Number(level);
    if (!currentLevelNumber) return;

    Object.values(blockExplanations).forEach((item) => {
      localStorage.removeItem(`music-block-explanation-${item.key}`);
    });

    const availableExplanations = Object.entries(blockExplanations)
      .filter(([firstLevel]) => currentLevelNumber >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }));

    setBlockIntro(availableExplanations);
  };

  useEffect(() => {
    const loadCustomGame = async () => {
      setLoadingCustomGame(true);

      try {
        let customGameId = customGameIdFromUrl;

        if (!customGameId && taskId) {
          const taskSnap = await getDoc(doc(db, "tasks", taskId));
          if (taskSnap.exists()) customGameId = taskSnap.data().customGameId;
        }

        if (!customGameId) {
          setCustomTargets(null);
          setCustomOptimalBlocks(null);
          setCustomAllowedBlocks(null);
          setCustomViolinUnlocks(null);
          setCustomGameTitle("");
          setLoadingCustomGame(false);
          return;
        }

        const gameSnap = await getDoc(doc(db, "customGames", customGameId));
        if (gameSnap.exists()) {
          const game = gameSnap.data();

          if (game.type === "music" && game.musicLevels) {
            const loadedTargets = {};
            const loadedAllowedBlocks = {};
            const loadedViolinUnlocks = {};

            for (let i = 1; i <= 10; i++) {
              const raw = game.musicLevels[String(i)] || game.musicLevels[i] || {};

              if (Array.isArray(raw.piano) || Array.isArray(raw.violin)) {
                loadedTargets[i] = {
                  piano: Array.isArray(raw.piano) ? raw.piano : [],
                  violin: Array.isArray(raw.violin) ? raw.violin : [],
                };
              } else {
                // Backward compatibility with the previous one-track custom Music format.
                const notes = raw.notes || [];
                const instrument = raw.instrument || "piano";
                loadedTargets[i] = {
                  piano: instrument === "piano" ? notes : [],
                  violin: instrument === "violin" ? notes : [],
                };
              }

              loadedAllowedBlocks[i] = Array.isArray(raw.allowedBlocks)
                ? raw.allowedBlocks
                : ["note", "rest", "repeat", "function"];

              loadedViolinUnlocks[i] =
                typeof raw.violinUnlocked === "boolean"
                  ? raw.violinUnlocked
                  : Boolean(loadedTargets[i].violin?.length);
            }

            setCustomTargets(loadedTargets);
            setCustomOptimalBlocks(game.optimalBlocks || null);
            setCustomAllowedBlocks(loadedAllowedBlocks);
            setCustomViolinUnlocks(loadedViolinUnlocks);
            setCustomGameTitle(game.title || "Custom Music Game");
            setLevel(1);
          }
        }
      } catch (error) {
        console.error("Load custom music game error:", error);
      }

      setLoadingCustomGame(false);
    };

    loadCustomGame();
  }, [taskId, customGameIdFromUrl]);

  const notesByLevel = {
    1: ["C", "D", "E"],
    2: ["C", "D", "E"],
    3: ["C", "D", "E"],
    4: ["C", "D", "E", "G"],
    5: ["C", "D", "E", "G"],
    6: ["C", "D", "E", "F", "G"],
    7: ["C", "D", "E", "F", "G"],
    8: ["C", "D", "E", "F", "G"],
    9: ["C", "D", "E", "F", "G"],
    10: ["C", "D", "E", "F", "G"],
  };

  const notes = customTargets ? ["C", "D", "E", "F", "G", "A", "B"] : notesByLevel[level];

  const paletteBlocks = [
    { type: "note", note: notes[0], label: "Play Note", symbol: "🎵" },
    { type: "rest", label: "Rest", symbol: "⏸" },
    { type: "repeat", label: "Repeat", symbol: "🔁", times: 2, body: [] },
    { type: "function", label: "Call Function", symbol: "🧩", notes: [] },
  ];

  const availableBlocks = paletteBlocks.filter((block) => {
    if (isCustomMusic) {
      const allowed = customAllowedBlocks?.[level] || ["note", "rest", "repeat", "function"];
      return allowed.includes(block.type);
    }

    if (block.type === "repeat" && level < 2) return false;
    if (block.type === "function" && level < 3) return false;
    if (block.type === "rest" && level < 4) return false;
    return true;
  });

  const changeLevel = (newLevel) => {
    if (running) return;
    if (Number(newLevel) > unlockedLevel) {
      setMessage("🔒 Complete the previous level first.");
      return;
    }

    if (!isCustomMusic && newLevel >= 6 && level < 6) {
      setShowUnlockAnimation(true);

      setTimeout(() => {
        setShowUnlockAnimation(false);
      }, 3000);
    }

    setLevel(newLevel);
    setPrograms({ piano: [], violin: [] });
    setFunctionBlocks([]);
    setMessage("");
    setAiHint("");
    setActiveNotes({ piano: null, violin: null });
    setActiveIndex(-1);
  };

  const makeBlock = (block) => {
    if (block.type === "repeat") {
      return {
        ...block,
        id: crypto.randomUUID(),
        body: [],
        times: 2,
      };
    }

    if (block.type === "function") {
      return {
        ...block,
        id: crypto.randomUUID(),
        label: "Call Function",
      };
    }

    if (block.type === "note") {
      return {
        ...block,
        id: crypto.randomUUID(),
        note: notes[0],
        label: "Play Note",
      };
    }

    return {
      ...block,
      id: crypto.randomUUID(),
    };
  };

  const findBlockById = (blocks, blockId) => {
    for (const block of blocks) {
      if (block.id === blockId) return block;
      if (block.type === "repeat") {
        const found = findBlockById(block.body || [], blockId);
        if (found) return found;
      }
    }
    return null;
  };

  const findBlockLocation = (blocks, blockId, containerId = "program-root") => {
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      if (block.id === blockId) return { containerId, index };
      if (block.type === "repeat") {
        const found = findBlockLocation(block.body || [], blockId, block.id);
        if (found) return found;
      }
    }
    return null;
  };

  const removeBlockById = (blocks, blockId) =>
    blocks
      .filter((block) => block.id !== blockId)
      .map((block) => {
        if (block.type === "repeat") {
          return { ...block, body: removeBlockById(block.body || [], blockId) };
        }
        return block;
      });

  const insertBlockInContainer = (blocks, containerId, newBlock, insertIndex = null) => {
    if (containerId === "program-root") {
      const copy = [...blocks];
      const safeIndex = insertIndex === null ? copy.length : Math.max(0, Math.min(insertIndex, copy.length));
      copy.splice(safeIndex, 0, newBlock);
      return copy;
    }

    return blocks.map((block) => {
      if (block.id === containerId && block.type === "repeat") {
        const body = [...(block.body || [])];
        const safeIndex = insertIndex === null ? body.length : Math.max(0, Math.min(insertIndex, body.length));
        body.splice(safeIndex, 0, newBlock);
        return { ...block, body };
      }

      if (block.type === "repeat") {
        return { ...block, body: insertBlockInContainer(block.body || [], containerId, newBlock, insertIndex) };
      }

      return block;
    });
  };

  const addBlockToContainer = (blocks, containerId, newBlock) => insertBlockInContainer(blocks, containerId, newBlock);

  const moveBlockBeforeTarget = (blocks, draggedBlockId, targetBlockId) => {
    if (draggedBlockId === targetBlockId) return blocks;
    const draggedBlock = findBlockById(blocks, draggedBlockId);
    if (!draggedBlock) return blocks;
    const withoutDragged = removeBlockById(blocks, draggedBlockId);
    const targetLocation = findBlockLocation(withoutDragged, targetBlockId);
    if (!targetLocation) return blocks;
    return insertBlockInContainer(withoutDragged, targetLocation.containerId, draggedBlock, targetLocation.index);
  };

  const moveBlockToContainerEnd = (blocks, draggedBlockId, containerId) => {
    const draggedBlock = findBlockById(blocks, draggedBlockId);
    if (!draggedBlock || containerId === draggedBlockId) return blocks;
    const withoutDragged = removeBlockById(blocks, draggedBlockId);
    return insertBlockInContainer(withoutDragged, containerId, draggedBlock);
  };

  const updateRepeatTimes = (blocks, blockId, value, clamp = false) => {
    return blocks.map((block) => {
      if (block.id === blockId) {
        if (!clamp) return { ...block, times: value };

        const parsed = Number(value);
        const safeValue = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
        return { ...block, times: Math.min(Math.max(safeValue, 1), 50) };
      }

      if (block.type === "repeat") {
        return {
          ...block,
          body: updateRepeatTimes(block.body, blockId, value, clamp),
        };
      }

      return block;
    });
  };

  const updateNoteBlock = (blocks, blockId, newNote) => {
    return blocks.map((block) => {
      if (block.id === blockId && block.type === "note") {
        return {
          ...block,
          note: newNote,
        };
      }

      if (block.type === "repeat") {
        return {
          ...block,
          body: updateNoteBlock(block.body, blockId, newNote),
        };
      }

      return block;
    });
  };

  const updateInstrumentProgram = (instrument, updater) => {
    setPrograms((prev) => ({
      ...prev,
      [instrument]:
        typeof updater === "function" ? updater(prev[instrument]) : updater,
    }));
  };

  const handleDragStart = (event) => {
    setActiveDrag(event.active.data.current);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDrag(null);

    const draggedBlock = active.data.current;
    if (!draggedBlock) return;

    if (draggedBlock.from === "program") {
      const instrument = draggedBlock.instrument;

      if (!over || over.id === "trash-zone" || over.id === `trash-zone-${instrument}`) {
        updateInstrumentProgram(instrument, (prev) => removeBlockById(prev, draggedBlock.blockId));
        setMessage("🗑 Block removed.");
        return;
      }

      const dropData = over.data.current;
      if (!dropData || dropData.instrument !== instrument) return;

      if (dropData.type === "program-block") {
        updateInstrumentProgram(instrument, (prev) => moveBlockBeforeTarget(prev, draggedBlock.blockId, dropData.blockId));
        setMessage("");
        return;
      }

      if (dropData.containerId) {
        updateInstrumentProgram(instrument, (prev) => moveBlockToContainerEnd(prev, draggedBlock.blockId, dropData.containerId));
        setMessage("");
      }

      return;
    }

    if (!over || over.id === "trash-zone") return;

    const dropData = over.data.current;
    if (!dropData) return;

    if (draggedBlock.type === "function" && functionBlocks.length === 0) {
      setMessage("⚠️ Create a function first.");
      return;
    }

    const { instrument, containerId } = dropData;

    if (instrument === "violin" && !violinUnlocked) {
      setMessage("🎻 Violin unlocks at Level 6.");
      return;
    }

    if (dropData.type === "program-block") {
      updateInstrumentProgram(instrument, (prev) => {
        const targetLocation = findBlockLocation(prev, dropData.blockId);
        if (!targetLocation) return prev;
        return insertBlockInContainer(prev, targetLocation.containerId, makeBlock(draggedBlock), targetLocation.index);
      });
      setMessage("");
      return;
    }

    updateInstrumentProgram(instrument, (prev) =>
      addBlockToContainer(prev, containerId, makeBlock(draggedBlock))
    );

    setMessage("");
  };

  const addNoteToFunction = (note) => {
    if (running) return;

    if (functionBlocks.length >= 6) {
      setMessage("⚠️ Keep the Function short: maximum 6 notes.");
      return;
    }

    setFunctionBlocks([...functionBlocks, note]);
    setMessage("");
  };

  const clearFunction = () => {
    if (running) return;
    setFunctionBlocks([]);
    setMessage("");
  };

  const clearProgram = (instrument) => {
    if (running) return;
    updateInstrumentProgram(instrument, []);
    setMessage("");
  };

  const clearAllPrograms = () => {
    if (running) return;
    setPrograms({ piano: [], violin: [] });
    setMessage("");
    setAiHint("");
    setActiveNotes({ piano: null, violin: null });
    setActiveIndex(-1);
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const playSound = async (instrument, note) => {
    if (note === REST || !note) return;

    const audio = new Audio(`/sounds/${instrument}-${note.toLowerCase()}.mp3`);

    if (instrument === "piano") {
      if (PIANO_START_DELAY_MS > 0) {
        await wait(PIANO_START_DELAY_MS);
      }

      audio.currentTime = PIANO_AUDIO_TRIM_SECONDS;
    }

    if (instrument === "violin") {
      if (VIOLIN_START_DELAY_MS > 0) {
        await wait(VIOLIN_START_DELAY_MS);
      }

      audio.currentTime = VIOLIN_AUDIO_TRIM_SECONDS;
    }

    await audio.play();

    const duration =
      instrument === "violin"
        ? VIOLIN_DURATION_MS
        : 700;

    setTimeout(() => {
      audio.pause();
      audio.currentTime = 0;
    }, duration);
  };

  const expandProgram = (program) => {
    const expanded = [];

    const expandBlock = (block) => {
      if (block.type === "note") expanded.push(block.note);
      if (block.type === "rest") expanded.push(REST);
      if (block.type === "function") {
        functionBlocks.forEach((n) => expanded.push(n));
      }

      if (block.type === "repeat") {
        for (let i = 0; i < block.times; i++) {
          block.body.forEach(expandBlock);
        }
      }
    };

    program.forEach(expandBlock);
    return expanded;
  };

  const runProgram = async () => {
    if (programs.piano.length === 0 && (!violinUnlocked || programs.violin.length === 0)) {
      setMessage("⚠️ Drag some blocks first!");
      return;
    }

    const expandedPiano = expandProgram(programs.piano);
    const expandedViolin = violinUnlocked ? expandProgram(programs.violin) : [];

    setRunning(true);
    setMessage(
      violinUnlocked ? "▶️ Playing piano and violin..." : "▶️ Playing piano..."
    );

    const maxLength = Math.max(expandedPiano.length, expandedViolin.length);

    for (let i = 0; i < maxLength; i++) {
      const pianoNote = expandedPiano[i] || REST;
      const violinNote = violinUnlocked ? expandedViolin[i] || REST : REST;

      setActiveIndex(i);
      setActiveNotes({
        piano: pianoNote === REST ? null : pianoNote,
        violin: violinNote === REST ? null : violinNote,
      });

      await Promise.all([
        playSound("piano", pianoNote),
        violinUnlocked ? playSound("violin", violinNote) : Promise.resolve(),
      ]);

      await wait(pianoNote === REST && violinNote === REST ? 1000 : 750);

      setActiveNotes({ piano: null, violin: null });
      await wait(120);
    }

    const correct =
      JSON.stringify(expandedPiano) === JSON.stringify(target.piano) &&
      (!violinUnlocked ||
        JSON.stringify(expandedViolin) === JSON.stringify(target.violin));

    if (correct) {
      const score = calculateScore();
      unlockNextLevel(level);
      if (level < 10) {
        setMessage(`🎉 Correct! Score: ${score}`);
      } else {
        setMessage(`🏆 Perfect! You completed all levels! Score: ${score}`);
      }

      await saveProgress(
        "completed",
        score,
        expandedPiano.length + expandedViolin.length
      );
    } else {
      setMessage("❌ Wrong melody. Try again!");
      await saveProgress(
        "failed",
        0,
        expandedPiano.length + expandedViolin.length
      );
    }

    setActiveNotes({ piano: null, violin: null });
    setActiveIndex(-1);
    setRunning(false);
  };

  const getMusicSourceBlocks = () => {
    const pianoBlocks = countSourceBlocks(programs.piano);
    const violinBlocks = violinUnlocked ? countSourceBlocks(programs.violin) : 0;

    const hasFunctionCall = (blocks = []) =>
      blocks.some(
        (block) =>
          block.type === "function" ||
          (block.type === "repeat" && hasFunctionCall(block.body || []))
      );

    const functionIsUsed =
      hasFunctionCall(programs.piano) ||
      (violinUnlocked && hasFunctionCall(programs.violin));

    // One Function definition + the Note blocks that form its body.
    // Call Function blocks are already counted inside the piano/violin programs.
    const functionDefinitionBlocks = functionIsUsed
      ? 1 + functionBlocks.length
      : 0;

    return pianoBlocks + violinBlocks + functionDefinitionBlocks;
  };

  const calculateScore = () => {
    const defaultOptimalBlocks = {
      1: 3,
      2: 2,
      3: 9,
      4: 13,
      5: 11,
      6: 8,
      7: 10,
      8: 6,
      9: 12,
      10: 15,
    };

    const optimalBlocks = customOptimalBlocks || defaultOptimalBlocks;
    const expectedBlocks = Number(
      optimalBlocks[String(level)] ||
        optimalBlocks[level] ||
        defaultOptimalBlocks[level] ||
        8
    );

    return calculateEfficiencyScore({
      completed: true,
      sourceBlocks: getMusicSourceBlocks(),
      optimalBlocks: expectedBlocks,
    });
  };


  const getAIHint = async () => {
    if (running || hintLoading) return;

    const totalBlocks = getMusicSourceBlocks();

    if (totalBlocks === 0) {
      setAiHint("Βάλε πρώτα μερικά blocks στο πρόγραμμα και μετά ζήτα hint.");
      return;
    }

    if (hintsUsed >= 3) {
      setAiHint("Έχεις χρησιμοποιήσει όλα τα διαθέσιμα AI hints για αυτό το level.");
      return;
    }

    try {
      setHintLoading(true);
      setAiHint("");

      const defaultOptimalBlocks = { 1: 3, 2: 2, 3: 9, 4: 13, 5: 11, 6: 8, 7: 10, 8: 6, 9: 12, 10: 15 };
      const optimalBlocks = customOptimalBlocks || defaultOptimalBlocks;
      const expectedBlocks = Number(optimalBlocks[String(level)] || optimalBlocks[level] || defaultOptimalBlocks[level] || 8);

      const response = await fetch(AI_HINT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          game: "music",
          level,
          title: customGameTitle || "Music Builder",
          hintNumber: hintsUsed + 1,
          previousHint: aiHint || "",
          blocks: { programs, functionBlocks },
          blocksUsed: totalBlocks,
          optimalBlocks: expectedBlocks,
          currentPosition: { activeIndex },
          collected: 0,
          target,
          lastMessage: message,
          mapInfo: {
            violinUnlocked,
            pianoProgramExpanded: expandProgram(programs.piano),
            violinProgramExpanded: violinUnlocked ? expandProgram(programs.violin) : [],
            targetMelody: target,
            functionBlocks,
            availableBlocks: availableBlocks.map((block) => block.type),
          },
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setAiHint(data.error || "Δεν μπόρεσα να πάρω AI hint τώρα.");
        return;
      }

      setAiHint(data.hint || "Δεν μπόρεσα να βγάλω hint τώρα.");
      setHintsUsed((prev) => {
        const next = Math.min(prev + 1, 3);
        if (hintStorageKey) {
          localStorage.setItem(hintStorageKey, String(next));
        }
        return next;
      });
    } catch (error) {
      console.error("AI hint error:", error);
      setAiHint("Δεν μπόρεσα να συνδεθώ με το AI server. Τρέξε πρώτα npm run server.");
    } finally {
      setHintLoading(false);
    }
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
      activityType: isCustomMusic ? "custom-music" : "music",
      level,
      status,
      score,
      commandsUsed: getMusicSourceBlocks(),
      expandedCommandsUsed,
      completedAt: Date.now(),
    });
  };

  if (loadingCustomGame) {
    return <div style={styles.page}>Loading game...</div>;
  }

  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div style={styles.page}>
        <style>
          {`
            @keyframes unlockPop {
              0% { transform: scale(0.4) rotate(-8deg); opacity: 0; }
              60% { transform: scale(1.08) rotate(2deg); opacity: 1; }
              100% { transform: scale(1) rotate(0deg); opacity: 1; }
            }

            @keyframes shine {
              0% { left: -120%; }
              100% { left: 120%; }
            }

            @keyframes confettiFall {
              0% { transform: translateY(-80px) rotate(0deg); opacity: 1; }
              100% { transform: translateY(320px) rotate(360deg); opacity: 0; }
            }
          `}
        </style>

        {showUnlockAnimation && (
          <div style={styles.unlockOverlay}>
            <div style={styles.confettiBox}>
              {["🎵", "🎻", "✨", "🎶", "⭐", "🎵", "✨", "🎻"].map(
                (item, i) => (
                  <span
                    key={i}
                    style={{
                      ...styles.confetti,
                      left: `${10 + i * 11}%`,
                      animationDelay: `${i * 0.15}s`,
                    }}
                  >
                    {item}
                  </span>
                )
              )}
            </div>

            <div style={styles.unlockCard}>
              <div style={styles.shineEffect}></div>

              <div style={styles.unlockIcon}>🎻</div>
              <h1 style={styles.unlockTitle}>Violin Unlocked!</h1>
              <p style={styles.unlockText}>
                New instrument available from Level 6.
              </p>
            </div>
          </div>
        )}

        <div style={styles.header}>
          <h1 style={styles.title}>{customGameTitle || "Music Builder"} 🎵</h1>
          <p style={styles.subtitle}>
            {isCustomMusic
              ? "Use the blocks and instruments selected by your teacher for each custom level."
              : "Piano starts from Level 1. Violin is introduced from Level 6."}
          </p>
          {!isCustomMusic && (
            <button type="button" onClick={showBlockExplanationsAgain} style={{ border: "none", borderRadius: "999px", padding: "9px 13px", background: "#eef2ff", color: "#3730a3", fontWeight: "bold", cursor: "pointer" }}>
              Show block explanations again
            </button>
          )}

          <div style={styles.levelButtons}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((levelNumber) => {
              const locked = levelNumber > unlockedLevel;

              return (
                <button
                  key={levelNumber}
                  style={{
                    ...(level === levelNumber
                      ? styles.activeLevelBtn
                      : styles.levelBtn),
                    ...(locked ? styles.lockedLevelBtn : {}),
                  }}
                  onClick={() => changeLevel(levelNumber)}
                  disabled={locked || running}
                >
                  {locked ? "🔒" : "✅"} Level {levelNumber}
                </button>
              );
            })}
          </div>
        </div>


        {blockIntro.length > 0 && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.55)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
            <div style={{ width: "min(540px, 100%)", maxHeight: "85vh", overflowY: "auto", background: "white", borderRadius: "24px", padding: "26px", boxShadow: "0 24px 70px rgba(0,0,0,.25)", color: "#111827", textAlign: "left", position: "relative" }}>
              <button type="button" onClick={closeBlockIntro} style={{ position: "absolute", right: "16px", top: "12px", border: "none", background: "transparent", fontSize: "28px", cursor: "pointer", color: "#6b7280" }}>×</button>
              <div style={{ color: "#2563eb", fontWeight: "900", fontSize: "13px", letterSpacing: "1px", marginBottom: "14px" }}>BLOCK EXPLANATIONS</div>
              {blockIntro.map((explanation) => (
                <div key={explanation.key} style={{ padding: "14px 0", borderTop: "1px solid #e5e7eb" }}>
                  <div style={{ fontSize: "34px", marginBottom: "6px" }}>{explanation.icon}</div>
                  <h2 style={{ margin: "0 0 8px", fontSize: "24px" }}>{explanation.title}</h2>
                  <p style={{ margin: 0, color: "#374151", lineHeight: 1.55 }}>{explanation.text}</p>
                </div>
              ))}
              <button type="button" onClick={closeBlockIntro} style={{ marginTop: "20px", width: "100%", border: "none", borderRadius: "14px", padding: "13px", background: "#2563eb", color: "white", fontWeight: "bold", cursor: "pointer" }}>Got it</button>
            </div>
          </div>
        )}

        <div style={styles.layout}>
          <div style={styles.mainCard}>
            {!customTargets && (
              <div style={styles.lessonHeader}>
                <div style={styles.conceptBadge}>{levelInfo[level]?.concept}</div>
                <h2 style={styles.lessonTitle}>Level {level}: {levelInfo[level]?.title}</h2>
                <p style={styles.lessonGoal}>{levelInfo[level]?.goal}</p>
              </div>
            )}

            <h2>Target Melody</h2>

            <div style={styles.targetGrid}>
              <TargetTrack
                title="🎹 Piano Target"
                target={target.piano}
                activeIndex={activeIndex}
              />

              {violinUnlocked && (
                <TargetTrack
                  title="🎻 Violin Target"
                  target={target.violin}
                  activeIndex={activeIndex}
                />
              )}
            </div>

            <div
              style={{
                ...styles.instrumentPreviewGrid,
                gridTemplateColumns: violinUnlocked ? "1fr 1fr" : "1fr",
              }}
            >
              <InstrumentKeyboard
                title="🎹 Piano"
                notes={notes}
                activeNote={activeNotes.piano}
              />

              {violinUnlocked && (
                <ViolinStrings
                  title="🎻 Violin"
                  notes={notes}
                  activeNote={activeNotes.violin}
                />
              )}
            </div>

            <p style={styles.message}>{message}</p>
          </div>

          <div style={styles.panel}>
            <h2>Block Palette</h2>
            <p style={styles.smallHelp}>Drag blocks into your program.</p>

            <div style={styles.paletteList}>
              {availableBlocks.map((block, index) => (
                <DraggablePaletteBlock
                  key={`${block.label}-${index}`}
                  id={`palette-${block.label}-${index}`}
                  block={block}
                />
              ))}
            </div>

            {availableBlocks.some((block) => block.type === "function") && (
              <div style={styles.functionBox}>
                <h3>Function Builder</h3>
                <p style={styles.functionHelp}>
                  Build one short motif here. Every Call Function block plays this same motif.
                </p>

                <div style={styles.functionButtons}>
                  {notes.map((note) => (
                    <button
                      key={note}
                      style={styles.functionBtn}
                      onClick={() => addNoteToFunction(note)}
                    >
                      Add {note}
                    </button>
                  ))}
                </div>

                <div style={styles.functionPreview}>
                  {functionBlocks.length === 0
                    ? "Function is empty"
                    : functionBlocks.map((n, i) => (
                        <span key={i} style={styles.functionNote}>
                          {n}
                        </span>
                      ))}
                </div>

                <button style={styles.clearFunctionBtn} onClick={clearFunction}>
                  Clear Function
                </button>
              </div>
            )}
          </div>

          <div style={styles.programPanel}>
            <h2>My Program</h2>

            <div
              style={{
                ...styles.programColumns,
                gridTemplateColumns: violinUnlocked ? "1fr 1fr" : "1fr",
              }}
            >
              <ProgramColumn
                title="🎹 Piano Program"
                instrument="piano"
                program={programs.piano}
                notes={notes}
                setPrograms={setPrograms}
                clearProgram={clearProgram}
                updateRepeatTimes={updateRepeatTimes}
                updateNoteBlock={updateNoteBlock}
              />

              {violinUnlocked && (
                <ProgramColumn
                  title="🎻 Violin Program"
                  instrument="violin"
                  program={programs.violin}
                  notes={notes}
                  setPrograms={setPrograms}
                  clearProgram={clearProgram}
                  updateRepeatTimes={updateRepeatTimes}
                  updateNoteBlock={updateNoteBlock}
                />
              )}
            </div>

            <div style={styles.actions}>
              <button style={styles.runBtn} onClick={runProgram}>
                ▶ Run
              </button>

              <button style={styles.clearBtn} onClick={clearAllPrograms}>
                🗑 Clear All
              </button>

              <button style={styles.hintBtn} onClick={getAIHint} disabled={running || hintLoading || hintsUsed >= 3}>
                {hintLoading ? "Thinking..." : hintsUsed >= 3 ? "🤖 AI Hints Used (3/3)" : `🤖 AI Hint (${hintsUsed}/3)`}
              </button>
            </div>

            {aiHint && (
              <div style={styles.aiHintBox}>
                <strong>🤖 AI Hint</strong>
                <p style={styles.aiHintText}>{aiHint}</p>
              </div>
            )}

            <a style={styles.backLink} href="/student-tasks">
              Back to Activities
            </a>
          </div>
        </div>
      </div>

      <DragOverlay>
        {activeDrag ? (
          <div style={styles.dragOverlayBlock}>
            {activeDrag.symbol || "⬚"} {activeDrag.label || activeDrag.type}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function TargetTrack({ title, target, activeIndex }) {
  return (
    <div style={styles.targetTrack}>
      <h3>{title}</h3>

      <div style={styles.sheet}>
        {target.map((note, i) => (
          <div
            key={i}
            style={{
              ...styles.noteBubble,
              ...(activeIndex === i ? styles.activeBubble : {}),
              ...(note === REST ? styles.restBubble : {}),
            }}
          >
            <span style={styles.noteIcon}>{note === REST ? "⏸" : "♪"}</span>
            <strong>{note === REST ? "Rest" : note}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function InstrumentKeyboard({ title, notes, activeNote }) {
  return (
    <div style={styles.instrumentBox}>
      <h3>{title}</h3>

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
    </div>
  );
}

function ViolinStrings({ title, notes, activeNote }) {
  return (
    <div style={styles.instrumentBox}>
      <h3>{title}</h3>

      <div style={styles.violinBody}>
        {["G", "D", "A", "E"].map((stringNote) => (
          <div key={stringNote} style={styles.violinStringRow}>
            <span style={styles.stringLabel}>{stringNote}</span>

            <div
              style={{
                ...styles.violinString,
                ...(activeNote === stringNote ? styles.activeString : {}),
                ...(!notes.includes(stringNote) ? styles.disabledString : {}),
              }}
            />

            <span style={styles.stringLabel}>{stringNote}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function DraggablePaletteBlock({ id, block }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id,
    data: { ...block, from: "palette" },
  });

  const style = {
    ...styles.dragBlock,
    ...(block.type === "rest" ? styles.restDragBlock : {}),
    ...(block.type === "repeat" ? styles.repeatDragBlock : {}),
    ...(block.type === "function" ? styles.functionDragBlock : {}),
    ...(block.type === "note" ? styles.noteDragBlock : {}),
    opacity: isDragging ? 0.35 : 1,
  };

  return (
    <button ref={setNodeRef} style={style} {...listeners} {...attributes}>
      {block.symbol} {block.label}
    </button>
  );
}

function DroppableArea({ instrument, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id: `program-${instrument}`,
    data: {
      instrument,
      containerId: "program-root",
    },
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        ...styles.dropZone,
        ...(isOver ? styles.dropZoneActive : {}),
      }}
    >
      {children}
    </div>
  );
}

function ProgramColumn({
  title,
  instrument,
  program,
  notes,
  setPrograms,
  clearProgram,
  updateRepeatTimes,
  updateNoteBlock,
}) {
  return (
    <div style={styles.programColumn}>
      <div style={styles.programColumnHeader}>
        <h3>{title}</h3>

        <button
          style={styles.smallClearBtn}
          onClick={() => clearProgram(instrument)}
        >
          Clear
        </button>
      </div>

      <DroppableArea instrument={instrument}>
        {program.length === 0 ? (
          <p style={styles.emptyProgram}>Drop blocks here.</p>
        ) : (
          program.map((block) => (
            <ProgramBlock
              key={block.id}
              block={block}
              instrument={instrument}
              notes={notes}
              setPrograms={setPrograms}
              updateRepeatTimes={updateRepeatTimes}
              updateNoteBlock={updateNoteBlock}
            />
          ))
        )}
      </DroppableArea>

      <TrashZone instrument={instrument} />
    </div>
  );
}

function TrashZone({ instrument }) {
  const { setNodeRef, isOver } = useDroppable({ id: `trash-zone-${instrument}` });
  return (
    <div ref={setNodeRef} style={{ ...styles.trashZone, ...(isOver ? styles.trashZoneActive : {}) }}>
      🗑 Drag a program block here, or drag it outside this program, to remove it.
    </div>
  );
}

function ProgramBlock({
  block,
  instrument,
  notes,
  setPrograms,
  updateRepeatTimes,
  updateNoteBlock,
}) {
  const updateInstrument = (updater) => {
    setPrograms((prev) => ({
      ...prev,
      [instrument]: updater(prev[instrument]),
    }));
  };

  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging } = useDraggable({
    id: `program-${instrument}-${block.id}`,
    data: { ...block, from: "program", blockId: block.id, instrument },
  });

  const { setNodeRef: setDroppableRef, isOver } = useDroppable({
    id: `program-drop-${instrument}-${block.id}`,
    data: { type: "program-block", blockId: block.id, instrument },
  });

  const setBlockRefs = (node) => {
    setDraggableRef(node);
    setDroppableRef(node);
  };

  const dragStyle = {
    opacity: isDragging ? 0.35 : 1,
    outline: isOver ? "2px solid #8b5cf6" : "none",
    boxShadow: isOver ? "0 0 0 4px rgba(139,92,246,.16)" : undefined,
  };

  const dragHandle = (
    <span style={styles.dragHandle} title="Drag block" {...listeners} {...attributes}>☰</span>
  );

  if (block.type === "repeat") {
    return (
      <div ref={setBlockRefs} style={{ ...styles.programRepeatBlock, ...dragStyle }}>
        <div style={styles.repeatHeader}>
          {dragHandle}
          🔁 Repeat{" "}
          <input
            type="number"
            min="1"
            max="50"
            value={block.times ?? ""}
            onChange={(e) =>
              updateInstrument((prev) =>
                updateRepeatTimes(prev, block.id, e.target.value)
              )
            }
            onBlur={(e) =>
              updateInstrument((prev) =>
                updateRepeatTimes(prev, block.id, e.target.value, true)
              )
            }
            style={styles.repeatInputInline}
          />{" "}
          times
        </div>

        <RepeatDropZone id={block.id} instrument={instrument}>
          {block.body.length === 0 ? (
            <p style={styles.emptyProgram}>Drop blocks inside repeat.</p>
          ) : (
            block.body.map((inner) => (
              <ProgramBlock
                key={inner.id}
                block={inner}
                instrument={instrument}
                notes={notes}
                setPrograms={setPrograms}
                updateRepeatTimes={updateRepeatTimes}
                updateNoteBlock={updateNoteBlock}
              />
            ))
          )}
        </RepeatDropZone>
      </div>
    );
  }

  if (block.type === "function") {
    return (
      <div ref={setBlockRefs} style={{ ...styles.functionProgramBlock, ...dragStyle }}>
        {dragHandle} 🧩 Call Function
      </div>
    );
  }

  if (block.type === "rest") {
    return <div ref={setBlockRefs} style={{ ...styles.restProgramBlock, ...dragStyle }}>{dragHandle} ⏸ Rest / Wait</div>;
  }

  return (
    <div ref={setBlockRefs} style={{ ...styles.programBlock, ...dragStyle }}>
      {dragHandle}
      <span>{block.symbol} Play</span>

      <select
        value={block.note}
        onChange={(e) =>
          updateInstrument((prev) =>
            updateNoteBlock(prev, block.id, e.target.value)
          )
        }
        style={styles.noteSelect}
      >
        {notes.map((note) => (
          <option key={note} value={note}>
            {note}
          </option>
        ))}
      </select>
    </div>
  );
}

function RepeatDropZone({ id, instrument, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: {
      instrument,
      containerId: id,
    },
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        ...styles.repeatDropZone,
        ...(isOver ? styles.dropZoneActive : {}),
      }}
    >
      {children}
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
  lockedLevelBtn: {
    opacity: 0.45,
    cursor: "not-allowed",
    background: "#9ca3af",
    color: "#374151",
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "1fr 320px 620px",
    gap: "24px",
    alignItems: "flex-start",
  },
  lessonHeader: {
    marginBottom: "20px",
    padding: "16px",
    borderRadius: "18px",
    background: "#f8fafc",
    border: "1px solid #dbeafe",
  },
  conceptBadge: {
    display: "inline-block",
    padding: "6px 10px",
    borderRadius: "999px",
    background: "#dbeafe",
    color: "#1e40af",
    fontSize: "13px",
    fontWeight: "900",
    marginBottom: "8px",
  },
  lessonTitle: {
    margin: "0 0 8px",
    fontSize: "25px",
  },
  lessonGoal: {
    margin: 0,
    color: "#475569",
    lineHeight: 1.5,
    fontWeight: "600",
  },
  mainCard: {
    background: "white",
    padding: "28px",
    borderRadius: "24px",
    boxShadow: "0 15px 35px rgba(0,0,0,0.12)",
    textAlign: "center",
  },
  targetGrid: {
    display: "grid",
    gap: "18px",
  },
  targetTrack: {
    background: "#f8fafc",
    padding: "16px",
    borderRadius: "18px",
    border: "2px solid #e0e7ff",
  },
  sheet: {
    display: "flex",
    justifyContent: "center",
    gap: "12px",
    flexWrap: "wrap",
    background: "#f8fafc",
    padding: "18px",
    borderRadius: "18px",
    border: "2px dashed #c7d2fe",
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
  restBubble: {
    background: "#e2e8f0",
    color: "#334155",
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
  instrumentPreviewGrid: {
    display: "grid",
    gap: "16px",
    marginTop: "24px",
  },
  instrumentBox: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
    padding: "14px",
  },
  piano: {
    display: "flex",
    justifyContent: "center",
    gap: "3px",
    marginTop: "12px",
  },
  whiteKey: {
    width: "38px",
    height: "140px",
    background: "white",
    border: "2px solid #111827",
    borderRadius: "0 0 10px 10px",
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "center",
    paddingBottom: "10px",
    fontWeight: "bold",
    fontSize: "15px",
    transition: "all 0.18s ease",
    boxShadow: "0 5px 0 #d1d5db",
  },
  activeKey: {
    background: "#93c5fd",
    transform: "translateY(6px)",
    boxShadow: "0 0 25px rgba(37,99,235,0.7)",
  },
  disabledKey: {
    opacity: 0.35,
  },
  violinBody: {
    background: "linear-gradient(135deg, #7c2d12, #451a03)",
    borderRadius: "80px",
    padding: "24px 18px",
    minHeight: "140px",
    display: "grid",
    gap: "18px",
    boxShadow: "inset 0 0 20px rgba(0,0,0,0.35)",
  },
  violinStringRow: {
    display: "grid",
    gridTemplateColumns: "24px 1fr 24px",
    alignItems: "center",
    gap: "8px",
  },
  violinString: {
    height: "4px",
    background: "#f8fafc",
    borderRadius: "999px",
    boxShadow: "0 0 8px rgba(255,255,255,0.5)",
    transition: "all 0.2s ease",
  },
  activeString: {
    height: "7px",
    background: "#facc15",
    boxShadow: "0 0 18px rgba(250,204,21,0.9)",
    transform: "scaleX(1.03)",
  },
  disabledString: {
    opacity: 0.35,
  },
  stringLabel: {
    color: "white",
    fontWeight: "bold",
    fontSize: "14px",
    textAlign: "center",
  },
  panel: {
    background: "white",
    padding: "25px",
    borderRadius: "24px",
    boxShadow: "0 15px 35px rgba(0,0,0,0.12)",
  },
  programPanel: {
    background: "white",
    padding: "25px",
    borderRadius: "24px",
    boxShadow: "0 15px 35px rgba(0,0,0,0.12)",
  },
  smallHelp: {
    color: "#6b7280",
    marginTop: "-8px",
  },
  paletteList: {
    display: "grid",
    gap: "12px",
    marginBottom: "20px",
  },
  dragBlock: {
    width: "100%",
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "13px",
    borderRadius: "14px",
    cursor: "grab",
    fontWeight: "bold",
    textAlign: "left",
    boxShadow: "0 5px 0 #1d4ed8",
    touchAction: "none",
  },
  restDragBlock: {
    background: "#64748b",
    boxShadow: "0 5px 0 #334155",
  },
  repeatDragBlock: {
    background: "#f97316",
    boxShadow: "0 5px 0 #c2410c",
  },
  functionDragBlock: {
    background: "#7c3aed",
    boxShadow: "0 5px 0 #5b21b6",
  },
  functionBox: {
    background: "#eef2ff",
    border: "1px solid #c7d2fe",
    padding: "15px",
    borderRadius: "16px",
    marginTop: "20px",
  },
  functionHelp: {
    margin: "-4px 0 12px",
    color: "#5b21b6",
    fontSize: "13px",
    lineHeight: 1.4,
    fontWeight: "600",
  },
  functionButtons: {
    display: "grid",
    gap: "8px",
    marginBottom: "12px",
  },
  functionBtn: {
    background: "#7c3aed",
    color: "white",
    border: "none",
    padding: "10px",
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
  functionNote: {
    background: "#dbeafe",
    color: "#1e40af",
    padding: "8px 10px",
    borderRadius: "999px",
    fontWeight: "bold",
  },
  clearFunctionBtn: {
    width: "100%",
    background: "#6b7280",
    color: "white",
    border: "none",
    padding: "10px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  programColumns: {
    display: "grid",
    gap: "16px",
  },
  programColumn: {
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    borderRadius: "18px",
    padding: "14px",
  },
  programColumnHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
  },
  smallClearBtn: {
    background: "#ef4444",
    color: "white",
    border: "none",
    padding: "7px 10px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  dropZone: {
    minHeight: "430px",
    background: "#f9fafb",
    border: "2px dashed #cbd5e1",
    borderRadius: "16px",
    padding: "16px",
    marginBottom: "20px",
  },
  dropZoneActive: {
    background: "#dbeafe",
    borderColor: "#2563eb",
  },
  emptyProgram: {
    color: "#6b7280",
    textAlign: "center",
    fontWeight: "bold",
  },
  programBlock: {
    background: "#dbeafe",
    color: "#1e40af",
    padding: "10px 12px",
    borderRadius: "12px",
    marginBottom: "10px",
    fontWeight: "bold",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "10px",
  },
  noteSelect: {
    padding: "6px 10px",
    borderRadius: "8px",
    border: "1px solid #2563eb",
    fontWeight: "bold",
    background: "white",
    color: "#1e40af",
  },
  restProgramBlock: {
    background: "#e2e8f0",
    color: "#334155",
    padding: "10px 12px",
    borderRadius: "12px",
    marginBottom: "10px",
    fontWeight: "bold",
  },
  functionProgramBlock: {
    background: "#ede9fe",
    color: "#5b21b6",
    padding: "10px 12px",
    borderRadius: "12px",
    marginBottom: "10px",
    fontWeight: "bold",
  },
  programRepeatBlock: {
    background: "#fff7ed",
    borderLeft: "7px solid #f97316",
    borderRadius: "14px",
    padding: "12px",
    marginBottom: "12px",
  },
  repeatHeader: {
    color: "#9a3412",
    fontWeight: "bold",
    marginBottom: "10px",
  },
  repeatInputInline: {
    width: "60px",
    padding: "4px",
    borderRadius: "6px",
    border: "1px solid #f97316",
    fontWeight: "bold",
    textAlign: "center",
  },
  repeatDropZone: {
    minHeight: "70px",
    background: "white",
    border: "2px dashed #fdba74",
    borderRadius: "12px",
    padding: "12px",
    marginLeft: "14px",
  },
  actions: {
    display: "flex",
    gap: "10px",
    marginTop: "18px",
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
  hintBtn: {
    flex: 1,
    background: "#7c3aed",
    color: "white",
    border: "none",
    padding: "13px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  aiHintBox: {
    marginTop: "-6px",
    marginBottom: "18px",
    padding: "13px",
    borderRadius: "14px",
    background: "#f5f3ff",
    border: "1px solid #c4b5fd",
    color: "#4c1d95",
  },
  aiHintText: {
    margin: "6px 0 0",
    lineHeight: 1.45,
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
  dragPreview: {
    position: "fixed",
    left: "20px",
    bottom: "20px",
    background: "#111827",
    color: "white",
    padding: "12px 16px",
    borderRadius: "12px",
    fontWeight: "bold",
    pointerEvents: "none",
    zIndex: 9999,
  },
  unlockOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(15, 23, 42, 0.72)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 99999,
    overflow: "hidden",
  },
  unlockCard: {
    position: "relative",
    overflow: "hidden",
    background: "linear-gradient(135deg, #7c3aed, #2563eb, #0ea5e9)",
    color: "white",
    padding: "44px",
    borderRadius: "32px",
    textAlign: "center",
    boxShadow: "0 30px 80px rgba(0,0,0,0.45)",
    animation: "unlockPop 0.75s ease",
    minWidth: "360px",
  },
  shineEffect: {
    position: "absolute",
    top: 0,
    left: "-120%",
    width: "80%",
    height: "100%",
    background:
      "linear-gradient(120deg, transparent, rgba(255,255,255,0.45), transparent)",
    animation: "shine 1.4s ease 0.4s",
  },
  unlockIcon: {
    fontSize: "82px",
    marginBottom: "10px",
  },
  unlockTitle: {
    fontSize: "38px",
    margin: "8px 0",
  },
  unlockText: {
    fontSize: "18px",
    opacity: 0.95,
  },
  confettiBox: {
    position: "absolute",
    inset: 0,
    pointerEvents: "none",
  },
  confetti: {
    position: "absolute",
    top: "-40px",
    fontSize: "32px",
    animation: "confettiFall 2.6s ease-in forwards",
  },
  dragHandle: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: "24px", height: "24px", marginRight: "8px", borderRadius: "7px", background: "rgba(255,255,255,.45)", cursor: "grab", userSelect: "none", touchAction: "none", flexShrink: 0 },
  trashZone: { marginTop: "12px", marginBottom: "18px", padding: "13px", borderRadius: "14px", border: "2px dashed rgba(239,68,68,.55)", background: "#fee2e2", color: "#991b1b", textAlign: "center", fontWeight: "bold", fontSize: "14px" },
  trashZoneActive: { background: "#fecaca", borderColor: "#ef4444", color: "#7f1d1d" },
  dragOverlayBlock: { background: "#111827", color: "white", padding: "12px 16px", borderRadius: "12px", fontWeight: "bold", boxShadow: "0 12px 30px rgba(0,0,0,.35)", pointerEvents: "none", maxWidth: "260px", whiteSpace: "nowrap" },
};
