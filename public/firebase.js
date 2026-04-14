// ============================================================
//  FIREBASE CONFIGURATION & INITIALIZATION
//  Replace the config below with YOUR Firebase project config
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ===== YOUR FIREBASE CONFIG (replace with your own) =====
const firebaseConfig = {
  apiKey: "AIzaSyDZCe0MUcUMWNSlET-o0Dnf7hnvmcrVIMA",
  authDomain: "leadcrm-39900.firebaseapp.com",
  projectId: "leadcrm-39900",
  storageBucket: "leadcrm-39900.firebasestorage.app",
  messagingSenderId: "1008900556708",
  appId: "1:1008900556708:web",
  measurementId: "G-20RGW9XCBZ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Export everything the app needs
export {
  auth,
  db,
  // Auth functions
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  // Firestore functions
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp
};
