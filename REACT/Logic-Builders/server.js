import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const HINT_MODEL = process.env.OPENAI_HINT_MODEL || "gpt-5.6-luna";
const MAX_HINTS = 3;

const GAME_ALIASES = {
  maze: "maze",
  artist: "artist",
  music: "music",
  miner: "miner",
  shooter: "shooter",
  "target shooter": "shooter",
  "target-shooter": "shooter",
};

const safeJson = (value, maxChars = 10000) => {
  try {
    const text = JSON.stringify(value ?? null);
    if (text.length <= maxChars) return text;
    return `${text.slice(0, maxChars)}...`;
  } catch {
    return "unavailable";
  }
};

const normalizeGame = (value) =>
  GAME_ALIASES[String(value || "").trim().toLowerCase()] || "";

const clampHintNumber = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.max(1, Math.min(Math.round(number), MAX_HINTS));
};

const flattenBlocks = (value, result = []) => {
  if (Array.isArray(value)) {
    value.forEach((item) => flattenBlocks(item, result));
    return result;
  }

  if (!value || typeof value !== "object") return result;

  if (typeof value.type === "string") {
    result.push(value);
  }

  [
    "body",
    "thenBody",
    "elseBody",
    "notes",
    "program",
    "programs",
    "piano",
    "violin",
    "functionBlocks",
  ].forEach((key) => {
    if (value[key] !== undefined) flattenBlocks(value[key], result);
  });

  return result;
};

const countType = (blocks, type) =>
  flattenBlocks(blocks).filter((block) => block.type === type).length;

const hasType = (blocks, type) => countType(blocks, type) > 0;

const getHintStrengthInstruction = (hintNumber) => {
  if (hintNumber === 1) {
    return `
HINT LEVEL 1 — gentle Socratic hint:
- Point out ONE thing the student should notice.
- Prefer a question or observation.
- Do not give parameter values or an exact block arrangement.
- Mention a block name only if necessary.
`;
  }

  if (hintNumber === 2) {
    return `
HINT LEVEL 2 — more specific:
- Name the most relevant programming concept or block.
- Explain where in the student's approach it may help.
- Do not give the exact sequence of blocks.
- Do not give the complete numeric answer.
`;
  }

  return `
HINT LEVEL 3 — strong guidance, still not a solution:
- Tell the student what PART of the program to change and WHY.
- You may name one or two relevant blocks and what role they should play.
- Do not provide a complete block sequence.
- Do not provide every needed angle, note, coordinate, direction or repetition count.
`;
};

const commonTutorRules = `
You are the adaptive AI tutor inside Logic Builders, a beginner block-based programming platform.

Your job is to help the student reason, not solve the level for them.

STRICT RULES:
- Answer in Greek.
- Return exactly ONE short hint, normally 1-2 sentences.
- No Markdown lists.
- Never reveal the complete solution.
- Never output an ordered full block sequence.
- Never reproduce all target values, coordinates, notes, angles or movements needed to finish the level.
- Base the hint on the student's CURRENT blocks, CURRENT game state and last game message.
- If the student's idea is already good, help them refine it rather than suggesting an unrelated strategy.
- If their program is longer than the efficient target, prioritize abstraction (Repeat, condition, function, loop) when appropriate.
- Be encouraging but concise.
`;

