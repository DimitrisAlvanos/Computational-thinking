import { useState } from "react";
import { auth, db } from "./firebase";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");

  const handleRegister = async () => {
    if (!name || !email || !password) {
      setStatus("⚠ Fill all fields");
      return;
    }

    try {
      // 1️⃣ Create user in Authentication
      const userCred = await createUserWithEmailAndPassword(auth, email, password);
      const uid = userCred.user.uid;

      // 2️⃣ Create Firestore user profile
      await setDoc(doc(db, "users", uid), {
        name,
        email,
        role: "student",
        active: true,
        createdAt: Date.now()
      });

      // 3️⃣ Logout 
      await signOut(auth);

      setStatus("✅ Account created! Redirecting to login...");
      
      // 4️⃣ Redirect
      setTimeout(() => {
        window.location.href = "/login";
      }, 1000);

    } catch (err) {
      console.error(err);
      setStatus("❌ " + err.message);
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <h2>Register</h2>

      <input
        type="text"
        placeholder="Full Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      /><br />

      <input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      /><br />

      <input
        type="password"
        placeholder="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      /><br />

      <button onClick={handleRegister}>Create Account</button>

      <p>{status}</p>
    </div>
  );
}
