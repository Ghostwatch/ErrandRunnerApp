import { Platform, Alert } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';

export const requestLocationPermission = async (): Promise<boolean> => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === 'granted';
  } catch (err) {
    console.warn('Location permission error:', err);
    return false;
  }
};

export const getCurrentLocation = async (): Promise<{ latitude: number; longitude: number } | null> => {
  try {
    const hasPermission = await requestLocationPermission();
    
    if (!hasPermission) {
      Alert.alert(
        'Location Permission Required',
        'Please enable location access to use this feature.',
        [{ text: 'OK' }]
      );
      return null;
    }

    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });

    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
    };
  } catch (error) {
    console.warn('Get location error:', error);
    Alert.alert(
      'Location Error',
      'Unable to get your current location. Please check your GPS settings.',
      [{ text: 'OK' }]
    );
    return null;
  }
};

export const requestNotificationPermission = async (): Promise<boolean> => {
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    
    return finalStatus === 'granted';
  } catch (err) {
    console.warn('Notification permission error:', err);
    return false;
  }
};

export const setupAppPermissions = async (): Promise<void> => {
  try {
    // Request location permission
    const locationGranted = await requestLocationPermission();
    if (!locationGranted) {
      console.log('Location permission not granted');
    }

    // Request notification permission
    const notificationGranted = await requestNotificationPermission();
    if (!notificationGranted) {
      console.log('Notification permission not granted');
    }

    // Request Background Fetch & Task Manager permissions if needed
    if (Platform.OS === 'ios') {
      const { status: bgStatus } = await Notifications.getPermissionsAsync();
      if (bgStatus !== 'granted') {
        await Notifications.requestPermissionsAsync();
      }
    }
  } catch (error) {
    console.warn('Setup permissions error:', error);
  }
};
