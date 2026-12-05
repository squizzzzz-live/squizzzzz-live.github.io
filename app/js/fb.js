// Firebase für die neue Plattform (Show im Pult und Handy). Die Werte sind kein Geheimnis; geschützt wird über die Datenbankregeln.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

export const app = initializeApp({
  apiKey: "AIzaSyB5H9XhIN1X4YRa8oKVcfYpATB2SARm1RQ",
  authDomain: "squizzzzz-live.firebaseapp.com",
  databaseURL: "https://squizzzzz-live-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "squizzzzz-live",
  storageBucket: "squizzzzz-live.firebasestorage.app",
  messagingSenderId: "608051255890",
  appId: "1:608051255890:web:c552f43d8908c5025cdd8b",
});
export const auth = getAuth(app);
export const db = getDatabase(app);
export const HOST_UID = "JIXlQDiywfTPFhtg6I2Ki2uAc7D2";
/** Adresse, unter der sich die Handys einwählen. */
export const HANDY_URL = "https://squizzzzz-live.github.io/app/handy/";