const buildMazeAnalysis = ({ blocks, blocksUsed, optimalBlocks, lastMessage, mapInfo }) => {
  const available = mapInfo?.availableBlocks || [];
  const moveCount = countType(blocks, "moveForward");
  const repeatCount = countType(blocks, "repeatUntilGoal");
  const ifCount = countType(blocks, "ifPath");
  const ifElseCount = countType(blocks, "ifElse");
  const hitWall = /wall|τοίχ/i.test(String(lastMessage || ""));
  const tooLong =
    Number.isFinite(Number(blocksUsed)) &&
    Number.isFinite(Number(optimalBlocks)) &&
    Number(blocksUsed) > Number(optimalBlocks);

  const observations = [];

  if (hitWall) {
    observations.push("Η τελευταία εκτέλεση έδειξε ότι το robot χτύπησε σε τοίχο.");
  }

  if (
    moveCount >= 3 &&
    repeatCount === 0 &&
    available.includes("repeatUntilGoal")
  ) {
    observations.push(
      "Υπάρχουν αρκετά Move Forward αλλά δεν χρησιμοποιείται Repeat Until Goal."
    );
  }

  if (
    hitWall &&
    available.includes("ifPath") &&
    ifCount === 0 &&
    ifElseCount === 0
  ) {
    observations.push(
      "Υπάρχει διαθέσιμος έλεγχος διαδρομής, αλλά το πρόγραμμα δεν ελέγχει ακόμα αν υπάρχει ανοιχτό μονοπάτι."
    );
  }

  if (tooLong) {
    observations.push(
      `Το πρόγραμμα χρησιμοποιεί ${blocksUsed} source blocks ενώ ο στόχος αποδοτικότητας είναι περίπου ${optimalBlocks}.`
    );
  }

  observations.push(
    `Το robot είναι στο ${safeJson(mapInfo?.player)} και κοιτάζει ${mapInfo?.facing || "άγνωστη κατεύθυνση"}.`
  );

  return observations.join(" ");
};

const buildArtistAnalysis = ({ blocks, blocksUsed, optimalBlocks, lastMessage, mapInfo }) => {
  const allowed = mapInfo?.allowedBlocks || [];
  const targetSegments = Array.isArray(mapInfo?.targetSegments)
    ? mapInfo.targetSegments.length
    : 0;

  const repeatCount = countType(blocks, "repeat");
  const moveCount = countType(blocks, "moveForward");
  const penDownCount = countType(blocks, "penDown");
  const penUpCount = countType(blocks, "penUp");
  const turnCount =
    countType(blocks, "turnLeft") + countType(blocks, "turnRight");

  const observations = [];

  if (penDownCount === 0) {
    observations.push("Δεν υπάρχει Pen Down, άρα οι κινήσεις μπορεί να μη σχεδιάζουν γραμμή.");
  }

  if (
    targetSegments >= 4 &&
    moveCount >= 3 &&
    repeatCount === 0 &&
    allowed.includes("repeat")
  ) {
    observations.push(
      "Το σχήμα έχει επαναλαμβανόμενα τμήματα αλλά δεν χρησιμοποιείται Repeat."
    );
  }

  if (turnCount === 0 && targetSegments > 1) {
    observations.push(
      "Το target αποτελείται από περισσότερα από ένα τμήματα, αλλά το πρόγραμμα δεν αλλάζει κατεύθυνση."
    );
  }

  if (penUpCount === 0 && /pen up|χωρίς να σχεδιά/i.test(String(mapInfo?.goal || ""))) {
    observations.push(
      "Ο στόχος φαίνεται να απαιτεί μετακίνηση χωρίς σχεδίαση, αλλά δεν χρησιμοποιείται Pen Up."
    );
  }

  if (
    Number.isFinite(Number(blocksUsed)) &&
    Number.isFinite(Number(optimalBlocks)) &&
    Number(blocksUsed) > Number(optimalBlocks)
  ) {
    observations.push(
      `Η λύση έχει ${blocksUsed} source blocks ενώ η αποδοτική λύση είναι περίπου ${optimalBlocks}.`
    );
  }

  if (/outside|canvas|εκτός/i.test(String(lastMessage || ""))) {
    observations.push("Η τελευταία εκτέλεση βγήκε έξω από τον καμβά.");
  } else if (/not quite|compare|❌/i.test(String(lastMessage || ""))) {
    observations.push("Η τελευταία ζωγραφιά δεν ταίριαξε με το target preview.");
  }

  return observations.join(" ");
};

