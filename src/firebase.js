import { initializeApp } from "firebase/app";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, setDoc, deleteDoc, addDoc, onSnapshot,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAY2sQVTQZ5o9BLzb3CTnagqiICVtP6jDY",
  authDomain: "family-cookbook-7e949.firebaseapp.com",
  projectId: "family-cookbook-7e949",
  storageBucket: "family-cookbook-7e949.firebasestorage.app",
  messagingSenderId: "925126394771",
  appId: "1:925126394771:web:21c4f7f86265d119361e66",
};

const app = initializeApp(firebaseConfig);
// Keep a copy of the cookbook on the device (IndexedDB). The app opens from
// that copy straight away and syncs with the server in the background, instead
// of waiting on the network every time. Changes made offline are queued and
// sent when the connection returns. If the browser blocks on-device storage
// (private browsing), Firestore falls back to the old in-memory behaviour.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

export { collection, doc, setDoc, deleteDoc, addDoc, onSnapshot };
