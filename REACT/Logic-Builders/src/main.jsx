import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import "./App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Login from "./Login.jsx";
import StudentHome from "./StudentHome.jsx";
import TeacherDashboard from "./TeacherDashboard.jsx";
import Register from "./Register.jsx";
import Maze from "./Maze.jsx";
import ArtistGame from "./ArtistGame.jsx";
import MinerGame from "./MinerGame.jsx";
import MinerBuilder from "./MinerBuilder.jsx";
import AdminDashboard from "./AdminDashboard.jsx";
import TeacherClasses from "./TeacherClasses.jsx";
import StudentClasses from "./StudentClasses.jsx";
import StudentTasks from "./StudentTasks.jsx";
import TeacherProgress from "./TeacherProgress.jsx";
import MusicGame from "./MusicGame.jsx";
import ShooterGame from "./ShooterGame.jsx";
import MazeBuilder from "./MazeBuilder.jsx";
import ArtistBuilder from "./ArtistBuilder";
import MusicBuilder from "./MusicBuilder";
import ShooterBuilder from "./ShooterBuilder";
import CodeQuestGame from "./CodeQuestGame";
import CodeQuestBuilder from "./CodeQuestBuilder";
import TeacherAnnouncements from "./TeacherAnnouncements.jsx";
import StudentAnnouncements from "./StudentAnnouncements.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route path="/student" element={<StudentHome />} />
      <Route path="/student-classes" element={<StudentClasses />} />
      <Route path="/student-tasks" element={<StudentTasks />} />
      <Route
        path="/student-announcements"
        element={<StudentAnnouncements />}
      />

      <Route
        path="/teacher-dashboard"
        element={<TeacherDashboard />}
      />
      <Route
        path="/teacher-classes"
        element={<TeacherClasses />}
      />
      <Route
        path="/teacher-progress"
        element={<TeacherProgress />}
      />
      <Route
        path="/teacher-announcements"
        element={<TeacherAnnouncements />}
      />

      <Route path="/admin-dashboard" element={<AdminDashboard />} />

      <Route path="/maze" element={<Maze />} />
      <Route path="/artist-game" element={<ArtistGame />} />
      <Route path="/miner-game" element={<MinerGame />} />
      <Route path="/music-game" element={<MusicGame />} />
      <Route path="/shooter-game" element={<ShooterGame />} />
      <Route path="/code-quest" element={<CodeQuestGame />} />
      <Route path="/code-quest-game" element={<CodeQuestGame />} />

      <Route path="/maze-builder" element={<MazeBuilder />} />
      <Route path="/miner-builder" element={<MinerBuilder />} />
      <Route path="/artist-builder" element={<ArtistBuilder />} />
      <Route path="/music-builder" element={<MusicBuilder />} />
      <Route path="/shooter-builder" element={<ShooterBuilder />} />
      <Route
        path="/code-quest-builder"
        element={<CodeQuestBuilder />}
      />
    </Routes>
  </BrowserRouter>
);