const buildMusicAnalysis = ({ blocks, blocksUsed, optimalBlocks, lastMessage, mapInfo }) => {
  const repeatCount = countType(blocks, "repeat");
  const functionCount = countType(blocks, "function");
  const restCount = countType(blocks, "rest");
  const available = mapInfo?.availableBlocks || [];

  const piano = Array.isArray(mapInfo?.pianoProgramExpanded)
    ? mapInfo.pianoProgramExpanded
    : [];
  const violin = Array.isArray(mapInfo?.violinProgramExpanded)
    ? mapInfo.violinProgramExpanded
    : [];
  const target = Array.isArray(mapInfo?.targetMelody)
    ? mapInfo.targetMelody
    : [];

  const producedCount = piano.length + violin.length;
  const observations = [];

  if (
    producedCount > 4 &&
    repeatCount === 0 &&
    available.includes("repeat")
  ) {
    observations.push(
      "Η μελωδία έχει αρκετά γεγονότα αλλά το πρόγραμμα δεν χρησιμοποιεί Repeat."
    );
  }

  if (
    Number.isFinite(Number(blocksUsed)) &&
    Number.isFinite(Number(optimalBlocks)) &&
    Number(blocksUsed) > Number(optimalBlocks) &&
    available.includes("function") &&
    functionCount === 0
  ) {
    observations.push(
      "Υπάρχει διαθέσιμη Function και το πρόγραμμα είναι μεγαλύτερο από τον στόχο αποδοτικότητας."
    );
  }

  if (
    target.some((item) => String(item).toLowerCase().includes("rest")) &&
    restCount === 0
  ) {
    observations.push("Το target περιέχει παύση αλλά δεν υπάρχει Rest στο πρόγραμμα.");
  }

  if (producedCount !== target.length && target.length > 0) {
    observations.push(
      `Το εκτελεσμένο πρόγραμμα παράγει ${producedCount} μουσικά γεγονότα ενώ το target έχει ${target.length}.`
    );
  }

  if (mapInfo?.violinUnlocked && violin.length === 0) {
    observations.push(
      "Το violin είναι διαθέσιμο αλλά δεν χρησιμοποιείται στο τωρινό πρόγραμμα."
    );
  }

  if (/wrong|not|❌|λάθος/i.test(String(lastMessage || ""))) {
    observations.push("Η τελευταία εκτέλεση δεν ταίριαξε με τη ζητούμενη μελωδία.");
  }

  return observations.join(" ");
};

const buildMinerAnalysis = ({ blocks, blocksUsed, optimalBlocks, lastMessage, mapInfo }) => {
  const available = mapInfo?.allowedBlocks || [];
  const repeatCount = countType(blocks, "repeat");
  const ifElseCount = countType(blocks, "ifelse");
  const pickupCount = countType(blocks, "pickup");
  const shovelCount = countType(blocks, "shovel");
  const moveCount = countType(blocks, "move");

  const hiddenCount = Object.keys(mapInfo?.hiddenItems || {}).length;
  const remainingDiamondCount = Object.values(mapInfo?.diamonds || {}).reduce(
    (sum, value) => sum + Number(value || 0),
    0
  );
  const remainingGravelCount = Object.values(mapInfo?.gravel || {}).reduce(
    (sum, value) => sum + Number(value || 0),
    0
  );

  const observations = [];

  if (
    hiddenCount > 0 &&
    available.includes("ifelse") &&
    ifElseCount === 0
  ) {
    observations.push(
      "Το level περιέχει κρυφά υλικά, αλλά το πρόγραμμα δεν χρησιμοποιεί If / Else για να ξεχωρίζει diamond από gravel."
    );
  }

  if (remainingDiamondCount > 0 && pickupCount === 0) {
    observations.push("Υπάρχουν diamonds που απομένουν αλλά δεν χρησιμοποιείται Pick Up.");
  }

  if (remainingGravelCount > 0 && shovelCount === 0) {
    observations.push("Υπάρχει gravel που απομένει αλλά δεν χρησιμοποιείται Shovel.");
  }

  if (
    moveCount >= 3 &&
    repeatCount === 0 &&
    available.includes("repeat")
  ) {
    observations.push(
      "Υπάρχουν πολλές κινήσεις και είναι διαθέσιμο Repeat, αλλά δεν χρησιμοποιείται."
    );
  }

  if (/gravel.*pick|Pick Up/i.test(String(lastMessage || ""))) {
    observations.push("Η τελευταία αποτυχία χρησιμοποίησε Pick Up πάνω σε gravel.");
  }

  if (/diamond.*shovel|Shovel/i.test(String(lastMessage || ""))) {
    observations.push("Η τελευταία αποτυχία χρησιμοποίησε Shovel πάνω σε diamond.");
  }

  if (
    Number.isFinite(Number(blocksUsed)) &&
    Number.isFinite(Number(optimalBlocks)) &&
    Number(blocksUsed) > Number(optimalBlocks)
  ) {
    observations.push(
      `Το πρόγραμμα έχει ${blocksUsed} source blocks ενώ ο στόχος είναι περίπου ${optimalBlocks}.`
    );
  }

  return observations.join(" ");
};

