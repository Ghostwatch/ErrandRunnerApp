import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { initializeAuth, getReactNativePersistence, browserLocalPersistence } from 'firebase/auth';
import { getDatabase } from 'firebase/database';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDND5qZ5Pr-RXTSteRiaXPJYmoiiFBFy4U",
  authDomain: "errands-runner-93cbe.firebaseapp.com",
  databaseURL: "https://errands-runner-93cbe-default-rtdb.firebaseio.com",
  projectId: "errands-runner-93cbe",
  storageBucket: "errands-runner-93cbe.firebasestorage.app",
  messagingSenderId: "940062072801",
  appId: "1:940062072801:web:98a4f4243e94fb3a52bca0",
  measurementId: "G-3993LQEBZ1"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Analytics
let analytics = null;
isSupported().then((supported) => {
  if (supported) {
    analytics = getAnalytics(app);
  }
});

// Initialize Auth with cross-platform persistence
const auth = initializeAuth(app, {
  persistence: Platform.OS === 'web' 
    ? browserLocalPersistence 
    : getReactNativePersistence(AsyncStorage)
});
const database = getDatabase(app);

export { app, analytics, auth, database };
