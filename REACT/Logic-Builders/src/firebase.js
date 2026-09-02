import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

export const firebaseConfig = {
  apiKey: "AIzaSyCoLhY51VKRtJ4pwyYJGoY9PhnAqh5Umcg",
  authDomain: "logic-builders-2b59b.firebaseapp.com",
  projectId: "logic-builders-2b59b",
  storageBucket: "logic-builders-2b59b.firebasestorage.app",
  messagingSenderId: "423520228168",
  appId: "1:423520228168:web:00f2410e6e62fcc3b4997d",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);