const buildShooterAnalysis = ({ blocks, blocksUsed, optimalBlocks, lastMessage, mapInfo }) => {
  const angleCount = countType(blocks, "angle");
  const shootCount = countType(blocks, "shoot");
  const repeatCount = countType(blocks, "repeat");
  const whileCount = countType(blocks, "while");
  const moveCount = countType(blocks, "move");
  const renderCount = countType(blocks, "render");
  const allowed = mapInfo?.allowedBlocks || [];

  const observations = [];

  if (shootCount > 0 && angleCount === 0) {
    observations.push("Το πρόγραμμα πυροβολεί χωρίς Set Angle.");
  }

  if (
    mapInfo?.movingEnemy &&
    mapInfo?.allowWhile &&
    whileCount === 0 &&
    repeatCount === 0
  ) {
    observations.push(
      "Ο enemy κινείται και είναι διαθέσιμη επανάληψη/While, αλλά το πρόγραμμα δεν παρακολουθεί επαναλαμβανόμενα τον στόχο."
    );
  }

  if (
    allowed.includes("render") &&
    renderCount === 0 &&
    mapInfo?.movingEnemy
  ) {
    observations.push(
      "Το Render Ray είναι διαθέσιμο για μέτρηση του στόχου, αλλά δεν χρησιμοποιείται."
    );
  }

  if (/enemy hit|dodge|💀/i.test(String(lastMessage || "")) && moveCount === 0) {
    observations.push(
      "Η τελευταία αποτυχία ήταν από χτύπημα του enemy και το πρόγραμμα δεν περιέχει Move για αποφυγή."
    );
  }

  if (mapInfo?.renderBeam?.active && !mapInfo?.renderBeam?.locked) {
    observations.push("Το Render Ray είναι ενεργό αλλά δεν έχει κλειδώσει πάνω στον στόχο.");
  }

  if (
    Number.isFinite(Number(blocksUsed)) &&
    Number.isFinite(Number(optimalBlocks)) &&
    Number(blocksUsed) > Number(optimalBlocks)
  ) {
    observations.push(
      `Το πρόγραμμα έχει ${blocksUsed} source blocks ενώ ο στόχος είναι περίπου ${optimalBlocks}.`
    );
  }

  return observations.join(" ");
};

const GAME_TUTORS = {
  maze: {
    focus: `
MAZE TUTOR:
Focus on sequencing, direction, wall/path reasoning, Repeat Until Goal, If Path and If / Else.
Treat the robot's facing direction as important.
If the robot hits a wall, help the student reason about turning or checking a path before moving.
If movements repeat, prefer loops over copying commands.
`,
    analyze: buildMazeAnalysis,
  },

  artist: {
    focus: `
ARTIST TUTOR:
Focus on geometry, distance, turning angle, Pen Up / Pen Down, color and Repeat.
Help the student compare the structure of their drawing with the target.
For repeated polygons or rays, encourage recognizing a repeated movement-turn pattern.
Never give every exact angle/distance needed for the finished drawing.
`,
    analyze: buildArtistAnalysis,
  },

  music: {
    focus: `
MUSIC TUTOR:
Focus on sequence, repeated musical patterns, rests, functions and instrument separation.
Help the student compare the structure and length of their melody with the target.
If a pattern repeats, encourage Repeat or Function.
Do not reproduce the complete target melody as the answer.
`,
    analyze: buildMusicAnalysis,
  },

  miner: {
    focus: `
MINER TUTOR:
Focus on navigation, Pick Up, Shovel, Repeat, If / Else, hidden materials and Count With when available.
Diamond requires Pick Up. Gravel requires Shovel.
For hidden materials, guide the student toward conditional reasoning rather than guessing.
Do not give the full path through the cave.
`,
    analyze: buildMinerAnalysis,
  },

  shooter: {
    focus: `
TARGET SHOOTER TUTOR:
Focus on aiming angle, shot range, repeated shooting, movement/dodging, While True and Render Ray.
Render Ray is a sensor: it can help determine range, while Set Angle controls aiming.
For moving enemies, encourage sensing/repeating rather than assuming the target stays still.
Do not give the exact final block sequence or every exact angle/range required.
`,
    analyze: buildShooterAnalysis,
  },
};

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    message: "AI tutor server is running",
    model: HINT_MODEL,
    tutorVersion: 2,
  });
});

