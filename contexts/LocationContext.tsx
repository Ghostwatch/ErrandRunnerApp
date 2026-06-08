import React, { createContext, useContext, useState, useEffect } from 'react';
import * as Location from 'expo-location';
import { ref, update, onValue, off } from 'firebase/database';
import { auth, database } from '../firebaseConfig';
import { Alert } from 'react-native';

interface LocationContextType {
  location: Location.LocationObject | null;
  errorMsg: string | null;
}

const LocationContext = createContext<LocationContextType>({
  location: null,
  errorMsg: null,
});

export const useLocation = () => useContext(LocationContext);

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(false);
  const [watchId, setWatchId] = useState<Location.LocationSubscription | null>(null);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      if (watchId) {
        watchId.remove();
        setWatchId(null);
      }
      return;
    }

    const userRef = ref(database, `users/${uid}`);
    const unsubscribe = onValue(userRef, (snapshot) => {
      if (snapshot.exists()) {
        const userData = snapshot.val();
        setIsOnline(userData.isOnline || false);
      }
    });

    return () => {
      unsubscribe();
      if (watchId) {
        watchId.remove();
      }
    };
  }, [auth.currentUser?.uid]);

  useEffect(() => {
    if (isOnline) {
      startTracking();
    } else {
      stopTracking();
    }
  }, [isOnline]);

  const startTracking = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErrorMsg('Permission to access location was denied');
        Alert.alert('Permission Denied', 'Location access is required for real-time tracking while online.');
        // Force offline if permission denied
        const uid = auth.currentUser?.uid;
        if (uid) {
          update(ref(database, `users/${uid}`), { isOnline: false });
        }
        return;
      }

      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 10000, // 10 seconds
          distanceInterval: 10, // 10 meters
        },
        (newLocation) => {
          setLocation(newLocation);
          updateLocationInFirebase(newLocation);
        }
      );
      setWatchId(subscription);
    } catch (error) {
      setErrorMsg('Error starting location tracking');
      console.error(error);
    }
  };

  const stopTracking = () => {
    if (watchId) {
      watchId.remove();
      setWatchId(null);
    }
  };

  const updateLocationInFirebase = async (loc: Location.LocationObject) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;

    try {
      await update(ref(database, `users/${uid}`), {
        currentLocation: {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          timestamp: loc.timestamp,
        },
      });
    } catch (error) {
      console.error('Failed to update location in Firebase:', error);
    }
  };

  return (
    <LocationContext.Provider value={{ location, errorMsg }}>
      {children}
    </LocationContext.Provider>
  );
};