app.post("/api/ai/hint", async (req, res) => {
  try {
    const {
      game: rawGame,
      level,
      title,
      blocks,
      blocksUsed,
      optimalBlocks,
      currentPosition,
      collected,
      target,
      lastMessage,
      mapInfo,
      hintNumber: rawHintNumber,
      previousHint,
    } = req.body || {};

    const game = normalizeGame(rawGame);
    const hintNumber = clampHintNumber(rawHintNumber);

    if (!game || !GAME_TUTORS[game]) {
      return res.status(400).json({
        error: "Unsupported game for AI hints",
      });
    }

    if (!Array.isArray(blocks) && (typeof blocks !== "object" || blocks === null)) {
      return res.status(400).json({
        error: "Missing student program",
      });
    }

    const tutor = GAME_TUTORS[game];

    const diagnosis = tutor.analyze({
      blocks,
      blocksUsed,
      optimalBlocks,
      currentPosition,
      collected,
      target,
      lastMessage,
      mapInfo,
    });

    const response = await client.responses.create({
      model: HINT_MODEL,
      reasoning: { effort: "none" },
      input: [
        {
          role: "system",
          content: `${commonTutorRules}
${tutor.focus}
${getHintStrengthInstruction(hintNumber)}`,
        },
        {
          role: "user",
          content: `
GAME STATE
Game: ${game}
Level: ${level}
Title: ${title || game}
Hint requested: ${hintNumber} of ${MAX_HINTS}
Student source blocks: ${safeJson(blocks)}
Blocks used: ${blocksUsed ?? "unknown"}
Efficient source-block target: ${optimalBlocks ?? "unknown"}
Current position/state: ${safeJson(currentPosition)}
Collected/progress: ${safeJson(collected)}
Target summary: ${safeJson(target)}
Last game message: ${lastMessage || "none"}
Previous AI hint on this level: ${previousHint || "none"}
Detailed game context: ${safeJson(mapInfo)}

RULE-BASED DIAGNOSIS
${diagnosis || "No strong rule-based issue detected. Inspect the student's program and game state."}

Generate the next pedagogically useful hint.
Do not repeat the previous hint with different wording.
`,
        },
      ],
      max_output_tokens: 180,
    });

    const hint = String(response.output_text || "").trim();

    if (!hint) {
      return res.status(500).json({
        error: "AI returned an empty hint",
      });
    }

    res.json({
      hint,
      hintNumber,
      tutorVersion: 2,
    });
  } catch (error) {
    console.error("AI hint error:", error);

    const status = Number(error?.status) || 500;

    res.status(status >= 400 && status < 600 ? status : 500).json({
      error:
        status === 429
          ? "Το AI έχει προσωρινά φτάσει το όριο χρήσης. Δοκίμασε ξανά σε λίγο."
          : "Δεν μπόρεσα να δημιουργήσω AI hint αυτή τη στιγμή.",
    });
  }
});

const PORT = Number(process.env.PORT) || 5000;

app.listen(PORT, () => {
  console.log(`AI tutor server running on port ${PORT}`);
  console.log(`Hint model: ${HINT_MODEL}`);
});
